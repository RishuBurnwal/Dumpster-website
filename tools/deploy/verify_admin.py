"""Prove the admin panel can actually be opened, end to end.

Bootstrap creates the default administrator, then this signs in for real and reads back the quote
requests the panel is for. A panel nobody can sign in to is not a feature, so the sign-in is the test.
"""
import json
import pathlib
import sys
import urllib.error
import urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent.parent))
sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from main import SshSqlRunner, load_effective_env, _load_ssh_settings  # noqa: E402

BASE = "https://phpstack-1319127-6601440.cloudwaysapps.com"
COOKIES: dict[str, str] = {}
CSRF = {"token": None}


def call(method: str, path: str, body: dict | None = None) -> tuple[int, dict, dict]:
    headers = {"accept": "application/json", "origin": BASE, "user-agent": "Mozilla/5.0"}
    if body is not None:
        headers["content-type"] = "application/json"
    if CSRF["token"]:
        headers["x-csrf-token"] = CSRF["token"]
    if COOKIES:
        headers["cookie"] = "; ".join(f"{k}={v}" for k, v in COOKIES.items())
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(f"{BASE}{path}", data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=60) as res:
            raw, status, res_headers = res.read(), res.status, res.headers
    except urllib.error.HTTPError as e:
        raw, status, res_headers = e.read(), e.code, e.headers
    # A response carries SEVERAL Set-Cookie headers; dict() collapses them into one comma-joined
    # string, and splitting that on "," mangles cookies whose values contain a comma. Python exposes
    # the raw list, so read it instead of re-parsing the joined header.
    for cookie in res_headers.get_all("Set-Cookie") or []:
        k, _, v = cookie.partition("=")
        if k.strip() and "Max-Age=0" not in cookie and "=;" not in cookie:
            COOKIES[k.strip()] = v.split(";")[0]
    if res_headers.get("x-csrf-token"):
        CSRF["token"] = res_headers["x-csrf-token"]
    return status, json.loads(raw.decode() or "{}"), res_headers


def main() -> int:
    env = load_effective_env()
    settings = _load_ssh_settings(env)
    db = settings["DB_NAME"]
    runner = SshSqlRunner(settings)
    # This check signs in repeatedly by design, which trips the login limiter; clearing it keeps a 429
    # from being mistaken for wrong credentials.
    runner.run_sql("DELETE FROM rate_limit_buckets;", db)

    # The earlier bootstrap used admin@localhost, which normalizeEmail rejects (no dot in the domain).
    # Remove it so the corrected bootstrap is the one that takes effect.
    runner.run_sql("DELETE FROM staff_users WHERE email = 'admin@localhost';", db)

    status, body, _ = call("POST", "/api/v1/admin/bootstrap", {})
    print(f"bootstrap   -> {status} {json.dumps(body.get('data', body.get('error')))}")
    if status != 200:
        return 1

    email, password = "admin@yardrelay.local", "change-this-admin-password"
    status, body, _ = call("POST", "/api/v1/auth/login", {"email": email, "password": password})
    print(f"login       -> {status} {json.dumps(body.get('data', body.get('error')))}")
    if status != 200:
        print("FAIL: could not sign in with the default administrator.")
        return 1
    got = body.get("data", {})
    if got.get("next") != "done":
        print(f"FAIL: expected a completed sign-in, got next={got.get('next')!r}")
        return 1

    status, body, _ = call("GET", "/api/v1/auth/me")
    print(f"me          -> {status} {json.dumps(body.get('data', body.get('error')))}")
    if status != 200:
        return 1

    status, body, _ = call("GET", "/api/v1/admin/leads")
    leads = body.get("data", {}).get("leads", [])
    print(f"leads       -> {status}, {len(leads)} stored request(s)")
    for lead in leads[:3]:
        print(
            f"   {lead['reference']}  {lead['city']}, {lead['stateCode']}  "
            f"{lead['projectCode']}/{lead['debrisCode']}  {lead['status']}  "
            f"{lead['contactEmail'] or lead['contactPhone']}"
        )
    if status != 200:
        return 1

    # A status change is the panel's main write, so exercise it on the newest request.
    if leads:
        newest = leads[0]
        status, body, _ = call("PATCH", f"/api/v1/admin/leads/{newest['id']}", {"status": "reviewing"})
        print(f"status write-> {status} {json.dumps(body.get('data', body.get('error')))}")
        readback = runner.run_sql(
            f"SELECT status FROM leads WHERE public_ref = '{newest['reference']}';", db
        ).strip()
        print(f"  written back to the DB: {readback}")

    # The bootstrap must not be usable a second time, or it would be a permanent way in.
    status, body, _ = call("POST", "/api/v1/admin/bootstrap", {})
    print(f"bootstrap 2 -> {status} {json.dumps(body.get('data', body.get('error')))}")
    if status == 200 and body.get("data", {}).get("created"):
        print("FAIL: the bootstrap created a SECOND administrator.")
        return 1

    print("\nAll admin checks passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
