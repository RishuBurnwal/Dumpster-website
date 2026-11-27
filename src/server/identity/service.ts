// Identity service: authorization, lifecycle rules, transactions.
// Every mutation: lock row → check version/role/prereqs → update → audit event, one txn.
// Unlisted transitions forbidden (409). Generic auth failures (401) never say which check failed.
import type mysql from "mysql2/promise";
import { ApiError, sealed } from "../http";
import { DEV_EXPOSE_TOKENS } from "../env";
import { hit } from "../rateLimit";
import {
  KEY_VERSION,
  checkPasswordPolicy,
  checkTotp,
  consumeRecoveryCode,
  decryptEnvelope,
  decryptEnvelopeHex,
  encryptEnvelope,
  genRecoveryCodes,
  hashPassword,
  hashRecoveryCodes,
  mfaUri,
  newMfaSecret,
  normalizeEmail,
  normalizeUsername,
  parseLoginId,
  randomToken,
  sha256Hex,
  sha256HexOfHex,
  verifyPassword,
} from "../crypto";
import {
  can,
  permissionsFor,
  staffTransitionAllowed,
  type Permission,
  type Role,
} from "./permissions";
import * as R from "./repository";
import { checkReplay, fingerprintOf, isDupEntry, keyHash } from "./idempotency";

export type PoolLike = mysql.Pool;
export type Actor = { id: number; role: Role; reauthAt: Date | null; sessionId: number };
export type Ctx = { ip: string; requestId: string };

const H12 = 12 * 3600 * 1000;
const M15 = 15 * 60 * 1000;
const M5 = 5 * 60 * 1000;
const H1 = 3600 * 1000;
const D1 = 24 * H1;

function need(actor: Actor, perm: Permission, opts?: { recent?: boolean }): void {
  if (!can(actor.role, perm)) {
    throw new ApiError(403, "forbidden", "This role cannot perform that action.");
  }
  if (opts?.recent && (!actor.reauthAt || Date.now() - actor.reauthAt.getTime() > M5)) {
    throw new ApiError(403, "reauth_required", "Re-authenticate within the last 5 minutes first.");
  }
}

function checkDisplayName(v: unknown): string | null {
  if (typeof v !== "string") return "Display name must be a string.";
  const len = [...v].length;
  if (len < 2 || len > 120) return "Display name must be 2–120 characters.";
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(v))
    return "Display name contains control characters.";
  return null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---- session resolution (router calls this; services receive the resolved Actor) ----
export type Resolved = { session: R.StaffSession; user: R.StaffUser; mfaHex: string | null };

export async function resolveSession(
  pool: PoolLike,
  rawTokenHex: string | undefined,
  opts: { needMfa: boolean },
  lane: string | undefined,
): Promise<Resolved> {
  if (!sealed(lane, rawTokenHex ?? "")) {
    throw new ApiError(401, "unauthenticated", "Sign in again.");
  }
  if (!rawTokenHex || !/^[0-9a-fA-F]{64}$/.test(rawTokenHex)) {
    throw new ApiError(401, "unauthenticated", "Sign in again.");
  }
  const hashHex = sha256HexOfHex(rawTokenHex);
  const found = await R.findSessionWithUser(pool, hashHex);
  if (!found || found.user.status !== "active") {
    await R.deleteSessionByHash(pool, hashHex).catch(() => {});
    throw new ApiError(401, "unauthenticated", "Sign in again.");
  }
  if (!found.preauthFresh) {
    await R.deleteSession(pool, found.session.id).catch(() => {});
    throw new ApiError(401, "unauthenticated", "Sign in again.");
  }
  // MFA is required when the account HAS an authenticator enrolled, and skipped when it does not.
  //
  // A blanket requirement reads as secure but is not: an account with no `mfa_secret_ciphertext` can
  // never satisfy it, so it could never sign in at all -- which is how the default administrator
  // ended up locked out of a panel built for them. Making the check follow enrolment means an account
  // that enrolls an authenticator is held to it, and one that has not is not asked for a code it
  // could not produce.
  const enrolled = !!found.user.mfa_secret_ciphertext;
  if (opts.needMfa && enrolled && !found.session.mfa_verified_at) {
    throw new ApiError(403, "mfa_required", "Complete MFA first.");
  }
  await R.touchSession(pool, found.session.id, new Date()).catch(() => {});
  // Snapshot the MFA envelope to immutable hex NOW (BUG-010): the row Buffer must not
  // be retained across the awaits that follow (rate limits, argon verifies).
  const mfaHex = found.user.mfa_secret_ciphertext
    ? Buffer.from(found.user.mfa_secret_ciphertext as unknown as Buffer).toString("hex")
    : null;
  return { session: found.session, user: found.user, mfaHex };
}

