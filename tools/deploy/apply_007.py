"""Apply db/migrations/007_status_spam_notes.sql and confirm the three changes really landed."""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent.parent))
sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from main import SshSqlRunner, load_effective_env, _load_ssh_settings  # noqa: E402

PROJECT = pathlib.Path(__file__).resolve().parent.parent.parent
TARGET = PROJECT / "db" / "migrations" / "007_status_spam_notes.sql"


def scalar(runner: "SshSqlRunner", sql: str, db: str) -> str:
    lines = [l for l in runner.run_sql(sql, db).splitlines() if l.strip()]
    return lines[-1].strip() if lines else ""


def main() -> int:
    env = load_effective_env()
    settings = _load_ssh_settings(env)
    db = settings["DB_NAME"]
    runner = SshSqlRunner(settings)

    before_col = scalar(
        runner,
        "SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() "
        "AND TABLE_NAME='leads' AND COLUMN_NAME='deleted_at';",
        db,
    )
    before_tbl = scalar(
        runner,
        "SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() "
        "AND TABLE_NAME='lead_notes';",
        db,
    )
    print(f"BEFORE  leads.deleted_at: {before_col} | lead_notes table: {before_tbl}")

    runner.run_sql(TARGET.read_text(encoding="utf-8"), db)

    after_col = scalar(
        runner,
        "SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() "
        "AND TABLE_NAME='leads' AND COLUMN_NAME='deleted_at';",
        db,
    )
    after_tbl = scalar(
        runner,
        "SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() "
        "AND TABLE_NAME='lead_notes';",
        db,
    )
    after_ix = scalar(
        runner,
        "SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() "
        "AND TABLE_NAME='leads' AND INDEX_NAME='ix_lead_deleted';",
        db,
    )
    print(f"AFTER   leads.deleted_at: {after_col} | lead_notes table: {after_tbl} | spam index: {after_ix}")

    # No stored status may have been rewritten: the six visible ones are a mapping, not a rename.
    print("statuses still present:", scalar(
        runner, "SELECT GROUP_CONCAT(DISTINCT status ORDER BY status) FROM leads;", db
    ))
    # Soft delete must not have removed anything.
    print("rows in leads:", scalar(runner, "SELECT COUNT(*) FROM leads;", db))

    ok = after_col == "1" and after_tbl == "1" and int(after_ix) >= 1
    print("RESULT:", "all changes present" if ok else "MISSING SOMETHING")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
