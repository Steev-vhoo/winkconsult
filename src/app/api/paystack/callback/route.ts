import { redirect } from "next/navigation";
import { sql } from "@/lib/db";
import { confirmPayment } from "@/lib/payments";

export const dynamic = "force-dynamic";

/* Paystack sends the client back here after checkout (?reference=…). We check the payment
   with Paystack, then show the client their booking's payment page. */
export async function GET(req: Request) {
  const reference = new URL(req.url).searchParams.get("reference") ?? "";
  if (!/^[\w-]{6,100}$/.test(reference)) redirect("/classes");
  let result: Awaited<ReturnType<typeof confirmPayment>> = { bookingId: null, status: "unknown" };
  try {
    result = await confirmPayment(reference);
  } catch (e) {
    console.error("[paystack-callback]", e);
    const [p] = await sql<{ booking_id: string | null }[]>`select booking_id from payments where reference = ${reference}`;
    result = { bookingId: p?.booking_id ?? null, status: "check" };
  }
  if (!result.bookingId) redirect("/classes");
  const [b] = await sql<{ pay_token: string | null }[]>`select pay_token from bookings where id = ${result.bookingId}`;
  redirect(`/pay/${result.bookingId}?t=${encodeURIComponent(b?.pay_token ?? "")}&r=${result.status}`);
}
