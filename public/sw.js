// This service worker has two jobs: when a page cannot be fetched at all, show /offline.html instead of the browser's
// own "no internet" screen; and show the installed app's opening page, the logo (lib/opening.ts), at once, without
// asking the network. It keeps those files and nothing else: no page of the app, so nothing private stays on the
// device. Change the number in CACHE when offline.html or the opening page changes.
const CACHE = "raiz-offline-v2";
const OFFLINE = "/offline.html";
const OPENING = ["/", "/family/open"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll([OFFLINE, ...OPENING].map((url) => new Request(url, { cache: "reload" })))),
  );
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

// The opening page, which is never a redirect; and a page being opened while the device has no network. Nothing else. With a network every request goes on as
// without a service worker: a page passed through one loses a redirect that says its address twice ("/a, /a"), which
// broke sign-in in the browser tests. So on a network with no internet behind it, the browser's own screen shows.
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate" || event.request.method !== "GET") return;
  const { pathname } = new URL(event.request.url);
  if (OPENING.includes(pathname)) {
    event.respondWith(caches.match(pathname).then((kept) => kept ?? fetch(event.request)));
    return;
  }
  if (self.navigator.onLine) return;
  event.respondWith(fetch(event.request).catch(async () => (await caches.match(OFFLINE)) ?? Response.error()));
});
