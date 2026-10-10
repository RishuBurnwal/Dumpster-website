// Data access for customer accounts + addresses (migration 002_customer_accounts.sql).
//
// Mirrors src/server/identity/repository.ts deliberately, so the two auth paths behave the same way:
//   * token hashes are hex STRINGS here and bound with UNHEX(?) into BINARY(32) columns. Never bind a
//     live Buffer across an await (BUG-010: small Buffers alias Node's shared slab and get recycled).
//   * `updated_at` is set explicitly on update, and `version` is bumped for optimistic concurrency.
//   * writes that must be atomic take a `Db` that may be a transaction connection.
import type mysql from "mysql2/promise";

export type Db = mysql.Pool | mysql.PoolConnection;

export type Customer = {
  id: number;
  email: string;
  username: string | null;
  display_name: string | null;
  preferred_yard: number | null;
  phone: string | null;
  website: string | null;
  status: string;
  password_hash: string | null;
  password_changed_at: Date;
  email_verified_at: Date | null;
  last_login_at: Date | null;
  created_at: Date;
  updated_at: Date;
  version: number;
};

export type CustomerSession = {
  id: number;
  customer_id: number;
  last_seen_at: Date;
  expires_at: Date;
  revoked_at: Date | null;
  created_at: Date;
};

export type CustomerAddress = {
  id: number;
  customer_id: number;
  label: string | null;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  postal_code: string;
  is_default: number;
  created_at: Date;
  updated_at: Date;
  version: number;
};

const CUSTOMER_COLS =
  "id, email, username, display_name, preferred_yard, phone, website, status, password_hash, password_changed_at, " +
  "email_verified_at, last_login_at, created_at, updated_at, version";

// ---- accounts ------------------------------------------------------------

export async function findCustomerByEmail(db: Db, email: string): Promise<Customer | null> {
  const [rows] = (await db.query(`SELECT ${CUSTOMER_COLS} FROM customers WHERE email = ? LIMIT 1`, [
    email,
  ])) as [Customer[], unknown];
  return rows[0] ?? null;
}

export async function findCustomerByUsername(db: Db, username: string): Promise<Customer | null> {
  const [rows] = (await db.query(
    `SELECT ${CUSTOMER_COLS} FROM customers WHERE username = ? LIMIT 1`,
    [username],
  )) as [Customer[], unknown];
  return rows[0] ?? null;
}

export async function customerUsernameTaken(
  db: Db,
  username: string,
  exceptId: number,
): Promise<boolean> {
  const [rows] = (await db.query(
    `SELECT id FROM customers WHERE username = ? AND id <> ? LIMIT 1`,
    [username, exceptId],
  )) as [{ id: number }[], unknown];
  return rows.length > 0;
}

export async function updateCustomerProfile(
  db: Db,
  id: number,
  fields: {
    username?: string | null;
    displayName?: string | null;
    email?: string;
    phone?: string | null;
  },
  now: Date,
): Promise<void> {
  const sets: string[] = [];
  const params: unknown[] = [];
  if (fields.username !== undefined) {
    sets.push("username = ?");
    params.push(fields.username);
  }
  if (fields.displayName !== undefined) {
    sets.push("display_name = ?");
    params.push(fields.displayName);
  }
  if (fields.email !== undefined) {
    sets.push("email = ?");
    params.push(fields.email);
  }
  if (fields.phone !== undefined) {
    sets.push("phone = ?");
    params.push(fields.phone);
  }
  if (sets.length === 0) return;
  params.push(now, id);
  await db.query(
    `UPDATE customers SET ${sets.join(", ")}, updated_at = ?, version = version + 1 WHERE id = ?`,
    params,
  );
}

export async function findCustomerById(
  db: Db,
  id: number,
  forUpdate = false,
): Promise<Customer | null> {
  const [rows] = (await db.query(
    `SELECT ${CUSTOMER_COLS} FROM customers WHERE id = ? LIMIT 1${forUpdate ? " FOR UPDATE" : ""}`,
    [id],
  )) as [Customer[], unknown];
  return rows[0] ?? null;
}

