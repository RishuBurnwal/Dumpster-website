// API router mounted from src/server.ts for /api/v1/* (before the TanStack handler).
// Pipeline per request: requestId → Origin (writes) → rate → body guard → session →
// permission/recent → service → envelope. Transport shape here; rules in services.
import {
  ApiError,
  CUSTOMER_COOKIE,
  ENCS_COOKIE,
  PREAUTH_COOKIE,
  SESSION_COOKIE,
  clearCookie,
  clientIp,
  created,
  csrfToken,
  noContent,
  ok,
  parseCookies,
  readJson,
  requestIdFrom,
  requireOrigin,
  sealCookie,
  sessionCookie,
  toErrorResponse,
  verifyCsrf,
} from "../http";
import { hit } from "../rateLimit";
import { getPool } from "../db";
import { IS_PROD } from "../env";
import { requireIdemKey } from "../identity/idempotency";
import { resolveSession, toActor, type Resolved } from "../identity/service";
import * as S from "../identity/service";
import * as C from "../customer/service";
import * as D from "../directory/service";
import * as L from "../leads/service";
import * as B from "../leads/bootstrap";

const STAFF_READ = { scope: "staff.read", limit: 120, window: 60 };
const STAFF_WRITE = { scope: "staff.write", limit: 30, window: 60 };

async function staffRate(
  pool: ReturnType<typeof getPool>,
  sessionId: number,
  kind: typeof STAFF_READ,
): Promise<void> {
  const v = await hit(pool, kind.scope, `session:${sessionId}`, kind.limit, kind.window);
  if (!v.allowed) {
    const e = new ApiError(429, "rate_limited", "Too many requests. Slow down.");
    (e as unknown as { retryAfterSec?: number }).retryAfterSec = v.retryAfterSec;
    throw e;
  }
}

function needCsrf(req: Request, rawToken: string): void {
  const given = req.headers.get("x-csrf-token") ?? "";
  if (!given || !verifyCsrf(given, rawToken)) {
    throw new ApiError(403, "forbidden_csrf", "Valid X-CSRF-Token is required.");
  }
}

function rawFrom(cookies: Record<string, string>, name: string): string | undefined {
  const v = cookies[name];
  return v && /^[0-9a-fA-F]{64}$/.test(v) ? v : undefined;
}

async function authn(
  req: Request,
  opts: { needMfa: boolean; allowPreauth?: boolean },
): Promise<{ resolved: Resolved; raw: string; isPreauth: boolean }> {
  const pool = getPool();
  const cookies = parseCookies(req);
  const sessionRaw = rawFrom(cookies, SESSION_COOKIE);
  const preauthRaw = rawFrom(cookies, PREAUTH_COOKIE);
  if (sessionRaw) {
    const resolved = await resolveSession(pool, sessionRaw, { needMfa: opts.needMfa }, cookies[ENCS_COOKIE]);
    return { resolved, raw: sessionRaw, isPreauth: !resolved.session.mfa_verified_at };
  }
  if (preauthRaw && opts.allowPreauth) {
    const resolved = await resolveSession(pool, preauthRaw, { needMfa: false }, cookies[ENCS_COOKIE]);
    return { resolved, raw: preauthRaw, isPreauth: true };
  }
  throw new ApiError(401, "unauthenticated", "Sign in again.");
}

