/* Service worker: one visit is enough to use the app without a connection (user wish Jan 2027).
   - the page: the saved one at once, a new version is fetched meanwhile for the next time
   - events, cafés, quizzes: fresh from the network; no connection, or nothing after 3.5 s → the saved copy
   - scripts and styles with ?v=<hash> (build.py), posters, fonts, Leaflet, map tiles: saved copy first, they never change under the same address
   - beer prices: fresh, and the last ones when that fails
   The page is only saved once all files it names are saved too, so the saved app is always one complete version. */
const CACHE = "agenda-v3";                 // v3: complete versions, works on a weak connection (Jan 2027)
const POSTERS = "posters-v1", MAP = "map-v1";
const WAIT = 3500;
const DATA = ["pils/places.json", "pils/quizzes.json", "manifest.webmanifest", "icons/icon-192.png", "data/events.json"];

const store = async (name, req, res, max) => {
  const c = await caches.open(name);
  await c.put(req, res);
  if (max) { const k = await c.keys(); await Promise.all(k.slice(0, Math.max(0, k.length - max)).map((old) => c.delete(old))); }      // the oldest go first
};
const versioned = (text) => [...text.matchAll(/"([\w./-]+\?v=\w+)"/g)].map((m) => new URL(m[1], self.registration.scope).href);

async function savePage(res) {
  const c = await caches.open(CACHE), keep = new Set();
  const add = async (url) => {
    keep.add(url);
    let hit = await c.match(url);
    if (!hit) { hit = await fetch(url); if (!hit.ok) throw new Error(url); await c.put(url, hit.clone()); }
    if (/\/app\.js\?/.test(url)) for (const u of versioned(await hit.text())) await add(u);          // app.js names the scripts of the map
  };
  await Promise.all(versioned(await res.clone().text()).map(add));
  await c.put("./", res);
  for (const k of await c.keys()) if (new URL(k.url).searchParams.has("v") && !keep.has(k.url)) await c.delete(k);
}

// the network, or the saved copy when that fails or takes too long
let slowUntil = 0;                          // one answer that took too long: the next ones in this minute hardly wait
function fresh(net, saved, wait = WAIT) {
  if (Date.now() < slowUntil) wait = Math.min(wait, 400);
  return new Promise((resolve, reject) => {
    const t = setTimeout(async () => { const hit = await saved(); if (hit) { slowUntil = Date.now() + 60e3; resolve(hit); } }, wait);
    net.then(async (res) => { resolve(res.ok ? res : (await saved()) || res); }, async (err) => { const hit = await saved(); if (hit) resolve(hit); else reject(err); })
      .finally(() => clearTimeout(t));
  });
}
async function savedFirst(name, req, max) {
  const hit = req.cache !== "reload" && await (await caches.open(name)).match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) store(name, req, res.clone(), max).catch(() => {});
  return res;
}

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const page = await fetch("./", { cache: "no-cache" });
    await Promise.allSettled([page.ok && savePage(page), caches.open(CACHE).then((c) => c.addAll(DATA))]);
  })().catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => ![CACHE, POSTERS, MAP].includes(k)).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// the very first visit loads before this file is active: app.js then says which posters, fonts and map files it used
self.addEventListener("message", (e) => {
  if (!e.data?.keep) return;
  e.waitUntil(Promise.allSettled(e.data.keep.map(async ({ url, headers }) => {
    const kind = kindOf(new URL(url));
    if (!kind || await caches.match(url)) return;
    const res = await fetch(url, { mode: "cors", headers });
    if (res.ok) await store(kind === "posters" ? POSTERS : MAP, url, res);
  })));
});

function kindOf(url) {
  if (url.origin === location.origin) return url.pathname.includes("/posters/") ? "posters" : url.searchParams.has("v") ? "file" : "data";
  if (url.hostname.endsWith(".supabase.co")) return "prices";
  if (url.hostname === "tiles.openfreemap.org") return /\.pbf$|\/sprites?\//.test(url.pathname) ? "lasting" : "mapinfo";
  return ["cdnjs.cloudflare.com", "fonts.gstatic.com", "fonts.googleapis.com"].includes(url.hostname) ? "lasting" : null;
}

self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url), kind = req.method === "GET" && kindOf(url);
  if (!kind) return;
  if (req.mode === "navigate") {
    const net = fetch(req.url, { cache: "no-cache", credentials: "same-origin" });      // GitHub lets browsers keep the page for 10 minutes: always ask
    e.waitUntil(net.then((res) => res.ok && savePage(res.clone())).catch(() => {}));
    // the saved page at once (user wish: no black screen while waiting); a new version is saved meanwhile and shows at the next opening
    return e.respondWith(caches.open(CACHE).then((c) => c.match("./")).then((hit) => hit || net));
  }
  if (url.href === self.registration.scope && req.cache === "reload")                   // index.html repairs itself: replace the saved page first
    return e.respondWith(fetch(req).then(async (res) => { if (res.ok) await savePage(res.clone()).catch(() => {}); return res; }));
  if (kind === "posters") return e.respondWith(savedFirst(POSTERS, req, 250));
  if (kind === "file") return e.respondWith(savedFirst(CACHE, req));
  if (kind === "lasting") return e.respondWith(savedFirst(MAP, req, 300));
  const name = kind === "data" ? CACHE : MAP, net = fetch(req);
  e.waitUntil(net.then((res) => res.ok && store(name, req, res.clone())).catch(() => {}));
  e.respondWith(fresh(net, () => caches.open(name).then((c) => c.match(req, { ignoreVary: true })), kind === "prices" ? 8000 : WAIT));      // prices: wait longer, your own new one must show
});
