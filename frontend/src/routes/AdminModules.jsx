/** Executive modules and editors used alongside the main admin pages. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, NavLink, useParams } from "react-router-dom";
import { FaArrowDown, FaArrowLeft, FaArrowUp, FaDownload, FaFileUpload, FaPlus, FaSave, FaSearch, FaTrash } from "react-icons/fa";
import { api, apiForm, downloadFile, post } from "../lib/api";
import { SITE_CHANGED } from "../lib/site";
import { EMAIL_NOTE, isUniversityEmail } from "../lib/validate";
import { Badge, Button, Card, CardHeader, DataTable, EmptyState, Input, Modal, PageHeader, Select, Textarea, useToast } from "../components/UI";
import { PageLoader } from "../components/Loaders";
import TemplateDesigner from "../components/TemplateDesigner";

const money = (value) => `Le ${Number(value || 0).toLocaleString()}`;
const when = (value) => (value ? new Date(value).toLocaleString() : "—");
const send = (path, method, body) => api(path, { method, body: JSON.stringify(body) });

/** Loads one endpoint and exposes a reload function. */
function useData(path) {
  const [state, setState] = useState({ loading: true, payload: null, error: "" });
  const load = useCallback(() => api(path)
    .then((payload) => setState({ loading: false, payload, error: "" }))
    .catch((err) => setState({ loading: false, payload: null, error: err.message })), [path]);
  useEffect(() => { load(); }, [load]);
  return { ...state, data: state.payload?.data, load };
}

const useSearch = (rows, keys) => {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const filtered = !q ? rows : rows.filter((row) => keys.some((key) => String(row[key] || "").toLowerCase().includes(q)));
  const input = (
    <div className="ar-search-wrap">
      <FaSearch className="ar-search-icon" />
      <input type="search" className="ar-search-input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Enter your search" aria-label="Search" />
    </div>
  );
  return { filtered, input };
};

/** Downloads rows as a spreadsheet-safe CSV file. */
export function exportCsv(filename, columns, rows) {
  const cell = (value) => {
    let text = String(value ?? "");
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`; // stop spreadsheet formula injection
    return `"${text.replace(/"/g, '""')}"`;
  };
  const csv = [columns.map(([label]) => cell(label)), ...rows.map((row) => columns.map(([, get]) => cell(get(row))))].map((line) => line.join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }));
  Object.assign(document.createElement("a"), { href: url, download: filename }).click();
  URL.revokeObjectURL(url);
}

export const Tabs = ({ items }) => (
  <nav className="module-tabs">{items.map(([to, label]) => <NavLink key={to} to={to} end>{label}</NavLink>)}</nav>
);

