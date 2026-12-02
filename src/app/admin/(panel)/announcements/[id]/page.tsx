import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/admin/ConfirmButton";
import { Flash, Topbar } from "@/components/admin/ui";
import { AnnouncementCard } from "@/components/site/Announcements";
import { requireUser } from "@/lib/auth";
import { type Announcement, announcementState, getAnnouncement } from "@/lib/content";
import { MAX_IMAGE_MB, storageConfigured } from "@/lib/storage";
import { deleteAnnouncement, saveAnnouncement } from "../../../actions";

export const metadata = { title: "Edit announcement" };

export default async function EditAnnouncement({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await requireUser();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const isNew = id === "new";
  if (!isNew && !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const a: Partial<Announcement> | undefined = isNew
    ? { style: "info", published: true, pinned: false, show_in_bar: false, message: "", link_label: "" }
    : await getAnnouncement(id);
  if (!a) notFound();
  const uploads = storageConfigured();
  const state = isNew ? null : announcementState(a as Announcement);

  return (
    <>
      <Link className="back" href="/admin/announcements">← All announcements</Link>
      <Topbar title={isNew ? "New announcement" : a.title!}
        sub={state ? { live: "Live on the website now.", scheduled: "Scheduled: it will appear on its start date.", expired: "Ended: past its end date, so it's no longer shown.", hidden: "Hidden from the website." }[state] : undefined}>
        {state === "live" && <a className="btn btn-ghost btn-sm" href="/#announcements" target="_blank" rel="noopener">View on website ↗</a>}
      </Topbar>
      <Flash sp={sp} messages={{
        link: "The button link must be a page on this site (starting with /) or a web address.",
        dates: "The end date can't be before the start date.",
        upload: `Saved, but the image wasn't uploaded: ${sp.msg ?? ""}`,
      }} />
      <div className="detail">
        <form className="card f" action={saveAnnouncement}>
          <input type="hidden" name="id" value={isNew ? "" : a.id} />
          <div><label htmlFor="title">Headline</label><input id="title" name="title" type="text" required maxLength={140} defaultValue={a.title} placeholder="e.g. The MOH International Clearance portal is now open" /></div>
          <div>
            <label htmlFor="message">Message</label>
            <textarea id="message" name="message" maxLength={600} defaultValue={a.message} style={{ minHeight: 110 }} placeholder="A sentence or two: what's changed and what people should do." />
            <p className="hint">Keep it short (up to 600 characters). For longer news, write an Update and link to it below.</p>
          </div>
          <div className="row2">
            <div><label htmlFor="link_label">Button text (optional)</label><input id="link_label" name="link_label" type="text" maxLength={40} defaultValue={a.link_label} placeholder="e.g. Apply now" /></div>
            <div><label htmlFor="link_url">Button link</label><input id="link_url" name="link_url" type="text" defaultValue={a.link_url ?? ""} placeholder="https://… or /contact" /><p className="hint">A web address, or a page here such as /contact or /classes.</p></div>
          </div>
          <div>
            <label htmlFor="image_file">Image or flyer (optional)</label>
            {a.image_url && <img src={a.image_url} alt="Current image" className="thumb" />}
            <input id="image_file" name="image_file" type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={!uploads} />
            <p className="hint">{uploads ? `JPG, PNG, WebP or GIF, up to ${MAX_IMAGE_MB} MB.` : "Image uploads need a Vercel Blob store (see README)."}</p>
            {a.image_url && <label className="check" style={{ marginTop: 6 }}><input type="checkbox" name="remove_image" /> Remove image</label>}
          </div>
          <div className="row3">
            <div>
              <label htmlFor="style">Type</label>
              <select id="style" name="style" defaultValue={a.style}>
                <option value="info">Update</option><option value="urgent">Important</option><option value="good">Good news</option>
              </select>
              <p className="hint">Blue, red or green label.</p>
            </div>
            <div><label htmlFor="starts_on">Show from (optional)</label><input id="starts_on" name="starts_on" type="date" defaultValue={a.starts_on ?? ""} /></div>
            <div><label htmlFor="ends_on">Show until (optional)</label><input id="ends_on" name="ends_on" type="date" defaultValue={a.ends_on ?? ""} /><p className="hint">It disappears after this date.</p></div>
          </div>
          <div className="actions" style={{ gap: 18 }}>
            <label className="check"><input type="checkbox" name="published" defaultChecked={a.published} /> Show on website</label>
            <label className="check"><input type="checkbox" name="pinned" defaultChecked={a.pinned} /> Pin to the top</label>
            <label className="check"><input type="checkbox" name="show_in_bar" defaultChecked={a.show_in_bar} /> Also show in the bar at the top of every page</label>
          </div>
          <div className="actions"><button className="btn btn-primary">{isNew ? "Post announcement" : "Save changes"}</button></div>
        </form>
        <section className="card" style={{ marginTop: 0 }}>
          <h2>Preview</h2>
          {isNew ? <p className="hint">Save to see a preview of how it looks on the website.</p> : (
            <div className="ann-preview"><AnnouncementCard a={a as Announcement} /></div>
          )}
          {!isNew && (
            <form action={deleteAnnouncement} style={{ marginTop: 18, borderTop: "1px solid var(--line)", paddingTop: 14 }}>
              <input type="hidden" name="id" value={a.id} />
              <ConfirmButton message="Delete this announcement?">Delete announcement</ConfirmButton>
            </form>
          )}
        </section>
      </div>
    </>
  );
}
