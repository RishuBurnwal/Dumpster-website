"""Final state check: replica integrity, live site, and no scope violations.

Run this as the closing gate for the deploy work. Read-only.
"""
import os
import hashlib
import subprocess
import sys
from pathlib import Path

import paramiko

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = Path(r"C:\Users\rishu\Desktop\Dumpster")
DEST = ROOT / "_replica" / "public_html"
HOST = os.environ["SSH_HOST"]
PORT = int(os.environ.get("SSH_PORT", "22"))
USER = os.environ["SSH_USER"]
PWD = os.environ["SSH_PASS"]
PUBLIC = "/home/1319127.cloudwaysapps.com/msscjqwszv/public_html"
URL = "phpstack-1319127-6601440.cloudwaysapps.com"

c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect(HOST, port=PORT, username=USER, password=PWD, timeout=25, allow_agent=False, look_for_keys=False)


def sh(cmd, timeout=300):
    """Run a command over SSH. Returns (stdout, stderr) as decoded strings."""
    _, so, se = c.exec_command(cmd, timeout=timeout)
    return so.read().decode("utf-8", "replace"), se.read().decode("utf-8", "replace")


print("=== 1) replica still byte-identical to the server? ===")
so, _ = sh(f"cd {PUBLIC} && find . -type f ! -path './server/node_modules/*' "
           f"! -name '.env' ! -name 'deploy.json' -exec sha256sum {{}} \\; | sort -k2")
mismatch, missing, checked = [], [], 0
for ln in so.strip().splitlines():
    parts = ln.split(None, 1)
    if len(parts) != 2:
        continue
    rhash, rel = parts[0], parts[1].lstrip("./")
    local = DEST / rel
    checked += 1
    if not local.exists():
        missing.append(rel)
    elif hashlib.sha256(local.read_bytes()).hexdigest() != rhash:
        mismatch.append(rel)
print(f"  checked {checked} deployed files")
print(f"  missing in replica : {len(missing)} {missing}")
print(f"  hash mismatch      : {len(mismatch)} {mismatch}")
print(f"  BYTE-IDENTICAL: {not missing and not mismatch}")

print("\n=== 2) Node server alive? ===")
out, _ = sh("pgrep -f 'node server/index.mjs' >/dev/null && echo 'RUNNING' || echo 'NOT RUNNING'; "
            "ss -lntp 2>/dev/null | grep -q ':3000' && echo 'port 3000 LISTEN' || echo 'port 3000 closed'")
print(" ", out.replace("\n", " | "))

print("\n=== 2b) is the RUNNING process newer than the deployed bundle? ===")
# A `tar -xzf` on top of a running server replaces the files but NOT the process: Node keeps serving
# the old bundle from memory. That makes a live 200 meaningless as proof of the new build, and it hid
# BUG-026 (a missing APP_MASTER_KEY) behind 21h-old code. So compare the process start time against
# the artifact mtime and fail loudly when the process predates the upload.
out, _ = sh(
    # Match the node BINARY, not the bash wrapper that launched it: `pgrep -f` also matches the
    # `-c ... setsid nohup node server/index.mjs` shell, whose /proc start time tracks the shell, not
    # the server. `pgrep -ax node` shows real node pids WITH their cmdline, so the first field is the
    # pid and the rest picks the server. Single pipeline, robust over the SSH exec channel.
    "line=$(pgrep -ax node | grep 'server/index.mjs' | head -1); "
    "pid=${line%% *}; "
    f"bundle=$(stat -c %Y {PUBLIC}/server/_ssr/ssr.mjs 2>/dev/null || echo 0); "
    "if [ -n \"$pid\" ]; then start=$(stat -c %Y /proc/$pid 2>/dev/null || echo 0); "
    "echo \"pid=$pid process_start=$start bundle_mtime=$bundle\"; "
    "if [ \"$start\" -ge \"$bundle\" ]; then echo STALE-CHECK-OK; "
    "else echo STALE-PROCESS-RUNNING-OLD-CODE; fi; "
    "else echo 'no node server process found'; fi")
print(" ", out.replace("\n", " | "))
if "STALE-PROCESS-RUNNING-OLD-CODE" in out:
    print("  FATAL: the running server predates the uploaded bundle — it is serving the PREVIOUS build.")
    print("         Restart it, then re-run this check:")
    print(f"           ssh <host> \"pkill -f 'node server/index.mjs'; cd {PUBLIC} && "
          "PORT=3000 NODE_ENV=production setsid nohup node server/index.mjs "
          "> /tmp/dumpster.log 2>&1 < /dev/null &\"")
    sys.exit(1)

print("\n=== 3) live responses ===")
for path in ("/", "/about", "/how-it-works", "/dumpster-rental", "/api/v1/auth/me"):
    out, _ = sh(f"code=$(curl -s -o /tmp/_f -w '%{{http_code}}' --max-time 40 'https://{URL}{path}'); "
                f"echo \"$code $(wc -c < /tmp/_f)\"", timeout=60)
    print(f"  {path:24s} {out.strip()}")

print("\n=== 3b) STATIC ASSETS must return their real MIME type, not text/html ===")
# This is the gate for BUG-018. nginx's `try_files $uri $uri/ /index.php` only TESTS for a file and
# falls through to PHP otherwise, so if the docroot-level assets/ copy is missing, every asset is
# answered by the SSR app as text/html and the browser silently drops the stylesheet. The page still
# returns HTTP 200, so only a content-type check catches it.
for a, want in (("assets/styles-gZ5psySV.css", "text/css"),
                ("assets/index-ShqDn40W.js", "javascript"),
                ("favicon.ico", "image/"),
                ("robots.txt", "text/plain")):
    out, _ = sh(f"curl -s -o /dev/null -w '%{{http_code}} %{{content_type}} %{{size_download}}' "
                f"--max-time 40 'https://{URL}/{a}'", timeout=60)
    ok = want in out
    print(f"  {'OK ' if ok else 'BAD'} {a:32s} {out.strip()}")
    if not ok:
        print(f"      expected content-type to contain {want!r}")

print("\n=== 3c) no challenge page is being served for assets ===")
out, _ = sh(f"curl -s --max-time 40 'https://{URL}/assets/styles-gZ5psySV.css' | head -c 80")
print(" ", out.strip())
print("  (must look like CSS, not '<!DOCTYPE html>')")

print("\n=== 4) nothing outside the app scope was written ===")
out, _ = sh("ls -1 /home/1319127.cloudwaysapps.com/ | tr '\\n' ' '; echo; "
            "echo '--- sibling dir mtimes (must be untouched) ---'; "
            "for d in ccyfuqzvfj hhebenzcms pnrnggsdug; do "
            "printf '%s ' $d; stat -c '%y' /home/1319127.cloudwaysapps.com/$d 2>/dev/null | cut -d' ' -f1-2; done")
print(out)

print("\n=== 5) repo hygiene: scratch files gone, key files present ===")
for name in ("_deploy.tar.gz", "cache.log", "whyphp.log", "map.log", "verifyreplica.log"):
    p = ROOT / name
    print(f"  {'STILL PRESENT' if p.exists() else 'gone        '} {name}")
for rel in ("_replica/public_html/index.php", "_replica/README-REPLICA.md",
            "_replica/HOW-TO-UPDATE.md", "memory/deployed-state.md", "memory/deployed-manifest.txt",
            "tools/deploy/purge.py", "tools/deploy/replica.py", "tools/deploy/verifyreplica.py"):
    p = ROOT / rel
    print(f"  {'OK ' if p.exists() else 'MISSING'} {rel}")

c.close()
