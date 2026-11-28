/** The public donations page, the thank-you page and the home page highlights. */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, Clock, Heart, HeartHandshake, RefreshCw, UserRound } from "lucide-react";
import { api, apiForm, mediaUrl, post } from "../lib/api";
import { useSeo } from "../lib/seo";
import { PHONE_PATTERN } from "../lib/validate";
import { FileDrop } from "../components/FileDrop";
import { Animated } from "../components/Blocks";
import { LogoSpinner } from "../components/Loaders";
import { Button, Input, useToast } from "../components/UI";
import { PageHero } from "./Public";

const FREQUENCIES = [["once", "One time"], ["monthly", "Every month"], ["yearly", "Every year"]];
const useWall = () => {
  const [wall, setWall] = useState({ donors: [], anonymous: [], recent: [] });
  useEffect(() => { api("/donation-wall").then(setWall).catch(() => {}); }, []);
  return wall;
};

const Donor = ({ donor }) => (
  <figure className={`donor ${donor.photo ? "" : "is-anonymous"}`}>
    <span>{donor.photo ? <img src={mediaUrl(donor.photo)} alt="" loading="lazy" /> : <UserRound size={30} aria-hidden="true" />}</span>
    <figcaption>{donor.name}</figcaption>
  </figure>
);

export function HomeDonations() {
  const { recent } = useWall();
  return (
    <section className="container py-5">
      <Animated>
        <div className="donate-cta">
          <HeartHandshake size={44} aria-hidden="true" />
          <div><h2>Support IT students at CUAITS</h2><p>Your gift helps fund training, events and student welfare.</p></div>
          <Link to="/donate" className="donate-cta-button"><Heart size={17} /> Donate now</Link>
        </div>
      </Animated>
      {recent.length > 0 && (
        <>
          <div className="section-row mt-5"><div><div className="eyebrow">WITH THANKS</div><h2 className="section-title">Recent donations</h2></div><Link to="/donate">See all donations and donate <ArrowRight size={15} /></Link></div>
          <div className="donor-row">{recent.map((d, i) => <Donor key={i} donor={d} />)}</div>
        </>
      )}
    </section>
  );
}