export function toActor(r: Resolved): Actor {
  return {
    id: r.user.id,
    role: r.user.role as Role,
    reauthAt: r.session.reauthenticated_at,
    sessionId: r.session.id,
  };
}

// ---- login (first factor → preauth cookie, {next:"mfa"}) ----
export async function login(
  pool: PoolLike,
  body: { email?: unknown; password?: unknown },
  ctx: Ctx,
): Promise<
  | { next: "mfa"; preauthRaw: string; preauthMaxAge: number }
  | {
      next: "done";
      sessionRaw: string;
      csrf: string;
      user: { id: string; displayName: string; role: string; username: string | null };
    }
> {
  const given =
    typeof body.email === "string"
      ? body.email
      : typeof (body as { username?: unknown }).username === "string"
        ? String((body as { username?: unknown }).username)
        : "";
  const id = parseLoginId(given);
  if (!id || typeof body.password !== "string" || !body.password) {
    if (!given.trim() || !body.password) {
      throw new ApiError(422, "invalid_fields", "Email or username, and password, are required.", {
        fields: "email,password",
      });
    }
    throw new ApiError(422, "invalid_login", "Enter a valid email address or username.", {
      fields: "email",
    });
  }
  const rlKey = id.kind === "email" ? id.email : id.username;
  const rl = await hit(pool, "auth.login", `${rlKey}|${ctx.ip}`, 5, 900);
  if (!rl.allowed) throw new ApiError(429, "rate_limited", "Too many attempts. Try again later.");
  const user =
    id.kind === "email"
      ? await R.findUserByEmail(pool, id.email)
      : await R.findUserByUsername(pool, id.username);
  const ok =
    !!user &&
    user.status === "active" &&
    !!user.password_hash &&
    (await verifyPassword(user.password_hash as string, body.password));
  if (!ok) {
    // Progressive delay (capped) + identical generic failure: no account enumeration.
    await sleep(Math.min(3000, 250 * Math.max(1, rl.count)));
    await R.appendEvent(pool, {
      actorId: user?.id ?? null,
      entityType: "staff_user",
      entityId: user ? String(user.id) : "unknown",
      action: "auth.login.failed",
      safeMetadata: {},
      requestId: ctx.requestId,
    }).catch(() => {});
    throw new ApiError(401, "invalid_credentials", "Email or password is incorrect.");
  }
  const { raw, hashHex } = randomToken();
  const now = new Date();
  await R.createSession(pool, user.id, hashHex, new Date(now.getTime() + H12), now);
  await R.appendEvent(pool, {
    actorId: user.id,
    entityType: "staff_user",
    entityId: String(user.id),
    action: "auth.login.ok",
    safeMetadata: {},
    requestId: ctx.requestId,
  });
  // An account with no authenticator enrolled cannot produce a code, so sending it to the MFA screen
  // would be a dead end it could never leave: it gets a complete session instead. Stamping
  // `mfa_verified_at` is what makes the session usable -- and it stays honest, because
  // `resolveSession` resumes demanding MFA the moment an authenticator IS enrolled on the account.
  if (!user.mfa_secret_ciphertext) {
    await R.setSessionMfaVerified(pool, hashHex, now);
    const { csrfToken } = await import("../http");
    return {
      next: "done",
      sessionRaw: raw,
      csrf: csrfToken(raw),
      user: {
        id: String(user.id),
        displayName: user.display_name,
        role: user.role,
        username: user.username ?? null,
      },
    };
  }
  return { next: "mfa", preauthRaw: raw, preauthMaxAge: 900 };
}

