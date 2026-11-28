/**
 * Loads a page's code only when it is opened, so the first visit is much smaller on a slow connection.
 * A dropped download is tried again; if it still fails, the person gets a button instead of a blank page.
 */
import { Suspense, lazy } from "react";
import { PageLoader } from "../components/Loaders";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const Failed = () => (
  <div className="load-failed" role="alert">
    <h2>This page did not load</h2>
    <p>Check your internet connection, then try again.</p>
    {/* A full reload also picks up a newer release of the app. */}
    <button type="button" className="ui-btn ui-btn-primary ui-btn-md" onClick={() => window.location.reload()}>Try again</button>
  </div>
);

async function load(importer, name) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try { return { default: (await importer())[name] }; }
    catch { if (attempt < 3) await wait(attempt * 1500); }
  }
  return { default: Failed };
}

export function lazyPage(importer, name = "default") {
  const Page = lazy(() => load(importer, name));
  return function LazyPage(props) {
    return <Suspense fallback={<PageLoader label="Loading…" />}><Page {...props} /></Suspense>;
  };
}
