import { useConfirm } from "../components/ConfirmDialog";
/** Executives create department elections, manage candidates, share the link and see the count. */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { FaArrowLeft, FaCopy, FaDownload, FaEdit, FaLock, FaPlus, FaSave, FaTrash, FaVoteYea } from "../lib/icons";
import { QRCodeCanvas } from "qrcode.react";
import { api, apiForm, mediaUrl } from "../lib/api";
import { ExportBar } from "../components/TableTools";
import { FileDrop } from "../components/FileDrop";
import { ElectionResults, closingText } from "../components/ElectionParts";
import { PageLoader } from "../components/Loaders";
import { Badge, Button, Card, CardHeader, EmptyState, Input, Modal, PageHeader, Textarea, useToast } from "../components/UI";

const send = (path, method, body) => api(path, { method, body: JSON.stringify(body) });

/** <input type="datetime-local"> works in local time; the server stores an exact instant. */
const toLocal = (iso) => {
  if (!iso) return "";
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const toIso = (local) => (local ? new Date(local).toISOString() : "");
const blank = { title: "", department: "", description: "", closesAt: "", showResults: false };

const Status = ({ election }) => <Badge variant={election.open ? "success" : "default"}>{election.open ? "Open" : "Closed"}</Badge>;

function ElectionForm({ initial = blank, onSave, label }) {
  const toast = useToast();
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const { title, department, description, showResults } = form;
      // An unchanged closing time is left out, so a past one does not block other edits.
      const closing = form.closesAt !== initial.closesAt || initial === blank ? { closesAt: toIso(form.closesAt) } : {};
      await onSave({ title, department, description, showResults, ...closing });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <form onSubmit={submit} className="stack-form">
      <Input id="el-title" label="Election title" required maxLength={160} value={form.title} onChange={set("title")} />
      <Input id="el-department" label="Department" required maxLength={120} value={form.department} onChange={set("department")} />
      <Textarea id="el-description" label="Description (optional)" rows={3} maxLength={1000} value={form.description} onChange={set("description")} />
      <Input id="el-closes" label="Closing date and time (optional)" type="datetime-local" value={form.closesAt} onChange={set("closesAt")} hint="Voting stops automatically at this time. Leave empty to close it yourself." />
      <label className="switch-row">
        <input type="checkbox" checked={form.showResults} onChange={(e) => setForm((f) => ({ ...f, showResults: e.target.checked }))} /> Show results to voters (after they vote, and after voting closes)
      </label>
      <div><Button type="submit" icon={<FaSave />} loading={saving}>{label}</Button></div>
    </form>
  );
}

export function AdminElections() {
  const toast = useToast();
  const navigate = useNavigate();
  const [items, setItems] = useState(null);
  const [creating, setCreating] = useState(false);
  useEffect(() => { api("/elections").then((x) => setItems(x.data)).catch((err) => { toast.error(err.message); setItems([]); }); }, [toast]);
  const create = async (values) => {
    const { data } = await send("/elections", "POST", values);
    toast.success("Election created", "Now add the candidates, then open voting.");
    navigate(`/admin/elections/${data.id}`);
  };
  return (
    <div>
      <PageHeader eyebrow="VOTING" title="Elections" description="Set up department elections and share a link or QR code with students."
        action={<Button icon={<FaPlus />} onClick={() => setCreating(true)}>New election</Button>} />
      {!items ? <PageLoader label="Loading elections…" /> : items.length === 0 ? (
        <EmptyState icon={<FaVoteYea />} title="No elections yet" description="Create your first department election." />
      ) : (
        <div className="election-grid">
          {items.map((e) => (
            <Card key={e.id}>
              <Status election={e} />
              <h3 className="election-title">{e.title}</h3>
              <p className="text-muted">{e.department} · {e.candidates.length} candidates · {e.totalVotes} {e.totalVotes === 1 ? "vote" : "votes"}</p>
              <p className="text-muted">{closingText(e)}</p>
              <Link className="ui-btn ui-btn-outline ui-btn-sm" to={`/admin/elections/${e.id}`}>Manage</Link>
            </Card>
          ))}
        </div>
      )}
      <Modal open={creating} onClose={() => setCreating(false)} title="New election" size="lg">
        <ElectionForm onSave={create} label="Create election" />
      </Modal>
    </div>
  );
}

