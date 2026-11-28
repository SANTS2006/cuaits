import { anyToken, clearSession, getToken } from "./session";
import { shrinkPhotos } from "./shrinkImage";

export const API_URL = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "http://localhost:5000/api/v1" : "/api/v1");
const API_ORIGIN = API_URL.replace(/\/api\/v1\/?$/, "");

/*
 * Every submission carries a key. A double click shares the first request, and a retry after a lost
 * connection reuses its key, so the server never pays, orders or uploads twice.
 */
const submissions = new Map();
const REUSE_FOR = 10 * 60 * 1000;
const newKey = () => (globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`);
const describe = (body) => (body instanceof FormData
  ? JSON.stringify([...body].map(([k, v]) => [k, typeof v === "string" ? v : [v.name, v.size, v.lastModified]]))
  : String(body || ""));

const send = (path, options) => {
  if (options.method !== "POST" || path.startsWith("/auth/")) return request(path, options);
  const signature = `${options.token || ""}|${path}|${describe(options.body)}`;
  const held = submissions.get(signature);
  if (held?.pending) return held.pending;
  const key = held && Date.now() - held.at < REUSE_FOR ? held.key : newKey();
  const entry = { key, at: Date.now() };
  entry.pending = request(path, { ...options, headers: { ...options.headers, "Idempotency-Key": key } }).then(
    (data) => { submissions.delete(signature); return data; },
    (error) => {
      // Without a clear answer, the same key is kept for the retry.
      if (!error.status || error.status >= 500 || error.data?.code === "in-progress") entry.pending = null;
      else submissions.delete(signature);
      throw error;
    },
  );
  submissions.set(signature, entry);
  return entry.pending;
};

/* Requests that take a while are announced, so people on a slow connection know to wait. */
let slowCount = 0;
const announceSlow = (change) => { slowCount += change; window.dispatchEvent(new CustomEvent("cuaits:slow", { detail: slowCount > 0 })); };

/** One attempt with a time limit, so a stalled connection ends with a message and never hangs. */
async function attempt(url, options, limit) {
  const control = new AbortController();
  const stop = setTimeout(() => control.abort(), limit);
  let slow = false;
  const warn = setTimeout(() => { slow = true; announceSlow(1); }, 6000);
  options.signal?.addEventListener("abort", () => control.abort(), { once: true });
  try {
    const response = await fetch(url, { ...options, signal: control.signal });
    // The body is read inside the time limit too: on a weak signal it is often the slow part.
    return { response, data: await response.json().catch((error) => { if (control.signal.aborted) throw error; return {}; }) };
  } finally {
    clearTimeout(stop);
    clearTimeout(warn);
    if (slow) announceSlow(-1);
  }
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const request = async (path, { token, headers, ...options }) => {
  const reading = !options.method || options.method === "GET";
  const limit = reading ? 45000 : options.body instanceof FormData ? 10 * 60 * 1000 : 90000;
  const setup = { ...options, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers } };
  let response;
  let data;
  // Only reading is repeated automatically; a submission is never sent again without the person asking.
  for (let tries = 1; ; tries += 1) {
    try {
      ({ response, data } = await attempt(`${API_URL}${path}`, setup, limit));
      if (!(reading && tries < 3 && [502, 503, 504].includes(response.status))) break;
    } catch {
      if (!reading || tries >= 3 || options.signal?.aborted) {
        throw new Error(reading
          ? "Cannot reach the CUAITS server. Check your connection, then try again."
          : "The connection was too slow or was lost. Check your internet, then try again.");
      }
    }
    await pause(tries * 1500);
  }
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
// Documents and form pictures are sent as they are; other large photos are made smaller first.
const KEEP_ORIGINAL = /^\/(past-papers|records|quizzes|forms)\b/;
export const apiForm = async (path, { method = "POST", body } = {}) => send(path, {
  method, body: body instanceof FormData && !KEEP_ORIGINAL.test(path) ? await shrinkPhotos(body) : body, token: anyToken(),
});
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