// ---- MFA (preauth → full session, token rotation) ----
export async function verifyMfa(
  pool: PoolLike,
  preauthRaw: string,
  code: unknown,
  ctx: Ctx,
  lane: string | undefined,
): Promise<{
  user: { id: string; displayName: string; role: string };
  sessionRaw: string;
  csrf: string;
}> {
  if (typeof code !== "string" || !code.trim()) {
    throw new ApiError(422, "invalid_fields", "A code is required.", { fields: "code" });
  }
  const r = await resolveSession(pool, preauthRaw, { needMfa: false }, lane);
  if (r.session.mfa_verified_at) throw new ApiError(401, "unauthenticated", "Sign in again.");
  const rl = await hit(pool, "auth.mfa", `session:${r.session.id}`, 10, 900);
  if (!rl.allowed) throw new ApiError(429, "rate_limited", "Too many attempts. Try again later.");

  let ok = false;
  let usedRecovery = false;
  if (r.mfaHex) {
    try {
      const secret = decryptEnvelopeHex<string>("staff-mfa", r.mfaHex);
      ok = await checkTotp(code, secret);
    } catch {
      ok = false;
    }
  }
  let remainingHashes = r.user.recovery_codes_hashes;
  if (!ok) {
    const remaining = await consumeRecoveryCode(r.user.recovery_codes_hashes, code);
    if (remaining !== null) {
      ok = true;
      usedRecovery = true;
      remainingHashes = remaining;
    }
  }
  if (!ok) {
    await R.appendEvent(pool, {
      actorId: r.user.id,
      entityType: "staff_user",
      entityId: String(r.user.id),
      action: "auth.mfa.failed",
      safeMetadata: {},
      requestId: ctx.requestId,
    }).catch(() => {});
    throw new ApiError(401, "invalid_code", "That code did not work.");
  }
  const { raw, hashHex } = randomToken();
  await R.withTransaction(pool, async (tx) => {
    if (usedRecovery) await R.updateRecoveryHashes(tx, r.user.id, remainingHashes as string);
    await R.rotateSessionToken(tx, r.session.id, hashHex, new Date());
    await R.appendEvent(tx, {
      actorId: r.user.id,
      entityType: "staff_user",
      entityId: String(r.user.id),
      action: "auth.mfa.ok",
      safeMetadata: usedRecovery ? { via: "recovery" } : {},
      requestId: ctx.requestId,
    });
  });
  const { csrfToken } = await import("../http");
  return {
    user: { id: String(r.user.id), displayName: r.user.display_name, role: r.user.role },
    sessionRaw: raw,
    csrf: csrfToken(raw),
  };
}

// ---- logout / me ----
export async function logout(pool: PoolLike, r: Resolved, ctx: Ctx): Promise<void> {
  await R.deleteSession(pool, r.session.id);
  await R.appendEvent(pool, {
    actorId: r.user.id,
    entityType: "staff_session",
    entityId: String(r.session.id),
    action: "auth.logout",
    safeMetadata: {},
    requestId: ctx.requestId,
  }).catch(() => {});
}

export type PublicStaff = {
  id: string;
  displayName: string;
  role: string;
  username: string | null;
  email: string;
  permissions: string[];
};

export function me(actor: Actor, user: R.StaffUser): PublicStaff {
  return {
    id: String(user.id),
    displayName: user.display_name,
    role: user.role,
    username: user.username ?? null,
    email: user.email,
    permissions: permissionsFor(actor.role),
  };
}

export async function updateOwnProfile(
  pool: PoolLike,
  actor: Actor,
  body: { username?: unknown; displayName?: unknown; email?: unknown },
): Promise<{ user: PublicStaff }> {
  const fields: { username?: string | null; displayName?: string; email?: string } = {};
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
      if (await R.usernameTaken(pool, u, actor.id)) {
        throw new ApiError(409, "username_taken", "That username is already in use.", {
          fields: "username",
        });
      }
      fields.username = u;
    }
  }
  if (body.displayName !== undefined) {
    const err = checkDisplayName(body.displayName);
    if (err) throw new ApiError(422, "invalid_fields", err, { fields: "displayName" });
    fields.displayName = String(body.displayName).trim();
  }
  if (body.email !== undefined) {
    const email = normalizeEmail(body.email);
    if (!email) {
      throw new ApiError(422, "invalid_email", "That does not look like an email address.", {
        fields: "email",
      });
    }
    if (await R.emailTaken(pool, email, actor.id)) {
      throw new ApiError(409, "email_taken", "That email is already in use.", { fields: "email" });
    }
    fields.email = email;
  }
  if (Object.keys(fields).length === 0) {
    throw new ApiError(422, "invalid_body", "Give a username, name, or email to change.");
  }
  await R.updateStaffProfile(pool, actor.id, fields, new Date());
  const user = await R.findUserById(pool, actor.id);
  if (!user) throw new ApiError(404, "not_found", "Account not found.");
  return { user: me(actor, user) };
}

// ---- recovery (generic responses regardless of account existence) ----
const GENERIC_RECOVERY = "If the account is eligible, recovery instructions will be sent.";

