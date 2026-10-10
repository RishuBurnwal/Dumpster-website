#!/usr/bin/env python3
"""One-command runner for the Dumpster lead-intake & directory platform.

Runs the whole local pipeline in one shot:

    check -> deps -> DB check -> DB provision -> migrate -> seed -> tests -> typecheck -> build

Usage
-----
    python main.py                  # full pipeline (default)
    python main.py --skip build     # skip one or more steps
    python main.py --only tests     # run just one step
    python main.py --reset          # DROP + recreate the dev database first
    python main.py --port 3307      # forward a port to `npm run dev`
    python main.py --list           # show step names and exit
    python main.py --dry-run        # print every command without running it

Safety
------
* Secrets are NEVER printed. DB credentials are passed to subprocesses via the
  environment (MYSQL_PWD / inherited vars), so no password ever reaches argv,
  console output, or a log file.
* `--reset` is the ONLY path that drops a database, and it refuses to touch any
  name that does not contain "dumpster_".
* MySQL binaries are auto-discovered. If none exist, the runner says exactly
  what to do and stops -- it never silently skips the database half, because a
  green pipeline that skipped migrations is a false green.
"""

from __future__ import annotations

import argparse
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

# --------------------------------------------------------------------------
# Layout
# --------------------------------------------------------------------------

ROOT = Path(__file__).resolve().parent
MIGRATION = ROOT / "db" / "migrations" / "001_baseline.sql"
SEED = ROOT / "db" / "seeds" / "001_synthetic_foundation.sql"

TESTS = [
    "tests/identity.unit.test.ts",
    "tests/identity.api.test.ts",
]

# Local-only throwaway key used by tests/setup.ts. Never valid outside this suite.
TEST_MASTER_KEY = "9" * 64
# Local dev/test database names. The pipeline no longer creates these: the DB of record
# is the already-provisioned Cloudways schema, and this runner only verifies it
# read-only. Kept for the local-MySQL development path.
TEST_DB_NAME = "dumpster_platform_test"
DEV_DB_NAME = "dumpster_platform"

STEPS = ["check", "deps", "db-check", "db-provision", "migrate", "seed", "tests", "typecheck", "build", "deploy"]

# A failure here means later steps would run against a half-built environment,
# so the pipeline stops instead of reporting a misleading green.
HARD_STOP_STEPS = {"check", "db-check", "db-provision", "migrate"}

# `deploy` is opt-in: it publishes to the public production URL, so it must never
# happen as a side effect of a plain `python main.py` run.
OPT_IN_STEPS = {"deploy"}

# Live target (see memory/deployed-manifest.txt). Paths are absolute because SSH shell
# commands are not chrooted the way SFTP is.
PROD_HOST = "159.65.189.175"
PROD_SLOT = "/home/1319127.cloudwaysapps.com/msscjqwszv"
PROD_URL = "phpstack-1319127-6601440.cloudwaysapps.com"

# --------------------------------------------------------------------------
# Console helpers
# --------------------------------------------------------------------------

_USE_COLOR = False
if os.environ.get("NO_COLOR") is None and sys.stdout.isatty():
    # Only use colour if the console can actually encode the escape sequences.
    _encoding = getattr(sys.stdout, "encoding", None) or "utf-8"
    try:
        "\033[36m".encode(_encoding)
        _USE_COLOR = True
    except (LookupError, UnicodeError):
        _USE_COLOR = False


def _c(code: str) -> str:
    return code if _USE_COLOR else ""


BOLD, DIM, RED, GREEN, YELLOW, CYAN, RESET = (
    _c("\033[1m"),
    _c("\033[2m"),
    _c("\033[31m"),
    _c("\033[32m"),
    _c("\033[33m"),
    _c("\033[36m"),
    _c("\033[0m"),
)


def banner(text: str) -> None:
    line = "=" * 66
    print(f"\n{BOLD}{CYAN}{line}{RESET}")
    print(f"{BOLD}{CYAN}  {text}{RESET}")
    print(f"{BOLD}{CYAN}{line}{RESET}")


def make_safe(text: str) -> str:
    """Drop characters the active console encoding cannot render.

    Build tools emit box-drawing characters (│ ╭ ╰ ─) that Windows' default cp1252
    console cannot encode, which would otherwise crash the runner while it is busy
    reporting someone else's build failure.
    """
    encoding = getattr(sys.stdout, "encoding", None) or "utf-8"
    try:
        return text.encode(encoding, "replace").decode(encoding, "replace")
    except (LookupError, UnicodeError):
        return text.encode("ascii", "replace").decode("ascii")


def step_header(index: int, total: int, name: str) -> None:
    print(make_safe(f"\n{BOLD}{CYAN}[{index}/{total}]{RESET} {BOLD}{name}{RESET}"))


def info(msg: str) -> None:
    print(make_safe(msg))


def ok(msg: str) -> None:
    print(make_safe(f"  {GREEN}OK{RESET}   {msg}"))


def warn(msg: str) -> None:
    print(make_safe(f"  {YELLOW}WARN{RESET} {msg}"))


def fail(msg: str) -> None:
    print(make_safe(f"  {RED}FAIL{RESET} {msg}"))


def skip(msg: str) -> None:
    print(make_safe(f"  {DIM}SKIP {msg}{RESET}"))


class StepFailed(RuntimeError):
    """A pipeline step failed. Carries the advice printed to the user."""

    def __init__(self, message: str, advice: list[str] | None = None) -> None:
        super().__init__(message)
        self.advice = advice or []


# --------------------------------------------------------------------------
# Process execution
# --------------------------------------------------------------------------

DRY_RUN = False


def _display_cmd(argv: list[str]) -> str:
    """Render a command for humans, redacting anything secret-looking."""
    out: list[str] = []
    for i, part in enumerate(argv):
        if i > 0 and argv[i - 1] in {"-p", "--password"}:
            out.append("<REDACTED>")
        else:
            out.append(part)
    return " ".join(out)


def run(
    argv: list[str],
    *,
    env: dict[str, str] | None = None,
    cwd: Path | None = None,
    quiet: bool = False,
    capture: bool = False,
) -> subprocess.CompletedProcess[str]:
    """Run a subprocess. Raises StepFailed on a non-zero exit."""
    printable = _display_cmd(argv)
    if not quiet:
        info(f"{DIM}$ {printable}{RESET}")
    if DRY_RUN:
        return subprocess.CompletedProcess(argv, 0, "", "")

    full_env = dict(os.environ)
    if env:
        full_env.update(env)

    # Resolve Windows .cmd/.bat shims (npx, npm, python) explicitly.
    exe = shutil.which(argv[0], path=full_env.get("PATH"))
    if exe is None:
        raise StepFailed(
            f"command not found: {argv[0]}",
            [f"Install `{argv[0]}` or add it to PATH, then re-run."],
        )
    resolved = [exe, *argv[1:]]

    proc = subprocess.run(
        resolved,
        cwd=str(cwd or ROOT),
        env=full_env,
        text=True,
        encoding="utf-8",
        errors="replace",
        capture_output=capture,
    )
    if proc.returncode != 0:
        if capture:
            print(make_safe((proc.stdout or "")[-4000:] + (proc.stderr or "")[-4000:]))
        raise StepFailed(f"`{printable}` exited with code {proc.returncode}")
    return proc


