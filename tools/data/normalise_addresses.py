"""Normalise the scraped listing addresses into the components the schema actually stores.

The source CSV keeps one free-text `address` per business (e.g.
"63 W Broadway, New York, NY 10007, United States"). The schema splits an address into discreet
columns (`line1`, `line2`, `city`, `state_code`, `zip_code`, `zip_plus4`, `country_code`), so this
splits them and reports, per row, exactly which components could not be determined.

IMPORTANT: this writes a REPORT only. It never touches the database. Every source row is
`review_status=needs_review` with `source_rights_pending`, so the data is not cleared for live use;
see memory/bugs.md BUG-012. The output is for review/QA, and to prove the split is possible before
anyone asks for an import.

Outputs (under --out, default Docs/address-review-20260927/):
  addresses-normalised.csv   one row per source row, split into schema-aligned columns
  parse-report.json          counts + the specific reasons rows could not be fully split

Usage:
    python -X utf8 tools/data/normalise_addresses.py
    python -X utf8 tools/data/normalise_addresses.py --out some/dir
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

SOURCE = Path("Docs/Dumpster rental services.csv")
OUT_DIR = Path("Docs/address-review-20260927")

# US state/territory codes, used to recognise the "ST 12345" tail of a US address.
US_STATES = {
    "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL", "GA", "HI", "ID", "IL", "IN", "IA",
    "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM",
    "NY", "NC", "ND", "OH", "OK", "OR", "PA", "PR", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA",
    "WA", "WV", "WI", "WY", "VI", "GU", "AS", "MP",
}

# Common country spellings the scraper emits.
COUNTRY_NAMES = {
    "united states": "US", "usa": "US", "u.s.a.": "US", "u.s.": "US", "us": "US",
    "united states of america": "US", "canada": "CA", "ca": "CA", "mexico": "MX", "mx": "MX",
    # Present in the source data; kept so the row is labelled correctly rather than silently dropping
    # the country. These addresses legitimately cannot fill the US-oriented state_code column.
    "united kingdom": "GB", "uk": "GB", "great britain": "GB", "gb": "GB",
}

# Line-2 markers: a unit/suite is a second line, not part of the street.
UNIT_RE = re.compile(
    r"^(?:suite|ste|unit|apt|apartment|bldg|building|floor|fl|#|no|number)\b[.\s]*[\w-]*$",
    re.IGNORECASE,
)

# "10007", "10007-1234" and (rarely) "10007 1234" all appear as the ZIP tail.
ZIP_RE = re.compile(r"^(\d{5})(?:[-\s](\d{4}))?$")

# A trailing ", ST 12345" or ", ST" or ", 12345" segment.
STATE_ZIP_RE = re.compile(r"^([A-Z]{2})\s+(\d{5}(?:[-\s]\d{4})?)$")
STATE_ONLY_RE = re.compile(r"^([A-Z]{2})$")
ZIP_ONLY_RE = re.compile(r"^(\d{5}(?:[-\s]\d{4})?)$")


def clean(value: str | None) -> str:
    """Collapse whitespace and strip stray trailing separators."""
    return re.sub(r"\s+", " ", (value or "").replace("\u00a0", " ")).strip().strip(",").strip()


def split_address(raw: str) -> dict[str, str]:
    """Split one free-text address into schema-aligned components.

    Strategy: work from the right (country, then state/ZIP, then city), because the leftmost part is
    the most variable. Anything left over after the city becomes line1/line2, with a unit marker
    promoted to line2.

    Returns a dict with the component columns plus `unresolved` (a ';'-joined list of components
    that could not be determined) and `method` (how the split was achieved, for auditing).
    """
    out = {
        "line1": "", "line2": "", "city": "", "state_code": "", "zip_code": "",
        "zip_plus4": "", "country_code": "", "unresolved": "", "method": "",
    }
    text = clean(raw)
    if not text:
        out["unresolved"] = "entire_address"
        out["method"] = "empty"
        return out

    parts = [clean(p) for p in text.split(",")]
    parts = [p for p in parts if p]

    # 1) Country: only strip it when it is a recognised name/code, otherwise leave it as content.
    if parts and parts[-1].lower() in COUNTRY_NAMES:
        out["country_code"] = COUNTRY_NAMES[parts[-1].lower()]
        parts.pop()

    # 2) State + ZIP, or ZIP alone, from the tail.
    if parts:
        m = STATE_ZIP_RE.match(parts[-1])
        if m:
            out["state_code"] = m.group(1)
            z = ZIP_RE.match(clean(m.group(2)))
            if z:
                out["zip_code"] = z.group(1)
                out["zip_plus4"] = z.group(2) or ""
            parts.pop()
        else:
            mo = ZIP_ONLY_RE.match(parts[-1])
            if mo:
                z = ZIP_RE.match(mo.group(1))
                if z:
                    out["zip_code"] = z.group(1)
                    out["zip_plus4"] = z.group(2) or ""
                parts.pop()
            else:
                # City, state and ZIP fused into a single segment with no comma delimiters, e.g.
                # "Austin TX 78701" or "Cardiff CF24 3JT". Split off the trailing ZIP, then the state.
                zfused = re.match(r"^(.*?)\s+(\d{5}(?:[-\s]\d{4})?)$", parts[-1])
                if zfused:
                    z = ZIP_RE.match(clean(zfused.group(2)))
                    if z:
                        out["zip_code"] = z.group(1)
                        out["zip_plus4"] = z.group(2) or ""
                    rest = clean(zfused.group(1))
                    sw = rest.rsplit(" ", 1)
                    if len(sw) == 2 and sw[1].upper() in US_STATES:
                        out["state_code"] = sw[1].upper()
                        rest = sw[0]
                    parts[-1] = rest
                else:
                    # Non-US alphanumeric postcode (e.g. UK "CF24 3JT"). We cannot use it as a
                    # state_code/zip_code value, but peeling it off recovers the city name; the row
                    # still reports state_code and zip_code as unresolved.
                    zuk = re.match(r"^(.*?)\s+([A-Za-z]{1,2}\d[A-Za-z\d]?\s*\d[A-Za-z]{2})$", parts[-1])
                    if zuk:
                        parts[-1] = clean(zuk.group(1))
                ms = STATE_ONLY_RE.match(parts[-1])
                if ms and ms.group(1) in US_STATES:
                    out["state_code"] = ms.group(1)
                    parts.pop()

    # The state sometimes sits at the end of the same segment as the city ("New York NY").
    if not out["state_code"] and parts:
        words = parts[-1].rsplit(" ", 1)
        if len(words) == 2 and words[1].upper() in US_STATES:
            out["state_code"] = words[1].upper()
            parts[-1] = words[0]
            if not parts[-1]:
                parts.pop()

    # 3) City is the rightmost remaining segment. A single remaining segment is still the city when a
    #    state/ZIP was already resolved from the tail: that is a street-less address ("San Antonio,
    #    TX 78211"), not a street with no city. Without a resolved state/ZIP we cannot tell, so the
    #    lone segment stays in line1 rather than being guessed into the city.
    if len(parts) >= 2:
        out["city"] = parts[-1]
        parts = parts[:-1]
    elif len(parts) == 1 and out["state_code"] and out["zip_code"]:
        out["city"] = parts.pop()

    # 4) Whatever remains is the street, minus a trailing unit/apt, which becomes line2.
    street = parts[0] if parts else ""
    if len(parts) > 1:
        street = ", ".join(parts[:-1])
        out["line2"] = parts[-1]

    if street and not out["line2"] and "," in street:
        head, _, tail = street.rpartition(",")
        if UNIT_RE.match(tail.strip()):
            street, out["line2"] = head.strip(), tail.strip()

    # A unit glued onto the street with no comma ("742 Congress Ave Ste 200").
    if street and not out["line2"]:
        m = re.match(r"^(.*?)[,\s]+((?:suite|ste|unit|apt|apartment|bldg|building|floor|fl|#)\b[.\s]*[\w-]+)$",
                     street, re.IGNORECASE)
        if m:
            street, out["line2"] = clean(m.group(1)), clean(m.group(2))

    out["line1"] = street

    # 5) Record what we could not determine, so nothing silently looks complete.
    missing = [k for k in ("line1", "city", "state_code", "zip_code") if not out[k]]
    out["unresolved"] = ";".join(missing)
    out["method"] = "structured" if not missing else "partial"
    return out


def self_test() -> int:
    """Assert the splitter on the cases that actually occur in the source data.

    Each case pins a behaviour that was wrong or is easy to regress. `want` holds only the components
    under test; the rest are ignored so a change elsewhere does not make these brittle.
    """
    cases: list[tuple[str, dict[str, str]]] = [
        # Full street address, the common shape.
        ("63 W Broadway, New York, NY 10007, United States",
         {"line1": "63 W Broadway", "city": "New York", "state_code": "NY", "zip_code": "10007",
          "country_code": "US"}),
        # Hyphenated Queens-style house number must not be split on the hyphen.
        ("153-03 33rd Ave, Flushing, NY 11354, United States",
         {"line1": "153-03 33rd Ave", "city": "Flushing", "state_code": "NY", "zip_code": "11354"}),
        # Unit glued to the street becomes line2.
        ("578 Nepperhan Ave #72, Yonkers, NY 10701, United States",
         {"line1": "578 Nepperhan Ave", "line2": "#72", "city": "Yonkers", "zip_code": "10701"}),
        ("9760 Glenoaks Blvd Unit C, Sun Valley, CA 91352, United States",
         {"line1": "9760 Glenoaks Blvd", "line2": "Unit C", "city": "Sun Valley"}),
        # REGRESSION (BUG-013): street-less address - the lone segment is the city, not line1.
        ("San Antonio, TX 78211, United States",
         {"line1": "", "city": "San Antonio", "state_code": "TX", "zip_code": "78211"}),
        ("Raleigh, NC 27616, United States",
         {"line1": "", "city": "Raleigh", "state_code": "NC", "zip_code": "27616"}),
        ("Cooperstown, ND 58425, United States",
         {"line1": "", "city": "Cooperstown", "state_code": "ND", "zip_code": "58425"}),
        # ZIP+4 is separated from the 5-digit ZIP.
        ("100 Main St, Austin, TX 78701-1234, United States",
         {"line1": "100 Main St", "city": "Austin", "zip_code": "78701", "zip_plus4": "1234"}),
        # State and city in one segment.
        ("100 Main St, Austin TX 78701", {"city": "Austin", "state_code": "TX", "zip_code": "78701"}),
    ]

    failures: list[str] = []
    for raw, want in cases:
        got = split_address(raw)
        for k, v in want.items():
            if got[k] != v:
                failures.append(f"{raw!r}: {k}={got[k]!r} want {v!r}")

    # Non-US addresses: the schema's state_code is char(2) with US-state semantics, so a UK address
    # must stay flagged rather than be forced into a fake state code.
    uk = split_address("Keppoch St, Cardiff CF24 3JT, United Kingdom")
    if "state_code" not in uk["unresolved"]:
        failures.append("UK address must report state_code unresolved, got " + repr(uk["unresolved"]))
    if uk["city"] != "Cardiff":
        failures.append(f"UK city={uk['city']!r} want 'Cardiff'")
    if uk["country_code"] != "GB":
        failures.append(f"UK country_code={uk['country_code']!r} want 'GB'")

    if failures:
        print("SELF-TEST FAILED:")
        for f in failures:
            print("  -", f)
        return 1
    print(f"self-test passed ({len(cases)} cases + UK unresolved check)")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", default=str(SOURCE))
    ap.add_argument("--out", default=str(OUT_DIR))
    ap.add_argument("--self-test", action="store_true",
                    help="run the embedded splitter tests and exit")
    args = ap.parse_args()

    if args.self_test:
        return self_test()

    src = Path(args.source)
    if not src.exists():
        print(f"source not found: {src}")
        return 2

    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)

    with src.open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))

    records: list[dict[str, str]] = []
    reasons = Counter()
    resolved_fully = 0

    for i, r in enumerate(rows, start=1):
        raw = clean(r.get("address"))
        split = split_address(raw)
        if not split["unresolved"]:
            resolved_fully += 1
        else:
            for m in split["unresolved"].split(";"):
                if m:
                    reasons[m] += 1
        # `country_code` is left blank when the source did not state one, rather than assumed US.
        records.append({
            "source_row": str(i),
            "business_name": clean(r.get("business_name")),
            "phone": clean(r.get("phone")),
            "source_address": raw,
            "line1": split["line1"],
            "line2": split["line2"],
            "city": split["city"],
            "state_code": split["state_code"],
            "zip_code": split["zip_code"],
            "zip_plus4": split["zip_plus4"],
            "country_code": split["country_code"],
            "unresolved_components": split["unresolved"],
            "parse_method": split["method"],
        })

    csv_path = out_dir / "addresses-normalised.csv"
    cols = list(records[0].keys()) if records else []
    with csv_path.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        w.writerows(records)

    report = {
        "source": str(src),
        "source_rows": len(rows),
        "fully_split": resolved_fully,
        "partially_split": len(rows) - resolved_fully,
        "rows_missing_any_component": len(rows) - resolved_fully,
        "unresolved_reason_counts": dict(reasons.most_common()),
        "note": (
            "REPORT ONLY - no database writes. All source rows are review_status=needs_review with "
            "source_rights_pending, so this data is not cleared for a live import; see "
            "memory/bugs.md BUG-012."
        ),
    }
    (out_dir / "parse-report.json").write_text(
        json.dumps(report, indent=2) + "\n", encoding="utf-8"
    )

    print(f"source rows          : {len(rows)}")
    print(f"fully split          : {resolved_fully}")
    print(f"missing >=1 component: {len(rows) - resolved_fully}")
    print("\nunresolved components:")
    for k, v in reasons.most_common():
        print(f"  {v:6d}  {k}")
    print(f"\nwrote {csv_path}")
    print(f"wrote {out_dir / 'parse-report.json'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
