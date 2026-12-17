import { Flash, Topbar } from "@/components/admin/ui";
import { requireUser } from "@/lib/auth";
import { type DayHours, getSettings } from "@/lib/settings";
import { emailConfigured } from "@/lib/email";
import { paystackConfigured, paystackTestMode } from "@/lib/payments";
import { MAX_IMAGE_MB, storageConfigured } from "@/lib/storage";
import { saveSettingsAction, sendTestAlert } from "../../actions";

export const metadata = { title: "Site settings" };

function Day({ id, label, d }: { id: string; label: string; d: DayHours }) {
  return (
    <div className="row3" style={{ alignItems: "end" }}>
      <div><label htmlFor={`${id}_open`}>{label}: opens</label><input id={`${id}_open`} name={`${id}_open`} type="time" defaultValue={d.open} /></div>
      <div><label htmlFor={`${id}_close`}>Closes</label><input id={`${id}_close`} name={`${id}_close`} type="time" defaultValue={d.close} /></div>
      <div style={{ paddingBottom: 10 }}><label className="check"><input type="checkbox" name={`${id}_closed`} defaultChecked={d.closed} /> Closed all day</label></div>
    </div>
  );
}

export default async function Settings({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireUser("admin");
  const [sp, s] = await Promise.all([searchParams, getSettings()]);
  const configured = emailConfigured();
  const fallback = !s.notify.emails.length && process.env.NOTIFY_TO;
  return (
    <>
      <Topbar title="Site settings" sub="Contact details, opening hours and the main text across the website." />
      <Flash sp={sp} messages={{ email: `“${sp.bad ?? ""}” isn't a valid email address. Nothing was saved.`, upload: `The photo wasn't uploaded: ${sp.msg ?? ""} Nothing was saved.`, fee: "The consultation fee should be a number of cedis, e.g. 200 or 150.50. Nothing was saved." }} />
      <form className="f" action={saveSettingsAction}>
        <fieldset className="box f">
          <legend>Contact details</legend>
          <div className="row2">
            <div><label htmlFor="whatsapp">WhatsApp number</label><input id="whatsapp" name="whatsapp" type="tel" required defaultValue={s.contact.whatsapp} /><p className="hint">Include the country code, e.g. +233 20 837 6517. Every WhatsApp button uses this.</p></div>
            <div><label htmlFor="phone">Phone number for calls</label><input id="phone" name="phone" type="tel" defaultValue={s.contact.phone} /></div>
          </div>
          <div className="row2">
            <div><label htmlFor="email">Email</label><input id="email" name="email" type="email" defaultValue={s.contact.email} /></div>
            <div><label htmlFor="tiktok">TikTok handle</label><input id="tiktok" name="tiktok" type="text" defaultValue={s.contact.tiktok} placeholder="wink_consult" /></div>
          </div>
          <div className="row2">
            <div><label htmlFor="instagram">Instagram</label><input id="instagram" name="instagram" type="text" defaultValue={s.contact.instagram} placeholder="https://www.instagram.com/…" /><p className="hint">Profile link or @handle. Leave empty to hide.</p></div>
            <div><label htmlFor="facebook">Facebook</label><input id="facebook" name="facebook" type="text" defaultValue={s.contact.facebook} placeholder="https://www.facebook.com/…" /><p className="hint">Page link. Leave empty to hide.</p></div>
          </div>
          <div className="row2">
            <div><label htmlFor="whatsappGroup">WhatsApp group invite link</label><input id="whatsappGroup" name="whatsappGroup" type="url" defaultValue={s.contact.whatsappGroup} placeholder="https://chat.whatsapp.com/…" /></div>
            <div><label htmlFor="whatsappChannel">WhatsApp channel link</label><input id="whatsappChannel" name="whatsappChannel" type="url" defaultValue={s.contact.whatsappChannel} placeholder="https://whatsapp.com/channel/…" /><p className="hint">Leave empty to hide.</p></div>
          </div>
          <div className="row2">
            <div><label htmlFor="address">Office address (optional)</label><input id="address" name="address" type="text" defaultValue={s.contact.address} /></div>
          </div>
        </fieldset>

        <fieldset className="box f" id="alerts" style={{ scrollMarginTop: 20 }}>
          <legend>Email alerts for new enquiries</legend>
          {sp.test === "sent" && <div className="flash ok" style={{ margin: 0 }}>Test email sent to {sp.to}. Check the inbox (and the spam folder).</div>}
          {sp.test === "failed" && <div className="flash err" style={{ margin: 0 }}>Test email failed: {sp.msg}</div>}
          {!configured && (
            <div className="flash err" style={{ margin: 0 }}>
              Email sending isn&apos;t switched on yet. Add <code>RESEND_API_KEY</code> (and <code>EMAIL_FROM</code>) in the hosting settings. See the README.
            </div>
          )}
          <div>
            <label htmlFor="notify_emails">Send an email to</label>
            <textarea id="notify_emails" name="notify_emails" defaultValue={s.notify.emails.join("\n")} style={{ minHeight: 80 }} placeholder="winkconsult24@gmail.com" />
            <p className="hint">
              One address per line (up to 10). Everyone listed gets an email for each new enquiry, with the message and a WhatsApp reply button, and for each online payment received.
              {fallback && ` Currently using the NOTIFY_TO fallback: ${process.env.NOTIFY_TO}.`}
            </p>
          </div>
          <div className="actions">
            <button className="btn btn-ghost btn-sm" formAction={sendTestAlert} formNoValidate disabled={!configured}>Send a test email</button>
            <span className="hint" style={{ margin: 0 }}>Uses the saved addresses. Save first if you changed them.</span>
          </div>
        </fieldset>

        <fieldset className="box f" id="client-emails" style={{ scrollMarginTop: 20 }}>
          <legend>Emails to clients</legend>
          <label className="check"><input type="checkbox" name="client_emails" defaultChecked={s.clientEmails.enabled} /> Email clients about their bookings and enquiries</label>
          <p className="hint" style={{ marginTop: 0 }}>
            When a client gives an email address, they get an email when they book, when you confirm or cancel the booking, when they pay online,
            and when they send an enquiry. Replies go to the email address under Contact details.
            {!configured && " Email sending isn't switched on yet (see Email alerts below)."}
          </p>
        </fieldset>

        <fieldset className="box f" id="payments" style={{ scrollMarginTop: 20 }}>
          <legend>Online payments (Paystack)</legend>
          {paystackConfigured() ? (
            <div className={`flash ${paystackTestMode() ? "err" : "ok"}`} style={{ margin: 0 }}>
              {paystackTestMode()
                ? "Paystack is in TEST mode: no real money is taken. Switch PAYSTACK_SECRET_KEY to your live key when you're ready."
                : "Paystack is switched on. Clients can pay for bookings online."}
            </div>
          ) : (
            <div className="flash err" style={{ margin: 0 }}>
              Online payment isn&apos;t switched on yet. Add <code>PAYSTACK_SECRET_KEY</code> in the hosting settings. See the README.
            </div>
          )}
          <div className="row2">
            <div>
              <label htmlFor="consultation_fee">Consultation fee (GH₵)</label>
              <input id="consultation_fee" name="consultation_fee" type="text" inputMode="decimal" defaultValue={s.payments.consultationFee ? String(s.payments.consultationFee / 100) : ""} placeholder="e.g. 200" />
              <p className="hint">Clients can pay this online after booking a consultation. Leave empty if consultations are free or paid another way. Class fees are set on each class.</p>
            </div>
          </div>
        </fieldset>

        <fieldset className="box f">
          <legend>Booking hours (GMT)</legend>
          <Day id="weekdays" label="Monday – Friday" d={s.hours.weekdays} />
          <Day id="saturday" label="Saturday" d={s.hours.saturday} />
          <Day id="sunday" label="Sunday" d={s.hours.sunday} />
          <p className="hint" style={{ margin: 0 }}>Consultation time slots on the booking form follow these hours.</p>
        </fieldset>

        <fieldset className="box f">
          <legend>Home page</legend>
          <div className="row2">
            <div><label htmlFor="hero_title">Headline</label><input id="hero_title" name="hero_title" type="text" defaultValue={s.hero.title} /></div>
            <div><label htmlFor="hero_accent">Headline (green part)</label><input id="hero_accent" name="hero_accent" type="text" defaultValue={s.hero.accent} /></div>
          </div>
          <div><label htmlFor="hero_lead">Intro paragraph</label><textarea id="hero_lead" name="hero_lead" defaultValue={s.hero.lead} style={{ minHeight: 80 }} /></div>
          <div>
            <label htmlFor="hero_file">Hero photo</label>
            {s.hero.image && <img src={s.hero.image} alt="Current hero photo" className="thumb" />}
            <input id="hero_file" name="hero_file" type="file" accept="image/jpeg,image/png,image/webp" disabled={!storageConfigured()} />
            <p className="hint">
              {storageConfigured()
                ? `A portrait photo works best, such as a smiling nurse at least 900 px tall. JPG, PNG or WebP, up to ${MAX_IMAGE_MB} MB.`
                : "Uploads need a Vercel Blob store (see README)."}
            </p>
            {s.hero.image && <label className="check" style={{ marginTop: 6 }}><input type="checkbox" name="remove_hero_image" /> Remove photo (show the “Ghana to the world” graphic instead)</label>}
          </div>
          <div><label htmlFor="destinations">Popular destinations</label><textarea id="destinations" name="destinations" defaultValue={s.destinations.join("\n")} style={{ minHeight: 120 }} /><p className="hint">One country per line. Leave empty to hide the section.</p></div>
          <div><label htmlFor="banner">Notice bar at the top of every page</label><input id="banner" name="banner" type="text" defaultValue={s.banner} placeholder="e.g. Closed on 25 December. Happy holidays!" /><p className="hint">Leave empty to hide it.</p></div>
        </fieldset>

        <fieldset className="box f">
          <legend>Brand &amp; About page</legend>
          <div className="row2">
            <div><label htmlFor="tagline">Tagline</label><input id="tagline" name="tagline" type="text" defaultValue={s.brand.tagline} /></div>
            <div><label htmlFor="hashtag">Hashtag</label><input id="hashtag" name="hashtag" type="text" defaultValue={s.brand.hashtag} /></div>
          </div>
          <div><label htmlFor="about_intro">About intro</label><textarea id="about_intro" name="about_intro" defaultValue={s.about.intro} style={{ minHeight: 70 }} /></div>
          <div className="row2">
            <div><label htmlFor="vision">Vision</label><textarea id="vision" name="vision" defaultValue={s.about.vision} /></div>
            <div><label htmlFor="mission">Mission</label><textarea id="mission" name="mission" defaultValue={s.about.mission} /></div>
          </div>
        </fieldset>

        <div className="actions"><button className="btn btn-primary">Save settings</button></div>
      </form>
    </>
  );
}
