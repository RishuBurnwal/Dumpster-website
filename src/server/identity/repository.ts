// Identity repository: raw MySQL access ONLY. No business rules here — service.ts decides.
// Tables: staff_users, staff_sessions, staff_tokens, domain_events, idempotency_keys.
import type mysql from "mysql2/promise";

export type Db = mysql.Pool | mysql.PoolConnection;

export type StaffUser = {
  id: number;
  email: string;
  username: string | null;
  display_name: string;
  role: string;
  status: string;
  password_hash: string | null;
  mfa_secret_ciphertext: Buffer | null;
  recovery_codes_hashes: string | null;
  created_at: Date;
  updated_at: Date;
  version: number;
};

export type StaffSession = {
  id: number;
  staff_user_id: number;
  token_hash: Buffer;
  mfa_verified_at: Date | null;
  reauthenticated_at: Date | null;
  last_seen_at: Date;
  expires_at: Date;
  created_at: Date;
};

export type StaffToken = {
  id: number;
  staff_user_id: number;
  kind: string;
  token_hash: Buffer;
  expires_at: Date;
  consumed_at: Date | null;
  created_at: Date;
};

export async function withTransaction<T>(
  pool: mysql.Pool,
  fn: (tx: mysql.PoolConnection) => Promise<T>,
): Promise<T> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const out = await fn(conn);
    await conn.commit();
    return out;
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}

function one<T>(rows: unknown): T | null {
  const a = rows as T[];
  return Array.isArray(a) && a.length > 0 ? (a[0] as T) : null;
}

/**
 * Binary-column rule (BUG-010): small Buffers may alias Node's shared slab and be recycled
 * under pool pressure, so BINARY columns are ALWAYS written/compared as hex strings via
 * UNHEX(?). Callers snapshot with .toString("hex") synchronously at creation; only immutable
 * strings cross await boundaries. Never bind raw Buffers.
 */

export function toIso(d: Date | null): string | null {
  return d ? new Date(d).toISOString() : null;
}

// ---- users ----
export async function findUserByEmail(db: Db, email: string): Promise<StaffUser | null> {
  const [rows] = await db.query(`SELECT * FROM staff_users WHERE email = ?`, [email]);
  return one<StaffUser>(rows);
}

export async function findUserByUsername(db: Db, username: string): Promise<StaffUser | null> {
  const [rows] = await db.query(`SELECT * FROM staff_users WHERE username = ? LIMIT 1`, [username]);
  return one<StaffUser>(rows);
}

export async function usernameTaken(
  db: Db,
  username: string,
  exceptId?: number,
): Promise<boolean> {
  const [rows] = (await db.query(
    exceptId === undefined
      ? `SELECT id FROM staff_users WHERE username = ? LIMIT 1`
      : `SELECT id FROM staff_users WHERE username = ? AND id <> ? LIMIT 1`,
    exceptId === undefined ? [username] : [username, exceptId],
  )) as [{ id: number }[], unknown];
  return rows.length > 0;
}

export async function emailTaken(db: Db, email: string, exceptId?: number): Promise<boolean> {
  const [rows] = (await db.query(
    exceptId === undefined
      ? `SELECT id FROM staff_users WHERE email = ? LIMIT 1`
      : `SELECT id FROM staff_users WHERE email = ? AND id <> ? LIMIT 1`,
    exceptId === undefined ? [email] : [email, exceptId],
  )) as [{ id: number }[], unknown];
  return rows.length > 0;
}

export async function updateStaffProfile(
  db: Db,
  id: number,
  fields: { username?: string | null; displayName?: string; email?: string },
  now: Date,
): Promise<boolean> {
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
  if (sets.length === 0) return false;
  sets.push("updated_at = ?", "version = version + 1");
  params.push(now, id);
  const [result] = (await db.query(
    `UPDATE staff_users SET ${sets.join(", ")} WHERE id = ?`,
    params,
  )) as [{ affectedRows: number }, unknown];
  return result.affectedRows > 0;
}

export async function findUserById(
  db: Db,
  id: number,
  forUpdate = false,
): Promise<StaffUser | null> {
  const [rows] = await db.query(
    `SELECT * FROM staff_users WHERE id = ?${forUpdate ? " FOR UPDATE" : ""}`,
    [id],
  );
  return one<StaffUser>(rows);
}

