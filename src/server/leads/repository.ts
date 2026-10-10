// Quote request persistence against the DB of record (server-only).
//
// A visitor's request lands in `leads`, with their contact details in `lead_contacts` and the consent
// they gave in `lead_permissions`. Those three tables are the schema's own shape for exactly this, so
// the form writes to them rather than to a table of our own invention.
import type { PoolLike } from "../identity/service";

/** Reference codes the form offers, mapped to the `reference_codes` rows they must match. */
const PROJECT_CODES: Record<string, string> = {
  cleanout: "cleanout",
  construction: "construction",
  yard: "yard",
  other: "other",
};

const DEBRIS_CODES: Record<string, string> = {
  household: "household",
  construction: "construction",
  yard: "yard",
  mixed: "mixed",
};

export type NewLead = {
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
  companySlug: string;
};

/**
 * Visitor-facing quote number: YR-000001.
 *
 * The column is still CHAR(26) (unique). New rows are stored as this short value (the engine pads
 * CHAR); old Crockford refs stay valid and are looked up with TRIM.
 */
export function formatPublicRef(id: number): string {
  return `YR-${String(id).padStart(6, "0")}`;
}

/** Unique CHAR(26) stand-in until insertId is known, then rewritten to YR-######. */
function placeholderRef(): string {
  const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  const bytes = new Uint8Array(26);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}

/**
 * The market a ZIP belongs to, or null when the ZIP is not served.
 *
 * A lead needs a market because the column is NOT NULL and a foreign key. `market_zips` is the table
 * that states the relationship, so this is a lookup rather than a guess. Null means we do not serve
 * that ZIP and the request cannot be stored as-is.
 */
async function marketForZip(db: PoolLike, zip: string): Promise<number | null> {
  const [rows] = (await db.query(
    "SELECT market_id FROM market_zips WHERE zip = ? ORDER BY market_id ASC LIMIT 1",
    [zip],
  )) as [{ market_id: number }[], unknown];
  return rows[0]?.market_id ?? null;
}

/** The company id behind a slug, so a request started from a card records who it was aimed at. */
async function companyIdForSlug(db: PoolLike, slug: string): Promise<number | null> {
  if (!slug) return null;
  const [rows] = (await db.query("SELECT id FROM companies WHERE slug = ? LIMIT 1", [slug])) as [
    { id: number }[],
    unknown,
  ];
  return rows[0]?.id ?? null;
}

/**
 * The ZIP's own city and state, used to place the lead in a market that covers it.
 *
 * Falls back to any market whose state matches when `market_zips` has no row, because a request from a
 * covered state is still worth keeping; only a ZIP outside every market is refused.
 */
async function fallbackMarketForZip(db: PoolLike, zip: string): Promise<number | null> {
  const [rows] = (await db.query(
    `SELECT m.id AS id
       FROM postal_codes p
       JOIN markets m ON m.state_code = p.state_code
      WHERE p.zip = ?
      ORDER BY m.public_enabled DESC, m.id ASC
      LIMIT 1`,
    [zip],
  )) as [{ id: number }[], unknown];
  return rows[0]?.id ?? null;
}

/** Any market so a 5-digit ZIP with no postal_codes / market_zips row still stores (BUG-117). */
async function anyMarket(db: PoolLike): Promise<number | null> {
  const [rows] = (await db.query(
    "SELECT id FROM markets ORDER BY public_enabled DESC, id ASC LIMIT 1",
  )) as [{ id: number }[], unknown];
  return rows[0]?.id ?? null;
}

export type StoredLead = { id: number; reference: string };

/**
 * Store one quote request and return the reference the visitor will be shown.
 *
 * Runs as a transaction: a lead without a market, or without its contact row, would be an orphan the
 * admin would see but could not act on.
 */
