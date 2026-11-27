/** Website contact details (edited by executives) and "new item" counters. */
import { useEffect, useState } from "react";
import { api } from "./api";

export const SITE_CHANGED = "cuaits:site-changed";
let cache = null;

const EMPTY = { emails: [], phones: [], address: "", officeHours: "", mapUrl: "", about: "", social: {} };

export function useSite() {
  const [site, setSite] = useState(cache || EMPTY);
  useEffect(() => {
    let alive = true;
    const load = (force) => {
      if (cache && !force) return setSite(cache);
      return api("/site").then((x) => { cache = x.data; if (alive) setSite(cache); }).catch(() => {});
    };
    const refresh = () => load(true);
    load(false);
    window.addEventListener(SITE_CHANGED, refresh);
    return () => { alive = false; window.removeEventListener(SITE_CHANGED, refresh); };
  }, []);
  return site;
}

const SEEN = (kind) => `cuaits_seen_${kind}`;
const SEEN_EVENT = "cuaits:seen";

/** Number of announcements or events posted since this browser last opened that page. */
export function useUnseen(kind) {
  const [items, setItems] = useState([]);
  const [seenAt, setSeenAt] = useState(() => localStorage.getItem(SEEN(kind)) || "");
  useEffect(() => {
    let alive = true;
    const load = () => api(`/${kind}`).then((x) => alive && setItems(x.data || [])).catch(() => {});
    const onSeen = () => setSeenAt(localStorage.getItem(SEEN(kind)) || "");
    load();
    const timer = setInterval(load, 60000);
    window.addEventListener(SEEN_EVENT, onSeen);
    return () => { alive = false; clearInterval(timer); window.removeEventListener(SEEN_EVENT, onSeen); };
  }, [kind]);
  return items.filter((item) => item.createdAt > seenAt).length;
}

export function markSeen(kind) {
  localStorage.setItem(SEEN(kind), new Date().toISOString());
  window.dispatchEvent(new Event(SEEN_EVENT));
}
