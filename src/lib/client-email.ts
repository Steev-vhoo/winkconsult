import "server-only";
import { fmtDate } from "./content";
import { sql } from "./db";
import { emailConfigured, escapeHtml, isEmail, sendEmail, type SendResult } from "./email";
import { fmtGhs, payLink, paystackConfigured, siteUrl } from "./payments";
import { fmtTime, getSettings, type SiteSettings, waLink } from "./settings";

/* Emails to clients, sent through Resend (see lib/email.ts). Each one is logged in client_emails.
   They only go out when the client gave an email address and "Email clients" is on in Site settings.
   Replies go to WiNK's email address from Site settings. */

export type BookingEmailKind = "received" | "confirmed" | "cancelled" | "paid" | "payment_link";

export const CLIENT_EMAIL_LABEL: Record<string, string> = {
  received: "Booking received", confirmed: "Booking confirmed", cancelled: "Booking cancelled",
  paid: "Payment received", payment_link: "Payment link", enquiry_received: "Enquiry received",
};

type Booking = {
  id: string; type: string; name: string; email: string; topic: string; preferred_date: string | null; preferred_time: string;
  status: string; amount_pesewas: number | null; paid_at: Date | null; pay_token: string | null;
  title: string | null; class_start: string | null; schedule: string | null; mode: string | null; location: string | null;
};

const getBooking = (id: string) => sql<Booking[]>`
  select b.id, b.type, b.name, b.email, b.topic, to_char(b.preferred_date, 'YYYY-MM-DD') as preferred_date, b.preferred_time,
         b.status, b.amount_pesewas, b.paid_at, b.pay_token, c.title, to_char(c.start_date, 'YYYY-MM-DD') as class_start,
         c.schedule, c.mode, c.location
  from bookings b left join classes c on c.id = b.class_id where b.id = ${id}`.then((r) => r[0]);

const first = (name: string) => name.trim().split(/\s+/)[0] || name;

/* ---------- Layout ---------- */

type Block = { heading: string; intro: string[]; rows?: [string, string][]; button?: { href: string; label: string }; outro?: string[] };

function render(s: SiteSettings, b: Block) {
  const wa = waLink(s.contact.whatsapp, "Hello WiNK CONSULT, I have a question about my booking.");
  const contactLines = [
    `WhatsApp: ${s.contact.whatsapp}`,
    s.contact.phone && `Phone: ${s.contact.phone}`,
    s.contact.email && `Email: ${s.contact.email}`,
  ].filter(Boolean) as string[];

  const text = [
    ...b.intro, "",
    ...(b.rows ?? []).map(([k, v]) => `${k}: ${v}`),
    ...(b.rows?.length ? [""] : []),
    ...(b.button ? [`${b.button.label}: ${b.button.href}`, ""] : []),
    ...(b.outro ?? []), ...(b.outro?.length ? [""] : []),
    "Questions? Reply to this email or chat with us on WhatsApp:", wa, "",
    "WiNK CONSULT", s.brand.tagline, ...contactLines,
  ].join("\n");

  const p = (t: string) => `<p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#1B2433">${escapeHtml(t)}</p>`;
  const td = 'style="padding:7px 14px 7px 0;color:#5D6778;font-size:14px;vertical-align:top;white-space:nowrap"';
  const tv = 'style="padding:7px 0;color:#0E1F4D;font-size:14px;font-weight:600"';
  const btn = (href: string, label: string, bg: string) =>
    `<a href="${escapeHtml(href)}" style="display:inline-block;background:${bg};color:#fff;text-decoration:none;font-weight:700;font-size:15px;padding:12px 22px;border-radius:999px;margin:4px 8px 8px 0">${escapeHtml(label)}</a>`;
  const html = `<!doctype html><html><body style="margin:0;background:#F5F7FB;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:560px;margin:0 auto;padding:24px 16px">
  <div style="text-align:center;padding:4px 0 18px">
    <a href="${escapeHtml(siteUrl())}" style="text-decoration:none">
      <span style="font-family:'Arial Black',Arial,sans-serif;font-size:26px;font-weight:900;color:#0E1F4D;letter-spacing:.5px">Wi<span style="color:#1BA34E">N</span>K</span>
      <span style="display:block;font-size:11px;font-weight:700;letter-spacing:6px;color:#1BA34E;margin-top:2px">CONSULT</span>
    </a>
  </div>
  <div style="background:#0E1F4D;color:#fff;border-radius:14px 14px 0 0;padding:20px 24px">
    <div style="font-size:20px;font-weight:800">${escapeHtml(b.heading)}</div>
  </div>
  <div style="background:#fff;border:1px solid #E3E7EE;border-top:0;border-radius:0 0 14px 14px;padding:22px 24px">
    ${b.intro.map(p).join("")}
    ${b.rows?.length ? `<table role="presentation" style="border-collapse:collapse;margin:6px 0 14px;width:100%;background:#FAFBFD;border:1px solid #E3E7EE;border-radius:10px"><tr><td style="padding:8px 14px"><table role="presentation" style="border-collapse:collapse">${b.rows.map(([k, v]) => `<tr><td ${td}>${escapeHtml(k)}</td><td ${tv}>${escapeHtml(v)}</td></tr>`).join("")}</table></td></tr></table>` : ""}
    ${b.button ? `<div style="margin:6px 0 14px">${btn(b.button.href, b.button.label, "#1BA34E")}</div>` : ""}
    ${(b.outro ?? []).map(p).join("")}
    <div style="border-top:1px solid #E3E7EE;margin-top:8px;padding-top:16px">
      <p style="margin:0 0 10px;font-size:14px;color:#5D6778">Questions? Reply to this email, or chat with us on WhatsApp.</p>
      ${btn(wa, "Chat on WhatsApp", "#25D366")}
    </div>
  </div>
  <p style="color:#8A93A3;font-size:12px;line-height:1.6;text-align:center;margin-top:16px">
    <strong style="color:#5D6778">WiNK CONSULT</strong> · ${escapeHtml(s.brand.tagline)}<br>
    ${contactLines.map(escapeHtml).join(" · ")}
  </p>
</div></body></html>`;
  return { text, html };
}

