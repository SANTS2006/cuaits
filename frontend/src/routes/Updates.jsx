/** Public announcements and events: matching card lists and detail pages. */
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { FaArrowLeft, FaArrowRight, FaBullhorn, FaCalendarAlt, FaCheckCircle, FaMapMarkerAlt, FaUsers } from "../lib/icons";
import { api, mediaUrl, post } from "../lib/api";
import { getUser } from "../lib/session";
import { markSeen } from "../lib/site";
import { useSeo } from "../lib/seo";
import { EMAIL_NOTE, isUniversityEmail } from "../lib/validate";
import { Button, EmptyState, Input, Modal, Select, SkeletonCard, Textarea } from "../components/UI";
import { SignaturePad } from "../components/SignaturePad";
import { RegistrationRecord } from "../components/EventAnswers";
import { PageLoader } from "../components/Loaders";
import { PageHero } from "./Public";

const longDate = (value) => new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
const dateTime = (value) => new Date(value).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const hasEnded = (event) => new Date(event.endDate || event.startDate) < new Date();
const excerpt = (text) => (String(text).length > 160 ? `${String(text).slice(0, 157)}…` : text);

function useFetch(path) {
  const [state, setState] = useState({ path, loading: true, data: null, error: "" });
  useEffect(() => {
    let alive = true;
    api(path)
      .then((x) => alive && setState({ path, loading: false, data: x.data, error: "" }))
      .catch((err) => alive && setState({ path, loading: false, data: null, error: err.message }));
    return () => { alive = false; };
  }, [path]);
  return state.path === path ? state : { loading: true, data: null, error: "" };
}

function Card({ to, image, icon, meta, title, text, footer, muted }) {
  return (
    <Link to={to} className={`modern-card is-link ${muted ? "is-muted" : ""}`} data-reveal>
      <div className="modern-card-media">{image ? <img src={mediaUrl(image)} alt="" loading="lazy" /> : icon}</div>
      <div className="modern-card-body">
        <div className="modern-card-meta"><span>{meta}</span></div>
        <h2>{title}</h2>
        <p>{excerpt(text)}</p>
        <div className="modern-card-footer"><span className="modern-card-more">{footer} <FaArrowRight aria-hidden="true" /></span></div>
      </div>
    </Link>
  );
}

function ListPage({ title, eyebrow, lead, icon, state, emptyTitle, children }) {
  return (
    <main className="site-page">
      <PageHero title={title} eyebrow={eyebrow}><p>{lead}</p></PageHero>
      <section className="container page-section">
        {state.loading ? <div className="card-grid">{[0, 1, 2].map((i) => <SkeletonCard key={i} />)}</div>
          : state.error ? <EmptyState icon={icon} title="Could not load this page" description={state.error} />
          : !state.data.length ? <EmptyState icon={icon} title={emptyTitle} description="Check back soon." />
          : children}
      </section>
    </main>
  );
}

export function Announcements() {
  useSeo({ title: "Announcements", description: "Official updates and notices from the CUAITS executive team." });
  const state = useFetch("/announcements");
  useEffect(() => { if (state.data) markSeen("announcements"); }, [state.data]);
  return (
    <ListPage title="Announcements" eyebrow="STAY INFORMED" lead="Official updates, notices and news from the CUAITS executive team." icon={<FaBullhorn />} state={state} emptyTitle="No announcements yet">
      <div className="card-grid">
        {state.data?.map((a) => <Card key={a._id} to={`/announcements/${a._id}`} image={a.image} icon={<FaBullhorn />} meta={longDate(a.publishedAt || a.createdAt)} title={a.title} text={a.body} footer="Read more" />)}
      </div>
    </ListPage>
  );
}

