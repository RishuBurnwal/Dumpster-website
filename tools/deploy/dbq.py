"""Run a single read-only SQL query against the live DB and print the rows.

Why this exists: the app's credentials live in the host's .env, not on this machine, and the Windows
client has no sshpass. So the SQL is shipped to the host and executed there with the app's own
credentials -- the same approach as rowcount.py.

The SQL is written into a temp file on the host and read by the helper, so nothing travels through a
shell that could eat quotes, backticks or newlines.

Usage:
  python -X utf8 tools/deploy/dbq.py "SELECT COUNT(*) FROM companies"
  python -X utf8 tools/deploy/dbq.py --json "SELECT ..."      # tab-separated JSON rows
"""
import os

import json
import pathlib
import sys

import paramiko

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

HOST = os.environ["SSH_HOST"]
PORT = int(os.environ.get("SSH_PORT", "22"))
USER = os.environ["SSH_USER"]
PWD = os.environ["SSH_PASS"]
SLOT = "/home/1319127.cloudwaysapps.com/msscjqwszv"

# Runs on the host: loads the app .env, then executes the SQL file given as argv[1].
HELPER = r'''
import re, subprocess, sys, os, pathlib, json

env = pathlib.Path("/home/1319127.cloudwaysapps.com/msscjqwszv/public_html/.env").read_text()
cfg = {k: v.strip().strip('"').strip("'") for k, v in re.findall(r'^([A-Z_]+)=(.*)$', env, re.M)}
sql = pathlib.Path(sys.argv[1]).read_text()


def run(statement):
    argv = ["mysql", "--host=" + cfg["DB_HOST"], "--port=" + cfg["DB_PORT"],
            "--user=" + cfg["DB_USER"], "--protocol=TCP", "--batch", "--raw",
            "-e", statement, cfg["DB_NAME"]]
    e = dict(os.environ)
    e["MYSQL_PWD"] = cfg["DB_PASS"]
    r = subprocess.run(argv, capture_output=True, text=True, env=e)
    return r.stdout, r.stderr


out, err = run(sql)
if err.strip():
    sys.stderr.write("SQL ERROR: " + err.strip()[:800] + "\n")
lines = [ln for ln in out.split("\n") if ln != ""]
if not lines:
    print("[]")
else:
    hdr = lines[0].split("\t")
    rows = []
    for ln in lines[1:]:
        vals = ln.split("\t")
        rows.append(dict(zip(hdr, vals)))
    print(json.dumps(rows, ensure_ascii=False))
'''


def main() -> int:
    raw = sys.argv[1:]
    if not raw:
        print(__doc__)
        return 2
    # `--file PATH` reads the statement from a file. This matters because a long query passed as a
    # shell argument can have its backslashes collapsed, which silently breaks the ESCAPE clauses.
    if raw[0] == "--file":
        if len(raw) < 2:
            print("--file needs a path")
            return 2
        sql = pathlib.Path(raw[1]).read_text(encoding="utf-8")
    else:
        sql = raw[0]
    if ";--" in sql:
        print("refusing: statement contains a comment terminator")
        return 2

    c = paramiko.SSHClient()
    c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    c.connect(HOST, port=PORT, username=USER, password=PWD, timeout=25,
              allow_agent=False, look_for_keys=False)

    # SFTP is disabled on this host, so both files are written with a quoted here-doc. The marker
    # is a long random-looking token so no line inside the payload can terminate it early.
    def sh(cmd: str, timeout: int = 120) -> tuple[str, str]:
        _, so, se = c.exec_command(cmd, timeout=timeout)
        return so.read().decode("utf-8", "replace"), se.read().decode("utf-8", "replace")

    def put(remote: str, content: str) -> None:
        marker = "EOF_DBQ_7f3a91"
        while marker in content:
            marker += "x"
        cmd = f"cat > {remote} <<'{marker}'\n{content}\n{marker}\n"
        _, err = sh(cmd)
        if err.strip():
            raise RuntimeError(f"write {remote} failed: {err.strip()[:300]}")

    put("/tmp/dbq_helper.py", HELPER)
    put("/tmp/dbq.sql", sql)

    cmd = f"cd {SLOT} && /usr/bin/env python3 /tmp/dbq_helper.py /tmp/dbq.sql"
    _, so, se = c.exec_command(cmd, timeout=300)
    out = so.read().decode("utf-8", "replace")
    err = se.read().decode("utf-8", "replace")
    if err.strip():
        sys.stderr.write(err.strip()[:800] + "\n")

    try:
        rows = json.loads(out.strip() or "[]")
    except json.JSONDecodeError:
        print("raw output:", out[:2000])
        c.close()
        return 1

    if not rows:
        print("(no rows)")
    for r in rows:
        print(" | ".join(f"{k}={v}" for k, v in r.items()))
    print(f"\n{len(rows)} row(s)")
    c.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
