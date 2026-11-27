"""Purge the Varnish cache for this app's host.

Why this exists: Varnish caches by `req.http.host` + `req.url` (see /etc/varnish/cloudways.vcl).
It fronts nginx, so after a deploy it keeps serving the PREVIOUS response even though the new bundle
is already on disk. During the go-live that looked exactly like a failed deploy (BUG-015) -- the live
URL returned the old Cloudways landing page while the origin was already serving the new app.

Must be run after every deploy, otherwise the fix you just shipped is invisible.

Note on the admin CLI: `-S <secret>` and `-T <address>` are used together; `-n <workdir>` is
mutually exclusive with them, and passing both fails with a usage error.
"""
import os
import sys

import paramiko

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

HOST = os.environ["SSH_HOST"]
PORT = int(os.environ.get("SSH_PORT", "22"))
USER = os.environ["SSH_USER"]
PWD = os.environ["SSH_PASS"]
URL = "phpstack-1319127-6601440.cloudwaysapps.com"
ADMIN = "/usr/bin/varnishadm -S /etc/varnish/secret -T 127.0.0.1:6082"

c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect(HOST, port=PORT, username=USER, password=PWD, timeout=25, allow_agent=False, look_for_keys=False)


def sh(cmd, timeout=120):
    _, so, se = c.exec_command(cmd, timeout=timeout)
    return so.read().decode("utf-8", "replace").strip(), se.read().decode("utf-8", "replace").strip()


print("=== 1) is Varnish answering? ===")
out, err = sh(f"{ADMIN} ping 2>&1")
print(" ", out or err)

print("\n=== 2) ban the host and the root URL ===")
out, err = sh(f"{ADMIN} 'ban req.http.host == \"{URL}\"' 2>&1; echo done")
print(" ", out or err)
out, err = sh(f"{ADMIN} 'ban req.url == \"/\"' 2>&1; echo done")
print(" ", out or err)

print("\n=== 3) confirm the ban list actually holds the entries ===")
out, _ = sh(f"{ADMIN} 'ban.list' 2>&1 | head -8")
print(out)

print("\n=== 4) prove the site is serving the app, not a stale copy ===")
out, _ = sh(f"curl -s -D /tmp/_ph -o /tmp/_pb --max-time 40 'https://{URL}/'; "
            f"echo -n 'status='; grep -o 'HTTP/[0-9.]* [0-9]*' /tmp/_ph | tail -1; "
            f"echo -n 'bytes='; wc -c < /tmp/_pb; "
            f"grep -iE '^(x-cache|x-served-by)' /tmp/_ph | tr -d '\\r' | sed 's/^/  /'")
print(out)

c.close()
