// Quote request rules (server-only).
//
// The browser validates to help the visitor; this validates because the browser cannot be trusted. A
// request that arrives without a name, or with a ZIP we do not cover, is refused here with a message
// the form can show.
import { ApiError } from "../http";
import type { PoolLike } from "../identity/service";
import * as R from "./repository";

export type { StoredLeadRow } from "./repository";

/** A refused request, reported to the visitor with the reason. */
const refuse = (code: string, message: string) => new ApiError(400, code, message);

const EMAIL = /^\S+@\S+\.\S+$/;
const TIMINGS = new Set(["asap", "date", "flexible"]);
const CONTACTS = new Set(["email", "phone", "either"]);
/**
 * The values the form's dropdowns offer for project and debris.
 *
 * These were never checked here. The form's own validation stopped a visitor from continuing without
 * a choice, but nothing stopped a request that skipped the form -- and such a request stored an empty
 * project and debris, which is a lead nobody can quote. A "not sure" answer is fine; a missing answer
 * is not the same thing and must not silently become one.
 */
const PROJECTS = new Set(["cleanout", "construction", "yard", "other"]);
const DEBRIS = new Set(["household", "construction", "yard", "mixed"]);

/** Trim a value to a string, or "" when it is not one. */
function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export type LeadInput = {
  zip: string;
  project: string;
  debris: string;
  size: string;
  timing: string;
  date: string;
  days: string;
  name: string;
  email: string;
  phone: string;
  contact: string;
  notes: string;
  company: string;
};

/**
 * Validate and store a quote request.
 *
 * The visitor may give an email OR a phone number -- requiring both would lose the people who only
 * want a call back, which is most of them -- but at least one is required, because a request nobody
 * can answer is not a request.
 */
export async function createLead(
  db: PoolLike,
  raw: Record<string, unknown>,
): Promise<{ reference: string }> {
  const input: LeadInput = {
    zip: text(raw["zip"], 5),
    project: text(raw["project"], 32),
    debris: text(raw["debris"], 32),
    size: text(raw["size"], 8),
    timing: text(raw["timing"], 16) || "flexible",
    date: text(raw["date"], 10),
    days: text(raw["days"], 4),
    name: text(raw["name"], 120),
    email: text(raw["email"], 254),
    phone: text(raw["phone"], 40),
    contact: text(raw["contact"], 16) || "email",
    notes: text(raw["notes"], 2000),
    company: text(raw["company"], 200),
  };

  if (!/^\d{5}$/.test(input.zip)) {
    throw refuse("invalid_zip", "Enter a valid 5-digit ZIP code.");
  }
  if (!input.name) throw refuse("missing_name", "Enter your name.");
  if (!input.project) throw refuse("missing_project", "Choose a project type.");
  if (!PROJECTS.has(input.project)) {
    throw refuse("invalid_project", "Choose a valid project type.");
  }
  if (!input.debris) throw refuse("missing_debris", "Choose a debris type.");
  if (!DEBRIS.has(input.debris)) {
    throw refuse("invalid_debris", "Choose a valid debris type.");
  }
  if (!input.email && !input.phone) {
    throw refuse("missing_contact", "Enter at least an email address or phone number.");
  }
  if (input.email && !EMAIL.test(input.email)) {
    throw refuse("invalid_email", "Enter a valid email address.");
  }
  if (!TIMINGS.has(input.timing)) {
    throw refuse("invalid_timing", "Choose a valid timing.");
  }
  if (input.timing === "date" && !input.date) {
    throw refuse("missing_date", "Choose a preferred date.");
  }
  // A back-dated request is meaningless: the earliest sensible day is today. The picker blocks this
  // in the UI, and this blocks it again for anything that did not come through the UI.
  if (input.timing === "date" && input.date < new Date().toISOString().slice(0, 10)) {
    throw refuse("past_date", "Choose today or a later date.");
  }
  if (!CONTACTS.has(input.contact)) input.contact = "either";

  const stored = await R.insertLead(db, {
    zip: input.zip,
    project: input.project,
    debris: input.debris,
    size: input.size,
    timing: input.timing,
    date: input.date,
    days: input.days,
    name: input.name,
    email: input.email,
    phone: input.phone,
    contact: input.contact,
    notes: input.notes,
    companySlug: input.company,
  });

  // A ZIP that exists but sits in no market has nowhere to be routed. Say so plainly rather than
  // leaving the visitor believing a request was placed.
  if (!stored) {
    throw refuse("no_market", "We are not taking requests in that area yet.");
  }
  try {
    const { sendQuoteEmails } = await import("../mail");
    await sendQuoteEmails({
      reference: stored.reference,
      name: input.name,
      email: input.email,
      phone: input.phone,
      zip: input.zip,
      project: input.project,
      debris: input.debris,
      size: input.size,
      timing: input.timing,
      date: input.date,
      days: input.days,
      contact: input.contact,
      company: input.company,
      notes: input.notes,
    });
  } catch (err) {
    console.error("[mail] quote email failed", err);
  }
  return { reference: stored.reference };
}