export function Events() {
  useSeo({ title: "Events", description: "Upcoming CUAITS events, workshops and gatherings." });
  const state = useFetch("/events");
  useEffect(() => { if (state.data) markSeen("events"); }, [state.data]);
  const upcoming = state.data?.filter((e) => !hasEnded(e)) || [];
  const past = state.data?.filter(hasEnded).reverse() || [];
  const grid = (list, muted) => (
    <div className="card-grid">
      {list.map((e) => <Card key={e._id} muted={muted} to={`/events/${e._id}`} image={e.bannerImage} icon={<FaCalendarAlt />} meta={`${dateTime(e.startDate)} · ${e.location}`} title={e.title} text={e.description} footer={!muted && e.registrationEnabled ? "View and register" : "View details"} />)}
    </div>
  );
  return (
    <ListPage title="Events" eyebrow="WHAT'S HAPPENING" lead="Upcoming events, workshops and gatherings organised by CUAITS." icon={<FaCalendarAlt />} state={state} emptyTitle="No events scheduled">
      {upcoming.length > 0 && <><h2 className="section-title">Upcoming events</h2>{grid(upcoming)}</>}
      {past.length > 0 && <><h2 className="section-title">Past events</h2>{grid(past, true)}</>}
    </ListPage>
  );
}

function DetailShell({ back, backLabel, state, icon, children }) {
  return (
    <main className="site-page">
      <section className="container page-section detail-page">
        <Link to={back} className="detail-back"><FaArrowLeft aria-hidden="true" /> {backLabel}</Link>
        {state.loading ? <PageLoader /> : !state.data ? <EmptyState icon={icon} title="Not found" description={state.error} /> : children}
      </section>
    </main>
  );
}

export function AnnouncementDetail() {
  const { id } = useParams();
  const state = useFetch(`/announcements/${id}`);
  const item = state.data;
  useSeo({ title: item?.title || "Announcement", description: item?.body });
  useEffect(() => { if (item) markSeen("announcements"); }, [item]);
  return (
    <DetailShell back="/announcements" backLabel="All announcements" state={state} icon={<FaBullhorn />}>
      {item && (
        <article className="detail-article">
          <time dateTime={item.publishedAt || item.createdAt}>{longDate(item.publishedAt || item.createdAt)}</time>
          <h1>{item.title}</h1>
          {item.image && <img src={mediaUrl(item.image)} alt="" className="detail-image" />}
          <p className="detail-text">{item.body}</p>
        </article>
      )}
    </DetailShell>
  );
}

