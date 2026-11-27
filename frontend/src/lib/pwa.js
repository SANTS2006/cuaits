/** Installing CUAITS as an app: the service worker and the browser's install prompt. */
import { useSyncExternalStore } from "react";

const SNOOZE_KEY = "cuaits_install_snoozed";
const SNOOZE_DAYS = 14;
const listeners = new Set();
let promptEvent = null;
let installed = false;
let snoozed = false;

const standalone = () => window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
// iPhone and iPad have no install prompt; the user adds the app from the Share menu.
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const recentlyDismissed = () => {
  try { return Date.now() - Number(localStorage.getItem(SNOOZE_KEY) || 0) < SNOOZE_DAYS * 86400000; }
  catch { return false; }
};

let state = "";
const compute = () => {
  if (installed || snoozed || standalone()) return "";
  if (promptEvent) return "prompt";
  return isIos() ? "ios" : "";
};
const update = () => { state = compute(); listeners.forEach((fn) => fn()); };

export function setupPwa() {
  snoozed = recentlyDismissed();
  // The browser may fire this before React has loaded the page, so it is captured at start-up.
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    promptEvent = event;
    update();
  });
  window.addEventListener("appinstalled", () => { installed = true; promptEvent = null; update(); });
  update();
  if ("serviceWorker" in navigator && import.meta.env.PROD) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch((error) => console.warn("App features are unavailable:", error.message));
    });
  }
}

export async function installApp() {
  if (!promptEvent) return;
  const event = promptEvent;
  promptEvent = null; // A prompt can only be used once.
  await event.prompt();
  const choice = await event.userChoice;
  if (choice.outcome !== "accepted") dismissInstall();
  else update();
}

export function dismissInstall() {
  snoozed = true;
  try { localStorage.setItem(SNOOZE_KEY, String(Date.now())); } catch { /* storage unavailable */ }
  update();
}

const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const useInstallState = () => useSyncExternalStore(subscribe, () => state);
