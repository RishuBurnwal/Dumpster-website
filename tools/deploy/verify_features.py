"""End-to-end proof of the new admin features against the live server.

Walks the whole round trip rather than checking endpoints in isolation, because the owner's
requirement was about where a request APPEARS, not about a status code:
  1. every status the dropdown offers must be accepted (BUG-048 regression guard);
  2. a comment can be written and read back;
  3. moving a request to spam removes it from the working list AND makes it appear under view=spam;
  4. restoring it puts it back, unchanged.
"""

import json
import sys
import urllib.error
import urllib.request
from http.cookiejar import CookieJar

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BASE = "https://phpstack-1319127-6601440.cloudwaysapps.com"
EMAIL = "admin@yardrelay.local"
PASSWORD = "change-this-admin-password"

OFFERED = ["new", "reviewing", "quoted", "won", "withdrawn", "spam"]

failures: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"  {'PASS' if ok else 'FAIL'}  {name}")
    if detail:
        print(f"        {detail}")
    if not ok:
        failures.append(name)


def main() -> int:
    jar = CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    csrf: str | None = None

    def call(method: str, path: str, body=None):
        nonlocal csrf
        headers = {"accept": "application/json", "origin": BASE, "user-agent": "Mozilla/5.0"}
        data = None
        if body is not None:
            data = json.dumps(body).encode()
            headers["content-type"] = "application/json"
        if csrf and method != "GET":
            headers["x-csrf-token"] = csrf
        req = urllib.request.Request(f"{BASE}{path}", data=data, headers=headers, method=method)
        try:
            with opener.open(req, timeout=45) as r:
                if r.headers.get("x-csrf-token"):
                    csrf = r.headers["x-csrf-token"]
                return r.status, r.read().decode()
        except urllib.error.HTTPError as e:
            return e.code, e.read().decode()

    code, body = call("POST", "/api/v1/auth/login", {"email": EMAIL, "password": PASSWORD})
    if code != 200:
        print("login failed:", code, body[:200])
        return 1
    print(f"login {code}")

    # --- 1. every offered status is accepted ---------------------------------
    code, body = call("GET", "/api/v1/admin/leads")
    lead = json.loads(body)["data"]["leads"][0]
    lead_id, original = lead["id"], lead["status"]
    print(f"using lead {lead_id} (currently {original})\n")
    print("1. statuses the dropdown offers")
    for s in OFFERED:
        code, body = call("PATCH", f"/api/v1/admin/leads/{lead_id}", {"status": s})
        check(f"status {s}", code == 200, "" if code == 200 else f"{code} {body[:110]}")

    # --- 2. comments ---------------------------------------------------------
    print("\n2. review comments")
    marker = "e2e check note"
    code, body = call("POST", f"/api/v1/admin/leads/{lead_id}/notes", {"body": marker})
    check("add comment", code == 201, f"{code} {body[:110]}")
    code, body = call("GET", f"/api/v1/admin/leads/{lead_id}")
    notes = json.loads(body)["data"]["notes"] if code == 200 else []
    check(
        "comment reads back",
        any(n["body"] == marker for n in notes),
        f"{len(notes)} note(s) stored",
    )
    code, _ = call("POST", f"/api/v1/admin/leads/{lead_id}/notes", {"body": "   "})
    check("empty comment refused", code == 400, f"got {code}")

    # --- 3 / 4. the spam round trip -----------------------------------------
    print("\n3. move to spam, then restore")
    code, _ = call("PATCH", f"/api/v1/admin/leads/{lead_id}", {"deleted": True})
    check("move to spam accepted", code == 200, f"got {code}")

    code, body = call("GET", "/api/v1/admin/leads")
    active_ids = [l["id"] for l in json.loads(body)["data"]["leads"]]
    check("gone from the working list", lead_id not in active_ids)

    code, body = call("GET", "/api/v1/admin/leads?view=spam")
    spam_ids = [l["id"] for l in json.loads(body)["data"]["leads"]]
    check("present in the Spam tab", lead_id in spam_ids, f"spam holds {len(spam_ids)}")

    code, _ = call("PATCH", f"/api/v1/admin/leads/{lead_id}", {"deleted": False})
    check("restore accepted", code == 200, f"got {code}")

    code, body = call("GET", "/api/v1/admin/leads")
    active_ids = [l["id"] for l in json.loads(body)["data"]["leads"]]
    check("back in the working list", lead_id in active_ids)

    code, body = call("GET", "/api/v1/admin/leads?view=spam")
    spam_ids = [l["id"] for l in json.loads(body)["data"]["leads"]]
    check("gone from the Spam tab", lead_id not in spam_ids)

    # Leave it as it was found.
    call("PATCH", f"/api/v1/admin/leads/{lead_id}", {"status": original})

    print()
    if failures:
        print("FAILURES:", ", ".join(failures))
        return 1
    print("all end-to-end checks passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