function RegistrationForm({ event }) {
  const user = getUser("student");
  const [form, setForm] = useState({ fullName: user?.fullName || "", email: user?.email || "", studentId: user?.studentId || "", phone: user?.phone || "", website: "" });
  const [answers, setAnswers] = useState({});
  const [state, setState] = useState({ busy: false, error: "", done: false });
  const [reviewing, setReviewing] = useState(false);
  const fields = event.registrationFields || [];
  const signature = fields.find((f) => f.type === "signature");
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const answer = (key) => (e) => setAnswers((a) => ({ ...a, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (!isUniversityEmail(form.email)) return setState({ busy: false, done: false, error: EMAIL_NOTE });
    if (signature?.required && !answers[signature.id]) return setState({ busy: false, done: false, error: "Sign in the signature box." });
    // A signed form is checked once more before it is sent, like the membership form.
    if (signature && !reviewing) { setState({ busy: false, done: false, error: "" }); setReviewing(true); return undefined; }
    return send();
  };
  const send = async () => {
    setState({ busy: true, error: "", done: false });
    try {
      await post(`/events/${event._id}/register`, { ...form, answers });
      setReviewing(false);
      setState({ busy: false, error: "", done: true });
    } catch (err) {
      setReviewing(false);
      setState({ busy: false, error: err.message, done: false });
    }
    return undefined;
  };

  if (state.done) return <div className="register-card is-done"><FaCheckCircle aria-hidden="true" /><h2>You are registered</h2><p>We have recorded your place for {event.title}.</p></div>;
  return (
    <form className="register-card stack-form" onSubmit={submit}>
      <h2>Register for this event</h2>
      {state.error && <p className="form-alert" role="alert">{state.error}</p>}
      <input className="d-none" tabIndex="-1" autoComplete="off" aria-hidden="true" value={form.website} onChange={set("website")} />
      <Input id="r-name" label="Full name" required maxLength={100} value={form.fullName} onChange={set("fullName")} />
      <Input id="r-email" label="University email" type="email" required value={form.email} onChange={set("email")} />
      <Input id="r-sid" label="Student ID" required maxLength={100} value={form.studentId} onChange={set("studentId")} />
      <Input id="r-phone" label="Phone number (optional)" type="tel" value={form.phone} onChange={set("phone")} />
      {(event.registrationFields || []).map((field) => {
        const common = { key: field.id, id: `r-${field.id}`, label: field.label, required: field.required, value: answers[field.id] || "", onChange: answer(field.id) };
        if (field.type === "signature") {
          return <SignaturePad key={field.id} label={field.label} required={field.required} value={answers[field.id] || ""} onChange={(value) => setAnswers((a) => ({ ...a, [field.id]: value }))} />;
        }
        if (field.type === "textarea") return <Textarea {...common} />;
        if (field.type === "select") {
          return (
            <Select {...common}>
              <option value="">Select an option</option>
              {(field.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
            </Select>
          );
        }
        return <Input {...common} type={field.type === "phone" ? "tel" : field.type} />;
      })}
      <Button type="submit" block loading={state.busy}>{signature ? "Preview and register" : "Register"}</Button>
      <Modal open={reviewing} onClose={() => !state.busy && setReviewing(false)} title="Check your registration" size="lg">
        <RegistrationRecord title={event.title}
          rows={[["Full name", form.fullName], ["University email", form.email], ["Student ID", form.studentId], ["Phone", form.phone]]}
          answers={Object.fromEntries(fields.filter((f) => answers[f.id]).map((f) => [f.id, { label: f.label, value: answers[f.id] }]))} />
        <div className="quiz-actions">
          <Button variant="outline" onClick={() => setReviewing(false)} disabled={state.busy}>Edit</Button>
          <Button onClick={send} loading={state.busy}>Submit registration</Button>
        </div>
      </Modal>
    </form>
  );
}

export function EventDetail() {
  const { id } = useParams();
  const state = useFetch(`/events/${id}`);
  const event = state.data;
  useSeo({ title: event?.title || "Event", description: event?.description });
  useEffect(() => { if (event) markSeen("events"); }, [event]);
  const full = event && event.capacity > 0 && event.registeredCount >= event.capacity;
  return (
    <DetailShell back="/events" backLabel="All events" state={state} icon={<FaCalendarAlt />}>
      {event && (
        <div className="row g-4">
          <article className={`detail-article ${event.registrationEnabled ? "col-lg-7" : "col-12"}`}>
            <h1>{event.title}</h1>
            <ul className="detail-facts">
              <li><FaCalendarAlt aria-hidden="true" /> {dateTime(event.startDate)}{event.endDate ? ` – ${dateTime(event.endDate)}` : ""}</li>
              <li><FaMapMarkerAlt aria-hidden="true" /> {event.location}</li>
              {event.capacity > 0 && <li><FaUsers aria-hidden="true" /> {Math.max(0, event.capacity - event.registeredCount)} of {event.capacity} places left</li>}
            </ul>
            {event.bannerImage && <img src={mediaUrl(event.bannerImage)} alt="" className="detail-image" />}
            <p className="detail-text">{event.description}</p>
          </article>
          {event.registrationEnabled && (
            <aside className="col-lg-5">
              {hasEnded(event) ? <div className="register-card"><h2>Registration closed</h2><p>This event has ended.</p></div>
                : full ? <div className="register-card"><h2>Fully booked</h2><p>There are no places left.</p></div>
                : <RegistrationForm event={event} />}
            </aside>
          )}
        </div>
      )}
    </DetailShell>
  );
}
