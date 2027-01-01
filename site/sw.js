/* Service worker: lets the installed app open offline with the last loaded agenda.
   Same-origin requests are network-first (always fresh when online, cached copy when offline);
   other hosts (map tiles, fonts, Leaflet) are left to the browser. */
const CACHE = "agenda-v2";                 // v2: map.js → pils.js (Dec 2026)
const POSTERS = "posters-v1";
const SHELL = ["./", "index.html", "style.css", "app.js", "pils.js", "pils/config.js", "pils/places.json", "pils/quizzes.json", "manifest.webmanifest",
  "icons/icon-192.png", "icons/icon.svg", "data/events.json", "data/venues.json"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== POSTERS).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.includes("/posters/")) {        // small club posters: the name is a hash of the picture, so the cached copy is always right
    e.respondWith(caches.open(POSTERS).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) {
        c.put(req, res.clone());
        c.keys().then((k) => k.slice(0, Math.max(0, k.length - 250)).forEach((old) => c.delete(old)));     // the oldest go first
      }
      return res;
    }));
    return;
  }
  // the page itself is always checked with the server (GitHub lets browsers keep it for 10 minutes); it names its scripts with ?v=<hash>
  e.respondWith(
    (req.mode === "navigate" ? fetch(req.url, { cache: "no-cache", credentials: "same-origin" }) : fetch(req)).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        // one cache entry per path (ignore ?view=… so the app shell works for every deep link)
        caches.open(CACHE).then(async (c) => {
          if (url.searchParams.has("v")) await c.delete(req, { ignoreSearch: true });      // only the newest version of a script stays
          return c.put(url.pathname.endsWith("/") ? "./" : req, copy);
        });
      }
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || caches.match(req, { ignoreSearch: true }))
      .then((hit) => hit || caches.match(url.pathname.endsWith("/") || req.mode === "navigate" ? "./" : req)))
  );
});
