import Link from "next/link";
import { AutoSubmitSelect } from "@/components/admin/ConfirmButton";
import { Flash, fmtDateTime, StatusTabs, Topbar } from "@/components/admin/ui";
import { requireUser } from "@/lib/auth";
import { type Testimonial } from "@/lib/content";
import { sql } from "@/lib/db";
import { setTestimonialStatus } from "../../actions";

export const metadata = { title: "Reviews" };

const OPTS: [string, string][] = [["pending", "Waiting for approval"], ["published", "Shown on website"], ["hidden", "Hidden"]];

export default async function Testimonials({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireUser();
  const sp = await searchParams;
  const status = ["pending", "published", "hidden"].includes(sp.status ?? "") ? sp.status! : sp.status === "all" ? "all" : "pending";
  const [rows, counts] = await Promise.all([
    sql<Testimonial[]>`select * from testimonials where (${status} = 'all' or status = ${status})
      order by featured desc, sort_order, created_at desc limit 300`,
    sql<{ status: string; n: number }[]>`select status, count(*)::int as n from testimonials group by status`,
  ]);
  const c = Object.fromEntries(counts.map((r) => [r.status, r.n])) as Record<string, number>;

  return (
    <>
      <Topbar title="Reviews & testimonials" sub="Reviews sent from the website wait here for approval. You can also add testimonials yourself.">
        <Link className="btn btn-green" href="/admin/testimonials/new">+ Add testimonial</Link>
      </Topbar>
      <Flash sp={sp} />
      <div className="filters">
        <StatusTabs base="/admin/testimonials" current={status} items={[
          ["pending", "Waiting", c.pending ?? 0], ["published", "On website", c.published ?? 0], ["hidden", "Hidden", c.hidden ?? 0], ["all", "All"],
        ]} />
      </div>
      <div className="table-wrap">
        {rows.length ? (
          <table className="t">
            <thead><tr><th>Review</th><th>By</th><th>Rating</th><th>Received</th><th>Status</th></tr></thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id}>
                  <td style={{ maxWidth: 420 }}>
                    <Link className="row-link" href={`/admin/testimonials/${t.id}`}>{t.quote.length > 140 ? `${t.quote.slice(0, 140)}…` : t.quote}</Link>
                    {t.featured && <div className="sub">★ Featured</div>}
                  </td>
                  <td>{t.name}{t.detail && <div className="sub">{t.detail}</div>}</td>
                  <td className="nowrap" style={{ color: "#F5B82E" }}>{t.rating ? "★".repeat(t.rating) : <span className="sub">–</span>}</td>
                  <td className="nowrap sub">{fmtDateTime(t.created_at)}<div>{t.source === "website" ? "From website" : "Added by staff"}</div></td>
                  <td>
                    <form action={setTestimonialStatus}>
                      <input type="hidden" name="id" value={t.id} />
                      <AutoSubmitSelect name="status" defaultValue={t.status} options={OPTS} label={`Status for review by ${t.name}`} />
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="empty">{status === "pending" ? "No reviews waiting for approval." : "No reviews here yet."}</p>}
      </div>
    </>
  );
}
