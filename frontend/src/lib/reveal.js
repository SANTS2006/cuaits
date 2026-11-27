/** Fades sections and cards in as they scroll into view, including ones loaded later. */
import { useEffect } from "react";
import { useLocation } from "react-router-dom";

const SELECTOR = "[data-reveal], .site-page .page-section > *, .feature-card, .section-heading, .content-card";

export function useReveal() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
    if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      }
    }, { threshold: 0, rootMargin: "0px 0px -40px 0px" }); // A ratio threshold would never fire for very tall lists.
    const watch = () => document.querySelectorAll(SELECTOR).forEach((node) => {
      // Re-observe anything still hidden: the previous page's observer may have claimed it before disconnecting.
      if (node.classList.contains("is-visible")) return;
      node.classList.add("reveal");
      observer.observe(node);
    });
    watch();
    const mutations = new MutationObserver(watch);
    mutations.observe(document.body, { childList: true, subtree: true });
    return () => { observer.disconnect(); mutations.disconnect(); };
  }, [pathname]);
}
