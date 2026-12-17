"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { destroySession, hashPassword, login, requireUser } from "@/lib/auth";
import { slugify } from "@/lib/content";
import { sql } from "@/lib/db";
import { ICON_NAMES } from "@/lib/icons";
import { isEmail } from "@/lib/email";
import { type BookingEmailKind, sendBookingEmail } from "@/lib/client-email";
import { notifyNewEnquiry } from "@/lib/notify";
import { newPayToken, parseGhs } from "@/lib/payments";
import { getSettings, saveSettings, type SiteSettings } from "@/lib/settings";
import { deleteImage, hasFile, uploadImage, type UploadResult } from "@/lib/storage";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const bool = (f: FormData, k: string) => f.get(k) === "on" || f.get(k) === "true";
const uuid = z.string().uuid();

function refreshSite() {
  revalidatePath("/", "layout");
}

/* ---------- Auth ---------- */

export async function loginAction(_: { error?: string; email?: string } | null, form: FormData) {
  const res = await login(str(form, "email"), String(form.get("password") ?? ""));
  if (!res.ok) return { error: res.error, email: str(form, "email") };
  redirect("/admin");
}

export async function logoutAction() {
  await destroySession();
  redirect("/admin/login");
}

export async function changePasswordAction(_: { ok?: boolean; error?: string } | null, form: FormData) {
  const user = await requireUser();
  const current = String(form.get("current") ?? "");
  const next = String(form.get("next") ?? "");
  if (next.length < 10) return { error: "New password must be at least 10 characters." };
  if (next !== String(form.get("confirm") ?? "")) return { error: "The new passwords don't match." };
  const bcrypt = (await import("bcryptjs")).default;
  const [row] = await sql<{ password_hash: string }[]>`select password_hash from users where id = ${user.id}`;
  if (!row || !(await bcrypt.compare(current, row.password_hash))) return { error: "Your current password is incorrect." };
  await sql`update users set password_hash = ${await hashPassword(next)} where id = ${user.id}`;
  return { ok: true };
}

/* ---------- Enquiries ---------- */

const ENQ_STATUS = z.enum(["new", "in_progress", "done", "archived"]);

export async function updateEnquiry(form: FormData) {
  await requireUser();
  const id = uuid.parse(str(form, "id"));
  const status = ENQ_STATUS.parse(str(form, "status"));
  const notes = str(form, "notes").slice(0, 5000);
  await sql`update enquiries set status = ${status}, notes = ${notes}, updated_at = now() where id = ${id}`;
  revalidatePath("/admin", "layout");
  redirect(`/admin/enquiries/${id}?saved=1`);
}

export async function setEnquiryStatus(form: FormData) {
  await requireUser();
  const id = uuid.parse(str(form, "id"));
  const status = ENQ_STATUS.parse(str(form, "status"));
  await sql`update enquiries set status = ${status}, updated_at = now() where id = ${id}`;
  revalidatePath("/admin", "layout");
}

export async function deleteEnquiry(form: FormData) {
  await requireUser("admin");
  await sql`delete from enquiries where id = ${uuid.parse(str(form, "id"))}`;
  revalidatePath("/admin", "layout");
  redirect("/admin/enquiries?deleted=1");
}

/* ---------- Bookings ---------- */

const BOOK_STATUS = z.enum(["pending", "confirmed", "cancelled", "completed"]);

/** After staff confirm or cancel a booking, email the client (once per kind). Returns a flash flag. */
async function emailStatusChange(id: string, from: string | undefined, to: string) {
  if (from === to || (to !== "confirmed" && to !== "cancelled")) return "";
  const r = await sendBookingEmail(id, to).catch((e) => ({ ok: false as const, error: String(e) }));
  return r.ok ? "emailed" : "error" in r ? "emailfail" : "";
}

