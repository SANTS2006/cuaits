/** One shared live connection for notifications (fetch streaming, so the token stays in a header). */
import { useEffect, useRef, useSyncExternalStore } from "react";
import { API_URL, api } from "./api";
import { SESSION_EVENT, anyToken } from "./session";

export const NOTIFY_EVENT = "cuaits:notification";
export const CHANGED_EVENT = "cuaits:notifications-changed";

let controller = null;
let activeToken = "";

let state = { items: [], unread: 0, loading: true };
const subscribers = new Set();
const publish = (next) => { state = next; subscribers.forEach((fn) => fn()); };
const changed = () => window.dispatchEvent(new Event(CHANGED_EVENT));
let request = 0;

function load() {
  const id = ++request;
  if (!anyToken()) { publish({ items: [], unread: 0, loading: false }); return; }
  api("/notifications")
    .then((x) => { if (id === request) publish({ items: x.data || [], unread: x.unread || 0, loading: false }); })
    .catch(() => { if (id === request) publish({ ...state, loading: false }); });
}

async function listen(token, signal) {
  let reconnecting = false;
  while (!signal.aborted) {
    try {
      const response = await fetch(`${API_URL}/notifications/stream`, { headers: { Authorization: `Bearer ${token}` }, signal, cache: "no-store" });
      if (response.status === 401) return;
      if (!response.ok) throw new Error("Stream unavailable");
      if (reconnecting) changed(); // Anything sent while disconnected is fetched now.
      reconnecting = true;
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const messages = buffer.split("\n\n");
        buffer = messages.pop();
        for (const message of messages) {
          if (!message.startsWith("data: ")) continue;
          window.dispatchEvent(new CustomEvent(NOTIFY_EVENT, { detail: JSON.parse(message.slice(6)) }));
        }
      }
    } catch {
      if (signal.aborted) return;
    }
    await new Promise((resolve) => setTimeout(resolve, 3000)); // reconnect
  }
}

function connect() {
  const token = anyToken();
  if (token === activeToken) return;
  controller?.abort();
  activeToken = token;
  if (!token) return;
  controller = new AbortController();
  listen(token, controller.signal);
}

let started = false;
function start() {
  if (started) return;
  started = true;
  const refreshIfVisible = () => { if (document.visibilityState === "visible" && anyToken()) load(); };
  window.addEventListener(NOTIFY_EVENT, load);
  window.addEventListener(CHANGED_EVENT, load);
  window.addEventListener(SESSION_EVENT, () => { connect(); load(); });
  document.addEventListener("visibilitychange", refreshIfVisible);
  window.addEventListener("online", refreshIfVisible);
  // Fallback for networks and proxies that hold back streamed responses.
  setInterval(refreshIfVisible, 30000);
  connect();
  load();
}

const subscribe = (fn) => { subscribers.add(fn); start(); return () => subscribers.delete(fn); };
const snapshot = () => state;

export const useNotifications = () => useSyncExternalStore(subscribe, snapshot);

/** Runs `refresh` shortly after something new arrives, so open lists stay current without reloading. */
export function useLiveRefresh(refresh) {
  const saved = useRef(refresh);
  useEffect(() => { saved.current = refresh; });
  useEffect(() => {
    let timer;
    const arrived = () => { clearTimeout(timer); timer = setTimeout(() => saved.current(true), 600); };
    window.addEventListener(NOTIFY_EVENT, arrived);
    return () => { clearTimeout(timer); window.removeEventListener(NOTIFY_EVENT, arrived); };
  }, []);
}

export const markAllRead = () => api("/notifications/read-all", { method: "POST" })
  .then(() => window.dispatchEvent(new Event(CHANGED_EVENT)));

export const relativeTime = (value) => {
  const stamp = new Date(value).getTime();
  if (!stamp) return "";
  const minutes = Math.round((Date.now() - stamp) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 14) return `${days}d ago`;
  return new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
};
