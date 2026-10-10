"""End-to-end test of the customer auth + address flow against the running local dev server.

Exercises the real HTTP API (not the DB directly) the way the browser does: cookie jar, CSRF header,
same-origin writes. Uses a clearly-marked test account and DELETES it afterwards.

Run with the dev server up on the port below.
"""
import json
import sys
import urllib.error
import urllib.request
import http.cookiejar

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BASE = "http://127.0.0.1:4001"
EMAIL = "e2e.customer@example.invalid"
PASSWORD = "correct-horse-battery-staple-42"  # 32 chars, passes the 15-char policy

jar = http.cookiejar.CookieJar()
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))

csrf = {"token": None}
results = []


def make_cleanup_sql():
    """Returns a callable deleting this script's test account, or None if no DB is reachable.

    Mirrors the connection settings the dev server uses (.env.local). Best-effort: the test still
    works without it, it just cannot remove the account row.
    """
    import os
    import subprocess

    exe = os.environ.get("VERIFY_MYSQL_EXE", "")
    if not exe or not os.path.exists(exe):
        return None

    def run():
        stmts = (
            "DELETE FROM customer_addresses WHERE customer_id IN "
            "(SELECT id FROM customers WHERE email = %s);"
            "DELETE FROM customer_sessions WHERE customer_id IN "
            "(SELECT id FROM customers WHERE email = %s);"
            "DELETE FROM customers WHERE email = %s;"
        ) % (repr(EMAIL), repr(EMAIL), repr(EMAIL))
        cmd = [exe, "-h", "127.0.0.1", "-P", os.environ.get("VERIFY_MYSQL_PORT", "3399"),
               "-u", "root", "-p" + os.environ.get("VERIFY_MYSQL_PASS", ""), "dumpster_verify",
               "-e", stmts]
        r = subprocess.run(cmd, capture_output=True, text=True)
        return r.returncode, r.stderr

    return run


cleanup_sql = make_cleanup_sql()


def call(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method)
    req.add_header("Accept", "application/json")
    # The server's requireOrigin() rejects writes without a same-origin Origin header. A real browser
    # always sends this; our script must too, or every write looks like a CSRF attempt.
    req.add_header("Origin", BASE)
    if data is not None:
        req.add_header("Content-Type", "application/json")
    if csrf["token"]:
        req.add_header("x-csrf-token", csrf["token"])
    try:
        with opener.open(req, timeout=30) as res:
            t = res.headers.get("x-csrf-token")
            if t:
                csrf["token"] = t
            raw = res.read().decode()
            parsed = json.loads(raw) if raw else None
            # Success bodies are wrapped as {"data": ..., "meta": {...}}; unwrap the payload.
            if isinstance(parsed, dict) and "data" in parsed:
                parsed = parsed["data"]
            return res.status, parsed
    except urllib.error.HTTPError as e:
        raw = e.read().decode()
        try:
            parsed = json.loads(raw) if raw else None
        except json.JSONDecodeError:
            parsed = raw
        return e.code, parsed


def check(label, ok, detail=""):
    results.append((label, ok))
    print(f"  {'PASS' if ok else 'FAIL'}  {label}{('  -> ' + str(detail)) if detail else ''}")


print("=== 1) unauthenticated /me must be 401 ===")
s, b = call("GET", "/api/v1/customer/me")
check("guest /me -> 401", s == 401, s)

print("\n=== 2) register ===")
s, b = call("POST", "/api/v1/customer/register",
            {"email": EMAIL, "password": PASSWORD, "displayName": "E2E Tester"})
already = s == 409
if already:
    print("  (account already exists from a previous run; will log in instead)")
check("register -> 201 or already-exists 409", s in (201, 409), s)
# A 409 means the account existed, so no session was created and no CSRF token is issued.
if s == 201:
    check("register issued a CSRF token", csrf["token"] is not None)
if isinstance(b, dict) and "customer" in b:
    check("register response has no password_hash", "password_hash" not in json.dumps(b))

print("\n=== 3) weak password rejected ===")
s, b = call("POST", "/api/v1/customer/register", {"email": "weak@example.invalid", "password": "short"})
check("short password -> 422", s == 422, s)

print("\n=== 4) sign out, then log in ===")
s, b = call("POST", "/api/v1/customer/logout")
check("logout -> 204", s == 204, s)
csrf["token"] = None
s, b = call("POST", "/api/v1/customer/login", {"email": EMAIL, "password": PASSWORD})
check("login -> 200", s == 200, s)
check("login issued a CSRF token", csrf["token"] is not None)

