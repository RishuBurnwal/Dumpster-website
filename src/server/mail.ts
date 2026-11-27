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
  date: string;
  days: string;
  contact: string;
  company: string;
  notes: string;
};

const SITE = "https://phpstack-1319127-6601440.cloudwaysapps.com";
const LOGO = `${SITE}/assets/images/yard-relay-logo.png?v=3`;
const HERO = `${SITE}/assets/images/hero-banner.jpg?v=3`;

const PROJECTS: Record<string, string> = {
  cleanout: "Home cleanout",
  construction: "Construction / renovation",
  yard: "Yard waste",
  other: "Other",
};
const DEBRIS: Record<string, string> = {
  household: "Household items",
  construction: "Construction debris",
  yard: "Yard waste",
  mixed: "Mixed / not sure",
};
const SIZES: Record<string, string> = {
  "not-sure": "Not sure",
  "10": "10 yard",
  "15": "15 yard",
  "20": "20 yard",
  "30": "30 yard",
  "40": "40 yard",
};
const TIMINGS: Record<string, string> = {
  asap: "As soon as possible",
  date: "Pick a date",
  flexible: "Flexible",
};
const CONTACTS: Record<string, string> = {
  email: "Email",
  phone: "Phone",
  either: "Email or phone",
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

function shown(value: string | undefined, labels?: Record<string, string>): string {
  const raw = value?.trim() ?? "";
  if (!raw) return "—";
  return labels?.[raw] ?? raw;
}

function providerName(slug: string): string {
  const raw = slug.trim();
  if (!raw) return "—";
  return raw
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function daysLabel(days: string): string {
  const raw = days.trim();
  if (!raw) return "—";
  return `${raw} day(s)`;
}

type Audience = "admin" | "customer";

function detailCell(label: string, value: string): string {
  return `<td width="50%" valign="top" style="padding:7px;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border:1px solid #d0d9de;border-radius:8px;">
      <tr><td style="padding:15px;">
        <div style="font-size:11px;letter-spacing:1px;color:#465865;">${label}</div>
        <div style="font-size:15px;font-weight:bold;color:#152b3b;padding-top:8px;">${escapeHtml(value)}</div>
      </td></tr>
    </table>
  </td>`;
}

function scheduleRow(label: string, value: string, last = false): string {
  return `<tr>
    <td style="padding:${last ? "16px" : "16px 16px 12px"};">
      <div style="font-size:11px;letter-spacing:1px;color:#465865;">${label}</div>
      <div style="font-size:14px;font-weight:bold;color:#152b3b;padding-top:5px;">${escapeHtml(value)}</div>
    </td>
  </tr>${last ? "" : `<tr><td style="padding:0 16px;"><div style="border-top:1px solid #d0d9de;"></div></td></tr>`}`;
}

export function quoteMessages(lead: QuoteMail): {
  admin: { subject: string; text: string; html: string };
  customer: { subject: string; text: string; html: string };
} {
  const fields = {
    name: shown(lead.name),
    email: shown(lead.email),
    phone: shown(lead.phone),
    zip: shown(lead.zip),
    project: shown(lead.project, PROJECTS),
    debris: shown(lead.debris, DEBRIS),
    size: shown(lead.size, SIZES),
    timing: shown(lead.timing, TIMINGS),
    date: shown(lead.date),
    days: daysLabel(lead.days),
    contact: shown(lead.contact, CONTACTS),
    company: providerName(lead.company),
    notes: shown(lead.notes),
    reference: shown(lead.reference),
  };
  return {
    admin: {
      subject: `New quote request ${fields.reference}`,
      text: adminText(fields),
      html: layout("admin", fields),
    },
    customer: {
      subject: "We received your quote request",
      text: customerText(fields),
      html: layout("customer", fields),
    },
  };
}

function adminText(fields: Record<string, string>): string {
  return [
    `A new quote request came in from ${fields.name}.`,
    ``,
    `Reference: ${fields.reference}`,
    `Name: ${fields.name}`,
    `Email: ${fields.email}`,
    `Phone: ${fields.phone}`,
    `ZIP: ${fields.zip}`,
    `Project: ${fields.project}`,
    `Debris: ${fields.debris}`,
    `Size: ${fields.size}`,
    `Timing: ${fields.timing}`,
    `Date: ${fields.date}`,
    `Rental days: ${fields.days}`,
    `Contact by: ${fields.contact}`,
    `Provider: ${fields.company}`,
    `Notes: ${fields.notes}`,
    ``,
    `Yard Relay`,
  ].join("\n");
}

function customerText(fields: Record<string, string>): string {
  return [
    `Hello ${fields.name},`,
    ``,
    `Your request has been received. We'll get back to you shortly.`,
    ``,
    `Reference: ${fields.reference}`,
    `ZIP: ${fields.zip}`,
    `Project: ${fields.project}`,
    `Debris: ${fields.debris}`,
    `Size: ${fields.size}`,
    `Timing: ${fields.timing}`,
    `Date: ${fields.date}`,
    `Rental days: ${fields.days}`,
    `Phone: ${fields.phone}`,
    `Notes: ${fields.notes}`,
    ``,
    `Regards,`,
    `Yard Relay team`,
  ].join("\n");
}

function layout(audience: Audience, fields: Record<string, string>): string {
  const admin = audience === "admin";
  const badge = admin ? "NEW REQUEST" : "REQUEST RECEIVED";
  const title = admin ? `New quote request from ${escapeHtml(fields.name)}` : `Thanks for reaching out, ${escapeHtml(fields.name)}!`;
  const intro = admin
    ? "A visitor just submitted the quote form. The details below are exactly what they entered."
    : "We've received your request. Our team will review your project details and get back to you shortly.";
  const support = process.env["SMTP_USER"] || "mailer@anuranjanverma.com";
  const steps = admin
    ? [
        ["Request received", "The visitor submitted the quote form."],
        ["Review these details", "ZIP, debris, size, timing, and notes are below."],
        ["Follow up", "Contact them by the method they chose."],
      ]
    : [
        ["Request received", "Your project information has been submitted."],
        ["Team review", "We'll review your requirements and preferences."],
        ["We'll be in touch", "Our team will contact you with the next steps."],
      ];
  const stepRows = steps
    .map(
      ([heading, copy], index) => `<tr>
        <td width="42" valign="top" style="padding:0 0 18px;">
          <div style="background:#ffe3cc;border-radius:50%;width:32px;height:32px;line-height:32px;text-align:center;color:#e55900;font-weight:bold;">${index + 1}</div>
        </td>
        <td valign="top" style="padding:4px 0 18px 8px;">
          <div style="font-size:15px;font-weight:bold;color:#152b3b;">${heading}</div>
          <div style="font-size:13px;line-height:1.7;color:#465865;padding-top:4px;">${copy}</div>
        </td>
      </tr>`,
    )
    .join("");
  return `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:0;background:#f7f5f1;font-family:Arial,Helvetica,sans-serif;color:#152b3b;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${admin ? "New Yard Relay quote request" : "We received your Yard Relay request"} ${escapeHtml(fields.reference)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f7f5f1;">
    <tr><td align="center" style="padding:28px 12px;">
      <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;">
        <tr><td style="background:#e55900;height:6px;font-size:0;line-height:0;">&nbsp;</td></tr>
        <tr><td align="center" style="padding:22px 20px 8px;background:#ffffff;">
          <img src="${LOGO}" width="220" alt="Yard Relay" style="display:block;width:220px;max-width:70%;height:auto;border:0;">
        </td></tr>
        <tr><td style="padding:8px 0 0;">
          <img src="${HERO}" width="600" alt="Roll-off truck carrying a dumpster" style="display:block;width:100%;max-width:600px;height:auto;border:0;">
        </td></tr>
        <tr><td style="padding:32px 30px 16px;">
          <div style="display:inline-block;background:#ffe3cc;color:#e55900;font-size:11px;font-weight:bold;letter-spacing:1px;padding:8px 12px;border-radius:20px;">${badge}</div>
          <h1 style="font-size:28px;line-height:1.3;margin:20px 0 12px;color:#152b3b;">${title}</h1>
          <p style="font-size:15px;line-height:1.8;color:#465865;margin:0;">${intro}</p>
        </td></tr>
        <tr><td style="padding:8px 30px 24px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#fff4ec;border:1px solid #ffe3cc;border-radius:10px;">
            <tr><td style="padding:20px;">
              <div style="font-size:11px;letter-spacing:1.5px;color:#465865;font-weight:bold;">YOUR REFERENCE NUMBER</div>
              <div style="font-size:25px;font-weight:bold;color:#e55900;padding-top:8px;">${escapeHtml(fields.reference)}</div>
              <div style="font-size:12px;color:#465865;padding-top:8px;">Keep this number for future correspondence.</div>
            </td></tr>
          </table>
        </td></tr>
        <tr><td style="padding:0 30px 14px;"><h2 style="font-size:20px;color:#152b3b;margin:0;">Your request details</h2></td></tr>
        <tr><td style="padding:0 22px 18px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
            <tr>${detailCell("ZIP CODE", fields.zip)}${detailCell("PROJECT", fields.project)}</tr>
            <tr>${detailCell("DEBRIS TYPE", fields.debris)}${detailCell("SIZE", fields.size)}</tr>
            <tr>${detailCell("EMAIL", fields.email)}${detailCell("CONTACT BY", fields.contact)}</tr>
            <tr>${detailCell("PROVIDER", fields.company)}${detailCell("NAME", fields.name)}</tr>
          </table>
        </td></tr>
        <tr><td style="padding:0 30px 24px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border:1px solid #d0d9de;border-radius:8px;">
            ${scheduleRow("REQUESTED DATE", fields.date)}
            ${scheduleRow("PREFERRED TIMING", fields.timing)}
            ${scheduleRow("RENTAL DURATION", fields.days)}
            ${scheduleRow("PHONE NUMBER", fields.phone, true)}
          </table>
        </td></tr>
        <tr><td style="padding:0 30px 26px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f7f5f1;border-radius:8px;">
            <tr><td style="padding:19px;">
              <div style="font-size:15px;font-weight:bold;color:#152b3b;padding-bottom:9px;">Additional notes</div>
              <div style="font-size:14px;line-height:1.8;color:#465865;">${escapeHtml(fields.notes)}</div>
            </td></tr>
          </table>
        </td></tr>
        <tr><td style="padding:0 30px 30px;">
          <h2 style="font-size:20px;color:#152b3b;margin:0 0 20px;">What happens next?</h2>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${stepRows}</table>
        </td></tr>
        ${
          admin
            ? ""
            : `<tr><td style="padding:0 30px 30px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#152b3b;border-radius:10px;">
            <tr><td align="center" style="padding:25px 20px;">
              <div style="font-size:20px;font-weight:bold;color:#ffffff;">Need help with your request?</div>
              <div style="font-size:13px;line-height:1.8;color:#f7f5f1;padding:10px 0 18px;">Reply to this email and the Yard Relay team will follow up.</div>
              <a href="mailto:${escapeHtml(support)}" style="display:inline-block;background:#e55900;color:#ffffff;text-decoration:none;font-size:14px;font-weight:bold;padding:13px 23px;border-radius:6px;">Contact Yard Relay</a>
            </td></tr>
          </table>
        </td></tr>`
        }
        <tr><td style="padding:0 30px 30px;">
          <p style="font-size:14px;line-height:1.8;color:#465865;margin:0;">Regards,<br><strong style="color:#152b3b;">Yard Relay Team</strong></p>
        </td></tr>
        <tr><td align="center" style="background:#152b3b;padding:25px 20px;">
          <div style="font-size:17px;font-weight:bold;letter-spacing:2px;color:#ffffff;">YARD RELAY</div>
          <div style="font-size:12px;line-height:1.8;color:#f7f5f1;padding-top:10px;">Request a dumpster. A listed provider follows up.</div>
          <div style="font-size:11px;line-height:1.8;color:#d0d9de;padding-top:12px;">This message was sent because a quote form was submitted.</div>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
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
  const messages = quoteMessages(lead);
  await transport.sendMail({
    from: smtp.from,
    to: admins.map((admin) => admin.email),
    subject: messages.admin.subject,
    text: messages.admin.text,
    html: messages.admin.html,
  });
  let customer: string | null = null;
  if (lead.email) {
    await transport.sendMail({
      from: smtp.from,
      to: lead.email,
      subject: messages.customer.subject,
      text: messages.customer.text,
      html: messages.customer.html,
    });
    customer = lead.email;
  }
  return { admins: admins.map((admin) => admin.email), customer };
}
