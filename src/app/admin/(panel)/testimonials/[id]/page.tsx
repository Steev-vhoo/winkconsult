import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/admin/ConfirmButton";
import { Flash, fmtDateTime, Topbar } from "@/components/admin/ui";
import { requireUser } from "@/lib/auth";
import { type Testimonial } from "@/lib/content";
import { sql } from "@/lib/db";
import { MAX_IMAGE_MB, storageConfigured } from "@/lib/storage";
import { deleteTestimonial, saveTestimonial } from "../../../actions";

export const metadata = { title: "Edit review" };

export default async function EditTestimonial({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await requireUser();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const isNew = id === "new";
  if (!isNew && !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const t: Partial<Testimonial> | undefined = isNew
    ? { status: "published", rating: 5, sort_order: 100, featured: false, detail: "", contact: "", source: "staff" }
    : (await sql<Testimonial[]>`select * from testimonials where id = ${id}`)[0];
  if (!t) notFound();
  const uploads = storageConfigured();

  return (
    <>
      <Link className="back" href="/admin/testimonials">← All reviews</Link>
      <Topbar title={isNew ? "Add testimonial" : `Review by ${t.name}`}
        sub={isNew ? "Add a testimonial a client has shared with you, e.g. on WhatsApp. Only add it with their permission." : `${t.source === "website" ? "Sent from the website" : "Added by staff"} · ${fmtDateTime(t.created_at!)}`}>
        {t.status === "published" && <a className="btn btn-ghost btn-sm" href="/reviews" target="_blank" rel="noopener">View on website ↗</a>}
      </Topbar>
      <Flash sp={sp} messages={{ upload: `Saved, but the photo wasn't uploaded: ${sp.msg ?? ""}` }} />
      <form className="card f" action={saveTestimonial}>
        <input type="hidden" name="id" value={isNew ? "" : t.id} />
        <div><label htmlFor="quote">Review</label><textarea id="quote" name="quote" required defaultValue={t.quote} style={{ minHeight: 140 }} /><p className="hint">You can fix typos, but keep the reviewer&apos;s meaning.</p></div>
        <div className="row3">
          <div><label htmlFor="name">Name shown</label><input id="name" name="name" type="text" required defaultValue={t.name} placeholder="e.g. Ama O." /></div>
          <div><label htmlFor="detail">About them</label><input id="detail" name="detail" type="text" defaultValue={t.detail} placeholder="e.g. RN, now working in the UK" /></div>
          <div>
            <label htmlFor="rating">Stars</label>
            <select id="rating" name="rating" defaultValue={t.rating ?? ""}>
              <option value="">No rating</option>
              {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{"★".repeat(n)} ({n})</option>)}
            </select>
          </div>
        </div>
        <div className="row3">
          <div>
            <label htmlFor="status">Status</label>
            <select id="status" name="status" defaultValue={t.status}>
              <option value="pending">Waiting for approval</option><option value="published">Shown on website</option><option value="hidden">Hidden</option>
            </select>
          </div>
          <div><label htmlFor="sort_order">Order</label><input id="sort_order" name="sort_order" type="number" defaultValue={t.sort_order} /><p className="hint">Lower numbers show first.</p></div>
          <div style={{ alignSelf: "center" }}><label className="check"><input type="checkbox" name="featured" defaultChecked={t.featured} /> Featured (shown first, and on the home page)</label></div>
        </div>
        <div className="row2">
          <div>
            <label htmlFor="photo_file">Photo (optional)</label>
            {t.photo_url && <img src={t.photo_url} alt="Current photo" className="thumb" />}
            <input id="photo_file" name="photo_file" type="file" accept="image/jpeg,image/png,image/webp" disabled={!uploads} />
            <p className="hint">{uploads ? `A square photo works best. JPG, PNG or WebP, up to ${MAX_IMAGE_MB} MB. Only with their permission.` : "Photo uploads need a Vercel Blob store (see README)."}</p>
            {t.photo_url && <label className="check" style={{ marginTop: 6 }}><input type="checkbox" name="remove_photo" /> Remove photo</label>}
          </div>
          <div><label htmlFor="contact">Their phone or email (private)</label><input id="contact" name="contact" type="text" defaultValue={t.contact} /><p className="hint">Never shown on the website.</p></div>
        </div>
        <div className="actions"><button className="btn btn-primary">{isNew ? "Add testimonial" : "Save changes"}</button></div>
      </form>
      {!isNew && (
        <form action={deleteTestimonial} style={{ marginTop: 16 }}>
          <input type="hidden" name="id" value={t.id} />
          <ConfirmButton message="Delete this review permanently?">Delete review</ConfirmButton>
        </form>
      )}
    </>
  );
}
