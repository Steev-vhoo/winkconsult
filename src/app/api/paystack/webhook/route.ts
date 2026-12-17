import { confirmPayment, validWebhookSignature } from "@/lib/payments";

export const dynamic = "force-dynamic";

/* Paystack calls this when a payment succeeds, even if the client closes their browser before
   returning to the site. Set it in Paystack → Settings → API Keys & Webhooks:
   https://YOUR-SITE/api/paystack/webhook */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!validWebhookSignature(raw, req.headers.get("x-paystack-signature"))) return new Response("Invalid signature", { status: 401 });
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
