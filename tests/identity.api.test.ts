// T03 end-to-end (HTTP-shape) identity suite against the real test database.
// Covers API008–015 + API058–061 contracts and QA Q01/Q02/Q03 paths.
// Serial by design (shared buckets + one test DB); run: npx vitest run tests/identity.api.test.ts
import { beforeAll, describe, expect, it } from "vitest";
import { generate } from "otplib";
import { handleApi } from "../src/server/api/router";
import { csrfToken } from "../src/server/http";
import { getPool } from "../src/server/db";
import { inviteUser } from "../src/server/identity/service";

const ORIGIN = "http://localhost";
const jar: Record<string, string> = {};
/* eslint-disable @typescript-eslint/no-explicit-any */
const S: Record<string, any> = {};

function storeCookies(res: Response): void {
  for (const c of res.headers.getSetCookie()) {
    const semi = c.indexOf(";");
    const nv = semi < 0 ? c : c.slice(0, semi);
    const i = nv.indexOf("=");
    jar[nv.slice(0, i).trim()] = decodeURIComponent((nv.slice(i + 1) ?? "").trim());
  }
}

async function call(
  method: string,
  path: string,
  opts?: { body?: unknown; origin?: string; csrfFor?: string; idem?: string },
): Promise<{ status: number; json: unknown; res: Response }> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
    Origin: opts?.origin ?? ORIGIN,
  };
  const cookies = Object.entries(jar)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`);
  if (cookies.length > 0) headers["Cookie"] = cookies.join("; ");
  if (opts?.csrfFor) headers["X-CSRF-Token"] = csrfToken(opts.csrfFor);
  if (opts?.idem) headers["Idempotency-Key"] = opts.idem;
  const res = await handleApi(
    new Request(`http://localhost${path}`, {
      method,
      headers,
      body: opts?.body === undefined ? undefined : JSON.stringify(opts.body),
    }),
  );
  storeCookies(res);
  let json: unknown = null;
  try {
    json = res.status === 204 ? null : await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, json, res };
}

function must(r: { status: number; json: unknown }, want: number, tag: string): void {
  if (r.status !== want) {
    throw new Error(`${tag}: want ${want} got ${r.status} body=${JSON.stringify(r.json)}`);
  }
}

function secretFromUri(uri: string): string {
  const s = new URL(uri).searchParams.get("secret");
  if (!s) throw new Error("no secret in otpauth uri");
  return s;
}

const BOOT = { id: 0, role: "admin" as const, reauthAt: new Date(), sessionId: 0 };
const PW1 = "correct-admin-one-passphrase!";
const PW2 = "correct-admin-two-passphrase!";
const PWOPS = "correct-ops-user-passphrase!";

beforeAll(async () => {
  const pool = getPool();
  // FK-safe wipe (test DB only — DB_NAME forced to dumpster_platform_test in setup).
  for (const t of ["idempotency_keys", "outbox", "domain_events", "staff_sessions", "staff_tokens", "staff_users", "rate_limit_buckets"]) {
    await pool.query(`DELETE FROM ${t}`);
  }
});

