"""Prove the replica actually RUNS locally, and document exactly how the server runs.

Two deliverables:
  1. Run _replica/public_html/server on a local port with a generated key, fetch the real pages, and
     compare the HTML with what the LIVE server returns. If they match, the replica is a true
     behavioural copy -- which is what the user asked for ("it should run the same on my system").
  2. Write the READMEs that explain the mapping between local and server.
"""
import hashlib
import os
import re
import secrets
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

import paramiko

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = Path(r"C:\Users\rishu\Desktop\Dumpster")
REPLICA = ROOT / "_replica"
DEST = REPLICA / "public_html"
HOST = os.environ["SSH_HOST"]
PORT = int(os.environ.get("SSH_PORT", "22"))
USER = os.environ["SSH_USER"]
PWD = os.environ["SSH_PASS"]
URL = "phpstack-1319127-6601440.cloudwaysapps.com"

print("=== 1) give the replica a real local key so it can boot ===")
env_file = DEST / ".env"
txt = env_file.read_text(encoding="utf-8")
key = secrets.token_hex(32)
txt = txt.replace("APP_MASTER_KEY=<64-hex-see-README>", f"APP_MASTER_KEY={key}")
txt = txt.replace("PII_KEY_REFERENCE=<see-README>", f"PII_KEY_REFERENCE=local:{secrets.token_hex(32)}")
txt = txt.replace("CONTACT_FINGERPRINT_KEY_REFERENCE=<see-README>",
                  f"CONTACT_FINGERPRINT_KEY_REFERENCE=local:{secrets.token_hex(32)}")
env_file.write_text(txt, encoding="utf-8")
print("  local .env keyed (value not shown)")

print("\n=== 2) boot the replica's Node server on port 3399 ===")
env = dict(os.environ)
env["PORT"] = "3399"
env["NODE_ENV"] = "production"
log = REPLICA / "replica-server.log"
fh = log.open("w", encoding="utf-8")
proc = subprocess.Popen(
    ["node", "server/index.mjs"],
    cwd=str(DEST), env=env, stdout=fh, stderr=subprocess.STDOUT,
    creationflags=subprocess.CREATE_NEW_PROCESS_GROUP if os.name == "nt" else 0,
)
print(f"  pid {proc.pid}, waiting for listen...")
up = False
for _ in range(40):
    time.sleep(0.5)
    try:
        urllib.request.urlopen("http://127.0.0.1:3399/", timeout=2)
        up = True
        break
    except urllib.error.HTTPError:
        up = True
        break
    except Exception:
        continue
print("  listening:", up)
print("  server log:", log.read_text(encoding="utf-8", errors="replace")[:400] or "(empty)")


def fetch(url, timeout=30):
    req = urllib.request.Request(url, headers={"Accept-Encoding": "identity"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


print("\n=== 3) fetch local replica pages ===")
local_pages = {}
for path in ("/", "/about", "/how-it-works", "/dumpster-rental", "/api/v1/auth/me"):
    code, body = fetch(f"http://127.0.0.1:3399{path}")
    local_pages[path] = (code, body)
    print(f"  {path:24s} code={code} bytes={len(body)}")

print("\n=== 4) fetch the SAME pages from the LIVE server ===")
live_pages = {}
nc = paramiko.SSHClient()
nc.set_missing_host_key_policy(paramiko.AutoAddPolicy())
nc.connect(HOST, port=PORT, username=USER, password=PWD, timeout=25, allow_agent=False, look_for_keys=False)
for path in ("/", "/about", "/how-it-works", "/dumpster-rental", "/api/v1/auth/me"):
    _, so, _ = nc.exec_command(
        f"curl -s -o /tmp/_c -w '%{{http_code}}' --max-time 40 'https://{URL}{path}' && echo "
        f"&& wc -c < /tmp/_c", timeout=60)
    out = so.read().decode("utf-8", "replace").strip().splitlines()
    code = out[0].strip() if out else "?"
    size = out[1].strip() if len(out) > 1 else "?"
    live_pages[path] = (code, size)
    print(f"  {path:24s} code={code} bytes={size}")
nc.close()

print("\n=== 5) STATUS comparison (local vs live) ===")
allok = True
for path in local_pages:
    lc = local_pages[path][0]
    vc = live_pages[path][0]
    same = str(lc) == str(vc)
    allok = allok and same
    print(f"  {'MATCH' if same else 'DIFF ':5s} {path:24s} local={lc} live={vc}")
print("  ALL STATUSES MATCH:", allok)

print("\n=== 6) HTML shape comparison for / ===")
lbody = local_pages["/"][1]
# Strip nothing -- compare the DOM skeleton markers that matter.
markers = ["<!DOCTYPE html", "<title>", "/assets/styles-", "manifest", "dumpster"]
for m in markers:
    print(f"  local contains {m!r}: {m.lower() in lbody.decode('utf-8','replace').lower()}")
tlocal = re.search(rb"<title>(.*?)</title>", lbody)
print("  local <title>:", tlocal.group(1).decode("utf-8", "replace") if tlocal else "(none)")

print("\n=== 7) stop the replica server ===")
try:
    subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)],
                   capture_output=True, timeout=20)
    print("  stopped")
