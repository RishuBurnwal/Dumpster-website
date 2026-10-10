"""Read-only check: does `customers.preferred_yard` exist on the live DB of record?

Runs NO DDL -- it only inspects information_schema, so it is safe against production. It tells us
whether db/migrations/003_customer_preferred_yard.sql still needs applying.

The DB of record is reached over SSH (direct TCP to 3306 is firewalled), so this reuses the project's
own `SshSqlRunner` from main.py rather than opening its own connection.

Usage:  python -X utf8 tools/deploy/check_preferred_yard.py
"""

from __future__ import annotations

import pathlib
import sys

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

PROJECT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT))

from main import SshSqlRunner, _load_ssh_settings  # type: ignore  # noqa: E402

QUERY = (
    "SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, IFNULL(COLUMN_DEFAULT,'NULL') "
    "FROM information_schema.COLUMNS "
    "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'customers' "
    "AND COLUMN_NAME = 'preferred_yard'"
)


def main() -> int:
    settings: dict[str, str] = {}
    for name in (".env", ".env.local"):
        p = PROJECT / name
        if p.exists():
            for line in p.read_text(encoding="utf-8").splitlines():
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, _, v = line.partition("=")
                    settings.setdefault(k.strip(), v.strip())

    # `.env` intentionally carries no SSH_* keys; the working credentials live in the deploy wrapper,
    # so reuse the pipeline's own loader rather than duplicating that logic here.
    settings = _load_ssh_settings(settings)
    if not settings:
        print("ERROR: no SSH settings available; cannot reach the DB of record.")
        return 2

    runner = SshSqlRunner(settings)
    out = runner.run_sql(QUERY).strip()

    if not out:
        print("RESULT: preferred_yard is ABSENT -> migration 003 still needs applying.")
        return 1

    print("RESULT: preferred_yard is PRESENT -> migration 003 is already applied.")
    print("  column, type, nullable, default:", out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