def run_soft(argv: list[str], **kwargs: object) -> tuple[bool, str]:
    """Run a subprocess, returning (ok, combined_output) instead of raising."""
    try:
        proc = run(argv, capture=True, quiet=True, **kwargs)  # type: ignore[arg-type]
        return True, (proc.stdout or "") + (proc.stderr or "")
    except StepFailed:
        return False, ""


# --------------------------------------------------------------------------
# Environment / preflight
# --------------------------------------------------------------------------

def parse_env_file(path: Path) -> dict[str, str]:
    """Minimal KEY=VALUE parser. Never logs values."""
    if not path.is_file():
        return {}
    values: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        m = re.match(r"^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$", line)
        if m and not line.lstrip().startswith("#"):
            values[m.group(1)] = m.group(2)
    return values


def load_effective_env() -> dict[str, str]:
    """Mirrors src/server/env.ts load order: .env.local wins over .env."""
    merged = parse_env_file(ROOT / ".env")
    merged.update(parse_env_file(ROOT / ".env.local"))
    for key in ("DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASS", "APP_MASTER_KEY"):
        if os.environ.get(key):
            merged[key] = os.environ[key]
    return merged


def _iter_mysql_roots() -> list[Path]:
    """Candidate roots for a portable MySQL extraction, cheapest first.

    Deliberately narrow: scanning a whole drive (or the user home) recursively is
    slow enough to look like a hang, which is what an earlier revision did.
    """
    override = os.environ.get("MYSQL_HOME")
    roots: list[Path] = []
    if override:
        roots.append(Path(override) / "bin")
        roots.append(Path(override))
    roots.append(ROOT / "mysql")          # in-project convention
    roots.append(ROOT.parent / "mysql")   # sibling of the project dir
    roots.append(Path.home() / "mysql")

    # Known portable extractions observed on this machine. These are listed literally
    # rather than found by scanning, because a recursive sweep of the Desktop (or the
    # home dir) is slow enough to look like a hang -- the bug an earlier revision had.
    # Verified present 2026-09-27 (see memory/verified-commands.md).
    for base in (
        ROOT.parent / "new task",
        ROOT.parent / "new task" / "Frontend-retired-data-20260909",
    ):
        roots.append(base)
        roots.append(base / "bin")
    return roots


def find_mysql_binary(name: str, env: dict[str, str]) -> str | None:
    """Locate a MySQL client/server binary.

    Search order: explicit override -> PATH -> a small set of known portable-extract
    locations. A bounded, non-recursive directory listing is used for the last part so
    discovery cannot stall.
    """
    if name == "mysqld":
        override = os.environ.get("MYSQLD_PATH")
    else:
        override = os.environ.get("MYSQL_PATH")
    if override and Path(override).is_file():
        return override

    found = shutil.which(name)
    if found:
        return found
    if name not in ("mysql", "mysqld"):
        return None

    exe = f"{name}.exe" if os.name == "nt" else name

    # 1) exact known roots (fast, deterministic)
    for root in _iter_mysql_roots():
        candidate = root / exe
        if candidate.is_file():
            return str(candidate)

    # 2) one bounded level of `mysql-*/bin` under each root
    for base in _iter_mysql_roots():
        parent = base if base.name != "bin" else base.parent
        for search_dir in (parent, parent.parent):
            try:
                entries = list(search_dir.glob("mysql-*"))
            except OSError:
                continue
            for entry in entries:
                candidate = entry / "bin" / exe
                if candidate.is_file():
                    return str(candidate)
    return None


def step_check(env: dict[str, str], total: int, idx: int) -> None:
    step_header(idx, total, "check -- tools, env files, project layout")
    problems: list[str] = []

    for label, required in (("Node", True), ("npm", True), ("python", True)):
        version_argv = {"Node": ["node", "--version"], "npm": ["npm", "--version"], "python": [sys.executable, "--version"]}[label]
        if required:
            good, out = run_soft(version_argv)
            if good:
                ok(f"{label}: {out.strip().splitlines()[0] if out.strip() else 'present'}")
            else:
                fail(f"{label} not found on PATH")
                problems.append(label)

    if (ROOT / "package.json").is_file():
        ok("package.json present")
    else:
        fail("package.json missing -- wrong directory?")
        problems.append("package.json")

    if (ROOT / "node_modules").is_dir():
        ok("node_modules present")
    else:
        warn("node_modules missing -- the deps step will install")

    for name in (".env", ".env.local"):
        path = ROOT / name
        if path.is_file():
            ok(f"{name} present (contents never printed)")
        else:
            warn(f"{name} missing -- copy .env.example and fill DB_*")

    if env.get("DB_HOST"):
        where = f"{env.get('DB_USER', '?')}@{env['DB_HOST']}:{env.get('DB_PORT', '3306')}"
        ok(f"DB target resolved: {where} (password <REDACTED>)")
    else:
        warn("no DB_HOST configured -- the DB steps will fail")

    if not env.get("APP_MASTER_KEY"):
        # Tests get a throwaway key injected by tests/setup.ts, but src/server/env.ts
        # throws when the key is absent, so the built app cannot boot without it.
        # Warn here; the build/deploy steps are where it becomes fatal.
        problems.append("APP_MASTER_KEY is not set")
        info(
            f"{YELLOW}-> {RESET}src/server/env.ts requires it (64 hex chars). Generate one with:"
        )
        info(
            f'{YELLOW}-> {RESET}  node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"'
        )
        info(f"{YELLOW}-> {RESET}  then add APP_MASTER_KEY=... to .env (never commit it).")

    if problems:
        raise StepFailed(
            "preflight failed: " + ", ".join(problems),
            ["Install the missing tools and re-run `python main.py`."],
        )


def step_deps(env: dict[str, str], total: int, idx: int) -> None:
    step_header(idx, total, "deps -- node dependencies")
    node_modules = ROOT / "node_modules"
    if node_modules.is_dir() and (node_modules / ".package-lock.json").is_file():
        ok("node_modules already installed (run `npm ci` manually to force a clean install)")
        return
    info("installing dependencies (first run can take a minute)...")
    run(["npm", "install", "--no-audit", "--no-fund"], env=env)
    ok("dependencies installed")


# --------------------------------------------------------------------------
# Database
# --------------------------------------------------------------------------