export async function createInvitedUser(
  db: Db,
  email: string,
  displayName: string,
  role: string,
): Promise<number> {
  const [r] = (await db.query(
    `INSERT INTO staff_users (email, display_name, role, status) VALUES (?, ?, ?, 'invited')`,
    [email, displayName, role],
  )) as [mysql.ResultSetHeader, unknown];
  return r.insertId;
}

export async function activateUser(
  db: Db,
  id: number,
  passwordHash: string,
  mfaCipherHex: string,
  recoveryJson: string,
): Promise<void> {
  await db.query(
    `UPDATE staff_users SET password_hash = ?, mfa_secret_ciphertext = UNHEX(?), recovery_codes_hashes = ?,
     status = 'active', version = version + 1, updated_at = UTC_TIMESTAMP(6) WHERE id = ?`,
    [passwordHash, mfaCipherHex, recoveryJson, id],
  );
}

export async function updateUserMeta(
  db: Db,
  id: number,
  expectedVersion: number,
  patch: { display_name?: string; role?: string; status?: string },
): Promise<boolean> {
  const sets: string[] = ["version = version + 1", "updated_at = UTC_TIMESTAMP(6)"];
  const vals: unknown[] = [];
  if (patch.display_name !== undefined) {
    sets.push("display_name = ?");
    vals.push(patch.display_name);
  }
  if (patch.role !== undefined) {
    sets.push("role = ?");
    vals.push(patch.role);
  }
  if (patch.status !== undefined) {
    sets.push("status = ?");
    vals.push(patch.status);
  }
  const [r] = (await db.query(
    `UPDATE staff_users SET ${sets.join(", ")} WHERE id = ? AND version = ?`,
    [...vals, id, expectedVersion],
  )) as [mysql.ResultSetHeader, unknown];
  return r.affectedRows === 1;
}

export async function countOtherActiveAdmins(db: Db, excludeId: number): Promise<number> {
  const [rows] = await db.query(
    `SELECT COUNT(*) AS n FROM staff_users WHERE role = 'admin' AND status = 'active' AND id <> ?`,
    [excludeId],
  );
  return one<{ n: number }>(rows)?.n ?? 0;
}

export async function listUsers(
  db: Db,
  filter: { status?: string; role?: string },
  page: number,
  pageSize: number,
): Promise<{ items: StaffUser[]; total: number }> {
  const where: string[] = [];
  const vals: unknown[] = [];
  if (filter.status) {
    where.push("status = ?");
    vals.push(filter.status);
  }
  if (filter.role) {
    where.push("role = ?");
    vals.push(filter.role);
  }
  const w = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const [countRows] = await db.query(`SELECT COUNT(*) AS n FROM staff_users ${w}`, vals);
  const total = one<{ n: number }>(countRows)?.n ?? 0;
  // sort=email (+id tiebreak); page/pageSize already bounded by controller.
  const [rows] = await db.query(
    `SELECT * FROM staff_users ${w} ORDER BY email ASC, id ASC LIMIT ? OFFSET ?`,
    [...vals, pageSize, (page - 1) * pageSize],
  );
  return { items: rows as StaffUser[], total };
}

// ---- tokens (single-use via atomic consume) ----
export async function createToken(
  db: Db,
  staffId: number,
  kind: "invite" | "reset",
  tokenHashHex: string,
  expiresAt: Date,
): Promise<number> {
  const [r] = (await db.query(
    `INSERT INTO staff_tokens (staff_user_id, kind, token_hash, expires_at) VALUES (?, ?, UNHEX(?), ?)`,
    [staffId, kind, tokenHashHex, expiresAt],
  )) as [mysql.ResultSetHeader, unknown];
  return r.insertId;
}

export async function findValidToken(
  db: Db,
  tokenHashHex: string,
  kind: string,
): Promise<StaffToken | null> {
  // TZ-immune: expiry compared inside the engine (UTC_TIMESTAMP), never against app TZ.
  const [rows] = await db.query(
    `SELECT * FROM staff_tokens WHERE token_hash = UNHEX(?) AND kind = ? AND consumed_at IS NULL AND expires_at > UTC_TIMESTAMP(6)`,
    [tokenHashHex, kind],
  );
  return one<StaffToken>(rows);
}

/** Atomic single-use consume. Returns false when already consumed (replay). */
export async function consumeToken(db: Db, id: number): Promise<boolean> {
  const [r] = (await db.query(
    `UPDATE staff_tokens SET consumed_at = UTC_TIMESTAMP(6) WHERE id = ? AND consumed_at IS NULL`,
    [id],
  )) as [mysql.ResultSetHeader, unknown];
  return r.affectedRows === 1;
}

