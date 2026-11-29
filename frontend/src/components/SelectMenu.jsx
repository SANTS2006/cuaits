/**
 * The app's dropdown: searchable for long lists, with full keyboard support. A hidden native <select>
 * mirrors the value so the shared form validator (required rules and messages) works the same as for
 * any other field. Options are strings, or { value, label, disabled } when the two differ.
 */
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, SearchX } from "lucide-react";

const toOption = (o) => (typeof o === "object" ? { value: String(o.value ?? ""), label: String(o.label ?? o.value ?? ""), disabled: Boolean(o.disabled) } : { value: String(o), label: String(o), disabled: false });

export function SelectMenu({ id: givenId, name, label, ariaLabel, value = "", options, onChange, placeholder = "Choose an option", required, disabled, className = "", error }) {
  const generated = useId();
  const id = givenId || generated;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const boxRef = useRef(null);
  const buttonRef = useRef(null);
  const nativeRef = useRef(null);
  const listRef = useRef(null);
  const popupRef = useRef(null);
  const typed = useRef({ text: "", at: 0 });
  const [place, setPlace] = useState(null);
  const all = options.map(toOption);
  const searchable = all.length > 6;
  const shown = all.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase()));
  const current = all.find((o) => o.value === String(value ?? ""));
  const selected = current ? current.value : "";

  // Lets the validator clear its message once a choice is made.
  useEffect(() => { nativeRef.current?.dispatchEvent(new Event("change", { bubbles: true })); }, [selected]);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (!boxRef.current?.contains(e.target) && !popupRef.current?.contains(e.target)) setOpen(false); };
    // Opens below the field, or above it when there is more room there, and never past the screen edge.
    const position = () => {
      const box = buttonRef.current.getBoundingClientRect();
      const below = window.innerHeight - box.bottom - 14;
      const above = box.top - 14;
      const up = below < 260 && above > below;
      const screen = document.documentElement.clientWidth;
      const width = Math.min(Math.max(box.width, 200), screen - 16);
      setPlace({ left: Math.max(8, Math.min(box.left, screen - width - 8)), width, maxHeight: Math.max(150, Math.min(320, up ? above : below)), ...(up ? { bottom: window.innerHeight - box.top + 6 } : { top: box.bottom + 6 }) });
    };
    position();
    document.addEventListener("pointerdown", outside);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [open]);
  useEffect(() => { listRef.current?.children[active]?.scrollIntoView({ block: "nearest" }); }, [active, open]);

  const ready = open && Boolean(place);
  useEffect(() => {
    if (ready) (popupRef.current?.querySelector("input[type=search]") || listRef.current)?.focus({ preventScroll: true });
  }, [ready]);

  const show = () => {
    if (disabled) return;
    setQuery("");
    setActive(Math.max(0, all.findIndex((o) => o.value === selected)));
    setOpen(true);
  };
  const close = () => { setOpen(false); buttonRef.current?.focus(); };
  const choose = (option) => { if (option.disabled) return; onChange(option.value); close(); };
  const step = (from, by) => {
    for (let i = from + by; i >= 0 && i < shown.length; i += by) if (!shown[i].disabled) return i;
    return from;
  };
  const keys = (event) => {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); }
    else if (event.key === "ArrowDown") { event.preventDefault(); setActive((i) => step(i, 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActive((i) => step(i, -1)); }
    else if (event.key === "Home") { event.preventDefault(); setActive(step(-1, 1)); }
    else if (event.key === "End") { event.preventDefault(); setActive(step(shown.length, -1)); }
    else if (event.key === "Enter") { event.preventDefault(); if (shown[active]) choose(shown[active]); }
    else if (event.key === "Tab") setOpen(false);
    else if (!searchable && event.key.length === 1) {
      // Typing the first letters jumps to the matching option.
      const now = event.timeStamp;
      typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : "") + event.key.toLowerCase(), at: now };
      const found = shown.findIndex((o) => o.label.toLowerCase().startsWith(typed.current.text));
      if (found >= 0) setActive(found);
    }
  };

  return (
    <div className={`ui-field select-menu ${className}`} ref={boxRef}>
      {label && <span className="ui-field-label" id={`${id}-label`}>{label}</span>}
      <div className="select-menu-anchor">
        <button ref={buttonRef} id={id} type="button" className={`select-menu-trigger ${open ? "is-open" : ""} ${error ? "ui-input-error" : ""}`} disabled={disabled}
          aria-haspopup="listbox" aria-expanded={open} aria-required={required || undefined}
          aria-labelledby={label ? `${id}-label ${id}-value` : undefined} aria-label={!label && ariaLabel ? `${ariaLabel}: ${current?.label || placeholder}` : undefined}
          onClick={() => (open ? setOpen(false) : show())}
          onKeyDown={(e) => { if (!open && ["ArrowDown", "ArrowUp"].includes(e.key)) { e.preventDefault(); show(); } }}>
          <span id={`${id}-value`} className={current && selected !== "" ? "" : "is-placeholder"}>{current?.label || placeholder}</span>
          <ChevronDown size={18} aria-hidden="true" />
        </button>
        {ready && createPortal(
          <div ref={popupRef} className="select-menu-popup" style={place} onKeyDown={keys}>
            {searchable && (
              <label className="select-menu-search">
                <Search size={15} aria-hidden="true" />
                <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setActive(0); }} placeholder="Type to search" aria-label="Search options" />
              </label>
            )}
            <ul ref={listRef} role="listbox" tabIndex={-1} aria-label={label || ariaLabel} aria-activedescendant={shown[active] ? `${id}-option-${active}` : undefined}>
              {shown.map((option, index) => (
                <li key={`${option.value}-${option.label}`} id={`${id}-option-${index}`} role="option" aria-selected={option.value === selected} aria-disabled={option.disabled || undefined}
                  className={index === active ? "is-active" : ""} onPointerEnter={() => setActive(index)}
                  onClick={(e) => { e.preventDefault(); choose(option); }}>
                  <span>{option.label}</span>{option.value === selected && <Check size={16} aria-hidden="true" />}
                </li>
              ))}
              {!shown.length && <li className="is-empty"><SearchX size={18} aria-hidden="true" /> <span>Nothing matches your search.</span></li>}
            </ul>
          </div>,
          document.body,
        )}
      </div>
      <select ref={nativeRef} className="select-menu-native" name={name} data-validate="true" data-label={label || ariaLabel} data-error={label ? `Choose your ${label.toLowerCase()}.` : undefined} tabIndex={-1} aria-hidden="true"
        required={required} disabled={disabled} value={selected} onChange={(e) => onChange(e.target.value)} onFocus={() => buttonRef.current?.focus()}>
        {!all.some((o) => o.value === "") && <option value="">{placeholder}</option>}
        {all.map((o) => <option key={`${o.value}-${o.label}`} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}