function ShareCard({ election }) {
  const toast = useToast();
  const codeRef = useRef(null);
  const copy = () => navigator.clipboard.writeText(election.link).then(() => toast.success("Link copied"), () => toast.error("Select the link and copy it."));
  const download = () => {
    // A white border keeps the code scannable when printed.
    const code = codeRef.current.querySelector("canvas");
    const out = Object.assign(document.createElement("canvas"), { width: code.width + 80, height: code.height + 80 });
    const context = out.getContext("2d");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, out.width, out.height);
    context.drawImage(code, 40, 40);
    Object.assign(document.createElement("a"), { href: out.toDataURL("image/png"), download: `vote-qr-${election.id}.png` }).click();
  };
  return (
    <Card>
      <CardHeader><h3>Voting link and QR code</h3></CardHeader>
      <p className="text-muted">Students open the link or scan the code, sign in, and vote.</p>
      <div ref={codeRef} className="election-qr"><QRCodeCanvas value={election.link} size={640} level="M" /></div>
      <p className="election-link">{election.link}</p>
      <div className="d-flex gap-2 flex-wrap">
        <Button size="sm" icon={<FaCopy />} onClick={copy}>Copy link</Button>
        <Button size="sm" variant="outline" icon={<FaDownload />} onClick={download}>Download QR code</Button>
      </div>
    </Card>
  );
}

function CandidateForm({ electionId, candidate, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState({ name: candidate.name || "", position: candidate.position || "", description: candidate.description || "" });
  const [photo, setPhoto] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const body = new FormData();
      Object.entries(form).forEach(([key, value]) => body.append(key, value.trim()));
      if (photo) body.append("photo", photo);
      const path = `/elections/${electionId}/candidates${candidate.id ? `/${candidate.id}` : ""}`;
      const { data } = await apiForm(path, { method: candidate.id ? "PUT" : "POST", body });
      toast.success(candidate.id ? "Candidate updated" : "Candidate added");
      onDone(data);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <form onSubmit={submit} className="stack-form">
      <Input id="ca-name" label="Candidate name" required maxLength={100} value={form.name} onChange={set("name")} />
      <Input id="ca-position" label="Position (optional)" maxLength={80} value={form.position} onChange={set("position")} placeholder="For example: President" hint="Voters choose one candidate for each position. Leave empty for a single race." />
      <Textarea id="ca-description" label="Short description" required rows={4} maxLength={600} value={form.description} onChange={set("description")} />
      <FileDrop label={candidate.id ? "Picture (leave empty to keep the current one)" : "Picture"} dataLabel="Picture" file={photo} onFile={setPhoto}
        preview={candidate.photo ? mediaUrl(candidate.photo) : ""} accept="image/jpeg,image/png,image/webp" maxMb={5} hint="JPG, PNG or WebP, up to 5 MB" required={!candidate.id} />
      <div><Button type="submit" loading={saving}>{candidate.id ? "Save candidate" : "Add candidate"}</Button></div>
    </form>
  );
}

