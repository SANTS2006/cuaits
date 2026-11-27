/**
 * Sign-in state. "Remember me" keeps it in localStorage (survives closing the browser);
 * otherwise it lives in sessionStorage and ends with the browser session.
 */
const KEYS = {
  admin: { token: "cuaits_admin_token", user: "cuaits_admin_name" },
  student: { token: "cuaits_student_token", user: "cuaits_student" },
};
export const SESSION_EVENT = "cuaits:session";

const stores = () => [window.localStorage, window.sessionStorage];
const read = (key) => stores().map((s) => s.getItem(key)).find(Boolean) || "";
const announce = () => window.dispatchEvent(new Event(SESSION_EVENT));

export const getToken = (role) => read(KEYS[role].token);
export const getRole = () => (getToken("admin") ? "admin" : getToken("student") ? "student" : "");
export const anyToken = () => getToken("admin") || getToken("student");

export function getUser(role = getRole()) {
  if (!role) return null;
  try { return JSON.parse(read(KEYS[role].user) || "null"); }
  catch { return null; }
}

export function clearSession() {
  for (const store of stores()) {
    for (const { token, user } of Object.values(KEYS)) {
      store.removeItem(token);
      store.removeItem(user);
    }
  }
  announce();
}

export function setSession(role, token, user, remember = false) {
  clearSession();
  const store = remember ? window.localStorage : window.sessionStorage;
  store.setItem(KEYS[role].token, token);
  store.setItem(KEYS[role].user, JSON.stringify(user || {}));
  announce();
}

/** Updates the stored profile (or token) wherever the current session lives. */
export function updateSession(role, { user, token }) {
  const store = window.localStorage.getItem(KEYS[role].token) ? window.localStorage : window.sessionStorage;
  if (token) store.setItem(KEYS[role].token, token);
  if (user) store.setItem(KEYS[role].user, JSON.stringify(user));
  announce();
}
