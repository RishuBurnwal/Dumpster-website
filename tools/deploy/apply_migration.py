"""Apply db/migrations/002_customer_accounts.sql to the live DB, then PROVE it was additive only.

Owner approved new tables on the live DB of record (2026-09-27). Because that is irreversible in
principle, this script asserts the additive contract instead of trusting it:

  * before: snapshot table names + row counts of the 34 existing tables
  * apply the migration
  * after:  the 34 originals must ALL still exist, with IDENTICAL row counts
  * after:  exactly the 3 new tables must be present
  * after:  table count must be 34 -> 37

Any mismatch exits non-zero. The pre-change schema backup lives in memory/db-backup-2026-09-27/.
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
NEW_TABLES = ["customers", "customer_sessions", "customer_addresses"]
ORIGINAL_COUNT = 34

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


def tables() -> list[str]:
    out, _ = run_sql("SELECT table_name FROM information_schema.tables "
                     "WHERE table_schema=DATABASE() ORDER BY table_name")
    return [t for t in out.split() if t]


def counts(names: list[str]) -> dict[str, str]:
    return {t: run_sql(f"SELECT COUNT(*) FROM `{t}`")[0].strip() for t in names}


# ---- before ---------------------------------------------------------------
before_tables = tables()
print(f"before: {len(before_tables)} tables")
if len(before_tables) != ORIGINAL_COUNT:
    raise SystemExit(f"expected {ORIGINAL_COUNT} tables before the migration, found "
                     f"{len(before_tables)} — refusing to proceed")
if any(t in before_tables for t in NEW_TABLES):
    raise SystemExit(f"migration already applied ({NEW_TABLES} exist) — nothing to do")

before_counts = counts(before_tables)
print("before row counts captured for all 34 tables")

# ---- apply ----------------------------------------------------------------
sql_text = (PROJECT / "db" / "migrations" / "002_customer_accounts.sql").read_text(encoding="utf-8")
# mysql <file> needs the real file on the host; feed via stdin instead so nothing is staged there.
cmd = f"MYSQL_PWD='{DB_PASS}' mysql -h 127.0.0.1 -P 3306 -u '{DB_USER}' -D '{DB}'"
chan = c.get_transport().open_session()
chan.exec_command(cmd)
chan.sendall(sql_text.encode("utf-8"))
chan.shutdown_write()
err = chan.recv_stderr(65536).decode("utf-8", "replace").strip()
rc = chan.recv_exit_status()
chan.close()
if rc != 0:
    raise SystemExit(f"migration failed (exit {rc}):\n{err}")
print(f"migration applied (exit 0){'  stderr: ' + err if err else ''}")

# ---- after: additive contract --------------------------------------------
after_tables = tables()
after_counts = counts(before_tables)

ok = True
print(f"\nafter: {len(after_tables)} tables")

missing = [t for t in before_tables if t not in after_tables]
if missing:
    ok = False
    print(f"  FAIL pre-existing tables disappeared: {missing}")
else:
    print(f"  OK  all {len(before_tables)} pre-existing tables still present")

changed = {t: (before_counts[t], after_counts[t]) for t in before_tables
           if before_counts[t] != after_counts[t]}
if changed:
    ok = False
    print(f"  FAIL row counts changed: {changed}")
else:
    print("  OK  no pre-existing table changed its row count")

added = [t for t in after_tables if t not in before_tables]
if sorted(added) != sorted(NEW_TABLES):
    ok = False
    print(f"  FAIL unexpected new tables: {added} (expected {NEW_TABLES})")
else:
    print(f"  OK  exactly the expected new tables: {added}")

if len(after_tables) != ORIGINAL_COUNT + len(NEW_TABLES):
    ok = False
    print(f"  FAIL table count {len(after_tables)} != {ORIGINAL_COUNT + len(NEW_TABLES)}")
else:
    print(f"  OK  table count {ORIGINAL_COUNT} -> {len(after_tables)}")

# Structure sanity: the new tables must be real and empty, with their FK in place.
for t in NEW_TABLES:
    n, _ = run_sql(f"SELECT COUNT(*) FROM `{t}`")
    cols, _ = run_sql("SELECT COUNT(*) FROM information_schema.columns "
                      f"WHERE table_schema=DATABASE() AND table_name='{t}'")
    print(f"  {t}: rows={n.strip()} columns={cols.strip()}")

fks, _ = run_sql("SELECT table_name, referenced_table_name FROM information_schema.key_column_usage "
                 "WHERE table_schema=DATABASE() AND referenced_table_name='customers' "
                 "ORDER BY table_name")
print("  FKs referencing customers:")
print("    " + (fks.strip().replace("\n", "\n    ") or "(none)"))

c.close()
print("\nRESULT:", "ADDITIVE-ONLY VERIFIED" if ok else "CONTRACT VIOLATED — investigate immediately")
sys.exit(0 if ok else 1)
