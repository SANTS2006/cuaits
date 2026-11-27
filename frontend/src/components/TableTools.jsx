/**
 * Search, filters and exports shared by every table and list.
 * A field is { label, get(row), filter?: true | "date", hidden?: boolean (filter only) , exportOnly?: boolean }.
 */
import { useId, useMemo, useState } from "react";
import { FileSpreadsheet, FileText, FileDown, Search, X } from "lucide-react";
import { exportTable } from "../lib/exporters";

const text = (value) => String(value ?? "").trim();
const day = (value) => {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

export function useTableTools(rows, fields) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState({});
  const q = query.trim().toLowerCase();
  const filtered = (rows || []).filter((row) => {
    if (q && !fields.some((f) => text(f.get(row)).toLowerCase().includes(q))) return false;
    return fields.every((f) => {
      if (f.filter === "date") {
        const from = picked[`${f.label}:from`];
        const to = picked[`${f.label}:to`];
        if (!from && !to) return true;
        const value = day((f.raw || f.get)(row));
        return Boolean(value) && (!from || value >= from) && (!to || value <= to);
      }
      return !f.filter || !picked[f.label] || text(f.get(row)) === picked[f.label];
    });
  });
  const active = Boolean(q) || Object.values(picked).some(Boolean);
  return {
    rows: rows || [], fields, filtered, active, query, setQuery, picked,
    pick: (key, value) => setPicked((p) => ({ ...p, [key]: value })),
    reset: () => { setQuery(""); setPicked({}); },
    // Changes whenever a filter does, so pagination can return to the first page.
    key: JSON.stringify([q, picked]),
  };
}

export function FilterBar({ tools, placeholder = "Search…" }) {
  const id = useId();
  const options = useMemo(() => Object.fromEntries(tools.fields.filter((f) => f.filter === true).map((f) => [
    f.label,
    [...new Set(tools.rows.map((row) => text(f.get(row))).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
  ])), [tools.rows, tools.fields]);
  return (
    <div className="table-filters">
      <label className="table-search">
        <Search size={17} aria-hidden="true" />
        <input type="search" value={tools.query} onChange={(e) => tools.setQuery(e.target.value)} placeholder={placeholder} aria-label="Search this list" />
      </label>
      {tools.fields.filter((f) => f.filter === true).map((f) => (
        <label key={f.label} className="table-filter">
          <span>{f.label}</span>
          <select value={tools.picked[f.label] || ""} onChange={(e) => tools.pick(f.label, e.target.value)}>
            <option value="">All</option>
            {options[f.label].map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </label>
      ))}
      {tools.fields.filter((f) => f.filter === "date").map((f) => ["from", "to"].map((end) => (
        <label key={`${f.label}:${end}`} className="table-filter" htmlFor={`${id}-${f.label}-${end}`}>
          <span>{f.label} {end}</span>
          <input id={`${id}-${f.label}-${end}`} type="date" value={tools.picked[`${f.label}:${end}`] || ""} onChange={(e) => tools.pick(`${f.label}:${end}`, e.target.value)} />
        </label>
      )))}
      {tools.active && <button type="button" className="table-clear" onClick={tools.reset}><X size={15} aria-hidden="true" /> Clear filters</button>}
    </div>
  );
}

const FORMATS = [["csv", "CSV", FileDown], ["excel", "Excel", FileSpreadsheet], ["pdf", "PDF", FileText]];

/**
 * Exports the filtered rows by default; when a filter is on, "All records" can be chosen instead.
 * `load(scope)` may be given when the rows have to be fetched from the server.
 */
export function ExportBar({ name, title, fields, filtered = [], all = [], isFiltered, load, filteredCount, allCount, onError }) {
  const [scope, setScope] = useState("filtered");
  const [busy, setBusy] = useState("");
  const useAll = !isFiltered || scope === "all";
  const matching = filteredCount ?? filtered.length;
  const total = allCount ?? all.length;
  const count = useAll ? total : matching;
  const run = async (format) => {
    setBusy(format);
    try {
      const rows = load ? await load(useAll ? "all" : "filtered") : useAll ? all : filtered;
      await exportTable(format, { name, title, fields: fields.filter((f) => !f.hidden), rows });
    } catch (err) {
      (onError || window.alert)(err.message || "The export failed. Please try again.");
    } finally {
      setBusy("");
    }
  };
  return (
    <div className="table-export">
      <span>{isFiltered ? `${matching} of ${total} records match` : `${total} records`}</span>
      {isFiltered && (
        <span className="table-scope" role="group" aria-label="What to export">
          <button type="button" aria-pressed={scope === "filtered"} onClick={() => setScope("filtered")}>Filtered ({matching})</button>
          <button type="button" aria-pressed={scope === "all"} onClick={() => setScope("all")}>All ({total})</button>
        </span>
      )}
      <span className="table-export-buttons">
        {FORMATS.map(([format, label, Icon]) => (
          <button key={format} type="button" disabled={!count || Boolean(busy)} onClick={() => run(format)} aria-label={`Export ${count} records as ${label}`}>
            <Icon size={16} aria-hidden="true" /> {busy === format ? "Preparing…" : label}
          </button>
        ))}
      </span>
    </div>
  );
}
