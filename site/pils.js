"use strict";
/* Pilskaart – what does a vaasje cost, in every café in Amsterdam. Crowd-sourced, no accounts.
   Loaded on first use by app.js (after Leaflet + pils/config.js) and uses its globals: tr, EN, LOCALE, store, $.
   Cafés: site/pils/places.json (one-off OpenStreetMap seed, pils/fetch_places.py) + cafés added by visitors.
   Prices: Supabase (pils/schema.sql) – anyone may add, nobody may change or delete; the owner hides rows afterwards.
   Everything visitors typed is shown with textContent only. */
(function () {
  const CFG = window.PILS_CONFIG || {};
  const API = (CFG.api || "").replace(/\/$/, "");
  const ONLINE = Boolean(API);
  const CENTER = [52.3702, 4.8952];
  // the map stays on Amsterdam (all cafés lie within 52.29–52.42 N, 4.79–5.04 E) plus a margin (user wish Dec 2026)
  const BOUNDS = [[52.26, 4.70], [52.45, 5.12]];
  // sizes (user wish Dec 2026): vaasje, pint, or 'cl<n>' for any other glass ('cl40' = 0,4 l); no fluitje any more
  const NAMED = { vaasje: 25, pint: 50 };                   // cl
  const cl = (size) => NAMED[size] || Number((/^cl(\d{2,3})$/.exec(size) || [])[1]) || 0;     // 0 = unknown size
  const sizeName = (size) => (NAMED[size] ? tr(size === "pint" ? "Pint" : "Vaasje") : cl(size) ? String(cl(size) / 100).replace(".", ",") + " l" : size);
  const sizeWord = (size) => sizeName(size).toLowerCase();
  // what someone types: 0,4 (l), 40 (cl) or 400 (ml) → 'cl40'; 25/50 cl are the vaasje and the pint; null = not a glass
  const parseSize = (text) => {
    const v = Number(text.toLowerCase().replace(/[\sa-z]/g, "").replace(",", "."));
    const n = Math.round(v <= 1 ? v * 100 : v <= 100 ? v : v / 10);
    return !(v > 0) || n < 10 || n > 100 ? null : n === 25 ? "vaasje" : n === 50 ? "pint" : "cl" + n;
  };
  // the sizes a café has a price for: the vaasje first, then pint, then the rest from small to large
  const sizesOf = (o) => Object.keys(o || {}).filter((s) => cl(s)).sort((a, b) =>
    (a === "vaasje" ? 0 : a === "pint" ? 1 : cl(a) + 2) - (b === "vaasje" ? 0 : b === "pint" ? 1 : cl(b) + 2));
  const sizeTag = (size) => (size === "vaasje" ? "" : sizeWord(size));      // said next to a price unless it is a vaasje
  const BUCKETS = [12, 14, 16, 18];                         // €/l: vaasje € 3,00 · 3,50 · 4,00 · 4,50

  let map = null, priced = null, dots = null, pickMarker = null, selMarker = null, meMarker = null, flashId = null;
  const OLD_DAYS = 365;                                      // a price older than a year is shown faded (user wish Dec 2026)
  const isOld = (iso) => iso && Date.now() - new Date(iso) > OLD_DAYS * 864e5;
  const fmtMonth = new Intl.DateTimeFormat(LOCALE, { month: "long", year: "numeric" });
  let places = new Map();          // id -> {id, name, lat, lng, user?}
  let prices = new Map();          // id -> {vaasje?:{price,n,last}, pint?:…, cl40?:…, hh: {vaasje?…}}
  let loaded = null, lastFetch = 0, addMode = false;
  let notesOn = false;             // true once the `notes` table exists in Supabase (pils/notes.sql)
  let mode = store.get("pilsMode3", "map");                 // map | list ("Top") – Pils opens on the map (user wish Dec 2026)
  let query = "";
  let showAll = store.get("pilsAll", false);                // "Alle cafés" switch: grey dots for cafés without a price (off = only prices, user wish Dec 2026)

  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) n.setAttribute(k, v === true ? "" : v);
    }
    n.append(...kids.filter((k) => k != null && k !== false));
    return n;
  };
  const eur = (x) => "€ " + Number(x).toFixed(2).replace(".", ",");
  const perL = (x, size) => x / cl(size) * 100;
  const fmtDate = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short" });
  const ago = (iso) => {
    const d = Math.floor((Date.now() - new Date(iso)) / 864e5);
    return d <= 0 ? tr("vandaag") : d === 1 ? tr("gisteren") : fmtDate.format(new Date(iso));
  };

  // ------------------------------------------------------------ data
  function headers(extra = {}) {
    const h = { ...extra };
    if (CFG.key) { h.apikey = CFG.key; h.Authorization = "Bearer " + CFG.key; }
    return h;
  }
  async function api(path) {
    const res = await fetch(API + path, { headers: headers(), cache: "no-store" });
    if (!res.ok) throw new Error(res.status + " " + path);
    return res.json();
  }
  // ------------------------------------------------------------ your own reports/notes (Aanpassen / Weghalen)
  // Every new report/note gets a random edit_key that only this browser keeps; pils_retract(key) hides it within 24 h
  // (pils/edit.sql). Until that SQL has run (`editOn` probe) nothing changes.
  let editOn = false;
  let sizesOn = false;             // true once pils/sizes.sql has run: Pint and "Andere maat" can be saved
  const MINE_TTL = 24 * 3600e3;
  const mine = () => (store.get("pilsMine", []) || []).filter((m) => m && Date.now() - m.at < MINE_TTL);
  const keepMine = (list) => store.set("pilsMine", list.slice(-60));
  const newKey = () => (crypto.randomUUID ? crypto.randomUUID()
    : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join(""));
  const myLast = (place, kind) => mine().filter((m) => m.place === place && m.kind === kind).sort((a, b) => b.at - a.at)[0] || null;
  async function retract(key) {
    const res = await fetch(API + "/rpc/pils_retract", { method: "POST", body: JSON.stringify({ key }),
      headers: headers({ "Content-Type": "application/json" }) });
    if (!res.ok) throw new Error("net");
    keepMine(mine().filter((m) => m.key !== key));
    return res.json();
  }
  function addPrices(rows) {
    for (const r of rows) {
      if (!cl(r.size)) continue;
      const p = prices.get(r.place_id) || { hh: {} };
      (r.happy_hour ? p.hh : p)[r.size] = { price: Number(r.price), n: r.n, last: r.last_at };
      prices.set(r.place_id, p);
    }
  }
  async function load(force = false) {
    if (loaded && !force && Date.now() - lastFetch < 60e3) return loaded;
    loaded = (async () => {
      if (!places.size) {
        const seed = await (await fetch("pils/places.json", { cache: "no-cache" })).json();
        for (const p of seed.places) places.set(p.id, p);
      }
      if (ONLINE) {
        const [extra, rows, notesProbe, editProbe, sizesProbe] = await Promise.all([
          api("/pils_places?select=id,name,lat,lng").catch(() => []),
          api("/pils_prices?select=place_id,size,happy_hour,price,n,last_at"),
          api("/pils_notes?select=place_id&limit=1").then(() => true, () => false),
          fetch(API + "/rpc/pils_retract", { method: "POST", body: '{"key":"probe"}', headers: headers({ "Content-Type": "application/json" }) })
            .then((res) => res.ok, () => false),
          api("/rpc/pils_sizes").then(() => true, () => false),
        ]);
        notesOn = notesProbe;
        editOn = editProbe;
        sizesOn = sizesProbe;
        for (const p of extra) places.set(p.id, { ...p, user: true });
        prices = new Map(); addPrices(rows);
      }
      lastFetch = Date.now();
    })();
    loaded.catch(() => { loaded = null; });
    return loaded;
  }
  async function refreshPlace(id) {
    const rows = await api(`/pils_prices?place_id=eq.${encodeURIComponent(id)}&select=place_id,size,happy_hour,price,n,last_at`);
    prices.delete(id); addPrices(rows);
  }
  async function post(table, body) {
    const res = await fetch(API + "/" + table, {
      method: "POST", body: JSON.stringify(body),
      headers: headers({ "Content-Type": "application/json", Prefer: "return=minimal" }),
    });
    if (res.ok) return;
    let msg = "";
    try { msg = (await res.json()).message || ""; } catch { /* not json */ }
    throw new Error(/rate_limit/.test(msg) ? "rate" : /duplicate/.test(msg) ? "dup" : /\blink\b/.test(msg) ? "link"
      : /check constraint/.test(msg) ? "check" : "net");
  }
  const ERR = {
    rate: "Even rustig aan: te veel meldingen vanaf dit netwerk. Probeer het over een uur nog eens.",
    dup: "Deze prijs heb je net al gemeld.",
    check: "Die prijs kan niet kloppen (tussen € 1 en € 15).",
    net: "Opslaan lukte niet. Probeer het later opnieuw.",
    link: "Links kunnen niet in een notitie.",
  };

  // a café's price on the map and in Top: the vaasje when known (so cafés compare like for like), else the pint, else
  // another size. Always the real price, with the size said next to it when it isn't a vaasje ("€ 6,50 pint", user wish
  // Dec 2026); colour and ranking go by volume.
  function score(id) {
    const p = prices.get(id);
    if (!p) return null;
    const s = sizesOf(p)[0];
    if (!s) return null;
    const l = perL(p[s].price, s);
    return { value: l, liter: l, size: s, price: p[s].price, last: p[s].last };
  }
  const priceKids = (s) => [document.createTextNode(eur(s.price)), sizeTag(s.size) ? el("small", { text: sizeTag(s.size) }) : null];
  // cafés without a price: tiny and light (there are ~600), a bit bigger only when zoomed in; easy to tap via `tolerance`
  const bucket = (liter) => BUCKETS.filter((b) => liter >= b).length;    // 0 cheap … 4 dear

  // ------------------------------------------------------------ map
  // A calm, light base map in every theme (user wish Dec 2026): OpenFreeMap "positron" with soft blue water and
  // green parks. Without WebGL/MapLibre: OSM raster tiles, softened with a CSS filter.
  const TINT = { water: ["fill-color", "#b5dcf2"], waterway: ["line-color", "#b5dcf2"], park: ["fill-color", "#d6ecc9"],
    landcover_wood: ["fill-color", "#cfe7c2"], background: ["background-color", "#f4f4f1"] };
  function baseLayer() {
    const gl = typeof L.maplibreGL === "function" && window.maplibregl && maplibregl.supported?.() !== false;
    if (gl) {
      const layer = L.maplibreGL({ style: "https://tiles.openfreemap.org/styles/positron", interactive: false,
        attribution: "" });
      layer.once("add", () => {
        const m = layer.getMaplibreMap();
        m.once("styledata", () => { for (const [id, [prop, color]] of Object.entries(TINT)) { try { m.setPaintProperty(id, prop, color); } catch { /* layer renamed */ } } });
      });
      return layer;
    }
    $("#pils-map").classList.add("raster");
    return L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19 });
  }
  function initMap() {
    const box = $("#pils-map");
    box.replaceChildren();
    // attribution is shown at the bottom of the Feedback view instead of over the map (agreed with them, Dec 2026)
    map = L.map(box, { zoomControl: false, attributionControl: false, tap: true,
      maxBounds: BOUNDS, maxBoundsViscosity: 1, minZoom: 11 }).setView(CENTER, 13);      // 13 = also right for the pub quizzes, so switching never moves the map (user wish Jan 2027)
    const where = L.control({ position: "bottomright" });
    where.onAdd = () => {
      const b = el("button", { type: "button", class: "pils-locate", "aria-label": tr("Waar ben ik?"), title: tr("Waar ben ik?") });
      b.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
      L.DomEvent.disableClickPropagation(b);
      b.addEventListener("click", () => locate(b));
      return b;
    };
    where.addTo(map);
    L.control.zoom({ position: "bottomright" }).addTo(map);
    baseLayer().addTo(map);
    const canvas = L.canvas({ padding: 0.3, tolerance: 10 });
    dots = L.layerGroup().addTo(map);
    priced = L.layerGroup().addTo(map);
    dots.options.renderer = canvas;
    map.on("click", (e) => { if (addMode) pickSpot(e.latlng); });
    map.on("contextmenu", (e) => pickSpot(e.latlng));                     // long press on phones
    map.on("zoomend", () => { box.classList.toggle("far", map.getZoom() < 14); });
    const pick = el("div", { class: "pils-layer", id: "pils-layer", role: "radiogroup", "aria-label": tr("Wat staat er op de kaart") },
      ...[["beer", "Bierprijs"], ["quiz", "Pubquiz"]].map(([l, text]) => el("button", { type: "button", role: "radio", "data-layer": l,
        "aria-checked": String(l === layer), text: tr(text), onclick: () => setLayer(l) })));
    L.DomEvent.disableClickPropagation(pick);
    box.append(pick);
    requestAnimationFrame(moveThumb); document.fonts?.ready.then(moveThumb);
    const en = el("button", { type: "button", class: "pils-en", id: "pils-en", hidden: true, "aria-pressed": String(onlyEn), text: tr("Alleen Engels"), onclick: () => {
      onlyEn = !onlyEn; store.set("pilsQuizEn", onlyEn);
      en.setAttribute("aria-pressed", String(onlyEn));
      if (onlyEn) tally("gebruikt: pubquiz engels", "Filters");
      if (!quizzes) return;
      drawMarkers();
      if (!query) pickDay(quizDay);
    } });
    L.DomEvent.disableClickPropagation(en);
    box.append(en);
    box.classList.toggle("far", map.getZoom() < 14);
    window.addEventListener("resize", () => map && map.invalidateSize());
  }
  function drawMarkers() {
    if (!map) return;
    dots.clearLayers(); priced.clearLayers();
    if (layer === "quiz") { drawQuizzes(); return; }
    const q = query.toLowerCase();
    for (const p of places.values()) {
      if (q && !p.name.toLowerCase().includes(q)) continue;
      const s = score(p.id);
      if (!s && !q) {                  // cafés without a price: a quiet grey dot, only with the "Alle cafés" switch on
        if (!showAll) continue;
        L.circleMarker([p.lat, p.lng], { renderer: dots.options.renderer, radius: 4.5, weight: 1.5, color: "#fff",
          fillColor: "#9c958b", fillOpacity: 0.9 }).on("click", () => openPlace(p.id)).addTo(dots);
        continue;
      }
      if (!s) {
        const tag = el("span", { class: "pm pm-hit" }, el("i", { "aria-hidden": "true" }), document.createTextNode(p.name));
        L.marker([p.lat, p.lng], { icon: L.divIcon({ className: "pm-wrap", iconSize: null, iconAnchor: [0, 0], html: tag }),
          title: p.name, zIndexOffset: 2000 }).on("click", () => openPlace(p.id)).addTo(dots);
        continue;
      }
      const icon = L.divIcon({ className: "pm-wrap", iconSize: null, iconAnchor: [0, 0],
        html: el("span", { class: `pm b${bucket(s.liter)}${isOld(s.last) ? " old" : ""}${p.id === flashId ? " flash" : ""}` }, ...priceKids(s)) });
      L.marker([p.lat, p.lng], { icon, title: p.name, riseOnHover: true, zIndexOffset: 1000 - Math.round(s.liter * 10) })
        .on("click", () => openPlace(p.id)).addTo(priced);
    }
  }

  // ------------------------------------------------------------ pub quizzes (user wish Jan 2027: a second layer on the same map)
  // pils/quizzes.json: reviewed by hand/Claude from the weekly search (pils/quiz/); visitors can't add any (user wish)
  let layer = "beer", quizzes = null;
  const DAY = 864e5;
  const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const fmtWd = new Intl.DateTimeFormat(LOCALE, { weekday: "short" }), fmtWeekday = new Intl.DateTimeFormat(LOCALE, { weekday: "long" }),
    fmtDayMonth = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short" });
  const aDay = (day) => new Date(2027, 0, 4 + day);              // 4 Jan 2027 is a Monday: only for the name of a weekday
  async function loadQuizzes() {
    if (quizzes) return quizzes;
    const d = await (await fetch("pils/quizzes.json", { cache: "no-cache" })).json();
    return (quizzes = d.cafes);
  }
  // the next evening of a quiz; null = the rule gives no date ("every other week") or all its dates are over
  function nextQuiz(q, now = new Date()) {
    const today = midnight(now);
    const [h, m] = (q.time || "23:59").split(":").map(Number);
    for (let i = 0; i < 400; i++) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
      if (i === 0 && now > new Date(d.getFullYear(), d.getMonth(), d.getDate(), h + 2, m)) continue;      // started over 2 h ago
      if (q.dates) {
        if (q.dates.includes(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`)) return d;
        continue;
      }
      if (q.every === "2weeks") return null;
      if ((d.getDay() + 6) % 7 !== q.day) continue;
      if (q.every === "week" || q.nth.includes(Math.ceil(d.getDate() / 7))) return d;
      if (q.nth.includes(-1) && new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7).getMonth() !== d.getMonth()) return d;
    }
    return null;
  }
  // a café's quizzes with their next date, soonest first; dated quizzes that are over are left out
  const upcoming = (c, now = new Date()) => c.quizzes.map((q) => ({ q, d: nextQuiz(q, now) })).filter((x) => x.d || x.q.every === "2weeks")
    .sort((a, b) => (a.d || Infinity) - (b.d || Infinity) || (a.q.time || "").localeCompare(b.q.time || ""));
  const isToday = (d) => d && +d === +midnight(new Date());
  const NTH = { 1: "1e", 2: "2e", 3: "3e", 4: "4e", "-1": "laatste" };
  function howOften({ q }) {
    if (q.every) return tr(q.every === "week" ? "elke week" : "om de week");
    if (!q.nth) return null;
    return `${q.nth.map((n) => tr(NTH[n])).join(` ${tr("en")} `)} ${fmtWeekday.format(aDay(q.day))} ${tr("van de maand")}`;
  }
  // day buttons (mockup A, user choice Jan 2027): real dates, four weeks ahead, so "the third Tuesday" is only on that Tuesday.
  // The map shows the quizzes that are certain on the chosen date; the tags only say the time
  const QUIZ_DAYS = 28;
  let onlyEn = store.get("pilsQuizEn", false);                 // "Alleen Engels" (user wish Jan 2027): only quizzes that say so; unknown language = hidden
  const inEnglish = (q) => !onlyEn || /EN/.test(q.lang || "");
  let quizDay = null;                                            // days from today; null = the first day that has a quiz
  const dayAt = (i) => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate() + i); };
  function quizOn(c, i) {
    const d = dayAt(i);
    return c.quizzes.filter((q) => inEnglish(q) && +(nextQuiz(q, i ? d : new Date()) || 0) === +d).sort((a, b) => (a.time || "99").localeCompare(b.time || "99"))[0];
  }
  function drawDays() {
    const n = Array.from({ length: QUIZ_DAYS }, (_, i) => quizzes.filter((c) => quizOn(c, i)).length);
    if (quizDay === null) quizDay = 0;
    if (!n[quizDay]) {                                           // nothing (left) that day: the next day that has one
      const next = n.findIndex((count, i) => count && i > quizDay);
      quizDay = next >= 0 ? next : Math.max(0, n.findIndex(Boolean));
    }
    const box = $("#pils-days"), left = box.scrollLeft;
    box.replaceChildren(...n.map((count, i) => el("button", { type: "button", role: "radio", "aria-checked": String(i === quizDay),
      "aria-label": `${fmtWeekday.format(dayAt(i))} ${fmtDayMonth.format(dayAt(i))}, ${count} ${tr(count === 1 ? "quiz" : "quizzen")}`,
      ...(count ? {} : { disabled: "" }), onclick: () => pickDay(i) },
      el("small", { text: cap(fmtWd.format(dayAt(i))) }), el("b", { text: String(dayAt(i).getDate()) }))));
    box.scrollLeft = left;
    const on = box.children[quizDay];
    if (on.offsetLeft < box.scrollLeft || on.offsetLeft + on.offsetWidth > box.scrollLeft + box.clientWidth) box.scrollLeft = on.offsetLeft - 8;
  }
  function pickDay(i) {
    quizDay = i;
    closeSheet(); drawMarkers();
    const spots = quizzes.filter((c) => quizOn(c, i)).map((c) => [c.lat, c.lng]);
    if (spots.length && !spots.some((s) => map.getBounds().pad(-0.1).contains(s))) map.fitBounds(spots, { padding: [60, 80], maxZoom: 13 });
  }
  function drawQuizzes() {
    if (!quizzes) return;
    drawDays();
    const find = query.toLowerCase();
    for (const c of quizzes) {
      let tag;
      if (find) {                                                // searching: every quiz café with that name, whatever the day
        if (!c.name.toLowerCase().includes(find) || !upcoming(c).some((x) => inEnglish(x.q))) continue;
        tag = el("span", { class: "pm qz" }, c.name);
      } else {
        const q = quizOn(c, quizDay);
        if (!q) continue;
        tag = el("span", { class: "pm qz" }, q.time || "?");
      }
      L.marker([c.lat, c.lng], { icon: L.divIcon({ className: "pm-wrap", iconSize: null, iconAnchor: [0, 0], html: tag }), title: c.name,
        riseOnHover: true }).on("click", () => openQuiz(c, find ? 0 : quizDay)).addTo(priced);
    }
  }
  function openQuiz(c, from = 0) {                               // from = the chosen day: its date comes first
    tally("pils: quiz geopend", "Pubquiz bekeken");
    if (map.getZoom() < 13) map.setView([c.lat, c.lng], 13, { animate: false });     // zoomed out the map can't slide the café above the sheet
    select(c, null);
    const list = upcoming(c, from ? dayAt(from) : new Date());
    const blocks = list.map((x) => {
      const { q, d } = x;
      const days = d ? Math.round((d - midnight(new Date())) / DAY) : null;
      const when = days === 0 ? tr(!q.time || q.time >= "18" ? "vanavond" : "vandaag") : days === 1 ? tr("morgen") : d ? fmtDayMonth.format(d) : "";
      const facts = [howOften(x), q.price && (q.price === "gratis" ? tr("gratis") : q.price),
        q.team && `${q.team} ${tr("per team")}`, q.lang].filter(Boolean).join(" · ");
      return el("div", { class: "qz-block" },
        el("p", { class: "qz-when" }, el("b", { text: `${cap(fmtWeekday.format(d || aDay(q.day)))} ${q.time || ""}`.trim() }), el("span", { text: when })),
        facts ? el("p", { class: "qz-facts", text: facts }) : null,
        q.time ? null : el("p", { class: "qz-info", text: tr("Begintijd staat niet op de site") }),
        q.every === "2weeks" ? el("p", { class: "qz-info", text: tr("Kijk op de site welke week") }) : null,
        q.info ? el("p", { class: "qz-info", text: q.info }) : null);
    });
    const s = score(c.id);
    // the beer price, only when we have one (mockup A, user choice Jan 2027); a tap opens the café in the Bierprijs layer
    const beer = s ? el("button", { class: "qz-beer" + (isOld(s.last) ? " old" : ""), type: "button", onclick: () => { setLayer("beer"); openPlace(c.id); } }) : null;
    if (beer) {
      beer.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M6 8h10l-1 13H7z"/><path d="M16 11h2.5a2 2 0 0 1 2 2v2.5a2 2 0 0 1-2 2h-3"/><path d="M6 8a2.5 2.5 0 0 1 .5-5c1-1.5 3.5-1.5 4.5 0 1.5-1 4 0 4 2a1.8 1.8 0 0 1 1 3"/></svg>';
      beer.append(el("b", { text: eur(prices.get(c.id)[s.size].price) }), el("span", { text: sizeWord(s.size) }));
    }
    sheet(el("div", { class: "ps-head" },
      el("div", { class: "ps-name" }, el("h2", { class: "ps-title", text: c.name }), el("p", { class: "ps-sub", text: c.addr || "" }), beer),
      el("div", { class: "ps-icons" },
        iconBtn("route", tr("Route"), { href: mapsLink(c), target: "_blank", rel: "noopener" }),
        iconBtn("share", tr("Delen"), { onclick: () => shareCafe(c, "quiz") }),
        iconBtn("close", tr("Sluiten"), { onclick: closeSheet }))),
      ...blocks,
      el("a", { class: "ps-go qz-link", href: c.url, target: "_blank", rel: "noopener", text: tr("Info en aanmelden") }));
    requestAnimationFrame(() => focusMap(c));
    setTimeout(() => focusMap(c), 400);                     // again once a map move (shared link, search) has settled
  }
  // Bierprijs | Pubquiz, floating on the map (mockup A, user choice Jan 2027)
  // the switch glides, the old tags shrink away and the new ones pop up from the middle outwards; title and buttons fade along
  const calm = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;      // false = no animation at all
  let swap = 0;
  function swapTags(draw) {
    const box = $("#pils-map"), turn = ++swap;
    if (!calm || box.hidden) { draw(); return; }
    box.classList.add("tags-out");
    setTimeout(() => {
      if (turn !== swap) return;                                   // tapped again in the meantime
      box.classList.remove("tags-out");
      draw();
      const b = box.getBoundingClientRect(), far = Math.hypot(b.width, b.height) / 2;
      for (const t of box.querySelectorAll(".pm:not(.pm-sel)")) {
        const q = t.getBoundingClientRect();
        t.style.setProperty("--wait", Math.round(Math.min(1, Math.hypot(q.x + q.width / 2 - b.x - b.width / 2, q.y + q.height / 2 - b.y - b.height / 2) / far) * 220) + "ms");
        t.classList.add("tag-in");
      }
    }, 150);
  }
  function moveThumb() {
    const box = $("#pils-layer"), on = box?.querySelector('[aria-checked="true"]');
    if (!on) return;
    box.style.setProperty("--x", on.offsetLeft + "px"); box.style.setProperty("--w", on.offsetWidth + "px");
  }
  function smoothSwitch() {
    moveThumb();
    if (!calm) return;
    for (const n of [$("#top-h1"), $("#top-sub")]) n.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "ease-out" });
    const parts = [...document.querySelectorAll(".pils-bar > :not([hidden])"), $("#pils-en")].filter((n) => n && n.offsetWidth && n.id !== "pils-days");
    parts.forEach(slideIn);
  }
  function slideIn(n, i) {
    if (calm && n) n.animate([{ opacity: 0, transform: `translateX(${layer === "quiz" ? 18 : -18}px)` }, { opacity: 1, transform: "none" }], { duration: 280, delay: i * 30, easing: "cubic-bezier(.2,.8,.3,1)", fill: "backwards" });
  }
  function setLayer(l) {
    if (l === layer) return;
    layer = l;
    closeSheet(); findOpen(false); setAddMode(false);
    document.documentElement.dataset.pils = l;
    document.querySelectorAll("#pils-layer button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.layer === l)));
    $("#pils-search").placeholder = tr(l === "quiz" ? "Zoek quizcafé" : "Zoek café");
    if (window.pilsChrome) window.pilsChrome();
    setMode(mode);
    smoothSwitch();
    if (l !== "quiz") { swapTags(drawMarkers); return; }
    tally("gebruikt: pubquizkaart", "Filters");
    loadQuizzes().then(() => {
      if (layer !== "quiz") return;
      drawDays(); slideIn($("#pils-days"), 1);
      swapTags(() => {
        drawMarkers();
        if ($("#pils-sheet").hidden) pickDay(quizDay);            // the map stays put; it only moves when every quiz is off screen
      });
    },
      () => toast(tr("Kon de quizzen niet laden. Probeer het later opnieuw.")));
  }

  // ------------------------------------------------------------ list
  function rows() {
    const q = query.toLowerCase();
    let out = [...places.values()].filter((p) => !q || p.name.toLowerCase().includes(q)).map((p) => ({ p, s: score(p.id) }));
    if (!q) out = out.filter((r) => r.s);
    return out.sort((a, b) => (a.s ? a.s.value : 1e9) - (b.s ? b.s.value : 1e9) || a.p.name.localeCompare(b.p.name, LOCALE));
  }
  // "Top": the ten cheapest on a chalkboard, then what was just reported, then the rest (design B + D, Dec 2026)
  let feed = [], feedAt = 0;
  async function loadFeed() {
    if (!ONLINE || Date.now() - feedAt < 60e3) return;
    feedAt = Date.now();
    try { feed = await api("/pils_recent?select=place_id,size,price,happy_hour,confirm,created_at&order=created_at.desc&limit=12"); }
    catch { feed = []; }
  }
  const since = (iso) => {
    const m = Math.round((Date.now() - new Date(iso)) / 60e3);
    if (m < 60) return `${Math.max(m, 1)} min`;
    if (m < 60 * 24) return `${Math.round(m / 60)} ${EN ? "h" : "uur"}`;
    return ago(iso);
  };
  function drawList() {
    const box = $("#pils-list");
    const list = rows();
    if (query) {                                            // searching: a plain list of matching cafés
      box.replaceChildren(...(list.length ? list.slice(0, 60).map((r) => cafeRow(r.p, () => openPlace(r.p.id))) :
        [el("p", { class: "pils-empty", text: tr("Geen café gevonden.") })]));
      return;
    }
    // a plain top list (user wish Dec 2026: no chalkboard): ten cheapest, then "Net gemeld", then the rest
    const parts = [el("h2", { class: "pl-head pl-title", text: tr("Goedkoop bier vind je hier") }),
      el("p", { class: "pl-note", text: tr("Vaasje 25 cl · andere maten tellen naar verhouding") })];
    if (!list.length) parts.push(el("p", { class: "pils-empty", text: tr(ONLINE ? "Nog geen prijzen. Tik op + om de eerste toe te voegen." : "Nog geen prijzen.") }));
    else parts.push(el("div", { class: "pl-top" }, ...list.slice(0, 10).map((r, i) => plainRow(r, i + 1))));
    const recent = feed.filter((f) => places.has(f.place_id)).slice(0, 6);
    if (recent.length) parts.push(el("h2", { class: "pl-head", text: tr("Net gemeld") }), el("div", { class: "pl-feed" },
      ...recent.map((f) => el("button", { type: "button", class: "pf-item", onclick: () => openPlace(f.place_id) },
        el("b", { class: "mono", text: eur(f.price) }),
        el("span", { text: [places.get(f.place_id).name, sizeName(f.size), f.happy_hour ? tr("happy hour") : null,
          f.confirm ? tr("bevestigd") : null].filter(Boolean).join(" · ") }),
        el("small", { text: since(f.created_at) })))));
    if (list.length > 10) parts.push(el("h2", { class: "pl-head", text: tr("Verder") }), ...list.slice(10, 200).map((r, i) => plainRow(r, i + 11)));
    box.replaceChildren(...parts);
  }
  // a café in a search result: price in front when we have one, address under the name
  function cafeRow(p, onclick) {
    const sc = score(p.id);
    return el("button", { class: "pl-row cafe-row" + (sc ? "" : " no-price"), type: "button", onclick },
      sc ? el("span", { class: "cr-price" }, ...priceKids(sc)) : null,
      el("span", { class: "pl-main" }, el("b", { text: p.name }),
        el("small", { text: p.addr || (p.user ? tr("Toegevoegd door een bezoeker") : tr("adres onbekend")) })));
  }
  function plainRow(r, rank) {
    const p = prices.get(r.p.id) || {};
    const meta = [r.s ? (r.s.size === "vaasje" ? sizeName(r.s.size) : null) : tr("nog geen prijs"), r.s && isOld(r.s.last) ? tr("oude prijs") : null, r.p.addr]
      .filter(Boolean).join(" · ");
    return el("button", { class: "pl-row" + (rank && rank <= 3 ? " podium" : ""), type: "button", onclick: () => openPlace(r.p.id) },
      el("span", { class: "pl-rank", text: rank ? String(rank) : "" }),
      el("span", { class: "pl-main" }, el("b", { text: r.p.name }), el("small", { text: meta })),
      r.s ? el("span", { class: "pl-price" + (rank && rank <= 3 ? ` b${bucket(r.s.liter)}` : "") }, ...priceKids(r.s)) : null);
  }

  // ------------------------------------------------------------ café sheet
  function closeSheet() {
    $("#pils-sheet").hidden = true;
    if (pickMarker) { pickMarker.remove(); pickMarker = null; }
    if (selMarker) { selMarker.remove(); selMarker = null; }
  }
  function sheet(...kids) {
    const s = $("#pils-sheet");
    kids = kids.filter((k) => k != null && k !== false);
    const own = kids[0]?.classList?.contains("ps-head");       // the café sheet brings its own close button
    s.classList.remove("pricing");
    s.replaceChildren(...(own ? [] : [el("button", { class: "ms-close", type: "button", "aria-label": tr("Sluiten"), text: "×", onclick: closeSheet })]), ...kids);
    s.hidden = false;
    s.scrollTop = 0;
  }
  function mapsLink(p) {
    const ios = /iPhone|iPad|Macintosh/.test(navigator.userAgent);
    return ios ? `https://maps.apple.com/?q=${encodeURIComponent(p.name)}&ll=${p.lat},${p.lng}`
      : `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
  }
  const ICON = {
    route: '<path d="M3 11 21 3l-8 18-2-8z"/>',
    share: '<path d="M12 3v12"/><path d="M7.5 7.5 12 3l4.5 4.5"/><path d="M8 10.5H6.5A1.5 1.5 0 0 0 5 12v7.5A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V12a1.5 1.5 0 0 0-1.5-1.5H16"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z"/><path d="m13.5 6.5 4 4"/>',
    flag: '<path d="M6 21V4"/><path d="M6 4.5h11.5l-2.8 4 2.8 4H6"/>',
    trash: '<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/>',
  };
  function iconBtn(kind, label, props = {}) {
    const b = el(props.href ? "a" : "button", { class: "ps-ib", "aria-label": label, title: label, ...(props.href ? {} : { type: "button" }), ...props });
    b.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[kind]}</svg>`;
    return b;
  }
  // a café can be shared as ?view=pils&cafe=<id>; the link opens this sheet
  async function shareCafe(p, laag) {
    const url = new URL(location.pathname, location.origin);
    url.searchParams.set("view", "pils"); url.searchParams.set("cafe", p.id);
    if (laag) url.searchParams.set("laag", laag);
    if (navigator.share) { try { await navigator.share({ url: url.href }); tally("delen: café", "Café gedeeld"); } catch { /* cancelled */ } }
    else { tally("delen: café", "Café gedeeld"); window.open("https://wa.me/?text=" + encodeURIComponent(url.href), "_blank", "noopener"); }
  }
  // the selected café stands out on the map: a dark tag with its price (or its name) on top of everything
  function select(p, s) {
    if (!map) return;
    if (selMarker) selMarker.remove();
    const tag = el("span", { class: "pm pm-sel" + (s ? "" : " none") }, ...(s ? priceKids(s) : [document.createTextNode(p.name)]));
    selMarker = L.marker([p.lat, p.lng], { icon: L.divIcon({ className: "pm-wrap", iconSize: null, iconAnchor: [0, 0], html: tag }),
      interactive: false, zIndexOffset: 5000, keyboard: false }).addTo(map);
  }
  // keep the café in sight above the sheet
  function focusMap(p) {
    if (!map || mode !== "map") return;
    const box = $("#pils-map").getBoundingClientRect(), sh = $("#pils-sheet").getBoundingClientRect();
    const covered = Math.max(0, box.bottom - Math.max(box.top, sh.top));
    const target = L.point(box.width / 2, Math.max(60, (box.height - covered) / 2));
    const now = map.latLngToContainerPoint([p.lat, p.lng]);
    map.panBy(now.subtract(target), { animate: true });
  }
  // the main price of a café: the normal (not happy-hour) vaasje, else the pint, else another size
  function mainPrice(pr) {
    const s = sizesOf(pr)[0];
    return s ? { size: s, ...pr[s] } : null;
  }

  // change your own report: the form again, filled in; saving replaces the old one (retract + new report)
  function editMine(id, my) {
    const p = places.get(id);
    if (!p || !my) return;
    select(p, score(id));
    const head = el("div", { class: "ps-head" },
      el("div", { class: "ps-name" }, el("h2", { class: "ps-title", text: p.name }), el("p", { class: "ps-sub", text: tr("Pas je melding aan") })),
      el("div", { class: "ps-icons" }, iconBtn("close", tr("Sluiten"), { onclick: closeSheet })));
    sheet(head, form(id, null, my));
    $("#pils-sheet").classList.add("pricing");
    const f = $("#pils-sheet .pf-price");
    f.focus(); f.select();
    requestAnimationFrame(() => focusMap(p));
  }
  // "Weghalen": a second tap confirms
  function removeBtn(key, done) {
    const b = iconBtn("trash", tr("Weghalen"), { onclick: async () => {
      if (!b.dataset.sure) { b.dataset.sure = "1"; b.classList.add("sure"); b.textContent = tr("Weghalen?"); return; }
      b.disabled = true;
      try { await retract(key); done(); }
      catch { b.disabled = false; toast(tr("Kon niet weghalen. Probeer het opnieuw.")); }
    } });
    return b;
  }
  // the flag next to the price (user idea Dec 2026): "this is wrong". A second tap confirms; it goes to the owner
  // (table `feedback`, kind 'prijs'), the price itself stays until the owner hides the report.
  function flagBtn(p, main) {
    const mark = `${p.id}|${main.size}|${main.price}`;
    let flagged = [];
    try { flagged = JSON.parse(localStorage.getItem("agenda.pilsFlags")) || []; } catch { /* private mode */ }
    const b = iconBtn("flag", tr("Prijs klopt niet"), { onclick: async () => {
      if (!b.dataset.sure) {
        b.dataset.sure = "1"; b.classList.add("sure"); b.textContent = tr("Klopt niet?");
        setTimeout(() => { if (b.isConnected && !b.disabled) b.replaceWith(flagBtn(p, main)); }, 5000);
        return;
      }
      b.disabled = true;
      try {
        await post("feedback", { kind: "prijs", body: `${p.name} · ${sizeWord(main.size)} ${eur(main.price)} · ${p.id}` });
        try { localStorage.setItem("agenda.pilsFlags", JSON.stringify([...flagged, mark].slice(-200))); } catch { /* private mode */ }
        toast(tr("Bedankt! We kijken ernaar."));
      } catch (e) { toast(tr(e.message === "rate" ? ERR.rate : "Versturen lukte niet. Probeer het nog eens.")); }
      b.replaceWith(flagBtn(p, main));
    } });
    b.classList.add("ps-flag");
    if (flagged.includes(mark)) { b.disabled = true; b.classList.add("on"); b.title = tr("Doorgegeven"); b.setAttribute("aria-label", b.title); }
    return b;
  }
  async function afterRetract(id, text) {
    await refreshPlace(id).catch(() => {});
    feedAt = 0; drawMarkers(); if (mode === "list") { await loadFeed().catch(() => {}); drawList(); }
    openPlace(id);
    toast(text);
  }
  function mineLine(id) {
    const my = editOn ? myLast(id, "report") : null;
    if (!my) return null;
    return el("div", { class: "ps-mine" },
      el("span", { class: "pm-label", text: tr("Jouw prijs") }),
      el("b", { text: eur(my.price) + (sizeTag(my.size) ? " " + sizeTag(my.size) : "") + (my.hh ? " · HH" : "") }),
      iconBtn("edit", tr("Aanpassen"), { onclick: () => editMine(id, my) }),
      removeBtn(my.key, () => afterRetract(id, tr("Je melding is weggehaald."))));
  }
  async function openPlace(id, focusPrice = false) {
    const p = places.get(id);
    if (!p) return;
    tally("pils: café geopend", "Café bekeken");
    const pr = prices.get(id) || { hh: {} };
    const main = mainPrice(pr);
    select(p, score(id));
    const sub = el("p", { class: "ps-sub", text: p.addr || (p.user ? tr("Toegevoegd door een bezoeker") : "") });
    const head = el("div", { class: "ps-head" },
      el("div", { class: "ps-name" }, el("h2", { class: "ps-title", text: p.name }), sub),
      el("div", { class: "ps-icons" },
        iconBtn("route", tr("Route"), { href: mapsLink(p), target: "_blank", rel: "noopener" }),
        iconBtn("share", tr("Delen"), { onclick: () => shareCafe(p) }),
        iconBtn("close", tr("Sluiten"), { onclick: closeSheet })));
    const recent = el("details", { class: "ps-recent", hidden: true });
    const tip = el("div", { class: "ps-notes", hidden: true });          // A: latest note under the price, B: the others below
    let hero = null, acts = null, extra = null, sizeLine = null;
    if (main) {
      const old = isOld(main.last);
      sizeLine = el("span", { class: "ps-size", text: sizeWord(main.size) + (NAMED[main.size] ? ` · ${cl(main.size)} cl` : "") });
      hero = el("div", { class: "ps-hero" + (old ? " old" : "") },
        el("b", { class: `ps-big b${bucket(perL(main.price, main.size))}`, text: eur(main.price) }), sizeLine, ONLINE ? flagBtn(p, main) : null);
      const more = [];
      for (const s of sizesOf(pr)) if (s !== main.size) more.push(`${sizeWord(s)} ${eur(pr[s].price)}`);
      for (const s of sizesOf(pr.hh)) more.push(`${tr("happy hour")} ${sizeWord(s)} ${eur(pr.hh[s].price)}`);
      if (old) more.unshift(`${tr("laatst gemeld in")} ${fmtMonth.format(new Date(main.last))}`);
      if (more.length) extra = el("p", { class: "ps-extra", text: more.join(" · ") });
    }
    const f = ONLINE ? form(id, main) : null;
    if (main && ONLINE) {
      acts = el("div", { class: "ps-acts" },
        el("button", { class: "ps-go", type: "button", text: tr("Klopt nog") + " ✓",
          onclick: (e) => submit(id, { size: main.size, price: main.price, happy_hour: false, confirm: true }, e.currentTarget) }),
        el("button", { class: "ps-alt", type: "button", text: tr("Andere prijs"), onclick: () => {
          hero.hidden = true; acts.hidden = true; if (extra) extra.hidden = true;
          $("#pils-sheet").classList.add("pricing");             // only the form while typing: it fits above the keyboard
          sub.textContent = `${tr("Nu")} ${eur(main.price)} ${NAMED[main.size] ? tr("voor een") : tr("voor")} ${sizeWord(main.size)}`;
          f.hidden = false; f.querySelector(".pf-price").focus();
          requestAnimationFrame(() => focusMap(p));
        } }));
      f.hidden = true;
    }
    sheet(head, hero, extra, tip, acts,
      ONLINE ? f : el("p", { class: "ps-none", text: tr("Prijzen toevoegen kan binnenkort.") }), mineLine(id), recent);
    requestAnimationFrame(() => focusMap(p));
    setTimeout(() => focusMap(p), 400);                     // again once a map move (shared link, search) has settled
    if (focusPrice && f) { if (!f.hidden) f.querySelector(".pf-price").focus(); else acts.querySelector(".ps-alt").click(); }
    if (ONLINE) {
      try {
        if (notesOn) loadNotes(id, tip, recent);
        const list = await api(`/pils_recent?place_id=eq.${encodeURIComponent(id)}&order=created_at.desc&limit=8`);
        if (main && sizeLine) {             // brand of the latest report that names one, instead of "25 cl" (user wish Dec 2026)
          const b = list.find((r) => r.brand && r.size === main.size && !r.happy_hour)?.brand;
          if (b) sizeLine.textContent = `${sizeWord(main.size)} · ${b}`;
        }
        if (list.length) {
          recent.append(el("summary", { text: tr("Laatste meldingen") }), ...list.map((r) => el("p", {
            text: [eur(r.price), sizeWord(r.size), r.happy_hour ? tr("happy hour") : null, r.brand,
              r.confirm ? tr("bevestigd") : null, ago(r.created_at)].filter(Boolean).join(" · ") })));
          recent.hidden = false;
        }
      } catch { /* sheet still works without the history */ }
    }
  }
  // notes (Dec 2026): the latest one as a quote under the price, older ones in a small list above "Laatste meldingen"
  async function loadNotes(id, tip, recent) {
    let list = [];
    try { list = await api(`/pils_notes?place_id=eq.${encodeURIComponent(id)}&order=created_at.desc&limit=10`); } catch { return; }
    if (!list.length) return;
    const by = (n) => (n.name ? "— " + n.name : "");                  // no date (user wish Dec 2026)
    tip.replaceChildren(el("blockquote", { class: "ps-tip" }, el("span", { text: `“${list[0].body}”` }), by(list[0]) ? el("small", { text: by(list[0]) }) : null));
    tip.hidden = false;
    const myNote = editOn ? myLast(id, "note") : null;
    if (myNote && list.some((n) => n.body === myNote.body)) {
      tip.append(el("div", { class: "ps-mine" }, el("span", { class: "pm-label", text: tr("Jouw notitie") }),
        removeBtn(myNote.key, () => afterRetract(id, tr("Je notitie is weggehaald.")))));
    }
    if (list.length > 1) {
      recent.before(el("div", { class: "ps-more-notes" }, el("h3", { text: tr("Meer notities") }),
        ...list.slice(1).map((n) => el("p", {}, el("span", { text: `“${n.body}”` }), by(n) ? el("small", { text: " " + by(n) }) : null))));
    }
  }
  // after a saved price: "Notitie achterlaten?" and then "Je naam erbij?" – both may be skipped (user wish Dec 2026)
  function askNote(id) {
    const p = places.get(id);
    const head = el("div", { class: "ps-head" },
      el("div", { class: "ps-name" }, el("h2", { class: "ps-title", text: p ? p.name : "" }),
        (() => {                                 // "€ 3,40 staat erop" + a pencil to fix a typo (user wish: no extra text)
          const my = editOn ? myLast(id, "report") : null;
          if (!my) return el("p", { class: "ps-sub", text: tr("Bedankt! Je prijs staat erop.") });
          return el("p", { class: "ps-sub ps-saved" }, el("span", { text: `${eur(my.price)} ${tr("staat erop")} ✓` }),
            iconBtn("edit", tr("Prijs aanpassen"), { class: "ps-ib sm", onclick: () => editMine(id, my) }));
        })()),
      el("div", { class: "ps-icons" }, iconBtn("close", tr("Sluiten"), { onclick: closeSheet })));
    const body = el("textarea", { class: "pf-note", maxlength: "140", rows: "3", enterkeyhint: "next",
      onkeydown: (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (!next.disabled) askName(); } },
      placeholder: "I got absolutely plastered here",                 // the user's own example text, same in both languages
      oninput: () => { count.textContent = `${body.value.length} / 140`; next.disabled = body.value.trim().length < 2; } });
    const count = el("p", { class: "pf-count", text: "0 / 140" });
    const msg = el("p", { class: "pf-msg", role: "status" });
    const next = el("button", { class: "ps-go", type: "button", text: tr("Verder"), disabled: true, onclick: () => askName() });
    sheet(head, el("div", { class: "pils-form" }, el("h3", { text: tr("Notitie achterlaten?") }), body, count,
      el("div", { class: "ps-acts" }, el("button", { class: "ps-alt", type: "button", text: tr("Nee, klaar"), onclick: closeSheet }), next), msg));
    function askName() {
      const name = el("input", { class: "pf-brand", type: "text", maxlength: "30", autocomplete: "nickname",
        placeholder: tr("Je naam of bijnaam"), value: store.get("pilsName", ""), enterkeyhint: "send",
        onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); send(true, go); } } });
      const send = async (withName, btn) => {
        if (btn.disabled) return;
        btn.disabled = true;
        const n = withName ? name.value.trim() : "";
        if (withName) store.set("pilsName", n);
        try {
          const key = editOn ? newKey() : null;
          await post("notes", { place_id: id, body: body.value.trim(), name: n || null, ...(key ? { edit_key: key } : {}) });
          if (key) keepMine([...mine(), { key, kind: "note", place: id, body: body.value.trim(), at: Date.now() }]);
          closeSheet();
          toast(tr("Bedankt voor je tip!"));
        } catch (e) { msg.textContent = tr(ERR[e.message] || ERR.net); btn.disabled = false; }
      };
      const go = el("button", { class: "ps-go", type: "button", text: tr("Plaatsen"), onclick: (e) => send(true, e.currentTarget) });
      sheet(head, el("div", { class: "pils-form" },
        el("blockquote", { class: "ps-tip" }, el("span", { text: `“${body.value.trim()}”` })),
        el("h3", { text: tr("Je naam erbij?") }), el("p", { class: "pf-hint", text: tr("Mag leeg blijven.") }), name,
        el("div", { class: "ps-acts" }, el("button", { class: "ps-alt", type: "button", text: tr("Anoniem"), onclick: (e) => send(false, e.currentTarget) }), go), msg));
      // focus within the same tap: iOS only keeps the keyboard up (and opens it) for a focus inside the user's gesture
      name.focus({ preventScroll: true });
    }
    body.focus({ preventScroll: true });
  }
  function form(id, main, preset = null) {          // preset: your own report, when you change it ("Aanpassen")
    let size = preset ? preset.size : main ? main.size : "vaasje";
    let hh = preset ? preset.hh : false;
    // Vaasje · Pint · Andere maat; the last one turns into a small field ("0,4 l") when tapped
    let other = !NAMED[size];
    const pick = () => {
      seg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.size === (other ? "other" : size))));
      otherBtn.hidden = other; otherField.hidden = !other;
      check();
    };
    const otherIn = el("input", { class: "pf-other-in", type: "text", inputmode: "decimal", maxlength: "5", placeholder: "0,4", autocomplete: "off",
      enterkeyhint: "next", "aria-label": tr("Maat in liter"), oninput: () => { size = parseSize(otherIn.value); check(); },
      onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); price.focus(); } } });
    const otherField = el("label", { class: "pf-other", hidden: true }, otherIn, el("span", { text: "l" }));
    const otherBtn = el("button", { type: "button", role: "radio", "data-size": "other", text: tr("Andere maat"),
      onclick: () => { other = true; size = parseSize(otherIn.value); pick(); otherIn.focus(); } });
    const seg = el("div", { class: "pf-seg", role: "radiogroup", "aria-label": tr("Maat") },
      ...Object.keys(NAMED).map((s) => el("button", { type: "button", role: "radio", "data-size": s, text: sizeName(s), title: `${NAMED[s]} cl`,
        onclick: () => { other = false; size = s; pick(); } })), otherBtn, otherField);
    if (other) otherIn.value = sizeName(size).replace(" l", "");
    seg.hidden = !sizesOn && !other;                       // until the database knows the sizes: vaasje only
    const check = () => { btn.disabled = valid() === null || !size; msg.textContent = ""; };
    const valid = () => { const v = Number(price.value.replace(/[€\s]/g, "").replace(",", ".")); return v >= 1 && v <= 15 ? v : null; };
    const price = el("input", { class: "pf-price", type: "text", inputmode: "decimal", "aria-label": tr("Prijs in euro"),
      autocomplete: "off", maxlength: "6", enterkeyhint: "done", oninput: () => check() });
    const hhBtn = el("button", { class: "pf-chip", type: "button", "aria-pressed": "false", text: tr("Happy hour"),
      onclick: () => { hh = !hh; hhBtn.setAttribute("aria-pressed", String(hh)); } });
    if (hh) hhBtn.setAttribute("aria-pressed", "true");
    const brand = el("input", { class: "pf-brand", type: "text", maxlength: "30", placeholder: tr("Merk, bijv. Heineken"), autocomplete: "off", enterkeyhint: "done", hidden: true });
    const brandBtn = el("button", { class: "pf-chip", type: "button", text: "+ " + tr("Merk"),
      onclick: () => { brandBtn.hidden = true; brand.hidden = false; brand.focus(); } });
    const msg = el("p", { class: "pf-msg", role: "status" });
    const btn = el("button", { class: "ps-go pf-save", type: "submit", text: tr("Opslaan"), disabled: true });
    if (preset) {
      price.value = preset.price.toFixed(2).replace(".", ",");
      btn.disabled = false;
      if (preset.brand) { brand.value = preset.brand; brand.hidden = false; brandBtn.hidden = true; }
    }
    pick();
    return el("form", { class: "pils-form", onsubmit: (e) => {
      e.preventDefault();
      const v = valid();
      if (!size) { msg.textContent = tr("Welke maat? Bijvoorbeeld 0,4 l."); otherIn.focus(); return; }
      if (v === null) { msg.textContent = tr(ERR.check); price.focus(); return; }
      submit(id, { size, price: Math.round(v * 100) / 100, happy_hour: hh, brand: brand.value.trim() || null }, btn, msg, preset ? preset.key : null);
    } },
      el("h3", { text: main || preset ? tr("Wat betaalde je?") : tr("Nog geen prijs. Wat kost een biertje hier?") }),
      seg, el("label", { class: "pf-field" }, el("span", { text: "€" }), price),
      el("div", { class: "pf-chips" }, hhBtn, brandBtn), brand, btn, msg);
  }
  async function submit(id, body, btn, msg, replaceKey = null) {
    if (btn.disabled) return;
    btn.disabled = true;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    const say = (t) => { if (msg) msg.textContent = t; else btn.textContent = t; };
    try {
      const key = editOn ? newKey() : null;
      if (replaceKey) await retract(replaceKey).catch(() => {});       // "Aanpassen": the old report goes, the new one comes
      await post("reports", { place_id: id, ...body, ...(key ? { edit_key: key } : {}) });
      if (key) keepMine([...mine(), { key, kind: "report", place: id, size: body.size, price: body.price,
        hh: !!body.happy_hour, brand: body.brand || null, at: Date.now() }]);
      tally(body.confirm ? "pils: prijs bevestigd" : "pils: prijs gemeld", body.confirm ? "Klopt nog" : "Bierprijs toegevoegd");
      cheers();
      say(tr(body.confirm ? "Bedankt, bevestigd" : "Bedankt, opgeslagen"));
      await refreshPlace(id).catch(() => {});
      feedAt = 0; await loadFeed();
      flashId = id;                                          // the café's price tag lights up for a moment
      drawMarkers(); if (mode === "list") drawList();
      const p = places.get(id);
      if (notesOn) askNote(id); else closeSheet();
      if (map && p && mode === "map") { map.setView([p.lat, p.lng], Math.max(map.getZoom(), 15)); if (notesOn) setTimeout(() => focusMap(p), 300); }
      if (!notesOn) toast(tr(body.confirm ? "Bedankt! Je hebt de prijs bevestigd." : "Bedankt! Je prijs staat op de kaart."));
      setTimeout(() => { flashId = null; drawMarkers(); }, 4000);
    } catch (e) {
      say(tr(ERR[e.message] || ERR.net));
      btn.disabled = false;
    }
  }

  // celebration after a saved price (user idea Dec 2026): the screen fills up with beer, foam on top, then it drains away.
  // Purely decorative (pointer-events: none), ~2.4 s; with reduced motion only "Proost!" fades in and out.
  function cheers() {
    const old = $("#beer-fill"); if (old) old.remove();
    const beer = el("div", { class: "bf-beer" }, el("div", { class: "bf-foam" }),
      ...Array.from({ length: 18 }, (_, i) => el("i", { style: `left:${(i * 37 + 7) % 100}%;animation-delay:${(i % 6) * 0.12 + 0.3}s;` +
        `--s:${4 + (i * 5) % 7}px;--d:${1.1 + (i % 4) * 0.25}s` })));
    const box = el("div", { id: "beer-fill", class: "beer-fill", "aria-hidden": "true" }, beer, el("b", { class: "bf-text", text: tr("Proost!") }));
    document.body.append(box);
    if (navigator.vibrate) { try { navigator.vibrate(30); } catch { /* not allowed */ } }
    setTimeout(() => box.remove(), 2600);
  }

  let toastTimer = null;
  function toast(text) {
    let t = $("#pils-toast");
    if (!t) { t = el("div", { id: "pils-toast", class: "pils-toast", role: "status" }); document.body.append(t); }
    t.textContent = text;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 3200);
  }
  // optional "where am I" button: only a blue dot on the map, nothing is stored or sent
  function locate(btn, zoom = 15, onFail = null) {
    if (!("geolocation" in navigator)) { if (onFail) onFail(); return; }
    if (btn) btn.setAttribute("aria-busy", "true");
    navigator.geolocation.getCurrentPosition((pos) => {
      if (btn) btn.removeAttribute("aria-busy");
      const ll = [pos.coords.latitude, pos.coords.longitude];
      if (meMarker) meMarker.remove();
      meMarker = L.circleMarker(ll, { radius: 7, color: "#fff", weight: 2.5, fillColor: "#2563eb", fillOpacity: 1, interactive: false }).addTo(map);
      map.flyTo(ll, Math.max(map.getZoom(), zoom), { duration: 0.8 });   // a jump of many zoom levels left a grey band
    }, () => { if (btn) btn.removeAttribute("aria-busy"); if (onFail) onFail(); },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
  }

  // ------------------------------------------------------------ add a café that is missing
  function setAddMode(on) {
    addMode = on;
    const note = $("#pils-note");
    note.replaceChildren();
    note.hidden = !on;
    note.style.marginBottom = "";
    if (!on) return;
    // you are often standing in the café: one tap jumps the map to where you are, then tap the spot (user idea Dec 2026)
    const failed = () => { me.hidden = true; text.textContent = tr("Locatie niet gevonden. Zoek de plek op de kaart en tik erop."); };
    const text = el("span", { text: tr("Tik op de kaart waar het café zit.") });
    const me = el("button", { type: "button", class: "pn-locate", onclick: () => locate(me, 18, failed) });
    me.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
    me.append(document.createTextNode(tr("Mijn locatie")));
    note.append(text, me);
    note.classList.add("pn-add");
    // float over the top of the map instead of pushing it down (moving the map left a grey band in the map layer)
    note.style.marginBottom = -note.offsetHeight + "px";
    // location already allowed earlier? then jump there straight away
    if (navigator.permissions && !meMarker) navigator.permissions.query({ name: "geolocation" })
      .then((st) => { if (st.state === "granted" && addMode) locate(me, 18, failed); }).catch(() => {});
    if (on && mode !== "map") setMode("map");
  }
  function pickSpot(ll) {
    if (!ONLINE) return;
    setAddMode(false);
    if (pickMarker) pickMarker.remove();
    pickMarker = L.circleMarker(ll, { radius: 9, color: "#b8432c", weight: 3, fillOpacity: 0.2 }).addTo(map);
    const name = el("input", { class: "pf-brand", type: "text", maxlength: "60", placeholder: tr("Naam van het café"), required: true,
      enterkeyhint: "done", autocomplete: "off" });
    const msg = el("p", { class: "pf-msg", role: "status" });
    const btn = el("button", { class: "pf-go", type: "submit", text: tr("Café toevoegen") });
    sheet(el("h2", { class: "ps-title", text: tr("Nieuw café") }),
      el("p", { class: "ps-sub", text: tr("Op de plek van de rode cirkel. Staat hij er al? Zoek eerst even op naam.") }),
      el("form", { class: "pils-form", onsubmit: async (e) => {
        e.preventDefault();
        const n = name.value.trim();
        if (n.length < 2) { name.focus(); return; }
        const id = "u-" + (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)),
          (b, i) => ([4, 6, 8, 10].includes(i) ? "-" : "") + b.toString(16).padStart(2, "0")).join(""));
        btn.disabled = true;
        try {
          await post("places", { id, name: n, lat: +ll.lat.toFixed(6), lng: +ll.lng.toFixed(6) });
          places.set(id, { id, name: n, lat: ll.lat, lng: ll.lng, user: true });
          if (pickMarker) { pickMarker.remove(); pickMarker = null; }
          drawMarkers(); openPlace(id);
        } catch (err) {
          msg.textContent = tr(err.message === "check" ? "Dat ligt buiten Amsterdam of de naam is te kort." : ERR[err.message] || ERR.net);
          btn.disabled = false;
        }
      } }, name, btn, msg));
    name.focus();
  }

  // ------------------------------------------------------------ toolbar
  // the magnifier next to Kaart/Top turns the whole row into a search field; Klaar clears it again (user choice, 23 Dec 2026)
  function findOpen(on) {
    const bar = document.querySelector(".pils-bar"), f = $("#pils-search");
    if (bar.classList.contains("finding") === on) return;
    bar.classList.toggle("finding", on);
    if (on) { f.focus({ preventScroll: true }); return; }          // inside the tap: iOS only opens the keyboard then
    f.blur(); f.value = "";
    if (query) { query = ""; drawMarkers(); }
  }
  function setMode(m) {
    mode = m; store.set("pilsMode3", m);
    document.querySelectorAll("#pils-mode button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.mode === m)));
    $("#pils-map").hidden = m !== "map";
    $("#pils-list").hidden = m !== "list";
    $("#pils-find").hidden = m !== "map";
    $("#pils-days").hidden = layer !== "quiz";
    if ($("#pils-en")) $("#pils-en").hidden = layer !== "quiz";
    $("#pils-mode").hidden = layer === "quiz";                 // Top is about beer prices only (user wish Jan 2027)
    if (m !== "map") findOpen(false);
    $("#pils-all-wrap").hidden = m !== "map" || layer === "quiz";                  // the top list has no search bar (user wish Dec 2026)
    if (m === "map" && map) requestAnimationFrame(() => map.invalidateSize());
    if (m === "list") { drawList(); loadFeed().then(() => mode === "list" && !query && drawList()); }
  }
  // the + in the header: pick a café (search by name) and add a price, or put a missing café on the map
  function openAdd() {
    if (!ONLINE) { sheet(el("h2", { class: "ps-title", text: tr("Prijs toevoegen") }),
      el("p", { class: "ps-none", text: tr("Prijzen toevoegen kan binnenkort.") })); return; }
    const results = el("div", { class: "pa-results" });
    const find = el("input", { class: "pf-brand", type: "search", placeholder: tr("Zoek café"), autocomplete: "off",
      enterkeyhint: "search", oninput: () => {
        const q = find.value.trim().toLowerCase();
        const hits = q.length < 2 ? [] : [...places.values()].filter((p) => p.name.toLowerCase().includes(q))
          .sort((a, b) => a.name.toLowerCase().indexOf(q) - b.name.toLowerCase().indexOf(q) || a.name.localeCompare(b.name, LOCALE)).slice(0, 12);
        results.replaceChildren(...hits.map((p) => cafeRow(p, () => openPlace(p.id, true))));
      } });
    sheet(el("h2", { class: "ps-title", text: tr("Prijs toevoegen") }),
      el("p", { class: "ps-sub", text: tr("Kies het café, of tik een café op de kaart aan.") }), find, results,
      el("button", { class: "ps-ok pa-new", type: "button", text: tr("Café staat er niet bij? Zet het op de kaart"),
        onclick: () => { closeSheet(); setAddMode(true); } }));
    find.focus();
  }
  let bound = false;
  function bind() {
    if (bound) return;
    bound = true;
    $("#pils-mode").addEventListener("click", (e) => { const m = e.target.closest("button")?.dataset.mode; if (m) setMode(m); });
    const all = $("#pils-all");
    all.checked = showAll;
    all.addEventListener("change", () => { showAll = all.checked; store.set("pilsAll", showAll); drawMarkers(); });
    $("#pils-find").addEventListener("click", () => { closeSheet(); findOpen(true); });
    $("#pils-find-done").addEventListener("click", () => findOpen(false));
    $("#pils-search").addEventListener("blur", (e) => setTimeout(() => { if (!e.target.value.trim() && document.activeElement !== e.target) findOpen(false); }, 200));
    // Enter in the café search: close the keyboard so the map with the hits is visible
    $("#pils-search").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); e.target.blur(); } });
    $("#pils-search").addEventListener("input", (e) => {
      query = e.target.value.trim();
      drawMarkers(); if (mode === "list") drawList();
      if (query && mode === "map") {
        const hits = (layer === "quiz" ? quizzes || [] : [...places.values()]).filter((p) => p.name.toLowerCase().includes(query.toLowerCase()));
        if (hits.length && hits.length < 40) map.fitBounds(hits.map((p) => [p.lat, p.lng]), { padding: [40, 40], maxZoom: 16 });
      }
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeSheet(); setAddMode(false); findOpen(false); } });
  }

  async function render() {
    $("#map-view").classList.remove("warming");
    bind();
    try { await load(); } catch (e) {
      console.error(e);
      $("#pils-note").hidden = false;
      $("#pils-note").classList.remove("pn-add");
      $("#pils-note").textContent = tr("Kon de prijzen niet laden. Probeer het later opnieuw.");
    }
    if (!map) initMap();
    setMode(mode);
    drawMarkers();
    if (mode === "list") drawList();
    requestAnimationFrame(() => map.invalidateSize());
    const shared = new URLSearchParams(location.search).get("cafe");      // a shared café link (?view=pils&cafe=<id>)
    if (shared) {
      const u = new URLSearchParams(location.search), quiz = u.get("laag") === "quiz"; u.delete("cafe"); u.delete("laag");
      try { history.replaceState(null, "", location.pathname + (u.toString() ? "?" + u : "") + location.hash); } catch { /* file:// */ }
      if (quiz) {
        setMode("map"); setLayer("quiz");
        const c = (await loadQuizzes().catch(() => [])).find((x) => x.id === shared);
        if (c) {
          const d = upcoming(c)[0]?.d, i = d ? Math.round((d - midnight(new Date())) / DAY) : QUIZ_DAYS;
          if (i < QUIZ_DAYS) { quizDay = i; drawMarkers(); }
          map.setView([c.lat, c.lng], 15); openQuiz(c, i < QUIZ_DAYS ? i : 0);
        }
        return;
      }
      const p = places.get(shared);
      if (p) { if (mode !== "map") setMode("map"); map.setView([p.lat, p.lng], 16); openPlace(shared); }
    }
  }

  // background warm-up (app.js preloadPils): cafés + prices, and the map style into the HTTP cache
  function preload() {
    const later = () => setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(warm, { timeout: 2000 }) : warm()), 800 + (window.splashLeft?.() || 0));
    load().then(() => (window.splashLeft?.() > 1200 ? warm() : later()), () => {});     // behind the opening screen, but only on phones quick enough to have most of it left: the work must never hold it up
    loadQuizzes().catch(() => {});
  }
  // the whole map is already drawn behind the scenes (invisible, real size), so the tab opens at once (user wish Jan 2027)
  function warm() {
    if (map || mode !== "map" || document.documentElement.dataset.view === "map") return;
    $("#map-view").classList.add("warming");
    try { initMap(); drawMarkers(); } catch (e) { console.warn(e); $("#map-view").classList.remove("warming"); }
  }
  window.PilsMap = { render, preload, add: () => { if (!$("#pils-sheet").hidden && addMode) return; setAddMode(false); openAdd(); } };
})();
