"""Push the tarball into the app's OWN tree and extract it into public_html/.

SAFETY:
  - Every remote path is scope-guarded (must be under the msscjqwszv app root).
  - index.php is backed up (renamed), never deleted.
  - Upload goes to the app's tmp/ first (inside our tree), then extracts into public_html/.
"""
import os
import sys
import time
from pathlib import Path

import paramiko

ROOT = Path(__file__).resolve().parent
# The tarball is written by pack.py next to the project root's .output/, not beside this script.
TAR = ROOT.parent.parent / "_deploy.tar.gz"

SSH_HOST = os.environ["SSH_HOST"]
SSH_PORT = int(os.environ.get("SSH_PORT", "22"))
SSH_USER = os.environ["SSH_USER"]
SSH_PASS = os.environ["SSH_PASS"]

APP_SLOT = "msscjqwszv"
# /home/master/applications is a SYMLINK to /home/1319127.cloudwaysapps.com.
# SFTP does not follow the symlink when opening files, so use the real path for SFTP
# and the symlinked path only for shell commands.
APP_ROOT = f"/home/master/applications/{APP_SLOT}"
APP_ROOT_REAL = f"/home/1319127.cloudwaysapps.com/{APP_SLOT}"
PUBLIC = f"{APP_ROOT}/public_html"
TMP = f"{APP_ROOT}/tmp"
TMP_REAL = f"{APP_ROOT_REAL}/tmp"
STAMP = "20260926"

FORBIDDEN = ("ccyfuqzvfj", "hhebenzcms", "pnrnggsdug", "/etc/", "private_html", "/ssl", "/conf")


def guard(p: str) -> str:
    for bad in FORBIDDEN:
        if bad in p:
            raise SystemExit(f"SCOPE VIOLATION: refusing to touch {p} (matches {bad!r})")
    allowed = (APP_ROOT, APP_ROOT_REAL)
    if not any(p == a or p.startswith(a + "/") for a in allowed):
        raise SystemExit(f"SCOPE VIOLATION: {p} is outside the app root {APP_ROOT}")
    return p


def guard_rel(p: str) -> str:
    """Guard an SFTP path: must stay inside our app slot, relative to the chrooted home."""
    for bad in FORBIDDEN:
        if bad in p:
            raise SystemExit(f"SCOPE VIOLATION: refusing to touch {p} (matches {bad!r})")
    prefix = f"applications/{APP_SLOT}"
    if not (p == prefix or p.startswith(prefix + "/")):
        raise SystemExit(f"SCOPE VIOLATION: SFTP path {p} is outside {prefix}")
    if p.startswith("/"):
        raise SystemExit(f"SCOPE VIOLATION: SFTP path must be relative, got {p}")
    return p


def run(c, cmd, timeout=180):
    _, so, se = c.exec_command(cmd, timeout=timeout)
    out = so.read().decode("utf-8", "replace")
    err = se.read().decode("utf-8", "replace")
    return so.channel.recv_exit_status(), out, err


c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect(SSH_HOST, port=SSH_PORT, username=SSH_USER, password=SSH_PASS, timeout=25,
          allow_agent=False, look_for_keys=False)
print("SSH connected")

# 1) upload to the app's own tmp/
#    NOTE: the SFTP subsystem is CHROOTED to the login user's home dir (/home/master), so SFTP
#    paths must be RELATIVE to ~ ("applications/..." not "/home/master/applications/...").
remote_tar = guard(f"{TMP}/_deploy.tar.gz")
sftp_rel = guard_rel(f"applications/{APP_SLOT}/tmp/_deploy.tar.gz")
sftp = c.open_sftp()
_last_report = 0.0


def _report_push(sent: int, total: int) -> None:
    """Byte progress for deploy.py. Quiet unless that runner asked for it."""
    global _last_report
    if os.environ.get("DEPLOY_PROGRESS") != "1":
        return
    now = time.monotonic()
    if sent != total and now - _last_report < 0.15:
        return
    _last_report = now
    sys.stderr.write(f"PUSH {sent} {total}\n")
    sys.stderr.flush()


sftp.put(str(TAR), sftp_rel, callback=_report_push)
sftp.close()
rc, out, err = run(c, f"ls -la {remote_tar} && sha256sum {remote_tar}")
print("uploaded:", out.strip() or err.strip())

# 2) back up index.php (rename, never delete) + any previous deploy manifest
rc, out, err = run(c, f"cd {guard(PUBLIC)} && "
                      f"if [ -f index.php ] && [ ! -f index.php.bak-{STAMP} ]; then mv index.php index.php.bak-{STAMP}; echo 'backed up index.php'; "
                      f"else echo 'index.php already backed up or absent'; fi")
print(out.strip() or err.strip())

# 3) extract into public_html/ (tar from inside the target so paths are relative)
rc, out, err = run(c, f"cd {guard(PUBLIC)} && tar -xzf {remote_tar} && echo EXTRACT_OK", timeout=300)
print("extract rc=", rc, out.strip() or err.strip())

# 3b) collapse the duplicated asset copy into hardlinks.
#     The tarball carries public/assets AND assets (same bytes) because nginx needs the docroot-level
#     copy while the Node bundle needs ../public. Replace the docroot copies with hardlinks to the
#     public/ originals so the data occupies disk once. If the link cannot be made (e.g. the two paths
#     turn out to be on different filesystems), keep the plain copy -- it is correct, just larger.
rc, out, err = run(c, f"cd {guard(PUBLIC)} && "
                      f"if [ -d public/assets ] && [ -d assets ]; then "
                      f"  find public/assets -type f | while IFS= read -r f; do "
                      f"    rel=${{f#public/assets/}}; "
                      f"    dir=$(dirname \"assets/$rel\"); "
                      f"    mkdir -p \"$dir\"; "
                      f"    ln -f \"$f\" \"assets/$rel\"; "
                      f"  done; "
                      f"  ln -f public/favicon.ico favicon.ico 2>/dev/null; "
                      f"  ln -f public/favicon-192.png favicon-192.png 2>/dev/null; "
                      f"  ln -f public/apple-touch-icon.png apple-touch-icon.png 2>/dev/null; "
                      f"  ln -f public/robots.txt robots.txt 2>/dev/null; "
                      f"  linked=$(find assets -type f -links +1 | wc -l); "
                      f"  total=$(find assets -type f | wc -l); "
                      f"  echo \"hardlinked $linked/$total asset files\"; "
                      f"else echo 'asset dirs missing -- skipped'; fi")
print(out.strip() or err.strip())

# 4) show the result
rc, out, err = run(c, f"ls -la {guard(PUBLIC)}")
print("=== public_html after deploy ===")
print(out)

rc, out, err = run(c, f"du -sh {guard(PUBLIC)}; find {guard(PUBLIC)} -type f | wc -l")
print("size/files:", out.strip() or err.strip())

# 5) clean the uploaded tarball
rc, out, err = run(c, f"rm -f {remote_tar} && echo cleaned")
print(out.strip())

c.close()
print("DONE")