export async function updateBooking(form: FormData) {
  await requireUser();
  const id = uuid.parse(str(form, "id"));
  const status = BOOK_STATUS.parse(str(form, "status"));
  const [prev] = await sql<{ status: string }[]>`select status from bookings where id = ${id}`;
  const notes = str(form, "notes").slice(0, 5000);
  let amount: number | null;
  try {
    amount = parseGhs(str(form, "amount"));
  } catch {
    redirect(`/admin/bookings/${id}?error=amount`);
  }
  const paid = bool(form, "paid");
  await sql`update bookings set status = ${status}, notes = ${notes}, amount_pesewas = ${amount},
    pay_token = coalesce(pay_token, ${newPayToken()}),
    -- "Paid" can be ticked for money received another way (cash, MoMo). A Paystack payment can't be unticked.
    paid_at = case when ${paid} then coalesce(paid_at, now())
                   when exists (select 1 from payments p where p.booking_id = bookings.id and p.status = 'success') then paid_at
                   else null end,
    updated_at = now() where id = ${id}`;
  revalidatePath("/", "layout");
  const mail = bool(form, "email_client") ? await emailStatusChange(id, prev?.status, status) : "";
  redirect(`/admin/bookings/${id}?saved=1${mail ? `&mail=${mail}` : ""}`);
}

export async function setBookingStatus(form: FormData) {
  await requireUser();
  const id = uuid.parse(str(form, "id"));
  const status = BOOK_STATUS.parse(str(form, "status"));
  const [prev] = await sql<{ status: string }[]>`select status from bookings where id = ${id}`;
  await sql`update bookings set status = ${status}, updated_at = now() where id = ${id}`;
  await emailStatusChange(id, prev?.status, status);
  revalidatePath("/", "layout");
}

const MANUAL_EMAILS = z.enum(["received", "confirmed", "cancelled", "paid", "payment_link"]);

/** Staff button: email (or re-email) the client a booking message. */
export async function emailBookingClient(form: FormData) {
  await requireUser();
  const id = uuid.parse(str(form, "id"));
  const kind = MANUAL_EMAILS.parse(str(form, "kind")) as BookingEmailKind;
  const r = await sendBookingEmail(id, kind, { force: true });
  const msg = r.ok ? "" : "skipped" in r ? r.skipped : r.error;
  redirect(`/admin/bookings/${id}?mail=${r.ok ? "emailed" : "emailfail"}${msg ? `&msg=${encodeURIComponent(msg)}` : ""}`);
}

export async function deleteBooking(form: FormData) {
  await requireUser("admin");
  await sql`delete from bookings where id = ${uuid.parse(str(form, "id"))}`;
  revalidatePath("/", "layout");
  redirect("/admin/bookings?deleted=1");
}

/* ---------- Classes ---------- */

const classSchema = z.object({
  title: z.string().min(2).max(160),
  kind: z.string().min(1).max(40),
  description: z.string().max(2000),
  start_date: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]),
  schedule: z.string().max(200),
  mode: z.enum(["Online", "In person", "Hybrid"]),
  location: z.string().max(200),
  capacity: z.coerce.number().int().min(0).max(10000),
  price: z.string().max(80),
  status: z.enum(["open", "closed"]),
  fee: z.string().max(20),
});

export async function saveClass(form: FormData) {
  await requireUser();
  const id = str(form, "id");
  const d = classSchema.parse(Object.fromEntries(Object.keys(classSchema.shape).map((k) => [k, str(form, k)])));
  const published = bool(form, "published");
  const start = d.start_date || null;
  let fee: number | null;
  try {
    fee = parseGhs(d.fee);
  } catch {
    redirect(`/admin/classes/${id || "new"}?error=fee`);
  }
  if (id) {
    await sql`update classes set title=${d.title}, kind=${d.kind}, description=${d.description}, start_date=${start}, schedule=${d.schedule},
      mode=${d.mode}, location=${d.location}, capacity=${d.capacity}, price=${d.price}, status=${d.status}, published=${published},
      fee_pesewas=${fee}, updated_at=now()
      where id = ${uuid.parse(id)}`;
  } else {
    await sql`insert into classes (title, kind, description, start_date, schedule, mode, location, capacity, price, status, published, fee_pesewas)
      values (${d.title}, ${d.kind}, ${d.description}, ${start}, ${d.schedule}, ${d.mode}, ${d.location}, ${d.capacity}, ${d.price}, ${d.status}, ${published}, ${fee})`;
  }
  refreshSite();
  redirect("/admin/classes?saved=1");
}

