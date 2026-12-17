import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { startPaymentAction } from "@/app/(site)/actions";
import { Icon } from "@/components/Icon";
import { PageHero } from "@/components/site/CtaBand";
import { fmtDate } from "@/lib/content";
import { bookingLabel, fmtGhs, getPayableBooking, paystackConfigured, paystackTestMode } from "@/lib/payments";
import { getSettings, waLink } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pay for your booking", robots: { index: false, follow: false } };

const ERRORS: Record<string, string> = {
  email: "Please enter a valid email address. Paystack sends your receipt there.",
  gateway: "We couldn't reach the payment service just now. Please try again in a moment, or message us on WhatsApp.",
  unavailable: "Online payment isn't available for this booking. Please message us on WhatsApp to pay another way.",
  paid: "This booking is already paid.",
};

export default async function PayPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ t?: string; r?: string; error?: string }>;
}) {
  const [{ id }, sp, s] = await Promise.all([params, searchParams, getSettings()]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const b = await getPayableBooking(id);
  // The link carries a secret token, so only the person who booked (or whom staff sent it to) can open it.
  if (!b || !b.pay_token || b.pay_token !== sp.t) notFound();

  const what = bookingLabel(b);
  const amount = fmtGhs(b.amount_pesewas);
  const wa = waLink(s.contact.whatsapp, `Hello WiNK CONSULT, I have a question about paying for my booking (${what}). Name: ${b.name}`);
  const canPay = !b.paid_at && b.amount_pesewas && b.status !== "cancelled" && paystackConfigured();

  return (
    <>
      <PageHero eyebrow="Payment" title={b.paid_at ? "Payment received" : "Pay for your booking"} />
      <section className="section">
        <div className="container">
          <div className="pay-card">
            {b.paid_at ? (
              <div className="pay-status ok" role="status"><Icon name="check" /><p><strong>Thank you, {b.name.split(" ")[0]}! Your payment of {amount} was received on {fmtDate(b.paid_at)}.</strong><br />Your booking is confirmed. Paystack has emailed you a receipt, and we&apos;ll be in touch with the next steps.</p></div>
            ) : sp.r === "failed" || sp.r === "abandoned" ? (
              <div className="pay-status err" role="alert"><p>Your payment didn&apos;t go through, and you haven&apos;t been charged. You can try again below.</p></div>
            ) : sp.r === "pending" || sp.r === "check" ? (
              <div className="pay-status wait" role="status"><p>We&apos;re still waiting for Paystack to confirm your payment. Refresh this page in a minute. If you were charged, there&apos;s no need to pay again: message us on WhatsApp.</p></div>
            ) : null}
            {sp.error && ERRORS[sp.error] && !b.paid_at && <div className="pay-status err" role="alert"><p>{ERRORS[sp.error]}</p></div>}

            <h2>{what}</h2>
            <p style={{ color: "var(--muted)", margin: 0 }}>Booked by {b.name}</p>
            {amount && <div className="pay-amount">{amount}</div>}

            {canPay ? (
              <form className="form" action={startPaymentAction}>
                <input type="hidden" name="id" value={b.id} />
                <input type="hidden" name="t" value={sp.t} />
                <div>
                  <label htmlFor="email">Email for your receipt</label>
                  <input id="email" name="email" type="email" required autoComplete="email" defaultValue={b.email} placeholder="you@example.com" />
                </div>
                <button className="btn btn-gold" type="submit">Pay {amount} with Paystack</button>
                {paystackTestMode() && <p className="form-note"><strong>Test mode:</strong> no real money will be taken.</p>}
                <p className="pay-trust"><Icon name="shield" /> You&apos;ll pay on Paystack&apos;s secure page with Mobile Money, card or bank. We never see your card details.</p>
              </form>
            ) : !b.paid_at ? (
              <p>Online payment isn&apos;t available for this booking right now. Please message us and we&apos;ll share other ways to pay.</p>
            ) : null}

            <p style={{ marginTop: 20, display: "flex", gap: 12, flexWrap: "wrap" }}>
              <a className="btn btn-wa" href={wa} target="_blank" rel="noopener"><Icon name="wa" /> Questions? WhatsApp us</a>
              <Link className="btn btn-outline" href="/">Back to the website</Link>
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
