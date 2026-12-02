import Link from "next/link";
import { Flash, Topbar } from "@/components/admin/ui";
import { requireUser } from "@/lib/auth";
import { announcementState, fmtDate, listAllAnnouncements } from "@/lib/content";

export const metadata = { title: "Announcements" };

const STATE: Record<ReturnType<typeof announcementState>, [string, string]> = {
  live: ["open", "Live"], scheduled: ["pending", "Scheduled"], expired: ["closed", "Ended"], hidden: ["hidden", "Hidden"],
};
const STYLE: Record<string, string> = { urgent: "Important", good: "Good news", info: "Update" };

export default async function Announcements({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireUser();
  const [sp, rows] = await Promise.all([searchParams, listAllAnnouncements()]);
  return (
    <>
      <Topbar title="Announcements" sub="Short adverts and news shown near the top of the Home page and on the Updates page.">
        <Link className="btn btn-green" href="/admin/announcements/new">+ New announcement</Link>
      </Topbar>
      <Flash sp={sp} />
      <div className="table-wrap">
        {rows.length ? (
          <table className="t">
            <thead><tr><th>Announcement</th><th>Type</th><th>Shows</th><th>Status</th></tr></thead>
            <tbody>
              {rows.map((a) => {
                const [cls, label] = STATE[announcementState(a)];
                return (
                  <tr key={a.id}>
                    <td>
                      <Link className="row-link" href={`/admin/announcements/${a.id}`}>{a.title}</Link>
                      <div className="sub">{a.message.length > 110 ? `${a.message.slice(0, 110)}…` : a.message}</div>
                    </td>
                    <td className="nowrap">{STYLE[a.style]}{a.pinned && <div className="sub">Pinned</div>}{a.show_in_bar && <div className="sub">In top bar</div>}</td>
                    <td className="nowrap sub">
                      {a.starts_on ? `From ${fmtDate(a.starts_on)}` : "From now"}<br />{a.ends_on ? `until ${fmtDate(a.ends_on)}` : "no end date"}
                    </td>
                    <td><span className={`pill ${cls}`}>{label}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="empty">No announcements yet. <Link href="/admin/announcements/new">Post the first one</Link>, e.g. “The MOH clearance portal is now open”.</p>
        )}
      </div>
    </>
  );
}
