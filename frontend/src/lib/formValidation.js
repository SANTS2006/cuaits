/**
 * One validator for every form on the website and in the system. It replaces the browser's pop-ups
 * with a message under each field, and stops the form from submitting until every field is valid.
 * Rules come from each field's attributes (required, type, pattern, min, accept, data-*).
 * The server still checks everything again.
 */
import { useEffect } from "react";
import { EMAIL_NOTE, EMAIL_PATTERN, PASSWORD_PATTERN, PHONE_PATTERN, isUniversityEmail, placeholderFor } from "./validate";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = new RegExp(`^${PHONE_PATTERN}$`);
const CONTROLS = "input, select, textarea";
const SKIPPED = ["hidden", "submit", "button", "reset", "search", "range", "color"];

const messages = new WeakMap(); // field (or its group) -> the error element shown for it
let counter = 0;

const clean = (text) => String(text || "").replace(/\(.*?\)|\*/g, "").replace(/\s+/g, " ").replace(/[:?]\s*$/, "").trim();

function labelOf(field) {
  if (field.dataset.label) return field.dataset.label;
  if (field.type === "radio") {
    const group = field.closest(".paper-ticks")?.querySelector(":scope > span") || field.closest("fieldset")?.querySelector("legend");
    return clean(group?.textContent) || "this question";
  }
  const label = field.labels?.[0];
  const own = label?.querySelector(":scope > span")?.textContent || label?.textContent
    || field.closest(".ui-field")?.querySelector(".ui-field-label")?.textContent;
  return clean(own) || clean(field.getAttribute("aria-label") || field.placeholder || field.name) || "this field";
}

const lower = (label) => (/^[A-Z][a-z]/.test(label) ? label[0].toLowerCase() + label.slice(1) : label);
const ask = (label) => `${placeholderFor(label.length > 60 ? "answer" : label)}.`;

const ignored = (field) => field.disabled || field.readOnly || SKIPPED.includes(field.type) || (field.tabIndex === -1 && !field.dataset.validate)
  || field.classList.contains("d-none") || (field.type === "file" && field.hidden);

/** Returns the message for an invalid field, or "" when it is fine. */
export function fieldError(field, form) {
  if (ignored(field)) return "";
  const label = labelOf(field);
  const type = field.type;
  const value = String(field.value || "").trim();
  const custom = field.dataset.error;

  if (type === "radio") {
    const group = [...form.querySelectorAll("input[type=radio]")].filter((r) => r.name === field.name);
    return group.some((r) => r.required) && !group.some((r) => r.checked) ? custom || `Select an option for ${lower(label)}.` : "";
  }
  if (type === "checkbox") return field.required && !field.checked ? custom || "Tick this box to continue." : "";
  if (type === "file") {
    const file = field.files?.[0];
    if (!file) return field.required ? custom || `Choose a file for ${lower(label)}.` : "";
    const accept = (field.accept || "").split(",").map((a) => a.trim().toLowerCase()).filter(Boolean);
    const matches = !accept.length || accept.some((rule) => (rule.startsWith(".")
      ? file.name.toLowerCase().endsWith(rule)
      : rule.endsWith("/*") ? file.type.startsWith(rule.slice(0, -1)) : file.type === rule));
    if (!matches) return "This type of file is not allowed.";
    const limit = Number(field.dataset.maxMb);
    return limit && file.size > limit * 1024 * 1024 ? `The file must be ${limit} MB or smaller.` : "";
  }

  if (field.validity.badInput) return type === "number" ? `${label} must be a number.` : `Enter a complete, valid value for ${lower(label)}.`;
  if (!value) {
    if (!field.required) return "";
    if (custom) return custom;
    return field.tagName === "SELECT" || ["date", "datetime-local", "time", "month"].includes(type) ? `Choose the ${lower(label)}.` : ask(label);
  }

  const pattern = field.getAttribute("pattern");
  if (type === "email") {
    if (!EMAIL.test(value)) return "Enter a valid email address, such as name@central.edu.sl.";
    if (pattern === EMAIL_PATTERN && !isUniversityEmail(value)) return EMAIL_NOTE;
  } else if (type === "tel") {
    if (!PHONE.test(value) || value.replace(/\D/g, "").length < 7) return "Enter a valid phone number of 7 to 20 digits.";
  } else if (type === "url") {
    if (!/^https:\/\/[^\s]+\.[^\s]+$/i.test(value)) return "Enter a full link that starts with https://";
  } else if (type === "number") {
    const number = Number(value);
    if (field.min !== "" && number < Number(field.min)) return `${label} must be ${field.min} or more.`;
    if (field.max !== "" && number > Number(field.max)) return `${label} must be ${field.max} or less.`;
    if (field.validity.stepMismatch) return Number(field.step || 1) === 1 ? `${label} must be a whole number.` : `${label} has too many decimal places.`;
  } else if (type === "date" || type === "datetime-local") {
    if (/birth/i.test(label) && new Date(value) > new Date()) return "The date of birth cannot be in the future.";
    if (field.min && value < field.min) return `Choose a later ${lower(label)}.`;
    if (field.max && value > field.max) return `Choose an earlier ${lower(label)}.`;
    if (field.dataset.after) {
      const other = form.querySelector(`#${CSS.escape(field.dataset.after)}`)?.value;
      if (other && value < other) return "The end date cannot be before the start date.";
    }
  }
  if (pattern === PASSWORD_PATTERN) {
    if (field.value.length < 8) return "The password needs at least 8 characters.";
    if (field.value.length > 72) return "The password can have at most 72 characters.";
    if (!/[A-Za-z]/.test(field.value)) return "The password needs at least one letter.";
    if (!/\d/.test(field.value)) return "The password needs at least one number.";
  } else if (pattern && !["email", "tel", "url"].includes(type) && !new RegExp(`^(?:${pattern})$`).test(value)) {
    return field.title || `${label} is not in the correct format.`;
  }
  if (field.dataset.match) {
    const other = form.querySelector(`#${CSS.escape(field.dataset.match)}`);
    if (other && other.value !== field.value) return "The passwords do not match.";
  }
  // One entry per line (website contact lists) or a list of university emails.
  if (field.dataset.list) {
    const entries = value.split(field.dataset.list === "phone" ? /\n/ : /[\s,;]+/).map((v) => v.trim()).filter(Boolean);
    const valid = { email: (v) => EMAIL.test(v), phone: (v) => PHONE.test(v), "university-email": isUniversityEmail }[field.dataset.list];
    const wrong = entries.filter((v) => !valid(v));
    if (wrong.length) return `Check: ${wrong.slice(0, 3).join(", ")}. ${field.dataset.list === "phone" ? "Use one valid phone number per line." : field.dataset.list === "email" ? "These are not valid email addresses." : EMAIL_NOTE}`;
  }
  const min = Number(field.dataset.minLength || field.getAttribute("minlength"));
  if (min && value.length < min) return `${label} needs at least ${min} characters.`;
  if (/\bname\b/i.test(label) && !/user|file|device/i.test(label) && ["text", ""].includes(type) && !/\p{L}{2}/u.test(value)) return "Enter a real name using letters.";
  return field.validity.customError ? field.validationMessage : "";
}