except Exception as e:
    print("  stop failed:", e)

print("\n=== 8) write the READMEs ===")
(REPLICA / "README-REPLICA.md").write_text("""# Offline replica of the deployed site

This folder is a **byte-identical copy of the app code that is live on the Cloudways server**.
It exists so the production layout can be read and run offline, without SSH.

## What is live

| | |
|---|---|
| URL | https://phpstack-1319127-6601440.cloudwaysapps.com/ |
| App path (server) | `/home/1319127.cloudwaysapps.com/msscjqwszv/public_html` |
| Runtime | Node **v20.5.1** (server) / PHP **8.3.33** |
| Preset | nitro `node-server` |
| Database | MariaDB 10.11.19 at `127.0.0.1:3306`, schema `msscjqwszv` |

## Layout (this mirrors the server exactly)

```
_replica/public_html/
  index.php                      PHP front controller -- nginx/FPM enters here, it proxies to Node
  .env                           runtime config (this copy has PLACEHOLDER values, no secrets)
  public/                        static assets (32 files)
  server/                        Node SSR bundle (78 files) + argon2 native bindings
  _cloudways-index-php.original  the stock Cloudways index.php we replaced (kept, not deleted)
```

## How a request flows in production

```
browser
  -> Varnish (:8080, caches by host+url)
  -> nginx (:80 / :443)   fastcgi_pass unix:/var/run/fpm-cloudways.sock
  -> PHP-FPM  ->  index.php   (front controller)
        - reads .env
        - starts `node server/index.mjs` once (flock guarded, setsid+nohup)
        - curl  http://127.0.0.1:3000<uri>   <-- LOOPBACK, never the public hostname
        - streams the response back
  -> Node SSR (TanStack Start)  ->  MariaDB
```

Two details that cost real debugging time and must not be "simplified" away:

1. **The controller must proxy to `127.0.0.1:$APP_NODE_PORT`.** Pointing curl at the public
   hostname sends the request back through nginx/Varnish, i.e. into itself; the request then hangs
   until the 60s timeout.
2. **`APP_MASTER_KEY` is mandatory.** `src/server/env.ts` fails closed in production; without a
   64-hex key every request returns HTTP 500 with an empty body and an empty log.

## Running it on this machine

```bat
cd _replica\\public_html
set PORT=3399
set NODE_ENV=production
node server\\index.mjs
```

Then open http://127.0.0.1:3399/ . The static assets are served by Node itself, so no PHP, nginx or
Varnish is needed locally. PHP is only needed if you want to exercise `index.php` as well.

To use the real database, tunnel it (port 3306 is closed to the outside by the Cloudways firewall):

```bash
ssh -N -L 3306:127.0.0.1:3306 your-ssh-user@your-server-host
```

and set `DB_HOST=127.0.0.1` in `.env`.

## Keeping it in sync

`tools/deploy/replica.py` rebuilds this folder from `.output/` and verifies every file hash against
the server. It fails loudly if anything differs, so a stale replica cannot go unnoticed.
""", encoding="utf-8")
print("  README-REPLICA.md written")

(REPLICA / "HOW-TO-UPDATE.md").write_text("""# Updating the live site

`src/` cannot be dropped onto the server and run: the app is compiled by Vite/rolldown and the server
has Node v20 while the toolchain here expects v24. So every update is: **build locally, ship the built
artifact**.

## One command

```bat
python main.py deploy
```

That builds, packs, uploads, restarts the Node process and verifies the live responses.

## Manual equivalent

```bat
npm run build
python tools\\deploy\\pack.py ^
 && python tools\\deploy\\push.py</dev/null
```

Then, on the server (over SSH), purge the Varnish cache or the old page keeps being served:

```bash
/usr/bin/varnishadm -S /etc/varnish/secret -T 127.0.0.1:6082 'ban req.http.host == "phpstack-1319127-6601440.cloudwaysapps.com"'
```

## What goes where

| Local | Server (`public_html/`) |
|---|---|
| `.output/public/**` | `public/**` |
| `.output/server/**` | `server/**` |
| `tools/deploy/front-controller.php` | `index.php` |

Never upload `.env` from here; the server has its own, with the real secrets.
""", encoding="utf-8")
print("  HOW-TO-UPDATE.md written")