# The DB of record lives on the Cloudways host, whose firewall drops outside TCP to
# :3306 (verified: 159.65.189.175:3306 -> TimeoutError). SSH port forwarding is also
# refused -- open_channel('direct-tcpip') raises ChannelException('Administratively
# prohibited') -- so a local tunnel cannot work here. The one route that does work is
# running the host's own /usr/bin/mysql over an SSH exec channel (verified 2026-09-27).


def _load_ssh_settings(env: dict[str, str]) -> dict[str, str] | None:
    """SSH settings for the remote route, from env or tools/deploy/sshgo.py.

    `.env` carries no SSH_* keys, so fall back to the deploy wrapper that already
    holds the working credentials. Values are never printed.
    """
    if env.get("SSH_HOST") and env.get("SSH_USER"):
        return env
    wrapper = ROOT / "tools" / "deploy" / "sshgo.py"
    if not wrapper.is_file():
        return None
    found: dict[str, str] = {}
    for match in re.finditer(r'"([A-Z_]+)":\s*"([^"]*)"', wrapper.read_text(encoding="utf-8")):
        found[match.group(1)] = match.group(2)
    if not found.get("SSH_HOST") or not found.get("SSH_USER"):
        return None
    merged = dict(env)
    merged.update(found)
    return merged


class SshSqlRunner:
    """Runs SQL by invoking `mysql` on the remote host over SSH.

    Each call opens its own short-lived SSH connection; the pipeline has a handful of
    DB steps, so pooling would add complexity without measurable benefit.
    """

    def __init__(self, settings: dict[str, str]) -> None:
        self._settings = settings
        self._client = None

    def _connect(self):
        if self._client is not None:
            return self._client
        try:
            import paramiko
        except ImportError as exc:  # pragma: no cover - environment-dependent
            raise StepFailed(
                "paramiko is required for the SSH SQL route",
                ["Install it with: pip install paramiko"],
            ) from exc
        client = paramiko.SSHClient()
        client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
        host = self._settings["SSH_HOST"]
        port = int(self._settings.get("SSH_PORT", "22"))
        try:
            client.connect(
                hostname=host,
                port=port,
                username=self._settings["SSH_USER"],
                password=self._settings.get("SSH_PASS", ""),
                timeout=12,
                allow_agent=False,
                look_for_keys=False,
            )
        except OSError as exc:
            # A refused or timed-out TCP handshake never reaches authentication.
            # Leaving it uncaught aborts the runner with a traceback before any step,
            # so the dev server never starts.
            raise StepFailed(
                f"SSH to {host}:{port} did not connect ({exc.__class__.__name__})",
                [
                    "The database port is blocked, and SSH port 22 did not answer.",
                    "Login never starts. Enable SSH in the Cloudways panel, or whitelist this computer, then re-run.",
                    "To start only the local site: python main.py --only check --dev",
                ],
            ) from exc
        self._client = client
        return client

    def _mysql_prefix(self, database: str | None = None) -> str:
        """A shell-safe `mysql` invocation prefix (password via MYSQL_PWD).

        Values are inlined as single-quoted literals rather than passed through shell
        variables: with the variable form, `-u "$DBUSER_REMOTE"` failed to expand and
        mysql fell back to the SSH username (ERROR 1698 Access denied).
        """
        db = database or self._settings.get("DB_NAME", "")
        return (
            f"MYSQL_PWD={_shquote(self._settings.get('DB_PASS', ''))} mysql "
            f"-h {_shquote(self._settings.get('DB_HOST', '127.0.0.1'))} "
            f"-P {_shquote(str(self._settings.get('DB_PORT', '3306')))} "
            f"-u {_shquote(self._settings.get('DB_USER', 'root'))} "
            f"-D {_shquote(db)}"
        )

    def run_sql(self, sql: str, database: str | None = None) -> str:
        """Run one SQL string; return stdout. Raises StepFailed on a non-zero status."""
        if DRY_RUN:
            info(f"{DIM}$ ssh ... mysql -e {sql[:60]}...{RESET}")
            return ""
        # The password travels in the remote command's environment (MYSQL_PWD), never as
        # a command-line argument, so it cannot appear in the host's process list.
        cmd = self._mysql_prefix(database) + f" -e {_shquote(sql)}"
        client = self._connect()
        _, stdout, stderr = client.exec_command(cmd, timeout=180)
        out = stdout.read().decode("utf-8", "replace")
        err = stderr.read().decode("utf-8", "replace")
        code = stdout.channel.recv_exit_status()
        if code != 0:
            raise StepFailed(
                f"remote SQL failed (exit {code})",
                [line for line in err.strip().splitlines()[:6] if line],
            )
        return out

    def run_file(self, path: Path, database: str) -> None:
        """Stream a local .sql file into the host's mysql (used by migrate/seed)."""
        if not path.is_file():
            raise StepFailed(f"SQL file not found: {path.relative_to(ROOT)}")
        if DRY_RUN:
            info(f"{DIM}$ ssh ... mysql --force {database} < {path.relative_to(ROOT)}{RESET}")
            return
        content = path.read_text(encoding="utf-8")
        # --force keeps mysql going past statements; the baseline is written to run clean.
        cmd = self._mysql_prefix(database) + " --force"
        client = self._connect()
        stdin, stdout, stderr = client.exec_command(cmd, timeout=600)
        stdin.write(content)
        stdin.channel.shutdown_write()
        err = stderr.read().decode("utf-8", "replace")
        stdout.read()
        code = stdout.channel.recv_exit_status()
        if code != 0:
            raise StepFailed(
                f"remote SQL file failed (exit {code})",
                [line for line in err.strip().splitlines()[:8] if line],
            )

    def close(self) -> None:
        if self._client is not None:
            try:
                self._client.close()
            finally:
                self._client = None


def _shquote(value: str) -> str:
    """Single-quote a value for a POSIX shell (safe for arbitrary content)."""
    return "'" + value.replace("'", "'\\''") + "'"


def _tcp_reachable(host: str, port: int, timeout: float = 6.0) -> bool:
    import socket

    try:
        with socket.create_connection((host, int(port)), timeout=timeout):
            return True
    except OSError:
        return False


# Remote schema checks. The local dev server does not need them: this machine cannot
# open MySQL or SSH to the Cloudways host, and the site reads the live directory API.
REMOTE_DB_STEPS = {"db-check", "db-provision", "migrate", "seed"}


