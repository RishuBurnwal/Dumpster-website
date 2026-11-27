// Customer account + address services.
//
// Same posture as src/server/identity/service.ts:
//   * generic auth failures (401) never reveal which check failed, so accounts cannot be enumerated
//   * rate limits are enforced per email+ip via the shared `hit` buckets
//   * passwords go through the SAME policy + Argon2id helpers as staff (owner decision 2026-09-27)
//
// Accounts are OPTIONAL: the guest quote flow is untouched, and nothing here is required to request
// a quote.
import type { PoolLike } from "../identity/service";
import { ApiError, sealed } from "../http";
import {
  checkPasswordPolicy,
  hashPassword,
  normalizeEmail,
  normalizeUsername,
  parseLoginId,
  randomToken,
  sha256HexOfHex,
  verifyPassword,
} from "../crypto";
import { hit } from "../rateLimit";
import * as R from "./repository";

export type Ctx = { ip: string; requestId: string };

// Session lifetime for customers; shortened relative to staff because there is no MFA step.
const D7 = 7 * 24 * 3600;
const MAX_ADDRESSES = 20;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---- public shapes (never leak password_hash or token material) ----------

export type PublicCustomer = {
  id: number;
  email: string;
  username: string | null;
  displayName: string | null;
  preferredYard: number | null;
  phone: string | null;
  website: string | null;
  createdAt: string;
};

export type PublicAddress = {
  id: number;
  label: string | null;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  postalCode: string;
  isDefault: boolean;
};

function toPublicCustomer(c: R.Customer): PublicCustomer {
  return {
    id: c.id,
    email: c.email,
    username: c.username ?? null,
    displayName: c.display_name,
    preferredYard: c.preferred_yard ?? null,
    phone: c.phone ?? null,
    website: c.website ?? null,
    createdAt: new Date(c.created_at).toISOString(),
  };
}

// Keep this in step with YARD_OPTIONS in src/lib/site-data.ts and the ck_customers_preferred_yard
// CHECK constraint in db/migrations/003_customer_preferred_yard.sql. Absent/empty means "no
// preference" and stores NULL, which the search filter treats as "any size".
const ALLOWED_YARDS = [10, 15, 20, 30, 40];

function checkPreferredYard(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const n = typeof value === "number" ? value : Number(String(value).trim());
  if (!Number.isInteger(n) || !ALLOWED_YARDS.includes(n)) {
    throw new ApiError(422, "invalid_fields", "Preferred size must be 10, 15, 20, 30, or 40.", {
      fields: "preferredYard",
    });
  }
  return n;
}

function toPublicAddress(a: R.CustomerAddress): PublicAddress {
  return {
    id: a.id,
    label: a.label,
    line1: a.line1,
    line2: a.line2,
    city: a.city,
    state: a.state,
    postalCode: a.postal_code,
    isDefault: Number(a.is_default) === 1,
  };
}

// ---- field validation ----------------------------------------------------

function checkDisplayName(v: unknown): string | null {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "string")
    throw new ApiError(422, "invalid_fields", "Display name must be text.");
  const len = [...v].length;
  if (len < 2 || len > 120) {
    throw new ApiError(422, "invalid_fields", "Display name must be 2-120 characters.");
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(v)) {
    throw new ApiError(422, "invalid_fields", "Display name contains control characters.");
  }
  return v;
}

function field(v: unknown, name: string, min: number, max: number): string {
  if (typeof v !== "string") throw new ApiError(422, "invalid_fields", `${name} is required.`);
  const t = v.trim();
  if (t.length < min || t.length > max) {
    throw new ApiError(422, "invalid_fields", `${name} must be ${min}-${max} characters.`);
  }
  return t;
}

function optionalField(v: unknown, name: string, max: number): string | null {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "string") throw new ApiError(422, "invalid_fields", `${name} must be text.`);
  const t = v.trim();
  if (t.length > max)
    throw new ApiError(422, "invalid_fields", `${name} must be at most ${max} characters.`);
  return t || null;
}

function checkPhone(v: unknown): string | null {
  const t = optionalField(v, "Phone", 40);
  if (!t) return null;
  const digits = t.replace(/\D/g, "");
  if (digits.length < 7 || !/^[\d\s().+\-]+$/.test(t)) {
    throw new ApiError(422, "invalid_fields", "Enter a valid phone number.", { fields: "phone" });
  }
  return t;
}