export async function deleteClass(form: FormData) {
  await requireUser("admin");
  await sql`delete from classes where id = ${uuid.parse(str(form, "id"))}`;
  refreshSite();
  redirect("/admin/classes?deleted=1");
}

/* ---------- Services ---------- */

export async function saveService(form: FormData) {
  await requireUser("admin");
  const id = str(form, "id");
  const title = z.string().min(2).max(160).parse(str(form, "title"));
  const slug = slugify(str(form, "slug") || title);
  const icon = z.enum(ICON_NAMES as [string, ...string[]]).catch("shield").parse(str(form, "icon"));
  const category = z.enum(["core", "partner"]).parse(str(form, "category"));
  const v = {
    summary: str(form, "summary").slice(0, 600), body: str(form, "body_md").slice(0, 20000),
    wa: str(form, "whatsapp_message").slice(0, 500), tile: str(form, "tile_label").slice(0, 40),
    order: z.coerce.number().int().catch(0).parse(str(form, "sort_order")), published: bool(form, "published"),
  };
  try {
    if (id) {
      await sql`update services set slug=${slug}, title=${title}, icon=${icon}, summary=${v.summary}, body_md=${v.body}, whatsapp_message=${v.wa},
        category=${category}, tile_label=${v.tile}, sort_order=${v.order}, published=${v.published}, updated_at=now() where id=${uuid.parse(id)}`;
    } else {
      await sql`insert into services (slug, title, icon, summary, body_md, whatsapp_message, category, tile_label, sort_order, published)
        values (${slug}, ${title}, ${icon}, ${v.summary}, ${v.body}, ${v.wa}, ${category}, ${v.tile}, ${v.order}, ${v.published})`;
    }
  } catch (e) {
    if ((e as { code?: string }).code === "23505") redirect(`/admin/services/${id || "new"}?error=slug`);
    throw e;
  }
  refreshSite();
  redirect("/admin/services?saved=1");
}

export async function deleteService(form: FormData) {
  await requireUser("admin");
  await sql`delete from services where id = ${uuid.parse(str(form, "id"))}`;
  refreshSite();
  redirect("/admin/services?deleted=1");
}

/* ---------- FAQs ---------- */

export async function saveFaq(form: FormData) {
  await requireUser("admin");
  const id = str(form, "id");
  const category = z.string().min(1).max(120).parse(str(form, "category"));
  const question = z.string().min(3).max(400).parse(str(form, "question"));
  const answer = z.string().min(1).max(10000).parse(str(form, "answer_md"));
  const order = z.coerce.number().int().catch(0).parse(str(form, "sort_order"));
  const published = bool(form, "published");
  if (id) {
    await sql`update faqs set category=${category}, question=${question}, answer_md=${answer}, sort_order=${order}, published=${published}, updated_at=now() where id=${uuid.parse(id)}`;
  } else {
    await sql`insert into faqs (category, question, answer_md, sort_order, published) values (${category}, ${question}, ${answer}, ${order}, ${published})`;
  }
  refreshSite();
  redirect("/admin/faqs?saved=1");
}

export async function deleteFaq(form: FormData) {
  await requireUser("admin");
  await sql`delete from faqs where id = ${uuid.parse(str(form, "id"))}`;
  refreshSite();
  redirect("/admin/faqs?deleted=1");
}

/* ---------- Posts ---------- */

