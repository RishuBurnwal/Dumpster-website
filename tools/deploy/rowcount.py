"""Exact live row counts, per table. Read-only.

The previous attempt built a UNION with backtick-quoted identifiers and passed it through bash, which
ate the backticks (command substitution) and produced broken SQL. Fix: generate the whole statement
INSIDE the helper on the host, so the client-side shell never sees a backtick.

Also reports which tables actually hold data, since most are empty by design (synthetic scaffold).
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

c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect(HOST, port=PORT, username=USER, password=PWD, timeout=25, allow_agent=False, look_for_keys=False)


def sh(cmd, timeout=300):
    _, so, se = c.exec_command(cmd, timeout=timeout)
    return so.read().decode("utf-8", "replace"), se.read().decode("utf-8", "replace")


# Builds: SELECT '<t>' tbl, COUNT(*) rows_ FROM `<t>` UNION ALL ... and prints it aligned.
HELPER = r'''
import re, subprocess, sys, os, pathlib

env = pathlib.Path(sys.argv[1]).read_text()
cfg = {k: v.strip().strip('"').strip("'")
       for k, v in re.findall(r'^([A-Z_]+)=(.*)$', env, re.M)}


def run(sql):
    argv = ["mysql", f"--host={cfg['DB_HOST']}", f"--port={cfg['DB_PORT']}",
            f"--user={cfg['DB_USER']}", "--protocol=TCP", "--batch", "--raw",
            "-e", sql, cfg["DB_NAME"]]
    e = dict(os.environ)
    e["MYSQL_PWD"] = cfg["DB_PASS"]
    r = subprocess.run(argv, capture_output=True, text=True, env=e)
    return r.stdout, r.stderr


names_out, err = run("SELECT TABLE_NAME FROM information_schema.TABLES "
                     "WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' "
                     "ORDER BY TABLE_NAME")
names = [n.strip() for n in names_out.splitlines()[1:] if n.strip()]

# Quote with backticks here, on the host -- never through the client shell.
parts = ["SELECT '{n}' AS tbl, COUNT(*) AS n FROM `{n}`".format(n=n) for n in names]
sql = " UNION ALL ".join(parts) + " ORDER BY n DESC, tbl"
out, err = run(sql)
if err.strip():
    sys.stderr.write("SQL error: " + err.strip()[:500] + "\n")

rows = [ln.split("\t") for ln in out.strip().splitlines()][1:]
total = sum(int(r[1]) for r in rows) if rows else 0
print(f"tables={len(names)} total_rows={total}")
for r in rows:
    print("\t".join(r))
'''

print("=== install helper ===")
out, err = sh("cat > /tmp/_sq2.py <<'PYEOF'\n" + HELPER + "\nPYEOF\necho written")
print(" ", out or err)

print("\n=== exact row counts (tbl / count), non-empty first ===")
out, err = sh(f"/usr/bin/python3 /tmp/_sq2.py {PUBLIC}/.env", timeout=200)
print(out or err)

print("\n=== which tables hold data ===")
for line in out.strip().splitlines():
    parts = line.split("\t")
    if len(parts) == 2 and parts[0] not in ("tables",):
        try:
            n = int(parts[1])
        except ValueError:
            continue
        if n > 0:
            print(f"  {parts[0]:22s} {n}")

print("\n=== cleanup ===")
sh("rm -f /tmp/_sq2.py")
out, _ = sh("ls /tmp/_sq2.py 2>&1 && echo STILL-THERE || echo removed")
print(" ", out)

c.close()