export function StatCards({ items }) {
  return <div className="stat-grid">{items.map(([label, value]) => <div className="stat-tile" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>;
}

/* ───────────── Shared editors ───────────── */
const slug = (label, taken) => {
  const base = `f_${String(label).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30) || "field"}`;
  let id = base;
  for (let n = 2; taken.includes(id); n += 1) id = `${base}_${n}`;
  return id;
};

/** Add, remove, reorder and configure form fields. */
export function FieldBuilder({ fields, onChange, types, allowToggle = false }) {
  const [label, setLabel] = useState("");
  const [type, setType] = useState("text");
  const update = (index, patch) => onChange(fields.map((f, i) => (i === index ? { ...f, ...patch } : f)));
  const move = (index, step) => {
    const next = [...fields];
    const [item] = next.splice(index, 1);
    next.splice(index + step, 0, item);
    onChange(next);
  };
  const add = () => {
    if (!label.trim()) return;
    onChange([...fields, { id: slug(label, fields.map((f) => f.id)), label: label.trim(), type, required: false, enabled: true, builtin: false, options: [] }]);
    setLabel("");
  };
  return (
    <div className="field-builder">
      {fields.length === 0 && <p className="text-muted">No extra fields yet.</p>}
      {fields.map((f, index) => (
        <div className={`field-row ${f.enabled === false ? "is-off" : ""}`} key={f.id}>
          <div className="field-row-main">
            <input className="ui-input" value={f.label} maxLength={120} aria-label="Field label" placeholder="Enter the field label" onChange={(e) => update(index, { label: e.target.value })} />
            <Badge variant="default">{f.type}</Badge>
            {f.locked && <Badge variant="primary">Required by system</Badge>}
          </div>
          {(f.type === "select" || f.type === "multiselect") && !f.locked && (
            <input className="ui-input" defaultValue={(f.options || []).join(", ")} aria-label={`Options for ${f.label}`} placeholder="Enter the options, separated by commas" onBlur={(e) => update(index, { options: e.target.value.split(",").map((o) => o.trim()).filter(Boolean) })} />
          )}
          <div className="field-row-actions">
            <label><input type="checkbox" checked={Boolean(f.required)} disabled={f.locked} onChange={(e) => update(index, { required: e.target.checked })} /> Required</label>
            {allowToggle && <label><input type="checkbox" checked={f.enabled !== false} disabled={f.locked} onChange={(e) => update(index, { enabled: e.target.checked })} /> Shown</label>}
            <button type="button" className="icon-btn" disabled={index === 0} onClick={() => move(index, -1)} aria-label="Move up"><FaArrowUp /></button>
            <button type="button" className="icon-btn" disabled={index === fields.length - 1} onClick={() => move(index, 1)} aria-label="Move down"><FaArrowDown /></button>
            <button type="button" className="icon-btn danger" disabled={f.locked} onClick={() => onChange(fields.filter((_, i) => i !== index))} aria-label={`Remove ${f.label}`}><FaTrash /></button>
          </div>
        </div>
      ))}
      <div className="field-add">
        <input className="ui-input" value={label} maxLength={120} aria-label="New field label" placeholder="Enter the new field label" onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
        <select className="ui-select" value={type} onChange={(e) => setType(e.target.value)} aria-label="New field type">{types.map((t) => <option key={t} value={t}>{t}</option>)}</select>
        <Button variant="outline" icon={<FaPlus />} onClick={add}>Add field</Button>
      </div>
    </div>
  );
}

/** Everyone, or only the students an executive picks. */
export function AudiencePicker({ audience = "all", recipients = [], onChange }) {
  const { data } = useData("/registered-students");
  const { filtered, input } = useSearch(data || [], ["fullName", "email", "studentId"]);
  const toggle = (id) => onChange("selected", recipients.includes(id) ? recipients.filter((r) => r !== id) : [...recipients, id]);
  return (
    <div className="audience-picker">
      <Select label="Who should see this?" value={audience} onChange={(e) => onChange(e.target.value, recipients)}>
        <option value="all">Everyone (public website and all students)</option>
        <option value="selected">Only the students I choose</option>
      </Select>
      <p className="ui-field-hint">Recipients get an in-app and email notification when this is first published.</p>
      {audience === "selected" && (
        <>
          {input}
          <div className="audience-list">
            {filtered.map((s) => (
              <label key={s.id}><input type="checkbox" checked={recipients.includes(s.id)} onChange={() => toggle(s.id)} /><span><strong>{s.fullName}</strong><small>{s.email}</small></span></label>
            ))}
            {!filtered.length && <p className="text-muted">No matching students.</p>}
          </div>
          <small>{recipients.length} selected</small>
        </>
      )}
    </div>
  );
}

export function EventRegistrationEditor({ enabled, fields = [], onChange }) {
  const on = enabled === true || enabled === "true";
  return (
    <div className="audience-picker">
      <label className="switch-row"><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked, fields)} /> Students can register for this event on the website</label>
      {on && (
        <>
          <p className="ui-field-hint">Name, university email, student ID and phone are always collected. Add anything else you need.</p>
          <FieldBuilder fields={fields} types={["text", "textarea", "number", "date", "phone", "email", "select"]} onChange={(next) => onChange(true, next)} />
        </>
      )}
    </div>
  );
}