// ---- sessions (opaque 256-bit tokens, SHA-256 hash at rest) ----
export async function createSession(
  db: Db,
  staffId: number,
  tokenHashHex: string,
  expiresAt: Date,
  now: Date,
): Promise<number> {
  const [r] = (await db.query(
    `INSERT INTO staff_sessions (staff_user_id, token_hash, last_seen_at, expires_at) VALUES (?, UNHEX(?), ?, ?)`,
    [staffId, tokenHashHex, now, expiresAt],
  )) as [mysql.ResultSetHeader, unknown];
  return r.insertId;
}

export async function findSessionWithUser(
  db: Db,
  tokenHashHex: string,
): Promise<{ session: StaffSession; user: StaffUser; preauthFresh: boolean } | null> {
  // TZ-immune liveness: absolute expiry + 30-min idle enforced in-engine.
  // Unknown / expired / idle tokens all resolve to null (no oracle).
  const [rows] = await db.query(
    `SELECT s.*, u.id AS u_id, u.email AS u_email, u.username AS u_username, u.display_name AS u_display_name, u.role AS u_role,
            u.status AS u_status, u.password_hash AS u_password_hash,
            u.mfa_secret_ciphertext AS u_mfa, u.recovery_codes_hashes AS u_recovery,
            u.created_at AS u_created, u.updated_at AS u_updated, u.version AS u_version,
            (s.mfa_verified_at IS NOT NULL
              OR s.created_at > DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 15 MINUTE)) AS preauth_fresh
     FROM staff_sessions s JOIN staff_users u ON u.id = s.staff_user_id
     WHERE s.token_hash = UNHEX(?)
       AND s.expires_at > UTC_TIMESTAMP(6)
       AND s.last_seen_at > DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 30 MINUTE)`,
    [tokenHashHex],
  );
  const row = one<Record<string, unknown>>(rows);
  if (!row) return null;
  const session = {
    id: row["id"],
    staff_user_id: row["staff_user_id"],
    token_hash: row["token_hash"],
    mfa_verified_at: row["mfa_verified_at"],
    reauthenticated_at: row["reauthenticated_at"],
    last_seen_at: row["last_seen_at"],
    expires_at: row["expires_at"],
    created_at: row["created_at"],
  } as StaffSession;
  const user = {
    id: row["u_id"],
    email: row["u_email"],
    username: (row["u_username"] as string | null) ?? null,
    display_name: row["u_display_name"],
    role: row["u_role"],
    status: row["u_status"],
    password_hash: row["u_password_hash"],
    mfa_secret_ciphertext: row["u_mfa"],
    recovery_codes_hashes: row["u_recovery"],
    created_at: row["u_created"],
    updated_at: row["u_updated"],
    version: row["u_version"],
  } as StaffUser;
  return { session, user, preauthFresh: row["preauth_fresh"] === 1 };
}

/** Best-effort shrink: drop a dead/unknown token row without revealing why it failed. */
export async function deleteSessionByHash(db: Db, tokenHashHex: string): Promise<void> {
  await db.query(`DELETE FROM staff_sessions WHERE token_hash = UNHEX(?)`, [tokenHashHex]);
}

export async function rotateSessionToken(
  db: Db,
  sessionId: number,
  newHashHex: string,
  now: Date,
): Promise<void> {
  await db.query(
    `UPDATE staff_sessions SET token_hash = UNHEX(?), mfa_verified_at = ?, last_seen_at = ? WHERE id = ?`,
    [newHashHex, now, now, sessionId],
  );
}

/**
 * Record that a session cleared MFA.
 *
 * `rotateSessionToken` sets the same column, but that call also replaces the token -- wrong here,
 * where the session was just created with the very token the caller is about to receive as a cookie.
 */
export async function setSessionMfaVerified(
  db: Db,
  tokenHashHex: string,
  now: Date,
): Promise<void> {
  await db.query(
    `UPDATE staff_sessions SET mfa_verified_at = ?, last_seen_at = ? WHERE token_hash = UNHEX(?)`,
    [now, now, tokenHashHex],
  );
}

export async function touchSession(db: Db, sessionId: number, now: Date): Promise<void> {
  await db.query(`UPDATE staff_sessions SET last_seen_at = ? WHERE id = ?`, [now, sessionId]);
}