export function DonatePage() {
  useSeo({ title: "Donate", description: "Support the Central University Association of IT Students." });
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const wall = useWall();
  const [form, setForm] = useState({ name: "", email: "", phone: "", amount: "", frequency: "once" });
  const [photo, setPhoto] = useState(null);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [stopping, setStopping] = useState(false);
  const renew = params.get("renew");
  const stop = params.get("stop");
  const token = params.get("token") || "";
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const cancelled = params.get("cancelled");
  const key = params.get("key") || "";
  const handled = useRef(false);

  useEffect(() => {
    if (cancelled && !handled.current) {
      handled.current = true;
      post(`/donations/${encodeURIComponent(cancelled)}/cancel`, { key }).catch(() => {});
      setNotice("Your donation was cancelled and nothing was charged. You can try again whenever you are ready.");
    }
  }, [cancelled, key]);
  useEffect(() => {
    if (!renew) return;
    post(`/donations/${encodeURIComponent(renew)}/renew-details`, { token })
      .then((x) => { setForm({ ...x.data, amount: String(x.data.amount) }); setNotice("Welcome back. Your details are filled in; check them and give again."); })
      .catch((err) => toast.error(err.message));
  }, [renew, token, toast]);

  const stopReminders = async () => {
    setStopping(true);
    try { setNotice((await post(`/donations/${encodeURIComponent(stop)}/stop`, { token })).message); setParams({}); }
    catch (err) { toast.error(err.message); }
    finally { setStopping(false); }
  };

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const body = new FormData();
      Object.entries(form).forEach(([k, v]) => body.append(k, v));
      body.append("agree", String(agree));
      if (renew) { body.append("renewOf", renew); body.append("renewToken", token); }
      if (photo) body.append("photo", photo);
      const data = await apiForm("/donations", { body });
      if (data.redirectUrl) window.location.href = data.redirectUrl;
    } catch (err) {
      toast.error(err.message);
      setBusy(false);
    }
  };

  return (
    <main className="site-page">
      <PageHero title="Donate" eyebrow="GIVE TO CUAITS"><p>Every contribution helps IT students learn, build and grow.</p></PageHero>
      <section className="container page-section">
        {notice && <p className="vote-notice" role="status">{notice}</p>}
        {stop && <div className="donate-stop"><p>Stop receiving reminders for your recurring donation?</p><Button loading={stopping} onClick={stopReminders}>Stop reminders</Button></div>}
        <div className="donate-layout">
          <form onSubmit={submit} className="register-card stack-form">
            <h2>Make a donation</h2>
            <div className="chip-row" role="group" aria-label="How often">
              {FREQUENCIES.map(([value, label]) => <button type="button" key={value} className={`chip ${form.frequency === value ? "is-active" : ""}`} aria-pressed={form.frequency === value} onClick={() => setForm((f) => ({ ...f, frequency: value }))}>{label}</button>)}
            </div>
            {form.frequency !== "once" && <p className="ui-field-hint">Mobile money cannot be charged automatically. We will email you a payment link {form.frequency === "monthly" ? "each month" : "each year"}; you can stop the reminders at any time.</p>}
            <div className="chip-row">{[20, 50, 100, 250, 500].map((a) => <button type="button" key={a} className={`chip ${Number(form.amount) === a ? "is-active" : ""}`} onClick={() => setForm((f) => ({ ...f, amount: String(a) }))}>SLE {a}</button>)}</div>
            <Input id="dn-amount" label="Amount (SLE)" type="number" min="1" step="0.01" required value={form.amount} onChange={set("amount")} />
            <Input id="dn-name" label="Full name" required maxLength={100} autoComplete="name" value={form.name} onChange={set("name")} />
            <Input id="dn-email" label="Email address" type="email" pattern={undefined} title={undefined} hint="Your receipt is sent here." required autoComplete="email" value={form.email} onChange={set("email")} />
            <Input id="dn-phone" label="Phone number" type="tel" pattern={PHONE_PATTERN} required autoComplete="tel" value={form.phone} onChange={set("phone")} />
            <div>
              <FileDrop label="Your picture (optional)" dataLabel="Picture" file={photo} onFile={setPhoto} accept="image/jpeg,image/png,image/webp" maxMb={5} hint="JPG, PNG or WebP, up to 5 MB" />
              <p className="ui-field-hint">Upload a picture if you would like to be recognised: your picture and name will be posted on the CUAITS website. Your amount is never shown. Without a picture, your gift appears as an anonymous donation.</p>
            </div>
            <label className="login-terms">
              <input type="checkbox" required checked={agree} onChange={(e) => setAgree(e.target.checked)} data-error="Tick “I agree” to continue." />
              <span>I agree to make this donation, and to the <Link to="/terms" target="_blank">Terms of Use</Link> and <Link to="/privacy" target="_blank">Privacy Policy</Link>{photo ? ", and to my name and picture being shown on the website" : ""}.</span>
            </label>
            <Button type="submit" size="lg" icon={<Heart size={18} />} loading={busy}>{busy ? "Opening Monime…" : "Donate with Monime"}</Button>
          </form>
          <div>
            <h2 className="section-title">Our donors</h2>
            {wall.donors.length ? <div className="donor-grid">{wall.donors.map((d, i) => <Donor key={i} donor={d} />)}</div> : <p className="text-muted">Be the first recognised donor.</p>}
            {wall.anonymous.length > 0 && (
              <>
                <h3 className="mt-4">Anonymous donations</h3>
                <div className="donor-grid is-small">{wall.anonymous.map((d, i) => <Donor key={i} donor={d} />)}</div>
              </>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}

export function DonationThanks() {
  useSeo({ title: "Thank you", noindex: true });
  const [params] = useSearchParams();
  const id = params.get("id") || "";
  const key = params.get("key") || "";
  const [state, setState] = useState({ loading: true, donation: null, error: "" });
  const check = useCallback(() => post(`/donations/${encodeURIComponent(id)}/verify`, { key })
    .then((x) => { setState({ loading: false, donation: x.data, error: "" }); return x.data; })
    .catch((err) => setState({ loading: false, donation: null, error: err.message })), [id, key]);
  useEffect(() => {
    let timer;
    let alive = true;
    let tries = 0;
    const poll = async () => { const d = await check(); tries += 1; if (alive && d?.status === "pending" && tries < 6) timer = setTimeout(poll, 4000); };
    poll();
    return () => { alive = false; clearTimeout(timer); };
  }, [check]);
  const { loading, donation, error } = state;
  const paid = donation?.status === "paid";
  return (
    <main className="payment-result thanks">
      <div className="payment-result-card" role="status">
        {loading ? <><LogoSpinner size={48} /><h1>Confirming your donation…</h1></> : paid ? (
          <>
            <span className="thanks-heart"><Heart size={52} fill="currentColor" aria-hidden="true" /></span>
            <h1>Thank you, {donation.name.split(" ")[0]}!</h1>
            <p>Your generosity of <strong>SLE {Number(donation.amount).toLocaleString()}</strong> means more than you may know. Because of you, students get another chance to learn, to build and to believe in what they can become.</p>
            <p>From all of us at CUAITS: we are truly grateful. 💜</p>
            <dl><div><dt>Receipt number</dt><dd>{donation.receipt}</dd></div></dl>
            <Link className="ui-btn ui-btn-primary ui-btn-lg" to="/donate"><span>See our donors</span> <ArrowRight size={18} /></Link>
          </>
        ) : (
          <>
            <span className="payment-result-icon is-waiting"><Clock size={40} aria-hidden="true" /></span>
            <h1>{error ? "We could not check this donation" : donation?.status === "pending" ? "Waiting for Monime" : "This donation was not completed"}</h1>
            <p>{error || (donation?.status === "pending" ? "Monime has not confirmed it yet. Please do not pay again; check once more in a moment." : "No successful payment was found.")}</p>
            <button type="button" className="ui-btn ui-btn-primary ui-btn-md" onClick={check}><RefreshCw size={16} /> <span>Check again</span></button>
          </>
        )}
        {!loading && <Link to="/" className="payment-result-back">Back to the website</Link>}
      </div>
    </main>
  );
}