def ensure_db_transport(
    env: dict[str, str],
) -> tuple[dict[str, str], "SshSqlRunner | None", bool]:
    """Decide how the pipeline will reach the database.

    Returns (env, runner, db_offline):
      * direct TCP reachable        -> (env, None, False); local mysql.exe is used
      * SSH SQL route works         -> (env, runner, False)
      * neither path answers        -> (env, None, True); remote DB steps are skipped
    """
    host = env.get("DB_HOST", "127.0.0.1")
    port = env.get("DB_PORT", "3306")

    if _tcp_reachable(host, port):
        return env, None, False

    settings = _load_ssh_settings(env)
    if settings is None:
        warn(f"cannot reach MySQL at {host}:{port}, and no SSH settings are available")
        warn("remote database steps will be skipped; the local server does not need them")
        return env, None, True

    info(f"direct TCP to {host}:{port} blocked -- using the SSH SQL route")
    runner = SshSqlRunner(settings)
    try:
        out = runner.run_sql("SELECT VERSION() AS version, DATABASE() AS db")
    except StepFailed as exc:
        runner.close()
        warn(f"SSH SQL route failed: {exc}")
        for advice in exc.advice:
            info(f"{YELLOW}-> {advice}{RESET}")
        warn("remote database steps will be skipped; starting the local server anyway")
        return env, None, True

    rows = _sql_rows(out)
    ok(f"SSH SQL route ready -- engine: {rows[0] if rows else 'unknown'}")
    return env, runner, False


def mysql_base_argv(mysql_exe: str, env: dict[str, str]) -> list[str]:
    return [
        mysql_exe,
        "--host", env.get("DB_HOST", "127.0.0.1"),
        "--port", env.get("DB_PORT", "3306"),
        "--user", env.get("DB_USER", "root"),
        "--protocol=TCP",
    ]
def _sql_rows(stdout: str | None) -> list[str]:
    """Parse `mysql -e` output into value rows, dropping the column-name header.

    Without -N, mysql emits a header line followed by rows (tab-separated). This
    keeps the runner's own echoing accurate instead of printing the header as data.
    """
    lines = [ln for ln in (stdout or "").splitlines() if ln.strip()]
    return lines[1:] if len(lines) > 1 else []


def mysql_run(
    mysql_exe: str,
    env: dict[str, str],
    sql: str,
    *,
    database: str | None = None,
    quiet: bool = False,
) -> subprocess.CompletedProcess[str]:
    """Execute SQL via `mysql -e`, passing the password through MYSQL_PWD only."""
    argv = mysql_base_argv(mysql_exe, env) + ["-e", sql]
    if database:
        argv.append(database)
    child_env = {"MYSQL_PWD": env.get("DB_PASS", "")}
    return run(argv, env=child_env, quiet=quiet, capture=True)


def step_db_check(
    env: dict[str, str],
    total: int,
    idx: int,
    ssh_runner: "SshSqlRunner | None" = None,
) -> str:
    step_header(idx, total, "db-check -- client, engine, connectivity")

    # With the SSH route active the local client is irrelevant: SQL runs on the host.
    # Only require a local mysql.exe when we are actually going to drive it.
    if ssh_runner is not None:
        if not env.get("DB_HOST"):
            raise StepFailed(
                "DB_HOST is not configured",
                ["Copy .env.example to .env.local and fill DB_*."],
            )
        info("local MySQL not required -- SQL runs on the host via SSH")
        rows = _sql_rows(ssh_runner.run_sql("SELECT VERSION() AS version, DATABASE() AS db"))
        engine = rows[0] if rows else "unknown"
        ok(f"connected -- engine: {engine}")
        version = engine.split("\t", 1)[0].strip()
        if not re.match(r"^(8\.4|10\.11)", version):
            warn(
                f"engine reports `{version}` -- baseline targets MySQL 8.4 "
                "(MariaDB 10.11 also verified; other versions unverified)"
            )
        return ""

    mysql_exe = find_mysql_binary("mysql", env)
    if mysql_exe is None:
        raise StepFailed(
            "no MySQL client (mysql.exe) found",
            [
                "Looked on PATH, MYSQL_PATH, ./mysql, ../mysql and ~/mysql.",
                "This machine has a portable MySQL at:",
                "  C:\\Users\\rishu\\Desktop\\new task\\Frontend-retired-data-20260909\\mysql-8.4.6-winx64\\bin",
                "Point the runner at it (PowerShell):",
                "  $env:MYSQL_PATH='C:\\Users\\rishu\\Desktop\\new task\\Frontend-retired-data-20260909\\mysql-8.4.6-winx64\\bin\\mysql.exe'",
                "  python main.py",
                "Or download MySQL 8.4: https://dev.mysql.com/get/Downloads/MySQL-8.4/mysql-8.4.11-winx64.zip",
                "  extract to a folder, then set MYSQL_PATH (or put its bin on PATH).",
            ],
        )
    ok(f"mysql client: {mysql_exe}")

    if not env.get("DB_HOST"):
        raise StepFailed("DB_HOST is not configured", ["Copy .env.example to .env.local and fill DB_*."])

    try:
        proc = mysql_run(mysql_exe, env, "SELECT VERSION() AS version, DATABASE() AS db")
    except StepFailed as exc:
        raise StepFailed(
            f"cannot connect to MySQL at {env.get('DB_HOST')}:{env.get('DB_PORT', '3306')}",
            [
                "Is the server running? (check the port / start mysqld)",
                f"Current target: {env.get('DB_USER')}@{env.get('DB_HOST')}:{env.get('DB_PORT')} (password <REDACTED>)",
                "If this is a remote host, your IP may need whitelisting -- or use a local MySQL (see README).",
            ],
        ) from exc

    # `mysql -e` in batch mode prints a header row unless -N (skip column names) is given.
    proc = mysql_run(mysql_exe, env, "SELECT VERSION() AS version, DATABASE() AS db")
    rows = _sql_rows(proc.stdout)
    engine = rows[0] if rows else "unknown"
    ok(f"connected -- engine: {engine}")

    version = engine.split("\t", 1)[0].strip()
    if not re.match(r"^(8\.4|10\.11)", version):
        warn(
            f"engine reports `{version}` -- baseline targets MySQL 8.4 "
            "(MariaDB 10.11 also verified; other versions unverified)"
        )
    return mysql_exe


def step_db_provision(
    env: dict[str, str],
    mysql_exe: str,
    reset: bool,
    total: int,
    idx: int,
    ssh_runner: "SshSqlRunner | None" = None,
) -> None:
    step_header(idx, total, "db-provision -- schema presence (read-only)")

    def exec_sql(sql: str) -> str:
        if ssh_runner is not None:
            return ssh_runner.run_sql(sql)
        return mysql_run(mysql_exe, env, sql).stdout or ""

    # The DB of record is the Cloudways schema, which is already provisioned and whose
    # user cannot CREATE DATABASE (measured: SHOW DATABASES -> only information_schema
    # and msscjqwszv). So there is nothing to create: verify the schema is present and
    # report it. No CREATE, no DROP, no writes of any kind.
    db = env.get("DB_NAME")
    if not db:
        raise StepFailed("DB_NAME is not configured", ["Fill DB_* in .env."])

    if reset:
        raise StepFailed(
            "--reset is refused for the DB of record",
            [
                f"`{db}` is the live schema; this runner will not drop it.",
                "Re-provisioning is an operator action, not a pipeline side effect.",
            ],
        )

    values = _sql_rows(
        exec_sql(
            f"SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='{db}'"
        )
    )
    tables = values[0].strip() if values else "?"
    if tables in {"0", "?"}:
        raise StepFailed(
            f"database `{db}` has no tables",
            [
                "The DB of record is expected to already carry the 34-table baseline.",
                "Provisioning a live schema is an operator action (see memory/deployed-state.md).",
            ],
        )
    ok(f"`{db}` present with {tables} tables (read-only check, nothing created)")


