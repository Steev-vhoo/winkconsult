import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/admin/ConfirmButton";
import { Flash, fmtDateTime, Pill, Topbar, WaClient } from "@/components/admin/ui";
import { requireUser } from "@/lib/auth";
import { fmtDate } from "@/lib/content";
import { sql } from "@/lib/db";
import { fmtGhs, payLink, paystackConfigured } from "@/lib/payments";
import { fmtTime } from "@/lib/settings";
import { CLIENT_EMAIL_LABEL, clientEmailBlocker } from "@/lib/client-email";
import { deleteBooking, emailBookingClient, updateBooking } from "../../../actions";

export const metadata = { title: "Booking" };

export default async function BookingDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [b] = await sql<{ id: string; type: string; class_id: string | null; title: string | null; schedule: string | null; class_start: string | null;
    name: string; phone: string; email: string; location: string; topic: string; preferred_date: string | null; preferred_time: string; message: string;
    status: string; notes: string; created_at: Date; updated_at: Date; amount_pesewas: number | null; pay_token: string | null; paid_at: Date | null }[]>`
    select b.*, to_char(b.preferred_date,'YYYY-MM-DD') as preferred_date, c.title, c.schedule, to_char(c.start_date,'YYYY-MM-DD') as class_start
    from bookings b left join classes c on c.id = b.class_id where b.id = ${id}`;
  if (!b) notFound();
  const payments = await sql<{ reference: string; amount_pesewas: number; status: string; channel: string; email: string; paid_at: Date | null; gateway_message: string; created_at: Date }[]>`
    select reference, amount_pesewas, status, channel, email, paid_at, gateway_message, created_at from payments where booking_id = ${b.id} order by created_at desc limit 20`;
  const link = b.amount_pesewas && !b.paid_at && b.status !== "cancelled" && paystackConfigured() ? payLink(b) : "";
  const paidOnline = payments.some((p) => p.status === "success");
  const [emails, blocker] = await Promise.all([
    sql<{ kind: string; to_email: string; status: string; error: string; created_at: Date }[]>`
      select kind, to_email, status, error, created_at from client_emails where booking_id = ${b.id} order by created_at desc limit 30`,
    clientEmailBlocker(b.email),
  ]);
  const EmailBtn = ({ kind, children }: { kind: string; children: React.ReactNode }) => (
    <form action={emailBookingClient} style={{ display: "inline" }}>
      <input type="hidden" name="id" value={b.id} /><input type="hidden" name="kind" value={kind} />
      <button className="btn btn-ghost btn-sm" disabled={!!blocker}>{children}</button>
    </form>
  );

  const what = b.type === "class" ? b.title ?? "Class (deleted)" : `Consultation: ${b.topic}`;
  const when = b.type === "class"
    ? [b.class_start && `starts ${fmtDate(b.class_start)}`, b.schedule].filter(Boolean).join(" · ")
    : `${fmtDate(b.preferred_date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })} at ${fmtTime(b.preferred_time)} (GMT)`;
  const confirmText = b.type === "class"
    ? `Hello ${b.name.split(" ")[0]}, this is WiNK CONSULT. Your seat in "${b.title}" is confirmed${b.class_start ? ` (starts ${fmtDate(b.class_start)})` : ""}.`
    : `Hello ${b.name.split(" ")[0]}, this is WiNK CONSULT. Your consultation is confirmed for ${when}.`;

  return (
    <>
      <Link className="back" href="/admin/bookings">← All bookings</Link>
      <Topbar title={b.name} sub={<>{what} · <Pill status={b.status} /></>}>
        <WaClient phone={b.phone} text={confirmText}>Send confirmation on WhatsApp</WaClient>
        {b.email && <a className="btn btn-ghost btn-sm" href={`mailto:${b.email}`}>Email</a>}
      </Topbar>
      <Flash sp={sp} messages={{ amount: "The amount should be a number of cedis, e.g. 1200 or 1200.50. Nothing was saved." }} />
      {sp.mail === "emailed" && <div className="flash ok" role="status">Email sent to {b.email}.</div>}
      {sp.mail === "emailfail" && <div className="flash err" role="alert">The email wasn&apos;t sent{sp.msg ? `: ${sp.msg}` : "."}</div>}
      <div className="detail">
        <section className="card">
          <h2>Booking</h2>
          <dl className="kv">
            <dt>Type</dt><dd>{b.type === "class" ? "Class seat" : "Consultation"}</dd>
            <dt>{b.type === "class" ? "Class" : "Topic"}</dt><dd>{b.type === "class" ? (b.class_id ? <Link href={`/admin/classes/${b.class_id}`}>{b.title}</Link> : "Deleted class") : b.topic}</dd>
            <dt>When</dt><dd>{when || "–"}</dd>
            <dt>Based in</dt><dd>{b.location || "–"}</dd>
            <dt>Phone</dt><dd><a href={`tel:${b.phone.replace(/[^\d+]/g, "")}`}>{b.phone}</a></dd>
            <dt>Email</dt><dd>{b.email || "–"}</dd>
            <dt>Booked</dt><dd>{fmtDateTime(b.created_at)}</dd>
          </dl>
          <div className="msg">{b.message || "No message."}</div>

          <h2 style={{ marginTop: 24 }}>Payment</h2>
          <dl className="kv">
            <dt>Amount</dt><dd>{b.amount_pesewas ? fmtGhs(b.amount_pesewas) : "No amount set"}</dd>
            <dt>Status</dt><dd>{b.paid_at ? <><Pill status="paid" /> {fmtDateTime(b.paid_at)}{!paidOnline && " (recorded by staff)"}</> : b.amount_pesewas ? <Pill status="unpaid" /> : "–"}</dd>
          </dl>
          {link && (
            <div style={{ marginTop: 12 }}>
              <label htmlFor="paylink" className="hint" style={{ display: "block", marginBottom: 4 }}>Payment link for the client (private to this booking)</label>
              <input id="paylink" readOnly value={link} style={{ width: "100%", fontSize: ".82rem" }} />
              <div style={{ marginTop: 8 }}>
                <WaClient phone={b.phone} text={`Hello ${b.name.split(" ")[0]}, this is WiNK CONSULT. You can pay ${fmtGhs(b.amount_pesewas)} for ${what} securely with Mobile Money or card here: ${link}`}>Send payment link on WhatsApp</WaClient>
              </div>
            </div>
          )}
          {payments.length > 0 && (
            <div className="table-wrap" style={{ marginTop: 14 }}>
              <table className="t">
                <thead><tr><th>Online payment</th><th>Amount</th><th>Result</th></tr></thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.reference}>
                      <td className="nowrap">{fmtDateTime(p.created_at)}<div className="sub">{p.reference}</div></td>
                      <td className="nowrap">{fmtGhs(p.amount_pesewas)}{p.channel && <div className="sub">{p.channel.replace(/_/g, " ")}</div>}</td>
                      <td><Pill status={p.status} />{p.gateway_message && <div className="sub">{p.gateway_message}</div>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <h2 style={{ marginTop: 24 }}>Emails to the client</h2>
          {blocker ? <p className="sub" style={{ margin: "0 0 10px" }}>{blocker}</p> : <p className="sub" style={{ margin: "0 0 10px" }}>Sent automatically when the booking is made, confirmed, cancelled or paid. Send one again here if needed.</p>}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {b.status === "confirmed" && <EmailBtn kind="confirmed">Email confirmation</EmailBtn>}
            {link && <EmailBtn kind="payment_link">Email payment link</EmailBtn>}
            {b.status === "pending" && <EmailBtn kind="received">Email “booking received”</EmailBtn>}
            {b.status === "cancelled" && <EmailBtn kind="cancelled">Email cancellation</EmailBtn>}
          </div>
          {emails.length > 0 && (
            <div className="table-wrap" style={{ marginTop: 14 }}>
              <table className="t">
                <thead><tr><th>Email</th><th>Sent</th><th>Result</th></tr></thead>
                <tbody>
                  {emails.map((m, i) => (
                    <tr key={i}>
                      <td>{CLIENT_EMAIL_LABEL[m.kind] ?? m.kind}<div className="sub">{m.to_email}</div></td>
                      <td className="nowrap sub">{fmtDateTime(m.created_at)}</td>
                      <td>{m.status === "sent" ? <Pill status="sent" /> : <><Pill status="failed" /><div className="sub">{m.error}</div></>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="card" style={{ marginTop: 0 }}>
          <h2>Manage</h2>
          <form className="f" action={updateBooking} key={new Date(b.updated_at).getTime()}>
            <input type="hidden" name="id" value={b.id} />
            <div>
              <label htmlFor="status">Status</label>
              <select id="status" name="status" defaultValue={b.status}>
                <option value="pending">Pending</option><option value="confirmed">Confirmed</option>
                <option value="completed">Completed</option><option value="cancelled">Cancelled</option>
              </select>
              <p className="hint">Cancelling a class booking frees the seat on the website.</p>
            </div>
            <div className="row2">
              <div>
                <label htmlFor="amount">Amount to pay (GH₵)</label>
                <input id="amount" name="amount" type="text" inputMode="decimal" defaultValue={b.amount_pesewas ? String(b.amount_pesewas / 100) : ""} placeholder="e.g. 1200" disabled={paidOnline} />
                {paidOnline && <input type="hidden" name="amount" value={String(b.amount_pesewas! / 100)} />}
                <p className="hint">{paidOnline ? "Paid online, so the amount is fixed." : "Set or change this to send the client a payment link."}</p>
              </div>
              <div style={{ alignSelf: "center" }}>
                <label className="check"><input type="checkbox" name="paid" defaultChecked={!!b.paid_at} disabled={paidOnline} /> Paid</label>
                {paidOnline && <input type="hidden" name="paid" value="on" />}
                <p className="hint">{paidOnline ? "Paid online with Paystack." : "Tick for money received another way (cash, MoMo transfer)."}</p>
              </div>
            </div>
            <div>
              <label className="check"><input type="checkbox" name="email_client" defaultChecked disabled={!!blocker} /> Email the client if I confirm or cancel</label>
              {blocker && <p className="hint">{blocker}</p>}
            </div>
            <div><label htmlFor="notes">Internal notes</label><textarea id="notes" name="notes" defaultValue={b.notes} placeholder="e.g. Paid deposit via MoMo on 3 Dec." /></div>
            <div className="actions"><button className="btn btn-primary">Save</button></div>
          </form>
          {user.role === "admin" && (
            <form action={deleteBooking} style={{ marginTop: 18, borderTop: "1px solid var(--line)", paddingTop: 14 }}>
              <input type="hidden" name="id" value={b.id} />
              <ConfirmButton message="Delete this booking permanently?">Delete booking</ConfirmButton>
            </form>
          )}
        </section>
      </div>
    </>
  );
}
