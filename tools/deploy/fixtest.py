"""Two viable fixes. Test BOTH before choosing, and verify the Node bundle still resolves.

Root cause: nginx's docroot is public_html/, so a request for /assets/x.css is looked up at
public_html/assets/x.css. The bundle's assets currently live at public_html/public/assets/x.css,
because the Node bundle resolves its own asset table relative to the server dir (../public).

  Option A -- move static assets up so /assets/ hits them directly.
      public_html/public/*  ->  public_html/*
      nginx then serves /assets/x.css, /favicon.ico, /robots.txt as real files, natively.
      Risk: the bundle's `../public` resolution breaks, so the SSR asset table must be checked.

  Option B -- keep the layout and let the PHP controller serve static files itself.
      Risk: the controller must be careful about traversal, and every asset goes through PHP.

Test both on a COPY first (in /tmp), never touching the live docroot until the winner is proven.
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


def sh(cmd, timeout=300):
    _, so, se = c.exec_command(cmd, timeout=timeout)
    return so.read().decode("utf-8", "replace").strip(), se.read().decode("utf-8", "replace").strip()


print("=== 1) how does the bundle resolve its public assets? (authoritative) ===")
out, _ = sh(f"grep -o 'public-assets\\|public-assets-node\\|public-assets-data' {PUBLIC}/server/index.mjs | sort -u; "
            f"echo '--- the loader that reads them ---'; "
            f"grep -n 'public-assets-node' {PUBLIC}/server/index.mjs | head -5; "
            f"echo '--- does anything read ../public at RUNTIME? ---'; "
            f"grep -c '\\.\\./public' {PUBLIC}/server/index.mjs")
print(out)

print("\n=== 2) find the runtime asset-serving function ===")
out, _ = sh(f"grep -n 'readFile\\|createReadStream\\|assets' {PUBLIC}/server/index.mjs | "
            f"grep -i 'public\\|asset' | head -12")
print(out)

print("\n=== 3) OPTION A on a COPY: does moving public/* up break the bundle? ===")
out, _ = sh(f"rm -rf /tmp/optA && mkdir -p /tmp/optA && cd /tmp/optA && "
            f"cp -r {PUBLIC}/server . && cp -r {PUBLIC}/public ./_static_src && "
            f"cp {PUBLIC}/.env . && "
            f"echo '--- flat layout: assets at root ---'; "
            f"cp -r _static_src/* . 2>/dev/null; ls -1 | head -8; "
            f"echo '--- boot it ---'; "
            f"PORT=3466 timeout 8 node server/index.mjs 2>&1 | head -5")
print(out)

print("\n=== 4) OPTION B: does the Node server serve /public/assets/... ? ===")
out, _ = sh(f"echo -n '  node :3000 /public/assets/styles... => '; "
            f"curl -s -o /dev/null -w '%{{http_code}} %{{content_type}}\\n' --max-time 20 "
            f"'http://127.0.0.1:3000/public/assets/styles-gZ5psySV.css'; "
            f"echo -n '  node :3000 /assets/styles...        => '; "
            f"curl -s -o /dev/null -w '%{{http_code}} %{{content_type}}\\n' --max-time 20 "
            f"'http://127.0.0.1:3000/assets/styles-gZ5psySV.css'")
print(out)

print("\n=== 5) what path does the HTML actually request? ===")
out, _ = sh(f"curl -s --max-time 30 'http://127.0.0.1:3000/' | grep -o 'href=\"[^\"]*\\.css\"' | head -3; "
            f"echo '--- and script srcs ---'; "
            f"curl -s --max-time 30 'http://127.0.0.1:3000/' | grep -o 'src=\"[^\"]*\\.js\"' | head -3")
print(out)

print("\n=== 6) OPTION A viability: would nginx find the file at the docroot? ===")
out, _ = sh(f"echo 'After moving, /assets/styles-gZ5psySV.css would live at:'; "
            f"echo '  {PUBLIC}/assets/styles-gZ5psySV.css'; "
            f"echo 'nginx docroot is public_html/, so try_files $uri would MATCH a real file.'; "
            f"echo '--- proof: a real file at docroot/assets/ is served natively ---'; "
            f"mkdir -p {PUBLIC}/__probe_assets && cp {PUBLIC}/public/assets/styles-gZ5psySV.css "
            f"{PUBLIC}/__probe_assets/probe.css && "
            f"curl -s -o /dev/null -w '  native serve => %{{http_code}} %{{content_type}}\\n' --max-time 20 "
            f"-H 'Host: {URL}' 'http://127.0.0.1:8086/__probe_assets/probe.css'; "
            f"rm -rf {PUBLIC}/__probe_assets")
print(out)

c.close()
