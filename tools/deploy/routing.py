"""The routing bug is in the host's nginx: /etc/nginx/conf.d/imunify360.conf has

    location / {
        try_files $uri $uri/ /index.php?$args;
        fastcgi_pass unix:/var/run/fpm-cloudways.sock;
    }

`try_files $uri` only TESTS existence; it does not serve the file. Every request that is not an exact
match falls through to /index.php, so our PHP controller answers for CSS, JS, favicon and robots too
and returns the app HTML shell with content-type text/html. Browsers then reject the stylesheet,
which is exactly the unstyled page in the screenshot.

I cannot edit /etc/nginx (root-owned, and out of scope). So the fix must live INSIDE public_html:
teach the front controller to serve real static files itself, and only proxy to Node for everything
else.

First confirm the docroot and whether a nesting approach is even needed.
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


print("=== 1) the full imunify360.conf (the authoritative routing file) ===")
out, _ = sh("cat /etc/nginx/conf.d/imunify360.conf 2>&1 | head -60")
print(out)

print("\n=== 2) which vhost includes it, and what root does that vhost set? ===")
out, _ = sh("grep -rn 'imunify360\\|include.*conf.d' /etc/nginx/sites-enabled/ 2>/dev/null | head; "
            "echo '--- the two sites-enabled entries ---'; ls -la /etc/nginx/sites-enabled/ | head")
print(out)

print("\n=== 3) root directive for our server_name ===")
out, _ = sh("awk '/server_name/ && /phpstack-1319127-6601440/ {found=1} "
            "found && /root /{print; found=0}' /etc/nginx/sites-enabled/* 2>/dev/null | head; "
            "echo '--- fallback: any root near our name ---'; "
            "grep -B3 -A3 'phpstack-1319127-6601440' /etc/nginx/sites-enabled/* 2>/dev/null | head -30")
print(out or "  (not readable)")

print("\n=== 4) THE DECISIVE TEST: does a real existing file at the docroot get served as itself? ===")
out, _ = sh(f"cd {PUBLIC} && echo 'PLAIN-STATIC-MARKER' > __static_test.txt && "
            f"sleep 1; "
            f"echo -n '  content-type: '; "
            f"curl -s -o /tmp/_st -w '%{{content_type}}' --max-time 20 -H 'Host: {URL}' "
            f"'http://127.0.0.1:8086/__static_test.txt'; echo; "
            f"echo -n '  bytes: '; wc -c < /tmp/_st; "
            f"echo -n '  body: '; head -c 60 /tmp/_st; echo; "
            f"rm -f __static_test.txt")
print(out)

print("\n=== 5) same test for a file that EXISTS at /assets/ (correct path) ===")
out, _ = sh(f"echo -n '  /public/assets/styles... via docroot: '; "
            f"curl -s -o /dev/null -w '%{{http_code}} %{{content_type}}\\n' --max-time 20 "
            f"-H 'Host: {URL}' 'http://127.0.0.1:8086/public/assets/styles-gZ5psySV.css' ; "
            f"echo '  (if that is text/css, then serving under /public/ works and only the PATH is wrong)'")
print(out)

print("\n=== 6) can the PHP user read the asset files? ===")
out, _ = sh(f"stat -c '%A %U:%G %n' {PUBLIC}/public/assets/styles-gZ5psySV.css {PUBLIC}/public/robots.txt; "
            f"echo '--- running php user ---'; id www-data 2>/dev/null | head -1")
print(out)

c.close()
