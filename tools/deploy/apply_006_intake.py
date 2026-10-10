"""Apply db/migrations/006_enable_intake.sql and confirm intake is really open."""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent.parent))
sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from main import SshSqlRunner, load_effective_env, _load_ssh_settings  # noqa: E402

PROJECT = pathlib.Path(__file__).resolve().parent.parent.parent
TARGET = PROJECT / "db" / "migrations" / "006_enable_intake.sql"


def scalar(runner: "SshSqlRunner", sql: str, db: str) -> str:
    lines = [l for l in runner.run_sql(sql, db).splitlines() if l.strip()]
    return lines[-1].strip() if lines else ""


def main() -> int:
    env = load_effective_env()
    settings = _load_ssh_settings(env)
    db = settings["DB_NAME"]
    runner = SshSqlRunner(settings)

    print("BEFORE  intake on:", scalar(runner, "SELECT COUNT(*) FROM markets WHERE intake_enabled=1;", db),
          "of", scalar(runner, "SELECT COUNT(*) FROM markets;", db))

    runner.run_sql(TARGET.read_text(encoding="utf-8"), db)

    print("AFTER   intake on:", scalar(runner, "SELECT COUNT(*) FROM markets WHERE intake_enabled=1;", db),
          "of", scalar(runner, "SELECT COUNT(*) FROM markets;", db))
    print("75201 market intake:", scalar(
        runner,
        "SELECT m.intake_enabled FROM market_zips mz JOIN markets m ON m.id=mz.market_id "
        "WHERE mz.zip='75201' LIMIT 1;",
        db,
    ))
    # Launch gates must be untouched: approving one is an owner decision with evidence, not a migration.
    print("launch gates still unapproved:", scalar(
        runner, "SELECT COUNT(*) FROM launch_gates WHERE approved=1;", db
    ))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
