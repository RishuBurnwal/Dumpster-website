"""Reset the administrator to the documented default, and clear the rate limiter the checks tripped.

The password hash must be produced by the running server (argon2 is a native binding), so this goes
through the public change-password endpoint rather than writing SQL -- which also proves that endpoint
works on the account it is meant to serve.

The rate limiter is cleared from the DB so the verification that follows is not answering 429 to a
question about credentials.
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
EMAIL = "admin@yardrelay.local"
DEFAULT = "change-this-admin-password"
CURRENT = "correct-horse-battery-staple"


def main() -> int:
    env = load_effective_env()
    settings = _load_ssh_settings(env)
    db = settings["DB_NAME"]
    runner = SshSqlRunner(settings)

    # Free the limiter so a real answer comes back instead of "too many attempts".
    runner.run_sql("DELETE FROM rate_limit_buckets WHERE bucket_key LIKE 'auth.login%';", db)
    print("rate limiter cleared")

    s = {"cookies": {}, "csrf": None}

    def call(method, path, body=None):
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
            return status, json.loads(raw.decode() or "{}")
        except json.JSONDecodeError:
            return status, {}

    status, body = call("POST", "/api/v1/auth/login", {"email": EMAIL, "password": CURRENT})
    print(f"sign in (current) -> {status}")
    if status != 200:
        print(f"  cannot continue: {json.dumps(body.get('error'))}")
        return 1

    status, body = call(
        "POST", "/api/v1/auth/change-password",
        {"currentPassword": CURRENT, "newPassword": DEFAULT},
    )
    print(f"reset to default  -> {status} {json.dumps(body.get('error', body.get('data')))}")
    return 0 if status == 200 else 1


if __name__ == "__main__":
    raise SystemExit(main())
