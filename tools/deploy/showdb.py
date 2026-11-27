"""Show the LIVE database schema in table form.

Read-only. Connects from the app server itself (port 3306 is closed to the outside by the Cloudways
firewall), so the query runs over SSH on the host where the module listens on loopback.

The password is read from the deployed .env on the host and never leaves it -- it is not printed, and
it is not sent over the wire in a command line.
"""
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


# A tiny helper on the host: reads the credentials from .env, then runs the SQL given as argv[1].
# Written to /tmp (outside the app folder) and removed at the end.
HELPER = r'''
import re, subprocess, sys, pathlib
env = pathlib.Path(sys.argv[1]).read_text()
cfg = dict(re.findall(r'^([A-Z_]+)=(.*)$', env, re.M))
cfg = {k: v.strip().strip('"').strip("'") for k, v in cfg.items()}
argv = ["mysql", f"--host={cfg['DB_HOST']}", f"--port={cfg['DB_PORT']}",
        f"--user={cfg['DB_USER']}", "--protocol=TCP", "--batch", "--raw", "-e", sys.argv[2],
        cfg["DB_NAME"]]
import os
e = dict(os.environ)
e["MYSQL_PWD"] = cfg["DB_PASS"]           # never on the command line
r = subprocess.run(argv, capture_output=True, text=True, env=e)
sys.stdout.write(r.stdout)
if r.returncode and r.stderr:
    sys.stderr.write(re.sub(r'password[^ ]*', 'password=<REDACTED>', r.stderr, flags=re.I))
'''

print("=== 0) install the read-only query helper on the host ===")
# SFTP here is chrooted to the home dir, so an absolute /tmp path is not reachable over SFTP.
# Write the helper through a shell heredoc instead, which runs unjailed.
out, err = sh("cat > /tmp/_sq.py <<'PYEOF'\n" + HELPER + "\nPYEOF\nrm -f /tmp/_sq_ok; "
              "python3 -c \"import ast,sys; ast.parse(open('/tmp/_sq.py').read()); "
              "print('helper syntax OK')\" && touch /tmp/_sq_ok")
print(" ", out or err)
out, _ = sh("ls -la /tmp/_sq.py")
print(out)

q = "/usr/bin/python3 /tmp/_sq.py " + PUBLIC + "/.env"


def sql(statement):
    out, err = sh(f"{q} {statement!r}", timeout=180)
    return out.strip(), err.strip()


print("\n=== 1) engine + schema identity ===")
out, _ = sql("SELECT VERSION() AS engine, DATABASE() AS schema_name, "
             "@@character_set_database AS charset, @@collation_database AS collation")
print(out)

print("\n=== 2) ALL TABLES with row counts and sizes ===")
out, err = sql(
    "SELECT t.TABLE_NAME, t.TABLE_ROWS, "
    "ROUND((t.DATA_LENGTH + t.INDEX_LENGTH)/1024, 1) AS kb, t.ENGINE, t.TABLE_COLLATION "
    "FROM information_schema.TABLES t "
    "WHERE t.TABLE_SCHEMA = DATABASE() AND t.TABLE_TYPE='BASE TABLE' "
    "ORDER BY t.TABLE_NAME")
print(out or err)

print("\n=== 3) exact live row counts (TABLE_ROWS is only an estimate) ===")
tables, _ = sql("SELECT TABLE_NAME FROM information_schema.TABLES "
                "WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME")
names = [ln.strip() for ln in tables.splitlines()[1:] if ln.strip()]
print(f"  table count: {len(names)}")
union = " UNION ALL ".join(
    f"SELECT '{n}' AS tbl, COUNT(*) AS rows_ FROM `{n}`" for n in names)
out, err = sql(union + " ORDER BY rows_ DESC, tbl")
print(out or err)

print("\n=== 4) column counts per table ===")
out, err = sql("SELECT TABLE_NAME, COUNT(*) AS cols FROM information_schema.COLUMNS "
               "WHERE TABLE_SCHEMA=DATABASE() GROUP BY TABLE_NAME ORDER BY TABLE_NAME")
print(out or err)

print("\n=== 5) foreign keys (62 expected) ===")
out, err = sql(
    "SELECT k.CONSTRAINT_NAME, k.TABLE_NAME, k.COLUMN_NAME, "
    "k.REFERENCED_TABLE_NAME, k.REFERENCED_COLUMN_NAME "
    "FROM information_schema.KEY_COLUMN_USAGE k "
    "WHERE k.TABLE_SCHEMA=DATABASE() AND k.REFERENCED_TABLE_NAME IS NOT NULL "
    "ORDER BY k.TABLE_NAME, k.CONSTRAINT_NAME")
print(out or err)
fk_total, _ = sql("SELECT COUNT(*) FROM information_schema.KEY_COLUMN_USAGE "
                  "WHERE TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL")
print(f"  total FK rows: {fk_total.strip().splitlines()[-1] if fk_total else '?'}")

print("\n=== 6) indexes summary ===")
out, err = sql("SELECT TABLE_NAME, COUNT(*) AS idx FROM information_schema.STATISTICS "
               "WHERE TABLE_SCHEMA=DATABASE() GROUP BY TABLE_NAME ORDER BY idx DESC, TABLE_NAME")
print(out or err)

print("\n=== 7) cleanup ===")
sh("rm -f /tmp/_sq.py")
out, _ = sh("ls /tmp/_sq.py 2>&1")
print(" ", out)

c.close()
