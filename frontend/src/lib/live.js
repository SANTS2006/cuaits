/** One shared live connection for notifications (fetch streaming, so the token stays in a header). */
import { useEffect, useState } from "react";
import { API_URL, api } from "./api";
import { SESSION_EVENT, anyToken } from "./session";

export const NOTIFY_EVENT = "cuaits:notification";
export const CHANGED_EVENT = "cuaits:notifications-changed";

let controller = null;
let activeToken = "";

async function listen(token, signal) {
  while (!signal.aborted) {
    try {
      const response = await fetch(`${API_URL}/notifications/stream`, { headers: { Authorization: `Bearer ${token}` }, signal });
      if (response.status === 401) return;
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
    await new Promise((resolve) => setTimeout(resolve, 4000)); // reconnect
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

export function useNotifications() {
  const [state, setState] = useState({ items: [], unread: 0, loading: true });
  useEffect(() => {
    let alive = true;
    const load = () => {
      if (!anyToken()) return setState({ items: [], unread: 0, loading: false });
      return api("/notifications")
        .then((x) => alive && setState({ items: x.data || [], unread: x.unread || 0, loading: false }))
        .catch(() => alive && setState((s) => ({ ...s, loading: false })));
    };
    const onSession = () => { connect(); load(); };
    connect();
    load();
    window.addEventListener(NOTIFY_EVENT, load);
    window.addEventListener(CHANGED_EVENT, load);
    window.addEventListener(SESSION_EVENT, onSession);
    return () => {
      alive = false;
      window.removeEventListener(NOTIFY_EVENT, load);
      window.removeEventListener(CHANGED_EVENT, load);
      window.removeEventListener(SESSION_EVENT, onSession);
    };
  }, []);
  return state;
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
