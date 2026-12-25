// The one job of this service worker: when a page cannot be fetched at all, show /offline.html instead of the
// browser's own "no internet" screen. It keeps that one file and nothing else: no page of the app, so nothing private
// stays on the device. Change the number in CACHE when offline.html changes.
const CACHE = "raiz-offline-v1";
const OFFLINE = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.add(new Request(OFFLINE, { cache: "reload" }))));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith("raiz-offline-") && k !== CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

// A page being opened while the device has no network, and nothing else. With a network every request goes on as
// without a service worker: a page passed through one loses a redirect that says its address twice ("/a, /a"), which
// broke sign-in in the browser tests. So on a network with no internet behind it, the browser's own screen shows.
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate" || event.request.method !== "GET" || self.navigator.onLine) return;
  event.respondWith(fetch(event.request).catch(async () => (await caches.match(OFFLINE)) ?? Response.error()));
});
