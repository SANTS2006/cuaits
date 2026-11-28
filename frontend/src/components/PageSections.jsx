/** Content that executives add to website pages with the page builder. */
import { useSyncExternalStore } from "react";
import { useLocation } from "react-router-dom";
import { api } from "../lib/api";
import { Animated, BlockList } from "./Blocks";

let content = {};
let loaded = 0;
const listeners = new Set();
export function refreshPageContent() {
  loaded = Date.now();
  return api("/page-content").then((x) => { content = x.data || {}; listeners.forEach((fn) => fn()); }).catch(() => {});
}
const subscribe = (fn) => {
  listeners.add(fn);
  if (Date.now() - loaded > 30000) refreshPageContent();
  return () => listeners.delete(fn);
};
const snapshot = () => content;

export const pageKey = (pathname) => {
  const first = pathname.split("/")[1] || "home";
  return pathname.split("/").filter(Boolean).length > 1 ? "" : first;
};

export function usePage() {
  const { pathname } = useLocation();
  const all = useSyncExternalStore(subscribe, snapshot);
  return all[pageKey(pathname)] || null;
}

export function SectionList({ sections }) {
  return sections.map((section) => (
    <section key={section.id} className={`cms-section cms-${section.background}`}>
      <Animated kind={section.animation} className="container"><BlockList blocks={section.blocks} /></Animated>
    </section>
  ));
}

export function PageSections({ position }) {
  const page = usePage();
  const sections = (page?.sections || []).filter((s) => s.position === position && !s.hidden);
  return sections.length ? <SectionList sections={sections} /> : null;
}
