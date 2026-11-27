"""Validate the new migration in a SCRATCH database on the host before touching the live DB.

The host's DB user cannot CREATE DATABASE (BUG-024), so we cannot make a throwaway schema. Instead
this runs the migration's statements against a temporary set of table names inside the app DB,
then drops them. It proves the SQL parses and the constraints are accepted by the real engine
(MariaDB 10.11.19) without altering any existing table.

SAFETY: every statement it creates is prefixed `_val_` and dropped at the end, in a finally block.
It never writes to, alters, or drops any of the 34 existing tables.
"""
import os
import pathlib
import sys

import paramiko

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

HOST = os.environ["SSH_HOST"]
PORT = int(os.environ.get("SSH_PORT", "22"))
USER = os.environ["SSH_USER"]
PWD = os.environ["SSH_PASS"]
DB = "msscjqwszv"
PREFIX = "_val_"

PROJECT = pathlib.Path(__file__).resolve().parent.parent.parent
env: dict[str, str] = {}
for name in (".env", ".env.local"):
    p = PROJECT / name
    if p.exists():
        for line in p.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, _, v = line.partition("=")
                env.setdefault(k.strip(), v.strip())

DB_USER, DB_PASS = env["DB_USER"], env["DB_PASS"]

sql_text = (PROJECT / "db" / "migrations" / "002_customer_accounts.sql").read_text(encoding="utf-8")

# Rename the three new tables (and their FK targets) into the scratch namespace, so validation
# cannot collide with -- or create -- the real tables.
renamed = sql_text
for t in ("customers", "customer_sessions", "customer_addresses"):
    renamed = renamed.replace(f"`{t}`", f"`{PREFIX}{t}`")
# FK reference list also uses the backticked form via REFERENCES <name> (id); handle bare form too.
renamed = renamed.replace("REFERENCES customers (id)", f"REFERENCES `{PREFIX}customers` (id)")

# Strip ALL SQL comments (full-line and trailing), not just lines that begin with `--`: the header
# uses multi-line `--` blocks whose continuation lines are ordinary text, which previously leaked
# into the statement and produced a bogus 1064 syntax error.
import re

without_comments = re.sub(r"--[^\n]*", "", renamed)
statements = []
for chunk in without_comments.split(";"):
    body = chunk.strip()
    if not body or body.upper().startswith(("SET NAMES", "SET TIME_ZONE")):
        continue
    statements.append(body)

print(f"statements to validate: {len(statements)}")

c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect(HOST, port=PORT, username=USER, password=PWD, timeout=40,
          allow_agent=False, look_for_keys=False)


def run_sql(query: str) -> tuple[str, str]:
    def q(v: str) -> str:
        return "'" + v.replace("'", "'\\''") + "'"
    cmd = (f"MYSQL_PWD={q(DB_PASS)} mysql -N -B -h 127.0.0.1 -P 3306 "
           f"-u {q(DB_USER)} -D {q(DB)} -e {q(query)}")
    _, so, se = c.exec_command(cmd, timeout=300)
    return so.read().decode("utf-8", "replace"), se.read().decode("utf-8", "replace").strip()


created: list[str] = []
try:
    for i, st in enumerate(statements, 1):
        out, err = run_sql(st)
        name = st.split("`")[1] if "`" in st else f"stmt{i}"
        if err and "Warning" not in err:
            print(f"  FAILED  {name}")
            print(f"    {err}")
            raise SystemExit(1)
        created.append(name)
        print(f"  OK      {name}")

    out, _ = run_sql(
        "SELECT table_name FROM information_schema.tables "
        f"WHERE table_schema=DATABASE() AND table_name LIKE '{PREFIX}%' ORDER BY table_name")
    print("\nscratch tables created:")
    for t in out.split():
        print(f"  {t}")

    # Prove the FK wiring is real, not just parsed.
    out, _ = run_sql(
        "SELECT table_name, constraint_name, referenced_table_name "
        "FROM information_schema.key_column_usage "
        f"WHERE table_schema=DATABASE() AND table_name LIKE '{PREFIX}%' "
        "AND referenced_table_name IS NOT NULL ORDER BY table_name")
    print("\nforeign keys:")
    print("  " + (out.strip().replace("\n", "\n  ") or "(none)"))
finally:
    for t in ("customer_addresses", "customer_sessions", "customers"):
        run_sql(f"DROP TABLE IF EXISTS `{PREFIX}{t}`")
    out, _ = run_sql(
        "SELECT COUNT(*) FROM information_schema.tables "
        f"WHERE table_schema=DATABASE() AND table_name LIKE '{PREFIX}%'")
    print(f"\ncleanup: {out.strip()} scratch tables remain")
    out, _ = run_sql("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()")
    print(f"total tables in `{DB}` now: {out.strip()} (must be 34)")
    c.close()