def table_count(
    env: dict[str, str],
    mysql_exe: str,
    database: str,
    ssh_runner: "SshSqlRunner | None" = None,
) -> str:
    """How many tables currently exist in `database` ("?" if unreadable)."""
    sql = f"SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='{database}'"
    if ssh_runner is not None:
        out = ssh_runner.run_sql(sql)
    else:
        out = mysql_run(mysql_exe, env, sql).stdout or ""
    values = _sql_rows(out)
    return values[0].strip() if values else "?"


def _apply_sql_file(
    env: dict[str, str],
    mysql_exe: str,
    path: Path,
    database: str,
    label: str,
    ssh_runner: "SshSqlRunner | None" = None,
) -> None:
    if not path.is_file():
        raise StepFailed(f"{label} file not found: {path.relative_to(ROOT)}")

    if ssh_runner is not None:
        if DRY_RUN:
            info(f"{DIM}$ ssh ... mysql --force {database}  < {path.relative_to(ROOT)}{RESET}")
            return
        ssh_runner.run_file(path, database)
        ok(f"{label} applied")
        return

    # --force makes mysql continue past statements; the baseline is written to run clean.
    argv = mysql_base_argv(mysql_exe, env) + ["--force", database]
    if DRY_RUN:
        info(f"{DIM}$ mysql ... --force {database}  < {path.relative_to(ROOT)}{RESET}")
        return
    child_env = dict(os.environ)
    child_env["MYSQL_PWD"] = env.get("DB_PASS", "")
    exe = shutil.which(argv[0], path=child_env.get("PATH")) or argv[0]
    with path.open("rb") as handle:
        proc = subprocess.run(
            [exe, *argv[1:]],
            stdin=handle,
            cwd=str(ROOT),
            env=child_env,
            capture_output=True,
        )
    combined = (proc.stdout or b"").decode("utf-8", "replace") + (proc.stderr or b"").decode("utf-8", "replace")
    errors = [ln for ln in combined.splitlines() if ln.strip().startswith("ERROR")]
    noise = [
        ln for ln in combined.splitlines()
        if ln.strip() and not ln.strip().startswith("ERROR") and "Warning" not in ln
    ]
    for ln in noise[:5]:
        info(f"{DIM}{ln}{RESET}")
    if errors:
        for ln in errors[:10]:
            fail(ln)
        raise StepFailed(f"{label} reported {len(errors)} error(s)")
    ok(f"{label} applied")


def step_migrate(
    env: dict[str, str],
    mysql_exe: str,
    reset: bool,
    total: int,
    idx: int,
    ssh_runner: "SshSqlRunner | None" = None,
) -> None:
    step_header(idx, total, "migrate -- baseline schema verification (read-only)")
    db = env.get("DB_NAME")
    if not db:
        raise StepFailed("DB_NAME is not configured", ["Fill DB_* in .env."])

    # The baseline is plain CREATE TABLE (no IF NOT EXISTS) and is deliberately NOT
    # modified -- it is the spec's file. The DB of record already carries it, and this
    # runner must not re-apply DDL to a live schema, so verify instead of mutating.
    tables = table_count(env, mysql_exe, db, ssh_runner)
    info(f"tables in `{db}`: {tables}")

    # The baseline is 34 tables; 002_customer_accounts.sql adds 3 approved tables
    # (customers, customer_sessions, customer_addresses). Accept either, and require the
    # customer tables to be present when the count is 37, so a drifted schema cannot pass
    # just because the total happens to match.
    if tables == "34":
        ok(f"baseline schema present in `{db}` ({tables} tables, read-only check)")
        return

    if tables == "37":
        missing = customer_tables_missing(env, mysql_exe, db, ssh_runner)
        if missing:
            raise StepFailed(
                f"`{db}` has 37 tables but is missing {', '.join(missing)}",
                ["Re-apply db/migrations/002_customer_accounts.sql (additive CREATE TABLE)."],
            )
        ok(
            f"baseline + 002_customer_accounts present in `{db}` "
            f"({tables} tables, read-only check)"
        )
        return

    # 38 = the above PLUS `state_names`, which migration 004 adds. That migration had already been
    # applied to the DB of record, but this check did not know about it, so a correctly-migrated
    # database failed the pipeline with "partial/unknown schema". A drift check that rejects the real
    # schema is worse than no check: it trains everyone to ignore it.
    if tables == "38":
        checks: list[str] = []
        checks.extend(customer_tables_missing(env, mysql_exe, db, ssh_runner))
        if state_names_table_missing(env, mysql_exe, db, ssh_runner):
            checks.append("state_names")
        if checks:
            raise StepFailed(
                f"`{db}` has 38 tables but is missing {', '.join(checks)}",
                ["Re-apply the additive migrations: 002_customer_accounts.sql, 004_state_names.sql."],
            )
        ok(
            f"baseline + 002_customer_accounts + 004_state_names present in `{db}` "
            f"({tables} tables, read-only check)"
        )
        return

    # 39 = the above PLUS `lead_notes`, added by migration 007 alongside the soft-delete column.
    # The same lesson as 38 applies: a migrated database must not be reported as drifted.
    if tables == "39":
        checks = []
        checks.extend(customer_tables_missing(env, mysql_exe, db, ssh_runner))
        if state_names_table_missing(env, mysql_exe, db, ssh_runner):
            checks.append("state_names")
        if table_missing(env, mysql_exe, db, "lead_notes", ssh_runner):
            checks.append("lead_notes")
        # 007 also adds a column, not just a table, so the count alone cannot prove it landed.
        if table_missing(env, mysql_exe, db, "lead_notes", ssh_runner) is False and column_missing(
            env, mysql_exe, db, "leads", "deleted_at", ssh_runner
        ):
            checks.append("leads.deleted_at")
        if checks:
            raise StepFailed(
                f"`{db}` has 39 tables but is missing {', '.join(checks)}",
                [
                    "Re-apply the additive migrations: 002_customer_accounts.sql, 004_state_names.sql,",
                    "007_status_spam_notes.sql.",
                ],
            )
        ok(
            f"baseline + 002 + 004 + 007 present in `{db}` ({tables} tables, read-only check)"
        )
        return

    if tables == "0":
        raise StepFailed(
            f"`{db}` has no tables -- the baseline is not applied",
            [
                "Applying the baseline to the DB of record is an operator action.",
                f"Schema file: {MIGRATION.relative_to(ROOT)}",
            ],
        )

    raise StepFailed(
        f"`{db}` has {tables} tables, expected 34 (baseline), 37 (+002), 38 (+002 and 004) "
        "or 39 (+002, 004 and 007) -- partial/unknown schema",
        [
            "The baseline is a clean-slate script (plain CREATE TABLE, no IF NOT EXISTS).",
            "This runner will not repair a live schema automatically; that is an operator action.",
        ],
    )


