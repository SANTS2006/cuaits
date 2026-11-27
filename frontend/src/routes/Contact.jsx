import { useState } from "react";
import { FaCheckCircle, FaClock, FaEnvelope, FaMapMarkerAlt, FaPaperPlane, FaPhoneAlt } from "react-icons/fa";
import { post } from "../lib/api";
import { useSite } from "../lib/site";
import { useSeo } from "../lib/seo";
import { EMAIL_NOTE, isUniversityEmail } from "../lib/validate";
import { Button, Input, Textarea } from "../components/UI";
import { SocialLinks } from "../components/Navbar";
import { PageHero } from "./Public";

const EMPTY = { fullName: "", email: "", phone: "", subject: "", message: "", website: "" };

/** Only Google Maps embed links are framed; anything else is offered as a normal link. */
const isEmbed = (url) => /^https:\/\/www\.google\.com\/maps\/embed/.test(url);

export default function Contact() {
  useSeo({ title: "Contact", description: "Contact the CUAITS executive team." });
  const site = useSite();
  const [form, setForm] = useState(EMPTY);
  const [state, setState] = useState({ busy: false, error: "", sent: false });
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    if (!isUniversityEmail(form.email)) return setState({ busy: false, sent: false, error: EMAIL_NOTE });
    setState({ busy: true, error: "", sent: false });
    try {
      await post("/contact", form);
      setForm(EMPTY);
      setState({ busy: false, error: "", sent: true });
    } catch (err) {
      setState({ busy: false, error: err.message, sent: false });
    }
    return undefined;
  };

  const details = [
    ...site.emails.map((v) => ({ icon: FaEnvelope, label: "Email", value: v, href: `mailto:${v}` })),
    ...site.phones.map((v) => ({ icon: FaPhoneAlt, label: "Phone", value: v, href: `tel:${v.replace(/\s/g, "")}` })),
    ...(site.address ? [{ icon: FaMapMarkerAlt, label: "Address", value: site.address }] : []),
    ...(site.officeHours ? [{ icon: FaClock, label: "Office hours", value: site.officeHours }] : []),
  ];

  return (
    <main className="site-page">
      <PageHero title="Contact Us" eyebrow="GET IN TOUCH"><p>Questions, suggestions or feedback? We are here to listen.</p></PageHero>
      <section className="container page-section">
        <div className="complaint-layout">
          <aside className="complaint-aside">
            <h2>Contact details</h2>
            <ul>
              {details.map(({ icon: Icon, label, value, href }) => (
                <li key={label + value}><Icon aria-hidden="true" /><span><strong>{label}</strong>{href ? <a href={href}>{value}</a> : value}</span></li>
              ))}
            </ul>
            <SocialLinks social={site.social} />
            {site.mapUrl && !isEmbed(site.mapUrl) && <a href={site.mapUrl} target="_blank" rel="noopener noreferrer">Open map</a>}
          </aside>
          {state.sent ? (
            <div className="register-card is-done">
              <FaCheckCircle aria-hidden="true" />
              <h2>Message sent</h2>
              <p>Thank you. The executive team will reply to your university email.</p>
              <Button onClick={() => setState({ busy: false, error: "", sent: false })}>Send another</Button>
            </div>
          ) : (
            <form className="complaint-card stack-form" onSubmit={submit}>
              <h2>Send a message</h2>
              {state.error && <p className="form-alert" role="alert">{state.error}</p>}
              <input className="d-none" tabIndex="-1" autoComplete="off" aria-hidden="true" value={form.website} onChange={set("website")} />
              <Input id="m-name" label="Full name" required maxLength={100} autoComplete="name" value={form.fullName} onChange={set("fullName")} />
              <Input id="m-email" label="University email" type="email" required autoComplete="email" value={form.email} onChange={set("email")} />
              <Input id="m-phone" label="Phone number" type="tel" required autoComplete="tel" value={form.phone} onChange={set("phone")} />
              <Input id="m-subject" label="Subject" required maxLength={200} value={form.subject} onChange={set("subject")} />
              <Textarea id="m-message" label="Message" rows={6} required maxLength={5000} value={form.message} onChange={set("message")} />
              <Button type="submit" block loading={state.busy} icon={<FaPaperPlane />}>Send message</Button>
            </form>
          )}
        </div>
        {isEmbed(site.mapUrl) && <iframe className="map-frame" title="CUAITS location map" src={site.mapUrl} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />}
      </section>
    </main>
  );
}
