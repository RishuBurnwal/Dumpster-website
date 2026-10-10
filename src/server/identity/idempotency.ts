// Generic request idempotency over idempotency_keys (scope + SHA256(key)).
// Same key + same canonical fingerprint → replay stored result (no repeat mutation).
// Same key + different fingerprint → 409. Missing key where required → 400.
import crypto from "node:crypto";
import type mysql from "mysql2/promise";
import { ApiError } from "../http";
import { getIdem, putIdem } from "./repository";

export function keyHash(key: string): string {
  return crypto.createHash("sha256").update(key, "utf8").digest("hex");
}

export function fingerprintOf(obj: unknown): string {
  return crypto.createHash("sha256").update(JSON.stringify(obj), "utf8").digest("hex");
}

export function requireIdemKey(headers: Headers): string {
  const k = (headers.get("idempotency-key") ?? "").trim();
  if (!k || k.length > 128 || !/^[A-Za-z0-9_-]+$/.test(k)) {
    throw new ApiError(400, "missing_idempotency_key", "Idempotency-Key header is required.");
  }
  return k;
}

export type ReplayCheck = { replay: false } | { replay: true; entityId: string };

/**
 * Single check; the caller owns the transaction: on `replay:false` it must perform
 * its mutation + putIdem() atomically, so concurrent same-key requests cannot double-apply
 * (second committer hits the PK on (scope,key_hash) — caller maps ER_DUP_ENTRY to
 * re-read-as-replay).
 */
export async function checkReplay(
  db: mysql.Pool | mysql.PoolConnection,
  scope: string,
  key: string,
  fingerprintHex: string,
): Promise<ReplayCheck> {
  const existing = await getIdem(db, scope, keyHash(key));
  if (!existing) return { replay: false };
  // Fresh buffers compared synchronously — never retained across awaits (BUG-010).
  const a = Buffer.from(existing.request_fingerprint);
  const b = Buffer.from(fingerprintHex, "hex");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new ApiError(
      409,
      "idempotency_conflict",
      "Idempotency-Key was already used with a different payload.",
    );
  }
  return { replay: true, entityId: existing.result_entity_id };
}

export function isDupEntry(err: unknown): boolean {
  return (
    typeof err === "object" && err !== null && (err as { code?: string }).code === "ER_DUP_ENTRY"
  );
}
