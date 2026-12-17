import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { sql } from "./db";
import { escapeHtml, isEmail, sendEmail } from "./email";
import { alertRecipients } from "./notify";
import { randomToken } from "./security";

/* Online payments through Paystack (https://paystack.com), in Ghana cedis.
   Set PAYSTACK_SECRET_KEY (sk_test_… while testing, sk_live_… when live). The client is sent to
   Paystack's own checkout page (card, mobile money, bank), so card details never touch this site.
   Every payment is checked with Paystack's API before a booking is marked paid. */

const API = process.env.PAYSTACK_API_URL ?? "https://api.paystack.co";
const CURRENCY = "GHS";

export function paystackConfigured() {
  return Boolean(process.env.PAYSTACK_SECRET_KEY);
}

export function paystackTestMode() {
  return (process.env.PAYSTACK_SECRET_KEY ?? "").startsWith("sk_test_");
}

export function siteUrl() {
  return (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
}

/** 120000 → "GH₵ 1,200"; 120050 → "GH₵ 1,200.50". */
export function fmtGhs(pesewas: number | null | undefined) {
  if (!pesewas) return "";
  const cedis = pesewas / 100;
  return `GH₵ ${cedis.toLocaleString("en-GH", { minimumFractionDigits: pesewas % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
}

/** "1,200" / "GH₵ 1200.50" / "" → pesewas, or null for empty/zero. Throws on nonsense. */
export function parseGhs(raw: string): number | null {
  const clean = raw.replace(/gh₵|ghs|ghc|cedis?|[\s,]/gi, "");
  if (!clean) return null;
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(clean)) throw new Error("Enter an amount in cedis, e.g. 1200 or 1200.50");
  const p = Math.round(Number(clean) * 100);
  return p > 0 ? p : null;
}

/** The private link a client uses to pay for their booking. */
export function payLink(b: { id: string; pay_token: string | null }) {
  return b.pay_token ? `${siteUrl()}/pay/${b.id}?t=${encodeURIComponent(b.pay_token)}` : "";
}

export const newPayToken = () => randomToken(18);

type PaystackResponse<T> = { status: boolean; message: string; data: T };

async function paystack<T>(path: string, init: RequestInit = {}): Promise<PaystackResponse<T>> {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key) throw new Error("Online payment is not set up yet (PAYSTACK_SECRET_KEY is missing).");
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({ status: false, message: res.statusText }))) as PaystackResponse<T>;
  if (!res.ok || !body.status) throw new Error(`Paystack: ${body.message || res.statusText}`.slice(0, 300));
  return body;
}

export type PayableBooking = {
  id: string; type: string; name: string; email: string; phone: string; pay_token: string | null;
  amount_pesewas: number | null; paid_at: Date | null; status: string; title: string | null; topic: string;
};

export const getPayableBooking = (id: string) => sql<PayableBooking[]>`
  select b.id, b.type, b.name, b.email, b.phone, b.pay_token, b.amount_pesewas, b.paid_at, b.status, c.title, b.topic
  from bookings b left join classes c on c.id = b.class_id where b.id = ${id}`.then((r) => r[0]);

export function bookingLabel(b: Pick<PayableBooking, "type" | "title" | "topic">) {
  return b.type === "class" ? b.title ?? "Class" : `Consultation${b.topic ? `: ${b.topic}` : ""}`;
}

/** Starts a Paystack checkout for a booking and returns the URL to send the client to. */
export async function startCheckout(b: PayableBooking, email: string): Promise<string> {
  if (!b.amount_pesewas) throw new Error("This booking has no amount to pay.");
  const reference = `WINK-${Date.now().toString(36).toUpperCase()}-${randomToken(6).replace(/[^A-Za-z0-9]/g, "X")}`;
  await sql`insert into payments (booking_id, reference, amount_pesewas, currency, email)
            values (${b.id}, ${reference}, ${b.amount_pesewas}, ${CURRENCY}, ${email})`;
  const res = await paystack<{ authorization_url: string; reference: string }>("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify({
      email,
      amount: b.amount_pesewas,
      currency: CURRENCY,
      reference,
      callback_url: `${siteUrl()}/api/paystack/callback`,
      metadata: {
        booking_id: b.id,
        cancel_action: payLink(b),
        custom_fields: [
          { display_name: "Booking", variable_name: "booking", value: bookingLabel(b) },
          { display_name: "Name", variable_name: "name", value: b.name },
          { display_name: "Phone", variable_name: "phone", value: b.phone },
        ],
      },
    }),
  });
  return res.data.authorization_url;
}

type Verified = { status: string; amount: number; currency: string; channel: string; paid_at: string | null; gateway_response: string };

/**
 * Asks Paystack for the true outcome of a payment and records it. Safe to call more than once
 * (the return page and the webhook both call it). Returns the booking id it belongs to.
 */
export async function confirmPayment(reference: string): Promise<{ bookingId: string | null; status: string }> {
  const [p] = await sql<{ id: string; booking_id: string | null; amount_pesewas: number; currency: string; status: string }[]>`
    select id, booking_id, amount_pesewas, currency, status from payments where reference = ${reference}`;
  if (!p) return { bookingId: null, status: "unknown" };
  if (p.status === "success") return { bookingId: p.booking_id, status: "success" };

  const { data } = await paystack<Verified>(`/transaction/verify/${encodeURIComponent(reference)}`);
  // Only accept the exact amount and currency we asked for.
  const matches = data.amount === p.amount_pesewas && data.currency === p.currency;
  const status = data.status === "success" ? (matches ? "success" : "failed")
    : data.status === "failed" || data.status === "abandoned" ? data.status : "pending";
  const message = data.status === "success" && !matches ? `Amount mismatch: paid ${data.amount} ${data.currency}` : data.gateway_response ?? "";

  const [changed] = await sql<{ id: string }[]>`
    update payments set status = ${status}, channel = ${data.channel ?? ""}, gateway_message = ${message.slice(0, 300)},
      paid_at = ${status === "success" ? new Date(data.paid_at ?? Date.now()) : null}, updated_at = now()
    where reference = ${reference} and status <> 'success' returning id`;

  if (status === "success" && changed && p.booking_id) {
    // First time we see this payment succeed: mark the booking paid and confirm it.
    const [b] = await sql<{ id: string }[]>`
      update bookings set paid_at = coalesce(paid_at, now()),
        status = case when status = 'pending' then 'confirmed' else status end, updated_at = now()
      where id = ${p.booking_id} returning id`;
    if (b) {
      await notifyPayment(reference).catch((e) => console.error("[payment-alert]", e));
      const { sendBookingEmail } = await import("./client-email");
      await sendBookingEmail(b.id, "paid").catch((e) => console.error("[client-email]", e));
    }
  }
  return { bookingId: p.booking_id, status };
}

/** Checks that a webhook really came from Paystack. */
export function validWebhookSignature(rawBody: string, signature: string | null) {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key || !signature) return false;
  const expected = createHmac("sha512", key).update(rawBody).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function notifyPayment(reference: string) {
  const [r] = await sql<{ booking_id: string; amount_pesewas: number; channel: string; name: string; phone: string; type: string; title: string | null; topic: string }[]>`
    select p.booking_id, p.amount_pesewas, p.channel, b.name, b.phone, b.type, c.title, b.topic
    from payments p join bookings b on b.id = p.booking_id left join classes c on c.id = b.class_id where p.reference = ${reference}`;
  if (!r) return;
  const to = await alertRecipients();
  if (!to.length) return;
  const what = bookingLabel(r);
  const link = `${siteUrl()}/admin/bookings/${r.booking_id}`;
  const amount = fmtGhs(r.amount_pesewas);
  const text = `Payment received on the WiNK CONSULT website\n\n${r.name} paid ${amount} for ${what}${r.channel ? ` (${r.channel.replace(/_/g, " ")})` : ""}.\nPhone: ${r.phone}\nReference: ${reference}\n\nOpen the booking: ${link}`;
  const html = `<!doctype html><html><body style="margin:0;background:#F5F7FB;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:560px;margin:0 auto;padding:24px 16px"><div style="background:#fff;border:1px solid #E3E7EE;border-radius:14px;padding:20px 22px;color:#0E1F4D">
<div style="font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#1a9e4b;font-weight:700">Payment received</div>
<p style="font-size:18px;font-weight:800;margin:6px 0 12px">${escapeHtml(r.name)} paid ${escapeHtml(amount)}</p>
<p style="font-size:14px;margin:0 0 6px">For: ${escapeHtml(what)}</p><p style="font-size:14px;margin:0 0 6px">Phone: ${escapeHtml(r.phone)}</p>
<p style="font-size:13px;color:#5D6778;margin:0 0 16px">Reference: ${escapeHtml(reference)}</p>
<a href="${escapeHtml(link)}" style="display:inline-block;background:#0E1F4D;color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:11px 18px;border-radius:999px">Open in dashboard</a>
</div></div></body></html>`;
  await sendEmail({ to, subject: `Payment received: ${r.name} · ${amount}`, text, html });
}

export { isEmail };
