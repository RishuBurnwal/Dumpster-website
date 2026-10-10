"""Apply db/migrations/008_customer_phone_website.sql and prove it is additive only."""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent.parent))
sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from main import SshSqlRunner, load_effective_env, _load_ssh_settings  # noqa: E402

PROJECT = pathlib.Path(__file__).resolve().parent.parent.parent
TARGET = PROJECT / "db" / "migrations" / "008_customer_phone_website.sql"


def scalar(runner: "SshSqlRunner", sql: str, db: str) -> str:
    lines = [l for l in runner.run_sql(sql, db).splitlines() if l.strip()]
    return lines[-1].strip() if lines else ""


def column(runner: "SshSqlRunner", db: str, name: str) -> str:
    return scalar(
        runner,
        "SELECT CONCAT(COLUMN_NAME, ' ', COLUMN_TYPE, ' ', IS_NULLABLE) "
        "FROM information_schema.COLUMNS "
        f"WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='customers' AND COLUMN_NAME='{name}';",
        db,
    )


def main() -> int:
    env = load_effective_env()
    settings = _load_ssh_settings(env)
    db = settings["DB_NAME"]
    runner = SshSqlRunner(settings)

    before_phone = column(runner, db, "phone")
    before_website = column(runner, db, "website")
    before_tables = scalar(
        runner,
        "SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE();",
        db,
    )
    before_rows = scalar(runner, "SELECT COUNT(*) FROM customers;", db)
    print(f"BEFORE  phone=[{before_phone}] website=[{before_website}] tables={before_tables} customers={before_rows}")

    if "phone" in before_phone and "website" in before_website:
        print("RESULT: already applied")
        return 0

    runner.run_file(TARGET, db)

    after_phone = column(runner, db, "phone")
    after_website = column(runner, db, "website")
    after_tables = scalar(
        runner,
        "SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE();",
        db,
    )
    after_rows = scalar(runner, "SELECT COUNT(*) FROM customers;", db)
    print(f"AFTER   phone=[{after_phone}] website=[{after_website}] tables={after_tables} customers={after_rows}")

    ok = (
        after_phone.startswith("phone varchar(40) YES")
        and after_website.startswith("website varchar(255) YES")
        and after_tables == before_tables
        and after_rows == before_rows
    )
    print("RESULT:", "additive columns present" if ok else "MISSING OR NOT ADDITIVE")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
