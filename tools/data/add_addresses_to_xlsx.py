"""Add the normalised listing addresses to the schema workbook as review sheets.

The schema workbook (`Docs/schema-2026-09-27.xlsx`) documents the database. This appends the
address-normalisation output so the split can be reviewed in the same file, WITHOUT implying the data
is cleared for import: every sheet header carries the review status.

Sheets added:
  AddressSplit  - the split components for all 5,023 source rows
  AddressIssues - only the rows with an unresolved component, with the reason

Re-running replaces those two sheets and leaves the schema sheets untouched.

Usage: python -X utf8 tools/data/add_addresses_to_xlsx.py
"""
from __future__ import annotations

import csv
import json
import pathlib
import sys

from openpyxl import load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

PROJECT = pathlib.Path(__file__).resolve().parent.parent.parent
WORKBOOK = PROJECT / "Docs" / "schema-2026-09-27.xlsx"
REVIEW_DIR = PROJECT / "Docs" / "address-review-20260927"
NORMALISED = REVIEW_DIR / "addresses-normalised.csv"
REPORT = REVIEW_DIR / "parse-report.json"

BANNER = (
    "REVIEW ONLY - NOT IMPORTED. Source scrape data; all rows are review_status=needs_review with "
    "source_rights_pending. See memory/bugs.md BUG-012 before any live use."
)

HEAD_FILL = PatternFill("solid", fgColor="1F3864")
HEAD_FONT = Font(bold=True, color="FFFFFF")
WARN_FILL = PatternFill("solid", fgColor="FFF2CC")

COLUMNS = [
    ("source_row", 10), ("business_name", 34), ("phone", 16), ("source_address", 46),
    ("line1", 28), ("line2", 12), ("city", 20), ("state_code", 8), ("zip_code", 9),
    ("zip_plus4", 9), ("country_code", 10), ("unresolved_components", 22), ("parse_method", 12),
]


def write_sheet(wb, title: str, rows: list[dict[str, str]]) -> None:
    if title in wb.sheetnames:
        del wb[title]
    ws = wb.create_sheet(title)

    # Banner row so nobody mistakes this for importable data.
    ws.cell(row=1, column=1, value=BANNER).font = Font(bold=True, color="9C0006")
    ws.cell(row=1, column=1).fill = WARN_FILL
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=len(COLUMNS))

    for c, (name, width) in enumerate(COLUMNS, start=1):
        cell = ws.cell(row=2, column=c, value=name)
        cell.fill, cell.font = HEAD_FILL, HEAD_FONT
        ws.column_dimensions[get_column_letter(c)].width = width

    for r, row in enumerate(rows, start=3):
        for c, (name, _) in enumerate(COLUMNS, start=1):
            ws.cell(row=r, column=c, value=row.get(name, ""))

    ws.freeze_panes = "A3"
    ws.auto_filter.ref = f"A2:{get_column_letter(len(COLUMNS))}{2 + len(rows)}"


def main() -> int:
    if not WORKBOOK.exists():
        print(f"workbook not found: {WORKBOOK}")
        return 2
    if not NORMALISED.exists():
        print(f"normalised CSV not found: {NORMALISED}\nRun tools/data/normalise_addresses.py first.")
        return 2

    with NORMALISED.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    report = json.loads(REPORT.read_text(encoding="utf-8")) if REPORT.exists() else {}
    issues = [r for r in rows if r["unresolved_components"]]

    wb = load_workbook(WORKBOOK)
    write_sheet(wb, "AddressSplit", rows)
    write_sheet(wb, "AddressIssues", issues)

    wb.save(WORKBOOK)
    print(f"workbook : {WORKBOOK}")
    print(f"sheets   : {len(wb.sheetnames)}")
    print(f"AddressSplit  : {len(rows)} rows")
    print(f"AddressIssues : {len(issues)} rows "
          f"({report.get('unresolved_reason_counts', {})})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
