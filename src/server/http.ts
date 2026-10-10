// HTTP transport helpers: envelopes, errors, cookies, CSRF, Origin, body guard.
// Controllers validate transport shape here; services enforce rules (SOP section N).
import crypto from "node:crypto";
import { APP_MASTER_KEY, IS_PROD } from "./env";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export function requestIdFrom(headers: Headers): string {
  const given = headers.get("x-request-id") ?? "";
  if (/^[A-Za-z0-9_-]{1,64}$/.test(given)) return given;
  return crypto.randomBytes(16).toString("hex");
}

/**
 * Every API response passes through here.
 *
 * Nothing under /api is cacheable: the replies are per-session (who am I, my quote requests) and a
 * shared cache that reuses one visitor's answer for another is a data leak, not a slow page. The
 * fronting proxy (nginx) caches by default when a response says nothing, which is exactly what it did
 * -- a stale `{"error":"unauthenticated"}` was still being served with `Age: 912`. `Vary: Cookie`
 * makes the response key depend on the session even if a cache ignores `no-store`.
 */
function apiHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  headers.set("cache-control", "no-store, no-cache, must-revalidate, private");
  headers.set("pragma", "no-cache");
  headers.set("vary", "Cookie, Origin");
  return headers;
}

export function ok(data: unknown, requestId: string, meta?: Record<string, unknown>): Response {
  return Response.json(
    { data, meta: { requestId, ...meta } },
    { status: 200, headers: apiHeaders({ "content-type": "application/json" }) },
  );
}

export function created(data: unknown, requestId: string): Response {
  return Response.json(
    { data, meta: { requestId } },
    { status: 201, headers: apiHeaders({ "content-type": "application/json" }) },
  );
}

export function noContent(): Response {
  return new Response(null, { status: 204, headers: apiHeaders() });
}

export function toErrorResponse(err: unknown, requestId: string): Response {
  if (err instanceof ApiError) {
    const body: Record<string, unknown> = {
      error: {
        code: err.code,
        message: err.message,
        requestId,
      },
    };
    if (err.fields) (body["error"] as Record<string, unknown>)["fields"] = err.fields;
    return Response.json(body, {
      status: err.status,
      headers: apiHeaders({ "content-type": "application/json" }),
    });
  }
  // Never leak internals: generic 500, real error goes to server log only.
  console.error(`[${requestId}]`, err);
  return Response.json(
    { error: { code: "internal", message: "Something went wrong.", requestId } },
    { status: 500, headers: apiHeaders({ "content-type": "application/json" }) },
  );
}

// ---- body guard: 32 KiB max, JSON only, allowlisted fields, no coercion ----
export async function readJson<T extends Record<string, unknown>>(
  req: Request,
  allowed: readonly string[],
  opts?: { maxBytes?: number },
): Promise<T> {
  const ctype = req.headers.get("content-type") ?? "";
  if (!ctype.includes("application/json")) {
    throw new ApiError(415, "unsupported_media_type", "Content-Type must be application/json.");
  }
  const text = await req.text();
  if (Buffer.byteLength(text, "utf8") > (opts?.maxBytes ?? 32 * 1024)) {
    throw new ApiError(413, "payload_too_large", "JSON body exceeds 32 KiB.");
  }
  let parsed: unknown;
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    throw new ApiError(400, "malformed_json", "Request body is not valid JSON.");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new ApiError(400, "malformed_json", "Request body must be a JSON object.");
  }
  const unknown = Object.keys(parsed).filter((k) => !allowed.includes(k));
  if (unknown.length > 0) {
    throw new ApiError(422, "unknown_fields", `Unknown fields: ${unknown.join(", ")}.`, {
      fields: unknown.join(","),
    });
  }
  return parsed as T;
}

// ---- cookies ----
export function parseCookies(req: Request): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function sessionCookie(name: string, value: string, maxAgeSec: number): string {
  // Secure only in production so plain-http localhost dev keeps working.
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${IS_PROD ? "; Secure" : ""}`;
}

export function clearCookie(name: string): string {
  return `${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${IS_PROD ? "; Secure" : ""}`;
}

export const SESSION_COOKIE = "ds_session";
export const PREAUTH_COOKIE = "ds_preauth";
// Customer sessions use a separate cookie so a customer login can never be mistaken for a staff
// session (staff additionally require MFA; customers do not).
export const CUSTOMER_COOKIE = "ds_customer";

// ---- CSRF: HMAC-bound to the session/preauth token id (no storage, no new columns) ----
export function csrfToken(sessionTokenId: string): string {
  return crypto.createHmac("sha256", APP_MASTER_KEY).update(`csrf:${sessionTokenId}`).digest("hex");
}

export function verifyCsrf(provided: string, sessionTokenId: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(csrfToken(sessionTokenId), "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---- Origin check on all state-changing staff endpoints ----
/**
 * The origin the browser used, as the browser saw it.
 *
 * Behind a reverse proxy -- which is how this is deployed -- the request that reaches the app has an
 * internal address (`http://127.0.0.1:PORT`), because the proxy terminates TLS and forwards onward.
 * Comparing the browser's Origin against THAT address rejects every single write, which is exactly
 * what was happening: sign-in, registration and quote submission were all dead in production.
 *
 * `x-forwarded-host` and `x-forwarded-proto` are the proxy's record of the original request, so they
 * are preferred when present. When they are absent (local development, or a direct hit) the request's
 * own URL is correct and is used as-is.
 */
function browserOrigin(req: Request): string {
  let url: URL;
  try {
    url = new URL(req.url);
  } catch {
    throw new ApiError(400, "bad_request", "Unparseable request URL.");
  }
  const forwardedHost = (req.headers.get("x-forwarded-host") ?? "").split(",")[0]?.trim();
  const forwardedProto = (req.headers.get("x-forwarded-proto") ?? "").split(",")[0]?.trim();
  const host = forwardedHost || url.host;
  const proto = forwardedProto || url.protocol.replace(":", "");
  return `${proto}://${host}`;
}

export function requireOrigin(req: Request): void {
  if (req.method === "GET" || req.method === "HEAD") return;
  const origin = req.headers.get("origin") ?? "";
  if (!origin) throw new ApiError(403, "forbidden_origin", "Origin header is required.");
  if (origin !== browserOrigin(req)) {
    throw new ApiError(403, "forbidden_origin", "Origin does not match this application.");
  }
}

export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for") ?? "";
  return fwd.split(",")[0]?.trim() || "unknown";
}