export async function createCustomer(
  db: Db,
  email: string,
  passwordHash: string,
  displayName: string | null,
  now: Date,
  preferredYard: number | null = null,
  phone: string | null = null,
  website: string | null = null,
): Promise<number> {
  const [r] = (await db.query(
    "INSERT INTO customers (email, password_hash, display_name, preferred_yard, phone, website, status, password_changed_at, created_at, updated_at) " +
      "VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)",
    [email, passwordHash, displayName, preferredYard, phone, website, now, now, now],
  )) as [mysql.ResultSetHeader, unknown];
  return r.insertId;
}

/** Sets or clears the customer's preferred dumpster size. NULL clears it. */
export async function setCustomerPreferredYard(
  db: Db,
  id: number,
  preferredYard: number | null,
  now: Date,
): Promise<void> {
  await db.query(
    "UPDATE customers SET preferred_yard = ?, updated_at = ?, version = version + 1 WHERE id = ?",
    [preferredYard, now, id],
  );
}

export async function setCustomerLoginAt(db: Db, id: number, now: Date): Promise<void> {
  await db.query("UPDATE customers SET last_login_at = ? WHERE id = ?", [now, id]);
}

export async function setCustomerPassword(
  db: Db,
  id: number,
  hash: string,
  now: Date,
): Promise<void> {
  // password_changed_at moves too, so callers can invalidate older sessions by comparing timestamps.
  await db.query(
    "UPDATE customers SET password_hash = ?, password_changed_at = ?, updated_at = ?, version = version + 1 WHERE id = ?",
    [hash, now, now, id],
  );
}

// ---- sessions ------------------------------------------------------------
// tokenHashHex is a sha256 hex string; UNHEX(?) converts it to the BINARY(32) column value.

export async function createCustomerSession(
  db: Db,
  customerId: number,
  tokenHashHex: string,
  expiresAt: Date,
  now: Date,
): Promise<number> {
  const [r] = (await db.query(
    "INSERT INTO customer_sessions (customer_id, token_hash, last_seen_at, expires_at) " +
      "VALUES (?, UNHEX(?), ?, ?)",
    [customerId, tokenHashHex, now, expiresAt],
  )) as [mysql.ResultSetHeader, unknown];
  return r.insertId;
}

export type SessionWithCustomer = { session: CustomerSession; customer: Customer };

export async function findCustomerSessionWithCustomer(
  db: Db,
  tokenHashHex: string,
): Promise<SessionWithCustomer | null> {
  // expires_at/revoked_at filters live in SQL so an expired or revoked token can never resolve,
  // even if a caller forgets to check them.
  const [rows] = (await db.query(
    "SELECT s.id AS s_id, s.customer_id, s.last_seen_at, s.expires_at, s.revoked_at, s.created_at AS s_created_at, " +
      `c.${CUSTOMER_COLS.split(", ").join(", c.")} ` +
      "FROM customer_sessions s JOIN customers c ON c.id = s.customer_id " +
      "WHERE s.token_hash = UNHEX(?) AND s.revoked_at IS NULL AND s.expires_at > NOW(6) LIMIT 1",
    [tokenHashHex],
  )) as [Record<string, unknown>[], unknown];
  const r = rows[0];
  if (!r) return null;
  return {
    session: {
      id: r["s_id"] as number,
      customer_id: r["customer_id"] as number,
      last_seen_at: r["last_seen_at"] as Date,
      expires_at: r["expires_at"] as Date,
      revoked_at: r["revoked_at"] as Date | null,
      created_at: r["s_created_at"] as Date,
    },
    customer: {
      id: r["id"] as number,
      email: r["email"] as string,
      username: (r["username"] as string | null) ?? null,
      display_name: r["display_name"] as string | null,
      preferred_yard: (r["preferred_yard"] as number | null) ?? null,
      phone: (r["phone"] as string | null) ?? null,
      website: (r["website"] as string | null) ?? null,
      status: r["status"] as string,
      password_hash: r["password_hash"] as string | null,
      password_changed_at: r["password_changed_at"] as Date,
      email_verified_at: r["email_verified_at"] as Date | null,
      last_login_at: r["last_login_at"] as Date | null,
      created_at: r["created_at"] as Date,
      updated_at: r["updated_at"] as Date,
      version: r["version"] as number,
    },
  };
}

