"""Print the tail of the live SSR server log, to diagnose a request that returns 500.

A 500 from the API handler is deliberately generic to the client ("Something went wrong"), so the
only place the real reason appears is the server's own log. This reads it over SSH and prints the
last N lines, filtered to the interesting ones when a marker is given.

Usage:
  python -X utf8 tools/deploy/logs.py                 # last 40 lines
  python -X utf8 tools/deploy/logs.py 120             # last 120 lines
  python -X utf8 tools/deploy/logs.py 200 error       # last 200, then only lines matching 'error'
"""

import os
import re
import sys

import paramiko

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

SSH_HOST = os.environ["SSH_HOST"]
SSH_PORT = int(os.environ.get("SSH_PORT", "22"))
SSH_USER = os.environ["SSH_USER"]
SSH_PASS = os.environ["SSH_PASS"]

# The deploy starts the server as:  node server/index.mjs > /tmp/dumpster.log 2>&1
# so that is the authoritative log (confirmed from the running process cmdline).
CANDIDATES = [
    "/tmp/dumpster.log",
    "~/yard-relay/server.log",
    "/var/log/yard-relay/server.log",
]


def main() -> int:
    lines = sys.argv[1] if len(sys.argv) > 1 else "40"
    marker = sys.argv[2] if len(sys.argv) > 2 else ""

    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    client.connect(SSH_HOST, port=SSH_PORT, username=SSH_USER, password=SSH_PASS, timeout=30)

    def run(cmd: str) -> str:
        _in, out, err = client.exec_command(cmd, timeout=60)
        return out.read().decode("utf-8", "replace") + err.read().decode("utf-8", "replace")

    # Find which log file actually exists and is non-empty.
    find = run("ls -la " + " ".join(CANDIDATES) + " 2>/dev/null")
    print("== candidate logs ==")
    print(find.strip() or "   (none found at the usual paths)")

    # Also ask the running process which file it writes to, if any.
    proc = run("ps -eo args | grep -m1 '[s]erver/index.mjs'")
    print("== running process ==\n  " + proc.strip()[:180])

    target = None
    for cand in CANDIDATES:
        real = cand.replace("~", "/home/" + SSH_USER)
        if run(f"test -s {real} && echo yes").strip() == "yes":
            target = real
            break

    if not target:
        print("\nNo non-empty log file found. Trying journalctl and pm2 if present.")
        print(run("journalctl -n 40 --no-pager 2>/dev/null | tail -40 || true"))
        client.close()
        return 1

    print(f"\n== tail -n {lines} {target} ==")
    text = run(f"tail -n {lines} {target}")
    if marker:
        keep = [ln for ln in text.splitlines() if re.search(marker, ln, re.I)]
        print("\n".join(keep) if keep else f"   (no lines matched {marker!r})")
    else:
        print(text)

    client.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
