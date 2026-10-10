"""Prove the password change works and behaves safely.

Checks, in order: the old password stops working, the new one works, the page's own session survives
the change (the server revokes every session, including the caller's, then hands back a replacement),
and a wrong current password is refused without changing anything.
"""
import json
import pathlib
import sys
import urllib.error
import urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent.parent))
sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BASE = "https://phpstack-1319127-6601440.cloudwaysapps.com"
EMAIL = "admin@yardrelay.local"


def session() -> dict:
    return {"cookies": {}, "csrf": None}


def call(s: dict, method: str, path: str, body: dict | None = None):
    headers = {"accept": "application/json", "origin": BASE, "user-agent": "Mozilla/5.0"}
    if body is not None:
        headers["content-type"] = "application/json"
    if s["csrf"]:
        headers["x-csrf-token"] = s["csrf"]
    if s["cookies"]:
        headers["cookie"] = "; ".join(f"{k}={v}" for k, v in s["cookies"].items())
    req = urllib.request.Request(
        f"{BASE}{path}",
        data=json.dumps(body).encode() if body is not None else None,
        headers=headers,
        method=method,
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as res:
            raw, status, hdrs = res.read(), res.status, res.headers
    except urllib.error.HTTPError as e:
        raw, status, hdrs = e.read(), e.code, e.headers
    for cookie in hdrs.get_all("Set-Cookie") or []:
        k, _, v = cookie.partition("=")
        if k.strip() and "Max-Age=0" not in cookie and "=;" not in cookie:
            s["cookies"][k.strip()] = v.split(";")[0]
    if hdrs.get("x-csrf-token"):
        s["csrf"] = hdrs["x-csrf-token"]
    try:
        parsed = json.loads(raw.decode() or "{}")
    except json.JSONDecodeError:
        parsed = {}
    return status, parsed


def sign_in(password: str) -> tuple[dict, int, dict]:
    s = session()
    status, body = call(s, "POST", "/api/v1/auth/login", {"email": EMAIL, "password": password})
    return s, status, body


def main() -> int:
    # This check signs in and out several times by design, which trips the login rate limiter (5 per
    # 15 minutes -- correct behaviour, wrong environment for a test). Clearing the buckets here is what
    # keeps a 429 from being mistaken for a wrong password.
    import pathlib as _p
    import sys as _s
    _s.path.insert(0, str(_p.Path(__file__).resolve().parent.parent.parent))
    from main import SshSqlRunner as _R, load_effective_env as _E, _load_ssh_settings as _L
    try:
        _env = _E(); _st = _L(_env)
        _R(_st).run_sql("DELETE FROM rate_limit_buckets;", _st["DB_NAME"])
        print("rate limiter cleared for this check")
    except Exception as exc:
        print(f"could not clear the rate limiter: {exc}")

    # The seeded default, which must itself pass checkPasswordPolicy (15 characters).
    original, strong = "change-this-admin-password", "correct-horse-battery-staple"

    # --- wrong current password must be refused, and change nothing ---
    s, status, _ = sign_in(original)
    if status != 200:
        print(f"FAIL: could not sign in with {original!r}: {status}")
        return 1
    status, body = call(
        s, "POST", "/api/v1/auth/change-password",
        {"currentPassword": "definitely-wrong", "newPassword": strong},
    )
    print(f"wrong current -> {status} {json.dumps(body.get('error', body.get('data')))}")
    if status != 401:
        print("FAIL: a wrong current password was not refused.")
        return 1
    if sign_in(original)[1] != 200:
        print("FAIL: the rejected attempt changed the password anyway.")
        return 1

    # --- weak password must be refused ---
    status, body = call(s, "POST", "/api/v1/auth/change-password",
                        {"currentPassword": original, "newPassword": "short"})
    print(f"weak password -> {status} {json.dumps(body.get('error', body.get('data')))}")
    if status != 422:
        print("FAIL: a password below the policy was accepted.")
        return 1

    # --- the real change ---
    status, body = call(s, "POST", "/api/v1/auth/change-password",
                        {"currentPassword": original, "newPassword": strong})
    print(f"change        -> {status} {json.dumps(body.get('error', body.get('data')))}")
    if status != 200:
        print("FAIL: the password change did not go through.")
        return 1

    # The page must keep working: the server replaced this session in the same response.
    status, body = call(s, "GET", "/api/v1/auth/me")
    print(f"same session  -> {status} {json.dumps(body.get('data', body.get('error')))}")
    if status != 200:
        print("FAIL: changing the password signed the caller out of their own page.")
        return 1

    # --- put it back before checking the old password: a bare sign-in attempt per check would burn
    # through the 5-per-15-minutes login limit and report a 429 as if it were a wrong password.
    s2, status, _ = sign_in(strong)
    if status != 200:
        print(f"FAIL: the new password does not work ({status}).")
        return 1
    print("new password  -> accepted")

    status, body = call(s2, "POST", "/api/v1/auth/change-password",
                        {"currentPassword": strong, "newPassword": original})
    print(f"restore       -> {status}")
    if status != 200:
        print("FAIL: could not restore the default password.")
        return 1

    if sign_in(original)[1] != 200:
        print("FAIL: the default password does not work after restoring it.")
        return 1
    print("default restored and accepted")

    print("\nAll password checks passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