export function AdminEventDetail() {
  const { id } = useParams();
  const { loading, data, error } = useData(`/events/${id}/rsvps`);
  const { filtered, input } = useSearch(data?.rsvps || [], ["fullName", "email", "studentId"]);
  if (loading) return <PageLoader />;
  if (!data) return <EmptyState title="Event not found" description={error} />;
  const { event, rsvps } = data;
  const answers = (r) => Object.values(r.answers || {}).map((a) => `${a.label}: ${a.value}`).join("; ");
  const columns = [["Full name", (r) => r.fullName], ["Email", (r) => r.email], ["Student ID", (r) => r.studentId], ["Phone", (r) => r.phone], ["Extra details", answers], ["Registered", (r) => when(r.rsvpedAt)]];
  return (
    <div>
      <PageHeader eyebrow="EVENT" title={event.title} description={`${when(event.startDate)} · ${event.location}`} action={<Link to="/admin/events" className="ui-btn ui-btn-outline ui-btn-md"><FaArrowLeft /> <span>All events</span></Link>} />
      <StatCards items={[["Registrations", rsvps.length], ["Capacity", event.capacity || "Unlimited"], ["Registration", event.registrationEnabled ? "Open" : "Off"]]} />
      <div className="inbox-toolbar">{input}<Button variant="outline" icon={<FaDownload />} disabled={!rsvps.length} onClick={() => exportCsv("registrations.csv", columns, rsvps)}>Export CSV</Button></div>
      <DataTable columns={columns.map(([header, get]) => ({ header, cell: (r) => get(r) || "—" }))} rows={filtered} empty={<EmptyState title="No registrations yet" description="Registrations appear here as people sign up." />} />
    </div>
  );
}

export function OrdersSummary() {
  const { data } = useData("/orders/summary");
  if (!data) return null;
  const peak = Math.max(1, ...data.monthly.map((m) => m.revenue));
  return (
    <section className="orders-summary">
      <StatCards items={[["Revenue", money(data.revenue)], ["Orders", data.totalOrders], ["Items sold", data.unitsSold], ["Awaiting payment", money(data.pendingValue)], ["Refunded", money(data.refundedValue)]]} />
      <div className="row g-3 mb-3">
        <div className="col-lg-6">
          <Card><CardHeader><h3>Revenue by month</h3></CardHeader>
            {data.monthly.length ? <div className="bar-list">{data.monthly.map((m) => <div key={m.month}><span>{m.month}</span><i><b style={{ width: `${(m.revenue / peak) * 100}%` }} /></i><strong>{money(m.revenue)}</strong></div>)}</div> : <p className="text-muted">No paid orders yet.</p>}
          </Card>
        </div>
        <div className="col-lg-6">
          <Card><CardHeader><h3>Best sellers</h3></CardHeader>
            {data.topProducts.length ? <div className="bar-list">{data.topProducts.map((p) => <div key={p.name}><span>{p.name}</span><i><b style={{ width: `${(p.revenue / Math.max(1, data.topProducts[0].revenue)) * 100}%` }} /></i><strong>{p.units} sold</strong></div>)}</div> : <p className="text-muted">No sales yet.</p>}
          </Card>
        </div>
      </div>
    </section>
  );
}

