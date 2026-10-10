"""Test whether every status in the admin dropdown can actually be applied.

The dropdown offers ten statuses, but the database carries two extra CHECK rules: `won` needs a
confirmation_source and confirmed_at, and `closed` needs a close_reason. setLeadStatus writes the
status column alone, so those two may be unreachable. This proves it rather than assuming it.
"""

import json
import sys
import urllib.error
import urllib.request

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BASE = "https://phpstack-1319127-6601440.cloudwaysapps.com"
EMAIL = "admin@yardrelay.local"
PASSWORD = "change-this-admin-password"

STATUSES = [
    "new",
    "reviewing",
    "qualified",
    "handoff_pending",
    "handed_off",
    "quoted",
    "won",
    "closed",
    "spam",
    "withdrawn",
]


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_a, **_k):  # pragma: no cover - keep cookies across 3xx
        return None


def main() -> int:
    import http.cookiejar

    jar = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))

    def call(method: str, path: str, body=None, extra=None):
        headers = {"accept": "application/json", "origin": BASE, "user-agent": "Mozilla/5.0"}
        data = None
        if body is not None:
            data = json.dumps(body).encode()
            headers["content-type"] = "application/json"
        if extra:
            headers.update(extra)
        req = urllib.request.Request(f"{BASE}{path}", data=data, headers=headers, method=method)
        try:
            with opener.open(req, timeout=45) as r:
                return r.status, r.read().decode(), dict(r.headers)
        except urllib.error.HTTPError as e:
            return e.code, e.read().decode(), dict(e.headers)

    code, body, headers = call(
        "POST", "/api/v1/auth/login", {"email": EMAIL, "password": PASSWORD}
    )
    if code != 200:
        print("login failed:", code, body[:200])
        return 1
    csrf = headers.get("x-csrf-token") or headers.get("X-Csrf-Token")
    print(f"login {code}; csrf header present: {bool(csrf)}")

    code, body, _ = call("GET", "/api/v1/admin/leads")
    if code != 200:
        print("lead list failed:", code, body[:200])
        return 1
    leads = json.loads(body)["data"]["leads"]
    if not leads:
        print("no lead to test with")
        return 1
    lead_id = leads[0]["id"]
    original = leads[0]["status"]
    print(f"using lead id={lead_id} (currently {original})")
    print()

    failures = []
    for s in STATUSES:
        code, body, _ = call(
            "PATCH",
            f"/api/v1/admin/leads/{lead_id}",
            {"status": s},
            {"x-csrf-token": csrf} if csrf else None,
        )
        ok = code == 200
        mark = "ok  " if ok else "FAIL"
        note = "" if ok else f" -> {code} {body[:120]}"
        print(f"  {mark} {s}{note}")
        if not ok:
            failures.append(s)

    # Leave the lead as we found it.
    call(
        "PATCH",
        f"/api/v1/admin/leads/{lead_id}",
        {"status": original},
        {"x-csrf-token": csrf} if csrf else None,
    )

    print()
    if failures:
        print("statuses the dropdown offers but the server refuses:", ", ".join(failures))
    else:
        print("every offered status was accepted")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