export async function touchCustomerSession(db: Db, id: number, now: Date): Promise<void> {
  await db.query("UPDATE customer_sessions SET last_seen_at = ? WHERE id = ?", [now, id]);
}

export async function revokeCustomerSession(db: Db, id: number, now: Date): Promise<void> {
  await db.query(
    "UPDATE customer_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL",
    [now, id],
  );
}

export async function revokeCustomerSessionsForCustomer(
  db: Db,
  customerId: number,
  now: Date,
): Promise<number> {
  const [r] = (await db.query(
    "UPDATE customer_sessions SET revoked_at = ? WHERE customer_id = ? AND revoked_at IS NULL",
    [now, customerId],
  )) as [mysql.ResultSetHeader, unknown];
  return r.affectedRows;
}

// ---- addresses -----------------------------------------------------------

const ADDRESS_COLS =
  "id, customer_id, label, line1, line2, city, state, postal_code, is_default, created_at, updated_at, version";

export async function listAddresses(db: Db, customerId: number): Promise<CustomerAddress[]> {
  const [rows] = (await db.query(
    `SELECT ${ADDRESS_COLS} FROM customer_addresses WHERE customer_id = ? ORDER BY is_default DESC, id ASC`,
    [customerId],
  )) as [CustomerAddress[], unknown];
  return rows;
}

export async function findAddress(
  db: Db,
  customerId: number,
  id: number,
): Promise<CustomerAddress | null> {
  // customer_id is part of the WHERE, so one customer can never read or mutate another's row.
  const [rows] = (await db.query(
    `SELECT ${ADDRESS_COLS} FROM customer_addresses WHERE id = ? AND customer_id = ? LIMIT 1`,
    [id, customerId],
  )) as [CustomerAddress[], unknown];
  return rows[0] ?? null;
}

export async function createAddress(
  db: Db,
  customerId: number,
  a: Omit<CustomerAddress, "id" | "customer_id" | "created_at" | "updated_at" | "version">,
  now: Date,
): Promise<number> {
  const [r] = (await db.query(
    "INSERT INTO customer_addresses (customer_id, label, line1, line2, city, state, postal_code, is_default, created_at, updated_at) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    [customerId, a.label, a.line1, a.line2, a.city, a.state, a.postal_code, a.is_default, now, now],
  )) as [mysql.ResultSetHeader, unknown];
  return r.insertId;
}

export async function updateAddress(
  db: Db,
  customerId: number,
  id: number,
  a: Omit<CustomerAddress, "id" | "customer_id" | "created_at" | "updated_at" | "version">,
  now: Date,
): Promise<number> {
  const [r] = (await db.query(
    "UPDATE customer_addresses SET label = ?, line1 = ?, line2 = ?, city = ?, state = ?, postal_code = ?, " +
      "is_default = ?, updated_at = ?, version = version + 1 WHERE id = ? AND customer_id = ?",
    [a.label, a.line1, a.line2, a.city, a.state, a.postal_code, a.is_default, now, id, customerId],
  )) as [mysql.ResultSetHeader, unknown];
  return r.affectedRows;
}

export async function deleteAddress(db: Db, customerId: number, id: number): Promise<number> {
  const [r] = (await db.query("DELETE FROM customer_addresses WHERE id = ? AND customer_id = ?", [
    id,
    customerId,
  ])) as [mysql.ResultSetHeader, unknown];
  return r.affectedRows;
}

export async function clearDefaultAddresses(
  db: Db,
  customerId: number,
  exceptId?: number,
): Promise<void> {
  // One default per customer, enforced here because MariaDB 10.11 has no filtered unique index.
  if (exceptId === undefined) {
    await db.query("UPDATE customer_addresses SET is_default = 0 WHERE customer_id = ?", [
      customerId,
    ]);
  } else {
    await db.query(
      "UPDATE customer_addresses SET is_default = 0 WHERE customer_id = ? AND id <> ?",
      [customerId, exceptId],
    );
  }
}

export async function countAddresses(db: Db, customerId: number): Promise<number> {
  const [rows] = (await db.query(
    "SELECT COUNT(*) AS n FROM customer_addresses WHERE customer_id = ?",
    [customerId],
  )) as [Record<string, unknown>[], unknown];
  return Number(rows[0]?.["n"] ?? 0);
}