/** Edits the membership form or ID card: title, price and fields. */
export function FormBuilderPage({ formKey, heading, note }) {
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { api(`/forms/${formKey}`).then((x) => setForm(x.data)).catch((err) => toast.error(err.message)); }, [formKey, toast]);
  if (!form || form.key !== formKey) return <PageLoader label="Loading form…" />;
  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const fields = form.fields.map(({ id, label, type, required, enabled, options }) => ({ id, label, type, required: Boolean(required), enabled: enabled !== false, options: options || [] }));
      const result = await send(`/forms/${formKey}`, "PUT", { title: form.title, price: Number(form.price), fields });
      setForm(result.data);
      toast.success("Saved");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <>
    <TemplateDesigner key={formKey} formKey={formKey} definition={form} onSaved={(data) => setForm((f) => ({ ...f, template: data.template }))} />
    <Card>
      <CardHeader><h3>{heading}</h3></CardHeader>
      <p className="text-muted">{note}</p>
      <form onSubmit={save}>
        <div className="row g-3">
          <div className="col-md-8"><Input id={`${formKey}-title`} label="Title" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
          <div className="col-md-4"><Input id={`${formKey}-price`} label="Price (Le)" type="number" step="0.01" required value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} hint="Enter 0 for free." /></div>
        </div>
        <FieldBuilder allowToggle fields={form.fields} onChange={(fields) => setForm({ ...form, fields })} types={formKey === "idCard" ? ["text"] : ["text", "textarea", "number", "date", "phone", "email", "select"]} />
        <div className="mt-3"><Button type="submit" icon={<FaSave />} loading={saving}>Save changes</Button></div>
      </form>
    </Card>
    </>
  );
}

/* ───────────── Verified and registered students ───────────── */
const STUDENT_TABS = [["/admin/verified-students", "Verified students"], ["/admin/verified-students/registered", "Registered students"]];

export function AdminVerifiedStudents() {
  const toast = useToast();
  const { loading, data, load } = useData("/verified-students");
  const rows = data || [];
  const { filtered, input } = useSearch(rows, ["email"]);
  const [emails, setEmails] = useState("");
  const [busy, setBusy] = useState("");
  const [report, setReport] = useState(null);

  const run = async (kind, action) => {
    setBusy(kind);
    try {
      const result = await action();
      setReport(result);
      toast.success(`${result.added} added`, result.duplicates ? `${result.duplicates} already on the list` : undefined);
      setEmails("");
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy("");
    }
  };
  const upload = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const body = new FormData();
    body.append("file", file);
    run("file", () => apiForm("/verified-students/upload", { body }));
  };
  const remove = async (row) => {
    if (!window.confirm(`Remove ${row.email} from the verified list? An existing account is not deleted.`)) return;
    await api(`/verified-students/${row._id}`, { method: "DELETE" }).catch((err) => toast.error(err.message));
    load();
  };

  return (
    <div>
      <PageHeader eyebrow="STUDENTS" title="Verified students" description="Only these email addresses can create an account." />
      <Tabs items={STUDENT_TABS} />
      <div className="row g-3 mb-3">
        <div className="col-lg-7">
          <Card><CardHeader><h3>Enter emails</h3></CardHeader>
            <form onSubmit={(e) => { e.preventDefault(); run("text", () => post("/verified-students", { emails })); }}>
              <Textarea id="vs-emails" label="Email addresses" rows={5} required data-list="university-email" maxLength={100000} value={emails} onChange={(e) => setEmails(e.target.value)} placeholder="Enter the emails, separated by commas, spaces or new lines" />
              <p className="ui-field-hint">{EMAIL_NOTE}</p>
              <Button type="submit" icon={<FaPlus />} loading={busy === "text"}>Add emails</Button>
            </form>
          </Card>
        </div>
        <div className="col-lg-5">
          <Card><CardHeader><h3>Upload a file</h3></CardHeader>
            <p className="text-muted">PDF, Excel (.xlsx), Word (.docx), CSV or text, up to 5 MB. Every email found in the file is read.</p>
            <label className="ui-btn ui-btn-outline ui-btn-md file-button">
              <FaFileUpload /> <span>{busy === "file" ? "Reading file…" : "Choose file"}</span>
              <input type="file" accept=".pdf,.docx,.xlsx,.csv,.txt" onChange={upload} disabled={Boolean(busy)} hidden />
            </label>
          </Card>
        </div>
      </div>
      {report?.rejected?.length > 0 && <p className="form-alert">Not added (not a central.edu.sl address): {report.rejected.slice(0, 20).join(", ")}{report.rejected.length > 20 ? ` and ${report.rejected.length - 20} more` : ""}</p>}
      <div className="inbox-toolbar">{input}<span className="ar-count-badge">{rows.length} verified</span></div>
      {loading ? <PageLoader /> : (
        <DataTable
          columns={[
            { header: "Email", cell: (r) => <strong>{r.email}</strong> },
            { header: "Added by", cell: (r) => `${r.addedBy || "—"} (${r.via})` },
            { header: "Added", cell: (r) => when(r.createdAt) },
            { header: "Account", cell: (r) => <Badge variant={r.registered ? "success" : "default"}>{r.registered ? "Registered" : "Not yet"}</Badge> },
            { header: "", cell: (r) => <button type="button" className="icon-btn danger" onClick={() => remove(r)} aria-label={`Remove ${r.email}`}><FaTrash /></button> },
          ]}
          rows={filtered}
          empty={<EmptyState title="No verified students yet" description="Add emails above so students can register." />}
        />
      )}
    </div>
  );
}

