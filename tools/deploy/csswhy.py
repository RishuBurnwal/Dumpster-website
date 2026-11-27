"""The CSS request returns 200 text/html of 12172 bytes instead of 76118 text/css.

Two candidate causes, and they need to be told apart:
  (a) Varnish cached the wrong body under this URL (the 12172-byte HTML looks like a Cloudways or
      PHP-generated page), or
  (b) nginx routes /assets/* into PHP-FPM, so the PHP front controller answers and returns the app's
      HTML shell instead of the static file.

Step 1 of the previous run is also unexplained: grepping the served HTML for `stylesheet` found
NOTHING and the `head -c 200` of /tmp/_h was empty, which suggests the live `/` body is not what we
think. Verify what `/` really returns before drawing conclusions.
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


print("=== 1) what does the LIVE / actually return now? ===")
out, _ = sh(f"curl -s -D /tmp/_rh -o /tmp/_rb --max-time 40 'https://{URL}/'; "
            f"echo -n 'status='; grep -o 'HTTP/[0-9.]* [0-9]*' /tmp/_rh | tail -1; "
            f"echo -n 'bytes='; wc -c < /tmp/_rb; "
            f"grep -iE '^(content-type|x-cache|age|x-served-by)' /tmp/_rh | tr -d '\\r' | sed 's/^/  /'; "
            f"echo '--- head 300 ---'; head -c 300 /tmp/_rb")
print(out)

print("\n=== 2) is the stylesheet link present in that body? ===")
out, _ = sh("grep -c 'stylesheet' /tmp/_rb; echo '---'; grep -o 'styles-[A-Za-z0-9]*\\.css' /tmp/_rb | head -3; "
            "echo '--- any <link at all? ---'; grep -o '<link[^>]*>' /tmp/_rb | head -5")
print(out)

print("\n=== 3) ORIGIN comparison for the CSS -- php or static? ===")
out, _ = sh(f"echo '--- origin :8086 (nginx) ---'; "
            f"curl -s -D /tmp/_o1 -o /tmp/_b1 --max-time 30 -H 'Host: {URL}' "
            f"'http://127.0.0.1:8086/assets/styles-gZ5psySV.css'; "
            f"grep -iE '^(HTTP|content-type|content-length|x-served-by)' /tmp/_o1 | tr -d '\\r'; "
            f"echo -n 'bytes='; wc -c < /tmp/_b1; "
            f"echo '--- node direct :3000 ---'; "
            f"curl -s -D /tmp/_o2 -o /tmp/_b2 --max-time 30 'http://127.0.0.1:3000/assets/styles-gZ5psySV.css'; "
            f"grep -iE '^(HTTP|content-type|content-length)' /tmp/_o2 | tr -d '\\r'; "
            f"echo -n 'bytes='; wc -c < /tmp/_b2")
print(out)

print("\n=== 4) is the PHP controller answering for /assets/ ? ===")
out, _ = sh(f"echo '--- origin, forcing a cache-buster so Varnish cannot answer ---'; "
            f"curl -s -D /tmp/_o3 -o /tmp/_b3 --max-time 30 -H 'Host: {URL}' "
            f"'http://127.0.0.1:8086/assets/styles-gZ5psySV.css?cb=$(date +%s%N)'; "
            f"grep -iE '^(HTTP|content-type|x-served-by)' /tmp/_o3 | tr -d '\\r'; "
            f"echo -n 'bytes='; wc -c < /tmp/_b3; "
            f"echo '--- does that body look like our app html? ---'; head -c 200 /tmp/_b3")
print(out)

print("\n=== 5) the 12172-byte body -- what IS it? ===")
out, _ = sh(f"curl -s --max-time 40 'https://{URL}/assets/styles-gZ5psySV.css' > /tmp/_cssresp; "
            f"echo -n 'bytes='; wc -c < /tmp/_cssresp; "
            f"echo '--- head 400 ---'; head -c 400 /tmp/_cssresp; "
            f"echo; echo '--- does it mention cloudways/php? ---'; "
            f"grep -ioE 'cloudways|php stack|front controller|tailwind' /tmp/_cssresp | sort -u")
print(out)

print("\n=== 6) nginx routing for /assets/ in the app conf (read-only) ===")
out, _ = sh(f"ls /home/1319127.cloudwaysapps.com/msscjqwszv/conf/ 2>/dev/null; "
            f"echo '--- grep assets/static rules ---'; "
            f"grep -rn 'assets\\|\\\\.css\\|location ~' /home/1319127.cloudwaysapps.com/msscjqwszv/conf/ 2>/dev/null | head -20")
print(out or "  (conf not readable)")

c.close()
