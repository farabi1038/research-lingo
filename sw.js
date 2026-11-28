// Offline support. Network-first so re-imported papers show up right away when online;
// falls back to the cached copy when offline. Bump VERSION if you change the file list.
const VERSION = "research-lingo-v5"; // the deploy appends the commit id, so every deploy is a new version
const SHELL = [
  "./", "./index.html", "./styles.css", "./manifest.webmanifest",
  "./js/engine.js", "./js/lookup.js", "./js/app.js",
  "./data/path.js", "./data/own.js", "./data/shared.js", "./data/catalog.js",
  "./icons/icon.svg", "./icons/icon-180.png", "./icons/icon-192.png", "./icons/icon-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    try {
      const res = await Promise.race([
        // "no-cache" = ask the server if the file changed (skips GitHub's 10-minute browser cache)
        fetch(req.mode === "navigate" ? req.url : req, { cache: "no-cache" }),
        new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 4000)),
      ]);
      if (res.ok) cache.put(req, res.clone());
      return res;
    } catch (err) {
      return (await cache.match(req, { ignoreSearch: true })) ||
             (req.mode === "navigate" ? cache.match("./index.html") : Response.error());
    }
  })());
});
