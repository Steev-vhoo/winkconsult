import type { Testimonial } from "@/lib/content";

export function Stars({ rating }: { rating: number }) {
  return (
    <span className="stars" role="img" aria-label={`${rating} out of 5 stars`}>
      {"★".repeat(rating)}<span className="off">{"★".repeat(5 - rating)}</span>
    </span>
  );
}

export function ReviewCard({ t }: { t: Testimonial }) {
  const initials = t.name.split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();
  return (
    <figure className="review" style={{ margin: 0 }}>
      {t.rating && <Stars rating={t.rating} />}
      <blockquote>{t.quote}</blockquote>
      <figcaption className="review-by">
        {t.photo_url ? <img src={t.photo_url} alt="" /> : <span className="avatar" aria-hidden="true">{initials}</span>}
        <div><strong>{t.name}</strong>{t.detail && <span>{t.detail}</span>}</div>
      </figcaption>
    </figure>
  );
}
