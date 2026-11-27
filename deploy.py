"""Deploy Yard Relay the same way a manual deploy does, with a live status screen.

    python deploy.py

Steps: production build, pack the tarball, upload it, restart Node, purge the
cache, then check the live site. The screen keeps a progress bar, a time bar,
and an upload bar. The password is never printed; the upload goes through
tools/deploy/sshgo.py, which is what supplies the server login.
"""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
LIVE = "https://phpstack-1319127-6601440.cloudwaysapps.com"
NODE_HINT = Path(
    r"C:\Users\rishu\AppData\Local\Programs\cursor\resources\app\resources\helpers"
)
BAR = 28
# A full run is usually a couple of minutes. The time bar fills across this
# window and stays full if the run goes longer; the clock keeps counting.
TIME_WINDOW = 150

STEPS = (
    ("build", "Building the site"),
    ("pack", "Packing the upload"),
    ("push", "Sending the site to the server"),
    ("restart", "Restarting the server"),
    ("purge", "Clearing the cache"),
    ("verify", "Checking the live site"),
)


class Screen:
    def __init__(self) -> None:
        self.started = time.monotonic()
        self.step = "build"
        self.step_started = self.started
        self.done: dict[str, float] = {}
        self.failed = ""
        self.sent = 0
        self.total = 0
        self.push_done = False
        self._lines = 0
        self._lock = threading.Lock()

    def mark(self, step: str) -> None:
        with self._lock:
            now = time.monotonic()
            if self.step and self.step not in self.done:
                self.done[self.step] = now - self.step_started
            self.step = step
            self.step_started = now
            if step != "push":
                self.sent = 0
                self.total = 0

    def finish_step(self) -> None:
        with self._lock:
            self.done[self.step] = time.monotonic() - self.step_started
            if self.step == "push":
                self.push_done = True

    def note_push(self, sent: int, total: int) -> None:
        with self._lock:
            self.sent = sent
            self.total = total

    def fail(self, step: str) -> None:
        with self._lock:
            self.failed = step
            self.done.setdefault(step, time.monotonic() - self.step_started)

    def snapshot(self) -> tuple[str, float, int, int, bool, dict[str, float], str]:
        with self._lock:
            return (
                self.step,
                time.monotonic() - self.started,
                self.sent,
                self.total,
                self.push_done,
                dict(self.done),
                self.failed,
            )

    def draw(self) -> None:
        step, elapsed, sent, total, push_done, done, failed = self.snapshot()
        names = [name for name, _ in STEPS]
        index = names.index(step) if step in names else 0
        # Completed steps count full. The active step counts half until it ends,
        # and the upload fills that half from the bytes actually sent.
        fraction = index / len(STEPS)
        if step in done:
            fraction = (index + 1) / len(STEPS)
        elif step == "push" and total > 0:
            fraction += (sent / total) / len(STEPS)
        elif step not in done:
            fraction += 0.45 / len(STEPS)
        fraction = min(1.0, fraction)
        if failed:
            fraction = index / len(STEPS)

        push_fraction = 1.0 if push_done else (sent / total if total else 0.0)
        time_fraction = min(1.0, elapsed / TIME_WINDOW)
        label = dict(STEPS).get(step, step)
        if failed:
            label = f"Stopped during {dict(STEPS).get(failed, failed)}"

        lines = [
            "Yard Relay deploy",
            LIVE,
            "",
            f"Progress  {bar(fraction, '=')}  {int(fraction * 100):3d}%",
            f"Time      {bar(time_fraction, '>')}  {clock(elapsed)}",
            f"Push      {bar(push_fraction, '#')}  {push_text(sent, total, push_done, step)}",
            f"Status    {label}",
        ]
        text = "\n".join(lines)
        if self._lines:
            sys.stdout.write(f"\033[{self._lines}A")
        sys.stdout.write("\033[0J")
        sys.stdout.write(text + "\n")
        sys.stdout.flush()
        self._lines = len(lines)


