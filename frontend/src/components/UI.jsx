import { Link as LinkIcon, Lock, Mail, Phone, Search as SearchIcon } from "lucide-react";
import { SelectMenu } from "./SelectMenu";
import { EMAIL_NOTE, placeholderFor, rulesFor } from "../lib/validate";
import React, { Children, createContext, isValidElement, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ExportBar, FilterBar, useTableTools } from "./TableTools";
import { FaCheck, FaExclamationTriangle, FaTimes, FaInfoCircle, FaSpinner, FaChevronLeft, FaChevronRight, FaEye, FaEyeSlash } from "../lib/icons";

/* ─────────────────────────────────────────────────────────────────────
 *  Button
 *  Uses plain .ui-btn-* classes defined in App.css — no Tailwind needed.
 * ───────────────────────────────────────────────────────────────────── */
export const Button = React.forwardRef(function Button(
  { variant = "primary", size = "md", icon, iconRight, loading, disabled, block, children, className = "", style, type = "button", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      {...rest}
      className={`ui-btn ui-btn-${variant} ui-btn-${size} ${block ? "ui-btn-block" : ""} ${className}`}
      style={style}
    >
      {loading ? <FaSpinner className="spinner" /> : icon}
      {children != null && children !== "" && <span>{children}</span>}
      {!loading && iconRight}
    </button>
  );
});

/* ─────────────────────────────────────────────────────────────────────
 *  Card
 * ───────────────────────────────────────────────────────────────────── */
export function Card({ children, className = "", padded = true, hover = false, style }) {
  return (
    <div className={`ui-card ${padded ? "ui-card-padded" : ""} ${hover ? "ui-card-hover" : ""} ${className}`} style={style}>
      {children}
    </div>
  );
}