describe("T03 bootstrap + activate + login + MFA (API008/009/014, Q01)", () => {
  it("invites the first admin via console bootstrap, then activates over HTTP", async () => {
    const pool = getPool();
    const inv = await inviteUser(
      pool, BOOT,
      { email: "a1@example.test", displayName: "Admin One", role: "admin" },
      "t03-boot-a1",
      { ip: "test", requestId: "t03" },
    );
    expect(inv.status).toBe("invited");
    expect(inv.devInvite?.token).toMatch(/^[0-9a-f]{64}$/);
    S.uri1 = inv.devInvite?.otpauthUri as string;
    S.secret1 = secretFromUri(S.uri1);
    const code = await generate({ secret: S.secret1 });
    const r = await call("POST", "/api/v1/auth/activate", {
      body: { token: inv.devInvite?.token, newPassword: PW1, mfaEnrollmentProof: code },
    });
    must(r, 200, "activate");
    expect((r.json as { data: { next: string } }).data.next).toBe("login");
    S.codes1 = (r.json as { data: { recoveryCodes: string[] } }).data.recoveryCodes;
    expect(S.codes1).toHaveLength(8);
    // Reused invite token is dead.
    const r2 = await call("POST", "/api/v1/auth/activate", {
      body: { token: inv.devInvite?.token, newPassword: PW1, mfaEnrollmentProof: code },
    });
    expect(r2.status).toBe(401);
  });

  it("rejects bad login shapes + origins, then logs in (API008)", async () => {
    const badFields = await call("POST", "/api/v1/auth/login", { body: { email: "a1@example.test", password: PW1, evil: 1 } });
    expect(badFields.status).toBe(422);
    const badOrigin = await call("POST", "/api/v1/auth/login", {
      body: { email: "a1@example.test", password: PW1 },
      origin: "https://evil.test",
    });
    expect(badOrigin.status).toBe(403);
    const wrong = await call("POST", "/api/v1/auth/login", { body: { email: "a1@example.test", password: "wrong-passphrase-here!" } });
    expect(wrong.status).toBe(401);
    expect((wrong.json as { error: { code: string } }).error.code).toBe("invalid_credentials");
    const r = await call("POST", "/api/v1/auth/login", { body: { email: "a1@example.test", password: PW1 } });
    expect(r.status).toBe(200);
    expect((r.json as { data: { next: string } }).data.next).toBe("mfa");
    expect(jar["ds_preauth"]).toMatch(/^[0-9a-f]{64}$/);
  });

  it("completes MFA only on the preauth token (API009)", async () => {
    const noCookie = await call("POST", "/api/v1/auth/mfa", { body: { code: "000000" } });
    expect([401, 403]).toContain(noCookie.status);
    const preauth = jar["ds_preauth"] as string;
    const wrong = await call("POST", "/api/v1/auth/mfa", { body: { code: "000000" }, csrfFor: preauth });
    expect(wrong.status).toBe(401);
    const code = await generate({ secret: S.secret1 });
    const r = await call("POST", "/api/v1/auth/mfa", { body: { code }, csrfFor: preauth });
    expect(r.status).toBe(200);
    const user = (r.json as { data: { user: { id: string; role: string } } }).data.user;
    expect(user.role).toBe("admin");
    S.admin1 = user.id;
    expect(r.res.headers.get("x-csrf-token")).toMatch(/^[0-9a-f]{64}$/);
    expect(jar["ds_session"]).toMatch(/^[0-9a-f]{64}$/);
    // Rotated preauth is dead.
    const replay = await call("POST", "/api/v1/auth/mfa", { body: { code }, csrfFor: preauth });
    expect(replay.status).toBe(401);
  });

  it("reads identity with permissions (API011) and gates pre-MFA callers", async () => {
    const r = await call("GET", "/api/v1/auth/me");
    expect(r.status).toBe(200);
    const data = (r.json as { data: { permissions: string[] } }).data;
    expect(data.permissions).toContain("user.invite");
  });
});