export async function savePost(form: FormData) {
  const user = await requireUser();
  const id = str(form, "id");
  const title = z.string().min(2).max(200).parse(str(form, "title"));
  const slug = slugify(str(form, "slug") || title);
  const status = z.enum(["draft", "published"]).parse(str(form, "status"));
  const cover = str(form, "cover_url");
  let coverUrl = cover ? z.string().url().refine((u) => /^https:\/\//.test(u) || u.startsWith("/"), "Use an https:// link").parse(cover) : null;
  if (bool(form, "remove_cover")) coverUrl = null;
  const oldCover = id ? (await sql<{ cover_url: string | null }[]>`select cover_url from posts where id = ${uuid.parse(id)}`)[0]?.cover_url ?? null : null;
  // A failed upload never loses the article: save everything else and report the problem.
  let uploadError = "";
  const coverFile = form.get("cover_file");
  if (hasFile(coverFile)) {
    const up = await uploadImage(coverFile, "posts");
    if (up.ok) coverUrl = up.url;
    else uploadError = up.error;
  }
  const excerpt = str(form, "excerpt").slice(0, 400);
  const body = str(form, "body_md").slice(0, 100000);
  const dateRaw = str(form, "published_at");
  const publishedAt = status === "published" ? (dateRaw ? new Date(`${dateRaw}T08:00:00Z`) : new Date()) : null;
  let newId = id;
  try {
    if (id) {
      await sql`update posts set title=${title}, slug=${slug}, status=${status}, cover_url=${coverUrl}, excerpt=${excerpt}, body_md=${body},
        published_at = case when ${status}::text = 'published' then coalesce(${dateRaw ? publishedAt : null}::timestamptz, published_at, now()) else published_at end,
        updated_at=now() where id=${uuid.parse(id)}`;
    } else {
      const [row] = await sql<{ id: string }[]>`insert into posts (title, slug, status, cover_url, excerpt, body_md, published_at, author_id)
        values (${title}, ${slug}, ${status}, ${coverUrl}, ${excerpt}, ${body}, ${publishedAt}, ${user.id}) returning id`;
      newId = row.id;
    }
  } catch (e) {
    if ((e as { code?: string }).code === "23505") redirect(`/admin/posts/${id || "new"}?error=slug`);
    throw e;
  }
  if (oldCover && oldCover !== coverUrl) await deleteImage(oldCover);
  refreshSite();
  redirect(`/admin/posts/${newId}?${uploadError ? `error=upload&msg=${encodeURIComponent(uploadError)}` : "saved=1"}`);
}

export async function deletePost(form: FormData) {
  await requireUser();
  const [gone] = await sql<{ cover_url: string | null }[]>`delete from posts where id = ${uuid.parse(str(form, "id"))} returning cover_url`;
  await deleteImage(gone?.cover_url);
  refreshSite();
  redirect("/admin/posts?deleted=1");
}

/* ---------- Announcements ---------- */

const dateOrNull = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/** A button link: a page on this site (/…) or an https:// address. */
function safeLink(raw: string) {
  if (!raw) return null;
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw.slice(0, 300);
  const v = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString().slice(0, 500) : null;
  } catch {
    return null;
  }
}

