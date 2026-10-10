// Browser-side client for the customer endpoints in src/server/api/router.ts.
//
// First real frontend -> API integration in this app; every other form is still a static demo.
// Conventions matched to the server's router pipeline:
//   * writes are same-origin (requireOrigin) and are sent as application/json
//   * the session travels in an httpOnly cookie, so we only ever set `credentials: "same-origin"`
//   * CSRF: the server HMACs the session token, so the client cannot compute the token. It is issued
//     once via the /me handshake (x-csrf-token header) and echoed on state-changing requests.
//   * errors are normalised into ApiError so callers never parse raw responses.

export type ApiErrorShape = { code: string; message: string; fields?: string; requestId?: string };

export class ApiClientError extends Error {
  code: string;
  status: number;
  fields?: string | undefined;
  requestId?: string | undefined;

  constructor(status: number, body: ApiErrorShape) {
    super(body.message || "Request failed.");
    this.name = "ApiClientError";
    this.code = body.code;
    this.status = status;
    this.fields = body.fields;
    this.requestId = body.requestId;
  }
}

// Sent on every state-changing request. The server compares it against an HMAC of the session token,
// which only the server can compute, so this is a real CSRF defence rather than a client secret.
let csrfToken: string | null = null;

export function getCsrfToken(): string | null {
  return csrfToken;
}

/** The server returns a fresh CSRF token in this header; capture it whenever it appears. */
function captureCsrf(res: Response): void {
  const t = res.headers.get("x-csrf-token");
  if (t) csrfToken = t;
}

async function request<T>(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (csrfToken) headers["x-csrf-token"] = csrfToken;

  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers,
      credentials: "same-origin",
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    // Network/offline: surface it the same way as a server error so the UI has one path.
    throw new ApiClientError(0, { code: "network_error", message: "Could not reach the server." });
  }

  captureCsrf(res);

  if (res.status === 204) return undefined as T;

  const text = await res.text();
  let parsed: unknown = undefined;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = undefined;
    }
  }

  if (!res.ok) {
    const errBody = (parsed as { error?: ApiErrorShape } | undefined)?.error;
    throw new ApiClientError(
      res.status,
      errBody ?? { code: "unknown_error", message: `Request failed (${res.status}).` },
    );
  }
  // Successful bodies are wrapped as { data, meta: { requestId } } by the router's ok()/created()
  // helpers. Callers only care about the payload, so unwrap it here rather than at every call site.
  return (parsed as { data?: T } | undefined)?.data as T;
}

// ---- shapes mirrored from src/server/customer/service.ts -------------------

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

/** Address fields the API accepts (without id/isDefault bookkeeping). */
export type AddressInput = {
  label?: string | null;
  line1: string;
  line2?: string | null;
  city: string;
  state: string;
  postalCode: string;
  isDefault?: boolean;
};

// ---- endpoints ------------------------------------------------------------

export type RegisterPayload = {
  email: string;
  password: string;
  displayName?: string;
  preferredYard?: string;
  phone?: string;
  website?: string;
};

export const customerApi = {
  register: (payload: RegisterPayload) =>
    request<{ customer: PublicCustomer }>("POST", "/api/v1/customer/register", {
      email: payload.email,
      password: payload.password,
      ...(payload.displayName ? { displayName: payload.displayName } : {}),
      ...(payload.preferredYard ? { preferredYard: Number(payload.preferredYard) } : {}),
      ...(payload.phone ? { phone: payload.phone } : {}),
      ...(payload.website ? { website: payload.website } : {}),
    }),

  login: (email: string, password: string) =>
    request<{ customer: PublicCustomer }>("POST", "/api/v1/customer/login", { email, password }),

  logout: () => request<void>("POST", "/api/v1/customer/logout"),

  me: () => request<{ customer: PublicCustomer | null }>("GET", "/api/v1/customer/me"),

  updateProfile: (input: {
    username?: string | null;
    displayName?: string | null;
    email?: string;
    phone?: string | null;
  }) => request<{ customer: PublicCustomer }>("PATCH", "/api/v1/customer/me", input),

  listAddresses: () => request<{ addresses: PublicAddress[] }>("GET", "/api/v1/customer/addresses"),

  createAddress: (a: AddressInput) =>
    request<PublicAddress>("POST", "/api/v1/customer/addresses", a),

  updateAddress: (id: number, a: AddressInput) =>
    request<PublicAddress>("PUT", `/api/v1/customer/addresses/${id}`, a),

  deleteAddress: (id: number) => request<void>("DELETE", `/api/v1/customer/addresses/${id}`),
};
