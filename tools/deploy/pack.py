"""Build the deploy tarball: .output/{public,server} + a server-side runtime .env.

The layout in the tarball is what public_html/ should end up looking like:
  public_html/
    assets/...      <- copy of public/assets, so nginx finds /assets/... at the DOCROOT
    favicon.ico     <- copy of public/favicon.ico, favicon-192.png, apple-touch-icon.png
    robots.txt      <- copy of public/robots.txt
    public/...      <- kept intact, because the Node bundle resolves "../public/..." from server/
    server/...      <- the Node SSR server (index.mjs)
    .env            <- runtime config the server reads (relative to its cwd)
    deploy.json     <- build metadata for verification
    index.php       <- PHP front controller, the entry nginx routes every request to

Why assets/ and favicon/robots exist TWICE
-------------------------------------------
nginx's docroot is public_html/ and its vhost does `try_files $uri $uri/ /index.php?$args`.
`try_files` only TESTS for a file; it does not serve one. So a request for /assets/x.css looks for
public_html/assets/x.css, and if it is missing the request falls through to index.php. The controller
proxies to Node, Node has no /assets route of its own (its asset table is keyed as ../public/...), so
the SSR app answers with the HTML shell and content-type text/html. Browsers then reject the
stylesheet, and the page renders unstyled.

The Node bundle cannot be moved: index.mjs hardcodes 32 paths as `"path": "../public/..."` relative to
the server dir. So public/ must stay beside server/, AND a second copy must exist at the docroot for
nginx to find. The deploy script hardlinks the two copies on the server (`cp -l`) so the bytes exist
once on disk.
"""
import json
import os
import subprocess
import tarfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
# PROJECT_ROOT, not ROOT: this script lives in tools/deploy/, but the build output (.output/), the
# source .env and the PHP entry template (_stage_php/) all sit at the project root two levels up.
PROJECT_ROOT = ROOT.parent.parent
ART = PROJECT_ROOT / ".output"
TAR = PROJECT_ROOT / "_deploy.tar.gz"

# ---- runtime .env for the SERVER ------------------------------------------
# DB: on this host the DB is local, so the app must connect to 127.0.0.1 (NOT the public IP,
# which is firewalled from outside anyway). Values are taken from the project .env.
src_env: dict[str, str] = {}
for name in (".env", ".env.local"):
    p = PROJECT_ROOT / name
    if p.exists():
        for line in p.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, _, v = line.partition("=")
                value = v.strip()
                if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
                    value = value[1:-1]
                src_env.setdefault(k.strip(), value)

db_name = src_env.get("DB_NAME", "msscjqwszv")
db_user = src_env.get("DB_USER", "msscjqwszv")
db_pass = src_env.get("DB_PASS", "")

# APP_MASTER_KEY: src/server/env.ts hard-requires a 64-hex key and throws on the first request
# without it (the bundle loads lazily, so the failure appears on a visit, not at boot). It MUST stay
# stable across deploys -- a new value silently invalidates existing sessions and every MFA/PII
# envelope encrypted with the old key. So reuse the project's key rather than generating one here.
app_master_key = src_env.get("APP_MASTER_KEY", "")
if not app_master_key:
    raise SystemExit(
        "APP_MASTER_KEY missing from .env — refusing to build a deploy that would 500 on every "
        "request. Generate one:\n"
        "  node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\"\n"
        "then add APP_MASTER_KEY=<64 hex chars> to the project .env"
    )
if len(app_master_key) != 64 or any(ch not in "0123456789abcdefABCDEF" for ch in app_master_key):
    raise SystemExit("APP_MASTER_KEY must be exactly 64 hex chars (see src/server/env.ts)")