const STUDENT_COLUMNS = [
  ["Full name", (s) => s.fullName], ["Student ID", (s) => s.studentId], ["Email", (s) => s.email], ["Phone", (s) => s.phone],
  ["Programme", (s) => s.programme], ["Level", (s) => s.level], ["Membership", (s) => s.membershipStatus], ["Member number", (s) => s.memberNumber],
  ["Sign-up method", (s) => s.authProvider], ["Joined", (s) => when(s.createdAt)],
];

export function AdminRegisteredStudents() {
  const { loading, data } = useData("/registered-students");
  const rows = data || [];
  const { filtered, input } = useSearch(rows, ["fullName", "email", "studentId", "memberNumber", "programme"]);
  const [selected, setSelected] = useState(null);
  const details = selected ? [
    ...STUDENT_COLUMNS.map(([label, get]) => [label, get(selected)]),
    ...["sex", "dateOfBirth", "nationality", "religion", "maritalStatus", "modeOfStudy", "alternativePhone", "address", "nextOfKinName", "nextOfKinRelationship", "nextOfKinPhone", "skills", "motivation", "emailVerifiedAt", "termsAcceptedAt"].map((k) => [k.replace(/([A-Z])/g, " $1").toLowerCase(), selected[k]]),
    ["interests", (selected.interests || []).join(", ")],
    ...Object.values(selected.customFields || {}).map((f) => [f.label, f.value]),
  ].filter(([, v]) => v) : [];
  return (
    <div>
      <PageHeader eyebrow="STUDENTS" title="Registered students" description="Everyone with an account." action={<Button variant="outline" icon={<FaDownload />} disabled={!rows.length} onClick={() => exportCsv("students.csv", STUDENT_COLUMNS, rows)}>Export CSV</Button>} />
      <Tabs items={STUDENT_TABS} />
      <div className="inbox-toolbar">{input}<span className="ar-count-badge">{rows.length} accounts</span></div>
      {loading ? <PageLoader /> : (
        <DataTable
          columns={[
            { header: "Name", cell: (r) => <strong>{r.fullName}</strong> },
            { header: "Student ID", cell: (r) => r.studentId },
            { header: "Email", cell: (r) => r.email },
            { header: "Membership", cell: (r) => <Badge variant={r.membershipStatus}>{r.membershipStatus}</Badge> },
            { header: "Joined", cell: (r) => when(r.createdAt) },
            { header: "", cell: (r) => <Button size="sm" variant="outline" onClick={() => setSelected(r)}>Details</Button> },
          ]}
          rows={filtered}
          empty={<EmptyState title="No accounts yet" description="Students appear here once they register." />}
        />
      )}
      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title={selected?.fullName || ""} size="lg">
        <dl className="detail-grid">{details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{String(value)}</dd></div>)}</dl>
      </Modal>
    </div>
  );
}

