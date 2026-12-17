import type { Metadata } from "next";
import { CtaBand, PageHero } from "@/components/site/CtaBand";
import { ReviewForm } from "@/components/site/Forms";
import { ReviewCard, Stars } from "@/components/site/ReviewCard";
import { listPublishedTestimonials, testimonialStats } from "@/lib/content";
import { getSettings } from "@/lib/settings";

export const revalidate = 300;
export const metadata: Metadata = {
  title: "Reviews & Testimonials",
  description: "What Ghanaian nurses and midwives say about WiNK CONSULT, and a place to share your own experience.",
};

export default async function Reviews() {
  const [s, reviews, stats] = await Promise.all([getSettings(), listPublishedTestimonials(), testimonialStats()]);
  return (
    <>
      <PageHero eyebrow="Reviews & testimonials" title="What our nurses and midwives say"
        lead="Real experiences from the people we've walked with, at home and in the diaspora." />
      <section className="section">
        <div className="container">
          {stats.n > 0 && stats.avg && (
            <div className="review-summary" style={{ marginTop: 0, marginBottom: 32 }}>
              <b>{stats.avg.toFixed(1)}</b><Stars rating={Math.round(stats.avg)} />
              <span>from {stats.n} review{stats.n === 1 ? "" : "s"}</span>
            </div>
          )}
          {reviews.length ? (
            <div className="review-grid">{reviews.map((t) => <ReviewCard key={t.id} t={t} />)}</div>
          ) : (
            <p className="empty">No reviews yet. Be the first to share your experience below.</p>
          )}
        </div>
      </section>
      <section className="section section-alt" id="write" style={{ scrollMarginTop: 72 }}>
        <div className="container contact-grid">
          <div>
            <span className="eyebrow">Share your experience</span>
            <h2>Did we help you on your journey?</h2>
            <p className="lead">Your review helps other nurses and midwives choose with confidence. It only takes a minute.</p>
          </div>
          <div className="panel" style={{ background: "#fff" }}><ReviewForm /></div>
        </div>
      </section>
      <CtaBand settings={s} />
    </>
  );
}