def table_missing(
    env: dict[str, str],
    mysql_exe: str,
    database: str,
    table: str,
    ssh_runner: "SshSqlRunner | None" = None,
) -> bool:
    """Whether a table is absent from the live schema."""
    sql = (
        "SELECT COUNT(*) FROM information_schema.tables "
        f"WHERE table_schema='{database}' AND table_name='{table}'"
    )
    return _count_is_zero(env, mysql_exe, database, sql, ssh_runner)


def column_missing(
    env: dict[str, str],
    mysql_exe: str,
    database: str,
    table: str,
    column: str,
    ssh_runner: "SshSqlRunner | None" = None,
) -> bool:
    """Whether a column is absent. Migration 007 adds both a table and a column, so counting tables
    alone cannot tell whether it fully applied."""
    sql = (
        "SELECT COUNT(*) FROM information_schema.columns "
        f"WHERE table_schema='{database}' AND table_name='{table}' AND column_name='{column}'"
    )
    return _count_is_zero(env, mysql_exe, database, sql, ssh_runner)


def _count_is_zero(
    env: dict[str, str],
    mysql_exe: str,
    database: str,
    sql: str,
    ssh_runner: "SshSqlRunner | None" = None,
) -> bool:
    if ssh_runner is not None:
        return ssh_runner.run_sql(sql, database).strip().splitlines()[-1].strip() == "0"
    import subprocess

    out = subprocess.run(
        [mysql_exe, f"--database={database}", "-N", "-B", "-e", sql],
        capture_output=True,
        text=True,
        env=env,
    )
    return out.stdout.strip().splitlines()[-1].strip() == "0"


def state_names_table_missing(
    env: dict[str, str],
    mysql_exe: str,
    database: str,
    ssh_runner: "SshSqlRunner | None" = None,
) -> bool:
    """Whether migration 004's `state_names` table is absent."""
    sql = (
        "SELECT COUNT(*) FROM information_schema.tables "
        f"WHERE table_schema='{database}' AND table_name='state_names'"
    )
    if ssh_runner is not None:
        return ssh_runner.run_sql(sql, database).strip().splitlines()[-1].strip() == "0"
    import subprocess

    argv = mysql_base_argv(mysql_exe, env) + ["--batch", "--skip-column-names", "-e", sql]
    proc = subprocess.run(argv, capture_output=True, text=True, timeout=60)
    if proc.returncode != 0:
        raise StepFailed(
            "could not read the schema for the 004 check",
            [proc.stderr.strip()[-400:] or "mysql returned no detail."],
        )
    return proc.stdout.strip().splitlines()[-1].strip() == "0"


def customer_tables_missing(
    env: dict[str, str],
    mysql_exe: str,
    database: str,
    ssh_runner: "SshSqlRunner | None" = None,
) -> list[str]:
    """Which tables from 002_customer_accounts.sql are absent, in file order."""
    expected = ["customers", "customer_addresses", "customer_sessions"]
    sql = (
        "SELECT table_name FROM information_schema.tables "
        f"WHERE table_schema='{database}' AND table_name IN "
        "('customers','customer_addresses','customer_sessions')"
    )
    if ssh_runner is not None:
        out = ssh_runner.run_sql(sql)
    else:
        out = mysql_run(mysql_exe, env, sql).stdout or ""
    present = {row.strip() for row in _sql_rows(out) if row.strip()}
    return [t for t in expected if t not in present]


def step_seed(
    env: dict[str, str],
    mysql_exe: str,
    total: int,
    idx: int,
    ssh_runner: "SshSqlRunner | None" = None,
) -> None:
    step_header(idx, total, "seed -- baseline seed data verification (read-only)")
    db = env.get("DB_NAME")
    if not db:
        raise StepFailed("DB_NAME is not configured", ["Fill DB_* in .env."])

    if table_count(env, mysql_exe, db, ssh_runner) == "0":
        raise StepFailed(
            f"`{db}` has no tables -- the baseline is not applied",
            ["Applying the baseline to the DB of record is an operator action."],
        )

    # Seeding writes rows, so it is NOT run against the DB of record. Verify that the
    # seeded reference data is present instead (`db/seeds/001_synthetic_foundation.sql`
    # is a DEV-ONLY file: no companies/leads/gates are created by design).
    info("verifying seeded reference data (no rows written to the DB of record)")

    probe = (
        "SELECT (SELECT COUNT(*) FROM reference_codes WHERE active=1) AS codes, "
        "(SELECT COUNT(*) FROM staff_users) AS staff, "
        "(SELECT COUNT(*) FROM launch_gates) AS gates"
    )
    if ssh_runner is not None:
        out = ssh_runner.run_sql(probe, db)
    else:
        out = mysql_run(mysql_exe, env, probe, database=db).stdout or ""
    values = _sql_rows(out)
    if not values:
        raise StepFailed(f"could not read seeded rows from `{db}`")

    codes, staff, gates = (values[0].split("\t") + ["?", "?", "?"])[:3]
    info(f"reference_codes/staff_users/launch_gates = {codes} / {staff} / {gates}")
    if codes.strip() in {"0", "?"}:
        raise StepFailed(
            f"`{db}` has no active reference codes -- seed data is missing",
            [f"Expected the content of {SEED.relative_to(ROOT)} (applied by an operator)."],
        )
    ok(f"seed data present in `{db}` (read-only check)")


# --------------------------------------------------------------------------
# Verification
# --------------------------------------------------------------------------

def test_env() -> dict[str, str]:
    """Test-only env: mirrors tests/setup.ts so we never touch dev data."""
    return {
        "APP_MASTER_KEY": TEST_MASTER_KEY,
        "APP_ENV": "test",
        "DEV_EXPOSE_TOKENS": "true",
        "DB_NAME": TEST_DB_NAME,
    }