/* ---------- Booking emails ---------- */

function bookingRows(b: Booking): [string, string][] {
  if (b.type === "class") {
    return [
      ["Class", b.title ?? "Class"],
      ...(b.class_start ? [["Starts", fmtDate(b.class_start, { weekday: "short", day: "numeric", month: "short", year: "numeric" })] as [string, string]] : []),
      ...(b.schedule ? [["When", b.schedule] as [string, string]] : []),
      ...(b.mode ? [["Where", `${b.mode}${b.location ? ` · ${b.location}` : ""}`] as [string, string]] : []),
    ];
  }
  return [
    ["Consultation", b.topic || "Consultation"],
    ...(b.preferred_date ? [["Date", fmtDate(b.preferred_date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })] as [string, string]] : []),
    ...(b.preferred_time ? [["Time", `${fmtTime(b.preferred_time)} (Ghana time, GMT)`] as [string, string]] : []),
  ];
}

function payButton(b: Booking) {
  if (!b.amount_pesewas || b.paid_at || b.status === "cancelled" || !paystackConfigured()) return undefined;
  const href = payLink(b);
  return href ? { href, label: `Pay ${fmtGhs(b.amount_pesewas)} now` } : undefined;
}

function bookingEmail(kind: BookingEmailKind, b: Booking, s: SiteSettings) {
  const what = b.type === "class" ? `your seat in “${b.title ?? "the class"}”` : "your consultation";
  const rows = bookingRows(b);
  const pay = payButton(b);
  const amount = fmtGhs(b.amount_pesewas);
  const hi = `Hello ${first(b.name)},`;
  switch (kind) {
    case "received":
      return {
        subject: b.type === "class" ? `We've reserved your seat: ${b.title ?? "WiNK CONSULT class"}` : "We've received your consultation request",
        ...render(s, {
          heading: b.type === "class" ? "Your seat is reserved" : "Consultation request received",
          intro: [hi, b.type === "class"
            ? `Thank you for booking with WiNK CONSULT. We've reserved ${what}. We'll contact you on WhatsApp or by phone to confirm.`
            : "Thank you for booking with WiNK CONSULT. We've received your consultation request and will contact you on WhatsApp or by phone to confirm the time."],
          rows: [...rows, ...(amount ? [["Fee", amount] as [string, string]] : [])],
          button: pay,
          outro: pay ? ["You can pay securely online now with Mobile Money, card or bank, or wait for us to share other ways to pay."] : [],
        }),
      };
    case "confirmed":
      return {
        subject: b.type === "class" ? `Confirmed: your seat in ${b.title ?? "your class"}` : "Your consultation is confirmed",
        ...render(s, {
          heading: "Your booking is confirmed",
          intro: [hi, `Good news: ${what} is confirmed.`],
          rows,
          button: pay,
          outro: pay ? [`The fee of ${amount} is still to be paid. You can pay securely online with the button above.`] : ["We look forward to working with you."],
        }),
      };
    case "cancelled":
      return {
        subject: "Your WiNK CONSULT booking has been cancelled",
        ...render(s, {
          heading: "Booking cancelled",
          intro: [hi, `${what[0].toUpperCase()}${what.slice(1)} has been cancelled.`, "If you didn't expect this, or you'd like to book again, please reply to this email or message us on WhatsApp."],
          rows,
        }),
      };
    case "paid":
      return {
        subject: `Payment received: ${amount}`,
        ...render(s, {
          heading: "Payment received, thank you",
          intro: [hi, `We've received your payment of ${amount}, and ${what} is confirmed. Paystack will also email you a receipt.`],
          rows: [...rows, ["Amount paid", amount]],
          outro: ["We'll be in touch with the next steps."],
        }),
      };
    case "payment_link":
      return {
        subject: `Pay for your booking: ${amount}`,
        ...render(s, {
          heading: "Pay for your booking",
          intro: [hi, `Here's your secure link to pay ${amount} for ${what}. You can pay with Mobile Money, card or bank.`],
          rows: [...rows, ["Amount", amount]],
          button: pay,
        }),
      };
  }
}