export async function listLeads(
  db: PoolLike,
  view: "active" | "spam" = "active",
): Promise<R.StoredLeadRow[]> {
  return R.listLeads(db, 200, view);
}

export async function findLead(db: PoolLike, reference: string): Promise<R.StoredLeadRow | null> {
  return R.findLeadByRef(db, reference);
}

/**
 * Statuses a request may move to, mirroring the column's CHECK constraint.
 *
 * All ten remain valid on a stored row -- the CHECK still names them, and rows already carrying one
 * must keep working. But the owner asked for a short, plain list, so the dropdown offers the six that
 * carry distinct meaning in this business and the rest stay available to the data, not to the menu:
 *   New = new, Pending = reviewing, Quoted = quoted,
 *   Completed = won, Cancelled = withdrawn, Spam = spam.
 */
const STATUSES = new Set([
  "new",
  "reviewing",
  "qualified",
  "handoff_pending",
  "handed_off",
  "quoted",
  "won",
  "closed",
  "spam",
  "withdrawn",
]);

/** The statuses the admin dropdown offers, in the order the work flows. */
export const OFFERED_STATUSES = ["new", "reviewing", "quoted", "won", "withdrawn", "spam"] as const;

export async function updateLeadStatus(
  db: PoolLike,
  id: number,
  status: unknown,
): Promise<boolean> {
  const value = text(status, 32);
  if (!STATUSES.has(value)) throw refuse("invalid_status", "Unknown status.");
  return R.setLeadStatus(db, id, value);
}

/** Move a request to the Spam tab, or bring it back. A delete here never destroys the row. */
export async function setLeadDeleted(db: PoolLike, id: number, deleted: unknown): Promise<boolean> {
  if (typeof deleted !== "boolean") throw refuse("invalid_body", "deleted must be true or false.");
  return R.setLeadDeleted(db, id, deleted);
}

/**
 * Correct the visitor's contact details.
 *
 * Only these three fields. The ZIP, project, debris and size decide which companies the request was
 * matched against; changing them after the fact would make the stored match a lie.
 */
export async function updateLeadContact(
  db: PoolLike,
  id: number,
  body: { contactName?: unknown; contactEmail?: unknown; contactPhone?: unknown },
): Promise<boolean> {
  const contact: {
    contactName?: string | null;
    contactEmail?: string | null;
    contactPhone?: string | null;
  } = {};
  if (body.contactName !== undefined) {
    contact.contactName = body.contactName === null ? null : text(body.contactName, 120);
  }
  if (body.contactEmail !== undefined) {
    contact.contactEmail = body.contactEmail === null ? null : text(body.contactEmail, 200);
  }
  if (body.contactPhone !== undefined) {
    contact.contactPhone = body.contactPhone === null ? null : text(body.contactPhone, 40);
  }
  if (Object.keys(contact).length === 0) {
    throw refuse("invalid_body", "Give at least one of name, email or phone.");
  }
  // A request the visitor can be contacted about must keep at least one way to reach them.
  if (
    contact.contactName !== undefined &&
    contact.contactEmail === undefined &&
    contact.contactPhone === undefined
  ) {
    throw refuse("invalid_body", "Name cannot be changed on its own.");
  }
  return R.updateLeadContact(db, id, contact);
}

export async function listLeadNotes(db: PoolLike, leadId: number) {
  return R.listLeadNotes(db, leadId);
}

/** Add a note. An empty note is not a note, so it is refused rather than stored. */
export async function addLeadNote(
  db: PoolLike,
  leadId: number,
  authorId: number | null,
  body: unknown,
): Promise<number> {
  const value = text(body, 2000).trim();
  if (value.length === 0) throw refuse("invalid_body", "Write something before saving the note.");
  return R.addLeadNote(db, leadId, authorId, value);
}

export async function updateLeadNote(
  db: PoolLike,
  leadId: number,
  noteId: number,
  body: unknown,
): Promise<boolean> {
  const value = text(body, 2000).trim();
  if (value.length === 0) throw refuse("invalid_body", "Write something before saving the note.");
  return R.updateLeadNote(db, leadId, noteId, value);
}

export async function deleteLeadNote(
  db: PoolLike,
  leadId: number,
  noteId: number,
): Promise<boolean> {
  return R.deleteLeadNote(db, leadId, noteId);
}