def bar(fraction: float, fill: str) -> str:
    filled = max(0, min(BAR, int(round(fraction * BAR))))
    return "[" + (fill * filled) + ("-" * (BAR - filled)) + "]"


def clock(seconds: float) -> str:
    whole = int(seconds)
    return f"{whole // 60:02d}:{whole % 60:02d}"


def push_text(sent: int, total: int, done: bool, step: str) -> str:
    if done:
        return "sent"
    if total <= 0:
        return "waiting" if step != "push" else "connecting"
    return f"{mb(sent)} / {mb(total)}"


def mb(size: int) -> str:
    return f"{size / 1024 / 1024:.1f} MB"


def enable_ansi() -> None:
    if os.name != "nt":
        return
    try:
        import ctypes

        handle = ctypes.windll.kernel32.GetStdHandle(-11)
        mode = ctypes.c_uint()
        if ctypes.windll.kernel32.GetConsoleMode(handle, ctypes.byref(mode)):
            ctypes.windll.kernel32.SetConsoleMode(handle, mode.value | 0x0004)
    except Exception:
        pass


def node_env() -> dict[str, str]:
    env = os.environ.copy()
    if shutil.which("node", path=env.get("PATH", "")):
        return env
    if (NODE_HINT / "node.exe").is_file():
        env["PATH"] = str(NODE_HINT) + os.pathsep + env.get("PATH", "")
    return env


