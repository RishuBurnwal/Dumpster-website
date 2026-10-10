// Quote mail. SMTP settings and every admin inbox live in the environment, never in source.
// Add another recipient with the next number: ADMIN_2_EMAIL, ADMIN_3_EMAIL, and so on.
import nodemailer from "nodemailer";

export type QuoteMail = {
  reference: string;
  name: string;
  email: string;
  phone: string;
  zip: string;
  project: string;
  debris: string;
  size: string;
  timing: string;
  notes: string;
};

type Recipient = { email: string; name: string };

function smtpConfig() {
  const host = process.env["SMTP_HOST"] ?? "";
  const user = process.env["SMTP_USER"] ?? "";
  const pass = process.env["SMTP_PASS"] ?? "";
  const port = Number(process.env["SMTP_PORT"] ?? "465");
  const from = process.env["MAIL_FROM"] || user;
  if (!host || !user || !pass) return null;
  return { host, user, pass, port, from };
}

/** ADMIN_1_EMAIL, ADMIN_2_EMAIL, ... in numeric order. A blank value is skipped. */
export function adminRecipients(): Recipient[] {
  const found: { n: number; email: string; name: string }[] = [];
  for (const [key, value] of Object.entries(process.env)) {
    const match = /^ADMIN_(\d+)_EMAIL$/.exec(key);
    const email = value?.trim();
    if (!match || !email) continue;
    const n = Number(match[1]);
    const name = process.env[`ADMIN_${n}_NAME`]?.trim() || `Admin ${n}`;
    found.push({ n, email, name });
  }
  return found.sort((a, b) => a.n - b.n).map(({ email, name }) => ({ email, name }));
}

function adminHtml(lead: QuoteMail): string {
  const rows = [
    ["Reference", lead.reference],
    ["Name", lead.name],
    ["Email", lead.email || "—"],
    ["Phone", lead.phone || "—"],
    ["ZIP", lead.zip],
    ["Project", lead.project],
    ["Debris", lead.debris],
    ["Size", lead.size || "—"],
    ["Timing", lead.timing],
    ["Notes", lead.notes || "—"],
  ];
  const body = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:8px 12px;font-weight:700;vertical-align:top">${label}</td><td style="padding:8px 12px">${escapeHtml(value ?? "")}</td></tr>`,
    )
    .join("");
  return `<p>A new quote request just came in.</p><table style="border-collapse:collapse">${body}</table><p>Yard Relay</p>`;
}

function customerHtml(lead: QuoteMail): string {
  return `<p>Hello ${escapeHtml(lead.name)},</p>
<p>Your request has been received. We'll get back to you shortly.</p>
<p>Reference: ${escapeHtml(lead.reference)}</p>
<p>Regards,<br>Yard Relay team</p>`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Mail the admins and, when the visitor left an email, mail them too.
 * Returns which addresses accepted the message. A missing SMTP setup sends nothing.
 */
export async function sendQuoteEmails(lead: QuoteMail): Promise<{ admins: string[]; customer: string | null }> {
  const smtp = smtpConfig();
  const admins = adminRecipients();
  if (!smtp || admins.length === 0) {
    console.error("[mail] SMTP or ADMIN_n_EMAIL is not set; quote email was not sent");
    return { admins: [], customer: null };
  }
  const transport = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === 465,
    auth: { user: smtp.user, pass: smtp.pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  await transport.sendMail({
    from: smtp.from,
    to: admins.map((admin) => admin.email),
    subject: `New quote request ${lead.reference}`,
    text: `A new quote request came in.\n\nReference: ${lead.reference}\nName: ${lead.name}\nEmail: ${lead.email || "—"}\nPhone: ${lead.phone || "—"}\nZIP: ${lead.zip}\nProject: ${lead.project}\nDebris: ${lead.debris}\nSize: ${lead.size || "—"}\nTiming: ${lead.timing}\nNotes: ${lead.notes || "—"}`,
    html: adminHtml(lead),
  });
  let customer: string | null = null;
  if (lead.email) {
    await transport.sendMail({
      from: smtp.from,
      to: lead.email,
      subject: "We received your quote request",
      text: `Hello ${lead.name},\n\nYour request has been received. We'll get back to you shortly.\n\nReference: ${lead.reference}\n\nRegards,\nYard Relay team`,
      html: customerHtml(lead),
    });
    customer = lead.email;
  }
  return { admins: admins.map((admin) => admin.email), customer };
}