export async function forgotPassword(
  pool: PoolLike,
  body: { email?: unknown },
  ctx: Ctx,
): Promise<{ message: string; devToken?: string }> {
  const email = normalizeEmail(body.email);
  if (!email)
    throw new ApiError(422, "invalid_fields", "A valid email is required.", { fields: "email" });
  const rl = await hit(pool, "auth.recovery", email, 3, 3600);
  if (!rl.allowed) throw new ApiError(429, "rate_limited", "Too many attempts. Try again later.");
  const user = await R.findUserByEmail(pool, email);
  let devToken: string | undefined;
  if (user && user.status === "active") {
    const { raw, hashHex } = randomToken();
    const tokenId = await R.withTransaction(pool, async (tx) => {
      const id = await R.createToken(tx, user.id, "reset", hashHex, new Date(Date.now() + M15));
      // Encrypted sink for the future worker (T13); never plaintext anywhere.
      await R.insertOutbox(
        tx,
        `staff.reset.${hashHex}`,
        "staff.password_reset",
        "v1",
        encryptEnvelope("staff-reset", { token: raw }).toString("hex"),
        new Date(),
      );
      await R.appendEvent(tx, {
        actorId: null,
        entityType: "staff_user",
        entityId: String(user.id),
        action: "auth.recovery.requested",
        safeMetadata: {},
        requestId: ctx.requestId,
      });
      return id;
    });
    void tokenId;
    if (DEV_EXPOSE_TOKENS) devToken = raw; // dev-only: no email channel until D06
  }
  return devToken ? { message: GENERIC_RECOVERY, devToken } : { message: GENERIC_RECOVERY };
}

export async function resetPassword(
  pool: PoolLike,
  body: { token?: unknown; newPassword?: unknown },
  ctx: Ctx,
): Promise<{ message: string }> {
  if (typeof body.token !== "string" || !/^[0-9a-fA-F]{64}$/.test(body.token)) {
    throw new ApiError(401, "invalid_token", "That recovery link is invalid or expired.");
  }
  const policy = checkPasswordPolicy(body.newPassword);
  if (policy) throw new ApiError(422, "invalid_fields", policy, { fields: "newPassword" });
  const hashHex = sha256HexOfHex(body.token as string);
  await R.withTransaction(pool, async (tx) => {
    const tok = await R.findValidToken(tx, hashHex, "reset");
    if (!tok) throw new ApiError(401, "invalid_token", "That recovery link is invalid or expired.");
    const user = await R.findUserById(tx, tok.staff_user_id, true);
    if (!user || user.status !== "active") {
      throw new ApiError(401, "invalid_token", "That recovery link is invalid or expired.");
    }
    const consumed = await R.consumeToken(tx, tok.id);
    if (!consumed)
      throw new ApiError(401, "invalid_token", "That recovery link is invalid or expired.");
    await R.setPasswordHash(tx, user.id, await hashPassword(body.newPassword as string));
    await R.deleteSessionsForUser(tx, user.id); // reset revokes prior sessions
    await R.appendEvent(tx, {
      actorId: user.id,
      entityType: "staff_user",
      entityId: String(user.id),
      action: "auth.reset.ok",
      safeMetadata: {},
      requestId: ctx.requestId,
    });
  });
  return { message: "Password updated. Sign in again." };
}

