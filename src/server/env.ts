// Central environment loading + fail-closed secret checks (server-only).
// Load order: process env > .env.local > .env (dotenv never overrides real env).
// NEVER import this (or anything under src/server) from client components.
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env" });

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`[env] missing required ${name} (see .env.example)`);
  return v;
}

export const APP_ENV = process.env["APP_ENV"] ?? "development";
export const IS_PROD = APP_ENV === "production";

export const DB_CONFIG = {
  host: required("DB_HOST"),
  port: Number(process.env["DB_PORT"] ?? "3306"),
  database: required("DB_NAME"),
  user: required("DB_USER"),
  password: required("DB_PASS"),
};

// 32-byte app master key (hex). Single documented dev key used with per-purpose
// info-strings for: MFA-secret envelopes, CSRF HMAC, contact fingerprint HMAC (T06),
// PII envelopes (T06+). Production MUST provide it; no ephemeral fallback (fail-closed:
// generated keys would silently invalidate sessions/envelopes across restarts).
const masterHex = process.env["APP_MASTER_KEY"];
if (!masterHex) {
  throw new Error(
    "[env] missing APP_MASTER_KEY (64 hex chars). Generate: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\"",
  );
}
if (!/^[0-9a-fA-F]{64}$/.test(masterHex))
  throw new Error("[env] APP_MASTER_KEY must be 64 hex chars");
export const APP_MASTER_KEY = Buffer.from(masterHex, "hex");

// Dev-only token exposure (invite tokens / MFA enrollment). Forced OFF in production:
// without email delivery (blocked until D06), local dev has no other channel.
export const DEV_EXPOSE_TOKENS =
  !IS_PROD && (process.env["DEV_EXPOSE_TOKENS"] ?? "true") === "true";
