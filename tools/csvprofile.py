"""Inspect the owner-supplied CSV so the plan can map its columns to the schema.

Read-only profiling: header, row count, sample rows, and per-column fill/format stats. The file is
large (~3 MB), so stream it rather than loading it whole.
"""
import csv
import sys
from collections import Counter

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

PATH = r"C:\Users\rishu\Desktop\Dumpster\Docs\Dumpster rental services.csv"

with open(PATH, encoding="utf-8-sig", newline="") as fh:
    reader = csv.reader(fh)
    header = next(reader)
    rows = list(reader)

print(f"file: {PATH}")
print(f"rows: {len(rows)}   columns: {len(header)}")
print("\n=== columns ===")
for i, h in enumerate(header):
    print(f"  {i:2d}  {h!r}")

print("\n=== first 2 rows (non-empty fields only) ===")
for row in rows[:2]:
    print()
    for h, v in zip(header, row):
        if v.strip():
            print(f"  {h}: {v[:100]}")

print("\n=== per-column fill + distinct ===")
for i, h in enumerate(header):
    vals = [r[i] for r in rows if i < len(r)]
    nonempty = [v for v in vals if v.strip()]
    distinct = len(set(nonempty))
    sample = nonempty[0][:40] if nonempty else ""
    print(f"  {h[:34]:34s} filled={len(nonempty):5d}/{len(rows)}  distinct={distinct:5d}  ex={sample}")

print("\n=== which columns look like the owner's required registration fields ===")
wanted = {
    "name": ("name", "company", "business"),
    "phone": ("phone", "tel", "mobile", "contact"),
    "address": ("address", "street", "addr"),
    "zip": ("zip", "postal", "postcode"),
    "city": ("city", "town"),
    "state": ("state", "province", "region"),
    "website": ("website", "url", "site", "web"),
}
for label, needles in wanted.items():
    hits = [h for h in header if any(n in h.lower() for n in needles)]
    print(f"  {label:9s} -> {hits if hits else 'NONE'}")

print("\n=== zip/city/state consistency sample (5 rows) ===")
idx = {h: i for i, h in enumerate(header)}
zi = next((idx[h] for h in header if "zip" in h.lower() or "postal" in h.lower()), None)
ci = next((idx[h] for h in header if "city" in h.lower()), None)
si = next((idx[h] for h in header if "state" in h.lower()), None)
if zi is not None:
    print(f"  zip col={header[zi]!r} city col={header[ci]!r} state col={header[si]!r}")
    zips = [r[zi].strip() for r in rows if zi < len(r) and r[zi].strip()]
    print(f"  zip distinct={len(set(zips))}  sample={zips[:12]}")
    bad = [z for z in zips if not (len(z) == 5 and z.isdigit())]
    print(f"  non-5-digit zips: {len(bad)} {bad[:12]}")
    if ci is not None and si is not None:
        combo = Counter()
        for r in rows:
            if zi < len(r) and ci < len(r) and si < len(r):
                combo[(r[zi].strip(), r[ci].strip(), r[si].strip())] += 1
        print(f"  distinct (zip,city,state) triples: {len(combo)}")
        for k, v in list(combo.items())[:8]:
            print(f"    {k} x{v}")