export function AdminElectionDetail() {
  const confirm = useConfirm();
  const { id } = useParams();
  const toast = useToast();
  const navigate = useNavigate();
  const [election, setElection] = useState(null);
  const [missing, setMissing] = useState("");
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  const load = useCallback(() => api(`/elections/${id}`).then((x) => setElection(x.data)), [id]);
  useEffect(() => {
    load().catch((err) => setMissing(err.message));
    const timer = setInterval(() => load().catch(() => {}), 10000); // live count
    return () => clearInterval(timer);
  }, [load]);

  if (missing) return <EmptyState title={missing} />;
  if (!election) return <PageLoader label="Loading election…" />;
  const locked = election.totalVotes > 0;

  const run = async (action) => {
    setBusy(true);
    try { await action(); }
    catch (err) { toast.error(err.message); }
    finally { setBusy(false); }
  };
  const setStatus = (status) => run(async () => {
    if (status === "closed" && !(await confirm({ title: "Close voting?", message: "No one will be able to vote while it is closed.", confirmLabel: "Close voting", danger: false }))) return;
    setElection((await send(`/elections/${id}/status`, "POST", { status })).data);
    toast.success(status === "open" ? "Voting is open" : "Voting is closed");
  });
  const removeElection = () => run(async () => {
    if (!(await confirm({ title: "Delete election?", message: "This permanently deletes the election and all its votes. This cannot be undone." }))) return;
    await api(`/elections/${id}`, { method: "DELETE" });
    navigate("/admin/elections");
  });
  const removeCandidate = (candidate) => run(async () => {
    if (!(await confirm({ title: "Remove candidate?", message: `${candidate.name} will be removed from this election.`, confirmLabel: "Remove" }))) return;
    setElection((await api(`/elections/${id}/candidates/${candidate.id}`, { method: "DELETE" })).data);
  });
  const save = async (values) => {
    setElection((await send(`/elections/${id}`, "PUT", values)).data);
    setVersion((v) => v + 1);
    toast.success("Election saved");
  };

  return (
    <div>
      <Link to="/admin/elections" className="detail-back"><FaArrowLeft aria-hidden="true" /> All elections</Link>
      <PageHeader eyebrow={election.department} title={election.title} description={closingText(election)}
        action={(
          <div className="d-flex gap-2 align-items-center flex-wrap">
            <Status election={election} />
            {election.open && <Link className="ui-btn ui-btn-outline ui-btn-md" to={`/vote/${id}`}><FaVoteYea /> <span>Vote</span></Link>}
            {election.open
              ? <Button icon={<FaLock />} loading={busy} onClick={() => setStatus("closed")}>Close voting</Button>
              : <Button icon={<FaVoteYea />} loading={busy} onClick={() => setStatus("open")}>Open voting</Button>}
            <Button variant="ghost" icon={<FaTrash />} onClick={removeElection}>Delete</Button>
          </div>
        )} />
      <div className="row g-3">
        <div className="col-lg-7">
          <Card className="mb-3">
            <CardHeader action={!locked && <Button size="sm" icon={<FaPlus />} onClick={() => setEditing({})}>Add candidate</Button>}><h3>Candidates</h3></CardHeader>
            {locked && <p className="text-muted">Voting has started, so the candidates can no longer be changed.</p>}
            {election.candidates.length === 0 ? <p className="text-muted">Add at least one candidate before opening voting.</p> : (
              <ul className="candidate-list">
                {election.candidates.map((c) => (
                  <li key={c.id}>
                    <img src={mediaUrl(c.photo)} alt="" />
                    <div><strong>{c.name}</strong>{c.position && <small>{c.position}</small>}<p>{c.description}</p></div>
                    {!locked && (
                      <span>
                        <button type="button" className="icon-btn" aria-label={`Edit ${c.name}`} onClick={() => setEditing(c)}><FaEdit /></button>
                        <button type="button" className="icon-btn danger" aria-label={`Remove ${c.name}`} onClick={() => removeCandidate(c)}><FaTrash /></button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <CardHeader><h3>Results ({election.totalVotes} {election.totalVotes === 1 ? "vote" : "votes"})</h3></CardHeader>
            <ExportBar name="election-results" title={`Results: ${election.title}`} filtered={election.candidates} all={election.candidates} onError={toast.error}
              fields={[
                { label: "Candidate", get: (c) => c.name }, { label: "Position", get: (c) => c.position || "Candidate" },
                { label: "Votes", get: (c) => election.results.find((r) => r.candidateId === c.id)?.votes || 0 },
              ]} />
            <ElectionResults election={election} />
          </Card>
        </div>
        <div className="col-lg-5">
          <ShareCard election={election} />
          <Card className="mt-3">
            <CardHeader><h3>Settings</h3></CardHeader>
            <ElectionForm key={version} initial={{ title: election.title, department: election.department, description: election.description, closesAt: toLocal(election.closesAt), showResults: election.showResults }} onSave={save} label="Save settings" />
          </Card>
        </div>
      </div>
      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing?.id ? "Edit candidate" : "Add candidate"}>
        {editing && <CandidateForm electionId={id} candidate={editing} onDone={(data) => { setElection(data); setEditing(null); }} />}
      </Modal>
    </div>
  );
}
