import Link from "next/link";
import { type Announcement, fmtDate } from "@/lib/content";

const LABEL: Record<Announcement["style"], string> = { urgent: "Important", good: "Good news", info: "Update" };

function Cta({ a }: { a: Announcement }) {
  if (!a.link_url) return null;
  const label = a.link_label || "Learn more";
  return a.link_url.startsWith("/") ? (
    <Link className="btn btn-primary ann-btn" href={a.link_url}>{label} →</Link>
  ) : (
    <a className="btn btn-primary ann-btn" href={a.link_url} target="_blank" rel="noopener noreferrer">{label} ↗</a>
  );
}

export function AnnouncementCard({ a }: { a: Announcement }) {
  const posted = a.starts_on ?? a.created_at;
  const isNew = Date.now() - new Date(posted).getTime() < 7 * 864e5;
  return (
    <article className={`ann ann-${a.style}${a.image_url ? " has-img" : ""}`}>
      {a.image_url && <img className="ann-img" src={a.image_url} alt="" loading="lazy" />}
      <div className="ann-body">
        <div className="ann-meta">
          <span className="ann-tag">{LABEL[a.style]}</span>
          {isNew && <span className="ann-new">New</span>}
          {a.pinned && <span className="ann-pin">Pinned</span>}
          <span className="ann-date">{fmtDate(posted, { day: "numeric", month: "short", year: "numeric" })}</span>
        </div>
        <h3>{a.title}</h3>
        {a.message && <p>{a.message}</p>}
        {a.ends_on && <p className="ann-until">Until {fmtDate(a.ends_on, { day: "numeric", month: "long" })}</p>}
        <Cta a={a} />
      </div>
    </article>
  );
}

/** A section of announcements; renders nothing when there are none. */
export function AnnouncementSection({ items, title = "Latest announcements", more }: { items: Announcement[]; title?: string; more?: boolean }) {
  if (!items.length) return null;
  return (
    <section className="section ann-section" id="announcements" aria-labelledby="ann-heading">
      <div className="container">
        <div className="head-row">
          <div className="section-head">
            <span className="eyebrow">Announcements</span>
            <h2 id="ann-heading">{title}</h2>
          </div>
          {more && <Link className="arrow-link" href="/blog#announcements">All announcements →</Link>}
        </div>
        <div className={`ann-grid n${Math.min(items.length, 3)}`}>
          {items.map((a) => <AnnouncementCard key={a.id} a={a} />)}
        </div>
      </div>
    </section>
  );
}