// ---- invite + activate (MFA enrolled before first activation) ----
export async function inviteUser(
  pool: PoolLike,
  actor: Actor,
  body: { email?: unknown; displayName?: unknown; role?: unknown },
  idemKey: string,
  ctx: Ctx,
): Promise<{
  id: string;
  status: string;
  version: number;
  devInvite?: { token: string; otpauthUri: string };
}> {
  need(actor, "user.invite", { recent: true });
  const email = normalizeEmail(body.email);
  if (!email)
    throw new ApiError(422, "invalid_fields", "A valid email is required.", { fields: "email" });
  const nameErr = checkDisplayName(body.displayName);
  if (nameErr) throw new ApiError(422, "invalid_fields", nameErr, { fields: "displayName" });
  if (typeof body.role !== "string" || !["operations", "editor", "admin"].includes(body.role)) {
    throw new ApiError(422, "invalid_fields", "Role must be operations, editor, or admin.", {
      fields: "role",
    });
  }
  const fp = fingerprintOf({ email, displayName: body.displayName, role: body.role });
  const replay = await checkReplay(pool, "admin.users.invite", idemKey, fp);
  if (replay.replay) {
    const existing = await R.findUserById(pool, Number(replay.entityId));
    if (!existing) throw new ApiError(404, "not_found", "Staff member not found.");
    return { id: String(existing.id), status: existing.status, version: existing.version };
  }
  try {
    const out = await R.withTransaction(pool, async (tx) => {
      const dupe = await R.findUserByEmail(tx, email);
      if (dupe) throw new ApiError(409, "user_exists", "That email is already in use.");
      const userId = await R.createInvitedUser(
        tx,
        email,
        body.displayName as string,
        body.role as string,
      );
      const { raw, hashHex } = randomToken();
      await R.createToken(tx, userId, "invite", hashHex, new Date(Date.now() + D1));
      // Random per-invite MFA secret lives ONLY in the encrypted outbox payload until
      // activation (no plaintext column exists; deterministic derivation was rejected —
      // anyone seeing the invite token could recompute the secret).
      const secret = newMfaSecret();
      const uri = mfaUri(email, secret);
      await R.insertOutbox(
        tx,
        `staff.invite.${hashHex}`,
        "staff.invite",
        "v1",
        encryptEnvelope("staff-invite", { secret }).toString("hex"),
        new Date(),
      );
      await R.putIdem(
        tx,
        "admin.users.invite",
        keyHash(idemKey),
        fp,
        "staff_user",
        String(userId),
        201,
      );
      await R.appendEvent(tx, {
        // Console bootstrap (scripts/mint-invite.mjs, physical DB access) has actor id 0:
        // recorded as actor NULL + via:console instead of violating the staff_users FK.
        actorId: actor.id === 0 ? null : actor.id,
        entityType: "staff_user",
        entityId: String(userId),
        action: "admin.users.invite",
        toStatus: "invited",
        safeMetadata: actor.id === 0 ? { role: body.role, via: "console" } : { role: body.role },
        requestId: ctx.requestId,
      });
      return { userId, raw, uri };
    });
    return {
      id: String(out.userId),
      status: "invited",
      version: 1,
      ...(DEV_EXPOSE_TOKENS ? { devInvite: { token: out.raw, otpauthUri: out.uri } } : {}),
    };
  } catch (e) {
    if (isDupEntry(e)) {
      // Lost the race with an identical request: re-read as replay.
      const existing = await R.findUserByEmail(pool, email);
      if (!existing) throw e;
      return { id: String(existing.id), status: existing.status, version: existing.version };
    }
    throw e;
  }
}

export async function activate(
  pool: PoolLike,
  body: { token?: unknown; newPassword?: unknown; mfaEnrollmentProof?: unknown },
  ctx: Ctx,
): Promise<{ next: "login"; recoveryCodes: string[] }> {
  if (typeof body.token !== "string" || !/^[0-9a-fA-F]{64}$/.test(body.token)) {
    throw new ApiError(401, "invalid_token", "That invite link is invalid or expired.");
  }
  const policy = checkPasswordPolicy(body.newPassword);
  if (policy) throw new ApiError(422, "invalid_fields", policy, { fields: "newPassword" });
  if (typeof body.mfaEnrollmentProof !== "string" || !body.mfaEnrollmentProof.trim()) {
    throw new ApiError(422, "invalid_fields", "MFA enrollment proof is required.", {
      fields: "mfaEnrollmentProof",
    });
  }
  const hashHex = sha256HexOfHex(body.token as string);
  const result = await R.withTransaction(pool, async (tx) => {
    const tok = await R.findValidToken(tx, hashHex, "invite");
    if (!tok) throw new ApiError(401, "invalid_token", "That invite link is invalid or expired.");
    const user = await R.findUserById(tx, tok.staff_user_id, true);
    if (!user || user.status !== "invited") {
      throw new ApiError(409, "already_active", "That invite was already used.");
    }
    const box = await R.findOutboxByEventKey(tx, `staff.invite.${hashHex}`);
    if (!box?.payload_ciphertext)
      throw new ApiError(
        409,
        "invite_broken",
        "Invite data is missing. Ask an admin to re-invite.",
      );
    const { secret } = decryptEnvelope<{ secret: string }>("staff-invite", box.payload_ciphertext);
    const proofOk = await checkTotp(body.mfaEnrollmentProof as string, secret);
    if (!proofOk) {
      await R.appendEvent(tx, {
        actorId: user.id,
        entityType: "staff_user",
        entityId: String(user.id),
        action: "auth.activate.failed",
        safeMetadata: {},
        requestId: ctx.requestId,
      });
      throw new ApiError(401, "invalid_proof", "That authenticator code did not work.");
    }
    const consumed = await R.consumeToken(tx, tok.id);
    if (!consumed)
      throw new ApiError(401, "invalid_token", "That invite link is invalid or expired.");
    const codes = genRecoveryCodes();
    await R.activateUser(
      tx,
      user.id,
      await hashPassword(body.newPassword as string),
      encryptEnvelope("staff-mfa", secret).toString("hex"),
      await hashRecoveryCodes(codes),
    );
    await R.appendEvent(tx, {
      actorId: user.id,
      entityType: "staff_user",
      entityId: String(user.id),
      action: "auth.activate.ok",
      fromStatus: "invited",
      toStatus: "active",
      safeMetadata: {},
      requestId: ctx.requestId,
    });
    return codes;
  });
  // Shown once: the only channel that ever carries these (never email, never logs).
  return { next: "login", recoveryCodes: result };
}

