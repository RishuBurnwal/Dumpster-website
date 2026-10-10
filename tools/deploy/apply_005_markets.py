"""Apply db/migrations/005_markets_from_companies.sql to the live DB using the project's own runner.

005 adds no tables, so the contract to prove is that it only ADDS rows, and that every market it
creates is backed by a real company ZIP -- a market for a city no company is in would be invented
coverage, which is exactly what the seed file forbids.
"""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent.parent))
sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from main import SshSqlRunner, load_effective_env, _load_ssh_settings  # noqa: E402

PROJECT = pathlib.Path(__file__).resolve().parent.parent.parent
TARGET = PROJECT / "db" / "migrations" / "005_markets_from_companies.sql"


def scalar(runner: "SshSqlRunner", sql: str, db: str) -> str:
    out = runner.run_sql(sql, db)
    lines = [l for l in out.splitlines() if l.strip()]
    return lines[-1].strip() if lines else ""


def main() -> int:
    env = load_effective_env()
    settings = _load_ssh_settings(env)
    if not settings:
        print("No SSH settings available; cannot reach the DB of record.")
        return 1
    db = settings["DB_NAME"]
    runner = SshSqlRunner(settings)

    before = scalar(runner, "SELECT COUNT(*) FROM markets;", db)
    before_zips = scalar(runner, "SELECT COUNT(*) FROM market_zips;", db)
    print(f"BEFORE  markets={before}  market_zips={before_zips}")

    runner.run_sql(TARGET.read_text(encoding="utf-8"), db)

    after = scalar(runner, "SELECT COUNT(*) FROM markets;", db)
    after_zips = scalar(runner, "SELECT COUNT(*) FROM market_zips;", db)
    codes = scalar(runner, "SELECT COUNT(*) FROM reference_codes WHERE active=1;", db)
    syn = scalar(runner, "SELECT COUNT(*) FROM reference_codes WHERE code LIKE 'syn\\_%';", db)
    print(f"AFTER   markets={after}  market_zips={after_zips}  active_codes={codes}  synthetic={syn}")

    # Coverage must come from data on file, never from a guess.
    orphan = scalar(
        runner,
        "SELECT COUNT(*) FROM market_zips mz LEFT JOIN companies c ON c.business_zip = mz.zip "
        "WHERE c.id IS NULL;",
        db,
    )
    print(f"market ZIPs with no company behind them: {orphan}")

    # The ZIP the form was failing on, to show the blockage is really cleared.
    tx = runner.run_sql(
        "SELECT m.city, m.state_code FROM market_zips mz JOIN markets m ON m.id = mz.market_id "
        "WHERE mz.zip = '75201' LIMIT 1;",
        db,
    )
    print("75201 now routes to:", tx.strip() or "(still nothing)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
