// Fixed RBAC matrix (SOP: roles are fixed code values — no runtime role designer).
// Default-deny: every request needs an explicit grant checked server-side (service layer).
// T03 enforces: user.*, audit.read. Later tickets enforce their groups as they land.

export const ROLES = ["operations", "editor", "admin"] as const;
export type Role = (typeof ROLES)[number];

export const ALL_PERMISSIONS = [
  "lead.read",
  "lead.update",
  "handoff.prepare",
  "handoff.release",
  "quote.create",
  "company.read",
  "company.update",
  "company.publish",
  "company.participation",
  "import.stage",
  "import.apply",
  "content.read",
  "content.write",
  "content.publish",
  "media.read",
  "media.write",
  "media.delete",
  "inquiry.read",
  "inquiry.triage",
  "inquiry.privacy",
  "report.read",
  "export.request",
  "user.read",
  "user.invite",
  "user.update",
  "user.revoke",
  "audit.read",
  "setting.read",
  "setting.update",
  "gate.approve",
  "job.read",
  "job.retry",
  "redirect.read",
  "redirect.write",
] as const;
export type Permission = (typeof ALL_PERMISSIONS)[number];

const ROLE_PERMS: Record<Role, readonly Permission[] | "*"> = {
  // Operations: lead queue + handoff prep + quotes + non-privacy triage + reports.
  // No user/setting/export/privacy/job access; no release/publish/apply.
  operations: [
    "lead.read",
    "lead.update",
    "handoff.prepare",
    "quote.create",
    "inquiry.read",
    "inquiry.triage",
    "report.read",
  ],
  // Editor: drafts only (listings/content/media/import staging). No leads, no inquiries,
  // no publish/apply/release/export, contact data never visible.
  editor: [
    "company.read",
    "company.update",
    "import.stage",
    "content.read",
    "content.write",
    "media.read",
    "media.write",
  ],
  // Admin: everything (sensitive actions additionally need 5-min reauth — service layer).
  admin: "*",
};

export function permissionsFor(role: Role): Permission[] {
  const p = ROLE_PERMS[role];
  return p === "*" ? [...ALL_PERMISSIONS] : [...p];
}

export function can(role: Role, permission: Permission): boolean {
  const p = ROLE_PERMS[role];
  return p === "*" || (p as readonly Permission[]).includes(permission);
}

// Staff lifecycle (SOP §M T6R7): invited→active→disabled; disabled→active (keeps MFA).
// MFA enrollment required before first activation (invite flow). Final active admin protected.
export const STAFF_TRANSITIONS: Record<string, readonly string[]> = {
  invited: ["active"],
  active: ["disabled"],
  disabled: ["active"],
};

export function staffTransitionAllowed(from: string, to: string): boolean {
  return STAFF_TRANSITIONS[from]?.includes(to) ?? false;
}