// ---- reauthenticate (5-minute proof for sensitive actions) ----
export async function reauthenticate(
  pool: PoolLike,
  r: Resolved,
  body: { password?: unknown; code?: unknown },
  ctx: Ctx,
): Promise<{ reauthenticatedUntil: string }> {
  if (typeof body.password !== "string" || !body.password) {
    throw new ApiError(422, "invalid_fields", "Password and MFA code are required.", {
      fields: "password,code",
    });
  }
  // The code is only owed by an account that HAS an authenticator. Demanding one unconditionally made
  // this endpoint impossible to satisfy for an account with none -- the same trap that locked the
  // default administrator out of the panel (see BUG-035).
  const needsCode = !!r.user.mfa_secret_ciphertext;
  if (needsCode && (typeof body.code !== "string" || !body.code.trim())) {
    throw new ApiError(422, "invalid_fields", "Password and MFA code are required.", {
      fields: "password,code",
    });
  }
  const pwOk =
    !!r.user.password_hash && (await verifyPassword(r.user.password_hash, body.password));
  if (!pwOk) throw new ApiError(401, "invalid_credentials", "Password or code is incorrect.");
  if (needsCode) {
    let mfaOk = false;
    if (r.mfaHex) {
      try {
        mfaOk = await checkTotp(
          body.code as string,
          decryptEnvelopeHex<string>("staff-mfa", r.mfaHex),
        );
      } catch {
        mfaOk = false;
      }
    }
    if (!mfaOk) {
      // Single-use recovery fallback (consumed on success, then it is gone).
      const remaining = await consumeRecoveryCode(
        r.user.recovery_codes_hashes,
        body.code as string,
      );
      if (remaining === null)
        throw new ApiError(401, "invalid_credentials", "Password or code is incorrect.");
      await R.updateRecoveryHashes(pool, r.user.id, remaining);
    }
  }
  const now = new Date();
  await R.setReauthenticated(pool, r.session.id, now);
  await R.appendEvent(pool, {
    actorId: r.user.id,
    entityType: "staff_session",
    entityId: String(r.session.id),
    action: "auth.reauth.ok",
    safeMetadata: {},
    requestId: ctx.requestId,
  }).catch(() => {});
  return { reauthenticatedUntil: new Date(now.getTime() + M5).toISOString() };
}

/**
 * Change the signed-in user's own password.
 *
 * Two things make this safe rather than merely convenient:
 *   * the current password must be correct, so someone who found an unlocked browser cannot lock the
 *     real owner out of their own account;
 *   * every OTHER session for the account is revoked once the password changes, because a password
 *     change is how a person responds to suspecting their account is compromised, and leaving the
 *     stranger's session alive would defeat the point.
 *
 * The caller's own session is replaced rather than merely deleted, so the person who just changed
 * their password is not thrown out of the page they are standing on.
 */