runtime_env = f"""# RUNTIME config for the deployed server (generated {time.strftime('%Y-%m-%d %H:%M:%S')}).
# On this host MariaDB listens on 127.0.0.1:3306, so the app connects locally.
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME={db_name}
DB_USER={db_user}
DB_PASS={db_pass}
APP_ENV=production

# 64-hex app master key: MFA-secret envelopes, CSRF HMAC, PII envelopes (src/server/env.ts).
# Required at runtime; without it every request fails with a 500. Keep it stable across deploys.
APP_MASTER_KEY={app_master_key}

# --- front controller (index.php) settings ---
# The Node SSR server lives on loopback; nginx only ever talks to PHP-FPM, which proxies here.
APP_NODE_HOST=127.0.0.1
APP_NODE_PORT=3000
APP_NODE_BIN=/usr/bin/node
APP_PROXY_TIMEOUT=60
"""
mail_keys = sorted(
    k
    for k in src_env
    if k.startswith("SMTP_") or k.startswith("MAIL_") or k.startswith("ADMIN_")
)
if mail_keys:
    runtime_env += "\n# Quote mail. ADMIN_1_EMAIL, ADMIN_2_EMAIL, ... are the inboxes that get a new lead.\n"
    for key in mail_keys:
        value = src_env[key]
        if any(ch in value for ch in " #\t\"'"):
            value = '"' + value.replace("\\", "\\\\").replace('"', '\\"') + '"'
        runtime_env += f"{key}={value}\n"
if not db_pass:
    raise SystemExit("DB_PASS missing from .env — refusing to build a deploy without DB config")

# ---- pack ----------------------------------------------------------------
if TAR.exists():
    TAR.unlink()

meta = {
    "built_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
    "public_files": sum(1 for _ in (ART / "public").rglob("*") if _.is_file()),
    "server_files": sum(1 for _ in (ART / "server").rglob("*") if _.is_file()),
    "preset": json.loads((ART / "nitro.json").read_text(encoding="utf-8"))["preset"],
}

staging = PROJECT_ROOT / "_stage"
import shutil

if staging.exists():
    shutil.rmtree(staging)
staging.mkdir()

# The nitro node-server bundle resolves its assets RELATIVE TO THE SERVER ENTRY:
#   `"path": "../public/robots.txt"` from inside server/  ->  <root>/public/...
# So public/ must sit BESIDE server/, and the server entry's dirname is the base for "../public".
# Therefore the deployed layout is:
#   public_html/index.php      (PHP front controller -> proxies to Node)
#   public_html/.env           (runtime config)
#   public_html/public/        (static assets: css/js/robots.txt -- what the Node bundle reads)
#   public_html/server/        (Node SSR bundle; resolves ../public)
#   public_html/assets/        (the SAME assets again, at the docroot, for nginx -- see docstring)
#   public_html/favicon.ico    (docroot copy, for nginx)
#   public_html/robots.txt     (docroot copy, for nginx)
subprocess.run(["xcopy", str(ART / "public"), str(staging / "public"), "/E", "/I", "/Q", "/Y"],
               check=True, capture_output=True)
subprocess.run(["xcopy", str(ART / "server"), str(staging / "server"), "/E", "/I", "/Q", "/Y"],
               check=True, capture_output=True)

# The docroot-level mirror. tarfile cannot create hardlinks across a tarball boundary anyway, so
# these are plain copies in the tarball; push.py hardlinks them into place on the server.
def copy_tree(src: Path, dest: Path) -> None:
    dest.mkdir(parents=True, exist_ok=True)
    for item in src.iterdir():
        target = dest / item.name
        if item.is_dir():
            copy_tree(item, target)
        elif item.is_file():
            shutil.copy2(item, target)

copy_tree(ART / "public" / "assets", staging / "assets")
for name in ("favicon.ico", "favicon-192.png", "apple-touch-icon.png", "robots.txt"):
    src = ART / "public" / name
    if src.is_file():
        shutil.copy2(src, staging / name)

(staging / ".env").write_text(runtime_env, encoding="utf-8")
(staging / "deploy.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")

# The PHP front controller is the entry point nginx already routes to (see _stage_php/index.php).
php_entry = PROJECT_ROOT / "tools" / "deploy" / "front-controller.php"
if not php_entry.exists():
    raise SystemExit(f"missing front controller: {php_entry}")
shutil.copy2(php_entry, staging / "index.php")

with tarfile.open(TAR, "w:gz") as tf:
    for item in sorted(staging.iterdir()):
        tf.add(item, arcname=item.name)

size = TAR.stat().st_size
print(f"tarball: {TAR.name}  {size / 1024 / 1024:.2f} MB  -> {TAR}")
print("meta:", json.dumps(meta))
print("contents (top level):")
with tarfile.open(TAR) as tf:
    names = tf.getnames()
tops = sorted({n.split("/")[0] for n in names})
for t in tops:
    print("  ", t, f"({sum(1 for n in names if n == t or n.startswith(t + '/'))} entries)")
print("contains .env:", any(n == ".env" for n in names))
print("server entry present:", any(n == "server/index.mjs" for n in names))
