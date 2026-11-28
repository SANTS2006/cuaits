/*
 * CUAITS service worker.
 * Only public, unchanging files are kept on the device. API responses, uploaded files and pages with
 * personal data are always fetched from the server and never stored.
 */
const VERSION = "cuaits-v2";
const SHELL = `${VERSION}-shell`;
const ASSETS = `${VERSION}-assets`;
const SHELL_FILES = ["/offline.html", "/logo.jpeg", "/icons/icon-192.png", "/manifest.webmanifest"];
const MAX_ASSETS = 80;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL).then((cache) => cache.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("cuaits-") && !key.startsWith(VERSION)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

/** Built files have a content hash in their name, so a stored copy is always correct. */
async function builtAsset(request) {
  const cache = await caches.open(ASSETS);
  const stored = await cache.match(request);
  if (stored) return stored;
  const response = await fetch(request);
  if (response.ok && !(response.headers.get("content-type") || "").includes("text/html")) {
    await cache.put(request, response.clone());
    const keys = await cache.keys();
    await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_ASSETS)).map((key) => cache.delete(key)));
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return; // Forms, payments and sign-in go straight to the server.
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api") || url.pathname.startsWith("/uploads")) return;

  // Pages always come from the server, so a new release is picked up at once.
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match("/offline.html")));
    return;
  }
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(builtAsset(request));
    return;
  }
  if (SHELL_FILES.includes(url.pathname)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) { const copy = response.clone(); event.waitUntil(caches.open(SHELL).then((cache) => cache.put(request, copy))); }
          return response;
        })
        .catch(() => caches.match(request)),
    );
  }
});

/* Phone and desktop notifications. */
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data?.json() || {}; } catch { /* an unreadable push still shows a notice */ }
  event.waitUntil(self.registration.showNotification(data.title || "CUAITS", {
    body: data.body || "You have a new notification.", tag: data.tag, renotify: Boolean(data.tag),
    icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", data: { url: data.url || "/" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const wanted = event.notification.data?.url || "/";
  // Only pages of this site are opened.
  const target = new URL(wanted.startsWith("/") && !wanted.startsWith("//") ? wanted : "/", self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
    const open = windows.find((w) => new URL(w.url).origin === self.location.origin);
    if (!open) return self.clients.openWindow(target);
    await open.focus();
    return open.navigate(target).catch(() => self.clients.openWindow(target));
  }));
});
