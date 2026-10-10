#!/usr/bin/env python3
"""Import the scraped listings CSV into the DB of record.

Owner decision (2026-09-27): import everything EXCEPT phone numbers. The CSV rows were scraped from
Google Maps and every row still carries `participation=unknown` -- these businesses never agreed to
be listed. Names, addresses, ZIPs, websites and ratings are directory facts; a phone number is a
direct contact route, so it stays out until a business opts in.

Import order is forced by foreign keys:
  1. postal_codes      <- every distinct ZIP in the CSV (companies.business_zip and coverage.zip both
                          reference it, and it is empty on the DB of record)
  2. companies         <- one row per listing, status='draft', business_zip linked
  3. company_sources   <- provenance + rights_status, one per company
  4. company_coverage  <- the listing's own ZIP, coverage_status='unconfirmed'
  5. company_sizes     <- all four standard sizes, so the size filter has something to match

Nothing is published: status stays 'draft' and coverage stays 'unconfirmed', so the public site does
not expose any of this until the owner flips it. Run with --publish to set status='published'.

Usage:
    python tools/deploy/import_listings.py --dry-run     # parse + report, write nothing
    python tools/deploy/import_listings.py               # import (draft, unpublished)
    python tools/deploy/import_listings.py --publish     # import AND publish to the live site
"""

from __future__ import annotations

import argparse
import csv
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))

from main import SshSqlRunner, _load_ssh_settings  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parents[2]
CSV_PATH = ROOT / "outputs" / "registration-20260927" / "dumpster_listings_formatted.csv"

# The four sizes the app offers (src/lib/site-data.ts YARD_OPTIONS). reference_codes only seeds
# 10/20/30/40, so those are the only four that satisfy fk_size_ref.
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


