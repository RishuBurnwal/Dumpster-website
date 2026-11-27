"""Generate an .xlsx workbook documenting the database schema.

Owner decision (2026-09-27): there was no spreadsheet in the repo, so this DERIVES one from the
schema itself. That makes it regenerable and always in sync -- re-run after any migration.

Source of truth is the LIVE database (information_schema), not the .sql files, so the workbook shows
what is actually deployed (including the 002 customer tables). One sheet per table:
  columns: ordinal, name, type, nullable, default, key
plus a "Tables" summary sheet (table -> engine, collation, row count).

Run: python tools/deploy/make_schema_xlsx.py
"""
import os
import datetime
import pathlib
import sys

import paramiko
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

HOST = os.environ["SSH_HOST"]
PORT = int(os.environ.get("SSH_PORT", "22"))
USER = os.environ["SSH_USER"]
PWD = os.environ["SSH_PASS"]
DB = "msscjqwszv"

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


def sql(query: str) -> list[list[str]]:
    """Run a query and return rows (tab-separated -B output, no header)."""
    def q(v: str) -> str:
        return "'" + v.replace("'", "'\\''") + "'"
    cmd = (f"MYSQL_PWD={q(DB_PASS)} mysql -N -B -h 127.0.0.1 -P 3306 "
           f"-u {q(DB_USER)} -D {q(DB)} -e {q(query)}")
    _, so, se = c.exec_command(cmd, timeout=300)
    err = se.read().decode("utf-8", "replace").strip()
    if err and "Warning" not in err:
        raise SystemExit(f"SQL failed: {err}")
    out = so.read().decode("utf-8", "replace").rstrip("\n")
    if not out:
        return []
    return [line.split("\t") for line in out.split("\n")]


# Column ORDER BY matters: rows must be split on tab, so no column may contain a tab.
table_rows = sql(
    "SELECT table_name, engine, table_collation FROM information_schema.tables "
    "WHERE table_schema=DATABASE() ORDER BY table_name")
print(f"tables: {len(table_rows)}")

wb = Workbook()

HDR_FILL = PatternFill("solid", fgColor="1F2937")
HDR_FONT = Font(bold=True, color="FFFFFF")
NEW_TABLES = {"customers", "customer_sessions", "customer_addresses"}

# ---- summary sheet --------------------------------------------------------
ws = wb.active
ws.title = "Tables"
ws.append(["table", "engine", "collation", "columns", "rows", "added_by"])
for cell in ws[1]:
    cell.fill = HDR_FILL
    cell.font = HDR_FONT
for name, engine, collation in table_rows:
    ncols = sql("SELECT COUNT(*) FROM information_schema.columns "
                f"WHERE table_schema=DATABASE() AND table_name='{name}'")[0][0]
    try:
        nrows = sql(f"SELECT COUNT(*) FROM `{name}`")[0][0]
    except SystemExit:
        nrows = "?"
    ws.append([name, engine, collation, int(ncols), int(nrows),
               "002_customer_accounts" if name in NEW_TABLES else "001_baseline"])
for col, width in zip("ABCDEF", (26, 10, 24, 9, 8, 24)):
    ws.column_dimensions[col].width = width
ws.freeze_panes = "A2"

# ---- one sheet per table --------------------------------------------------
for name, _engine, _coll in table_rows:
    cols = sql(
        "SELECT ordinal_position, column_name, column_type, is_nullable, "
        "IFNULL(column_default,''), column_key "
        f"FROM information_schema.columns WHERE table_schema=DATABASE() "
        f"AND table_name='{name}' ORDER BY ordinal_position")
    # Excel sheet names max 31 chars and cannot contain : \ / ? * [ ]
    sheet = name[:31]
    s = wb.create_sheet(sheet)
    s.append(["#", "column", "type", "nullable", "default", "key"])
    for cell in s[1]:
        cell.fill = HDR_FILL
        cell.font = HDR_FONT
    for row in cols:
        s.append([int(row[0]), row[1], row[2],
                  "YES" if row[3] == "YES" else "NO",
                  row[4], row[5] or ""])
    for col, width in zip("ABCDEF", (5, 26, 22, 10, 22, 8)):
        s.column_dimensions[col].width = width
    s.freeze_panes = "A2"
    for r in s.iter_rows(min_row=2, min_col=4, max_col=4):
        for cell in r:
            if cell.value == "NO":
                cell.font = Font(bold=True)

c.close()

# ---- write -----------------------------------------------------------------
stamp = datetime.date.today().isoformat()
outdir = PROJECT / "Docs" if (PROJECT / "Docs").is_dir() else PROJECT
out = outdir / f"schema-{stamp}.xlsx"
wb.save(out)
print(f"wrote {out.relative_to(PROJECT)}  sheets={len(wb.sheetnames)}  "
      f"({out.stat().st_size} bytes)")
print("sheets:", ", ".join(wb.sheetnames[:6]), "...")
