// Browser-side client for the staff (admin) endpoints in src/server/api/router.ts.
//
// Staff auth is a different world from the customer one: sessions are httpOnly cookies, every write
// carries a CSRF header the server issues, and the account may or may not have an authenticator.
// Login therefore has two outcomes -- "hand off to MFA" or "you are in" -- and both are handled here
// rather than assumed.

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

// The server HMACs the session token to produce this, so the client cannot compute it; it is captured
// from the login response and echoed on writes. That makes it a real CSRF defence, not a client secret.
let csrfToken: string | null = null;

export function getCsrfToken(): string | null {
  return csrfToken;
}

function captureCsrf(res: Response): void {
  const t = res.headers.get("x-csrf-token");
  if (t) csrfToken = t;
}

async function request<T>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (csrfToken && method !== "GET") headers["x-csrf-token"] = csrfToken;

  const res = await fetch(path, {
    method,
    credentials: "same-origin",
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  captureCsrf(res);

  const text = await res.text();
  const parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  if (!res.ok) {
    const err = (parsed["error"] as ApiErrorShape | undefined) ?? {
      code: "unknown",
      message: `Request failed (${res.status}).`,
    };
    throw new ApiClientError(res.status, err);
  }
  // The server wraps every success in {data, meta}. The helpers below are typed with the inner shape,
  // so the envelope is unwrapped here -- once -- rather than at each call site.
  return (parsed["data"] ?? parsed) as T;
}

// ---- auth ----

export type StaffUser = { id: string; displayName: string; role: string; username?: string | null; email?: string };

export type LoginOutcome = { next: "mfa" } | { next: "done"; user: StaffUser };

export async function staffLogin(email: string, password: string): Promise<LoginOutcome> {
  return request<LoginOutcome>("POST", "/api/v1/auth/login", { email, password });
}

export async function staffMfa(code: string): Promise<{ user: StaffUser }> {
  return request<{ user: StaffUser }>("POST", "/api/v1/auth/mfa", { code });
}

export async function staffMe(): Promise<{ user: StaffUser }> {
  const data = await request<StaffUser & { user?: StaffUser }>("GET", "/api/v1/auth/me");
  return { user: data.user ?? data };
}

/**
 * Change the signed-in user's own password.
 *
 * The server revokes every session on success -- including this one -- and hands back a replacement,
 * which is captured here. Without that, changing the password would silently sign the caller out.
 */
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await request("POST", "/api/v1/auth/change-password", { currentPassword, newPassword });
}

export async function staffLogout(): Promise<void> {
  await request<unknown>("POST", "/api/v1/auth/logout");
  csrfToken = null;
}

/** Create the first administrator. Refuses once one already exists. */
export async function bootstrapAdmin(): Promise<
  { created: true; email: string; password: string } | { created: false; reason: string }
> {
  return request("POST", "/api/v1/admin/bootstrap");
}

// ---- quote requests ----

/** One stored request, shaped exactly as the server returns it. */
export type Lead = {
  id: number;
  reference: string;
  zip: string;
  city: string | null;
  stateCode: string | null;
  stateName: string | null;
  projectCode: string;
  debrisCode: string;
  sizeCode: string | null;
  timing: string;
  requestedDate: string | null;
  rentalDays: number | null;
  status: string;
  createdAt: string;
  companyName: string | null;
  companySlug: string | null;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  preferredContact: string | null;
  notes: string | null;
};

export async function updateStaffProfile(input: {
  username?: string | null;
  displayName?: string;
  email?: string;
}): Promise<{ user: StaffUser }> {
  return request<{ user: StaffUser }>("PATCH", "/api/v1/auth/profile", input);
}

export async function listLeads(view: "active" | "spam" = "active"): Promise<{ leads: Lead[] }> {
  const path = view === "spam" ? "/api/v1/admin/leads?view=spam" : "/api/v1/admin/leads";
  return request<{ leads: Lead[] }>("GET", path);
}

export async function setLeadStatus(id: number, status: string): Promise<void> {
  await request("PATCH", `/api/v1/admin/leads/${id}`, { status });
}

/** Move a request to the Spam tab, or bring it back. Nothing is destroyed either way. */
export async function setLeadDeleted(id: number, deleted: boolean): Promise<void> {
  await request("PATCH", `/api/v1/admin/leads/${id}`, { deleted });
}

export async function updateLeadContact(
  id: number,
  contact: {
    contactName?: string | null;
    contactEmail?: string | null;
    contactPhone?: string | null;
  },
): Promise<void> {
  await request("PATCH", `/api/v1/admin/leads/${id}`, contact);
}

export type LeadNote = {
  id: number;
  body: string;
  authorId: number | null;
  createdAt: string;
};

export async function listLeadNotes(id: number): Promise<{ notes: LeadNote[] }> {
  return request<{ notes: LeadNote[] }>("GET", `/api/v1/admin/leads/${id}`);
}

export async function addLeadNote(id: number, body: string): Promise<{ notes: LeadNote[] }> {
  return request<{ notes: LeadNote[] }>("POST", `/api/v1/admin/leads/${id}/notes`, { body });
}

export async function updateLeadNote(
  leadId: number,
  noteId: number,
  body: string,
): Promise<{ notes: LeadNote[] }> {
  return request<{ notes: LeadNote[] }>("PATCH", `/api/v1/admin/leads/${leadId}/notes/${noteId}`, {
    body,
  });
}

export async function deleteLeadNote(leadId: number, noteId: number): Promise<{ notes: LeadNote[] }> {
  return request<{ notes: LeadNote[] }>("DELETE", `/api/v1/admin/leads/${leadId}/notes/${noteId}`);
}

// ---- staff users ----

export type StaffUserRow = {
  id: string;
  email: string;
  displayName: string;
  role: string;
  status: string;
};

export async function listStaffUsers(): Promise<{ users: StaffUserRow[] }> {
  return request<{ users: StaffUserRow[] }>("GET", "/api/v1/admin/users");
}

export async function createStaffUser(input: {
  email: string;
  displayName: string;
  role: string;
}): Promise<unknown> {
  return request("POST", "/api/v1/admin/users", input);
}
