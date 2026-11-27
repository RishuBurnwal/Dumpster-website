"""Why does the page render as unstyled HTML? The markup is correct, so the CSS is failing.

The screenshot shows raw HTML: headings, links and lists all render but nothing is styled. In the
served markup the stylesheet is /assets/styles-gZ5psySV.css. So either that request 404s, returns HTML
instead of CSS, or is blocked by Varnish/nginx.

Read-only. Checks the asset both from the origin and through the public URL.
"""
import os
import sys

import paramiko

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

HOST = os.environ["SSH_HOST"]
PORT = int(os.environ.get("SSH_PORT", "22"))
USER = os.environ["SSH_USER"]
PWD = os.environ["SSH_PASS"]
PUBLIC = "/home/1319127.cloudwaysapps.com/msscjqwszv/public_html"
URL = "phpstack-1319127-6601440.cloudwaysapps.com"

c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect(HOST, port=PORT, username=USER, password=PWD, timeout=25, allow_agent=False, look_for_keys=False)


def sh(cmd, timeout=200):
    _, so, se = c.exec_command(cmd, timeout=timeout)
    return so.read().decode("utf-8", "replace").strip(), se.read().decode("utf-8", "replace").strip()


print("=== 1) what stylesheet does the LIVE html actually reference? ===")
out, _ = sh(f"curl -s --max-time 40 'https://{URL}/' > /tmp/_h; "
            f"grep -o '<link[^>]*stylesheet[^>]*>' /tmp/_h; "
            f"echo '--- all /assets/ refs in html ---'; "
            f"grep -o '/assets/[A-Za-z0-9._-]*' /tmp/_h | sort -u | head -20")
print(out)

print("\n=== 2) fetch that CSS from the PUBLIC url ===")
out, _ = sh(f"curl -s -D /tmp/_ch -o /tmp/_cb --max-time 40 'https://{URL}/assets/styles-gZ5psySV.css'; "
            f"echo -n 'status='; grep -o 'HTTP/[0-9.]* [0-9]*' /tmp/_ch | tail -1; "
            f"echo -n 'bytes='; wc -c < /tmp/_cb; "
            f"grep -iE '^(content-type|x-cache|age|server)' /tmp/_ch | tr -d '\\r' | sed 's/^/  /'; "
            f"echo '--- first 200 chars of the response ---'; head -c 200 /tmp/_cb")
print(out)

print("\n=== 3) does the file exist on disk, and on the origin directly? ===")
out, _ = sh(f"ls -la {PUBLIC}/public/assets/styles-gZ5psySV.css 2>&1; "
            f"echo '--- origin :8086 ---'; "
            f"curl -s -D /tmp/_oh -o /tmp/_ob --max-time 30 -H 'Host: {URL}' "
            f"'http://127.0.0.1:8086/assets/styles-gZ5psySV.css'; "
            f"echo -n 'status='; grep -o 'HTTP/[0-9.]* [0-9]*' /tmp/_oh | tail -1; "
            f"echo -n 'bytes='; wc -c < /tmp/_ob; "
            f"head -c 150 /tmp/_ob")
print(out)

print("\n=== 4) do the assets exist at all under public/? ===")
out, _ = sh(f"find {PUBLIC}/public -type f | sed 's|.*/public/||' | head -40")
print(out)

print("\n=== 5) every /assets/ file the html asks for -- do they all resolve? ===")
out, _ = sh(f"for a in $(grep -o '/assets/[A-Za-z0-9._-]*' /tmp/_h | sort -u); do "
            f"code=$(curl -s -o /dev/null -w '%{{http_code}}' --max-time 20 "
            f"'http://127.0.0.1:8086$a' -H 'Host: {URL}'); "
            f"printf '%s %s\\n' \"$code\" \"$a\"; done")
print(out)

c.close()