export async function saveAnnouncement(form: FormData) {
  const user = await requireUser();
  const id = str(form, "id");
  const title = z.string().min(3).max(140).parse(str(form, "title"));
  const message = str(form, "message").slice(0, 600);
  const style = z.enum(["info", "urgent", "good"]).catch("info").parse(str(form, "style"));
  const linkRaw = str(form, "link_url");
  const link = safeLink(linkRaw);
  if (linkRaw && !link) redirect(`/admin/announcements/${id || "new"}?error=link`);
  const linkLabel = str(form, "link_label").slice(0, 40);
  const starts = dateOrNull(str(form, "starts_on"));
  const ends = dateOrNull(str(form, "ends_on"));
  if (starts && ends && ends < starts) redirect(`/admin/announcements/${id || "new"}?error=dates`);
  const flags = { pinned: bool(form, "pinned"), bar: bool(form, "show_in_bar"), published: bool(form, "published") };

  const old = id ? (await sql<{ image_url: string | null }[]>`select image_url from announcements where id = ${uuid.parse(id)}`)[0] : undefined;
  let image = bool(form, "remove_image") ? null : old?.image_url ?? null;
  let uploadError = "";
  const file = form.get("image_file");
  if (hasFile(file)) {
    const up = await uploadImage(file, "announcements");
    if (up.ok) image = up.url;
    else uploadError = up.error;
  }

  let annId = id;
  if (id) {
    await sql`update announcements set title=${title}, message=${message}, style=${style}, link_url=${link}, link_label=${linkLabel},
      image_url=${image}, pinned=${flags.pinned}, show_in_bar=${flags.bar}, starts_on=${starts}, ends_on=${ends},
      published=${flags.published}, updated_at=now() where id=${uuid.parse(id)}`;
  } else {
    const [row] = await sql<{ id: string }[]>`insert into announcements
      (title, message, style, link_url, link_label, image_url, pinned, show_in_bar, starts_on, ends_on, published, author_id)
      values (${title}, ${message}, ${style}, ${link}, ${linkLabel}, ${image}, ${flags.pinned}, ${flags.bar}, ${starts}, ${ends}, ${flags.published}, ${user.id})
      returning id`;
    annId = row.id;
  }
  if (old?.image_url && old.image_url !== image) await deleteImage(old.image_url);
  refreshSite();
  redirect(`/admin/announcements/${annId}?${uploadError ? `error=upload&msg=${encodeURIComponent(uploadError)}` : "saved=1"}`);
}

export async function deleteAnnouncement(form: FormData) {
  await requireUser();
  const [gone] = await sql<{ image_url: string | null }[]>`delete from announcements where id = ${uuid.parse(str(form, "id"))} returning image_url`;
  await deleteImage(gone?.image_url);
  refreshSite();
  redirect("/admin/announcements?deleted=1");
}

/* ---------- Settings ---------- */

/** Accepts a profile link (or a bare handle) for one of the given sites; anything else is dropped. */
function socialLink(raw: string, hosts: string[]) {
  if (!raw) return "";
  const v = /^https?:\/\//i.test(raw) ? raw : /^[\w.]+$/.test(raw.replace(/^@/, "")) ? `https://www.${hosts[0]}/${raw.replace(/^@/, "")}` : `https://${raw}`;
  try {
    const u = new URL(v);
    const host = u.hostname.replace(/^(www|m|web)\./, "");
    return hosts.includes(host) ? `https://www.${host}${u.pathname}${u.search}`.slice(0, 200) : "";
  } catch {
    return "";
  }
}

const time = z.string().regex(/^\d{2}:\d{2}$/);

export async function saveSettingsAction(form: FormData) {
  await requireUser("admin");
  const cur = await getSettings();
  const day = (p: string) => ({ open: time.catch("09:00").parse(str(form, `${p}_open`)), close: time.catch("17:00").parse(str(form, `${p}_close`)), closed: bool(form, `${p}_closed`) });
  const group = str(form, "whatsappGroup");
  const channel = str(form, "whatsappChannel");
  const next: SiteSettings = {
    banner: str(form, "banner").slice(0, 200),
    hero: {
      title: str(form, "hero_title") || cur.hero.title, accent: str(form, "hero_accent"), lead: str(form, "hero_lead").slice(0, 600),
      image: bool(form, "remove_hero_image") ? "" : cur.hero.image,
    },
    brand: { tagline: str(form, "tagline"), hashtag: str(form, "hashtag") },
    about: { intro: str(form, "about_intro").slice(0, 1000), vision: str(form, "vision").slice(0, 1000), mission: str(form, "mission").slice(0, 1500) },
    contact: {
      whatsapp: z.string().min(7).max(30).parse(str(form, "whatsapp")),
      phone: str(form, "phone").slice(0, 30),
      email: z.union([z.literal(""), z.string().email()]).parse(str(form, "email")),
      tiktok: str(form, "tiktok").replace(/^@/, "").slice(0, 60),
      instagram: socialLink(str(form, "instagram"), ["instagram.com"]),
      facebook: socialLink(str(form, "facebook"), ["facebook.com", "fb.com", "fb.me"]),
      whatsappGroup: group && /^https:\/\/chat\.whatsapp\.com\//.test(group) ? group : "",
      whatsappChannel: /^https:\/\/(www\.)?whatsapp\.com\/channel\/[\w-]+\/?$/.test(channel) ? channel.slice(0, 200) : "",
      address: str(form, "address").slice(0, 300),
    },
    hours: { weekdays: day("weekdays"), saturday: day("saturday"), sunday: day("sunday") },
    destinations: str(form, "destinations").split(/\r?\n/).map((x) => x.trim()).filter(Boolean).slice(0, 12),
    notify: { emails: [] },
    payments: { consultationFee: 0 },
    clientEmails: { enabled: bool(form, "client_emails") },
  };
  try {
    next.payments.consultationFee = parseGhs(str(form, "consultation_fee")) ?? 0;
  } catch {
    redirect("/admin/settings?error=fee");
  }
  const emails = str(form, "notify_emails").split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
  const bad = emails.find((x) => !isEmail(x));
  if (bad) redirect(`/admin/settings?error=email&bad=${encodeURIComponent(bad.slice(0, 80))}`);
  next.notify.emails = [...new Set(emails)].slice(0, 10);
  const heroFile = form.get("hero_file");
  if (hasFile(heroFile)) {
    const up = await uploadImage(heroFile, "site");
    if (!up.ok) redirect(`/admin/settings?error=upload&msg=${encodeURIComponent(up.error)}`);
    next.hero.image = up.url;
  }
  await saveSettings(next);
  if (cur.hero.image && cur.hero.image !== next.hero.image) await deleteImage(cur.hero.image);
  refreshSite();
  redirect("/admin/settings?saved=1");
}

