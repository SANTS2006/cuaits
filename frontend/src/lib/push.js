/** Turning phone and desktop notifications on or off for this device. */
import { useEffect } from "react";
import { api, post } from "./api";
import { SESSION_EVENT, anyToken } from "./session";

export const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && window.isSecureContext;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const installed = () => window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
/** iPhones and iPads deliver notifications only to the app added to the home screen. */
export const needsInstall = () => isIos() && !installed();

const registration = () => Promise.race([
  navigator.serviceWorker.ready,
  new Promise((_, reject) => setTimeout(() => reject(new Error("The app is still setting up. Reload the page and try again.")), 8000)),
]);
const keyBytes = (value) => Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=")), (c) => c.charCodeAt(0));

export async function currentSubscription() {
  if (!pushSupported()) return null;
  const worker = await navigator.serviceWorker.getRegistration();
  return worker ? worker.pushManager.getSubscription() : null;
}

const save = (subscription) => post("/notifications/push/subscribe", { endpoint: subscription.endpoint, keys: subscription.toJSON().keys });

export async function enablePush() {
  if (!pushSupported()) throw new Error("This browser does not support notifications.");
  if ((await Notification.requestPermission()) !== "granted") throw new Error("Notifications are blocked. Allow them for CUAITS in your browser or phone settings.");
  const worker = await registration();
  const { publicKey } = await api("/notifications/push/key");
  const subscription = (await worker.pushManager.getSubscription())
    || (await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
  await save(subscription);
}

export async function disablePush() {
  const subscription = await currentSubscription();
  if (!subscription) return;
  // The server request starts before the browser subscription is dropped, while the sign-in is still there.
  const told = anyToken() ? post("/notifications/push/unsubscribe", { endpoint: subscription.endpoint }).catch(() => {}) : Promise.resolve();
  await told;
  await subscription.unsubscribe();
}

/** Keeps this device linked to whoever is signed in. */
export function usePushSync() {
  useEffect(() => {
    const sync = async () => {
      if (!anyToken() || !pushSupported() || Notification.permission !== "granted") return;
      const subscription = await currentSubscription().catch(() => null);
      if (subscription) save(subscription).catch(() => {});
    };
    sync();
    window.addEventListener(SESSION_EVENT, sync);
    return () => window.removeEventListener(SESSION_EVENT, sync);
  }, []);
}
