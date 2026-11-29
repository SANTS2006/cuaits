/** Presidential Nomination for executives: opening and price, payments and aspirants, review and decisions. */
import { useCallback, useEffect, useState } from "react";
import { MailCheck, Send, ThumbsDown, ThumbsUp } from "lucide-react";
import { api, post } from "../lib/api";
import { useLiveRefresh } from "../lib/live";
import { getUser } from "../lib/session";
import { useConfirm } from "../components/ConfirmDialog";
import { SelectMenu } from "../components/SelectMenu";
import { PageLoader } from "../components/Loaders";
import { InterviewDetails, NominationDocument, STATUS, StatusBadge } from "../components/NominationParts";
import { Badge, Button, Card, DataTable, EmptyState, Input, Modal, PageHeader, Textarea, useToast } from "../components/UI";

const money = (value) => `SLE ${Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const when = (value) => (value ? new Date(value).toLocaleString() : "—");
const date = (label, key) => ({ label, filter: "date", raw: (r) => r[key], get: (r) => (r[key] ? new Date(r[key]).toLocaleString() : "") });
const localValue = (value) => { if (!value) return ""; const d = new Date(value); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };

const ASPIRANT_FIELDS = [
  { label: "Reference", get: (r) => r.reference }, { label: "Name", get: (r) => r.fullName }, { label: "Student ID", get: (r) => r.studentId }, { label: "Email", get: (r) => r.email },
  { label: "Program", filter: true, get: (r) => r.answers?.programme || "" }, { label: "Level", filter: true, get: (r) => r.answers?.level || "" },
  { label: "Status", filter: true, get: (r) => STATUS[r.status]?.[0] }, { label: "Academic year", filter: true, get: (r) => r.academicYear }, date("Submitted", "submittedAt"),
];
const PAYMENT_FIELDS = [
  { label: "Receipt", get: (r) => r.receipt }, { label: "Name", get: (r) => r.studentName }, { label: "Student ID", get: (r) => r.studentId },
  { label: "Amount (SLE)", get: (r) => r.amount }, { label: "Status", filter: true, get: (r) => r.status }, { label: "Form submitted", filter: true, get: (r) => (r.submitted ? "Yes" : "No") },
  { label: "Academic year", filter: true, get: (r) => r.academicYear }, date("Started", "createdAt"), date("Paid", "paidAt"),
];

function Settings({ data, onSaved }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [form, setForm] = useState(() => ({ ...data.settings, price: String(data.price), closes: localValue(data.settings.closesAt) }));
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const save = async (open) => {
    if (open && !(Number(form.price) > 0) && !(await confirm({ title: "Open without a fee?", message: "The price is 0, so students will not pay for the form.", confirmLabel: "Open free", danger: false }))) return;
    setBusy(true);
    try {
      await api("/nominations/settings", {
        method: "PUT",
        body: JSON.stringify({
          open, membersOnly: Boolean(form.membersOnly), academicYear: form.academicYear, instructions: form.instructions || "",
          closesAt: form.closes ? new Date(form.closes).toISOString() : "", price: Number(form.price || 0),
        }),
      });
      toast.success(open === data.settings.open ? "Saved" : open ? "Nominations opened" : "Nominations closed");
      await onSaved();
    } catch (error) { toast.error(error.message); }
    finally { setBusy(false); }
  };

  return (
    <Card className="quiz-card">
      <div className="nomination-head">
        <h2 className="section-title">Form price and opening</h2>
        <Badge variant={data.isOpen ? "success" : "default"}>{data.isOpen ? "Open to students" : "Closed"}</Badge>
      </div>
      <form className="nomination-form" onSubmit={(e) => { e.preventDefault(); save(Boolean(data.settings.open)); }}>
        <div><Input id="ns-price" label="Form price (SLE)" type="number" min="0" max="100000" step="0.01" required value={form.price} onChange={set("price")} hint="Enter 0 for a free form." /></div>
        <div><Input id="ns-year" label="Academic year" required maxLength={9} value={form.academicYear} onChange={set("academicYear")} hint="A new year lets students apply again." /></div>
        <div><Input id="ns-closes" label="Closes automatically (optional)" type="datetime-local" value={form.closes} onChange={set("closes")} /></div>
        <label className="nomination-declare"><input type="checkbox" checked={Boolean(form.membersOnly)} onChange={(e) => setForm((f) => ({ ...f, membersOnly: e.target.checked }))} /><span>Only active members may buy and fill the form</span></label>
        <div className="is-wide"><Textarea id="ns-instructions" label="Instructions for aspirants (optional)" rows={3} maxLength={1500} value={form.instructions || ""} onChange={set("instructions")} /></div>
        <div className="is-wide quiz-actions">
          <Button type="submit" variant="outline" disabled={busy}>Save</Button>
          {data.isOpen
            ? <Button type="button" variant="danger" disabled={busy} onClick={() => save(false)}>Close nominations</Button>
            : <Button type="button" disabled={busy} onClick={() => save(true)}>Open nominations</Button>}
        </div>
      </form>
    </Card>
  );
}

const emptyInvite = (n) => ({ date: "", time: "", mode: "In person", venue: "", link: "", contact: "", message: "", ...(n.interview || {}) });

function Review({ application: n, definition, onChanged }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [invite, setInvite] = useState(() => emptyInvite(n));
  const [note, setNote] = useState("");
  const [notes, setNotes] = useState(n.adminNotes || "");
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setInvite((f) => ({ ...f, [key]: e.target.value }));
  const open = ["submitted", "invited"].includes(n.status);
  const ownApplication = String(getUser("admin")?.email || "").toLowerCase() === String(n.email).toLowerCase();

  const act = async (work, done) => {
    setBusy(true);
    try {
      const result = await work();
      if (result?.emailSent === false) toast.error("Sent in the app, but the email did not go. Use “Send the message again” later.");
      else toast.success(done);
      await onChanged();
    } catch (error) { toast.error(error.message); }
    finally { setBusy(false); }
  };

  const send = async (event) => {
    event.preventDefault();
    const { date: day, time, mode, venue, link, contact, message } = invite;
    if (!day || !time || !venue.trim() || !message.trim()) { toast.error("Enter the date, time, venue and message."); return; }
    if (!(await confirm({ title: "Approve and send the invitation?", message: `${n.fullName} will be told in the app and by email.`, confirmLabel: "Send", danger: false }))) return;
    act(() => post(`/nominations/${n._id}/invite`, { date: day, time, mode, venue, link: link || "", contact: contact || "", message }), "Invitation sent");
  };
  const decide = async (result) => {
    const approve = result === "approved";
    if (!(await confirm({ title: approve ? "Approve this aspirant?" : "Reject this aspirant?", message: `${n.fullName} will be told in the app and by email${note.trim() ? ", with your note" : ""}. This cannot be changed.`, confirmLabel: approve ? "Approve" : "Reject", danger: !approve }))) return;
    act(() => post(`/nominations/${n._id}/decision`, { result, note }), approve ? "Aspirant approved" : "Aspirant rejected");
  };

  return (
    <div className="nomination-review">
      <div className="nomination-head">
        <div><strong>{n.fullName}</strong><div className="text-muted">{n.reference} · {n.studentId} · {n.email}</div></div>
        <StatusBadge status={n.status} />
      </div>
      <NominationDocument definition={definition} answers={n.answers} labels={n.labels} actions extra={{ academicYear: n.academicYear, formNumber: n.reference }} filename={`cuaits-nomination-${n.reference}`} />

      {n.interview && (<><h6>Invitation sent {when(n.interview.sentAt)} by {n.interview.sentBy}</h6><InterviewDetails interview={n.interview} /></>)}
      {n.decision && <p><strong>{n.decision.result === "approved" ? "Approved" : "Rejected"}</strong> by {n.decision.by}, {when(n.decision.at)}{n.decision.note && <><br />Note: {n.decision.note}</>}</p>}
      {(n.interview || n.decision) && (
        <p>{n.emailSent === false && <span className="quiz-error">The last email did not go. </span>}
          <Button size="sm" variant="outline" icon={<MailCheck size={14} />} disabled={busy || ownApplication} onClick={() => act(() => post(`/nominations/${n._id}/resend`), "Message sent again")}>Send the message again</Button></p>
      )}

      {ownApplication && <p className="quiz-error">This is your own nomination. Another executive must review it.</p>}
      {open && !ownApplication && (
        <details className="quiz-guide" open={n.status === "submitted"}>
          <summary>{n.status === "submitted" ? "Approve for interview and send the invitation" : "Change the interview details and send again"}</summary>
          <form onSubmit={send} className="nomination-form">
            <div><Input id="iv-date" label="Interview date" type="date" required value={invite.date} onChange={set("date")} /></div>
            <div><Input id="iv-time" label="Time" type="time" required value={invite.time} onChange={set("time")} /></div>
            <div><SelectMenu label="Type" required value={invite.mode} options={["In person", "Online"]} onChange={(mode) => setInvite((f) => ({ ...f, mode }))} /></div>
            <div><Input id="iv-venue" label="Venue or platform" required maxLength={200} value={invite.venue} onChange={set("venue")} /></div>
            <div><Input id="iv-link" label="Meeting link (optional)" type="url" maxLength={500} value={invite.link} onChange={set("link")} /></div>
            <div><Input id="iv-contact" label="Contact person (optional)" maxLength={200} value={invite.contact} onChange={set("contact")} /></div>
            <div className="is-wide"><Textarea id="iv-message" label="Message to the aspirant" required rows={4} maxLength={3000} value={invite.message} onChange={set("message")} placeholder="What to bring, what to prepare, and any other details" /></div>
            <div className="is-wide"><Button type="submit" icon={<Send size={15} />} disabled={busy}>Send invitation</Button></div>
          </form>
        </details>
      )}
      {open && !ownApplication && (
        <div className="quiz-guide">
          <strong>{n.status === "invited" ? "Decision after the interview" : "Reject without an interview"}</strong>
          <Textarea id="dc-note" label="Note to send with the decision (optional)" rows={3} maxLength={3000} value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="quiz-actions">
            {n.status === "invited" && <Button icon={<ThumbsUp size={15} />} disabled={busy} onClick={() => decide("approved")}>Approve</Button>}
            <Button variant="danger" icon={<ThumbsDown size={15} />} disabled={busy} onClick={() => decide("rejected")}>Reject</Button>
          </div>
        </div>
      )}

      {!ownApplication && (
        <div>
          <Textarea id="dc-private" label="Private notes (only executives see these)" rows={3} maxLength={3000} value={notes} onChange={(e) => setNotes(e.target.value)} />
          <Button size="sm" variant="outline" disabled={busy || notes === (n.adminNotes || "")} onClick={() => act(() => api(`/nominations/${n._id}/notes`, { method: "PATCH", body: JSON.stringify({ adminNotes: notes }) }), "Notes saved")}>Save notes</Button>
        </div>
      )}
      <h6>History</h6>
      <ul className="nomination-history">{[...(n.history || [])].reverse().map((h) => <li key={`${h.at}-${h.action}`}>{h.action} · {h.by} · {when(h.at)}</li>)}</ul>
    </div>
  );
}

export default function AdminNominations() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState("");
  const [tab, setTab] = useState("aspirants");
  const [selected, setSelected] = useState("");
  const load = useCallback(() => api("/nominations").then((x) => { setData(x); setFailed(""); }).catch((error) => setFailed(error.message)), []);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(load);
  if (!data) return failed ? <p className="quiz-error">{failed}</p> : <PageLoader label="Loading nominations…" />;
  const current = data.data.find((n) => n._id === selected);
  const count = (status) => data.data.filter((n) => n.status === status && n.academicYear === data.settings.academicYear).length;

  return (
    <div>
      <PageHeader eyebrow="LEADERSHIP" title="Presidential nominations" description="Open the form, see who paid and applied, invite aspirants to interview and record your decisions." />
      <Settings key={`${data.settings.open}-${data.settings.academicYear}-${data.price}`} data={data} onSaved={load} />
      <p className="text-muted">{data.settings.academicYear}: awaiting review {count("submitted")} · invited {count("invited")} · approved {count("approved")} · rejected {count("rejected")}</p>
      <div className="chip-row mb-3">
        {[["aspirants", `Aspirants (${data.data.length})`], ["payments", `Payments (${data.payments.length})`]].map(([id, label]) => <button type="button" key={id} className={`chip ${tab === id ? "is-active" : ""}`} onClick={() => setTab(id)}>{label}</button>)}
      </div>
      {tab === "aspirants" ? (
        <DataTable name="presidential-aspirants" rows={data.data} fields={ASPIRANT_FIELDS} onRowClick={(r) => setSelected(r._id)}
          columns={[
            { header: "Aspirant", cell: (r) => <><strong>{r.fullName}</strong><div className="text-muted">{r.studentId} · {r.email}</div></> },
            { header: "Program", cell: (r) => `${r.answers?.programme || "—"}${r.answers?.level ? ` · Year ${r.answers.level}` : ""}` },
            { header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
            { header: "Submitted", cell: (r) => when(r.submittedAt) },
            { header: "", cell: (r) => <Button size="sm" variant="outline" onClick={() => setSelected(r._id)}>Review</Button> },
          ]}
          empty={<EmptyState title="No nomination forms yet" description="Submitted forms appear here." />} />
      ) : (
        <DataTable name="nomination-form-payments" rows={data.payments} fields={PAYMENT_FIELDS}
          columns={[
            { header: "Student", cell: (r) => <><strong>{r.studentName}</strong><div className="text-muted">{r.studentId} · {r.studentEmail}</div></> },
            { header: "Amount", cell: (r) => money(r.amount) },
            { header: "Receipt", cell: (r) => r.receipt },
            { header: "Payment", cell: (r) => <Badge variant={r.status === "paid" ? "success" : r.status === "pending" ? "pending" : "default"}>{r.status}</Badge> },
            { header: "Form", cell: (r) => (r.submitted ? "Submitted" : "Not submitted") },
            { header: "Date", cell: (r) => when(r.paidAt || r.createdAt) },
          ]}
          empty={<EmptyState title="No payments yet" description="Payments appear here as soon as a checkout starts." />} />
      )}
      <Modal open={Boolean(current)} onClose={() => setSelected("")} title="Review nomination" size="xl">
        {current && <Review key={`${current._id}-${current.status}-${current.updatedAt}`} application={current} definition={data.form} onChanged={load} />}
      </Modal>
    </div>
  );
}
