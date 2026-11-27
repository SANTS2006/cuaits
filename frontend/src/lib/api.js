import { anyToken, clearSession, getToken } from "./session";

export const API_URL = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "http://localhost:5000/api/v1" : "/api/v1");
const API_ORIGIN = API_URL.replace(/\/api\/v1\/?$/, "");

const send = async (path, { token, headers, ...options }) => {
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    });
  } catch {
    throw new Error("Cannot reach the CUAITS server. Check your connection, then try again.");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    // An expired or revoked session sends the user back to sign in.
    if (response.status === 401 && token && !path.startsWith("/auth/")) {
      clearSession();
      window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
    }
    throw Object.assign(new Error(data.message || "Something went wrong. Please try again."), { status: response.status, data });
  }
  return data;
};

const jsonOptions = (options, token) => ({
  ...options,
  token,
  headers: { "Content-Type": "application/json", ...options.headers },
});

export const api = (path, options = {}) => send(path, jsonOptions(options, anyToken()));
export const studentApi = (path, options = {}) => send(path, jsonOptions(options, getToken("student")));
export const apiForm = (path, { method = "POST", body } = {}) => send(path, { method, body, token: anyToken() });
export const post = (path, body = {}) => api(path, { method: "POST", body: JSON.stringify(body) });

/** Downloads a protected file using the signed-in session. */
export async function downloadFile(path, filename) {
  const response = await fetch(`${API_URL}${path}`, { headers: { Authorization: `Bearer ${anyToken()}` } });
  if (!response.ok) throw new Error("The file could not be downloaded.");
  const url = URL.createObjectURL(await response.blob());
  const link = Object.assign(document.createElement("a"), { href: url, download: filename });
  link.click();
  URL.revokeObjectURL(url);
}

export function mediaUrl(path) {
  if (!path) return "";
  if (/^(https?:|data:|blob:)/i.test(path)) return path;
  if (path.startsWith("/src/") || path.startsWith("/assets/") || path.startsWith("/@")) return path;
  return `${API_ORIGIN}${path.startsWith("/") ? path : `/${path}`}`;
}