def slugify(name: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return s[:160] or "listing"


def sql_str(value: str | None) -> str:
    """A single-quoted SQL literal, or NULL. Escapes backslash and quote for MySQL."""
    if value is None:
        return "NULL"
    v = value.strip()
    if not v:
        return "NULL"
    v = v.replace("\\", "\\\\").replace("'", "''")
    return "'" + v + "'"


def sql_num(value: int | None) -> str:
    return "NULL" if value is None else str(value)


def read_rows() -> list[dict[str, str]]:
    with CSV_PATH.open(encoding="utf-8-sig", errors="replace") as fh:
        return list(csv.DictReader(fh))


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true", help="parse and report only")
    parser.add_argument("--publish", action="store_true", help="set status=published")
    args = parser.parse_args()

    if not CSV_PATH.is_file():
        print(f"FAIL: CSV not found at {CSV_PATH}")
        return 1

    rows = read_rows()
    print(f"parsed {len(rows)} rows from {CSV_PATH.name}")

    # --- build the postal_codes set -----------------------------------------
    zips: dict[str, tuple[str, str]] = {}
    for r in rows:
        z = (r.get("zip_code") or "").strip()
        if not re.fullmatch(r"[0-9]{5}", z):
            continue
        zips.setdefault(z, ((r.get("city") or "").strip() or "Unknown", (r.get("state_code") or "").strip()[:2] or "NA"))
    print(f"  distinct valid ZIPs: {len(zips)}")

    # --- build company rows, deduping slug ----------------------------------
    seen_slugs: set[str] = set()
    companies: list[dict] = []
    for r in rows:
        name = (r.get("business_name") or "").strip()
        if not name:
            continue
        slug = slugify(name)
        # Slugs are UNIQUE. Two scraped businesses can share a name, so suffix duplicates rather
        # than dropping them -- dropping would silently lose real coverage.
        if slug in seen_slugs:
            n = 2
            while f"{slug}-{n}" in seen_slugs:
                n += 1
            slug = f"{slug}-{n}"
        seen_slugs.add(slug)

        z = (r.get("zip_code") or "").strip()
        z = z if re.fullmatch(r"[0-9]{5}", z) else None
        companies.append(
            {
                "name": name[:200],
                "slug": slug,
                "website": (r.get("website_url") or "").strip() or None,
                "zip": z,
                "source_key": (r.get("source_key") or "").strip() or slug,
                "source_url": (r.get("source_url") or "").strip() or None,
                "city": (r.get("city") or "").strip() or None,
            }
        )
    print(f"  company rows to insert: {len(companies)}")

    if args.dry_run:
        print("\n--dry-run: nothing written.")
        for c in companies[:3]:
            print(f"   {c['name'][:40]:40s} {c['zip']} {c['website'] or '-'}")
        return 0

    runner = SshSqlRunner(_load_ssh_settings(load_env()))

    status = "published" if args.publish else "draft"
    published_at = "NOW(6)" if args.publish else "NULL"
    print(f"\nimporting with status='{status}'")

    # 1) postal_codes -- chunked so no single statement gets unmanageably long.
    print("\n[1/5] postal_codes")
    items = list(zips.items())
    for i in range(0, len(items), 500):
        chunk = items[i : i + 500]
        values = ",".join(
            f"({sql_str(z)},{sql_str(city)},{sql_str(state)},'scraped-listing-import')"
            for z, (city, state) in chunk
        )
        runner.run_sql(
            "INSERT IGNORE INTO postal_codes (zip,city,state_code,source_reference) VALUES " + values
        )
        print(f"   inserted {min(i + 500, len(items))}/{len(items)}")
    print(f"   postal_codes now: {runner.run_sql('SELECT COUNT(*) FROM postal_codes').strip().splitlines()[-1]}")

    # 2) companies
    print("\n[2/5] companies")
    for i in range(0, len(companies), 200):
        chunk = companies[i : i + 200]
        # name, slug, website, business_zip, status, published_at, created_at, updated_at
        values = ",".join(
            f"({sql_str(c['name'])},{sql_str(c['slug'])},{sql_str(c['website'])},{sql_str(c['zip'])},"
            f"{sql_str(status)},{published_at},NOW(6),NOW(6))"
            for c in chunk
        )
        runner.run_sql(
            "INSERT IGNORE INTO companies (name,slug,website,business_zip,status,published_at,created_at,updated_at) "
            "VALUES " + values
        )
        print(f"   inserted {min(i + 200, len(companies))}/{len(companies)}")
    total_companies = runner.run_sql("SELECT COUNT(*) FROM companies").strip().splitlines()[-1]
    print(f"   companies now: {total_companies}")

    # 3) company_sources -- provenance + rights status, one per company
    print("\n[3/5] company_sources")
    for c in companies:
        runner.run_sql(
            "INSERT IGNORE INTO company_sources (company_id,source_key,source_url,collected_at,rights_status) "
            f"SELECT id,{sql_str(c['source_key'][:191])},{sql_str(c['source_url'])},NOW(6),'pending' "
            f"FROM companies WHERE slug={sql_str(c['slug'])}"
        )
    print(f"   company_sources now: {runner.run_sql('SELECT COUNT(*) FROM company_sources').strip().splitlines()[-1]}")

    # 4) company_coverage -- link each company to its own ZIP
    print("\n[4/5] company_coverage")
    with_zip = [c for c in companies if c["zip"]]
    for c in with_zip:
        runner.run_sql(
            "INSERT IGNORE INTO company_coverage (company_id,zip,coverage_status) "
            f"SELECT id,{sql_str(c['zip'])},'unconfirmed' FROM companies WHERE slug={sql_str(c['slug'])}"
        )
    print(f"   company_coverage now: {runner.run_sql('SELECT COUNT(*) FROM company_coverage').strip().splitlines()[-1]}")

    # 5) company_sizes -- every standard size, sourced from the company_sources row just created
    print("\n[5/5] company_sizes")
    for c in companies:
        for code in SIZE_CODES:
            runner.run_sql(
                "INSERT IGNORE INTO company_sizes (company_id,size_kind,size_code,source_id) "
                f"SELECT c.id,'size',{sql_str(code)},s.id FROM companies c "
                f"JOIN company_sources s ON s.company_id=c.id WHERE c.slug={sql_str(c['slug'])}"
            )
    print(f"   company_sizes now: {runner.run_sql('SELECT COUNT(*) FROM company_sizes').strip().splitlines()[-1]}")

    print("\n== final ==")
    for t in ("postal_codes", "companies", "company_sources", "company_coverage", "company_sizes"):
        n = runner.run_sql(f"SELECT COUNT(*) FROM {t}").strip().splitlines()[-1]
        print(f"   {t:20s} {n}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