def run_command(argv: list[str], screen: Screen, *, push: bool = False) -> tuple[int, list[str]]:
    env = node_env()
    if push:
        env["DEPLOY_PROGRESS"] = "1"
    proc = subprocess.Popen(
        argv,
        cwd=ROOT,
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    captured: list[str] = []

    def read_stdout() -> None:
        assert proc.stdout is not None
        for line in proc.stdout:
            captured.append(line)

    def read_stderr() -> None:
        assert proc.stderr is not None
        for line in proc.stderr:
            if line.startswith("PUSH "):
                parts = line.split()
                if len(parts) == 3 and parts[1].isdigit() and parts[2].isdigit():
                    screen.note_push(int(parts[1]), int(parts[2]))
                    continue
            captured.append(line)

    threads = (
        threading.Thread(target=read_stdout, daemon=True),
        threading.Thread(target=read_stderr, daemon=True),
    )
    for thread in threads:
        thread.start()
    try:
        while proc.poll() is None:
            screen.draw()
            time.sleep(0.2)
    except KeyboardInterrupt:
        proc.kill()
        raise
    for thread in threads:
        thread.join(timeout=2)
    screen.draw()
    return proc.returncode or 0, captured


def ssh(script: str) -> list[str]:
    return [sys.executable, str(ROOT / "tools" / "deploy" / "sshgo.py"), str(ROOT / "tools" / "deploy" / script)]


def current_assets() -> list[str]:
    folder = ROOT / ".output" / "public" / "assets"
    names = []
    for pattern in ("index-*.js", "search-results-*.js", "companies._slug-*.js"):
        found = sorted(folder.glob(pattern), key=lambda path: path.stat().st_mtime)
        if not found:
            raise SystemExit(f"Build is missing {pattern}. The production build did not finish.")
        names.append(found[-1].name)
    return names


def fetch(url: str) -> tuple[int, str, str]:
    request = urllib.request.Request(url, headers={"Cache-Control": "no-cache", "accept": "*/*"})
    try:
        with urllib.request.urlopen(request, timeout=40) as response:
            body = response.read().decode("utf-8", "replace")
            kind = response.headers.get("content-type", "")
            return response.status, kind, body
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", "replace")
        return exc.code, exc.headers.get("content-type", ""), body
    except urllib.error.URLError as exc:
        raise SystemExit(f"The live site could not be checked because {exc.reason}.") from exc


def verify_live(screen: Screen, assets: list[str]) -> None:
    screen.mark("verify")
    screen.draw()
    home_names = [name for name in assets if not name.startswith("companies.")]
    company_names = [name for name in assets if name.startswith("companies.")]

    status, _, html = fetch(LIVE + "/")
    if status != 200:
        raise SystemExit(f"The live homepage returned HTTP {status}, so this build could not be confirmed.")
    missing = [name for name in home_names if name not in html]
    if missing:
        raise SystemExit(
            "The live homepage is still serving an older build. It does not include "
            + ", ".join(missing)
            + "."
        )

    page_status, _, page = fetch(f"{LIVE}/companies/local-dumpster-411?area=08053")
    if page_status != 200 or "Local Dumpster 411" not in page:
        raise SystemExit(
            f"The pinned company page returned HTTP {page_status} and did not show Local Dumpster 411."
        )
    missing_company = [name for name in company_names if name not in page]
    if missing_company:
        raise SystemExit(
            "The company page is still serving an older build. It does not include "
            + ", ".join(missing_company)
            + "."
        )

    for name in assets:
        asset_status, asset_type, _ = fetch(f"{LIVE}/assets/{name}")
        if asset_status != 200 or "javascript" not in asset_type:
            raise SystemExit(
                f"The live file /assets/{name} came back as HTTP {asset_status} ({asset_type or 'no type'})."
            )
    screen.finish_step()
    screen.draw()


WHY = {
    "build": "The build did not finish, so nothing was uploaded.",
    "pack": "The upload package could not be prepared, so nothing was sent.",
    "push": "The push did not finish, so the server was not updated.",
    "restart": "The files reached the server, but the server did not restart.",
    "purge": "The new files are on the server, but the cache was not cleared.",
    "verify": "The upload finished, but the live site is not serving this build.",
}


def tail(lines: list[str]) -> str:
    kept = []
    for line in lines:
        text = line.strip()
        if not text or "SSH_PASS" in text or "password" in text.lower():
            continue
        kept.append(text)
    return "\n".join(kept[-12:])


def report_failure(step: str, detail: str) -> None:
    print()
    print(WHY.get(step, "The deploy stopped."))
    print("Reason:")
    print(detail.strip() or "The command exited without an error message.")


def main() -> int:
    enable_ansi()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    screen = Screen()
    screen.draw()
    try:
        vite_js = ROOT / "node_modules" / "vite" / "bin" / "vite.js"
        node = shutil.which("node", path=node_env().get("PATH", ""))
        if node is None or not vite_js.is_file():
            raise SystemExit("vite is not installed. Run npm install in the project first.")

        screen.mark("build")
        code, output = run_command([node, str(vite_js), "build"], screen)
        if code != 0:
            screen.fail("build")
            screen.draw()
            report_failure("build", tail(output))
            return code
        screen.finish_step()

        if not (ROOT / ".output" / "server" / "index.mjs").is_file():
            raise SystemExit("The build did not write .output/server/index.mjs.")
        assets = current_assets()

        for step, script in (("pack", "pack.py"), ("push", "push.py"), ("restart", "restart.py"), ("purge", "purge.py")):
            screen.mark(step)
            code, output = run_command(ssh(script), screen, push=step == "push")
            if code != 0:
                screen.fail(step)
                screen.draw()
                report_failure(step, tail(output))
                return code
            screen.finish_step()
            screen.draw()

        verify_live(screen, assets)
    except KeyboardInterrupt:
        print()
        print("Deploy cancelled.")
        return 130
    except SystemExit as exc:
        screen.fail(screen.step)
        screen.draw()
        report_failure(screen.step, str(exc))
        return 1

    _, elapsed, *_ = screen.snapshot()
    print()
    print("Deploy successful. You can check now.")
    print(LIVE)
    print("Checked " + ", ".join(assets))
    print(f"Finished in {clock(elapsed)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