function checkWebsite(v: unknown): string | null {
  const t = optionalField(v, "Website", 255);
  if (!t) return null;
  if (/\s/.test(t)) {
    throw new ApiError(422, "invalid_fields", "Website must be a URL or domain, with no spaces.", {
      fields: "website",
    });
  }
  return t;
}

type AddressInput = {
  label: string | null;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  postal_code: string;
  is_default: number;
};

function parseAddress(body: Record<string, unknown>): AddressInput {
  const state = field(body["state"], "State", 2, 2).toUpperCase();
  if (!/^[A-Z]{2}$/.test(state)) {
    throw new ApiError(422, "invalid_fields", "State must be a 2-letter code, e.g. TX.");
  }
  const postal = field(body["postalCode"], "Postal code", 5, 10);
  if (!/^\d{5}(-\d{4})?$/.test(postal)) {
    throw new ApiError(422, "invalid_fields", "Postal code must be 5 digits or 5+4 (e.g. 78701).");
  }
  return {
    label: optionalField(body["label"], "Label", 60),
    line1: field(body["line1"], "Address line 1", 3, 255),
    line2: optionalField(body["line2"], "Address line 2", 255),
    city: field(body["city"], "City", 2, 120),
    state,
    postal_code: postal,
    is_default: body["isDefault"] === true || body["isDefault"] === 1 ? 1 : 0,
  };
}

// ---- register ------------------------------------------------------------

export async function register(
  pool: PoolLike,
  body: {
    email?: unknown;
    password?: unknown;
    displayName?: unknown;
    preferredYard?: unknown;
    phone?: unknown;
    website?: unknown;
  },
  ctx: Ctx,
): Promise<{ customer: PublicCustomer; sessionRaw: string; maxAge: number }> {
  const email = normalizeEmail(body.email);
  if (!email) {
    throw new ApiError(422, "invalid_fields", "A valid email address is required.", {
      fields: "email",
    });
  }
  // Owner decision: same password policy as staff (min 15 chars, common-password denylist).
  const pwErr = checkPasswordPolicy(body.password);
  if (pwErr) throw new ApiError(422, "invalid_fields", pwErr, { fields: "password" });
  const displayName = checkDisplayName(body.displayName);
  const preferredYard = checkPreferredYard(body.preferredYard);
  const phone = checkPhone(body.phone);
  const website = checkWebsite(body.website);

  const rl = await hit(pool, "customer.register", `${email}|${ctx.ip}`, 5, 900);
  if (!rl.allowed) throw new ApiError(429, "rate_limited", "Too many attempts. Try again later.");

  const existing = await R.findCustomerByEmail(pool, email);
  if (existing) {
    // Registering an email that already exists is reported plainly: unlike login, there is no secret
    // to protect here (the address is already known to the caller), and a vague error would make
    // signup unusable.
    throw new ApiError(409, "email_taken", "An account with that email already exists.");
  }

  const hash = await hashPassword(body.password as string);
  const now = new Date();
  const id = await R.createCustomer(
    pool,
    email,
    hash,
    displayName,
    now,
    preferredYard,
    phone,
    website,
  );

  const { raw, hashHex } = randomToken();
  const expiresAt = new Date(now.getTime() + D7 * 1000);
  await R.createCustomerSession(pool, id, hashHex, expiresAt, now);

  const created_ = await R.findCustomerById(pool, id);
  if (!created_) throw new ApiError(500, "internal_error", "Could not create the account.");

  return { customer: toPublicCustomer(created_), sessionRaw: raw, maxAge: D7 };
}

// ---- login ---------------------------------------------------------------

