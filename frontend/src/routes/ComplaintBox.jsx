import { DEPARTMENT } from "../lib/constants";
import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { FaCheckCircle, FaEyeSlash, FaGraduationCap, FaHandsHelping, FaPaperPlane, FaShieldAlt, FaBuilding, FaExclamationCircle, FaEllipsisH, FaReply } from "../lib/icons";
import { api } from "../lib/api";
import { anyToken, getRole, getUser } from "../lib/session";
import { useSeo } from "../lib/seo";
import { Button, Input, Textarea } from "../components/UI";
import { PageHero } from "./Public";

const CATEGORIES = [
  ["Academic", FaGraduationCap], ["Welfare", FaHandsHelping], ["Harassment", FaExclamationCircle],
  ["Facilities", FaBuilding], ["Other", FaEllipsisH],
];
const MAX = 5000;

export default function ComplaintBox() {
  useSeo({ title: "Complaint Box", description: "Send a concern securely to the CUAITS executive team." });
  const role = getRole();
  const account = getUser() || {};
  const student = { ...account, fullName: account.fullName || account.name };
  const empty = { category: "Academic", message: "", departmentLevel: student?.departmentLevel || DEPARTMENT, website: "", anonymous: false };
  const [form, setForm] = useState(empty);
  const [state, setState] = useState({ busy: false, error: "", sent: false });

  if (!anyToken()) return <Navigate to="/login?next=%2Fcomplaint-box" replace />;

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    setState({ busy: true, error: "", sent: false });
    try {
      await api("/complaints", { method: "POST", body: JSON.stringify(form) });
      setForm(empty);
      setState({ busy: false, error: "", sent: true });
    } catch (err) {
      setState({ busy: false, error: err.message, sent: false });
    }
  };

  return (
    <main className="site-page">
      <PageHero title="Complaint Box" eyebrow="CONFIDENTIAL SUPPORT">
        <p>Tell the CUAITS executive team what is wrong. We will follow up and reply in your account.</p>
      </PageHero>
      <section className="container page-section">
        <div className="complaint-layout">
          <aside className="complaint-aside">
            <h2>How it works</h2>
            <ul>
              <li><FaShieldAlt aria-hidden="true" /><span><strong>Private</strong>Only you and the executive team can see your complaint.</span></li>
              <li><FaEyeSlash aria-hidden="true" /><span><strong>Handled with care</strong>It is never published on the website.</span></li>
              <li><FaReply aria-hidden="true" /><span><strong>Tracked</strong>Follow its status and replies from your dashboard.</span></li>
            </ul>
            {role === "student" && <Link to="/dashboard/complaints">View my complaints</Link>}
          </aside>
          {state.sent ? (
            <div className="register-card is-done">
              <FaCheckCircle aria-hidden="true" />
              <h2>Complaint received</h2>
              <p>The executive team has been notified.</p>
              <Button onClick={() => setState({ busy: false, error: "", sent: false })}>Send another</Button>
            </div>
          ) : (
            <form className="complaint-card stack-form" onSubmit={submit}>
              <div className="complaint-who">
                <span>{form.anonymous ? "?" : (student.fullName || "S").charAt(0)}</span>
                <div><strong>{form.anonymous ? "Anonymous" : student.fullName}</strong><small>{form.anonymous ? "Your name and details will not be sent with this complaint." : student.studentId || student.email}</small></div>
              </div>
              <label className="switch-row anonymous-switch">
                <input type="checkbox" checked={form.anonymous} onChange={(e) => setForm((f) => ({ ...f, anonymous: e.target.checked }))} />
                <span><strong>Send anonymously</strong> The executives will not see who sent it. You will not be able to follow it up or receive a reply, so avoid details that identify you.</span>
              </label>
              {state.error && <p className="form-alert" role="alert">{state.error}</p>}
              <fieldset>
                <legend>What is it about?</legend>
                <div className="category-grid">
                  {CATEGORIES.map(([name, Icon]) => (
                    <label key={name} className={`category-tile ${form.category === name ? "is-active" : ""}`}>
                      <input type="radio" name="category" required data-error="Choose what your complaint is about." value={name} checked={form.category === name} onChange={set("category")} />
                      <Icon aria-hidden="true" /><span>{name}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <input className="d-none" tabIndex="-1" autoComplete="off" aria-hidden="true" value={form.website} onChange={set("website")} />
              {!form.anonymous && <Input id="c-level" label="Department and level (optional)" maxLength={100} value={form.departmentLevel} onChange={set("departmentLevel")} />}
              <div>
                <Textarea id="c-message" label="Your complaint" rows={7} required minLength={10} maxLength={MAX} value={form.message} onChange={set("message")} />
                <small className="char-count">{form.message.length} / {MAX}</small>
              </div>
              <Button type="submit" block loading={state.busy} icon={<FaPaperPlane />}>Submit complaint</Button>
            </form>
          )}
        </div>
      </section>
    </main>
  );
}
