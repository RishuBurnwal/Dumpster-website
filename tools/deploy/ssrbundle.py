"""Report what the DEPLOYED bundle actually contains for the ESCAPE clause.

BUG-026 says a running Node process keeps serving the previous bundle out of memory, so "files were
uploaded" is not the same as "the new code serves". This script reads the file ON DISK on the server
and decodes the exact string the API will build, so a stale upload and a stale process are told apart.

Usage:
  python -X utf8 tools/deploy/ssrbundle.py
"""

import os
import sys

import paramiko

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

SSH_HOST = os.environ["SSH_HOST"]
SSH_PORT = int(os.environ.get("SSH_PORT", "22"))
SSH_USER = os.environ["SSH_USER"]
SSH_PASS = os.environ["SSH_PASS"]

BUNDLE = "/home/1319127.cloudwaysapps.com/msscjqwszv/public_html/server/_ssr/ssr.mjs"


def main() -> int:
    c = paramiko.SSHClient()
    c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    c.connect(SSH_HOST, port=SSH_PORT, username=SSH_USER, password=SSH_PASS, timeout=30)

    def run(cmd: str) -> tuple[str, str]:
        _i, o, e = c.exec_command(cmd, timeout=60)
        return o.read().decode("utf-8", "replace"), e.read().decode("utf-8", "replace")

    out, _ = run(f"ls -la {BUNDLE}; echo '---'; date -u")
    print(out)

    # Pull just the ESCAPE region so we can count backslashes at the byte level, unambiguously.
    out, _ = run(f"grep -o \"ESCAPE '[^']*'\" {BUNDLE} | sort | uniq -c")
    print("== ESCAPE literals as stored on disk ==")
    print(out or "   (none found)")

    # And the bytes, rendered as octal so shell/encoding cannot reinterpret them.
    out, _ = run(f"grep -m1 -o \"ESCAPE '[^']*'\" {BUNDLE} | od -c | head -4")
    print("== first ESCAPE literal, byte view ==")
    print(out)

    c.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