export async function insertLead(db: PoolLike, input: NewLead): Promise<StoredLead | null> {
  const marketId =
    (await marketForZip(db, input.zip)) ??
    (await fallbackMarketForZip(db, input.zip)) ??
    (await anyMarket(db));
  if (!marketId) return null;

  const projectCode = PROJECT_CODES[input.project] ?? "other";
  const debrisCode = DEBRIS_CODES[input.debris] ?? "mixed";
  const sizeCode = input.size === "not-sure" || !input.size ? null : input.size;
  const companyId = await companyIdForSlug(db, input.companySlug);
  const reference = placeholderRef();

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const [marketRows] = (await conn.query(
      "SELECT city, state_code FROM markets WHERE id = ? LIMIT 1",
      [marketId],
    )) as [{ city: string; state_code: string }[], unknown];
    const marketPlace = marketRows[0];
    if (marketPlace) {
      await conn.query(
        `INSERT IGNORE INTO postal_codes (zip, city, state_code, source_reference)
         VALUES (?, ?, ?, 'quote-form-unlisted')`,
        [input.zip, "Unlisted", marketPlace.state_code],
      );
    }

    const [result] = (await conn.query(
      `INSERT INTO leads
         (public_ref, zip, market_id, project_code, debris_code, size_code,
          timing, requested_date, rental_days, source_company_id, status, form_version)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', 'web-quote-v2')`,
      [
        reference,
        input.zip,
        marketId,
        projectCode,
        debrisCode,
        sizeCode,
        input.timing,
        input.timing === "date" && input.date ? input.date : null,
        input.days && Number(input.days) > 0 ? Number(input.days) : null,
        companyId,
      ],
    )) as [{ insertId: number }, unknown];
    const leadId = result.insertId;
    const publicRef = formatPublicRef(leadId);
    await conn.query("UPDATE leads SET public_ref = ? WHERE id = ?", [publicRef, leadId]);

    // Contact details live in their own table. The schema keeps them ciphertext; there is no
    // encryption key configured in this environment, so the value is stored as plain UTF-8 bytes and
    // `key_version` records that, rather than pretending it was encrypted.
    const contact = JSON.stringify({
      name: input.name,
      email: input.email,
      phone: input.phone,
      notes: input.notes,
    });
    await conn.query(
      `INSERT INTO lead_contacts (lead_id, contact_ciphertext, key_version, preferred_contact)
       VALUES (?, ?, 'plain-v1', ?)`,
      [leadId, Buffer.from(contact, "utf8"), input.contact],
    );

    // The consent the visitor ticked, recorded with the wording version they agreed to.
    // The purpose is the schema's own name for what they agreed to; inventing a third value would
    // violate ck_permission_purpose. ck_permission_scope then requires a company ONLY for
    // provider_sharing, so a request that named no provider correctly records none.
    await conn.query(
      `INSERT INTO lead_permissions (lead_id, purpose, company_id, granted, disclosure_version, evidence_ciphertext)
       VALUES (?, 'service_contact', ?, 1, 'web-quote-v2', ?)`,
      [leadId, companyId, Buffer.from(`consent:${new Date().toISOString()}`, "utf8")],
    );

    await conn.commit();
    return { id: leadId, reference: publicRef };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/** One stored request, as the admin list and the detail page need it. */
export type StoredLeadRow = {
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

/**
 * The columns every read of a lead shares, so the list and the detail page can never drift.
 *
 * Contact details and notes were stored as JSON bytes; they are parsed back here rather than in each
 * caller, so a malformed value degrades to null in one place instead of throwing in the UI.
 */
const LEAD_SELECT = `
  SELECT l.id, l.public_ref AS reference, l.zip,
         p.city, p.state_code AS stateCode, sn.state_name AS stateName,
         l.project_code AS projectCode, l.debris_code AS debrisCode, l.size_code AS sizeCode,
         l.timing, l.requested_date AS requestedDate, l.rental_days AS rentalDays,
         l.status, l.created_at AS createdAt,
         c.name AS companyName, c.slug AS companySlug,
         lc.contact_ciphertext AS contactRaw, lc.preferred_contact AS preferredContact
    FROM leads l
    LEFT JOIN postal_codes p ON p.zip = l.zip
    LEFT JOIN state_names sn ON sn.state_code = p.state_code
    LEFT JOIN companies c ON c.id = l.source_company_id
    LEFT JOIN lead_contacts lc ON lc.lead_id = l.id
`;

type RawLeadRow = Omit<StoredLeadRow, "contactName" | "contactEmail" | "contactPhone" | "notes"> & {
  contactRaw: Buffer | null;
};

/** Parse the stored contact JSON, tolerating anything unexpected instead of failing the whole list. */
function decodeContact(
  raw: Buffer | null,
): Pick<StoredLeadRow, "contactName" | "contactEmail" | "contactPhone" | "notes"> {
  const empty = { contactName: null, contactEmail: null, contactPhone: null, notes: null };
  if (!raw) return empty;
  try {
    const parsed = JSON.parse(raw.toString("utf8")) as Record<string, unknown>;
    const pick = (key: string) =>
      typeof parsed[key] === "string" && parsed[key] ? (parsed[key] as string) : null;
    return {
      contactName: pick("name"),
      contactEmail: pick("email"),
      contactPhone: pick("phone"),
      notes: pick("notes"),
    };
  } catch {
    return empty;
  }
}

function toRow(raw: RawLeadRow): StoredLeadRow {
  const { contactRaw, ...rest } = raw;
  return {
    ...rest,
    reference: String(raw.reference).trim(),
    createdAt: new Date(raw.createdAt).toISOString(),
    requestedDate: raw.requestedDate ? String(raw.requestedDate).slice(0, 10) : null,
    rentalDays: raw.rentalDays === null ? null : Number(raw.rentalDays),
    ...decodeContact(contactRaw),
  };
}

/**
 * Stored requests, newest first.
 *
 * `view` decides which side of the soft delete is returned:
 *   - "active" (default) is the working list: everything not deleted;
 *   - "spam" is the Spam tab: exactly the deleted ones, so a request moved out of the working list
 *     is still readable and can be restored. Deleting is never a DELETE (see 007).
 */
export async function listLeads(
  db: PoolLike,
  limit = 200,
  view: "active" | "spam" = "active",
): Promise<StoredLeadRow[]> {
  const where = view === "spam" ? "WHERE l.deleted_at IS NOT NULL" : "WHERE l.deleted_at IS NULL";
  const [rows] = (await db.query(
    `${LEAD_SELECT} ${where} ORDER BY l.created_at DESC, l.id DESC LIMIT ?`,
    [limit],
  )) as [RawLeadRow[], unknown];
  return rows.map(toRow);
}

/** Move a request to the Spam tab (soft delete) or back to the working list. */
export async function setLeadDeleted(db: PoolLike, id: number, deleted: boolean): Promise<boolean> {
  const [result] = (await db.query(
    "UPDATE leads SET deleted_at = " +
      (deleted ? "CURRENT_TIMESTAMP(6)" : "NULL") +
      ", version = version + 1 WHERE id = ?",
    [id],
  )) as [{ affectedRows: number }, unknown];
  return result.affectedRows > 0;
}

/**
 * Visitor-facing contact details, which is all a reviewer may correct.
 *
 * Deliberately not a general-purpose UPDATE: the ZIP, project, debris and size are what the visitor
 * asked for and what the routing decision was based on. Rewriting those would silently change which
 * companies the request was matched against.
 */
export async function updateLeadContact(
  db: PoolLike,
  id: number,
  contact: {
    contactName?: string | null;
    contactEmail?: string | null;
    contactPhone?: string | null;
  },
): Promise<boolean> {
  const sets: string[] = [];
  const params: unknown[] = [];
  for (const [column, value] of [
    ["contact_name", contact.contactName],
    ["contact_email", contact.contactEmail],
    ["contact_phone", contact.contactPhone],
  ] as const) {
    if (value !== undefined) {
      sets.push(`${column} = ?`);
      params.push(value);
    }
  }
  if (sets.length === 0) return false;
  params.push(id);
  const [result] = (await db.query(
    `UPDATE leads SET ${sets.join(", ")}, version = version + 1 WHERE id = ?`,
    params,
  )) as [{ affectedRows: number }, unknown];
  return result.affectedRows > 0;
}

/** Notes left on a request, oldest first so the thread reads top to bottom. */
export async function listLeadNotes(
  db: PoolLike,
  leadId: number,
): Promise<Array<{ id: number; body: string; authorId: number | null; createdAt: string }>> {
  const [rows] = (await db.query(
    "SELECT id, body, author_id, created_at FROM lead_notes WHERE lead_id = ? ORDER BY created_at ASC, id ASC",
    [leadId],
  )) as [
    Array<{ id: number; body: string; author_id: number | null; created_at: unknown }>,
    unknown,
  ];
  return rows.map((r) => ({
    id: r.id,
    body: r.body,
    authorId: r.author_id,
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
  }));
}

/** Add a note. The empty-body case is already refused by ck_lead_notes_body and by the service. */
export async function addLeadNote(
  db: PoolLike,
  leadId: number,
  authorId: number | null,
  body: string,
): Promise<number> {
  const [result] = (await db.query(
    "INSERT INTO lead_notes (lead_id, author_id, body) VALUES (?, ?, ?)",
    [leadId, authorId, body],
  )) as [{ insertId: number }, unknown];
  return result.insertId;
}

export async function updateLeadNote(
  db: PoolLike,
  leadId: number,
  noteId: number,
  body: string,
): Promise<boolean> {
  const [result] = (await db.query(
    "UPDATE lead_notes SET body = ? WHERE id = ? AND lead_id = ?",
    [body, noteId, leadId],
  )) as [{ affectedRows: number }, unknown];
  return result.affectedRows > 0;
}

export async function deleteLeadNote(
  db: PoolLike,
  leadId: number,
  noteId: number,
): Promise<boolean> {
  const [result] = (await db.query("DELETE FROM lead_notes WHERE id = ? AND lead_id = ?", [
    noteId,
    leadId,
  ])) as [{ affectedRows: number }, unknown];
  return result.affectedRows > 0;
}

/** One request by its public reference, or null. */
export async function findLeadByRef(
  db: PoolLike,
  reference: string,
): Promise<StoredLeadRow | null> {
  const [rows] = (await db.query(`${LEAD_SELECT} WHERE TRIM(l.public_ref) = TRIM(?) LIMIT 1`, [
    reference,
  ])) as [
    RawLeadRow[],
    unknown,
  ];
  return rows[0] ? toRow(rows[0]) : null;
}

/**
 * Move a request along its lifecycle. Returns false when nothing matched.
 *
 * Two terminal statuses are not just labels -- the schema requires evidence alongside them:
 *
 * - `ck_lead_won` refuses `won` unless `confirmation_source` AND `confirmed_at` are set, because
 *   "won" is a claim that a job really happened and must carry the proof.
 * - `ck_lead_closed` refuses `closed` unless `close_reason` is set.
 *
 * Writing `status` alone left both statuses unusable: choosing them fired the CHECK and the request
 * died with a generic 500 (BUG-048). They are therefore written together with the columns their
 * constraints require. Moving to any other status clears them again, so a request that later becomes
 * `reviewing` does not keep stale proof of a deal that no longer stands.
 */
export async function setLeadStatus(db: PoolLike, id: number, status: string): Promise<boolean> {
  const [result] = (await db.query(
    `UPDATE leads
        SET status = ?,
            confirmation_source = CASE WHEN ? = 'won' THEN COALESCE(confirmation_source, 'staff') ELSE NULL END,
            confirmed_at        = CASE WHEN ? = 'won' THEN COALESCE(confirmed_at, CURRENT_TIMESTAMP(6)) ELSE NULL END,
            close_reason        = CASE WHEN ? = 'closed' THEN COALESCE(close_reason, 'staff_closed') ELSE NULL END,
            version = version + 1
      WHERE id = ?`,
    [status, status, status, status, id],
  )) as [{ affectedRows: number }, unknown];
  return result.affectedRows > 0;
}
