// Crypto + credential policy (server-only). No secrets leave this module except
// redacted-safe handles (hashes, ciphertext envelopes, public otpauth URIs).
import crypto from "node:crypto";
import { hash as argonHash, verify as argonVerify } from "@node-rs/argon2";
import { generateSecret as otpSecret, generateURI as otpUri, verify as otpVerify } from "otplib";
import { APP_MASTER_KEY } from "./env";

export const KEY_VERSION = "v1";

// ---- Argon2id at OWASP parameters (m=19MiB, t=2, p=1) ----
export async function hashPassword(password: string): Promise<string> {
  return argonHash(password, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argonVerify(hash, password);
  } catch {
    return false;
  }
}

// ---- tokens: 256-bit random, SHA-256 hash at rest (BINARY(32) columns) ----
// BUG-010 RULE: small Buffers can alias Node's shared slab and be recycled under pool
// pressure, so crypto NEVER returns a live Buffer across an await boundary. Hashes leave
// here as immutable hex STRINGS; SQL binds them via UNHEX(?) (see repository hex rule).
export function randomToken(): { raw: string; hashHex: string } {
  const raw = crypto.randomBytes(32);
  const hashHex = crypto.createHash("sha256").update(raw).digest("hex");
  return { raw: raw.toString("hex"), hashHex };
}

/** sha256 hex digest of a hex-encoded value's BYTES (token strings → stored hashes). */
export function sha256HexOfHex(hexStr: string): string {
  return crypto.createHash("sha256").update(Buffer.from(hexStr, "hex")).digest("hex");
}

export function sha256Hex(s: string): string {
  return crypto.createHash("sha256").update(s, "utf8").digest("hex");
}

export function hmacHex(purpose: string, msg: string): string {
  return crypto
    .createHmac("sha256", APP_MASTER_KEY)
    .update(`${purpose}:${msg}`, "utf8")
    .digest("hex");
}

// ---- TOTP (otplib v13, async; ±1 step / 30s tolerance, nothing more) ----
export function newMfaSecret(): string {
  return otpSecret();
}

export function mfaUri(email: string, secret: string, issuer = "DumpsterPlatform"): string {
  return otpUri({ issuer, label: email, secret });
}

export async function checkTotp(code: string, secret: string): Promise<boolean> {
  try {
    const r = (await otpVerify({
      secret,
      token: code.replace(/\s/g, ""),
      epochTolerance: 30,
    })) as unknown as { valid?: boolean };
    return r.valid === true;
  } catch {
    return false;
  }
}

// ---- single-use recovery codes: argon2 hashes stored as JSON array ----
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L

export function genRecoveryCodes(n = 8): string[] {
  const codes: string[] = [];
  for (let i = 0; i < n; i++) {
    let c = "";
    for (let j = 0; j < 12; j++) c += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
    codes.push(`${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8, 12)}`);
  }
  return codes;
}

export async function hashRecoveryCodes(codes: string[]): Promise<string> {
  const out: string[] = [];
  for (const c of codes)
    out.push(await argonHash(c, { memoryCost: 19456, timeCost: 2, parallelism: 1 }));
  return JSON.stringify(out);
}

/** Returns remaining hashes JSON after consuming the matched code, or null. */
export async function consumeRecoveryCode(
  hashesJson: string | null,
  code: string,
): Promise<string | null> {
  if (!hashesJson) return null;
  let arr: string[];
  try {
    arr = JSON.parse(hashesJson) as string[];
    if (!Array.isArray(arr)) return null;
  } catch {
    return null;
  }
  const norm = code.trim().toUpperCase();
  for (let i = 0; i < arr.length; i++) {
    try {
      if (await argonVerify(arr[i] as string, norm)) {
        arr.splice(i, 1);
        return JSON.stringify(arr);
      }
    } catch {
      continue;
    }
  }
  return null;
}

// ---- AES-256-GCM JSON envelopes (MFA secrets now; PII envelopes T06+) ----
function purposeKey(purpose: string): Buffer {
  return crypto
    .createHmac("sha256", APP_MASTER_KEY)
    .update(`envelope-key:${purpose}`, "utf8")
    .digest();
}

export function encryptEnvelope(purpose: string, obj: unknown): Buffer {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", purposeKey(purpose), iv);
  const ct = Buffer.concat([cipher.update(JSON.stringify(obj), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.from(
    JSON.stringify({
      v: 1,
      iv: iv.toString("base64"),
      ct: ct.toString("base64"),
      tag: tag.toString("base64"),
    }),
    "utf8",
  );
}

export function decryptEnvelope<T>(purpose: string, buf: Buffer | string): T {
  const env = JSON.parse(Buffer.isBuffer(buf) ? buf.toString("utf8") : buf) as {
    v: number;
    iv: string;
    ct: string;
    tag: string;
  };
  if (env.v !== 1) throw new Error("unsupported envelope version");
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    purposeKey(purpose),
    Buffer.from(env.iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(env.tag, "base64"));
  const pt = Buffer.concat([decipher.update(Buffer.from(env.ct, "base64")), decipher.final()]);
  return JSON.parse(pt.toString("utf8")) as T;
}

/** Decrypt a hex snapshot (see BUG-010): fresh Buffer built and consumed synchronously. */
export function decryptEnvelopeHex<T>(purpose: string, hexStr: string): T {
  return decryptEnvelope<T>(purpose, Buffer.from(hexStr, "hex"));
}

// ---- V03 credential policy: 15–128 chars, never trimmed/truncated, denylist ----
const COMMON_PASSWORDS = new Set(
  [
    "password",
    "password1",
    "password123",
    "123456",
    "123456789",
    "qwerty",
    "letmein",
    "welcome",
    "admin",
    "administrator",
    "changeme",
    "dumpster",
    "dumpsters",
    "haulmatch",
    "rentadumpster",
    "correcthorsebatterystaple",
  ].map((s) => s.toLowerCase()),
  // NOTE: placeholder denylist pending owner-approved local list (D10). Length floor (15)
  // is the primary control; this list only catches the most common passphrases.
);

export function checkPasswordPolicy(password: unknown): string | null {
  if (typeof password !== "string") return "Password must be a string.";
  const len = [...password].length; // unicode-aware; spaces allowed, never trimmed here
  if (len < 15) return "Password must be at least 15 characters.";
  if (len > 128) return "Password must be at most 128 characters.";
  if (COMMON_PASSWORDS.has(password.toLowerCase())) return "Password is too common.";
  return null; // ok
}

/** Login handle: 3–32 letters, digits, dots or underscores. Stored lowercase. */
export function normalizeUsername(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim().toLowerCase();
  if (!/^[a-z0-9._]{3,32}$/.test(v)) return null;
  return v;
}

/**
 * Email or username from a login box. Emails keep `normalizeEmail`; anything else is a username.
 * A value that is neither a valid email nor a valid username is rejected by the caller.
 */
export function parseLoginId(
  value: unknown,
): { kind: "email"; email: string } | { kind: "username"; username: string } | null {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw) return null;
  if (raw.includes("@")) {
    const email = normalizeEmail(raw);
    return email ? { kind: "email", email } : null;
  }
  const username = normalizeUsername(raw);
  return username ? { kind: "username", username } : null;
}

export function normalizeEmail(email: unknown): string | null {
  if (typeof email !== "string" || email.length > 254) return null;
  const at = email.lastIndexOf("@");
  if (at < 1 || at === email.length - 1) return null;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1).toLowerCase();
  if (!local || /\s/.test(email) || !/^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(domain)) return null;
  return `${local}@${domain}`; // local part preserved, domain normalized only
}