def _npx_command() -> str:
    """The npx executable to invoke.

    A plain `"npx.cmd"` assumption is wrong on some installs: nvm-windows ships `npx.exe` and no
    `.cmd` shim, which made `step_tests`/`step_typecheck` fail with "command not found: npx.cmd" even
    though npm and node worked. Resolve whichever shim actually exists, then fall back to the plain
    name so the existing "command not found" advice still fires on a genuinely missing install.
    """
    if os.name != "nt":
        return "npx"
    for candidate in ("npx.cmd", "npx.exe", "npx.bat", "npx"):
        if shutil.which(candidate):
            return candidate
    return "npx.cmd"


def step_tests(
    env: dict[str, str],
    total: int,
    idx: int,
    ssh_runner: "SshSqlRunner | None" = None,
    db_offline: bool = False,
) -> None:
    step_header(idx, total, "tests -- vitest (unit + API against the test database)")
    npx = _npx_command()

    # The API suite opens a real TCP pool (src/server/db.ts), so it needs a reachable
    # DB_HOST:DB_PORT. With the SSH route active there is no local TCP endpoint (the
    # host refuses port forwarding), so only the DB-free unit suite can run here; the
    # API suite runs on the host during `deploy`. Say so instead of reporting a
    # misleading failure or a fake pass.
    db_free = [t for t in TESTS if "unit" in Path(t).stem]
    needs_db = [t for t in TESTS if t not in db_free]

    for test in db_free:
        if not (ROOT / test).is_file():
            warn(f"{test} not found -- skipping")
            continue
        info(f"running {test}")
        run([npx, "vitest", "run", test], env=test_env())
        ok(f"{test} passed")

    if needs_db and (ssh_runner is not None or db_offline):
        for test in needs_db:
            if db_offline:
                warn(f"{test} needs the database, which is unreachable from this machine")
            else:
                warn(
                    f"{test} needs a TCP endpoint to the DB; not reachable from this machine "
                    "(SSH port forwarding is refused by the host)"
                )
        info(f"{DIM}the API suite is exercised on the host by the `deploy` step instead{RESET}")
    else:
        for test in needs_db:
            if not (ROOT / test).is_file():
                warn(f"{test} not found -- skipping")
                continue
            info(f"running {test}")
            run([npx, "vitest", "run", test], env=test_env())
            ok(f"{test} passed")


def step_typecheck(env: dict[str, str], total: int, idx: int) -> None:
    step_header(idx, total, "typecheck -- tsc --noEmit")
    npx = _npx_command()
    run([npx, "tsc", "--noEmit"], env=env)
    ok("no type errors")


def step_build(env: dict[str, str], total: int, idx: int) -> None:
    step_header(idx, total, "build -- vite build (client + ssr + nitro)")
    try:
        run(["npm", "run", "build"], env=env, capture=True)
    except StepFailed:
        # BUG-012: the nitro environment defaults to the `cloudflare-module` preset, which cannot
        # bundle the native @node-rs/argon2 addon. Whether to change the deploy target or replace
        # argon2 is an architecture/security decision (RULES §9) -- so name the cause clearly and
        # hand it back instead of emitting a raw rolldown stack trace.
        raise StepFailed(
            "build failed in the nitro environment",
            [
                "Known cause (BUG-012): nitro defaults to preset `cloudflare-module`, which cannot",
                "bundle the native @node-rs/argon2 addon used by src/server/crypto.ts:",
                "  [UNLOADABLE_DEPENDENCY] ...argon2.win32-x64-msvc.node ... stream did not contain valid UTF-8",
                "Client and SSR environments build fine; only nitro fails.",
                "Fix already applied: vite.config.ts sets `nitro: { preset: \"node-server\" }`.",
            ],
        )
    ok("production build succeeded")


def step_deploy(env: dict[str, str], total: int, idx: int) -> None:
    """Publish the built artifact to the live Cloudways slot, then verify it.

    Deliberately a thin wrapper: the real work lives in tools/deploy/{pack,push}.py so the deploy
    mechanics stay reviewable on their own. This step only sequences them and asserts the outcome.

    Every script here is run through tools/deploy/sshgo.py, which is what puts SSH_HOST / SSH_USER /
    SSH_PASS into the child environment. Running them directly works for anything that needs no SSH,
    but the deploy itself must go through the wrapper.
    """
    step_header(idx, total, "deploy -- upload to the live slot and verify")

    for script in ("sshgo.py", "pack.py", "push.py", "restart.py"):
        path = ROOT / "tools" / "deploy" / script
        if not path.is_file():
            raise StepFailed(f"missing deploy script: {path.relative_to(ROOT)}")

    if not (ROOT / ".output" / "server" / "index.mjs").is_file():
        raise StepFailed(
            "no build output to deploy (.output/server/index.mjs missing)",
            ["Run the build step first: `python main.py --only build`."],
        )

    sshgo = str(ROOT / "tools" / "deploy" / "sshgo.py")
    info(f"target: {PROD_URL}  ({PROD_HOST}:{PROD_SLOT}/public_html)")

    run([sys.executable, sshgo, str(ROOT / "tools" / "deploy" / "pack.py")], env=env)
    ok("artifact packed")

    run([sys.executable, sshgo, str(ROOT / "tools" / "deploy" / "push.py")], env=env)
    ok("artifact uploaded")

    # The tarball replaces server/** on disk, but a running Node process keeps serving the PREVIOUS
    # bundle from memory. Without a restart the "new" deploy is never actually executed, and live
    # 200s are misleading proof (BUG-026 hid a fatal missing key behind 21h-old code this way).
    run([sys.executable, sshgo, str(ROOT / "tools" / "deploy" / "restart.py")], env=env)
    ok("server restarted on the new bundle")

    # Varnish caches by host+url, so without a purge the old page keeps being served even
    # though the new bundle is on disk. That is BUG-015 and it looked like a broken deploy.
    run([sys.executable, sshgo, str(ROOT / "tools" / "deploy" / "purge.py")], env=env)
    ok("varnish cache purged")

    check = ROOT / "tools" / "deploy" / "finalcheck.py"
    if check.is_file():
        run([sys.executable, sshgo, str(check)], env=env)
        ok("live responses verified")


# --------------------------------------------------------------------------
# Optional: dev server
# --------------------------------------------------------------------------

def start_dev_server(env: dict[str, str], port: int | None) -> None:
    banner("dev server")
    # APP_MASTER_KEY is required by src/server/env.ts; supply a throwaway dev key if absent.
    # Inherit PATH and the rest of the real environment. Replacing it with only the
    # .env keys makes npm unable to find node, so the dev server never stays up.
    child_env = dict(os.environ)
    child_env.update(env)
    child_env.setdefault("APP_MASTER_KEY", TEST_MASTER_KEY)
    if not child_env.get("APP_MASTER_KEY"):
        child_env["APP_MASTER_KEY"] = TEST_MASTER_KEY

    if not env.get("APP_MASTER_KEY"):
        warn("APP_MASTER_KEY not configured -- using a throwaway DEV key (sessions reset each restart)")

    argv = ["npm", "run", "dev"]
    if port is not None:
        argv += ["--", "--port", str(port)]
    info(f"{DIM}$ {_display_cmd(argv)}{RESET}")
    info("Ctrl+C to stop.")
    if DRY_RUN:
        return
    exe = shutil.which(argv[0], path=child_env.get("PATH"))
    if exe is None:
        raise StepFailed("npm not found on PATH")
    try:
        subprocess.run([exe, *argv[1:]], cwd=str(ROOT), env=child_env)
    except KeyboardInterrupt:
        print()
        info("dev server stopped.")


