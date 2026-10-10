"""Fill the public quote form exactly as the browser does, then read the lead back from the admin API.

The owner's question was whether a submitted form actually stores what was typed, so this asserts on
the stored row rather than on the status code. It also exercises the three real signs of the request
being handled: the thank-you reference, the row appearing in the admin list, and every field matching.
"""

import json
import sys
import urllib.error
import urllib.request
from http.cookiejar import CookieJar

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BASE = "https://phpstack-1319127-6601440.cloudwaysapps.com"
ADMIN_EMAIL = "admin@yardrelay.local"
ADMIN_PASSWORD = "change-this-admin-password"

# A value distinctive enough that finding it proves this run, not an older row.
MARK = "e2e-form-check"
PAYLOAD = {
    "zip": "78701",
    "project": "cleanout",
    "debris": "household",
    "size": "20",
    "timing": "flexible",
    "date": "",
    "days": "",
    "name": f"Test {MARK}",
    "email": f"{MARK}@example.com",
    "phone": "5550101234",
    "contact": "email",
    "notes": "filled by tools/deploy/verify_quote_form.py",
    "company": "",
}

failures: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"  {'PASS' if ok else 'FAIL'}  {name}")
    if detail:
        print(f"        {detail}")
    if not ok:
        failures.append(name)


class Session:
    def __init__(self) -> None:
        self.jar = CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))
        self.csrf: str | None = None

    def call(self, method: str, path: str, body=None):
        headers = {"accept": "application/json", "origin": BASE, "user-agent": "Mozilla/5.0"}
        data = None
        if body is not None:
            data = json.dumps(body).encode()
            headers["content-type"] = "application/json"
        if self.csrf and method != "GET":
            headers["x-csrf-token"] = self.csrf
        req = urllib.request.Request(f"{BASE}{path}", data=data, headers=headers, method=method)
        try:
            with self.opener.open(req, timeout=60) as r:
                if r.headers.get("x-csrf-token"):
                    self.csrf = r.headers["x-csrf-token"]
                return r.status, r.read().decode()
        except urllib.error.HTTPError as e:
            return e.code, e.read().decode()

    def json(self, method: str, path: str, body=None):
        code, raw = self.call(method, path, body)
        try:
            return code, json.loads(raw or "{}")
        except json.JSONDecodeError:
            return code, {}


def main() -> int:
    # --- 1. the visitor's side: submit the form the way the page does ---------
    print("1. submit the quote form as a visitor")
    visitor = Session()
    code, body = visitor.json("POST", "/api/v1/leads", PAYLOAD)
    reference = (body.get("data") or {}).get("reference")
    check("form accepted", code in (200, 201), f"got {code} {json.dumps(body)[:160]}")
    check("server returned a reference", bool(reference), f"reference={reference!r}")
    if not reference:
        print("\ncannot continue without a reference")
        return 1

    # --- 2. the admin's side: the row must be there, with the typed values ----
    print("\n2. read it back from the admin panel")
    admin = Session()
    code, body = admin.json(
        "POST", "/api/v1/auth/login", {"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD}
    )
    check("admin signed in", code == 200, f"got {code}")

    code, body = admin.json("GET", "/api/v1/admin/leads")
    leads = (body.get("data") or {}).get("leads") or []
    mine = next((l for l in leads if l.get("contactEmail") == PAYLOAD["email"]), None)
    check("row appears in the admin list", mine is not None, f"{len(leads)} lead(s) on the list")

    if mine:
        # Every assertion below demands a real value before comparing. Comparing two nulls is how the
        # first run of this script reported "name stored PASS" while the field was in fact empty.
        def field(name: str, expected: object) -> None:
            actual = mine.get(name)
            check(
                f"{name} stored",
                actual is not None and str(actual) == str(expected),
                f"{actual!r} (expected {expected!r})",
            )

        check("reference matches", mine.get("reference") == reference, f"{mine.get('reference')}")
        field("contactName", PAYLOAD["name"])
        field("zip", PAYLOAD["zip"])
        field("contactPhone", PAYLOAD["phone"])
        field("projectCode", PAYLOAD["project"])
        field("debrisCode", PAYLOAD["debris"])
        field("sizeCode", PAYLOAD["size"])
        field("notes", PAYLOAD["notes"])
        check(
            "a brand-new request starts as 'new'",
            mine.get("status") == "new",
            f"status={mine.get('status')!r}",
        )

    # --- 3. the guards the form relies on ------------------------------------
    print("\n3. server-side validation (the form cannot be trusted alone)")
    for label, bad in [
        ("missing zip", {**PAYLOAD, "zip": ""}),
        ("bad zip", {**PAYLOAD, "zip": "12"}),
        ("no project", {**PAYLOAD, "project": ""}),
        ("no contact method", {**PAYLOAD, "email": "", "phone": ""}),
        ("bad email", {**PAYLOAD, "email": "not-an-email"}),
        ("no name", {**PAYLOAD, "name": ""}),
    ]:
        code, body = visitor.json("POST", "/api/v1/leads", bad)
        check(f"{label} refused", 400 <= code < 500, f"got {code}")

    print()
    if failures:
        print("FAILURES:", ", ".join(failures))
        return 1
    print(f"all checks passed -- stored reference {reference}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
