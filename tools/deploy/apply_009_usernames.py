"""Apply db/migrations/009_usernames.sql and prove it is additive only."""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent.parent))
sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from main import SshSqlRunner, load_effective_env, _load_ssh_settings  # noqa: E402

PROJECT = pathlib.Path(__file__).resolve().parent.parent.parent
TARGET = PROJECT / "db" / "migrations" / "009_usernames.sql"


def scalar(runner: "SshSqlRunner", sql: str, db: str) -> str:
    lines = [l for l in runner.run_sql(sql, db).splitlines() if l.strip()]
    return lines[-1].strip() if lines else ""


def col(runner: "SshSqlRunner", db: str, table: str, name: str) -> str:
    return scalar(
        runner,
        "SELECT CONCAT(COLUMN_NAME, ' ', COLUMN_TYPE, ' ', IS_NULLABLE) "
        "FROM information_schema.COLUMNS "
        f"WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='{table}' AND COLUMN_NAME='{name}';",
        db,
    )


def main() -> int:
    env = load_effective_env()
    settings = _load_ssh_settings(env)
    db = settings["DB_NAME"]
    runner = SshSqlRunner(settings)

    before_staff = col(runner, db, "staff_users", "username")
    before_cust = col(runner, db, "customers", "username")
    before_tables = scalar(
        runner,
        "SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE();",
        db,
    )
    print(f"BEFORE  staff=[{before_staff}] customers=[{before_cust}] tables={before_tables}")

    if "username" in before_staff and "username" in before_cust:
        print("RESULT: already applied")
        return 0

    runner.run_file(TARGET, db)

    after_staff = col(runner, db, "staff_users", "username")
    after_cust = col(runner, db, "customers", "username")
    after_tables = scalar(
        runner,
        "SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE();",
        db,
    )
    admin_u = scalar(
        runner,
        "SELECT COALESCE(username,'') FROM staff_users WHERE email='admin@yardrelay.local' LIMIT 1;",
        db,
    )
    print(f"AFTER   staff=[{after_staff}] customers=[{after_cust}] tables={after_tables} admin_username=[{admin_u}]")
    ok = (
        after_staff.startswith("username varchar(32) YES")
        and after_cust.startswith("username varchar(32) YES")
        and after_tables == before_tables
        and admin_u == "admin"
    )
    print("RESULT:", "additive usernames present" if ok else "MISSING OR NOT ADDITIVE")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
