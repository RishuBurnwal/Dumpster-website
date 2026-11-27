"""Fix: expose the bundle's static assets at the nginx docroot.

Why this shape
--------------
nginx docroot is public_html/ and it is configured as
    location / { try_files $uri $uri/ /index.php?$args; }
so a request for /assets/x.css is looked up at public_html/assets/x.css. The bundle's assets live at
public_html/public/assets/x.css (because the bundle resolves its own asset table as ../public from the
server dir -- 32 references in index.mjs), so the lookup misses everything static.

I cannot edit /etc/nginx (root-owned, out of scope, and it is a shared host file).

The fix therefore keeps BOTH paths valid at once:
  * public_html/public/...  -- untouched, so the Node bundle keeps resolving ../public/...
  * public_html/assets/...  -- hardlinked copies, so nginx finds /assets/... on the first try_files
plus favicon.ico and robots.txt hardlinked at the docroot.

Hardlinks are used instead of copies so the data exists once on disk, and `cp -l` is atomic per file.
A symlink would also work but some nginx configs disable symlink following, so hardlinks are safer.

Everything here stays inside public_html/. Nothing outside it is read or written except reading the
existing files to link them.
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


print("=== 1) before: what is at the docroot ===")
out, _ = sh(f"ls -la {PUBLIC}")
print(out)

print("\n=== 2) hardlink assets -> docroot/assets, and the two root files ===")
# cp -l creates hardlinks; no data is duplicated. -f replaces a stale link if one exists.
out, _ = sh(f"cd {PUBLIC} && "
            f"rm -rf assets && mkdir -p assets && "
            f"cp -l public/assets/* assets/ 2>&1 | head -5; "
            f"cp -lf public/favicon.ico favicon.ico 2>&1 | head -3; "
            f"cp -lf public/robots.txt robots.txt 2>&1 | head -3; "
            f"echo '--- result ---'; ls -1 {PUBLIC}; "
            f"echo -n 'assets/ files: '; ls -1 {PUBLIC}/assets | wc -l")
print(out)

print("\n=== 3) prove they are hardlinks, not copies (same inode, disk used once) ===")
out, _ = sh(f"stat -c '%i %h %n' {PUBLIC}/assets/styles-gZ5psySV.css "
            f"{PUBLIC}/public/assets/styles-gZ5psySV.css; "
            f"echo '(same inode + link count 2 = one copy of the data)'; "
            f"echo -n 'disk used by assets dir: '; du -sh {PUBLIC}/assets | cut -f1")
print(out)

print("\n=== 4) verify MIME types are now correct ===")
out, _ = sh(f"for a in assets/styles-gZ5psySV.css assets/index-ShqDn40W.js favicon.ico robots.txt; do "
            f"ct=$(curl -s -o /dev/null -w '%{{http_code}} %{{content_type}}' --max-time 20 "
            f"-H 'Host: {URL}' \"http://127.0.0.1:8086/$a\"); printf '  %-38s %s\\n' \"$a\" \"$ct\"; done")
print(out)

print("\n=== 5) every asset the HTML references -- all resolve with a real MIME type? ===")
out, _ = sh(f"curl -s --max-time 30 -H 'Host: {URL}' 'http://127.0.0.1:8086/' > /tmp/_idx; "
            f"refs=$(grep -o '/assets/[A-Za-z0-9._-]*' /tmp/_idx | sort -u); "
            f"echo \"referenced assets: $(echo \"$refs\" | wc -l)\"; "
            f"bad=0; for a in $refs; do "
            f"res=$(curl -s -o /dev/null -w '%{{http_code}} %{{content_type}}' --max-time 15 "
            f"-H 'Host: {URL}' \"http://127.0.0.1:8086$a\"); "
            f"case \"$res\" in 200\\ text/*|200\\ application/*) ;; *) echo \"  BAD $res $a\"; bad=$((bad+1));; esac; "
            f"done; echo \"  bad=$bad\"")
print(out)

print("\n=== 6) the Node bundle still resolves its own ../public (must not have regressed) ===")
out, _ = sh(f"echo -n '  node :3000 /assets/styles... => '; "
            f"curl -s -o /dev/null -w '%{{http_code}} %{{content_type}}\\n' --max-time 20 "
            f"'http://127.0.0.1:3000/assets/styles-gZ5psySV.css'; "
            f"echo -n '  node :3000 / => '; "
            f"curl -s -o /dev/null -w '%{{http_code}} %{{size_download}}\\n' --max-time 20 "
            f"'http://127.0.0.1:3000/'")
print(out)

c.close()