export async function login(
  pool: PoolLike,
  body: { email?: unknown; password?: unknown },
  ctx: Ctx,
): Promise<{ customer: PublicCustomer; sessionRaw: string; maxAge: number }> {
  const given = typeof body.email === "string" ? body.email : "";
  const id = parseLoginId(given);
  if (!id || typeof body.password !== "string" || !body.password) {
    throw new ApiError(422, "invalid_fields", "Email or username, and password, are required.", {
      fields: "email,password",
    });
  }
  const rlKey = id.kind === "email" ? id.email : id.username;
  const rl = await hit(pool, "customer.login", `${rlKey}|${ctx.ip}`, 5, 900);
  if (!rl.allowed) throw new ApiError(429, "rate_limited", "Too many attempts. Try again later.");

  const customer =
    id.kind === "email"
      ? await R.findCustomerByEmail(pool, id.email)
      : await R.findCustomerByUsername(pool, id.username);
  const ok =
    !!customer &&
    customer.status === "active" &&
    !!customer.password_hash &&
    (await verifyPassword(customer.password_hash, body.password));
  if (!ok || !customer) {
    // Progressive delay capped at 3s + one generic message: no account enumeration.
    await sleep(Math.min(3000, 250 * Math.max(1, rl.count)));
    throw new ApiError(401, "invalid_credentials", "Email or password is incorrect.");
  }

  const now = new Date();
  const { raw, hashHex } = randomToken();
  const expiresAt = new Date(now.getTime() + D7 * 1000);
  await R.createCustomerSession(pool, customer.id, hashHex, expiresAt, now);
  await R.setCustomerLoginAt(pool, customer.id, now);

  return { customer: toPublicCustomer(customer), sessionRaw: raw, maxAge: D7 };
}

// ---- session resolution / logout / me ------------------------------------

export type ResolvedCustomer = { session: R.CustomerSession; customer: R.Customer };

export async function resolveCustomerSession(
  pool: PoolLike,
  rawTokenHex: string | undefined,
  lane: string | undefined,
): Promise<ResolvedCustomer> {
  if (!sealed(lane, rawTokenHex ?? "")) {
    throw new ApiError(401, "unauthenticated", "Sign in again.");
  }
  if (!rawTokenHex || !/^[0-9a-fA-F]{64}$/.test(rawTokenHex)) {
    throw new ApiError(401, "unauthenticated", "Sign in again.");
  }
  const hashHex = sha256HexOfHex(rawTokenHex);
  const found = await R.findCustomerSessionWithCustomer(pool, hashHex);
  if (!found || found.customer.status !== "active") {
    throw new ApiError(401, "unauthenticated", "Sign in again.");
  }
  // A password change invalidates sessions issued before it.
  if (found.customer.password_changed_at > found.session.created_at) {
    await R.revokeCustomerSession(pool, found.session.id, new Date()).catch(() => {});
    throw new ApiError(401, "unauthenticated", "Sign in again.");
  }
  await R.touchCustomerSession(pool, found.session.id, new Date()).catch(() => {});
  return { session: found.session, customer: found.customer };
}

export async function logout(pool: PoolLike, r: ResolvedCustomer): Promise<void> {
  await R.revokeCustomerSession(pool, r.session.id, new Date());
}

/**
 * Logout that tolerates an absent/expired session.
 *
 * Signing out is a request to end a session, so a session that is already gone has already reached
 * the desired state; returning 401 would only strand a user in the UI with a dead cookie they cannot
 * clear. The CSRF check still applies whenever a session token is actually presented, so this stays
 * safe against a cross-site forced logout.
 */
export async function logoutIfPresent(
  pool: PoolLike,
  rawTokenHex: string | undefined,
): Promise<void> {
  if (!rawTokenHex || !/^[0-9a-fA-F]{64}$/.test(rawTokenHex)) return;
  const hashHex = sha256HexOfHex(rawTokenHex);
  const found = await R.findCustomerSessionWithCustomer(pool, hashHex);
  // Already expired, revoked, or unknown: nothing left to revoke.
  if (!found) return;
  await R.revokeCustomerSession(pool, found.session.id, new Date());
}

export function me(customer: R.Customer): { customer: PublicCustomer } {
  return { customer: toPublicCustomer(customer) };
}

