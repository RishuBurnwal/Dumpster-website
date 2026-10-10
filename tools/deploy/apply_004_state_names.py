"""Apply db/migrations/004_state_names.sql to the live DB, proving it is additive only.

The migration adds ONE new table (`state_names`) and touches nothing else. Because a live schema
change is not trivially reversible, this script does not trust the migration text -- it asserts the
additive contract:

  * before: table list, and the row count of every pre-existing table
  * apply:  execute the migration file (CREATE TABLE IF NOT EXISTS + INSERT ... ON DUPLICATE KEY)
  * after:  every pre-existing table still exists with an IDENTICAL row count
  * after:  exactly ONE new table appeared, named `state_names`
  * after:  `state_names` covers every state_code present in `postal_codes` (no gaps)
  * after:  leading-zero ZIPs are still zero-padded strings (char(5) contract intact)

Any mismatch raises and exits non-zero.

Usage:  python -X utf8 tools/deploy/apply_004_state_names.py
"""

from __future__ import annotations

import pathlib
import sys

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

PROJECT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT))

from main import SshSqlRunner, _load_ssh_settings, _sql_rows  # type: ignore  # noqa: E402

MIGRATION = PROJECT / "db" / "migrations" / "004_state_names.sql"


def rows_of(runner: SshSqlRunner, sql: str) -> list[list[str]]:
    """Run SQL and split each tab-separated line into fields.

    `_sql_rows` yields one STRING per line, not a list of columns, so indexing `row[0]` would take
    the line's first character ("postal_codes" -> "p"). Split on tabs here instead.
    """
    return [line.split("\t") for line in _sql_rows(runner.run_sql(sql))]


def scalar(runner: SshSqlRunner, sql: str) -> str:
    rows = rows_of(runner, sql)
    return rows[0][0] if rows else ""


def table_list(runner: SshSqlRunner) -> set[str]:
    return {r[0] for r in rows_of(runner, "SHOW TABLES") if r and r[0]}


def row_counts(runner: SshSqlRunner, tables: set[str]) -> dict[str, int]:
    counts: dict[str, int] = {}
    for name in sorted(tables):
        counts[name] = int(scalar(runner, f"SELECT COUNT(*) FROM `{name}`"))
    return counts


def main() -> int:
    settings: dict[str, str] = {}
    for candidate in (".env", ".env.local"):
        path = PROJECT / candidate
        if not path.exists():
            continue
        for line in path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, _, value = line.partition("=")
                settings.setdefault(key.strip(), value.strip())

    runner = SshSqlRunner(_load_ssh_settings(settings))

    print("== before ==")
    before_tables = table_list(runner)
    before_counts = row_counts(runner, before_tables)
    print(f"   tables: {len(before_tables)}")

    # ZIP contract: these must survive as strings. Checked before and after.
    zero_zips_before = int(scalar(runner, "SELECT COUNT(*) FROM postal_codes WHERE zip LIKE '0%'"))
    sample_before = scalar(runner, "SELECT zip FROM postal_codes WHERE zip LIKE '0%' ORDER BY zip LIMIT 1")
    print(f"   leading-zero ZIPs: {zero_zips_before} (sample '{sample_before}')")

    print("\n== apply ==")
    sql = MIGRATION.read_text(encoding="utf-8")
    runner.run_sql(sql)
    print(f"   applied {MIGRATION.name}")

    print("\n== after ==")
    after_tables = table_list(runner)
    after_counts = row_counts(runner, before_tables)

    added = after_tables - before_tables
    removed = before_tables - after_tables

    problems: list[str] = []

    if removed:
        problems.append(f"tables disappeared: {sorted(removed)}")
    if added != {"state_names"}:
        problems.append(f"expected exactly {{'state_names'}} to be added, got {sorted(added)}")

    changed = {t: (before_counts[t], after_counts[t]) for t in before_tables if before_counts[t] != after_counts[t]}
    if changed:
        problems.append(f"pre-existing tables changed row count: {changed}")

    # Coverage: every state code used by a ZIP must have a name.
    missing = rows_of(
        runner,
        "SELECT DISTINCT p.state_code FROM postal_codes p "
        "LEFT JOIN state_names s ON s.state_code = p.state_code "
        "WHERE s.state_code IS NULL ORDER BY p.state_code",
    )
    if missing:
        problems.append(f"state_codes with no name: {[r[0] for r in missing]}")

    named = int(scalar(runner, "SELECT COUNT(*) FROM state_names"))

    zero_zips_after = int(scalar(runner, "SELECT COUNT(*) FROM postal_codes WHERE zip LIKE '0%'"))
    sample_after = scalar(runner, "SELECT zip FROM postal_codes WHERE zip LIKE '0%' ORDER BY zip LIMIT 1")

    if zero_zips_after != zero_zips_before or sample_after != sample_before:
        problems.append(
            f"leading-zero ZIPs changed: {zero_zips_before}->{zero_zips_after}, "
            f"sample '{sample_before}'->'{sample_after}'"
        )

    print(f"   tables now: {len(after_tables)} (added: {sorted(added) or 'none'})")
    print(f"   state_names rows: {named}")
    print(f"   leading-zero ZIPs: {zero_zips_after} (sample '{sample_after}')")
    print("   states missing a name:", [r[0] for r in missing] or "none")

    # Show the exact rows the search display rules depend on.
    print("\n== spot check ==")
    print(
        runner.run_sql(
            "SELECT p.zip, p.city, s.state_name FROM postal_codes p "
            "JOIN state_names s ON s.state_code = p.state_code "
            "WHERE p.zip IN ('40202','01001','78701','10001') ORDER BY p.zip"
        )
    )

    if problems:
        print("\nFAILED")
        for p in problems:
            print("  -", p)
        return 1

    print("\nOK  additive contract holds")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
