// Durable MySQL-backed fixed-window rate limits (survive restarts — never in-process).
// Table: rate_limit_buckets(bucket_key BINARY(32), window_start DATETIME(6), counter, expires_at).
import crypto from "node:crypto";
import type mysql from "mysql2/promise";

export function bucketKey(scope: string, key: string): Buffer {
  return crypto.createHash("sha256").update(`${scope}|${key}`, "utf8").digest();
}

function windowStartIso(nowMs: number, windowSec: number): string {
  const start = Math.floor(nowMs / 1000 / windowSec) * windowSec * 1000;
  const d = new Date(start);
  const p = (n: number, l = 2) => String(n).padStart(l, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}.000000`;
}

function expiryIso(nowMs: number, windowSec: number): string {
  const d = new Date(nowMs + windowSec * 1000 + 60_000);
  const p = (n: number, l = 2) => String(n).padStart(l, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}.000000`;
}

export type RateVerdict = { allowed: boolean; retryAfterSec: number; count: number };

export async function hit(
  db: mysql.Pool | mysql.PoolConnection,
  scope: string,
  key: string,
  limit: number,
  windowSec: number,
  nowMs = Date.now(),
): Promise<RateVerdict> {
  const k = bucketKey(scope, key).toString("hex"); // BUG-010: hex+UNHEX, never raw Buffer
  const ws = windowStartIso(nowMs, windowSec);
  const ex = expiryIso(nowMs, windowSec);
  await db.query(
    `INSERT INTO rate_limit_buckets (bucket_key, window_start, counter, expires_at)
     VALUES (UNHEX(?), ?, 1, ?)
     ON DUPLICATE KEY UPDATE counter = counter + 1`,
    [k, ws, ex],
  );
  const [rows] = (await db.query(
    `SELECT counter FROM rate_limit_buckets WHERE bucket_key = UNHEX(?) AND window_start = ?`,
    [k, ws],
  )) as [Array<{ counter: number }>, unknown];
  const count = rows[0]?.counter ?? limit + 1;
  if (count > limit) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil(
        (Math.floor(nowMs / 1000 / windowSec) * windowSec * 1000 + windowSec * 1000 - nowMs) / 1000,
      ),
    );
    return { allowed: false, retryAfterSec, count };
  }
  return { allowed: true, retryAfterSec: 0, count };
}

/** Remove expired buckets (called by the worker; harmless to call anytime). */
export async function prune(db: mysql.Pool | mysql.PoolConnection): Promise<number> {
  const [r] = (await db.query(
    `DELETE FROM rate_limit_buckets WHERE expires_at < UTC_TIMESTAMP(6)`,
  )) as [mysql.ResultSetHeader, unknown];
  return r.affectedRows;
}