export async function updateOwnProfile(
  pool: PoolLike,
  r: ResolvedCustomer,
  body: { username?: unknown; displayName?: unknown; email?: unknown; phone?: unknown },
): Promise<{ customer: PublicCustomer }> {
  const fields: {
    username?: string | null;
    displayName?: string | null;
    email?: string;
    phone?: string | null;
  } = {};
  if (body.username !== undefined) {
    if (body.username === null || body.username === "") fields.username = null;
    else {
      const u = normalizeUsername(body.username);
      if (!u) {
        throw new ApiError(
          422,
          "invalid_fields",
          "Username must be 3–32 letters, digits, dots or underscores.",
          { fields: "username" },
        );
      }
      if (await R.customerUsernameTaken(pool, u, r.customer.id)) {
        throw new ApiError(409, "username_taken", "That username is already in use.", {
          fields: "username",
        });
      }
      fields.username = u;
    }
  }
  if (body.displayName !== undefined) {
    fields.displayName = checkDisplayName(body.displayName);
  }
  if (body.email !== undefined) {
    const email = normalizeEmail(body.email);
    if (!email) {
      throw new ApiError(422, "invalid_fields", "A valid email address is required.", {
        fields: "email",
      });
    }
    const existing = await R.findCustomerByEmail(pool, email);
    if (existing && existing.id !== r.customer.id) {
      throw new ApiError(409, "email_taken", "An account with that email already exists.");
    }
    fields.email = email;
  }
  if (body.phone !== undefined) fields.phone = checkPhone(body.phone);
  if (Object.keys(fields).length === 0) {
    throw new ApiError(422, "invalid_body", "Give a username, name, email, or phone to change.");
  }
  await R.updateCustomerProfile(pool, r.customer.id, fields, new Date());
  const fresh = await R.findCustomerById(pool, r.customer.id);
  if (!fresh) throw new ApiError(404, "not_found", "Account not found.");
  return { customer: toPublicCustomer(fresh) };
}

// ---- addresses -----------------------------------------------------------

export async function listAddresses(
  pool: PoolLike,
  r: ResolvedCustomer,
): Promise<{ addresses: PublicAddress[] }> {
  const rows = await R.listAddresses(pool, r.customer.id);
  return { addresses: rows.map(toPublicAddress) };
}

export async function createAddress(
  pool: PoolLike,
  r: ResolvedCustomer,
  body: Record<string, unknown>,
): Promise<PublicAddress> {
  const input = parseAddress(body);
  const n = await R.countAddresses(pool, r.customer.id);
  if (n >= MAX_ADDRESSES) {
    throw new ApiError(409, "address_limit", `You can save at most ${MAX_ADDRESSES} addresses.`);
  }
  const now = new Date();
  // The first address is always the default, so a customer is never left with none selected.
  const isDefault = input.is_default === 1 || n === 0 ? 1 : 0;
  const id = await R.createAddress(pool, r.customer.id, { ...input, is_default: isDefault }, now);
  if (isDefault === 1) await R.clearDefaultAddresses(pool, r.customer.id, id);
  const created_ = await R.findAddress(pool, r.customer.id, id);
  if (!created_) throw new ApiError(500, "internal_error", "Could not save the address.");
  return toPublicAddress(created_);
}

export async function updateAddress(
  pool: PoolLike,
  r: ResolvedCustomer,
  id: number,
  body: Record<string, unknown>,
): Promise<PublicAddress> {
  const existing = await R.findAddress(pool, r.customer.id, id);
  if (!existing) throw new ApiError(404, "not_found", "Address not found.");
  const input = parseAddress(body);
  // Never let the last remaining address stop being the default.
  const total = await R.countAddresses(pool, r.customer.id);
  const isDefault = input.is_default === 1 || total === 1 ? 1 : 0;
  const now = new Date();
  await R.updateAddress(pool, r.customer.id, id, { ...input, is_default: isDefault }, now);
  if (isDefault === 1) await R.clearDefaultAddresses(pool, r.customer.id, id);
  const updated = await R.findAddress(pool, r.customer.id, id);
  if (!updated) throw new ApiError(404, "not_found", "Address not found.");
  return toPublicAddress(updated);
}

export async function deleteAddress(
  pool: PoolLike,
  r: ResolvedCustomer,
  id: number,
): Promise<void> {
  const existing = await R.findAddress(pool, r.customer.id, id);
  if (!existing) throw new ApiError(404, "not_found", "Address not found.");
  const wasDefault = Number(existing.is_default) === 1;
  await R.deleteAddress(pool, r.customer.id, id);
  if (wasDefault) {
    // Promote the next remaining address, so the customer always has exactly one default.
    const rest = await R.listAddresses(pool, r.customer.id);
    if (rest.length > 0 && rest[0]) {
      const now = new Date();
      await R.updateAddress(
        pool,
        r.customer.id,
        rest[0].id,
        {
          label: rest[0].label,
          line1: rest[0].line1,
          line2: rest[0].line2,
          city: rest[0].city,
          state: rest[0].state,
          postal_code: rest[0].postal_code,
          is_default: 1,
        },
        now,
      );
    }
  }
}
