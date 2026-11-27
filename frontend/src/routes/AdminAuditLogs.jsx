/** Read-only history of activity on the website and the management system. */
import { useCallback, useEffect, useState } from "react";
import { FaDownload, FaSyncAlt } from "react-icons/fa";
import { api } from "../lib/api";
import { PageLoader } from "../components/Loaders";
import { Badge, Button, DataTable, EmptyState, Input, Modal, PageHeader, Pagination, Select, useToast } from "../components/UI";

const PAGE_SIZE = 25;
const when = (value) => new Date(value).toLocaleString();
const query = (filters, page, pageSize) => new URLSearchParams({ ...filters, page, pageSize }).toString();
const who = (r) => r.actorName || r.actorEmail || "Visitor (not signed in)";
// A leading quote stops spreadsheet apps from running a value as a formula.
const cell = (value) => `"${String(value ?? "").replace(/^[=+\-@\t\r]/, "'$&").replaceAll('"', '""')}"`;

export default function AdminAuditLogs() {
  const toast = useToast();
  const [filters, setFilters] = useState({ search: "", actorType: "", category: "", outcome: "", from: "", to: "" });
  const [applied, setApplied] = useState(filters);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [selected, setSelected] = useState(null);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(() => api(`/audit-logs?${query(applied, page, PAGE_SIZE)}`)
    .then(setResult)
    .catch((err) => { toast.error(err.message); setResult((r) => r || { data: [], total: 0, categories: [] }); }), [applied, page, toast]);
  useEffect(() => { load(); }, [load]);
  // Typing in the search box waits briefly before searching.
  useEffect(() => {
    const timer = setTimeout(() => { setApplied(filters); setPage(1); }, 350);
    return () => clearTimeout(timer);
  }, [filters]);

  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));

  const exportCsv = async () => {
    setExporting(true);
    try {
      const { data } = await api(`/audit-logs?${query(applied, 1, 5000)}`);
      const columns = [
        ["Date and time", (r) => when(r.createdAt)], ["User type", (r) => r.actorType], ["Name", (r) => r.actorName], ["Email", (r) => r.actorEmail],
        ["Student ID", (r) => r.actorStudentId], ["Activity", (r) => r.action], ["Category", (r) => r.category], ["Result", (r) => `${r.outcome} (${r.status})`],
        ["Request", (r) => `${r.method} ${r.path}`], ["IP address", (r) => r.ip], ["Device", (r) => r.userAgent],
        ["Records changed", (r) => (r.changes || []).map((c) => `${c.operation} ${c.collection}: ${c.label || c.id}`).join("; ")],
        ["Submitted details", (r) => JSON.stringify(r.details || {})],
      ];
      const csv = [columns.map(([name]) => cell(name)).join(","), ...data.map((r) => columns.map(([, get]) => cell(get(r))).join(","))].join("\r\n");
      const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" }));
      Object.assign(document.createElement("a"), { href: url, download: `cuaits-audit-log-${new Date().toISOString().slice(0, 10)}.csv` }).click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setExporting(false);
    }
  };

  const details = selected ? [
    ["Date and time", when(selected.createdAt)], ["Activity", selected.action], ["Result", `${selected.outcome} (${selected.status})`],
    ["User type", selected.actorType], ["Name", selected.actorName], ["Email", selected.actorEmail], ["Student ID", selected.actorStudentId],
    ["User record ID", selected.actorId], ["IP address", selected.ip], ["Device and browser", selected.userAgent], ["Request", `${selected.method} ${selected.path}`],
    ["Uploaded file", selected.file ? `${selected.file.name} (${Math.ceil(selected.file.size / 1024)} KB)` : ""],
  ] : [];

  return (
    <div>
      <PageHeader eyebrow="SYSTEM" title="Audit logs" description="Every activity on the website and the system, with the person who did it."
        action={<div className="d-flex gap-2"><Button variant="outline" icon={<FaSyncAlt />} onClick={load}>Refresh</Button><Button icon={<FaDownload />} loading={exporting} onClick={exportCsv}>Export CSV</Button></div>} />
      <div className="row g-2 mb-3">
        <div className="col-md-4"><Input id="al-search" label="Search" maxLength={200} placeholder="Name, email, student ID, activity or IP" value={filters.search} onChange={set("search")} /></div>
        <div className="col-6 col-md-2"><Select id="al-actor" label="User type" value={filters.actorType} onChange={set("actorType")}>
          <option value="">All</option><option value="executive">Executives</option><option value="student">Students</option><option value="guest">Visitors</option><option value="system">System</option>
        </Select></div>
        <div className="col-6 col-md-2"><Select id="al-category" label="Category" value={filters.category} onChange={set("category")}>
          <option value="">All</option>{(result?.categories || []).map((c) => <option key={c} value={c}>{c}</option>)}
        </Select></div>
        <div className="col-6 col-md-2"><Select id="al-outcome" label="Result" value={filters.outcome} onChange={set("outcome")}>
          <option value="">All</option><option value="success">Successful</option><option value="failed">Failed</option>
        </Select></div>
        <div className="col-6 col-md-1"><Input id="al-from" label="From" type="date" value={filters.from} onChange={set("from")} /></div>
        <div className="col-6 col-md-1"><Input id="al-to" label="To" type="date" value={filters.to} onChange={set("to")} /></div>
      </div>
      {!result ? <PageLoader label="Loading audit logs…" /> : (
        <>
          <p className="text-muted">{result.total.toLocaleString()} entries</p>
          <div className="table-responsive">
            <DataTable
              columns={[
                { header: "When", cell: (r) => when(r.createdAt) },
                { header: "User", cell: (r) => <><strong>{who(r)}</strong><div className="text-muted" style={{ fontSize: 12 }}>{[r.actorType, r.actorEmail, r.actorStudentId].filter(Boolean).join(" · ")}</div></> },
                { header: "Activity", cell: (r) => <>{r.action}{r.changes?.[0]?.label && <div className="text-muted" style={{ fontSize: 12 }}>{r.changes[0].label}</div>}</> },
                { header: "Result", cell: (r) => <Badge variant={r.outcome === "success" ? "success" : "open"}>{r.outcome}</Badge> },
                { header: "", cell: (r) => <Button size="sm" variant="outline" onClick={() => setSelected(r)}>Details</Button> },
              ]}
              rows={result.data}
              empty={<EmptyState title="No activity found" description="Try different filters." />}
            />
          </div>
          <Pagination page={page} pageSize={PAGE_SIZE} total={result.total} onChange={setPage} />
        </>
      )}
      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title="Activity details" size="lg">
        {selected && (
          <>
            <dl className="audit-details">
              {details.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>
            {selected.changes?.length > 0 && (
              <><h6>Records changed</h6><ul>{selected.changes.map((c, i) => <li key={i}>{c.operation} in {c.collection}: {c.label || c.id}{c.fields?.length ? ` (${c.fields.join(", ")})` : ""}</li>)}</ul></>
            )}
            {Object.keys(selected.details || {}).length > 0 && <><h6>Submitted details</h6><pre className="audit-json">{JSON.stringify(selected.details, null, 2)}</pre></>}
          </>
        )}
      </Modal>
    </div>
  );
}
