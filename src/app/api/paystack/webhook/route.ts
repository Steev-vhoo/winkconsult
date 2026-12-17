import { confirmPayment, paystackConfigured, paystackTestMode, validWebhookSignature } from "@/lib/payments";

export const dynamic = "force-dynamic";

/* Paystack calls this when a payment succeeds, even if the client closes their browser before
   returning to the site. Set it in Paystack → Settings → API Keys & Webhooks:
   https://YOUR-SITE/api/paystack/webhook */

/** Opening the URL in a browser shows whether it's ready (Paystack itself only ever POSTs). */
export async function GET() {
  const ready = paystackConfigured();
  const mode = paystackTestMode() ? "test" : "live";
  return new Response(
    ready
      ? `OK: the Paystack webhook is ready (${mode} mode). Paystack sends payment events here automatically, so there's nothing to do on this page.`
      : "Not ready: PAYSTACK_SECRET_KEY is not set in the hosting settings, so payment events will be refused. Add it in Vercel and redeploy.",
    { status: ready ? 200 : 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } },
  );
}

export async function POST(req: Request) {
  const raw = await req.text();
  if (!validWebhookSignature(raw, req.headers.get("x-paystack-signature"))) {
    console.warn(
      paystackConfigured()
        ? "[paystack-webhook] Refused: signature doesn't match PAYSTACK_SECRET_KEY. Check the webhook is set in the same mode (test/live) as the key."
        : "[paystack-webhook] Refused: PAYSTACK_SECRET_KEY is not set.",
    );
    return new Response("Invalid signature", { status: 401 });
  }
  let event: { event?: string; data?: { reference?: string } };
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  const reference = event.data?.reference;
  if (event.event === "charge.success" && reference) {
    try {
      await confirmPayment(reference); // re-checks with Paystack's API before trusting it
    } catch (e) {
      console.error("[paystack-webhook]", e);
      return new Response("Retry later", { status: 500 }); // Paystack retries failed webhooks
    }
  }
  return new Response("ok");
}