export function CardHeader({ children, className = "", action }) {
  return (
    <div className={`ui-card-header ${className}`}>
      <div>{children}</div>
      {action && <div className="ui-card-header-action">{action}</div>}
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────
 *  Badge
 * ───────────────────────────────────────────────────────────────────── */
export function Badge({ children, variant = "default", size = "md", className = "", pill = true }) {
  return (
    <span className={`ui-badge ui-badge-${variant} ${size === "sm" ? "ui-badge-sm" : ""} ${pill ? "ui-badge-pill" : ""} ${className}`}>
      {children}
    </span>
  );
}

/* ─────────────────────────────────────────────────────────────────────
 *  Form fields — Input / Select / Textarea
 * ───────────────────────────────────────────────────────────────────── */
const INPUT_ICONS = { email: Mail, tel: Phone, search: SearchIcon, password: Lock, url: LinkIcon };
const NO_PLACEHOLDER = ["file", "checkbox", "radio", "date", "datetime-local", "time", "month", "color", "range", "hidden"];

export function Input({ label, id, hint, error, containerClass = "", className = "", labelClass = "", ...rest }) {
  const type = rest.type || "text";
  const isPassword = type === "password";
  const [show, setShow] = useState(false);
  const placeholder = rest.placeholder || (NO_PLACEHOLDER.includes(type) ? undefined : placeholderFor(label));
  const note = hint || (type === "email" ? EMAIL_NOTE : "");
  const Affix = INPUT_ICONS[type];
  return (
    <div className={`ui-field ${containerClass}`}>
      {label && <label htmlFor={id} className={`ui-field-label ${labelClass}`}>{label}</label>}
      <span className={`${isPassword ? "ui-password" : "ui-input-wrap"} ${Affix ? "has-affix" : ""}`}>
        {Affix && <Affix className="ui-input-icon" size={17} aria-hidden="true" />}
        <input id={id} className={`ui-input ${error ? "ui-input-error" : ""} ${className}`} {...rulesFor(type)} {...rest} type={isPassword && show ? "text" : type} placeholder={placeholder} aria-label={label ? undefined : placeholder} aria-invalid={error ? true : undefined} />
        {isPassword && (
          <button type="button" className="ui-password-toggle" onClick={() => setShow((v) => !v)} aria-label={show ? "Hide password" : "Show password"} aria-pressed={show}>
            {show ? <FaEyeSlash /> : <FaEye />}
          </button>
        )}
      </span>
      {error  && <p className="ui-field-error"><FaExclamationTriangle size={11} /> {error}</p>}
      {!error && note && <p className="ui-field-hint">{note}</p>}
    </div>
  );
}

/** Reads <option> children, so pages describe choices exactly as they would for a plain select. */
const readOptions = (children) => Children.toArray(children).flatMap((child) => {
  if (!isValidElement(child)) return [];
  if (child.type !== "option") return readOptions(child.props.children);
  const text = Children.toArray(child.props.children).join("");
  return [{ value: child.props.value ?? text, label: text, disabled: child.props.disabled }];
});

export function Select({ label, id, name, error, children, value, onChange, required, disabled, containerClass = "", className = "", placeholder, "aria-label": ariaLabel }) {
  const options = readOptions(children);
  return (
    <div className={`ui-field ${containerClass}`}>
      <SelectMenu id={id} name={name} label={label} ariaLabel={ariaLabel} value={value} options={options} required={required} disabled={disabled} error={error}
        placeholder={placeholder || options.find((o) => o.value === "")?.label || "Choose an option"} className={`is-plain ${className}`}
        onChange={(next) => onChange?.({ target: { value: next, id, name } })} />
      {error && <p className="ui-field-error"><FaExclamationTriangle size={11} /> {error}</p>}
    </div>
  );
}

export function Textarea({ label, id, error, rows = 4, containerClass = "", className = "", ...rest }) {
  return (
    <div className={`ui-field ${containerClass}`}>
      {label && <label htmlFor={id} className="ui-field-label">{label}</label>}
      <textarea id={id} rows={rows} maxLength={5000} className={`ui-textarea ${error ? "ui-input-error" : ""} ${className}`} {...rest} placeholder={rest.placeholder || placeholderFor(label)} />
      {error && <p className="ui-field-error"><FaExclamationTriangle size={11} /> {error}</p>}
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────
 *  EmptyState
 * ───────────────────────────────────────────────────────────────────── */
export function EmptyState({ icon, title, description, action, className = "" }) {
  return (
    <div className={`ui-empty ${className}`}>
      {icon && <div className="ui-empty-icon">{icon}</div>}
      {title       && <h4 className="ui-empty-title">{title}</h4>}
      {description && <p  className="ui-empty-desc">{description}</p>}
      {action}
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────
 *  Skeleton loaders
 * ───────────────────────────────────────────────────────────────────── */
export function Skeleton({ className = "", style, width, height, rounded = "md" }) {
  return <div className={`ui-skeleton ui-skeleton-${rounded} ${className}`} style={{ width, height, ...style }} />;
}

export function SkeletonCard() {
  return (
    <div className="ui-card ui-card-padded">
      <Skeleton height={16} width="40%" style={{ marginBottom: 16 }} />
      <Skeleton height={12} style={{ marginBottom: 8 }} />
      <Skeleton height={12} width="85%" style={{ marginBottom: 8 }} />
      <Skeleton height={12} width="70%" />
    </div>
  );
}

export function SkeletonProfile() {
  return (
    <div className="ui-card" style={{ overflow: "hidden" }}>
      <Skeleton height={270} width="100%" rounded="sm" />
      <div style={{ padding: 16 }}>
        <Skeleton height={14} width="60%" style={{ marginBottom: 12 }} />
        <Skeleton height={20} width="80%" style={{ marginBottom: 12 }} />
        <Skeleton height={12} />
      </div>
    </div>
  );
}

export function SkeletonTable({ rows = 5 }) {
  return (
    <div className="ui-card ui-card-padded">
      <Skeleton height={14} width="30%" style={{ marginBottom: 16 }} />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 0", borderBottom: i < rows - 1 ? "1px solid var(--border)" : "none" }}>
          <Skeleton width={36} height={36} rounded="full" style={{ flexShrink: 0 }} />
          <div style={{ flex: 1 }}>
            <Skeleton height={12} width="40%" style={{ marginBottom: 8 }} />
            <Skeleton height={10} width="70%" />
          </div>
          <Skeleton width={80} height={24} rounded="md" />
        </div>
      ))}
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────
 *  Pagination
 * ───────────────────────────────────────────────────────────────────── */
export function Pagination({ page = 1, pageSize = 10, total = 0, onChange, className = "" }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const go = (p) => p >= 1 && p <= pages && onChange?.(p);
  const range = useMemo(() => {
    const out = [];
    const start = Math.max(1, page - 2);
    const end = Math.min(pages, start + 4);
    for (let i = start; i <= end; i++) out.push(i);
    return out;
  }, [page, pages]);
  if (pages <= 1) return null;

  return (
    <nav className={`ui-pagination ${className}`}>
      <p className="ui-pagination-info">
        Showing <strong>{Math.min((page - 1) * pageSize + 1, total)}</strong>–
        <strong>{Math.min(page * pageSize, total)}</strong> of <strong>{total}</strong>
      </p>
      <div className="ui-pagination-pages">
        <Button variant="outline" size="sm" icon={<FaChevronLeft size={11} />} onClick={() => go(page - 1)} disabled={page === 1} />
        {range[0] > 1 && <>
          <Button variant="ghost" size="sm" onClick={() => go(1)}>1</Button>
          {range[0] > 2 && <span className="ui-pagination-ellipsis">…</span>}
        </>}
        {range.map((p) => (
          <Button key={p} variant={p === page ? "primary" : "ghost"} size="sm" onClick={() => go(p)}>{p}</Button>
        ))}
        {range[range.length - 1] < pages && <>
          {range[range.length - 1] < pages - 1 && <span className="ui-pagination-ellipsis">…</span>}
          <Button variant="ghost" size="sm" onClick={() => go(pages)}>{pages}</Button>
        </>}
        <Button variant="outline" size="sm" icon={<FaChevronRight size={11} />} onClick={() => go(page + 1)} disabled={page === pages} />
      </div>
    </nav>
  );
}

/* ─────────────────────────────────────────────────────────────────────
 *  RowMenu — three-dot action dropdown
 * ───────────────────────────────────────────────────────────────────── */
export function RowMenu({ actions, className = "", label = "Row actions" }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const ref = useRef(null);
  const menuRef = useRef(null);

  const place = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const menuW = 188;
    const menuH = Math.min(280, (actions?.length || 2) * 40 + 16);
    const openUp = window.innerHeight - r.bottom < menuH + 12 && r.top > menuH + 12;
    const top = openUp ? r.top - menuH - 6 : r.bottom + 6;
    let left = r.right - menuW;
    left = Math.min(Math.max(8, left), window.innerWidth - menuW - 8);
    setPos({ top, left });
  }, [actions]);

  const toggle = (e) => {
    e.stopPropagation();
    if (open) {
      setOpen(false);
      return;
    }
    place();
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    place();
    const onPointer = (e) => {
      if (ref.current?.contains(e.target) || menuRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onScroll = () => setOpen(false);
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onPointer);
    window.addEventListener("resize", onScroll);
    window.addEventListener("scroll", onScroll, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, place]);

  return (
    <div ref={ref} className={`ui-rowmenu ${className}`}>
      <div className="row-inline">
        {actions.map((a) => (
          <button key={a.label} type="button" onClick={(e) => { e.stopPropagation(); a.onClick?.(); }} className={`row-inline-btn ${a.danger ? "is-danger" : ""}`}>
            {a.icon}<span>{a.label}</span>
          </button>
        ))}
      </div>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
        className={`ui-rowmenu-trigger ${open ? "is-open" : ""}`}
      >
        <span className="ui-rowmenu-dots" aria-hidden="true">
          <span /><span /><span />
        </span>
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          className="rowmenu-menu"
          role="menu"
          style={{ top: pos.top, left: pos.left }}
        >
          {actions.map((a, i) => (
            <button
              key={i}
              type="button"
              role="menuitem"
              onClick={() => { setOpen(false); a.onClick?.(); }}
              className={`rowmenu-item ${a.danger ? "rowmenu-item-danger" : ""}`}
            >
              {a.icon && <span className="rowmenu-item-icon">{a.icon}</span>}
              {a.label}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────
 *  Toast
 * ───────────────────────────────────────────────────────────────────── */
const ToastCtx = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const id = useRef(0);
  const show = useCallback(({ title, message, variant = "info", duration = 4000 }) => {
    const t = { id: ++id.current, title, message, variant, duration };
    setToasts((xs) => [...xs, t]);
    if (duration > 0) setTimeout(() => setToasts((xs) => xs.filter((x) => x.id !== t.id)), duration);
    return t.id;
  }, []);
  const dismiss = useCallback((i) => setToasts((xs) => xs.filter((x) => x.id !== i)), []);
  const api = useMemo(() => ({
    show, dismiss,
    success: (m, t = "Success") => show({ title: t, message: m, variant: "success" }),
    error:   (m, t = "Error")   => show({ title: t, message: m, variant: "danger" }),
    warn:    (m, t = "Warning") => show({ title: t, message: m, variant: "warning" }),
    info:    (m, t = "Info")    => show({ title: t, message: m, variant: "info" }),
  }), [show, dismiss]);
  return (
    <ToastCtx.Provider value={api}>
      {children}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => {
          const icons = { success: <FaCheck />, danger: <FaTimes />, warning: <FaExclamationTriangle />, info: <FaInfoCircle /> };
          return (
            <div key={t.id} className={`toast-card toast-${t.variant} toast-in`} role="status">
              <div className="toast-icon">{icons[t.variant] || <FaInfoCircle />}</div>
              <div style={{ flex: 1 }}>
                {t.title   && <p className="toast-title">{t.title}</p>}
                {t.message && <p className="toast-body">{t.message}</p>}
              </div>
              <button onClick={() => dismiss(t.id)} aria-label="Dismiss" className="toast-close"><FaTimes /></button>
            </div>
          );
        })}
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastCtx);
  if (!ctx) throw new Error("useToast must be used within <ToastProvider>");
  return ctx;
}

/* ─────────────────────────────────────────────────────────────────────
 *  DataTable
 * ───────────────────────────────────────────────────────────────────── */
/**
 * With `fields`, the table gains search, filters, CSV/Excel/PDF export and pages.
 * `rows` may already be narrowed by buttons on the page; pass the unnarrowed list as `allRows`.
 */
export function DataTable({ fields, ...props }) {
  return fields ? <ToolsTable fields={fields} {...props} /> : <PlainTable {...props} />;
}

function ToolsTable({ fields, rows, allRows, name, title, pageSize = 10, searchPlaceholder, ...rest }) {
  const toast = useToast();
  const tools = useTableTools(rows, fields);
  const [page, setPage] = useState(1);
  const [lastKey, setLastKey] = useState("");
  const key = `${tools.key}|${rows.length}`;
  if (key !== lastKey) {
    setLastKey(key);
    setPage(1);
  }
  const everything = allRows || rows;
  const current = Math.min(page, Math.max(1, Math.ceil(tools.filtered.length / pageSize)));
  return (
    <div className="table-card">
      <FilterBar tools={{ ...tools, fields: tools.fields.filter((f) => !f.exportOnly) }} placeholder={searchPlaceholder} />
      <ExportBar name={name} title={title} fields={fields} filtered={tools.filtered} all={everything} isFiltered={tools.active || everything.length !== rows.length} onError={toast.error} />
      <PlainTable {...rest} rows={tools.filtered.slice((current - 1) * pageSize, current * pageSize)}
        empty={rows.length ? <EmptyState title="No matching records" description="Change or clear the filters." /> : rest.empty} />
      <Pagination page={current} pageSize={pageSize} total={tools.filtered.length} onChange={setPage} />
    </div>
  );
}

function PlainTable({ columns, rows, empty, className = "", onRowClick }) {
  // Buttons and links inside a clickable row keep their own action.
  const open = (row) => (event) => { if (!event.target.closest("button, a, input, select, label")) onRowClick(row); };
  return (
    <div className={`ui-datatable ${className}`}>
      <table className="table mb-0 align-middle">
        <thead>
          <tr>
            {columns.map((c, i) => (
              <th key={i} style={{ minWidth: c.minWidth, width: c.width }} className={`ui-th ${c.className || ""}`}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr><td colSpan={columns.length} style={{ padding: 0 }}>{empty}</td></tr>
          ) : (
            rows.map((row, ri) => (
              <tr key={row._id || row.id || ri} className={`ui-tr ${onRowClick ? "is-clickable" : ""}`}
                {...(onRowClick ? { onClick: open(row), tabIndex: 0, onKeyDown: (e) => { if (e.key === "Enter" && e.target === e.currentTarget) onRowClick(row); } } : {})}>
                {columns.map((c, ci) => (
                  <td key={ci} data-label={typeof c.header === "string" ? c.header : ""} className={`ui-td ${c.className || ""}`}>
                    <div className="ui-cell">{c.cell ? c.cell(row, ri) : row[c.accessor]}</div>
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────
 *  Modal
 * ───────────────────────────────────────────────────────────────────── */
export function Modal({ open, onClose, title, children, footer, size = "md" }) {
  if (!open) return null;
  const maxW = size === "xl" ? 920 : size === "lg" ? 720 : size === "sm" ? 420 : 580;
  return (
    <div className="ui-modal-backdrop" onClick={onClose}>
      <div className="ui-modal modal-in" style={{ maxWidth: maxW }} onClick={(e) => e.stopPropagation()}>
        <div className="ui-modal-header">
          <h5 className="ui-modal-title">{title}</h5>
          <button onClick={onClose} aria-label="Close" className="ui-modal-close"><FaTimes /></button>
        </div>
        <div className="ui-modal-body">{children}</div>
        {footer && <div className="ui-modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────
 *  PageHeader
 * ───────────────────────────────────────────────────────────────────── */
export function PageHeader({ title, eyebrow, description, action }) {
  return (
    <div className="ui-pageheader">
      <div className="ui-pageheader-left">
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1 className="ui-pageheader-title">{title}</h1>
        {description && <p className="ui-pageheader-desc">{description}</p>}
      </div>
      {action && <div className="ui-pageheader-action">{action}</div>}
    </div>
  );
}
