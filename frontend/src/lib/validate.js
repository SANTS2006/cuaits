/** Client-side rules. They mirror the server, which always checks again. */
export const EMAIL_NOTE = "Use only your university email (ending in central.edu.sl).";
export const EMAIL_PATTERN = "[A-Za-z0-9._%+\\-]+@([A-Za-z0-9\\-]+\\.)*[Cc][Ee][Nn][Tt][Rr][Aa][Ll]\\.[Ee][Dd][Uu]\\.[Ss][Ll]";
export const PHONE_PATTERN = "\\+?[0-9 \\-]{7,20}";
export const PASSWORD_PATTERN = "(?=.*[A-Za-z])(?=.*[0-9]).{8,72}";
export const PASSWORD_NOTE = "At least 8 characters, with a letter and a number.";

export const isUniversityEmail = (value) => /^[a-z0-9._%+-]+@([a-z0-9-]+\.)*central\.edu\.sl$/i.test(String(value).trim());
export const isStrongPassword = (value) => new RegExp(`^${PASSWORD_PATTERN}$`).test(value);

const PERSONAL = /name|email|phone|password|address|id\b|date of birth|religion|nationality|signature|skills|programme|department|level|message|reason|motivation/i;

/** "Full name" -> "Enter your full name"; "Price" -> "Enter the price". */
export function placeholderFor(label) {
  const clean = String(label || "value").replace(/\(.*?\)|[*:?]/g, "").trim() || "value";
  const text = /^[A-Z][a-z]/.test(clean) ? clean[0].toLowerCase() + clean.slice(1) : clean;
  const lead = PERSONAL.test(clean) ? "Enter your" : "Enter the";
  return `${lead} ${text.replace(/^(your|the) /i, "")}`;
}

/** Native validation attributes and a helpful title for a given input type. */
export function rulesFor(type) {
  if (type === "email") return { pattern: EMAIL_PATTERN, title: EMAIL_NOTE, maxLength: 200, inputMode: "email" };
  if (type === "tel") return { pattern: PHONE_PATTERN, title: "Enter a phone number of 7 to 20 digits.", inputMode: "tel" };
  if (type === "url") return { pattern: "https://.+", title: "Links must start with https://" };
  if (type === "number") return { min: 0, inputMode: "decimal" };
  if (!type || type === "text") return { maxLength: 300 };
  return {};
}