/* ---------- Images in the Markdown editor ---------- */

export async function uploadEditorImage(form: FormData): Promise<UploadResult> {
  await requireUser();
  const file = form.get("file");
  if (!hasFile(file)) return { ok: false, error: "Choose an image first." };
  return uploadImage(file, "posts");
}

/* ---------- Email alerts ---------- */

export async function sendTestAlert() {
  await requireUser("admin");
  const { alertRecipients } = await import("@/lib/notify");
  const { sendEmail } = await import("@/lib/email");
  const to = await alertRecipients();
  const res = await sendEmail({
    to,
    subject: "Test alert from the WiNK CONSULT website",
    text: "Email alerts are working. You'll get a message like this whenever someone sends an enquiry on the website.",
    html: "<p style=\"font-family:Arial,sans-serif\">Email alerts are working. You'll get a message like this whenever someone sends an enquiry on the website.</p>",
  });
  redirect(res.ok ? `/admin/settings?test=sent&to=${encodeURIComponent(to.join(", "))}#alerts` : `/admin/settings?test=failed&msg=${encodeURIComponent(res.error)}#alerts`);
}

export async function resendEnquiryAlert(form: FormData) {
  await requireUser();
  const id = uuid.parse(str(form, "id"));
  const res = await notifyNewEnquiry(id, { force: true });
  revalidatePath(`/admin/enquiries/${id}`);
  redirect(`/admin/enquiries/${id}?${res.ok ? "alert=sent" : "alert=failed"}`);
}

/* ---------- Users ---------- */

export async function createUserAction(_: { ok?: boolean; error?: string; values?: Record<string, string> } | null, form: FormData) {
  await requireUser("admin");
  const parsed = z.object({
    name: z.string().trim().min(2, "Enter a name").max(120),
    email: z.string().trim().toLowerCase().email("Enter a valid email"),
    password: z.string().min(10, "Temporary password must be at least 10 characters"),
    role: z.enum(["admin", "staff"]),
  }).safeParse({ name: str(form, "name"), email: str(form, "email"), password: String(form.get("password") ?? ""), role: str(form, "role") });
  const values = { name: str(form, "name"), email: str(form, "email"), role: str(form, "role") };
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const d = parsed.data;
  try {
    await sql`insert into users (email, name, password_hash, role) values (${d.email}, ${d.name}, ${await hashPassword(d.password)}, ${d.role})`;
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return { error: "A user with that email already exists.", values };
    throw e;
  }
  revalidatePath("/admin/users");
  return { ok: true };
}

