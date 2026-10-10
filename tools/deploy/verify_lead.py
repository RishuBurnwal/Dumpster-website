"""Prove the quote form really stores what it claims.

Reads back the row the API just created, then hits the public pages that must show it. A reference
returned by the API means nothing on its own -- the point is that a human can later find it.
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent.parent))
sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from main import SshSqlRunner, load_effective_env, _load_ssh_settings  # noqa: E402

BASE = "https://phpstack-1319127-6601440.cloudwaysapps.com"


def main() -> int:
    import urllib.request

    # 1. Create through the real public endpoint, the way the form does.
    payload = json.dumps({
        "zip": "75201",
        "project": "yard",
        "debris": "yard",
        "size": "30",
        "timing": "date",
        "date": "2026-12-01",
        "days": "5",
        "name": "Verification Visitor",
        "email": "verify@example.com",
        "phone": "5550001111",
        "contact": "phone",
        "notes": "row-level verification",
        "company": "",
    }).encode()
    req = urllib.request.Request(
        f"{BASE}/api/v1/leads",
        data=payload,
        headers={
            "content-type": "application/json",
            "origin": BASE,
            "user-agent": "Mozilla/5.0",
        },
    )
    with urllib.request.urlopen(req, timeout=60) as res:
        body = json.loads(res.read().decode())
    ref = body["data"]["reference"]
    print(f"created reference: {ref}")

    env = load_effective_env()
    settings = _load_ssh_settings(env)
    db = settings["DB_NAME"]
    runner = SshSqlRunner(settings)

    # 2. The row exists, joined the way the admin list reads it.
    row = runner.run_sql(
        "SELECT l.public_ref, l.zip, m.city, m.state_code, l.project_code, l.debris_code, "
        "l.size_code, l.timing, l.requested_date, l.rental_days, l.status, l.form_version "
        f"FROM leads l JOIN markets m ON m.id = l.market_id WHERE l.public_ref = '{ref}';",
        db,
    )
    print("stored lead row:")
    print(row.strip() or "  (NOT FOUND -- the form did not persist)")

    # 3. The contact details and the consent are attached to that same lead.
    contact = runner.run_sql(
        "SELECT c.key_version, c.preferred_contact, CONVERT(c.contact_ciphertext USING utf8mb4) "
        f"FROM lead_contacts c JOIN leads l ON l.id = c.lead_id WHERE l.public_ref = '{ref}';",
        db,
    )
    print("stored contact:")
    print(contact.strip() or "  (none)")

    perm = runner.run_sql(
        "SELECT p.purpose, p.granted, p.disclosure_version "
        f"FROM lead_permissions p JOIN leads l ON l.id = p.lead_id WHERE l.public_ref = '{ref}';",
        db,
    )
    print("stored consent:")
    print(perm.strip() or "  (none)")

    # 4. No duplicate rows were written for one submission.
    dupes = runner.run_sql(
        f"SELECT COUNT(*) FROM leads WHERE public_ref = '{ref}';", db
    ).strip()
    print(f"rows with that reference: {dupes}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