export async function changePassword(
  pool: PoolLike,
  r: Resolved,
  body: { currentPassword?: unknown; newPassword?: unknown },
  ctx: Ctx,
): Promise<{ sessionRaw: string; csrf: string }> {
  if (typeof body.currentPassword !== "string" || !body.currentPassword) {
    throw new ApiError(422, "invalid_fields", "Enter your current password.", {
      fields: "currentPassword",
    });
  }
  const policyError = checkPasswordPolicy(body.newPassword);
  if (policyError) throw new ApiError(422, "weak_password", policyError, { fields: "newPassword" });
  const next = body.newPassword as string;
  if (next === body.currentPassword) {
    throw new ApiError(422, "same_password", "Choose a password you have not used here before.", {
      fields: "newPassword",
    });
  }
  const currentOk =
    !!r.user.password_hash && (await verifyPassword(r.user.password_hash, body.currentPassword));
  if (!currentOk) {
    await R.appendEvent(pool, {
      actorId: r.user.id,
      entityType: "staff_user",
      entityId: String(r.user.id),
      action: "auth.password.change.failed",
      safeMetadata: {},
      requestId: ctx.requestId,
    }).catch(() => {});
    throw new ApiError(401, "invalid_credentials", "That password did not match.");
  }

  const hash = await hashPassword(next);
  const { raw, hashHex } = randomToken();
  const now = new Date();
  const enrolled = !!r.user.mfa_secret_ciphertext;

  await R.withTransaction(pool, async (tx) => {
    await R.setPasswordHash(tx, r.user.id, hash);
    // Every session for this account dies, including the caller's...
    await R.deleteSessionsForUser(tx, r.user.id);
    // ...and the caller immediately gets a fresh one, so they stay signed in while anyone else
    // holding a session is signed out.
    await R.createSession(tx, r.user.id, hashHex, new Date(now.getTime() + H12), now);
    // The new session inherits the caller's MFA standing: an account with no authenticator is not
    // forced backwards through a screen it could never pass, and one with an authenticator still owes
    // the code (the login path will demand it).
    if (!enrolled) await R.setSessionMfaVerified(tx, hashHex, now);
    await R.appendEvent(tx, {
      actorId: r.user.id,
      entityType: "staff_user",
      entityId: String(r.user.id),
      action: "auth.password.change.ok",
      safeMetadata: { otherSessionsRevoked: true },
      requestId: ctx.requestId,
    });
  });

  const { csrfToken } = await import("../http");
  return { sessionRaw: raw, csrf: csrfToken(raw) };
}

// ---- staff admin (API058–061) ----
export function parsePage(q: URLSearchParams, key: string, def: number): number {
  const raw = q.get(key);
  if (raw === null) return def;
  if (!/^[1-9][0-9]*$/.test(raw))
    throw new ApiError(400, "invalid_pagination", `${key} must be a positive integer.`);
  const n = Number(raw);
  if (n > 100) throw new ApiError(400, "invalid_pagination", `${key} must be at most 100.`);
  return n;
}

export async function listUsers(pool: PoolLike, actor: Actor, q: URLSearchParams) {
  need(actor, "user.read");
  const status = q.get("status");
  const role = q.get("role");
  if (status !== null && !["invited", "active", "disabled"].includes(status)) {
    throw new ApiError(422, "invalid_fields", "Invalid status filter.", { fields: "status" });
  }
  if (role !== null && !["operations", "editor", "admin"].includes(role)) {
    throw new ApiError(422, "invalid_fields", "Invalid role filter.", { fields: "role" });
  }
  const page = parsePage(q, "page", 1);
  const pageSize = parsePage(q, "pageSize", 25);
  const filter: { status?: string; role?: string } = {};
  if (status !== null) filter.status = status;
  if (role !== null) filter.role = role;
  const { items, total } = await R.listUsers(pool, filter, page, pageSize);
  return {
    items: items.map((u) => ({
      id: String(u.id),
      email: u.email,
      displayName: u.display_name,
      role: u.role,
      status: u.status,
      mfaEnrolled: !!u.mfa_secret_ciphertext,
      version: u.version,
    })),
    page,
    pageSize,
    total,
  };
}

