"""Purge Varnish and verify the LIVE site renders styled.

The asset URLs were previously cached WITH THE WRONG BODY (the challenge/HTML), so a purge is required
or the browser keeps getting the bad copy for these very URLs.
"""
import os
import sys
import time

import paramiko

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

HOST = os.environ["SSH_HOST"]
PORT = int(os.environ.get("SSH_PORT", "22"))
USER = os.environ["SSH_USER"]
PWD = os.environ["SSH_PASS"]
PUBLIC = "/home/1319127.cloudwaysapps.com/msscjqwszv/public_html"
URL = "phpstack-1319127-6601440.cloudwaysapps.com"
ADMIN = "/usr/bin/varnishadm -S /etc/varnish/secret -T 127.0.0.1:6082"

c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect(HOST, port=PORT, username=USER, password=PWD, timeout=25, allow_agent=False, look_for_keys=False)


def sh(cmd, timeout=200):
    _, so, se = c.exec_command(cmd, timeout=timeout)
    return so.read().decode("utf-8", "replace").strip(), se.read().decode("utf-8", "replace").strip()


print("=== 1) purge: host-wide, plus the asset URLs specifically ===")
out, _ = sh(f"{ADMIN} 'ban req.http.host == \"{URL}\"' 2>&1; echo host-banned")
print(" ", out)
# A URL-specific ban, so the previously-cached bad bodies are evicted even if a host ban raced.
out, _ = sh(f"{ADMIN} 'ban req.url ~ \"^/(assets/|favicon|robots)\"' 2>&1; echo assets-banned")
print(" ", out)
time.sleep(2)

print("\n=== 2) LIVE asset check through the PUBLIC url ===")
for a in ("assets/styles-gZ5psySV.css", "assets/index-ShqDn40W.js", "favicon.ico", "robots.txt"):
    out, _ = sh(f"curl -s -D /tmp/_h -o /tmp/_b --max-time 40 'https://{URL}/{a}'; "
                f"code=$(grep -o 'HTTP/[0-9.]* [0-9]*' /tmp/_h | tail -1); "
                f"ct=$(grep -i '^content-type' /tmp/_h | tr -d '\\r' | cut -d' ' -f2-); "
                f"cache=$(grep -i '^x-cache' /tmp/_h | tr -d '\\r' | cut -d' ' -f2-); "
                f"echo \"$code | $ct | cache=$cache | $(wc -c < /tmp/_b) bytes\"")
    print(f"  {a:36s} {out}")

print("\n=== 3) does the CSS body start like real Tailwind CSS? ===")
out, _ = sh(f"curl -s --max-time 40 'https://{URL}/assets/styles-gZ5psySV.css' | head -c 150")
print(" ", out)

print("\n=== 4) LIVE pages ===")
for path in ("/", "/about", "/how-it-works", "/dumpster-rental", "/api/v1/auth/me"):
    out, _ = sh(f"code=$(curl -s -o /tmp/_p -w '%{{http_code}}' --max-time 40 'https://{URL}{path}'); "
                f"echo \"$code $(wc -c < /tmp/_p) bytes\"")
    print(f"  {path:22s} {out}")

print("\n=== 5) FINAL: does the served HTML reference an asset that now returns real CSS? ===")
out, _ = sh(f"curl -s --max-time 40 'https://{URL}/' > /tmp/_live; "
            f"css=$(grep -o '/assets/styles-[A-Za-z0-9]*\\.css' /tmp/_live | head -1); "
            f"echo \"  html references: $css\"; "
            f"resp=$(curl -s -o /dev/null -w '%{{http_code}} %{{content_type}}' --max-time 40 "
            f"'https://{URL}$css'); "
            f"echo \"  that URL returns: $resp\"")
print(out)

c.close()