async function deliver(opts: { to: string; subject: string; text: string; html: string; kind: string; bookingId?: string; enquiryId?: string; s: SiteSettings }): Promise<SendResult> {
  const result = await sendEmail({
    to: [opts.to], subject: opts.subject, text: opts.text, html: opts.html,
    replyTo: isEmail(opts.s.contact.email) ? opts.s.contact.email : undefined,
  });
  await sql`insert into client_emails (booking_id, enquiry_id, kind, to_email, subject, status, error)
    values (${opts.bookingId ?? null}, ${opts.enquiryId ?? null}, ${opts.kind}, ${opts.to}, ${opts.subject.slice(0, 300)},
            ${result.ok ? "sent" : "failed"}, ${result.ok ? "" : result.error.slice(0, 300)})`;
  if (!result.ok) console.error(`[client-email] ${opts.kind} ${opts.bookingId ?? opts.enquiryId}: ${result.error}`);
  return result;
}

/** Why a client email can't go out right now, or "" if it can. */
export async function clientEmailBlocker(email: string) {
  if (!emailConfigured()) return "Email sending isn't set up (RESEND_API_KEY is missing).";
  if (!(await getSettings()).clientEmails.enabled) return "Emails to clients are switched off in Site settings.";
  if (!isEmail(email)) return "This client didn't give an email address.";
  return "";
}

/**
 * Emails a client about their booking. Skips quietly when there's no address, sending is off,
 * or (unless force) the same kind of email was already sent for this booking.
 */
export async function sendBookingEmail(bookingId: string, kind: BookingEmailKind, opts: { force?: boolean } = {}): Promise<SendResult | { ok: false; skipped: string }> {
  const b = await getBooking(bookingId);
  if (!b) return { ok: false, skipped: "Booking not found." };
  const blocker = await clientEmailBlocker(b.email);
  if (blocker) return { ok: false, skipped: blocker };
  if (kind === "payment_link" && !payButton(b)) return { ok: false, skipped: "This booking has nothing to pay online." };
  if (!opts.force) {
    const [dup] = await sql`select 1 from client_emails where booking_id = ${b.id} and kind = ${kind} and status = 'sent' limit 1`;
    if (dup) return { ok: false, skipped: "Already sent." };
  }
  const s = await getSettings();
  const msg = bookingEmail(kind, b, s);
  return deliver({ to: b.email, ...msg, kind, bookingId: b.id, s });
}

/** Lets someone who sent the contact form know it arrived. */
export async function sendEnquiryReceived(enquiryId: string) {
  const [e] = await sql<{ id: string; name: string; email: string; service: string }[]>`select id, name, email, service from enquiries where id = ${enquiryId}`;
  if (!e || (await clientEmailBlocker(e.email))) return;
  const s = await getSettings();
  const msg = {
    subject: "We've received your message",
    ...render(s, {
      heading: "Thanks for getting in touch",
      intro: [`Hello ${first(e.name)},`, "Thank you for contacting WiNK CONSULT. We've received your enquiry and will get back to you during our booking hours."],
      rows: e.service ? [["About", e.service]] : [],
      outro: ["For a faster reply, you can also message us on WhatsApp."],
    }),
  };
  await deliver({ to: e.email, ...msg, kind: "enquiry_received", enquiryId: e.id, s });
}

