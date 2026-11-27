"""Create an offline REPLICA of the deployed server, so both sides can be compared file-for-file.

What the user asked for: "the same copy should be offline on my device, the same replica, so I can
understand how it runs on the server and it should run the same on my system too".

Approach: build `_replica/` that mirrors the DEPLOYED layout exactly:

    _replica/
      README-REPLICA.md        <- how to run it locally, and how it maps to the server
      RUN-LOCAL.md             <- step-by-step local run notes
      public_html/
        index.php              <- PHP front controller (same file as deployed)
        .env.example           <- deploy-time keys, NO secrets
        public/                <- static assets (identical to deployed)
        server/                <- Node SSR bundle (identical to deployed)
        _cloudways-index-php.original   <- kept for fidelity (explains the swap we made)

Then verify the replica's file hashes match the server's byte-for-byte, and run it locally to prove it
serves the same HTML.
"""
import os
import hashlib
import shutil
import subprocess
import sys
from pathlib import Path

import paramiko

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

HOST = os.environ["SSH_HOST"]
PORT = int(os.environ.get("SSH_PORT", "22"))
USER = os.environ["SSH_USER"]
PWD = os.environ["SSH_PASS"]
PUBLIC = "/home/1319127.cloudwaysapps.com/msscjqwszv/public_html"
ROOT = Path(r"C:\Users\rishu\Desktop\Dumpster")
REPLICA = ROOT / "_replica"
DEST = REPLICA / "public_html"


def sha(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


print("=== 1) start clean ===")
if REPLICA.exists():
    shutil.rmtree(REPLICA)
DEST.mkdir(parents=True)
print(f"  created {REPLICA}")

print("\n=== 2) copy the local build (the exact bytes we deployed) ===")
shutil.copytree(ROOT / ".output" / "public", DEST / "public")
shutil.copytree(ROOT / ".output" / "server", DEST / "server")
print(f"  public/ {sum(1 for _ in (DEST / 'public').rglob('*') if _.is_file())} files")
print(f"  server/ {sum(1 for _ in (DEST / 'server').rglob('*') if _.is_file())} files")

# The docroot-level asset mirror. nginx's docroot is public_html/, and its vhost does
# `try_files $uri $uri/ /index.php?$args`, which only TESTS for a file -- so /assets/x.css must exist
# at public_html/assets/x.css or the request falls through to index.php and the SSR app answers with
# HTML (content-type text/html), which the browser refuses to apply as CSS. The Node bundle cannot be
# relocated because index.mjs hardcodes its asset table as "../public/...", so the same bytes live in
# two places on the server (hardlinked by push.py). The replica mirrors that exact layout.
print("\n=== 2b) mirror the assets at the docroot (as deployed) ===")
(DEST / "assets").mkdir()
for item in (ROOT / ".output" / "public" / "assets").iterdir():
    if item.is_file():
        shutil.copy2(item, DEST / "assets" / item.name)
for name in ("favicon.ico", "robots.txt"):
    src = ROOT / ".output" / "public" / name
    if src.is_file():
        shutil.copy2(src, DEST / name)
print(f"  assets/ {sum(1 for _ in (DEST / 'assets').rglob('*') if _.is_file())} files at docroot")

print("\n=== 3) copy the front controller (same file as deployed) ===")
shutil.copy2(ROOT / "tools" / "deploy" / "front-controller.php", DEST / "index.php")
print(f"  index.php  sha={sha(DEST / 'index.php')[:16]}...")

print("\n=== 4) pull the Cloudways-original index.php so the replica tells the whole story ===")
c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect(HOST, port=PORT, username=USER, password=PWD, timeout=25, allow_agent=False, look_for_keys=False)
sftp = c.open_sftp()
sftp.get("applications/msscjqwszv/public_html/_cloudways-index-php.original",
         str(DEST / "_cloudways-index-php.original"))
sftp.close()
c.close()
print(f"  _cloudways-index-php.original {(DEST / '_cloudways-index-php.original').stat().st_size} bytes")

print("\n=== 5) write the replica's own .env (NO secrets; points at local services) ===")
(DEST / ".env").write_text(
    "# REPLICA runtime config -- copy of the deployed keys, values are local/placeholder.\n"
    "# The real deployed .env contains SECRETS and is intentionally NOT copied here.\n"
    "DB_HOST=127.0.0.1\n"
    "DB_PORT=3306\n"
    "DB_NAME=msscjqwszv\n"
    "DB_USER=msscjqwszv\n"
    "DB_PASS=<set-me-or-use-ssh-tunnel>\n"
    "APP_ENV=production\n"
    "APP_NODE_HOST=127.0.0.1\n"
    "APP_NODE_PORT=3000\n"
    "APP_NODE_BIN=node\n"
    "APP_PROXY_TIMEOUT=60\n"
    "APP_MASTER_KEY=<64-hex-see-README>\n"
    "PII_KEY_REFERENCE=<see-README>\n"
    "CONTACT_FINGERPRINT_KEY_REFERENCE=<see-README>\n",
    encoding="utf-8",
)
print("  .env written (placeholders only)")

print("\n=== 6) build the deployed-side hash list and compare with the replica ===")
out_lines = []
nc = paramiko.SSHClient()
nc.set_missing_host_key_policy(paramiko.AutoAddPolicy())
nc.connect(HOST, port=PORT, username=USER, password=PWD, timeout=25, allow_agent=False, look_for_keys=False)
_, so, _ = nc.exec_command(
    f"cd {PUBLIC} && find . -type f ! -path './server/node_modules/*' "
    f"! -name '.env' ! -name 'deploy.json' -exec sha256sum {{}} \\; | sort -k2", timeout=300)
for ln in so.read().decode("utf-8", "replace").strip().splitlines():
    p = ln.split(None, 1)
    if len(p) == 2:
        out_lines.append((p[1].lstrip("./"), p[0]))
nc.close()

mismatch, missing = [], []
for rel, rhash in out_lines:
    local = DEST / rel
    if not local.exists():
        missing.append(rel)
    elif sha(local) != rhash:
        mismatch.append(rel)

print(f"  compared {len(out_lines)} deployed files (excluding .env/deploy.json/node_modules)")
print(f"  MISSING in replica : {len(missing)}")
for m in missing:
    print(f"      {m}")
print(f"  HASH MISMATCH      : {len(mismatch)}")
for m in mismatch:
    print(f"      {m}")
if not missing and not mismatch:
    print("  REPLICA IS BYTE-IDENTICAL to the deployed app code")

print("\n=== 7) quick sanity: replica structure ===")
for p in sorted(REPLICA.rglob("*")):
    depth = len(p.relative_to(REPLICA).parts)
    if depth <= 2 and not (p.is_dir() and depth == 2):
        print(f"  {'dir ' if p.is_dir() else 'file'} {p.relative_to(REPLICA)}")
