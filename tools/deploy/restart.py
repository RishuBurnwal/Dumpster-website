"""Restart the deployed Node SSR server so it loads the bundle that was just uploaded.

WHY THIS EXISTS (BUG-026):
  `push.py` extracts the tarball over `server/**` on disk, but a running Node process keeps serving
  the PREVIOUS bundle out of memory -- it never re-reads those files. So after a deploy the site can
  look perfectly healthy (HTTP 200 from every page) while actually running old code. That is exactly
  how a fatal missing `APP_MASTER_KEY` stayed hidden for 21 hours: the live process had started before
  the key requirement existed, so nothing failed until the first restart.

  The bundle is loaded lazily (`index.mjs`: `lazyService(() => import("./_ssr/ssr.mjs"))`), so a bad
  env does not fail at boot either -- it fails on the first request, with a 500. Restarting as part
  of the deploy, and verifying a real request afterwards, is what turns "files were uploaded" into
  "the new code is actually serving".

SAFETY:
  - Only processes whose cmdline contains `server/index.mjs` are stopped.
  - The launch is fully detached (setsid + nohup + closed stdin); otherwise the server dies with the
    SSH session.
  - Secrets are never printed; only presence/length of the master key is reported.
"""
import os
import sys
import time

import paramiko

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

SSH_HOST = os.environ["SSH_HOST"]
SSH_PORT = int(os.environ.get("SSH_PORT", "22"))
SSH_USER = os.environ["SSH_USER"]
SSH_PASS = os.environ["SSH_PASS"]

APP_SLOT = "msscjqwszv"
PUBLIC = f"/home/master/applications/{APP_SLOT}/public_html"

c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect(SSH_HOST, port=SSH_PORT, username=SSH_USER, password=SSH_PASS,
          timeout=25, allow_agent=False, look_for_keys=False)


def sh(cmd, timeout=200):
    _, so, se = c.exec_command(cmd, timeout=timeout)
    return (so.read().decode("utf-8", "replace") + se.read().decode("utf-8", "replace")).strip()


# ---- 1) fail early if the runtime env cannot boot the app ----------------
# Checking here means a bad .env is reported as a deploy problem, not discovered as a live 500 later.
key_line = sh(f"awk -F= '/^APP_MASTER_KEY=/{{print length($2)}}' {PUBLIC}/.env 2>/dev/null")
if not key_line.strip():
    raise SystemExit(
        "refusing to restart: APP_MASTER_KEY is missing from the deployed .env "
        "(every request would 500). pack.py should have written it — re-run the deploy."
    )
print(f"  APP_MASTER_KEY present (len={key_line.strip()})")

# ---- 2) stop the old process ---------------------------------------------
sh("pkill -f 'node server/index.mjs'; sleep 3")
still = sh("pgrep -ax node | grep 'server/index.mjs' || echo none")
print(f"  after stop: {still}")

# ---- 3) start detached ----------------------------------------------------
# exec_command with a trailing `&` is not enough -- the channel closing would kill it. setsid+nohup
# plus stdin from /dev/null detaches it from this SSH session for good (same pattern as setenv.py).
chan = c.get_transport().open_session()
chan.exec_command(f"cd {PUBLIC} && PORT=3000 NODE_ENV=production "
                  "setsid nohup node server/index.mjs > /tmp/dumpster.log 2>&1 < /dev/null & echo ok")
time.sleep(10)
chan.close()

running = sh("pgrep -ax node | grep 'server/index.mjs' || echo NOT-RUNNING")
print(f"  after start: {running}")
if "NOT-RUNNING" in running:
    print("  --- log ---")
    print(sh("tail -20 /tmp/dumpster.log") or "(empty)")
    raise SystemExit("server did not stay up after restart")

# ---- 4) prove it actually serves (not just that a process exists) ---------
code = sh("curl -s -o /tmp/_rst -w '%{http_code}' --max-time 40 http://127.0.0.1:3000/")
size = sh("wc -c < /tmp/_rst")
print(f"  direct request: code={code} bytes={size}")
if code != "200":
    print("  --- log ---")
    print(sh("tail -20 /tmp/dumpster.log") or "(empty)")
    raise SystemExit(f"server restarted but returned HTTP {code} on / — the new bundle is not healthy")

# `grep -c` prints "0" AND exits non-zero when nothing matches, so appending `|| echo 0` emits
# "0\n0" and a naive string compare reads that as staleness. `|| true` keeps only grep's own count,
# and summing the numeric lines reduces "0", "0\n0" and "" to the same answer.
stale_out = sh("grep -c 'missing APP_MASTER_KEY' /tmp/dumpster.log 2>/dev/null || true")
stale_hits = sum(int(line) for line in stale_out.split() if line.strip().isdigit())
if stale_hits:
    raise SystemExit(f"server log shows {stale_hits} APP_MASTER_KEY error(s) after restart")

c.close()
print("  OK server restarted on the new bundle")
