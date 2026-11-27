"""Complete the deployment: add the required runtime env vars and launch the server robustly.

Findings that led here:
  * The server starts fine, but the FIRST request fails because `src/server/env.ts` fail-closes when
    `APP_MASTER_KEY` is missing:
      `Error: [env] missing APP_MASTER_KEY (64 hex chars)` (env.ts:30-35)
    That is a deliberate production guard ("no ephemeral fallback"), so we must supply a real key.
  * The app also reads PII_KEY_REFERENCE / CONTACT_FINGERPRINT_KEY_REFERENCE (see .env.example) for
    T06+ PII envelopes. Provide them so those paths do not fail later.
  * The SSH-launched server must be fully detached (setsid + nohup + closed stdin), otherwise it dies
    with the SSH session.

Keys are generated on-host with crypto.randomBytes and written straight into the deployed .env.
They are NOT printed here (never log secrets) -- only their presence and length is reported.
"""
import os
import sys

import paramiko

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

HOST = os.environ["SSH_HOST"]
PORT = int(os.environ.get("SSH_PORT", "22"))
USER = os.environ["SSH_USER"]
PWD = os.environ["SSH_PASS"]
PUBLIC = "/home/1319127.cloudwaysapps.com/msscjqwszv/public_html"
URL = "phpstack-1319127-6601440.cloudwaysapps.com"

c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect(HOST, port=PORT, username=USER, password=PWD, timeout=25, allow_agent=False, look_for_keys=False)


def sh(cmd, timeout=200):
    _, so, se = c.exec_command(cmd, timeout=timeout)
    return so.read().decode("utf-8", "replace").strip(), se.read().decode("utf-8", "replace").strip()


print("=== 1) what env vars does the deployed .env currently have? ===")
out, _ = sh(f"sed 's/\\(PASS\\|KEY\\).*=.*/\\1=<REDACTED>/' {PUBLIC}/.env")
print(out)

print("\n=== 2) append the required runtime keys (generated on-host, never printed) ===")
# Use python3 on the host to generate and append, avoiding any secret in the command line.
script = f'''
import secrets, pathlib
p = pathlib.Path("{PUBLIC}/.env")
txt = p.read_text()
add = {{}}
if "APP_MASTER_KEY=" not in txt:
    add["APP_MASTER_KEY"] = secrets.token_hex(32)
if "PII_KEY_REFERENCE=" not in txt:
    add["PII_KEY_REFERENCE"] = "local:" + secrets.token_hex(32)
if "CONTACT_FINGERPRINT_KEY_REFERENCE=" not in txt:
    add["CONTACT_FINGERPRINT_KEY_REFERENCE"] = "local:" + secrets.token_hex(32)
if add:
    with p.open("a") as f:
        f.write("\\n# --- required by src/server/env.ts (fail-closed in production) ---\\n")
        for k, v in add.items():
            f.write(f"{{k}}={{v}}\\n")
    print("added:", ", ".join(add))
else:
    print("already present, nothing added")
'''
out, err = sh(f"python3 - <<'PYEOF'\n{script}\nPYEOF")
print(out or err)

print("\n=== 3) verify presence + correct shape (lengths only, no values) ===")
out, _ = sh(f"python3 -c \""
            f"import pathlib,re;"
            f"t=pathlib.Path('{PUBLIC}/.env').read_text();"
            f"print('APP_MASTER_KEY len:', len(re.search(r'APP_MASTER_KEY=(\\w+)',t).group(1)) if re.search(r'APP_MASTER_KEY=(\\w+)',t) else 'MISSING');"
            f"print('is 64 hex:', bool(re.search(r'APP_MASTER_KEY=[0-9a-f]{{64}}$',t,re.M)));"
            f"print('PII_KEY_REFERENCE set:', 'PII_KEY_REFERENCE=' in t);"
            f"print('CONTACT_FINGERPRINT_KEY_REFERENCE set:', 'CONTACT_FINGERPRINT_KEY_REFERENCE=' in t)\"")
print(out)

print("\n=== 4) restart the server detached ===")
out, _ = sh("pkill -f 'node server/index.mjs'; sleep 2; echo killed")
print(out)
chan = c.get_transport().open_session()
chan.exec_command(f"cd {PUBLIC} && PORT=3000 NODE_ENV=production "
                  "setsid nohup node server/index.mjs > /tmp/dumpster.log 2>&1 < /dev/null & echo ok")
import time
time.sleep(9)
chan.close()

out, _ = sh("pgrep -af 'node server/index.mjs' | grep -v pgrep || echo NOT-RUNNING")
print("process:", out)
out, _ = sh("ss -lntp 2>/dev/null | grep ':3000' || echo 'not listening'")
print("port:", out)

print("\n=== 5) direct request to the app ===")
out, _ = sh("curl -s -o /tmp/_d -w 'code=%{http_code} bytes=%{size_download}' --max-time 30 http://127.0.0.1:3000/; echo; "
            "head -c 300 /tmp/_d | tr -d '\\n'")
print(out)
out, _ = sh("tail -20 /tmp/dumpster.log")
print("log:\n", out or "(empty)")

print("\n=== 6) through PHP + nginx origin ===")
out, _ = sh(f"curl -s -o /tmp/_o -w 'code=%{{http_code}} bytes=%{{size_download}}' --max-time 40 "
            f"-H 'Host: {URL}' 'http://127.0.0.1:8086/'; echo; head -c 300 /tmp/_o | tr -d '\\n'")
print(out)

c.close()
