"""Confirm the two quote emails landed in the sender mailbox. Prints subjects only."""
import os
import sys

import paramiko

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

SSH_HOST = os.environ["SSH_HOST"]
SSH_PORT = int(os.environ.get("SSH_PORT", "22"))
SSH_USER = os.environ["SSH_USER"]
SSH_PASS = os.environ["SSH_PASS"]
PUBLIC = "/home/1319127.cloudwaysapps.com/msscjqwszv/public_html"

REMOTE = r"""
import imaplib, email, pathlib
env = {}
for line in pathlib.Path(%r).read_text().splitlines():
    line=line.strip()
    if not line or line.startswith('#') or '=' not in line: continue
    k,v=line.split('=',1)
    v=v.strip()
    if len(v)>=2 and v[0]==v[-1] and v[0] in '"\'':
        v=v[1:-1]
    env[k.strip()]=v
host=env['SMTP_HOST']
user=env['SMTP_USER']
pw=env['SMTP_PASS']
box=imaplib.IMAP4_SSL(host, 993)
box.login(user, pw)
names=[]
typ, data = box.list()
print('LIST', typ)
for raw in data or []:
    names.append(raw.decode('utf-8','replace'))
print('FOLDERS', len(names))
for folder in ('INBOX','Sent','INBOX.Sent','Sent Items'):
    typ, _ = box.select(folder, readonly=True)
    if typ != 'OK':
        print('SKIP', folder, typ)
        continue
    typ, ids = box.search(None, 'SUBJECT', 'YR-TESTMAIL')
    found = ids[0].split() if typ=='OK' and ids and ids[0] else []
    print('FOLDER', folder, 'matches', len(found))
    for i in found[-6:]:
        typ, msg = box.fetch(i, '(BODY.PEEK[HEADER.FIELDS (SUBJECT TO)])')
        header = msg[0][1].decode('utf-8','replace').replace('\r',' ').replace('\n',' ')
        print('MSG', header[:240])
box.logout()
""" % (PUBLIC + "/.env")


def main() -> int:
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    client.connect(SSH_HOST, port=SSH_PORT, username=SSH_USER, password=SSH_PASS, timeout=30)
    _in, out, err = client.exec_command("python3 -c " + repr(REMOTE), timeout=60)
    print(out.read().decode("utf-8", "replace"))
    error = err.read().decode("utf-8", "replace")
    if error.strip():
        print(error)
    client.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