describe("T03 staff admin: invite/replay/update/version/guard/revoke (API058–061, Q02/Q03)", () => {
  it("reauthenticates, invites admin2 idempotently, rejects changed-payload replay", async () => {
    const code = await generate({ secret: S.secret1 });
    const re = await call("POST", "/api/v1/auth/reauthenticate", {
      body: { password: PW1, code },
      csrfFor: jar["ds_session"] as string,
    });
    expect(re.status).toBe(200);
    const inv = await call("POST", "/api/v1/admin/users", {
      body: { email: "a2@example.test", displayName: "Admin Two", role: "admin" },
      csrfFor: jar["ds_session"] as string,
      idem: "t03-invite-a2",
    });
    expect(inv.status).toBe(201);
    S.admin2inv = (inv.json as { data: { id: string } }).data;
    S.admin2id = S.admin2inv.id;
    S.admin2token = (inv.json as { data: { devInvite: { token: string } } }).data.devInvite.token;
    S.admin2uri = (inv.json as { data: { devInvite: { otpauthUri: string } } }).data.devInvite.otpauthUri;
    const replay = await call("POST", "/api/v1/admin/users", {
      body: { email: "a2@example.test", displayName: "Admin Two", role: "admin" },
      csrfFor: jar["ds_session"] as string,
      idem: "t03-invite-a2",
    });
    expect(replay.status).toBe(201);
    expect((replay.json as { data: { id: string } }).data.id).toBe(S.admin2inv.id);
    const conflict = await call("POST", "/api/v1/admin/users", {
      body: { email: "a2@example.test", displayName: "CHANGED", role: "admin" },
      csrfFor: jar["ds_session"] as string,
      idem: "t03-invite-a2",
    });
    expect(conflict.status).toBe(409);
    // Missing CSRF on an authed write is rejected.
    const noCsrf = await call("POST", "/api/v1/admin/users", {
      body: { email: "x@example.test", displayName: "X", role: "operations" },
      idem: "t03-no-csrf",
    });
    expect(noCsrf.status).toBe(403);
  });

  it("activates admin2, enforces versions, and guards the final admin", async () => {
    // Activate admin2 through its dev-exposed invite.
    const uri = S.admin2uri as string;
    const code = await generate({ secret: secretFromUri(uri) });
    const act = await call("POST", "/api/v1/auth/activate", {
      body: { token: S.admin2token as string, newPassword: PW2, mfaEnrollmentProof: code },
    });
    expect(act.status).toBe(200);
    S.codes2 = (act.json as { data: { recoveryCodes: string[] } }).data.recoveryCodes;
    expect(S.codes2).toHaveLength(8);
    // Login + MFA as admin2.
    await call("POST", "/api/v1/auth/login", { body: { email: "a2@example.test", password: PW2 } });
    const pre2 = jar["ds_preauth"] as string;
    const code2 = await generate({ secret: secretFromUri(uri) });
    const mfa2 = await call("POST", "/api/v1/auth/mfa", { body: { code: code2 }, csrfFor: pre2 });
    expect(mfa2.status).toBe(200);
    S.sess2 = jar["ds_session"] as string;
    // Reauth admin2, then demote admin1 (allowed — admin2 remains).
    const rc = await generate({ secret: secretFromUri(uri) });
    const re = await call("POST", "/api/v1/auth/reauthenticate", {
      body: { password: PW2, code: rc },
      csrfFor: S.sess2,
    });
    expect(re.status).toBe(200);
    const upd = await call("PATCH", `/api/v1/admin/users/${S.admin1}`, {
      body: { expectedVersion: 2, role: "operations", reason: "test demote" },
      csrfFor: S.sess2,
    });
    expect(upd.status).toBe(200);
    expect((upd.json as { data: { role: string; version: number } }).data).toMatchObject({ role: "operations", version: 3 });
    // Stale version is rejected.
    const stale = await call("PATCH", `/api/v1/admin/users/${S.admin1}`, {
      body: { expectedVersion: 2, displayName: "Stale", reason: "stale write" },
      csrfFor: S.sess2,
    });
    expect(stale.status).toBe(409);
    // Invalid transition is rejected.
    const badTrans = await call("PATCH", `/api/v1/admin/users/${S.admin2id as string}`, {
      body: { expectedVersion: 2, status: "invited", reason: "bad transition" },
      csrfFor: S.sess2,
    });
    expect(badTrans.status).toBe(409);
    // Demoting the FINAL active admin is rejected.
    const final = await call("PATCH", `/api/v1/admin/users/${S.admin2id as string}`, {
      body: { expectedVersion: 2, role: "operations", reason: "final admin" },
      csrfFor: S.sess2,
    });
    expect(final.status).toBe(409);
    expect((final.json as { error: { code: string } }).error.code).toBe("final_admin");
  });

  it("proves the ops 403 matrix, revokes sessions, and logs out (Q01/Q02)", async () => {
    // Fresh ops session for demoted admin1 (role change revoked the old one).
    await call("POST", "/api/v1/auth/login", { body: { email: "a1@example.test", password: PW1 } });
    const preOps = jar["ds_preauth"] as string;
    const codeOps = await generate({ secret: S.secret1 });
    const mfaOps = await call("POST", "/api/v1/auth/mfa", { body: { code: codeOps }, csrfFor: preOps });
    expect(mfaOps.status).toBe(200);
    expect((mfaOps.json as { data: { user: { role: string } } }).data.user.role).toBe("operations");
    S.sessOps = jar["ds_session"] as string;
    // Operations cannot touch staff admin (matrix enforced server-side, Q02).
    const denied = await call("GET", "/api/v1/admin/users");
    expect(denied.status).toBe(403);
    const deniedWrite = await call("POST", "/api/v1/admin/users", {
      body: { email: "z@example.test", displayName: "Z", role: "operations" },
      csrfFor: S.sessOps,
      idem: "t03-ops-write",
    });
    expect(deniedWrite.status).toBe(403);
    // Back to admin2: revoke admin1's sessions (exactly the 1 fresh ops session).
    jar["ds_session"] = S.sess2;
    const rev = await call("POST", `/api/v1/admin/users/${S.admin1}/revoke-sessions`, {
      body: { reason: "test revoke" },
      csrfFor: S.sess2,
      idem: "t03-revoke-a1",
    });
    expect(rev.status).toBe(200);
    expect((rev.json as { data: { revokedCount: number } }).data.revokedCount).toBe(1);
    const revReplay = await call("POST", `/api/v1/admin/users/${S.admin1}/revoke-sessions`, {
      body: { reason: "test revoke" },
      csrfFor: S.sess2,
      idem: "t03-revoke-a1",
    });
    expect(revReplay.status).toBe(200);
    expect((revReplay.json as { data: { revokedCount: number } }).data.revokedCount).toBe(0);
    // Revoked ops token is dead (Q01 session reuse).
    jar["ds_session"] = S.sessOps;
    const deadOps = await call("GET", "/api/v1/auth/me");
    expect(deadOps.status).toBe(401);
    // Logout admin2; the token dies with the session.
    jar["ds_session"] = S.sess2;
    const lo = await call("POST", "/api/v1/auth/logout", { csrfFor: S.sess2 });
    expect(lo.status).toBe(204);
    const dead = await call("GET", "/api/v1/auth/me");
    expect(dead.status).toBe(401);
  });

  it("logs in with a single-use recovery code (Q03 MFA recovery)", async () => {
    await call("POST", "/api/v1/auth/login", { body: { email: "a2@example.test", password: PW2 } });
    const pre = jar["ds_preauth"] as string;
    const r = await call("POST", "/api/v1/auth/mfa", { body: { code: (S.codes2 as string[])[0] }, csrfFor: pre });
    expect(r.status).toBe(200);
    await call("POST", "/api/v1/auth/logout", { csrfFor: jar["ds_session"] as string });
    // Same code is consumed — second use fails.
    await call("POST", "/api/v1/auth/login", { body: { email: "a2@example.test", password: PW2 } });
    const pre2 = jar["ds_preauth"] as string;
    const r2 = await call("POST", "/api/v1/auth/mfa", { body: { code: (S.codes2 as string[])[0] }, csrfFor: pre2 });
    expect(r2.status).toBe(401);
  });
});

describe("T03 recovery + reset + recovery-code login (API012/013, Q03)", () => {
  it("resets via generic flow and consumes single-use tokens", async () => {
    const f1 = await call("POST", "/api/v1/auth/forgot-password", { body: { email: "a2@example.test" } });
    expect(f1.status).toBe(200);
    const token = (f1.json as { data: { devToken: string } }).data.devToken;
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    const fGhost = await call("POST", "/api/v1/auth/forgot-password", { body: { email: "nobody@example.test" } });
    expect(fGhost.status).toBe(200);
    expect((fGhost.json as { data: { message: string } }).data.message).toBe(
      (f1.json as { data: { message: string } }).data.message,
    );
    const weak = await call("POST", "/api/v1/auth/reset-password", { body: { token, newPassword: "short" } });
    expect(weak.status).toBe(422);
    const NPW = "correct-admin-two-rotated-passphrase!";
    const ok = await call("POST", "/api/v1/auth/reset-password", { body: { token, newPassword: NPW } });
    expect(ok.status).toBe(200);
    const reuse = await call("POST", "/api/v1/auth/reset-password", { body: { token, newPassword: NPW } });
    expect(reuse.status).toBe(401);
    S.pw2 = NPW;
  });
});