export async function updateUserAction(form: FormData) {
  const me = await requireUser("admin");
  const id = uuid.parse(str(form, "id"));
  const op = str(form, "op");
  if (id === me.id && op !== "reset") redirect("/admin/users?error=self");
  if (op === "deactivate") {
    await sql`update users set active = false where id = ${id}`;
    await sql`delete from sessions where user_id = ${id}`;
  } else if (op === "activate") {
    await sql`update users set active = true where id = ${id}`;
  } else if (op === "role") {
    await sql`update users set role = ${z.enum(["admin", "staff"]).parse(str(form, "role"))} where id = ${id}`;
  } else if (op === "reset") {
    const pw = z.string().min(10).safeParse(String(form.get("password") ?? ""));
    if (!pw.success) redirect("/admin/users?error=password");
    await sql`update users set password_hash = ${await hashPassword(pw.data)} where id = ${id}`;
    await sql`delete from sessions where user_id = ${id} and ${id !== me.id}`;
  }
  revalidatePath("/admin/users");
  redirect("/admin/users?saved=1");
}

/* ---------- Reviews & testimonials ---------- */

const T_STATUS = z.enum(["pending", "published", "hidden"]);

export async function saveTestimonial(form: FormData) {
  await requireUser();
  const id = str(form, "id");
  const name = z.string().min(2).max(80).parse(str(form, "name"));
  const quote = z.string().min(3).max(2000).parse(str(form, "quote"));
  const detail = str(form, "detail").slice(0, 120);
  const ratingRaw = str(form, "rating");
  const rating = ratingRaw ? z.coerce.number().int().min(1).max(5).parse(ratingRaw) : null;
  const status = T_STATUS.parse(str(form, "status"));
  const order = z.coerce.number().int().catch(100).parse(str(form, "sort_order"));
  const featured = bool(form, "featured");
  const contact = str(form, "contact").slice(0, 200);

  const old = id ? (await sql<{ photo_url: string | null }[]>`select photo_url from testimonials where id = ${uuid.parse(id)}`)[0] : undefined;
  let photo = bool(form, "remove_photo") ? null : old?.photo_url ?? null;
  let uploadError = "";
  const file = form.get("photo_file");
  if (hasFile(file)) {
    const up = await uploadImage(file, "testimonials");
    if (up.ok) photo = up.url;
    else uploadError = up.error;
  }

  let tId = id;
  if (id) {
    await sql`update testimonials set name=${name}, quote=${quote}, detail=${detail}, rating=${rating}, status=${status},
      sort_order=${order}, featured=${featured}, contact=${contact}, photo_url=${photo}, updated_at=now() where id=${uuid.parse(id)}`;
  } else {
    const [row] = await sql<{ id: string }[]>`insert into testimonials (name, quote, detail, rating, status, sort_order, featured, contact, photo_url, source)
      values (${name}, ${quote}, ${detail}, ${rating}, ${status}, ${order}, ${featured}, ${contact}, ${photo}, 'staff') returning id`;
    tId = row.id;
  }
  if (old?.photo_url && old.photo_url !== photo) await deleteImage(old.photo_url);
  refreshSite();
  redirect(`/admin/testimonials/${tId}?${uploadError ? `error=upload&msg=${encodeURIComponent(uploadError)}` : "saved=1"}`);
}

export async function setTestimonialStatus(form: FormData) {
  await requireUser();
  await sql`update testimonials set status = ${T_STATUS.parse(str(form, "status"))}, updated_at = now() where id = ${uuid.parse(str(form, "id"))}`;
  refreshSite();
}

export async function deleteTestimonial(form: FormData) {
  await requireUser();
  const [gone] = await sql<{ photo_url: string | null }[]>`delete from testimonials where id = ${uuid.parse(str(form, "id"))} returning photo_url`;
  await deleteImage(gone?.photo_url);
  refreshSite();
  redirect("/admin/testimonials?deleted=1");
}
