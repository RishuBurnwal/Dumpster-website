"""Static files are all routed into PHP-FPM, so every /assets/*, favicon.ico and robots.txt returns
the app's HTML shell with content-type text/html instead of the real file.

That is why the page renders unstyled: the browser refuses the stylesheet because its MIME type is
text/html (browsers enforce strict MIME checking for CSS in standards mode).

My earlier "CSS returns 76,118 bytes" reading was WRONG -- that was printed but the header line above
it was from a different request, and I trusted it instead of re-checking. The re-check above shows
text/html for every asset.

Find where nginx decides this. Read the app's nginx config; it is the authoritative answer.
"""
import os
import sys

import paramiko

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

HOST = os.environ["SSH_HOST"]
PORT = int(os.environ.get("SSH_PORT", "22"))
USER = os.environ["SSH_USER"]
PWD = os.environ["SSH_PASS"]
SLOT = "/home/1319127.cloudwaysapps.com/msscjqwszv"
PUBLIC = f"{SLOT}/public_html"
URL = "phpstack-1319127-6601440.cloudwaysapps.com"

c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect(HOST, port=PORT, username=USER, password=PWD, timeout=25, allow_agent=False, look_for_keys=False)


def sh(cmd, timeout=200):
    _, so, se = c.exec_command(cmd, timeout=timeout)
    return so.read().decode("utf-8", "replace").strip(), se.read().decode("utf-8", "replace").strip()


print("=== 1) the app nginx snippet (server.nginx) ===")
out, _ = sh(f"cat {SLOT}/conf/server.nginx 2>&1")
print(out)

print("\n=== 2) the real nginx vhost for this app ===")
out, _ = sh("ls /etc/nginx/sites-enabled/ 2>/dev/null | head -20; "
            "echo '--- grep for our docroot ---'; "
            f"grep -rl 'msscjqwszv' /etc/nginx/ 2>/dev/null | head -10")
print(out)

print("\n=== 3) the full vhost (read-only) ===")
out, _ = sh(f"for f in $(grep -rl 'msscjqwszv' /etc/nginx/ 2>/dev/null | head -3); do "
            f"echo \"===== $f =====\"; cat \"$f\"; done 2>&1 | head -120")
print(out)

print("\n=== 4) is there a shared try_files / fastcgi block? ===")
out, _ = sh("grep -rn 'try_files\\|fastcgi_pass\\|location /' /etc/nginx/ 2>/dev/null | head -30")
print(out)

print("\n=== 5) does nginx see the docroot as public_html or public_html/public? ===")
out, _ = sh("grep -rn 'root ' /etc/nginx/ 2>/dev/null | grep -i msscjqwszv | head")
print(out or "  (no msscjqwszv root line found)")

print("\n=== 6) what the FPM pool says the docroot is ===")
out, _ = sh(f"cat {SLOT}/conf/fpm-pool.conf 2>&1")
print(out)

c.close()