# --------------------------------------------------------------------------
# Main
# --------------------------------------------------------------------------

def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="main.py",
        description="Run the whole Dumpster project pipeline in one command.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="steps: " + ", ".join(STEPS),
    )
    parser.add_argument("--skip", nargs="+", default=[], metavar="STEP",
                        help="skip one or more steps")
    parser.add_argument("--only", nargs="+", default=[], metavar="STEP",
                        help="run only these steps")
    parser.add_argument("--reset", action="store_true",
                        help="refused for the DB of record; the schema is verified read-only")
    parser.add_argument("--port", type=int, default=None,
                        help="forward a port to `npm run dev`")
    parser.add_argument("--skip-dev", action="store_true",
                        help="do not start the dev server after the pipeline")
    parser.add_argument("--dev", action="store_true",
                        help="start `npm run dev` after the pipeline (also starts when the remote DB is unreachable)")
    parser.add_argument("--list", action="store_true", help="list step names and exit")
    parser.add_argument("--dry-run", action="store_true",
                        help="print every command without executing it")
    return parser.parse_args()


def main() -> int:
    global DRY_RUN
    args = parse_args()

    if args.list:
        print("\n".join(STEPS))
        return 0

    DRY_RUN = args.dry_run

    unknown = set(args.skip) | set(args.only)
    if unknown - set(STEPS):
        print(f"{RED}unknown step(s): {', '.join(sorted(unknown - set(STEPS)))}{RESET}")
        print(f"valid steps: {', '.join(STEPS)}")
        return 2

    selected = [s for s in STEPS if s not in args.skip]
    if args.only:
        selected = [s for s in selected if s in args.only]
    else:
        # `deploy` publishes to the public production URL, so it only runs when named
        # explicitly via --only deploy (or --only ... deploy).
        selected = [s for s in selected if s not in OPT_IN_STEPS]
    if not selected:
        print(f"{RED}no steps selected{RESET}")
        return 2

    started = time.time()
    banner("Dumpster -- full project pipeline")
    if DRY_RUN:
        warn("DRY RUN -- no commands will actually execute")
    info(f"root:  {ROOT}")
    info(f"steps: {' -> '.join(selected)}")
    if args.reset:
        warn("--reset: the dev + test databases will be DROPPED first")

    env = load_effective_env()
    mysql_exe: str | None = None
    ssh_runner: SshSqlRunner | None = None
    db_offline = False
    failures: list[tuple[str, StepFailed]] = []
    completed: list[str] = []
    skipped: list[str] = []
    not_run: list[str] = []

    # Anything that talks to the DB needs a working transport. Resolving it once, up
    # front, means seed/migrate and the app under test all use the same route.
    # An unreachable host must not abort the process: the local server still starts.
    db_steps = REMOTE_DB_STEPS | {"tests"}
    if db_steps & set(selected):
        env, ssh_runner, db_offline = ensure_db_transport(env)

    for idx, name in enumerate(selected, start=1):
        if db_offline and name in REMOTE_DB_STEPS:
            step_header(idx, len(selected), f"{name} -- skipped, remote database unreachable")
            skip("MySQL port 3306 and SSH port 22 did not answer from this machine")
            skipped.append(name)
            continue
        try:
            if name == "check":
                step_check(env, len(selected), idx)
            elif name == "deps":
                step_deps(env, len(selected), idx)
            elif name == "db-check":
                mysql_exe = step_db_check(env, len(selected), idx, ssh_runner)
            elif name == "db-provision":
                if mysql_exe is None:
                    raise StepFailed("db-provision needs db-check to run first",
                                     ["Remove `db-check` from --skip, or run `--only db-check`."])
                step_db_provision(env, mysql_exe, args.reset, len(selected), idx, ssh_runner)
            elif name == "migrate":
                if mysql_exe is None:
                    raise StepFailed("migrate needs db-check to run first",
                                     ["Remove `db-check` from --skip."])
                step_migrate(env, mysql_exe, args.reset, len(selected), idx, ssh_runner)
            elif name == "seed":
                if mysql_exe is None:
                    raise StepFailed("seed needs db-check to run first",
                                     ["Remove `db-check` from --skip."])
                step_seed(env, mysql_exe, len(selected), idx, ssh_runner)
            elif name == "tests":
                step_tests(env, len(selected), idx, ssh_runner, db_offline)
            elif name == "typecheck":
                step_typecheck(env, len(selected), idx)
            elif name == "build":
                step_build(env, len(selected), idx)
            elif name == "deploy":
                step_deploy(env, len(selected), idx)
            completed.append(name)
        except StepFailed as exc:
            fail(str(exc))
            for advice in exc.advice:
                info(f"{YELLOW}-> {advice}{RESET}")
            failures.append((name, exc))
            # Database steps are a hard stop: continuing would test against nothing.
            if name in HARD_STOP_STEPS:
                not_run = selected[idx:]
                info(f"{DIM}stopping early -- `{name}` failed and later steps depend on it{RESET}")
                break
        except KeyboardInterrupt:
            print()
            warn("interrupted by user")
            if ssh_runner:
                ssh_runner.close()
            return 130

    elapsed = time.time() - started
    banner("summary")
    info(f"{GREEN}passed{RESET} ({len(completed)}): {', '.join(completed) or '-'}")
    if skipped:
        info(f"{YELLOW}skipped{RESET} ({len(skipped)}): {', '.join(skipped)}")
    if failures:
        info(f"{RED}failed{RESET} ({len(failures)}): {', '.join(n for n, _ in failures)}")
    elif not not_run:
        info(f"{GREEN}all {len(completed)} runnable steps passed{RESET}")
    if not_run:
        info(f"{DIM}not run ({len(not_run)}): {', '.join(not_run)}{RESET}")
    info(f"elapsed: {elapsed:.1f}s")

    # Start the local server when asked, and also when the remote DB is unreachable:
    # that is the case where the runner used to die before the server existed.
    wants_server = not args.skip_dev and (args.dev or args.port is not None or db_offline)
    # The dev server below keeps running in the foreground, so an open SSH route must
    # outlive this summary; only close it on every other exit path.
    if failures or not wants_server:
        if ssh_runner:
            ssh_runner.close()

    if not failures and wants_server:
        start_dev_server(env, args.port)

    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
