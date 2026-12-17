import { sql } from "./db";

export type Service = {
  id: string; slug: string; title: string; icon: string; summary: string; body_md: string;
  whatsapp_message: string; category: "core" | "partner"; tile_label: string; sort_order: number; published: boolean;
};
export type Faq = { id: string; category: string; question: string; answer_md: string; sort_order: number; published: boolean };
export type Post = {
  id: string; slug: string; title: string; excerpt: string; body_md: string; cover_url: string | null;
  status: "draft" | "published"; published_at: Date | null; created_at: Date; updated_at: Date;
};
export type ClassRow = {
  id: string; title: string; kind: string; description: string; start_date: string | null; schedule: string;
  mode: "Online" | "In person" | "Hybrid"; location: string; capacity: number; price: string;
  status: "open" | "closed"; published: boolean; taken: number; fee_pesewas: number | null;
};

export const listServices = (all = false) =>
  sql<Service[]>`select * from services where ${all} or published order by category, sort_order, title`;

export const getService = (id: string) => sql<Service[]>`select * from services where id = ${id}`.then((r) => r[0]);

export const listFaqs = (all = false) =>
  sql<Faq[]>`select * from faqs where ${all} or published order by sort_order, category, question`;

export const listPublishedPosts = (limit = 50) => sql<Post[]>`
  select * from posts where status = 'published' and published_at <= now()
  order by published_at desc limit ${limit}`;

export const getPublishedPost = (slug: string) => sql<Post[]>`
  select * from posts where slug = ${slug} and status = 'published' and published_at <= now()`.then((r) => r[0]);

/** Classes with the number of seats taken by pending/confirmed bookings. */
export const listClasses = (opts: { publicOnly?: boolean } = {}) => sql<ClassRow[]>`
  select c.*, to_char(c.start_date, 'YYYY-MM-DD') as start_date,
         coalesce((select count(*)::int from bookings b where b.class_id = c.id and b.status in ('pending','confirmed')), 0) as taken
  from classes c
  where ${!opts.publicOnly} or (c.published and c.status = 'open' and (c.start_date is null or c.start_date >= current_date - 7))
  order by c.start_date nulls last, c.title`;

export const getClass = (id: string) => sql<ClassRow[]>`
  select c.*, to_char(c.start_date, 'YYYY-MM-DD') as start_date,
         coalesce((select count(*)::int from bookings b where b.class_id = c.id and b.status in ('pending','confirmed')), 0) as taken
  from classes c where c.id = ${id}`.then((r) => r[0]);

export function slugify(s: string) {
  return s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "item";
}

export function fmtDate(d: Date | string | null, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d.length === 10 ? `${d}T00:00:00Z` : d) : d;
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...opts }).format(date);
}

/* ---------- Announcements ---------- */

export type Announcement = {
  id: string; title: string; message: string; style: "info" | "urgent" | "good";
  link_url: string | null; link_label: string; image_url: string | null;
  pinned: boolean; show_in_bar: boolean; starts_on: string | null; ends_on: string | null;
  published: boolean; created_at: Date; updated_at: Date;
};

const ANN_COLS = sql`id, title, message, style, link_url, link_label, image_url, pinned, show_in_bar,
  to_char(starts_on, 'YYYY-MM-DD') as starts_on, to_char(ends_on, 'YYYY-MM-DD') as ends_on, published, created_at, updated_at`;

/** Announcements visible today (Ghana time = GMT), pinned first, then newest. */
export const listLiveAnnouncements = (limit = 20) => sql<Announcement[]>`
  select ${ANN_COLS} from announcements
  where published and (starts_on is null or starts_on <= current_date) and (ends_on is null or ends_on >= current_date)
  order by pinned desc, coalesce(starts_on, created_at::date) desc, created_at desc
  limit ${limit}`;

export const listAllAnnouncements = () => sql<Announcement[]>`
  select ${ANN_COLS} from announcements order by pinned desc, created_at desc`;

export const getAnnouncement = (id: string) => sql<Announcement[]>`select ${ANN_COLS} from announcements where id = ${id}`.then((r) => r[0]);

/** Where an announcement stands today, for the dashboard. */
export function announcementState(a: Pick<Announcement, "published" | "starts_on" | "ends_on">): "live" | "scheduled" | "expired" | "hidden" {
  const today = new Date().toISOString().slice(0, 10);
  if (!a.published) return "hidden";
  if (a.starts_on && a.starts_on > today) return "scheduled";
  if (a.ends_on && a.ends_on < today) return "expired";
  return "live";
}

/* ---------- Reviews & testimonials ---------- */

export type Testimonial = {
  id: string; name: string; detail: string; quote: string; rating: number | null; photo_url: string | null;
  status: "pending" | "published" | "hidden"; source: "website" | "staff"; featured: boolean; sort_order: number;
  contact: string; created_at: Date; updated_at: Date;
};

/** Published reviews: featured first, then by order, then newest. */
export const listPublishedTestimonials = (limit = 200) => sql<Testimonial[]>`
  select * from testimonials where status = 'published'
  order by featured desc, sort_order, created_at desc limit ${limit}`;

export const testimonialStats = () => sql<{ n: number; avg: number | null }[]>`
  select count(*)::int as n, round(avg(rating)::numeric, 1)::float as avg
  from testimonials where status = 'published' and rating is not null`.then((r) => r[0]);