export async function setReauthenticated(db: Db, sessionId: number, now: Date): Promise<void> {
  await db.query(
    `UPDATE staff_sessions SET reauthenticated_at = ?, last_seen_at = ? WHERE id = ?`,
    [now, now, sessionId],
  );
}

export async function deleteSession(db: Db, sessionId: number): Promise<void> {
  await db.query(`DELETE FROM staff_sessions WHERE id = ?`, [sessionId]);
}

export async function deleteSessionsForUser(db: Db, staffId: number): Promise<number> {
  const [r] = (await db.query(`DELETE FROM staff_sessions WHERE staff_user_id = ?`, [staffId])) as [
    mysql.ResultSetHeader,
    unknown,
  ];
  return r.affectedRows;
}

export async function updateRecoveryHashes(
  db: Db,
  userId: number,
  hashesJson: string,
): Promise<void> {
  await db.query(
    `UPDATE staff_users SET recovery_codes_hashes = ?, updated_at = UTC_TIMESTAMP(6) WHERE id = ?`,
    [hashesJson, userId],
  );
}

export async function setPasswordHash(db: Db, userId: number, hash: string): Promise<void> {
  await db.query(
    `UPDATE staff_users SET password_hash = ?, version = version + 1, updated_at = UTC_TIMESTAMP(6) WHERE id = ?`,
    [hash, userId],
  );
}

// ---- audit (domain_events; redacted by construction — safe_metadata only) ----
export async function appendEvent(
  db: Db,
  e: {
    actorId: number | null;
    entityType: string;
    entityId: string;
    action: string;
    fromStatus?: string | null;
    toStatus?: string | null;
    reasonCode?: string | null;
    safeMetadata?: Record<string, unknown> | null;
    requestId: string;
  },
): Promise<void> {
  await db.query(
    `INSERT INTO domain_events (lead_id, actor_id, entity_type, entity_id, action, from_status, to_status, reason_code, safe_metadata, request_id)
     VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      e.actorId,
      e.entityType,
      e.entityId,
      e.action,
      e.fromStatus ?? null,
      e.toStatus ?? null,
      e.reasonCode ?? null,
      e.safeMetadata ? JSON.stringify(e.safeMetadata) : null,
      e.requestId,
    ],
  );
}

// ---- idempotency store ----
export type IdemRecord = {
  request_fingerprint: Buffer;
  result_entity_type: string;
  result_entity_id: string;
  response_status: number;
};

export async function getIdem(
  db: Db,
  scope: string,
  keyHashHex: string,
): Promise<IdemRecord | null> {
  const [rows] = await db.query(
    `SELECT request_fingerprint, result_entity_type, result_entity_id, response_status FROM idempotency_keys WHERE scope = ? AND key_hash = UNHEX(?)`,
    [scope, keyHashHex],
  );
  return one<IdemRecord>(rows);
}

export async function putIdem(
  db: Db,
  scope: string,
  keyHashHex: string,
  fingerprintHex: string,
  entityType: string,
  entityId: string,
  status: number,
): Promise<void> {
  await db.query(
    `INSERT INTO idempotency_keys (scope, key_hash, request_fingerprint, result_entity_type, result_entity_id, response_status)
     VALUES (?, UNHEX(?), UNHEX(?), ?, ?, ?)`,
    [scope, keyHashHex, fingerprintHex, entityType, entityId, status],
  );
}

// ---- outbox (staff lifecycle notifications; delivery sunk by worker, T13) ----
export type OutboxRow = {
  id: number;
  event_key: string;
  job_type: string;
  payload_ciphertext: Buffer | null;
};

export async function insertOutbox(
  db: Db,
  eventKey: string,
  jobType: string,
  templateVersion: string,
  payloadCipherHex: string,
  availableAt: Date,
): Promise<number> {
  const [r] = (await db.query(
    `INSERT INTO outbox (event_key, job_type, template_version, payload_ciphertext, status, available_at)
     VALUES (?, ?, ?, UNHEX(?), 'pending', ?)`,
    [eventKey, jobType, templateVersion, payloadCipherHex, availableAt],
  )) as [mysql.ResultSetHeader, unknown];
  return r.insertId;
}

export async function findOutboxByEventKey(db: Db, eventKey: string): Promise<OutboxRow | null> {
  const [rows] = await db.query(
    `SELECT id, event_key, job_type, payload_ciphertext FROM outbox WHERE event_key = ?`,
    [eventKey],
  );
  return one<OutboxRow>(rows);
}
