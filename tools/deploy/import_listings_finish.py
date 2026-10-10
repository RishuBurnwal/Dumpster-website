#!/usr/bin/env python3
"""Finish the listing import: company_sources, company_coverage, company_sizes.

The first pass inserted postal_codes and companies, then was interrupted part-way through
company_sources. Those three steps are the remainder, and they run as a handful of set-based
INSERT..SELECTs instead of one statement per row -- the per-row loop managed only ~1,500 rows before
the SSH channel timed out, which is far too slow for 5,023.

Every statement is idempotent (INSERT IGNORE / NOT EXISTS), so re-running this is safe and it simply
tops up whatever is missing.

Usage: python tools/deploy/import_listings_finish.py [--publish]
"""

from __future__ import annotations

import argparse
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))

from main import SshSqlRunner, _load_ssh_settings  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parents[2]
SIZE_CODES = ["syn_10yd", "syn_20yd", "syn_30yd", "syn_40yd"]


def load_env() -> dict[str, str]:
    merged: dict[str, str] = {}
    for name in (".env", ".env.local"):
        path = ROOT / name
        if not path.is_file():
            continue
        for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, _, value = line.partition("=")
                merged.setdefault(key.strip(), value.strip())
    return merged


def count(runner: SshSqlRunner, table: str) -> str:
    return runner.run_sql(f"SELECT COUNT(*) FROM {table}").strip().splitlines()[-1]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--publish", action="store_true", help="set status=published")
    args = parser.parse_args()

    runner = SshSqlRunner(_load_ssh_settings(load_env()))

    print("== before ==")
    for t in ("postal_codes", "companies", "company_sources", "company_coverage", "company_sizes"):
        print(f"   {t:20s} {count(runner, t)}")

    # 3) company_sources -- one per company that does not have one yet.
    # source_key must be UNIQUE across the table, so it is derived from the company slug.
    print("\n[3] company_sources (set-based top-up)")
    runner.run_sql(
        "INSERT IGNORE INTO company_sources (company_id, source_key, source_url, collected_at, rights_status) "
        "SELECT c.id, CONCAT('scraped:', c.slug), c.website, NOW(6), 'pending' "
        "FROM companies c LEFT JOIN company_sources s ON s.company_id = c.id WHERE s.id IS NULL"
    )
    print(f"   company_sources now: {count(runner, 'company_sources')}")

    # 4) company_coverage -- each company against its own ZIP. Only rows whose ZIP made it into
    # postal_codes satisfy the foreign key; the JOIN enforces that.
    print("\n[4] company_coverage (set-based)")
    runner.run_sql(
        "INSERT IGNORE INTO company_coverage (company_id, zip, coverage_status) "
        "SELECT c.id, c.business_zip, 'unconfirmed' FROM companies c "
        "JOIN postal_codes p ON p.zip = c.business_zip"
    )
    print(f"   company_coverage now: {count(runner, 'company_coverage')}")

    # 5) company_sizes -- cross join each company with the four standard sizes.
    print("\n[5] company_sizes (set-based cross join)")
    codes = ",".join(f"'{c}'" for c in SIZE_CODES)
    runner.run_sql(
        "INSERT IGNORE INTO company_sizes (company_id, size_kind, size_code, source_id) "
        f"SELECT c.id, 'size', k.code, s.id FROM companies c "
        f"JOIN company_sources s ON s.company_id = c.id "
        f"JOIN (SELECT code FROM reference_codes WHERE kind='size' AND code IN ({codes})) k "
        f"WHERE NOT EXISTS (SELECT 1 FROM company_sizes cs WHERE cs.company_id=c.id AND cs.size_code=k.code)"
    )
    print(f"   company_sizes now: {count(runner, 'company_sizes')}")

    if args.publish:
        print("\n[publish] setting status=published")
        runner.run_sql("UPDATE companies SET status='published', published_at=NOW(6) WHERE status='draft'")
        n = runner.run_sql("SELECT COUNT(*) FROM companies WHERE status='published'").strip().splitlines()[-1]
        print(f"   published companies: {n}")

    print("\n== after ==")
    for t in ("postal_codes", "companies", "company_sources", "company_coverage", "company_sizes"):
        print(f"   {t:20s} {count(runner, t)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
