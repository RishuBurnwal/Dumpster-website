"""Confirmed: the 12172-byte response is a Cloudways bot-challenge page ("One moment, please..."),
not our app and not a CSS problem. The origin serves the correct CSS (76118 bytes, text/css) and the
correct HTML (27165 bytes).

Why does a real browser get the challenge for the CSS but not for `/`?
  * `/` was already cached in Varnish from an earlier whitelisted request (x-cache: HIT), so the
    browser received the real page. The CSS URL was not cached, so the challenge fired for it.

Look at the actual protection config and the access log to see what triggers it, and confirm the
assets are fine at origin. Read-only.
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
SLOT = "/home/1319127.cloudwaysapps.com/msscjqwszv"
URL = "phpstack-1319127-6601440.cloudwaysapps.com"

c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect(HOST, port=PORT, username=USER, password=PWD, timeout=25, allow_agent=False, look_for_keys=False)


def sh(cmd, timeout=200):
    _, so, se = c.exec_command(cmd, timeout=timeout)
    return so.read().decode("utf-8", "replace").strip(), se.read().decode("utf-8", "replace").strip()


print("=== 1) the challenge page: where does it come from? ===")
out, _ = sh(f"curl -s --max-time 40 'https://{URL}/assets/styles-gZ5psySV.css' > /tmp/_c; "
            f"grep -ioE 'imunify|cloudflare|sucuri|captcha|challenge|cloudways|one moment' /tmp/_c | sort -u; "
            f"echo '--- any form/action? ---'; grep -oE '<form[^>]*>|action=\"[^\"]*\"|name=\"[^\"]*\"' /tmp/_c | head -10")
print(out)

print("\n=== 2) Varnish VCL: what is exempt vs challenged? ===")
out, _ = sh(f"grep -nE 'assets|static|\\.css|\\.js|\\.ico|\\.png|Imunify|imunify|bot|challenge' "
            f"{SLOT}/conf/custom-recv.vcl | head -30")
print(out or "  (nothing)")

print("\n=== 3) does the CMS/app vcl exist elsewhere? ===")
out, _ = sh(f"ls -la {SLOT}/conf/; echo '--- sizes ---'; wc -l {SLOT}/conf/*.vcl 2>/dev/null")
print(out)

print("\n=== 4) the deployed custom-recv.vcl in full (small file) ===")
out, _ = sh(f"cat {SLOT}/conf/custom-recv.vcl 2>&1 | head -60")
print(out)

print("\n=== 5) app access log: what happened to the CSS request? ===")
out, _ = sh(f"tail -40 {SLOT}/logs/*access*.log 2>/dev/null | grep -i 'styles\\|assets' | tail -12; "
            f"echo '--- log files present ---'; ls -la {SLOT}/logs/ 2>/dev/null | head")
print(out)

print("\n=== 6) prove origin serves every asset correctly (bypassing Varnish entirely) ===")
out, _ = sh(f"fail=0; total=0; "
            f"for a in $(cd {PUBLIC}/public && find assets -type f | sed 's|^|/|'); do "
            f"total=$((total+1)); "
            f"code=$(curl -s -o /dev/null -w '%{{http_code}}' --max-time 15 -H 'Host: {URL}' "
            f"'http://127.0.0.1:8086$a'); "
            f"[ \"$code\" = \"200\" ] || {{ echo \"  FAIL $code $a\"; fail=$((fail+1)); }}; done; "
            f"echo \"  checked=$total failed=$fail\"")
print(out)

print("\n=== 7) content-type check for css/js at origin ===")
out, _ = sh(f"for a in assets/styles-gZ5psySV.css assets/index-ShqDn40W.js favicon.ico robots.txt; do "
            f"ct=$(curl -s -o /dev/null -w '%{{content_type}}' --max-time 15 -H 'Host: {URL}' "
            f"'http://127.0.0.1:8086/$a'); printf '  %-40s %s\\n' \"$a\" \"$ct\"; done")
print(out)

c.close()