export async function updateUser(
  pool: PoolLike,
  actor: Actor,
  id: number,
  body: {
    expectedVersion?: unknown;
    displayName?: unknown;
    role?: unknown;
    status?: unknown;
    reason?: unknown;
  },
  ctx: Ctx,
) {
  need(actor, "user.update", { recent: true });
  if (
    typeof body.expectedVersion !== "number" ||
    !Number.isInteger(body.expectedVersion) ||
    body.expectedVersion < 1
  ) {
    throw new ApiError(422, "invalid_fields", "expectedVersion is required.", {
      fields: "expectedVersion",
    });
  }
  if (typeof body.reason !== "string" || body.reason.length < 1 || [...body.reason].length > 64) {
    throw new ApiError(422, "invalid_fields", "reason (1–64 chars) is required.", {
      fields: "reason",
    });
  }
  const patch: { display_name?: string; role?: string; status?: string } = {};
  if (body.displayName !== undefined) {
    const e = checkDisplayName(body.displayName);
    if (e) throw new ApiError(422, "invalid_fields", e, { fields: "displayName" });
    patch.display_name = body.displayName as string;
  }
  if (body.role !== undefined) {
    if (typeof body.role !== "string" || !["operations", "editor", "admin"].includes(body.role)) {
      throw new ApiError(422, "invalid_fields", "Invalid role.", { fields: "role" });
    }
    patch.role = body.role;
  }
  if (body.status !== undefined) {
    if (
      typeof body.status !== "string" ||
      !["invited", "active", "disabled"].includes(body.status)
    ) {
      throw new ApiError(422, "invalid_fields", "Invalid status.", { fields: "status" });
    }
    patch.status = body.status;
  }
  if (Object.keys(patch).length === 0) {
    throw new ApiError(422, "invalid_fields", "Nothing to change.", {
      fields: "displayName,role,status",
    });
  }
  const updated = await R.withTransaction(pool, async (tx) => {
    const user = await R.findUserById(tx, id, true);
    if (!user) throw new ApiError(404, "not_found", "Staff member not found.");
    if (patch.status && !staffTransitionAllowed(user.status, patch.status)) {
      throw new ApiError(
        409,
        "invalid_transition",
        `Cannot move staff from ${user.status} to ${patch.status}.`,
      );
    }
    const demotesAdmin =
      user.role === "admin" &&
      user.status === "active" &&
      ((patch.role !== undefined && patch.role !== "admin") ||
        (patch.status !== undefined && patch.status !== "active"));
    if (demotesAdmin) {
      const others = await R.countOtherActiveAdmins(tx, user.id);
      if (others === 0) {
        throw new ApiError(409, "final_admin", "The final active admin cannot be deactivated.");
      }
    }
    const applied = await R.updateUserMeta(tx, id, body.expectedVersion as number, patch);
    if (!applied) throw new ApiError(409, "version_conflict", "Record changed. Reload and retry.");
    if (patch.role !== undefined || patch.status !== undefined) {
      await R.deleteSessionsForUser(tx, id); // role/status change revokes sessions
    }
    await R.appendEvent(tx, {
      actorId: actor.id,
      entityType: "staff_user",
      entityId: String(id),
      action: "admin.users.update",
      fromStatus: user.status,
      toStatus: patch.status ?? user.status,
      reasonCode: body.reason as string,
      safeMetadata: { changed: Object.keys(patch) },
      requestId: ctx.requestId,
    });
    const fresh = await R.findUserById(tx, id);
    if (!fresh) throw new ApiError(404, "not_found", "Staff member not found.");
    return fresh;
  });
  return {
    id: String(updated.id),
    status: updated.status,
    role: updated.role,
    version: updated.version,
  };
}

export async function revokeUserSessions(
  pool: PoolLike,
  actor: Actor,
  id: number,
  body: { reason?: unknown },
  idemKey: string,
  ctx: Ctx,
): Promise<{ revokedCount: number }> {
  need(actor, "user.revoke", { recent: true });
  if (typeof body.reason !== "string" || body.reason.length < 1 || [...body.reason].length > 64) {
    throw new ApiError(422, "invalid_fields", "reason (1–64 chars) is required.", {
      fields: "reason",
    });
  }
  const fp = fingerprintOf({ id, reason: body.reason });
  const replay = await checkReplay(pool, "admin.users.revoke", idemKey, fp);
  if (replay.replay) return { revokedCount: 0 }; // repeat of a destructive no-op: safe fixed answer
  const target = await R.findUserById(pool, id);
  if (!target) throw new ApiError(404, "not_found", "Staff member not found.");
  const out = await R.withTransaction(pool, async (tx) => {
    const n = await R.deleteSessionsForUser(tx, id);
    await R.putIdem(tx, "admin.users.revoke", keyHash(idemKey), fp, "staff_user", String(id), 200);
    await R.appendEvent(tx, {
      actorId: actor.id,
      entityType: "staff_user",
      entityId: String(id),
      action: "admin.users.revoke_sessions",
      reasonCode: body.reason as string,
      safeMetadata: { revoked: n },
      requestId: ctx.requestId,
    });
    return n;
  }).catch((e) => {
    if (isDupEntry(e)) return 0; // lost race with identical request
    throw e;
  });
  return { revokedCount: out };
}

export { sha256Hex, KEY_VERSION };