/* ───────────── Contributions ───────────── */
const TYPES = ["dues", "donation", "sponsorship", "in-kind", "fundraising", "other"];
const METHODS = ["cash", "mobile-money", "bank", "monime", "in-kind", "other"];
const today = () => new Date().toISOString().slice(0, 10);
const blank = () => ({ contributorName: "", contributorEmail: "", type: "dues", amount: "", method: "cash", date: today(), purpose: "", notes: "" });

export function AdminContributions() {
  const toast = useToast();
  const { loading, data, payload, load } = useData("/contributions");
  const rows = useMemo(() => data || [], [data]);
  const { filtered, input } = useSearch(rows, ["contributorName", "purpose", "type", "method"]);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const save = async (event) => {
    event.preventDefault();
    if (form.contributorEmail && !isUniversityEmail(form.contributorEmail)) return toast.error(EMAIL_NOTE);
    setSaving(true);
    try {
      const { _id, createdAt, updatedAt, currency, recordedBy, updatedBy, ...body } = form;
      await send(_id ? `/contributions/${_id}` : "/contributions", _id ? "PUT" : "POST", { ...body, amount: Number(body.amount) });
      setForm(null);
      toast.success("Contribution saved");
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
    return undefined;
  };
  const remove = async (row) => {
    if (!window.confirm(`Permanently delete the ${money(row.amount)} record from ${row.contributorName}?`)) return;
    await api(`/contributions/${row._id}`, { method: "DELETE" }).catch((err) => toast.error(err.message));
    load();
  };
  const columns = [["Date", (r) => r.date], ["Contributor", (r) => r.contributorName], ["Type", (r) => r.type], ["Amount", (r) => r.amount], ["Method", (r) => r.method], ["Purpose", (r) => r.purpose], ["Notes", (r) => r.notes], ["Recorded by", (r) => r.recordedBy]];
  const summary = payload?.summary;

  return (
    <div>
      <PageHeader eyebrow="FINANCE" title="Contributions" description="Record every contribution to the association." action={<Button icon={<FaPlus />} onClick={() => setForm(blank())}>Add contribution</Button>} />
      {summary && <StatCards items={[["Total", money(summary.total)], ["Records", summary.count], ...Object.entries(summary.byType).map(([k, v]) => [k, money(v)])]} />}
      <div className="inbox-toolbar">{input}<Button variant="outline" icon={<FaDownload />} disabled={!rows.length} onClick={() => exportCsv("contributions.csv", columns, rows)}>Export CSV</Button></div>
      {loading ? <PageLoader /> : (
        <DataTable
          columns={[
            ...columns.slice(0, 6).map(([header, get]) => ({ header, cell: (r) => (header === "Amount" ? money(get(r)) : get(r)) })),
            { header: "", cell: (r) => <span className="row-actions"><Button size="sm" variant="outline" onClick={() => setForm({ ...r })}>Edit</Button><button type="button" className="icon-btn danger" onClick={() => remove(r)} aria-label="Delete"><FaTrash /></button></span> },
          ]}
          rows={filtered}
          empty={<EmptyState title="No contributions recorded" description="Add the first record." />}
        />
      )}
      <Modal open={Boolean(form)} onClose={() => !saving && setForm(null)} title={form?._id ? "Edit contribution" : "Add contribution"} size="lg">
        {form && (
          <form onSubmit={save} className="row g-3">
            <div className="col-md-6"><Input id="k-name" label="Contributor name" required value={form.contributorName} onChange={set("contributorName")} /></div>
            <div className="col-md-6"><Input id="k-email" label="Contributor email (optional)" type="email" value={form.contributorEmail || ""} onChange={set("contributorEmail")} /></div>
            <div className="col-md-4"><Select id="k-type" label="Type" value={form.type} onChange={set("type")}>{TYPES.map((t) => <option key={t}>{t}</option>)}</Select></div>
            <div className="col-md-4"><Input id="k-amount" label="Amount (Le)" type="number" step="0.01" required value={form.amount} onChange={set("amount")} /></div>
            <div className="col-md-4"><Select id="k-method" label="Method" value={form.method} onChange={set("method")}>{METHODS.map((t) => <option key={t}>{t}</option>)}</Select></div>
            <div className="col-md-4"><Input id="k-date" label="Date" type="date" required value={form.date} onChange={set("date")} /></div>
            <div className="col-md-8"><Input id="k-purpose" label="Purpose" required value={form.purpose} onChange={set("purpose")} /></div>
            <div className="col-12"><Textarea id="k-notes" label="Notes" rows={3} value={form.notes || ""} onChange={set("notes")} /></div>
            <div className="col-12"><Button type="submit" loading={saving}>Save</Button></div>
          </form>
        )}
      </Modal>
    </div>
  );
}

/* ───────────── Records ───────────── */
const size = (bytes) => (bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

export function AdminRecords() {
  const toast = useToast();
  const { loading, data, load } = useData("/records");
  const [kind, setKind] = useState("all");
  const rows = (data || []).filter((r) => kind === "all" || r.kind === kind);
  const { filtered, input } = useSearch(rows, ["title", "category", "originalName", "description"]);
  const [form, setForm] = useState({ title: "", category: "", description: "" });
  const [file, setFile] = useState(null);
  const [inputKey, setInputKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const upload = async (event) => {
    event.preventDefault();
    if (!file) return toast.error("Choose a file to upload.");
    if (file.size > 50 * 1048576) return toast.error("The file must be 50 MB or smaller.");
    setSaving(true);
    try {
      const body = new FormData();
      Object.entries(form).forEach(([k, v]) => body.append(k, v));
      body.append("file", file);
      await apiForm("/records", { body });
      setForm({ title: "", category: "", description: "" });
      setFile(null);
      setInputKey((n) => n + 1);
      toast.success("File uploaded");
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
    return undefined;
  };
  const remove = async (row) => {
    if (!window.confirm(`Permanently delete "${row.title}" and its file? This cannot be undone.`)) return;
    await api(`/records/${row._id}`, { method: "DELETE" }).catch((err) => toast.error(err.message));
    load();
  };

  return (
    <div>
      <PageHeader eyebrow="ARCHIVE" title="Records" description="Private storage for association documents, images and videos. Only executives can open them." />
      <Card>
        <CardHeader><h3>Upload a record</h3></CardHeader>
        <form onSubmit={upload} className="row g-3">
          <div className="col-md-6"><Input id="rec-title" label="Title" required maxLength={200} value={form.title} onChange={set("title")} /></div>
          <div className="col-md-6"><Input id="rec-cat" label="Category" required maxLength={80} value={form.category} onChange={set("category")} /></div>
          <div className="col-12"><Textarea id="rec-desc" label="Description (optional)" rows={2} maxLength={2000} value={form.description} onChange={set("description")} /></div>
          <div className="col-12">
            <input key={inputKey} className="ui-input" type="file" required aria-label="File" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,.pdf,.docx,.xlsx,.pptx" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            <p className="ui-field-hint">Images, MP4 or WebM video, PDF, Word, Excel or PowerPoint, up to 50 MB.</p>
          </div>
          <div className="col-12"><Button type="submit" icon={<FaFileUpload />} loading={saving}>{saving ? "Uploading…" : "Upload"}</Button></div>
        </form>
      </Card>
      <div className="inbox-toolbar mt-3">
        {input}
        <div className="chip-row">{["all", "document", "image", "video"].map((k) => <button type="button" key={k} className={`chip ${kind === k ? "is-active" : ""}`} onClick={() => setKind(k)}>{k}</button>)}</div>
      </div>
      {loading ? <PageLoader /> : (
        <DataTable
          columns={[
            { header: "Title", cell: (r) => <><strong>{r.title}</strong><br /><small className="text-muted">{r.originalName}</small></> },
            { header: "Category", cell: (r) => r.category },
            { header: "Type", cell: (r) => <Badge variant="primary">{r.kind}</Badge> },
            { header: "Size", cell: (r) => size(r.size) },
            { header: "Uploaded", cell: (r) => <>{when(r.createdAt)}<br /><small className="text-muted">{r.uploadedBy}</small></> },
            { header: "", cell: (r) => <span className="row-actions"><Button size="sm" variant="outline" icon={<FaDownload />} onClick={() => downloadFile(`/records/${r._id}/file`, r.originalName).catch((err) => toast.error(err.message))}>Download</Button><button type="button" className="icon-btn danger" onClick={() => remove(r)} aria-label="Delete"><FaTrash /></button></span> },
          ]}
          rows={filtered}
          empty={<EmptyState title="No records yet" description="Uploaded files appear here." />}
        />
      )}
    </div>
  );
}

/* ───────────── Website content ───────────── */
const SOCIALS = ["facebook", "instagram", "x", "linkedin", "youtube", "tiktok", "whatsapp"];
const lines = (value) => value.split("\n").map((v) => v.trim()).filter(Boolean);

export function AdminSiteContent() {
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    api("/site").then(({ data }) => setForm({ ...data, emails: data.emails.join("\n"), phones: data.phones.join("\n") })).catch((err) => toast.error(err.message));
  }, [toast]);
  if (!form) return <PageLoader />;
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const social = Object.fromEntries(SOCIALS.map((k) => [k, (form.social?.[k] || "").trim()]));
      await send("/site", "PUT", { emails: lines(form.emails), phones: lines(form.phones), address: form.address, officeHours: form.officeHours, mapUrl: form.mapUrl.trim(), about: form.about, social });
      window.dispatchEvent(new Event(SITE_CHANGED));
      toast.success("Website updated");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div>
      <PageHeader eyebrow="WEBSITE" title="Website content" description="Contact details and social links shown across the public website." />
      <form onSubmit={save} className="row g-3">
        <div className="col-lg-6">
          <Card><CardHeader><h3>Contact details</h3></CardHeader>
            <div className="stack-form">
              <Textarea id="s-emails" data-list="email" label="Email addresses (one per line)" rows={2} value={form.emails} onChange={set("emails")} />
              <Textarea id="s-phones" data-list="phone" label="Phone numbers (one per line)" rows={2} value={form.phones} onChange={set("phones")} />
              <Input id="s-address" label="Address" maxLength={300} value={form.address} onChange={set("address")} />
              <Input id="s-hours" label="Office hours" maxLength={200} value={form.officeHours} onChange={set("officeHours")} />
              <Input id="s-map" label="Map link" type="url" value={form.mapUrl} onChange={set("mapUrl")} hint="A Google Maps embed link is shown as a map." />
              <Textarea id="s-about" label="Footer description" rows={4} maxLength={1000} value={form.about} onChange={set("about")} />
            </div>
          </Card>
        </div>
        <div className="col-lg-6">
          <Card><CardHeader><h3>Social links</h3></CardHeader>
            <div className="stack-form">
              {SOCIALS.map((k) => <Input key={k} id={`s-${k}`} label={`${k === "x" ? "X (Twitter)" : k[0].toUpperCase() + k.slice(1)} link`} type="url" value={form.social?.[k] || ""} onChange={(e) => setForm((f) => ({ ...f, social: { ...f.social, [k]: e.target.value } }))} />)}
            </div>
          </Card>
        </div>
        <div className="col-12"><Button type="submit" icon={<FaSave />} loading={saving}>Save website content</Button></div>
      </form>
    </div>
  );
}
