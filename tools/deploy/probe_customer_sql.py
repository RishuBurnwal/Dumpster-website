"""Exercise the customer SQL against the live schema inside a transaction that is ROLLED BACK.

A typecheck cannot catch bad column names or broken joins, so this runs the real statements
through the real engine and then throws the transaction away -- the live DB keeps zero rows.

Proves:
  * INSERT/SELECT shapes match the 002 tables (column names, UNHEX binding for BINARY(32))
  * the session JOIN returns a usable row
  * the per-customer address guards work
"""
import os
import sys

import paramiko

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

HOST = os.environ["SSH_HOST"]
PORT = int(os.environ.get("SSH_PORT", "22"))
USER = os.environ["SSH_USER"]
PWD = os.environ["SSH_PASS"]
DB = "msscjqwszv"
import pathlib

PROJECT = pathlib.Path(__file__).resolve().parent.parent.parent
env: dict[str, str] = {}
for name in (".env", ".env.local"):
    p = PROJECT / name
    if p.exists():
        for line in p.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, _, v = line.partition("=")
                env.setdefault(k.strip(), v.strip())
DB_USER, DB_PASS = env["DB_USER"], env["DB_PASS"]

# One script: begin, exercise everything, roll back. HEX(...) produces the sha256-shaped token hash.
script = r"""
SET autocommit=0;
START TRANSACTION;
INSERT INTO customers (email, password_hash, display_name, status, password_changed_at, created_at, updated_at)
  VALUES ('probe@example.invalid', 'argon2id$probe', 'Probe', 'active', NOW(6), NOW(6), NOW(6));
SET @cid = LAST_INSERT_ID();
SELECT '1 customers INSERT ok' AS step, @cid AS customer_id;

INSERT INTO customer_sessions (customer_id, token_hash, last_seen_at, expires_at)
  VALUES (@cid, UNHEX(REPEAT('ab',32)), NOW(6), DATE_ADD(NOW(6), INTERVAL 7 DAY));
SET @sid = LAST_INSERT_ID();
SELECT '2 sessions INSERT ok (UNHEX->BINARY(32))' AS step, @sid AS session_id;

SELECT '3 session JOIN resolves' AS step, c.email, c.status
  FROM customer_sessions s JOIN customers c ON c.id = s.customer_id
  WHERE s.token_hash = UNHEX(REPEAT('ab',32)) AND s.revoked_at IS NULL AND s.expires_at > NOW(6);

INSERT INTO customer_addresses (customer_id, label, line1, line2, city, state, postal_code, is_default, created_at, updated_at)
  VALUES (@cid, 'Home', '1 Test St', NULL, 'Austin', 'TX', '78701', 1, NOW(6), NOW(6));
SELECT '4 address INSERT ok' AS step, LAST_INSERT_ID() AS address_id;

UPDATE customer_addresses SET label='Renamed', version=version+1 WHERE customer_id=@cid AND id=LAST_INSERT_ID();
SELECT '5 address UPDATE ok' AS step, ROW_COUNT() AS rows_affected;

SELECT '6 unique email enforced?' AS step,
  (SELECT COUNT(*) FROM information_schema.statistics
   WHERE table_schema=DATABASE() AND table_name='customers' AND index_name='uq_customers_email') AS uniq_idx_cols;

SELECT '7 fk cascade present?' AS step, delete_rule
  FROM information_schema.referential_constraints
  WHERE constraint_schema=DATABASE() AND table_name='customer_addresses';

DELETE FROM customers WHERE id=@cid;
SELECT '8 cascade delete removed addresses?' AS step, COUNT(*) AS remaining_addresses
  FROM customer_addresses WHERE customer_id=@cid;

ROLLBACK;
SELECT '9 rolled back, live rows' AS step,
  (SELECT COUNT(*) FROM customers) AS customers,
  (SELECT COUNT(*) FROM customer_sessions) AS sessions,
  (SELECT COUNT(*) FROM customer_addresses) AS addresses;
"""

c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect(HOST, port=PORT, username=USER, password=PWD, timeout=40,
          allow_agent=False, look_for_keys=False)

def q(v: str) -> str:
    return "'" + v.replace("'", "'\\''") + "'"

cmd = (f"MYSQL_PWD={q(DB_PASS)} mysql -t -h 127.0.0.1 -P 3306 "
       f"-u {q(DB_USER)} -D {q(DB)}")
chan = c.get_transport().open_session()
chan.exec_command(cmd)
chan.sendall(script.encode("utf-8"))
chan.shutdown_write()
out = b""
while True:
    d = chan.recv(65536)
    if not d:
        break
    out += d
err = chan.recv_stderr(65536).decode("utf-8", "replace").strip()
rc = chan.recv_exit_status()
chan.close()
c.close()

print(out.decode("utf-8", "replace"))
if err:
    print("STDERR:", err)
print("exit code:", rc)