print("\n=== 5) wrong password must be generic 401 ===")
s, b = call("POST", "/api/v1/customer/login", {"email": EMAIL, "password": "definitely-wrong-password"})
msg = b.get("error", {}).get("message") if isinstance(b, dict) else b
check("bad password -> 401", s == 401, s)
check("message does not reveal whether the account exists",
      "incorrect" in str(msg).lower() and "not found" not in str(msg).lower(), msg)

print("\n=== 6) authenticated /me ===")
s, b = call("GET", "/api/v1/customer/me")
check("/me -> 200", s == 200, s)
check("/me returns the right email", isinstance(b, dict) and b.get("customer", {}).get("email") == EMAIL)

print("\n=== 7) address create ===")
s, b = call("POST", "/api/v1/customer/addresses",
            {"label": "Home", "line1": "100 E 6th St", "city": "Austin", "state": "tx",
             "postalCode": "78701", "isDefault": True})
check("create address -> 201", s == 201, s)
addr_id = b.get("id") if isinstance(b, dict) else None
check("first address is default", isinstance(b, dict) and b.get("isDefault") is True)
check("state upper-cased", isinstance(b, dict) and b.get("state") == "TX")

print("\n=== 8) validation ===")
s, b = call("POST", "/api/v1/customer/addresses",
            {"line1": "1 X St", "city": "Austin", "state": "TX", "postalCode": "abc"})
check("bad postal code -> 422", s == 422, s)
s, b = call("POST", "/api/v1/customer/addresses",
            {"line1": "1 X St", "city": "Austin", "state": "Texas", "postalCode": "78701"})
check("bad state -> 422", s == 422, s)

print("\n=== 9) address update ===")
if addr_id:
    s, b = call("PUT", f"/api/v1/customer/addresses/{addr_id}",
                {"label": "Rental", "line1": "200 W 2nd St", "city": "Austin", "state": "TX",
                 "postalCode": "78701"})
    check("update address -> 200", s == 200, s)
    check("label updated", isinstance(b, dict) and b.get("label") == "Rental")

print("\n=== 10) address list ===")
s, b = call("GET", "/api/v1/customer/addresses")
check("list addresses -> 200", s == 200, s)
listed = b.get("addresses", []) if isinstance(b, dict) else []
# Assert on the address this run created rather than an absolute count: a leftover account from an
# aborted earlier run may legitimately hold extra rows.
check("created address is in the list", any(a.get("id") == addr_id for a in listed))

print("\n=== 11) cross-account isolation (no cookie -> no access) ===")
saved = csrf["token"]
csrf["token"] = None
bare = urllib.request.build_opener()  # fresh opener, no cookies
req = urllib.request.Request(BASE + "/api/v1/customer/addresses")
try:
    with bare.open(req, timeout=20) as r:
        check("addresses without session -> 401", False, r.status)
except urllib.error.HTTPError as e:
    check("addresses without session -> 401", e.code == 401, e.code)
csrf["token"] = saved

print("\n=== 12) CSRF enforcement on writes ===")
saved = csrf["token"]
csrf["token"] = None
s, b = call("POST", "/api/v1/customer/addresses",
            {"line1": "9 Evil St", "city": "Austin", "state": "TX", "postalCode": "78701"})
check("write without CSRF -> 403", s == 403, s)
csrf["token"] = saved

print("\n=== 13) cleanup: delete the address, then the test account ===")
if addr_id:
    s, b = call("DELETE", f"/api/v1/customer/addresses/{addr_id}")
    check("delete address -> 204", s == 204, s)
s, b = call("DELETE", f"/api/v1/customer/addresses/{addr_id}")
check("deleting again -> 404", s == 404, s)

# Cleanup must run even when assertions failed, or leftover rows make the next run flaky.
try:
    if addr_id:
        call("DELETE", f"/api/v1/customer/addresses/{addr_id}")
    call("POST", "/api/v1/customer/logout")
except Exception as e:  # noqa: BLE001 - cleanup is best-effort; never mask the real failures
    print("  (cleanup warning:", e, ")")

# There is no account-deletion endpoint (logout only revokes sessions), so the customer row itself
# would survive and make the next run take the 409 "already exists" path instead of a fresh
# registration. Remove it directly so each run starts from a true clean slate and exercises the
# real first-time signup path.
if cleanup_sql:
    s, b = cleanup_sql()
    if s != 0:
        print("  (account cleanup failed; next run will log in instead of registering)")

failed = [label for label, ok in results if not ok]
print(f"\n{'=' * 60}")
print(f"passed {len(results) - len(failed)}/{len(results)}")
if failed:
    print("FAILED:")
    for f in failed:
        print("  -", f)
sys.exit(1 if failed else 0)