/** The element that stands for a field when showing its message (a radio group shares one). */
const anchorOf = (field) => (field.type === "radio" ? field.closest(".paper-ticks, fieldset") || field.parentElement : field);

function show(field, text) {
  const anchor = anchorOf(field);
  let node = messages.get(anchor);
  if (node && !node.isConnected) { messages.delete(anchor); node = null; }
  if (!text) {
    node?.remove();
    messages.delete(anchor);
    field.removeAttribute("aria-invalid");
    field.removeAttribute("aria-describedby");
    return;
  }
  if (!node) {
    node = document.createElement("p");
    node.className = "field-error";
    node.id = `field-error-${(counter += 1)}`;
    node.setAttribute("role", "alert");
    const box = field.type === "radio" ? anchor : field.closest(".ui-field");
    if (box) box.appendChild(node);
    else (field.closest("label") || field.parentElement.closest(".login-input") || field).insertAdjacentElement("afterend", node);
    messages.set(anchor, node);
  }
  node.textContent = text;
  field.setAttribute("aria-invalid", "true");
  field.setAttribute("aria-describedby", node.id);
}

/** A tick-box list that needs at least one choice (or a typed "other" answer). */
function checkGroups(form) {
  let first = null;
  form.querySelectorAll("[data-required-group='true']").forEach((group) => {
    const answered = group.querySelector("input[type=checkbox]:checked")
      || [...group.querySelectorAll("input:not([type=checkbox])")].some((i) => i.value.trim());
    messages.get(group)?.remove();
    messages.delete(group);
    if (answered) return;
    const node = Object.assign(document.createElement("p"), { className: "field-error", textContent: "Select at least one option, or type your own." });
    node.setAttribute("role", "alert");
    group.appendChild(node);
    messages.set(group, node);
    first = first || group.querySelector("input");
  });
  return first;
}

export function validateForm(form) {
  const seen = new Set();
  let first = null;
  for (const field of form.querySelectorAll(CONTROLS)) {
    const key = field.type === "radio" ? `radio:${field.name}` : field;
    if (seen.has(key)) continue;
    seen.add(key);
    const text = fieldError(field, form);
    show(field, text);
    if (text && !first) first = field;
  }
  const group = checkGroups(form);
  return first || group;
}

export function useFormValidation() {
  useEffect(() => {
    // The browser's own pop-ups are switched off so these messages are shown instead.
    const prepare = () => document.querySelectorAll("form:not([novalidate])").forEach((form) => { form.noValidate = true; });
    prepare();
    const observer = new MutationObserver(prepare);
    observer.observe(document.body, { childList: true, subtree: true });

    const onSubmit = (event) => {
      if (event.target.dataset.skipValidation) return;
      const invalid = validateForm(event.target);
      if (!invalid) return;
      // Stopping here (before React receives the event) keeps the form's submit handler from running.
      event.preventDefault();
      event.stopPropagation();
      invalid.focus({ preventScroll: true });
      (invalid.closest("label, .ui-field") || invalid).scrollIntoView({ block: "center", behavior: "smooth" });
    };
    const onEdit = (event) => {
      const field = event.target;
      if (!field.matches?.(CONTROLS) || !field.form) return;
      if (field.closest("[data-required-group='true']")) { if (field.form.querySelector("[data-required-group] .field-error")) checkGroups(field.form); }
      if (messages.has(anchorOf(field))) show(field, fieldError(field, field.form));
    };
    // Leaving a field that has been filled in checks it straight away.
    const onLeave = (event) => {
      const field = event.target;
      if (!field.matches?.(CONTROLS) || !field.form || ["radio", "checkbox", "file"].includes(field.type) || !field.value) return;
      show(field, fieldError(field, field.form));
    };
    document.addEventListener("submit", onSubmit, true);
    document.addEventListener("input", onEdit);
    document.addEventListener("change", onEdit);
    document.addEventListener("focusout", onLeave);
    return () => {
      observer.disconnect();
      document.removeEventListener("submit", onSubmit, true);
      document.removeEventListener("input", onEdit);
      document.removeEventListener("change", onEdit);
      document.removeEventListener("focusout", onLeave);
    };
  }, []);
}
