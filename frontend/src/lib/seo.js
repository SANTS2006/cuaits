import { useEffect } from "react";

const SITE = "CUAITS";
const DEFAULT_DESCRIPTION = "CUAITS, the Central University Association of IT Students: announcements, events, leadership, membership and shop.";

const setTag = (selector, create, attribute, value) => {
  let tag = document.head.querySelector(selector);
  if (!tag) {
    tag = create();
    document.head.appendChild(tag);
  }
  tag.setAttribute(attribute, value);
};
const meta = (key, name, value) => setTag(`meta[${key}="${name}"]`, () => {
  const tag = document.createElement("meta");
  tag.setAttribute(key, name);
  return tag;
}, "content", value);

/** Per-page title, description, canonical link and social tags. */
export function useSeo({ title, description = DEFAULT_DESCRIPTION, noindex = false } = {}) {
  useEffect(() => {
    const full = title ? `${title} | ${SITE}` : `${SITE} | Central University Association of IT Students`;
    const url = window.location.origin + window.location.pathname;
    const summary = String(description).replace(/\s+/g, " ").slice(0, 160);
    document.title = full;
    meta("name", "description", summary);
    meta("name", "robots", noindex ? "noindex, nofollow" : "index, follow");
    meta("property", "og:title", full);
    meta("property", "og:description", summary);
    meta("property", "og:url", url);
    setTag('link[rel="canonical"]', () => Object.assign(document.createElement("link"), { rel: "canonical" }), "href", url);
  }, [title, description, noindex]);
}
