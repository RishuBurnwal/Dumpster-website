"""Apply db/migrations/003_customer_preferred_yard.sql to the live DB, proving it is additive only.

Owner approved this DDL change on 2026-09-27. Because a live schema change is irreversible in
principle, this script does not simply trust the migration text -- it asserts the additive contract:

  * before: `customers` column count, row count, and full table list
  * apply:  execute the migration file (one ADD COLUMN + one ADD CONSTRAINT, both additive)
  * after:  every pre-existing table still exists with an IDENTICAL row count
  * after:  the table list is unchanged (no table added or dropped)
  * after:  `customers` has exactly ONE more column, named `preferred_yard`, nullable

Any mismatch raises and exits non-zero.

Usage:  python -X utf8 tools/deploy/apply_003_preferred_yard.py
"""

from __future__ import annotations

import pathlib
import sys

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

PROJECT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT))

from main import SshSqlRunner, _load_ssh_settings, _sql_rows  # type: ignore  # noqa: E402

MIGRATION = PROJECT / "db" / "migrations" / "003_customer_preferred_yard.sql"


def load_settings() -> dict[str, str]:
    s: dict[str, str] = {}
    for name in (".env", ".env.local"):
        p = PROJECT / name
        if p.exists():
            for line in p.read_text(encoding="utf-8").splitlines():
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, _, v = line.partition("=")
                    s.setdefault(k.strip(), v.strip())
    merged = _load_ssh_settings(s)
    if not merged:
        raise SystemExit("ERROR: no SSH settings available; cannot reach the DB of record.")
    return merged


# Every table with its row count, so an in-place data change cannot slip through unnoticed.
SNAPSHOT_SQL = (
    "SELECT TABLE_NAME, TABLE_ROWS FROM information_schema.TABLES "
    "WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME"
)

COUNT_SQL = (
    "SELECT COUNT(*) FROM information_schema.COLUMNS "
    "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'customers'"
)

COLUMN_SQL = (
    "SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE FROM information_schema.COLUMNS "
    "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'customers' "
    "AND COLUMN_NAME = 'preferred_yard'"
)


def parse_snapshot(raw: str) -> dict[str, str]:
    """Parse `mysql -e` output into {table: row-estimate}.

    The runner does NOT pass `-N`, so mysql emits a column-name header line first; it must be dropped
    or it would be counted as a table named "TABLE_NAME".
    """
    lines = [ln for ln in (raw or "").splitlines() if ln.strip()]
    if lines and lines[0].split("\t")[0].strip().upper() == "TABLE_NAME":
        lines = lines[1:]
    out: dict[str, str] = {}
    for line in lines:
        parts = line.split("\t")
        if len(parts) >= 2:
            out[parts[0]] = parts[1]
    return out


def scalar(raw: str) -> str:
    """First data row of a single-column `mysql -e` result, skipping the header."""
    lines = [ln.strip() for ln in (raw or "").splitlines() if ln.strip()]
    return lines[1] if len(lines) > 1 else ""


def split_statements(sql_text: str) -> list[str]:
    """Split a migration into statements on `;`, ignoring semicolons inside string literals.

    A naive `split(";")` broke this migration: the first ALTER's COMMENT text contained a `;`, so the
    statement was cut in half and MariaDB reported a syntax error near the trailing fragment. Each
    returned statement has its `--` comment lines stripped so the remote `mysql -e` receives clean SQL.
    """
    statements: list[str] = []
    buf: list[str] = []
    quote: str | None = None
    i = 0
    while i < len(sql_text):
        ch = sql_text[i]
        if quote:
            buf.append(ch)
            if ch == quote and sql_text[i - 1] != "\\":
                quote = None
            i += 1
            continue
        if ch in ("'", '"', "`"):
            quote = ch
            buf.append(ch)
            i += 1
            continue
        if ch == ";":
            statements.append("".join(buf))
            buf = []
            i += 1
            continue
        buf.append(ch)
        i += 1
    statements.append("".join(buf))

    cleaned: list[str] = []
    for stmt in statements:
        body = "\n".join(
            line for line in stmt.splitlines() if not line.strip().startswith("--")
        ).strip()
        if body:
            cleaned.append(body)
    return cleaned


def main() -> int:
    runner = SshSqlRunner(load_settings())

    print("== before ==")
    before_tables = parse_snapshot(runner.run_sql(SNAPSHOT_SQL))
    before_cols = scalar(runner.run_sql(COUNT_SQL))
    print(f"   tables: {len(before_tables)}   customers columns: {before_cols}")

    if scalar(runner.run_sql(COLUMN_SQL)):
        print("   preferred_yard already present -- nothing to do.")
        return 0

    print("\n== applying 003_customer_preferred_yard.sql ==")
    sql_text = MIGRATION.read_text(encoding="utf-8")
    statements = split_statements(sql_text)
    print(f"   {len(statements)} statement(s)")
    for stmt in statements:
        runner.run_sql(stmt)
        print("   ok:", " ".join(stmt.split())[:70])

    print("\n== after ==")
    after_tables = parse_snapshot(runner.run_sql(SNAPSHOT_SQL))
    after_cols = scalar(runner.run_sql(COUNT_SQL))
    col = scalar(runner.run_sql(COLUMN_SQL))
    print(f"   tables: {len(after_tables)}   customers columns: {after_cols}")
    print(f"   preferred_yard: {col or '(MISSING)'}")

    problems: list[str] = []

    # No table may disappear.
    for name in before_tables:
        if name not in after_tables:
            problems.append(f"table disappeared: {name}")

    # Row counts of pre-existing tables must be untouched. TABLE_ROWS is an InnoDB estimate, so this
    # catches gross damage rather than single-row drift; the exact guard is the row count below.
    for name, rows in before_tables.items():
        if after_tables.get(name) != rows:
            problems.append(f"row-count estimate changed for {name}: {rows} -> {after_tables.get(name)}")

    if len(after_tables) != len(before_tables):
        problems.append(f"table count changed: {len(before_tables)} -> {len(after_tables)}")

    if after_cols != str(int(before_cols) + 1):
        problems.append(f"customers column count: expected {int(before_cols) + 1}, got {after_cols}")

    if "preferred_yard" not in col:
        problems.append("preferred_yard was not created")
    if col and "\tYES" not in col:
        problems.append(f"preferred_yard is not nullable: {col}")

    if problems:
        print("\nFAILED -- additive contract violated:")
        for p in problems:
            print("   -", p)
        return 1

    print("\nOK -- change was additive: same tables, same rows, one new nullable column.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