export async function handleApi(req: Request): Promise<Response> {
  const requestId = requestIdFrom(req.headers);
  try {
    requireOrigin(req);
    const url = new URL(req.url);
    const path = url.pathname;
    const method = req.method.toUpperCase();
    const pool = getPool();
    const ctx = { ip: clientIp(req), requestId };

    // ---- FIRST ADMINISTRATOR ----
    // Creates the default administrator, but ONLY while none exists -- after that it refuses, so it
    // can never become a second way into the panel. Open (no session) because it exists precisely for
    // the moment before anyone can sign in.
    if (method === "POST" && path === "/api/v1/admin/bootstrap") {
      await hit(pool, "admin.bootstrap", `ip:${clientIp(req)}`, 20, 3600);
      const result = await B.bootstrapAdmin(pool);
      return ok(result, requestId);
    }

    if (method === "GET" && path === "/api/v1/session") {
      const cookies = parseCookies(req);
      const customerRaw = rawFrom(cookies, CUSTOMER_COOKIE);
      if (customerRaw) {
        try {
          const resolved = await C.resolveCustomerSession(pool, customerRaw, cookies[ENCS_COOKIE]);
          const name =
            resolved.customer.display_name ||
            resolved.customer.username ||
            resolved.customer.email;
          return ok(
            { kind: "customer", name, href: "/account", role: "customer" },
            requestId,
          );
        } catch {
          /* fall through to staff / guest */
        }
      }
      const staffRaw = rawFrom(cookies, SESSION_COOKIE);
      if (staffRaw) {
        try {
          const resolved = await resolveSession(pool, staffRaw, { needMfa: true }, cookies[ENCS_COOKIE]);
          return ok(
            {
              kind: "staff",
              name: resolved.user.display_name,
              href: "/admin",
              role: resolved.user.role,
            },
            requestId,
          );
        } catch {
          /* guest */
        }
      }
      return ok({ kind: "guest" }, requestId);
    }

    // ---- AUTH ----
    if (method === "POST" && path === "/api/v1/auth/login") {
      const body = await readJson<{ email?: unknown; password?: unknown }>(req, [
        "email",
        "password",
      ]);
      const r = await S.login(pool, body, ctx);
      // Two possible answers: hand off to the authenticator, or -- for an account with none enrolled
      // -- a finished sign-in. The caller reads `next` to know which it received.
      if (r.next === "done") {
        const res = ok({ next: r.next, user: r.user }, requestId);
        res.headers.append("Set-Cookie", sessionCookie(SESSION_COOKIE, r.sessionRaw, 12 * 3600));
        res.headers.append("Set-Cookie", sealCookie(r.sessionRaw, 12 * 3600));
        res.headers.set("x-csrf-token", r.csrf);
        return res;
      }
      const res = ok({ next: r.next }, requestId);
      res.headers.append(
        "Set-Cookie",
        sessionCookie(PREAUTH_COOKIE, r.preauthRaw, r.preauthMaxAge),
      );
      res.headers.append("Set-Cookie", sealCookie(r.preauthRaw, r.preauthMaxAge));
      return res;
    }
    if (method === "POST" && path === "/api/v1/auth/mfa") {
      // MFA completes ONLY on the short-lived preauth token (never on a full session).
      const preauthRaw = rawFrom(parseCookies(req), PREAUTH_COOKIE);
      if (!preauthRaw) throw new ApiError(401, "unauthenticated", "Sign in again.");
      needCsrf(req, preauthRaw);
      const body = await readJson<{ code?: unknown }>(req, ["code"]);
      const r = await S.verifyMfa(pool, preauthRaw, body.code, ctx, parseCookies(req)[ENCS_COOKIE]);
      const res = ok({ user: r.user }, requestId);
      res.headers.append("Set-Cookie", sessionCookie(SESSION_COOKIE, r.sessionRaw, 12 * 3600));
      res.headers.append("Set-Cookie", sealCookie(r.sessionRaw, 12 * 3600));
      res.headers.append("Set-Cookie", clearCookie(PREAUTH_COOKIE));
      res.headers.set("x-csrf-token", r.csrf); // body stays contract-exact; token travels in header
      return res;
    }
    if (method === "POST" && path === "/api/v1/auth/logout") {
      const { resolved, raw } = await authn(req, { needMfa: false, allowPreauth: true });
      if (raw) needCsrf(req, raw);
      await S.logout(pool, resolved, ctx);
      const res = noContent();
      res.headers.append("Set-Cookie", clearCookie(SESSION_COOKIE));
      res.headers.append("Set-Cookie", clearCookie(PREAUTH_COOKIE));
      res.headers.append("Set-Cookie", clearCookie(ENCS_COOKIE));
      return res;
    }
    if (method === "GET" && path === "/api/v1/auth/me") {
      const { resolved } = await authn(req, { needMfa: true });
      await staffRate(pool, resolved.session.id, STAFF_READ);
      return ok(S.me(toActor(resolved), resolved.user), requestId);
    }
    if (method === "PATCH" && path === "/api/v1/auth/profile") {
      const { resolved, raw } = await authn(req, { needMfa: true });
      needCsrf(req, raw);
      await staffRate(pool, resolved.session.id, STAFF_WRITE);
      const body = await readJson<{ username?: unknown; displayName?: unknown; email?: unknown }>(
        req,
        ["username", "displayName", "email"],
      );
      return ok(await S.updateOwnProfile(pool, toActor(resolved), body), requestId);
    }
    if (method === "POST" && path === "/api/v1/auth/forgot-password") {
      const body = await readJson<{ email?: unknown }>(req, ["email"]);
      return ok(await S.forgotPassword(pool, body, ctx), requestId);
    }
    if (method === "POST" && path === "/api/v1/auth/reset-password") {
      const body = await readJson<{ token?: unknown; newPassword?: unknown }>(req, [
        "token",
        "newPassword",
      ]);
      return ok(await S.resetPassword(pool, body, ctx), requestId);
    }
    if (method === "POST" && path === "/api/v1/auth/activate") {
      const body = await readJson<{
        token?: unknown;
        newPassword?: unknown;
        mfaEnrollmentProof?: unknown;
      }>(req, ["token", "newPassword", "mfaEnrollmentProof"]);
      return ok(await S.activate(pool, body, ctx), requestId);
    }
    if (method === "POST" && path === "/api/v1/auth/reauthenticate") {
      const { resolved, raw } = await authn(req, { needMfa: true });
      needCsrf(req, raw);
      await staffRate(pool, resolved.session.id, STAFF_WRITE);
      const body = await readJson<{ password?: unknown; code?: unknown }>(req, [
        "password",
        "code",
      ]);
      return ok(await S.reauthenticate(pool, resolved, body, ctx), requestId);
    }

    if (method === "POST" && path === "/api/v1/auth/change-password") {
      const { resolved, raw } = await authn(req, { needMfa: true });
      needCsrf(req, raw);
      await staffRate(pool, resolved.session.id, STAFF_WRITE);
      const body = await readJson<{ currentPassword?: unknown; newPassword?: unknown }>(req, [
        "currentPassword",
        "newPassword",
      ]);
      const r = await S.changePassword(pool, resolved, body, ctx);
      // The old session was revoked with every other one; the caller is handed the replacement so the
      // page they are on keeps working.
      const res = ok({ changed: true }, requestId);
      res.headers.append("Set-Cookie", sessionCookie(SESSION_COOKIE, r.sessionRaw, 12 * 3600));
      res.headers.append("Set-Cookie", sealCookie(r.sessionRaw, 12 * 3600));
      res.headers.set("x-csrf-token", r.csrf);
      return res;
    }

    // ---- STAFF ADMIN (users) ----
    if (path === "/api/v1/admin/users" && (method === "GET" || method === "POST")) {
      const { resolved, raw } = await authn(req, { needMfa: true });
      // CSRF defends against a forged state change, so it belongs on the write only. Demanding it on
      // the GET made the Users tab permanently dead: the client deliberately omits the header on GET,
      // and the token lives in a module variable that is null after any page reload.
      if (method === "POST") needCsrf(req, raw);
      const actor = toActor(resolved);
      if (method === "GET") {
        await staffRate(pool, resolved.session.id, STAFF_READ);
        const data = await S.listUsers(pool, actor, url.searchParams);
        return ok(data, requestId, { page: data.page, pageSize: data.pageSize, total: data.total });
      }
      await staffRate(pool, resolved.session.id, STAFF_WRITE);
      const idemKey = requireIdemKey(req.headers);
      const body = await readJson<{ email?: unknown; displayName?: unknown; role?: unknown }>(req, [
        "email",
        "displayName",
        "role",
      ]);
      const data = await S.inviteUser(pool, actor, body, idemKey, ctx);
      const res = created(
        {
          id: data.id,
          status: data.status,
          version: data.version,
          ...(data.devInvite ? { devInvite: data.devInvite } : {}),
        },
        requestId,
      );
      return res;
    }
    const userMatch = /^\/api\/v1\/admin\/users\/([1-9][0-9]*)(\/revoke-sessions)?$/.exec(path);
    if (userMatch) {
      const id = Number(userMatch[1]);
      const { resolved, raw } = await authn(req, { needMfa: true });
      needCsrf(req, raw);
      const actor = toActor(resolved);
      await staffRate(pool, resolved.session.id, STAFF_WRITE);
      if (method === "PATCH" && !userMatch[2]) {
        const body = await readJson<{
          expectedVersion?: unknown;
          displayName?: unknown;
          role?: unknown;
          status?: unknown;
          reason?: unknown;
        }>(req, ["expectedVersion", "displayName", "role", "status", "reason"]);
        return ok(await S.updateUser(pool, actor, id, body, ctx), requestId);
      }
      if (method === "POST" && userMatch[2]) {
        const idemKey = requireIdemKey(req.headers);
        const body = await readJson<{ reason?: unknown }>(req, ["reason"]);
        return ok(await S.revokeUserSessions(pool, actor, id, body, idemKey, ctx), requestId);
      }
    }

    // ---- CUSTOMER ACCOUNTS (optional; the guest quote flow needs none of this) ----
    if (method === "POST" && path === "/api/v1/customer/register") {
      const body = await readJson<{
        email?: unknown;
        password?: unknown;
        displayName?: unknown;
        preferredYard?: unknown;
        phone?: unknown;
        website?: unknown;
      }>(req, ["email", "password", "displayName", "preferredYard", "phone", "website"]);
      const r = await C.register(pool, body, ctx);
      const res = created({ customer: r.customer }, requestId);
      res.headers.append("Set-Cookie", sessionCookie(CUSTOMER_COOKIE, r.sessionRaw, r.maxAge));
      res.headers.append("Set-Cookie", sealCookie(r.sessionRaw, r.maxAge));
      // The CSRF token is an HMAC of the session token, so only the server can compute it. Issue it
      // here (as the staff MFA route does) or the client has nothing to echo on later writes.
      res.headers.set("x-csrf-token", csrfToken(r.sessionRaw));
      return res;
    }
    if (method === "POST" && path === "/api/v1/customer/login") {
      const body = await readJson<{ email?: unknown; password?: unknown }>(req, [
        "email",
        "password",
      ]);
      const r = await C.login(pool, body, ctx);
      const res = ok({ customer: r.customer }, requestId);
      res.headers.append("Set-Cookie", sessionCookie(CUSTOMER_COOKIE, r.sessionRaw, r.maxAge));
      res.headers.append("Set-Cookie", sealCookie(r.sessionRaw, r.maxAge));
      res.headers.set("x-csrf-token", csrfToken(r.sessionRaw));
      return res;
    }
    if (method === "POST" && path === "/api/v1/customer/logout") {
      const raw = rawFrom(parseCookies(req), CUSTOMER_COOKIE);
      // Idempotent: clearing an already-dead session must succeed so the client can drop its cookie.
      // still enforce CSRF when a token is presented, so a cross-site forced logout stays blocked.
      if (raw) needCsrf(req, raw);
      await C.logoutIfPresent(pool, raw);
      const res = noContent();
      res.headers.append("Set-Cookie", clearCookie(CUSTOMER_COOKIE));
      res.headers.append("Set-Cookie", clearCookie(ENCS_COOKIE));
      return res;
    }
    if (method === "GET" && path === "/api/v1/customer/me") {
      const raw = rawFrom(parseCookies(req), CUSTOMER_COOKIE);
      // No session is a guest, not a failure. A 401 here is what Chrome prints as a red error on
      // every page load (twice under React Strict Mode). Signed-in customers still get their record.
      if (!raw || !/^[0-9a-fA-F]{64}$/.test(raw)) {
        return ok({ customer: null }, requestId);
      }
      try {
        const resolved = await C.resolveCustomerSession(pool, raw, parseCookies(req)[ENCS_COOKIE]);
        const res = ok(C.me(resolved.customer), requestId);
        // Re-issue on the session handshake so a returning customer (cookie already set, module state
        // empty) still receives a usable CSRF token without having to log in again.
        res.headers.set("x-csrf-token", csrfToken(raw));
        return res;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          const res = ok({ customer: null }, requestId);
          res.headers.append("Set-Cookie", clearCookie(CUSTOMER_COOKIE));
          res.headers.append("Set-Cookie", clearCookie(ENCS_COOKIE));
          return res;
        }
        throw err;
      }
    }
    if (method === "PATCH" && path === "/api/v1/customer/me") {
      const raw = rawFrom(parseCookies(req), CUSTOMER_COOKIE);
      const resolved = await C.resolveCustomerSession(pool, raw, parseCookies(req)[ENCS_COOKIE]);
      if (raw) needCsrf(req, raw);
      const body = await readJson<{
        username?: unknown;
        displayName?: unknown;
        email?: unknown;
        phone?: unknown;
      }>(req, ["username", "displayName", "email", "phone"]);
      return ok(await C.updateOwnProfile(pool, resolved, body), requestId);
    }

    // ---- CUSTOMER ADDRESSES ----
    if (path === "/api/v1/customer/addresses") {
      const raw = rawFrom(parseCookies(req), CUSTOMER_COOKIE);
      const resolved = await C.resolveCustomerSession(pool, raw, parseCookies(req)[ENCS_COOKIE]);
      if (method === "GET") {
        return ok(await C.listAddresses(pool, resolved), requestId);
      }
      if (method === "POST") {
        if (raw) needCsrf(req, raw);
        const body = await readJson<Record<string, unknown>>(req, [
          "label",
          "line1",
          "line2",
          "city",
          "state",
          "postalCode",
          "isDefault",
        ]);
        return created(await C.createAddress(pool, resolved, body), requestId);
      }
    }
    const addrMatch = /^\/api\/v1\/customer\/addresses\/([1-9][0-9]*)$/.exec(path);
    if (addrMatch) {
      const raw = rawFrom(parseCookies(req), CUSTOMER_COOKIE);
      const resolved = await C.resolveCustomerSession(pool, raw, parseCookies(req)[ENCS_COOKIE]);
      const addrId = Number(addrMatch[1]);
      if (method === "PUT" || method === "PATCH") {
        if (raw) needCsrf(req, raw);
        const body = await readJson<Record<string, unknown>>(req, [
          "label",
          "line1",
          "line2",
          "city",
          "state",
          "postalCode",
          "isDefault",
        ]);
        return ok(await C.updateAddress(pool, resolved, addrId, body), requestId);
      }
      if (method === "DELETE") {
        if (raw) needCsrf(req, raw);
        await C.deleteAddress(pool, resolved, addrId);
        return noContent();
      }
    }

    // ---- PUBLIC DIRECTORY (no auth: this is the public search) ----
    // This laptop cannot open MySQL (BUG-022: port 3306 is firewalled and SSH forwarding is
    // prohibited). Development reads the same public directory endpoints from the live site so
    // search does not sit on a 5s timeout and then 500. Production still uses the local pool.
    if (
      !IS_PROD &&
      method === "GET" &&
      (path === "/api/v1/directory/search" ||
        path === "/api/v1/directory/locations" ||
        path === "/api/v1/directory/resolve" ||
        path === "/api/v1/directory/states" ||
        path === "/api/v1/directory/state")
    ) {
      const upstream = await fetch(
        `https://phpstack-1319127-6601440.cloudwaysapps.com${path}${url.search}`,
        { headers: { accept: "application/json" } },
      );
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: {
          "content-type": upstream.headers.get("content-type") ?? "application/json",
        },
      });
    }
    if (method === "GET" && path === "/api/v1/directory/states") {
      return ok({ states: await D.listStates(pool) }, requestId);
    }
    if (method === "GET" && path === "/api/v1/directory/state") {
      const slug = (url.searchParams.get("slug") ?? "").slice(0, 40);
      const state = await D.findState(pool, slug);
      if (!state) throw new ApiError(404, "not_found", "That state is not in the directory.");
      return ok({ state, cities: await D.listCities(pool, state.slug) }, requestId);
    }
    if (method === "GET" && path === "/api/v1/directory/search") {
      const q = (url.searchParams.get("q") ?? "").slice(0, 120);
      const size = url.searchParams.get("size") ?? "";
      // Only accept a size that is actually offered, so a junk value cannot silently match nothing.
      const yard = ["10", "15", "20", "30", "40"].includes(size) ? size : null;
      return ok(await D.search(pool, q, yard), requestId);
    }
    // Live suggestions for the search box. Answers "which PLACES match?", never "which companies",
    // so the dropdown can offer somewhere to search instead of naming a single business.
    if (method === "GET" && path === "/api/v1/directory/locations") {
      const q = (url.searchParams.get("q") ?? "").slice(0, 120);
      const rawLimit = Number(url.searchParams.get("limit") ?? "8");
      const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 20) : 8;
      return ok({ places: await D.suggestPlaces(pool, q, limit) }, requestId);
    }
    if (method === "GET" && path === "/api/v1/directory/resolve") {
      const q = (url.searchParams.get("q") ?? "").slice(0, 120);
      return ok({ place: await D.resolvePlace(pool, q) }, requestId);
    }

    // ---- QUOTE REQUESTS ----
    // Public: the quote form posts here. Open on purpose -- the whole point of the form is that a
    // visitor needs no account -- but rate limited, because an open write endpoint invites abuse.
    if (method === "POST" && path === "/api/v1/leads") {
      const body = await readJson<Record<string, unknown>>(req, [
        "zip",
        "project",
        "debris",
        "size",
        "timing",
        "date",
        "days",
        "name",
        "email",
        "phone",
        "contact",
        "notes",
        "company",
      ]);
      await hit(pool, "lead.create", `ip:${clientIp(req)}`, 10, 3600);
      const created = await L.createLead(pool, body);
      return ok(created, requestId);
    }

    // Admin: the queue the owner works through. Staff only, MFA required, same as the user admin.
    // `view=spam` returns the soft-deleted requests, which is what the Spam tab shows.
    if (path === "/api/v1/admin/leads" && method === "GET") {
      const { resolved } = await authn(req, { needMfa: true });
      await staffRate(pool, resolved.session.id, STAFF_READ);
      const view = url.searchParams.get("view") === "spam" ? "spam" : "active";
      return ok({ leads: await L.listLeads(pool, view) }, requestId);
    }

    const leadMatch = /^\/api\/v1\/admin\/leads\/(\d{1,20})$/.exec(path);
    if (leadMatch) {
      const id = Number(leadMatch[1]);
      if (method === "PATCH") {
        const { resolved, raw } = await authn(req, { needMfa: true });
        needCsrf(req, raw);
        await staffRate(pool, resolved.session.id, STAFF_WRITE);
        const body = await readJson<{
          status?: unknown;
          deleted?: unknown;
          contactName?: unknown;
          contactEmail?: unknown;
          contactPhone?: unknown;
        }>(req, ["status", "deleted", "contactName", "contactEmail", "contactPhone"]);

        // A single PATCH carries exactly one kind of change, so two rules can never race and leave
        // the row half-updated. Which one applies is decided by what the body actually contains.
        if (body.status !== undefined) {
          const changed = await L.updateLeadStatus(pool, id, body.status);
          if (!changed) throw new ApiError(404, "not_found", "Quote request not found.");
          return ok({ updated: true }, requestId);
        }
        if (body.deleted !== undefined) {
          const changed = await L.setLeadDeleted(pool, id, body.deleted);
          if (!changed) throw new ApiError(404, "not_found", "Quote request not found.");
          return ok({ updated: true }, requestId);
        }
        const changed = await L.updateLeadContact(pool, id, body);
        if (!changed) throw new ApiError(404, "not_found", "Quote request not found.");
        return ok({ updated: true }, requestId);
      }
      if (method === "GET") {
        const { resolved } = await authn(req, { needMfa: true });
        await staffRate(pool, resolved.session.id, STAFF_READ);
        return ok({ notes: await L.listLeadNotes(pool, id) }, requestId);
      }
    }

    // Notes are a write: CSRF applies, exactly as it does to a status change.
    const notesMatch = /^\/api\/v1\/admin\/leads\/(\d{1,20})\/notes$/.exec(path);
    if (notesMatch && method === "POST") {
      const { resolved, raw } = await authn(req, { needMfa: true });
      needCsrf(req, raw);
      await staffRate(pool, resolved.session.id, STAFF_WRITE);
      const body = await readJson<{ body?: unknown }>(req, ["body"]);
      const id = await L.addLeadNote(pool, Number(notesMatch[1]), resolved.user.id, body.body);
      return created({ id, notes: await L.listLeadNotes(pool, Number(notesMatch[1])) }, requestId);
    }
    const noteItem = /^\/api\/v1\/admin\/leads\/(\d{1,20})\/notes\/(\d{1,20})$/.exec(path);
    if (noteItem) {
      const leadId = Number(noteItem[1]);
      const noteId = Number(noteItem[2]);
      const { resolved, raw } = await authn(req, { needMfa: true });
      needCsrf(req, raw);
      await staffRate(pool, resolved.session.id, STAFF_WRITE);
      if (method === "PATCH") {
        const body = await readJson<{ body?: unknown }>(req, ["body"]);
        const changed = await L.updateLeadNote(pool, leadId, noteId, body.body);
        if (!changed) throw new ApiError(404, "not_found", "Comment not found.");
        return ok({ notes: await L.listLeadNotes(pool, leadId) }, requestId);
      }
      if (method === "DELETE") {
        const changed = await L.deleteLeadNote(pool, leadId, noteId);
        if (!changed) throw new ApiError(404, "not_found", "Comment not found.");
        return ok({ notes: await L.listLeadNotes(pool, leadId) }, requestId);
      }
    }

    const companyMatch = /^\/api\/v1\/directory\/companies\/([a-z0-9-]{1,160})$/.exec(path);
    if (method === "GET" && companyMatch) {
      const listing = await D.bySlug(pool, companyMatch[1]!);
      if (!listing) throw new ApiError(404, "not_found", "Company not found.");
      return ok({ listing }, requestId);
    }

    throw new ApiError(404, "not_found", "Unknown endpoint.");
  } catch (err) {
    const res = toErrorResponse(err, requestId);
    const retry = (err as { retryAfterSec?: number }).retryAfterSec;
    if (err instanceof ApiError && err.status === 429 && retry)
      res.headers.set("Retry-After", String(retry));
    return res;
  }
}
