"use strict";
/* Mokumagenda – plain JS, no build step. Reads data/events.json. */

const TZ = "Europe/Amsterdam";

// ---------------------------------------------------------------- language (follows the phone: Dutch, else English; switch in the filter sheet)
// The site's own text is written in Dutch; t() looks up the English version. Event titles/descriptions stay as the venue wrote them.
const LANG = (() => {
  const q = new URLSearchParams(location.search).get("lang");
  if (q === "en" || q === "nl") { try { localStorage.setItem("agenda.lang", JSON.stringify(q)); } catch { /* private mode */ } return q; }
  try { const saved = JSON.parse(localStorage.getItem("agenda.lang")); if (saved === "en" || saved === "nl") return saved; } catch { /* private mode */ }
  return /^nl/i.test(navigator.language || "nl") ? "nl" : "en";   // no choice made yet: the phone's language (user wish Dec 2026)
})();
const EN = LANG === "en";
const LOCALE = EN ? "en-GB" : "nl-NL";
const EN_TEXT = {
  "Meer info": "More info",
  "Zet mokumagenda op je beginscherm": "Put mokumagenda on your home screen", "Tik op": "Tap", "Kies": "Choose",
  "Zie je die niet? Tik dan eerst op View More.": "Don't see it? Tap View More first.",
  "Hier kan dat niet. In Safari zie je hoe het moet.": "That's not possible here. Safari will show you how.",
  "Hier kan dat niet. In je browser zie je hoe het moet.": "That's not possible here. Your browser will show you how.",
  "Open in je browser": "Open in your browser", " in de adresbalk": " in the address bar",
  "Open in Safari": "Open in Safari", "Lukt het niet? Open in Safari": "Not working? Open in Safari",
  "Tik onderin op deze knop": "Tap this button at the bottom", "Tik rechtsonder op deze knop": "Tap this button at the bottom right",
  "Tik op het menu": "Tap the menu",
  "Niet nu": "Not now",
  // Pils (Dec 2026)
  "Nieuw in de app: een kaart met de prijs van een vaasje in heel Amsterdam. Weet jij er een? Zet hem erop.": "New in the app: a map with the price of a beer all over Amsterdam. Know one? Put it on the map.",
  "Naar de kaart": "Open the map", "Overslaan": "Skip", "Buurtcafé": "Local pub", "Bruin café": "Brown café", "Café op de hoek": "Corner bar", "Terug": "Back", "Volgende": "Next", "Aan de slag": "Let's go",
  "De kaart": "The map", "Elk prijskaartje is wat een vaasje daar kost.": "Each price tag is what a beer costs there.",
  "Nieuw": "New", "Laat zien": "Show me", "Tik op Pils": "Tap Pils", "Een kaart met de prijs van een vaasje in heel Amsterdam. Laten we de kaart samen vullen!": "A map with the price of a beer all over Amsterdam. Let's fill it in together!",
  "Tik op een prijs": "Tap a price", "Je ziet het café. Klopt de prijs nog? Eén tik.": "You see the café. Price still right? One tap.",
  "Weet jij een prijs?": "Know a price?", "Tik op een café, of op Plek toevoegen bovenin.": "Tap a café, or Add a place at the top.",
  "De goedkoopste op een rij": "The cheapest, in a row", "Kijk onder Top. Groen is goedkoop, rood is duur.": "Look under Top. Green is cheap, red is pricey.",
  "Nieuw: Pils": "New: Beer",
  "Wat kost een vaasje in jouw kroeg? Op de nieuwe Pils-kaart zie je waar het bier het goedkoopst is, en vul je zelf prijzen aan. Samen maken we hem compleet.": "What does a beer cost at your local? The new Beer map shows where it's cheapest in Amsterdam, and you can add prices yourself. Let's fill it in together.",
  "Bekijk Pils": "Open Beer",
  "Later": "Later",
  "laatst gemeld in": "last reported in",
  "misschien verouderd": "may be out of date",
  "oude prijs": "old price",
  "Bedankt! Je prijs staat op de kaart.": "Thanks! Your price is on the map.",
  "Bedankt! Je hebt de prijs bevestigd.": "Thanks! You confirmed the price.",
  "Waar ben ik?": "Where am I?",
  "Plek toevoegen": "Add a place",
  "Vaasje 25 cl · andere maten tellen naar verhouding": "Vaasje 25 cl · other sizes count by volume",
  "adres onbekend": "address unknown",
  "Kaart van de Pils-tab:": "Map in the Beer tab:",
  "OpenStreetMap-bijdragers": "OpenStreetMap contributors",
  "Cafés: OpenStreetMap; prijzen: bezoekers van deze site.": "Bars: OpenStreetMap; prices: visitors of this site.",
  "Top": "Top",
  "Goedkoop bier vind je hier": "Cheap beer here",
  "Net gemeld": "Just reported",
  "Verder": "More",
  "Nog niets op het bord.": "Nothing on the board yet.",
  "Tik op + en zet de eerste prijs erop.": "Tap + and put the first price up.",
  "geleden": "ago",
  "goedkoop": "cheap",
  "duur": "dear",
  "Goedkoopste pils": "Cheapest beer",
  "Nog geen prijzen. Tik op + om de eerste toe te voegen.": "No prices yet. Tap + to add the first one.",
  "Kies het café, of tik een café op de kaart aan.": "Pick the bar, or tap one on the map.",
  "Café staat er niet bij? Zet het op de kaart": "Bar not listed? Put it on the map",
  "Pils": "Beer",
  "Bierprijs": "Beer price", "Pubquiz": "Pub quiz",
  "Wat staat er op de kaart": "What the map shows", "Alleen Engels": "English only", 
  "quiz": "quiz", "quizzen": "quizzes", "Zoek quizcafé": "Find a quiz bar", "elke week": "every week", "om de week": "every other week",
  "1e": "1st", "2e": "2nd", "3e": "3rd", "4e": "4th", "laatste": "last", "en": "and", "van de maand": "of the month", "per team": "per team",
  "vanavond": "tonight", "vandaag": "today", "morgen": "tomorrow", "Begintijd staat niet op de site": "The site gives no starting time",
  "Kijk op de site welke week": "Check the site for which week", "Info en aanmelden": "Info and sign-up", 
  
  "Kon de quizzen niet laden. Probeer het later opnieuw.": "Could not load the quizzes. Try again later.",
  "Vaasje": "Vaasje",
  "Pint": "Pint", "Andere maat": "Other size", "Maat in liter": "Size in litres", "voor": "for",
  "Welke maat? Bijvoorbeeld 0,4 l.": "Which size? For example 0,4 l.",
  "Per liter": "Per litre",
  "In de buurt": "Nearby",
  "+ Café": "+ Bar",
  "Zoek café": "Search bar",
  "Je locatie blijft op je telefoon": "Your location stays on your phone",
  "Sorteer op": "Sort by",
  "gisteren": "yesterday",
  "1 melding": "1 report",
  "meldingen": "reports",
  "laatst": "last",
  "Prijs klopt niet": "Wrong price", "Klopt niet?": "Wrong price?", "Bedankt! We kijken ernaar.": "Thanks! We'll check it.", "Doorgegeven": "Reported",
  "Klopt nog": "Still right", "Alle cafés": "All cafés", "Meer notities": "More notes", "Jouw prijs": "Your price", "Mijn locatie": "My location", "Locatie niet gevonden. Zoek de plek op de kaart en tik erop.": "Location not found. Find the spot on the map and tap it.", "Aanpassen": "Change", "Weghalen": "Remove", "Weghalen?": "Remove?", "staat erop": "is on the map", "Prijs aanpassen": "Change price",
  "Je melding is weggehaald.": "Your report has been removed.", "Je notitie is weggehaald.": "Your note has been removed.",
  "Jouw notitie": "Your note", "Pas je melding aan": "Change your report",
  "Kon niet weghalen. Probeer het opnieuw.": "Couldn't remove it. Please try again.", "Proost!": "Cheers!", "Bedankt! Je prijs staat erop.": "Thanks! Your price is on the map.",
  "Verder": "Next",
  "Notitie achterlaten?": "Leave a note?", "Nee, klaar": "No, done", "Je naam of bijnaam": "Your name or nickname",
  "Bedankt voor je tip!": "Thanks for the tip!", "Plaatsen": "Post", "Je naam erbij?": "Add your name?", "Mag leeg blijven.": "Optional.",
  "Anoniem": "Anonymous", "Links kunnen niet in een notitie.": "Links can't go in a note.", "Andere prijs": "Different price", "Nu": "Now", "voor een": "for a", "Wat betaalde je?": "What did you pay?",
  "Opslaan": "Save", "Merk": "Brand", "Merk, bijv. Heineken": "Brand, e.g. Heineken",
  "Happy hour": "Happy hour",
  "Toegevoegd door een bezoeker": "Added by a visitor",
  "Route": "Directions",
  "Nog geen prijs. Wat kost een biertje hier?": "No price yet. Do you know what a beer costs here?",
  "Prijzen toevoegen kan binnenkort.": "Adding prices is coming soon.",
  "Laatste meldingen": "Latest reports",
  "happy hour": "happy hour",
  "bevestigd": "confirmed",
  "Maat": "Size",
  "Prijs in euro": "Price in euros",
  "Merk (optioneel)": "Brand (optional)",
  "Wat kost het hier?": "What does it cost here?",
  "Happy hour-prijs": "Happy hour price",
  "Prijs toevoegen": "Add price",
  "Bedankt, bevestigd": "Thanks, confirmed",
  "Bedankt, opgeslagen": "Thanks, saved",
  "Even rustig aan: te veel meldingen vanaf dit netwerk. Probeer het over een uur nog eens.": "Easy now: too many reports from this network. Try again in an hour.",
  "Deze prijs heb je net al gemeld.": "You just reported this price.",
  "Die prijs kan niet kloppen (tussen € 1 en € 15).": "That price can't be right (between € 1 and € 15).",
  "Opslaan lukte niet. Probeer het later opnieuw.": "Couldn't save. Please try again later.",
  "Tik op de kaart waar het café zit.": "Tap the map where the bar is.",
  "Naam van het café": "Name of the bar",
  "Café toevoegen": "Add bar",
  "Nieuw café": "New bar",
  "Op de plek van de rode cirkel. Staat hij er al? Zoek eerst even op naam.": "At the red circle. Already on the map? Search by name first.",
  "Dat ligt buiten Amsterdam of de naam is te kort.": "That's outside Amsterdam or the name is too short.",
  "Locatie niet beschikbaar": "Location unavailable",
  "Locatie geweigerd": "Location denied",
  "Kon de prijzen niet laden. Probeer het later opnieuw.": "Couldn't load the prices. Please try again later.",
  "Goedkoopst per liter": "Cheapest per litre",
  "Goedkoopste vaasje": "Cheapest beer",
  "Geen café gevonden.": "No bar found.",
  "Nog geen prijzen hier. Tik op een café op de kaart en voeg de eerste toe.": "No prices here yet. Tap a bar on the map and add the first one.",
  "Nog geen prijzen.": "No prices yet.",
  "nog geen prijs": "no price yet",
  "Muziek": "Music", "Theater": "Theatre", "Eten": "Food", "Overig": "Other",
  "Uitverkocht": "Sold out", "Afgelast": "Cancelled", "Verplaatst": "Moved",
  "Vandaag": "Today", "Morgen": "Tomorrow", "vandaag": "today",
  "Tijd onbekend": "Time unknown", "Tijd nog onbekend": "Time not known yet",
  "Niemand thuis": "Nobody home", "Niet altijd nodig": "Not always needed",
  "Geen events gevonden met deze filters.": "No events match these filters.",
  "Agenda": "What's on",
  "Kaart": "Map", "Lijst": "List",
  "Wat mis je?": "What's missing?", "Ik mis een event of plek": "I'm missing an event or venue", "Een feest, café, theater…": "A party, bar, theatre…",
  "Ik mis een functie": "I'm missing a feature", "Iets wat de app nog niet kan": "Something the app can't do yet", "Algemene feedback": "General feedback", "Al het andere": "Anything else",
  "Welk event of welke plek?": "Which event or venue?", "Wat zou je willen kunnen?": "What would you like to be able to do?", "Wat wil je kwijt?": "What would you like to tell us?",
  "(mag leeg)": "(optional)", "Versturen": "Send", "Versturen…": "Sending…", "Bedankt!": "Thank you!", "Je bericht is binnen.": "I got your message.", "Nog iets sturen": "Send something else",
  "Versturen lukte niet. Probeer het nog eens.": "Sending failed. Please try again.", "Je hebt al veel gestuurd. Probeer het later nog eens.": "You've sent a lot already. Please try again later.",
  "Plekken": "Venues",
  "Toon op de kaart": "Show on the map", "Kon de agenda niet laden.": "Couldn't load the agenda.",
  "Kon de kaart niet laden. Probeer het later opnieuw.": "Couldn't load the map. Please try again later.",
  "uitgeschakeld": "disabled", "nooit": "never", "Filters": "Filters", 
  "Klaar": "Done",
  "Loopt nu": "Running now", "Spring naar dag": "Jump to day", "Clubs": "Clubs", "Geen clubavonden gevonden.": "No club nights found.",
  "Vorige dag": "Previous day", "Volgende dag": "Next day", "Kies dag": "Pick a day", "Periode op de kaart": "Period on the map",
  "Dag": "Day", "Toon mijn locatie (wordt niet opgeslagen)": "Show my location (not stored)", "◎ Mijn locatie": "◎ My location",
  "⤢ Pas kaart aan": "⤢ Fit map", "Kaart laden…": "Loading map…", "Sluiten": "Close", "Alle events hier →": "All events here →",
  "Weergave": "View", "Wis alles": "Clear all", "Alles": "All", "Wat": "What",
  "Categorie": "Category", 
  "Alle plekken": "All venues",
  "Niets": "None", "Alleen ★": "Only ★", "Beeld": "Images", "Compact": "Compact", "Programma": "Programme", "Toon events": "Show events",
  "Taal": "Language", "Kleur": "Colour", "Licht": "Light", "Donker": "Dark", "📅 Abonneer in je agenda (iCal)": "📅 Subscribe in your calendar (iCal)", "Installeer app": "Install app",
  "dit apparaat telt niet mee": "this device isn't counted", "Bijgewerkt": "Updated", "Events": "Events", "Delen": "Share",
  "Als app op je telefoon:": "As an app on your phone:", "deel-knop": "share button", "Zet op beginscherm": "Add to Home Screen",
  "App installeren": "Install app",
  // map
  "Niet beschikbaar": "Not available", "Zoeken…": "Locating…", "Jij bent hier": "You are here", "Geen toegang": "No access",
  "loopt": "running", "vaste prik": "weekly", "Geen events met deze filters.": "No events with these filters.",
  "Kon locaties niet laden.": "Couldn't load the venues.", "Niet op de kaart: ": "Not on the map: ",
};
const tr = (nl) => (EN && EN_TEXT[nl] !== undefined ? EN_TEXT[nl] : nl);
const DAY_ABBR_EN = { ma: "Mon", di: "Tue", wo: "Wed", do: "Thu", vr: "Fri", za: "Sat", zo: "Sun" };
// subtitles/prices written by our own scrapers ("Elke wo, do 12:00–14:00 · …", "gratis") read in English too
function localText(s) {
  if (!EN || !s) return s;
  return s.replace(/^Elke ([a-z, –-]+?)(?=\s+\d|\s*·|$)/, (_, d) => "Every " + d.replace(/\b(ma|di|wo|do|vr|za|zo)\b/g, (x) => DAY_ABBR_EN[x]))
    .replace(/^gratis$/i, "free").replace(/\(gratis\/donatie\)/, "(free/donation)").replace(/^donatie$/i, "donation")
    .replace(/^gratis \(donatie\)$/i, "free (donation)").replace(/^vanaf /i, "from ");
}

const CATS = { film: "Film", music: tr("Muziek"), club: "Club", talk: "Talk", theatre: tr("Theater"), comedy: "Comedy", jazz: "Jazz", food: tr("Eten"), other: tr("Overig") };
const STATUS = { sold_out: tr("Uitverkocht"), cancelled: tr("Afgelast"), moved: tr("Verplaatst") };

// ---------------------------------------------------------------- storage (never trust it)
const store = {
  get(key, fallback) {
    try { const v = localStorage.getItem("agenda." + key); return v ? JSON.parse(v) : fallback; }
    catch { return fallback; }
  },
  set(key, value) { try { localStorage.setItem("agenda." + key, JSON.stringify(value)); } catch { /* private mode */ } },
};

const URL_VIEWS = { lijst: "list", clubs: "club", week: "list", pils: "map", kaart: "map", feedback: "feedback", bewaard: "list" };   // "map" = the Pils view (kaart: old links); bewaard and week: old tabs, now simply the list
const urlParams = new URLSearchParams(location.search);

const state = {
  events: [],
  view: URL_VIEWS[urlParams.get("view")] || (["saved", "week"].includes(store.get("view", "list")) ? "list" : store.get("view", "list")),
  cats: new Set(store.get("cats", []).filter((c) => c !== "club")),          // empty = all categories
  night: null,                                   // Clubs: the chosen night ("2027-01-15"); null = the first one
};

// ---------------------------------------------------------------- date helpers (all in Amsterdam time)
const fmtKey = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const fmtTime = new Intl.DateTimeFormat(LOCALE, { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const fmtDay = new Intl.DateTimeFormat(LOCALE, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
const fmtShort = new Intl.DateTimeFormat(LOCALE, { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
const fmtWeekday = new Intl.DateTimeFormat(LOCALE, { timeZone: "UTC", weekday: "short" });
const fmtStamp = new Intl.DateTimeFormat(LOCALE, { timeZone: TZ, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const dayKey = (d) => fmtKey.format(d);                       // "2026-11-23"
const keyToDate = (k) => new Date(k + "T12:00:00Z");           // noon UTC: safe for weekday/format
const addDays = (k, n) => { const d = keyToDate(k); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const weekday = (k) => (keyToDate(k).getUTCDay() + 6) % 7;     // 0 = maandag
const mondayOf = (k) => addDays(k, -weekday(k));

function todayKey() { return dayKey(new Date()); }

function relLabel(k) {
  const t = todayKey();
  if (k === t) return tr("Vandaag");
  if (k === addDays(t, 1)) return tr("Morgen");
  return "";
}

// ---------------------------------------------------------------- filtering

// Started more than 2 hours ago (and not still running per its end time) → no longer shown.
const PAST_MS = 2 * 3600e3;
function isOver(ev) {
  if (ev.kind === "series" || ev.all_day) return false;
  const now = Date.now();
  if (ev._start >= now - PAST_MS) return false;
  return !(ev.end && new Date(ev.end) > now);
}

function matches(ev) {
  if (isOver(ev)) return false;
  if (state.cats.size && !state.cats.has(ev.category)) return false;
  return true;
}

// ---------------------------------------------------------------- rendering
const $ = (sel) => document.querySelector(sel);
const tpl = $("#event-tpl");

// ---------------------------------------------------------------- motion (user wish Jan 2027: short, calm, and it shows where things go)
const calm = !matchMedia("(prefers-reduced-motion: reduce)").matches;       // false = nothing moves
const EASE = "cubic-bezier(.2, .8, .3, 1)";
const fadeIn = (n, ms = 240) => { if (calm && n.isConnected) n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms, easing: "ease-out" }); };
// the coloured block behind the chosen day slides to the next one (Clubs and Pubquiz)
function glide(strip, on) {
  let thumb = strip.querySelector(".day-thumb");
  if (!thumb) { thumb = document.createElement("i"); thumb.className = "day-thumb"; thumb.setAttribute("aria-hidden", "true"); strip.append(thumb); }
  thumb.hidden = !on;
  if (!on) { strip.dataset.x = ""; return; }
  const from = strip.dataset.x, x = on.offsetLeft;
  thumb.style.transform = `translateX(${x}px)`; thumb.style.top = on.offsetTop + "px"; thumb.style.width = on.offsetWidth + "px"; thumb.style.height = on.offsetHeight + "px";
  strip.dataset.x = x;
  const moves = calm && from && +from !== x && strip.offsetWidth;
  if (moves) {
    thumb.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${x}px)` }], { duration: 300, easing: EASE });
    const ink = getComputedStyle(strip).color, old = [...strip.querySelectorAll("button")].find((b) => b.offsetLeft === +from);
    on.animate([{ color: ink }, { color: "#fff" }], { duration: 200 });
    old?.animate([{ color: "#fff" }, { color: ink }], { duration: 200 });
  }
  if (x < strip.scrollLeft || x + on.offsetWidth > strip.scrollLeft + strip.clientWidth) strip.scrollTo({ left: x - 16, behavior: moves ? "smooth" : "auto" });
}
// a filter: what goes fades out, what stays slides to its new place
function moveList(change) {
  const list = $("#list"), seen = () => [...list.querySelectorAll(".ev, .day > h2, .untimed, #series")].filter((n) => { const r = n.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; });
  const key = (n) => n._ev || (n.id === "series" ? n.id : n.className + n.parentNode.id);
  if (!calm || state.view !== "list") { change(); return; }
  const old = new Map(seen().map((n) => [key(n), n.getBoundingClientRect().top]));
  for (const n of seen()) if (n._ev && !matches(n._ev)) n.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 110, fill: "forwards" });
  clearTimeout(moveList.t);
  moveList.t = setTimeout(() => {
    change();
    for (const n of seen()) {
      const was = old.get(key(n)), d = was === undefined ? null : was - n.getBoundingClientRect().top;
      if (d === null) n.animate([{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], { duration: 240, easing: EASE });
      else if (Math.abs(d) > 1) n.animate([{ transform: `translateY(${d}px)` }, { transform: "none" }], { duration: 280, easing: EASE });
    }
  }, 110);
}

function eventNode(ev) {
  const node = tpl.content.firstElementChild.cloneNode(true);
  node._ev = ev;
  node.dataset.cat = ev.category;
  const time = node.querySelector(".ev-time");
  time.textContent = ev.all_day ? "–" : fmtTime.format(ev._start);
  if (ev.all_day) time.title = tr("Tijd onbekend");
  time.dateTime = ev.start;
  const a = node.querySelector(".ev-title");
  a.textContent = ev.title;
  a.href = ev.url; a.dataset.toVenue = ev.venue;
  node.querySelector(".ev-venue").textContent = ev.venue;
  node.querySelector(".ev-cat").textContent = CATS[ev.category] || ev.category;
  const st = node.querySelector(".ev-status");
  st.textContent = STATUS[ev.status] || "";
  st.className = "ev-status " + (ev.status || "");
  const price = ev.free && !/gratis|free|donat/i.test(ev.price || "") ? (ev.price ? `${ev.price} (gratis/donatie)` : "gratis") : ev.price;
  node.querySelector(".ev-sub").textContent = [ev.subtitle, price].filter(Boolean).map(localText).join(" · ");
  if (ev.status === "cancelled") node.classList.add("dim");
  shareButton(node.querySelector(".share"), ev);
  const img = node.querySelector(".ev-img");
  if (ev.image) { img.src = ev.image; img.hidden = false; img.onload = () => fadeIn(img); img.onerror = () => { img.hidden = true; node.classList.add("no-img"); }; }
  else node.classList.add("no-img");
  return node;
}

// Share button: the phone's own share sheet with just the event link;
// browsers without one (most desktops) open WhatsApp with the link.
function shareButton(btn, ev) {
  if (!btn) return;
  btn.hidden = !ev.url;
  btn.dataset.url = ev.url || "";
  btn.dataset.title = ev.title;
  btn.setAttribute("aria-label", `${tr("Delen")}: “${ev.title}”`);
}
async function shareEvent(btn) {
  const url = btn.dataset.url;
  if (navigator.share) {
    try { await navigator.share({ url }); tally("delen: event", "Event gedeeld"); } catch (_) { /* cancelled */ }
  } else {
    tally("delen: event", "Event gedeeld");
    window.open("https://wa.me/?text=" + encodeURIComponent(url), "_blank", "noopener");
  }
}

function seriesCard(ev, text, label) {
  const a = document.createElement("a");
  a.className = "series-card";
  a.href = ev.url; a.target = "_blank"; a.rel = "noopener"; a.dataset.toVenue = ev.venue;
  a.dataset.cat = ev.category;
  if (label) {
    const l = document.createElement("span");
    l.className = "when";
    l.textContent = label;
    a.append(l);
  }
  const strong = document.createElement("strong");
  strong.textContent = ev.title;
  const small = document.createElement("small");
  small.textContent = text;
  a.append(strong, small);
  return a;
}

function renderSeries() {
  const t = todayKey();
  const running = state.events.filter((e) => e.kind === "series" && matches(e)
    && e._day <= addDays(t, 14) && (e._endDay || e._day) >= t);
  const box = $("#series-list");
  box.replaceChildren();
  $("#series").hidden = running.length === 0;
  $("#series-count").textContent = running.length ? `${running.length} ${EN ? "series" : running.length === 1 ? "reeks" : "reeksen"}` : "";
  for (const ev of running) {
    const until = ev._endDay ? (EN ? "until " : "t/m ") + fmtShort.format(keyToDate(ev._endDay)) : "";
    const from = ev._day > t ? (EN ? "from " : "vanaf ") + fmtShort.format(keyToDate(ev._day)) + " " : "";
    box.append(seriesCard(ev, `${ev.venue} · ${from}${until}`));
  }
  $("#weekly").hidden = true;   // weekly items are now regular events per day (see expandWeekly)
}

const DAY_NAMES = ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag", "Zaterdag", "Zondag"];

function renderWeekly(weekly) {
  const box = $("#weekly-list");
  box.replaceChildren();
  $("#weekly").hidden = weekly.length === 0;
  $("#weekly-count").textContent = weekly.length ? `${weekly.length} × per week` : "";
  const byDay = DAY_NAMES.map(() => []);
  for (const ev of weekly) {
    const w = parseWeekly(ev);
    for (const d of w.days) byDay[d].push({ ev, ...w });
  }
  const today = weekday(todayKey());
  byDay.forEach((items, d) => {
    if (!items.length) return;
    items.sort((a, b) => a.time.localeCompare(b.time) || a.ev.title.localeCompare(b.ev.title, "nl"));
    const group = document.createElement("div");
    group.className = "wk-day" + (d === today ? " today" : "");
    const h = document.createElement("h3");
    h.textContent = DAY_NAMES[d] + (d === today ? " · vandaag" : "");
    group.append(h);
    for (const { ev, time, rest } of items) {
      const row = document.createElement("a");
      row.className = "wk-row";
      row.href = ev.url; row.target = "_blank"; row.rel = "noopener";
      row.dataset.cat = ev.category;
      const t = document.createElement("b"); t.textContent = time;
      const body = document.createElement("span");
      const title = document.createElement("span"); title.className = "wk-title"; title.textContent = ev.title;
      const meta = document.createElement("small"); meta.textContent = [ev.venue, rest].filter(Boolean).join(" · ");
      body.append(title, meta);
      row.append(t, body);
      group.append(row);
    }
    box.append(group);
  });
}

const WEEKLY_DAYS_AHEAD = 42;
function expandWeekly(ev) {
  const w = parseWeekly(ev);
  const m = /^(\d{1,2}):(\d{2})(?:[–-](\d{1,2}):(\d{2}))?/.exec(w.time || "");
  const out = [], t = todayKey();
  for (let i = 0; i < WEEKLY_DAYS_AHEAD; i++) {
    const k = addDays(t, i);
    if (!w.days.includes(weekday(k))) continue;
    // local time on that day: build an ISO string with the Amsterdam offset of that date
    const start = m ? amsDate(k, +m[1], +m[2]) : amsDate(k, 0, 0);
    const end = m && m[3] ? amsDate(k, +m[3], +m[4]) : null;
    out.push({ ...ev, id: `${ev.id}@${k}`, kind: "event", weekly: true, all_day: !m,
      start: start.toISOString(), end: end ? end.toISOString() : null,
      _start: start, _day: k, _endDay: null });
  }
  return out;
}
// Date for local Amsterdam wall-clock time hh:mm on day k (CET +1 / CEST +2, taken from that day's noon)
function amsDate(k, h, mi) {
  const offset = Number(fmtTime.format(new Date(`${k}T12:00:00Z`)).split(":")[0]) - 12;
  const [y, mo, d] = k.split("-").map(Number);
  return new Date(Date.UTC(y, mo - 1, d, h - offset, mi));
}

// "Elke wo, do, vr, za 12:00–14:00 · Café Gilde" → label "wo–za 12:00–14:00", rest "Café Gilde", firstDay 2
const DAYS = ["ma", "di", "wo", "do", "vr", "za", "zo"];
function parseWeekly(ev) {
  const m = /^Elke ([a-z, ]+?)\s+(\d{1,2}:\d{2}(?:[–-]\d{1,2}:\d{2})?)\s*(?:·\s*(.*))?$/.exec(ev.subtitle || "");
  if (!m) {
    const t = fmtTime.format(ev._start);
    return { days: [weekday(ev._day)], firstDay: weekday(ev._day), time: t, label: `${DAYS[weekday(ev._day)]} ${t}`, rest: ev.subtitle || "" };
  }
  const days = m[1].split(/,\s*/).map((d) => DAYS.indexOf(d.trim())).filter((d) => d >= 0).sort((a, b) => a - b);
  // compress consecutive days: [0,1,2,3,4,5] → "ma–za"; [4,5] → "vr, za"
  const parts = [];
  for (let i = 0; i < days.length; ) {
    let j = i;
    while (j + 1 < days.length && days[j + 1] === days[j] + 1) j++;
    parts.push(j - i >= 2 ? `${DAYS[days[i]]}–${DAYS[days[j]]}` : days.slice(i, j + 1).map((d) => DAYS[d]).join(", "));
    i = j + 1;
  }
  return { days, firstDay: days[0] ?? 7, time: m[2], label: `${parts.join(", ")} ${m[2]}`, rest: m[3] || "" };
}

// nothing to show: the house of the icon with both lights out (user wish Jan 2027)
const nobodyHome = (text) => `<div class="nobody"><svg width="104" viewBox="64 82 384 348" aria-hidden="true"><path d="M84 410V206l86-104 86 104 86-104 86 104v204h-84V300l-88 96-88-96v110z"/><path class="dark" d="M146 186h48v56h-48zM318 186h48v56h-48z"/></svg><b>${tr("Niemand thuis")}</b><span>${tr(text)}</span></div>`;

function renderList() {
  const list = $("#list");
  const series = $("#series");
  $("#clubs").after(series);  // its own place (empty list); out of #list before that is emptied
  const days = new Map();
  for (const ev of state.events) {
    if ((ev.kind !== "event" && ev.kind !== undefined) || !matches(ev)) continue;
    if (ev.category === "club") continue;                     // club nights have their own tab (user wish Jan 2027)
    if ((ev.kind === "series" ? (ev._endDay || ev._day) : ev._day) < todayKey()) continue;   // the list starts today
    if (!days.has(ev._day)) days.set(ev._day, []);
    days.get(ev._day).push(ev);
  }
  const frag = document.createDocumentFragment();
  let count = 0;
  for (const [k, evs] of days) {
    const sec = document.createElement("section");
    sec.className = "day";
    sec.id = "d-" + k;
    const h = document.createElement("h2");
    const rel = relLabel(k);
    if (rel) { const r = document.createElement("span"); r.className = "rel"; r.textContent = rel; h.append(r); }
    const label = document.createElement("span");
    label.textContent = fmtDay.format(keyToDate(k));
    const n = document.createElement("span");
    n.className = "n"; n.textContent = evs.length;
    h.append(label, n);
    sec.append(h);
    let untimedShown = false;
    for (const ev of evs) {
      if (ev.all_day && !untimedShown && evs.some((e) => !e.all_day)) {
        const sub = document.createElement("h3");
        sub.className = "untimed"; sub.textContent = tr("Tijd nog onbekend");
        sec.append(sub);
        untimedShown = true;
      }
      sec.append(eventNode(ev));
    }
    frag.append(sec);
    count += evs.length;
  }
  list.replaceChildren(frag);
  if (list.firstElementChild) list.firstElementChild.after(series);   // "Loopt nu" under the first day (user wish Dec 2026)
  renderDayStrip([...days.keys()]);
  if (!count) list.innerHTML = nobodyHome("Geen events gevonden met deze filters.");
  $("#summary").textContent = `${count} event${count === 1 ? "" : "s"}`;
}

function renderDayStrip(keys) {
  const strip = $("#daystrip");
  strip.replaceChildren();
  const t = todayKey();
  for (const k of keys.slice(0, 42)) {
    const b = document.createElement("button");
    const d = keyToDate(k);
    b.innerHTML = `<small>${k === t ? tr("vandaag") : fmtWeekday.format(d)}</small><b>${d.getUTCDate()}</b>`;
    b.addEventListener("click", () => {
      const sec = document.getElementById("d-" + k);
      if (!sec) return;
      const top = sec.getBoundingClientRect().top + window.scrollY - document.querySelector(".top").offsetHeight - strip.offsetHeight - $("#cats").offsetHeight + 4;
      showCats(800);                                   // the filters stay in view, the day lands right under them (user wish)
      window.scrollTo({ top, behavior: "smooth" });
    });
    strip.append(b);
  }
}

// ---------------------------------------------------------------- Clubs (tab 2, replaced Week in Jan 2027; mockup B: a wall of posters per night)
// A night runs until 6 in the morning: a party that starts at 01:00 on Saturday belongs to Friday night.
const NIGHT_MS = 6 * 3600e3;
const nightOf = (d) => dayKey(new Date(d - NIGHT_MS));
function clubNights() {
  const now = Date.now(), tonight = nightOf(now), nights = new Map();
  for (const ev of state.events) {
    if (ev.category !== "club" || (ev.kind && ev.kind !== "event")) continue;
    let k = ev.all_day ? ev._day : nightOf(ev._start);
    const end = ev.end && !ev.all_day ? new Date(ev.end).getTime() : amsDate(addDays(k, 1), 5, 0).getTime();    // no end known: until 5
    if (end < now) continue;
    if (k < tonight) k = tonight;                                       // a 48-hour party that is still going
    if (!nights.has(k)) nights.set(k, []);
    nights.get(k).push(ev);
  }
  for (const evs of nights.values()) evs.sort((x, y) => x.all_day - y.all_day || x._start - y._start || x.venue.localeCompare(y.venue));
  return nights;
}
const posters = new Map();                  // event → its card: pictures that were loaded once stay ready
function posterNode(ev) {
  if (!posters.has(ev)) posters.set(ev, makePoster(ev));
  return posters.get(ev);
}
// fetch the posters of the next nights in the background, so they are there when the tab opens or another day is tapped (user wish Jan 2027)
function preloadClubs(from = 0, n = 3) {
  if (navigator.connection?.saveData) return;
  const nights = clubNights(), keys = [...nights.keys()].sort();
  for (const k of keys.slice(from, from + n)) for (const ev of nights.get(k)) if (ev.poster) posterNode(ev);
}
// no poster: a tile in the club's own colour with the name of the night (user choice F, Jan 2027). All dark enough for white letters.
const TILE = ["#2448c8", "#c2410c", "#0b7a4b", "#7a2fc0", "#b91c3c", "#0e7490", "#8a5a00", "#a8156b"];
const TILE_OF = { Shelter: 0, Lofi: 1, Doka: 2, Thuishaven: 3, OT301: 4, "Warehouse Elementenstraat": 5, Nachbar: 6, "Café 40": 7 };     // the clubs that often have none: never the same colour
const tileColor = (venue) => TILE[TILE_OF[venue] ?? [...venue].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % TILE.length];
// ---------------------------------------------------------------- the poster view (user choice A, Jan 2027): a poster grows to the full screen
const ICON = { x: "M6 6l12 12M18 6L6 18", time: "M12 3.500a8.500 8.500 0 100 17 8.500 8.500 0 000-17zM12 7.500V12l3 2", pin: "M12 21s7-6.200 7-11.300a7 7 0 10-14 0C5 14.800 12 21 12 21zM12 7.200a2.500 2.500 0 100 5 2.500 2.500 0 000-5z",
  ticket: "M4 7h16v3.500a1.500 1.500 0 000 3V17H4v-3.500a1.500 1.500 0 000-3z" };
const icon = (k) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS(s.namespaceURI, "path"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", ICON[k]); s.append(p); return s; };
const fmtNight = new Intl.DateTimeFormat(LOCALE, { timeZone: "Europe/Amsterdam", weekday: "short", day: "numeric", month: "long" });
let closePoster = null;
function openPoster(ev, from) {
  if (closePoster) return;
  const mk = (tag, cls, text) => { const n = document.createElement(tag); n.className = cls; if (text) n.textContent = text; return n; };
  const view = mk("div", "pv clubs"), under = mk("div", "pv-bg"), scroll = mk("div", "pv-scroll"), art = mk("div", "pv-art"), big = mk("div", "pv-pic"), txt = mk("div", "pv-txt"), pic = from.querySelector(".po-pic"), tile = from.classList.contains("tile");
  view.setAttribute("role", "dialog"); view.setAttribute("aria-modal", "true"); view.setAttribute("aria-label", `${ev.venue}: ${ev.title}`);
  art.append(big);                                             // always the whole picture (4:5); .pv-art shows the part there is room for
  if (tile) { big.classList.add("pv-tile"); big.style.setProperty("--tile", tileColor(ev.venue)); big.append(mk("span", "pv-name" + (ev.title.length > 70 ? " xs" : ev.title.length > 38 ? " s" : ""), ev.title)); }
  else {
    const small = new Image(); small.alt = ""; small.referrerPolicy = "no-referrer"; small.src = pic.querySelector("img").currentSrc || ev.poster || ev.image; big.append(small);
    if (ev.big) { const sharp = new Image(); sharp.alt = ""; sharp.onload = () => { const add = () => { big.append(sharp); fadeIn(sharp, 200); }; busy.then(add); }; sharp.src = ev.poster.replace(".webp", "-l.webp"); }      // sharper, as soon as it is in
  }
  const x = mk("button", "pv-btn pv-x"); x.type = "button"; x.setAttribute("aria-label", tr("Sluiten")); x.append(icon("x"));
  const share = tpl.content.querySelector(".share").cloneNode(true); share.classList.add("pv-btn", "pv-share"); shareButton(share, ev);
  txt.append(mk("p", "pv-venue", ev.venue), mk("h2", tile ? "sr-only" : "pv-title" + (ev.title.length > 70 ? " xs" : ""), ev.title));
  if (ev.genre) txt.append(mk("p", "pv-genre", ev.genre));
  const fact = (k, a, b, link) => {
    const row = mk("div", "pv-fact"), t = mk("span", ""); t.append(mk("b", "", a)); if (b) t.append(mk("small", "", b)); row.append(icon(k), t);
    if (link) { const l = mk("a", "", tr("Route")); l.href = link; l.target = "_blank"; l.rel = "noopener"; row.append(l); }
    return row;
  };
  const hm = (d) => fmtTime.format(d).replace("23:59", "00:00"), end = ev.end && new Date(ev.end), long = end && end - ev._start > 24 * 3600e3;
  const facts = mk("div", "pv-facts");
  facts.append(fact("time", fmtNight.format(ev._start), ev.all_day ? tr("Tijd onbekend") : long ? `${hm(ev._start)} – ${fmtNight.format(end)} ${hm(end)}` : end ? `${hm(ev._start)} – ${hm(end)}` : hm(ev._start)));
  const p = ev.place, ios = /iP(hone|ad|od)|Mac/.test(navigator.platform);
  facts.append(fact("pin", ev.venue, p?.addr, p && (ios ? `https://maps.apple.com/?q=${encodeURIComponent(ev.venue)}&ll=${p.lat},${p.lng}` : `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`)));
  const price = localText(ev.price || (ev.free ? "gratis" : ""));
  if (price || STATUS[ev.status]) facts.append(fact("ticket", STATUS[ev.status] || price, STATUS[ev.status] && price));
  txt.append(facts);
  if (ev.about) txt.append(mk("p", "pv-sub", ev.about));           // the club's own words
  if (ev.lineup) { const l = mk("div", "pv-lineup"), u = mk("ul", ""); l.append(mk("h3", "", tr("Line-up"))); for (const n of ev.lineup) u.append(mk("li", "", n)); l.append(u); txt.append(l); }
  else if (ev.subtitle && !ev.about && ev.subtitle !== ev.genre) txt.append(mk("p", "pv-sub", localText(ev.subtitle)));
  const foot = mk("div", "pv-foot"), buy = mk("a", "pv-buy", tr(ev.status === "normal" && !/instagram\.com/.test(ev.url) && !ev.free ? "Tickets" : "Meer info"));
  buy.href = ev.url; buy.target = "_blank"; buy.rel = "noopener"; buy.dataset.toVenue = ev.venue; foot.append(buy);
  scroll.append(art, txt); view.append(under, scroll, x, share, foot); document.body.append(view);
  big.style.setProperty("--cut", Math.max(0, (big.offsetHeight - art.offsetHeight) / 2) + "px");      // the name stays in the part you see
  document.documentElement.classList.add("pv-open");
  tally("clubs: poster geopend", "Poster geopend");
  history.pushState({ poster: 1 }, "");                         // the phone's "back" closes it

  // The picture travels between its place in the grid and the top of the screen. Only transform and opacity move (the phone's graphics chip does
  // those, also while the page is busy), and closing starts from wherever the finger let go.
  let pull = 0, size = 1;                                       // how far the view is pulled down, and its scale
  const fly = (out) => {
    if (!calm) return Promise.resolve();
    view.classList.add("moving");
    const a = pic.getBoundingClientRect(), v = view.getBoundingClientRect(), b = big.getBoundingClientRect(), k = a.width / (b.width / size);
    const o = { duration: out ? 300 : 360, easing: out ? "cubic-bezier(.3, .1, .2, 1)" : EASE, fill: "both" };
    if (out) o.duration = 300;
    const home = `translate(${(a.left - b.left) / size}px, ${(a.top - b.top) / size}px) scale(${k / size})`, full = "translate(0, 0) scale(1)";
    big.style.borderRadius = 14 / k + "px"; pic.style.visibility = "hidden";
    const seen = a.bottom > 0 && a.top < innerHeight && v.width;
    const moves = [
      seen ? big.animate({ transform: out ? [full, home] : [home, full] }, o) : big.animate({ opacity: out ? [1, 0] : [0, 1] }, o),
      under.animate({ opacity: out ? [getComputedStyle(under).opacity, 0] : [0, 1] }, { ...o, duration: out ? 240 : 300, easing: "linear" }),
      ...[txt, foot, x, share].map((n) => n.animate(out ? { opacity: [1, 0] } : { opacity: [0, 1], transform: ["translateY(18px)", "none"] },
        out ? { duration: 130, easing: "linear", fill: "both" } : { duration: 260, delay: 100, easing: EASE, fill: "both" }))];
    return moves[0].finished.then(() => {
      pic.style.visibility = "";
      if (out) return big.animate({ opacity: [1, 0] }, { duration: 80, fill: "both" }).finished;       // melts into the card underneath
      moves.forEach((m) => m.cancel()); big.style.borderRadius = ""; view.classList.remove("moving");
    });
  };
  const busy = fly(false).catch(() => {});
  const shut = async (own, still) => {                           // own = by our button or finger: then the history step follows
    if (!closePoster) return;
    closePoster = null; document.removeEventListener("keydown", keys);
    if (own) history.back();
    await busy;
    if (!still) { const y = scroll.scrollTop; if (y) { scroll.scrollTop = 0; txt.style.marginTop = -22 - Math.min(y, art.offsetHeight) + "px"; } await fly(true).catch(() => {}); }
    pic.style.visibility = ""; view.remove(); document.documentElement.classList.remove("pv-open"); from.querySelector(".po-link").focus({ preventScroll: true });
  };
  closePoster = (still) => shut(false, still);
  const keys = (e) => { if (e.key === "Escape") shut(true); else if (e.key === "Tab") { const f = [...view.querySelectorAll("a, button:not([hidden])")], i = f.indexOf(document.activeElement); e.preventDefault(); f[(i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus(); } };
  document.addEventListener("keydown", keys);
  x.addEventListener("click", () => shut(true));
  // pull down at the top to close: the poster stays under the finger, a short flick is enough
  let y0 = null, x0 = 0, going = false, last = [];
  const at = (d) => { pull = d; size = 1 - Math.min(.14, d / 2600); view.style.transform = d ? `translateY(${d}px) scale(${size})` : ""; under.style.opacity = d ? 1 - Math.min(.55, d / 500) : ""; };
  scroll.addEventListener("touchstart", (e) => { const t = e.touches[0]; y0 = scroll.scrollTop <= 0 && e.touches.length === 1 && closePoster ? t.clientY : null; x0 = t.clientX; going = false; last = []; }, { passive: true });
  scroll.addEventListener("touchmove", (e) => {
    if (y0 === null) return;
    const t = e.touches[0], dy = t.clientY - y0;
    if (!going) {
      if (dy < 0 || Math.abs(t.clientX - x0) > Math.max(8, dy)) { y0 = null; return; }        // scrolling or sideways
      if (dy < 6) { e.preventDefault(); return; }
      going = true; y0 = t.clientY; view.classList.add("pulled");
    }
    e.preventDefault();
    last = [...last, [e.timeStamp, t.clientY]].slice(-4);
    at(Math.max(0, t.clientY - y0));
  }, { passive: false });
  const release = () => {
    if (!going) return;
    going = false; y0 = null;
    const [a, b] = [last[0], last[last.length - 1]], speed = b && b[0] > a[0] ? (b[1] - a[1]) / (b[0] - a[0]) : 0;      // px per ms
    if (pull > 90 && speed > -.2 || pull > 12 && speed > .45) { shut(true); return; }
    const was = view.style.transform, dim = under.style.opacity; at(0);
    if (calm) { view.animate({ transform: [was, "translateY(0) scale(1)"] }, { duration: 260, easing: EASE }).finished.then(() => view.classList.remove("pulled")); under.animate({ opacity: [dim, 1] }, 260); } else view.classList.remove("pulled");
  };
  scroll.addEventListener("touchend", release); scroll.addEventListener("touchcancel", release);
  x.focus({ preventScroll: true });
}
addEventListener("popstate", (e) => { if (closePoster) closePoster(e.hasUAVisualTransition); });       // the iPhone's swipe from the edge already shows its own motion

function makePoster(ev) {
  const card = document.createElement("article");
  card.className = "poster" + (ev.status === "cancelled" ? " dim" : "");
  const mk = (tag, cls, text) => { const n = document.createElement(tag); n.className = cls; if (text) n.textContent = text; return n; };
  const a = mk("a", "po-link");
  a.href = ev.url; a.target = "_blank"; a.rel = "noopener";
  const pic = mk("span", "po-pic"), initial = mk("span", "po-initial", ev.venue.replace(/^Club /, "").charAt(0));
  pic.append(initial);
  const tile = () => {
    const name = mk("span", "po-name" + (ev.title.length > 70 ? " xs" : ev.title.length > 38 ? " s" : ""));
    name.append(mk("span", "", ev.title));
    pic.style.setProperty("--tile", tileColor(ev.venue));
    initial.replaceWith(name); card.classList.add("tile");
  };
  if (ev.poster || ev.image) {                                          // poster = our own small copy (posters.py)
    const img = new Image();
    img.loading = ev.poster ? "eager" : "lazy"; img.decoding = "async"; img.alt = ""; img.referrerPolicy = "no-referrer";
    img.onload = () => { fadeIn(img); initial.remove(); };                                // some posters are see-through
    img.onerror = () => { if (ev.poster && ev.image && !img.dataset.own) { img.dataset.own = "1"; img.src = ev.image; } else { img.remove(); tile(); } };
    img.src = ev.poster || ev.image;
    pic.append(img);
  } else tile();
  const t = ev.all_day ? "" : fmtTime.format(ev._start).replace("23:59", "00:00");      // 23:59 = the venues' way to write midnight
  if (t) pic.append(mk("span", "po-time", t));
  if (STATUS[ev.status]) pic.append(mk("span", "po-status", STATUS[ev.status]));
  a.append(pic, mk("b", "po-venue", ev.venue), mk("span", "po-title", ev.title));
  const price = localText(ev.price || (ev.free ? "gratis" : ""));
  if (price) a.append(mk("small", "po-price", price));
  const share = tpl.content.querySelector(".share").cloneNode(true);
  shareButton(share, ev);
  a.addEventListener("click", (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); openPoster(ev, card); });
  card.append(a, share);
  return card;
}
function renderClubs() {
  const nights = clubNights(), keys = [...nights.keys()].sort(), strip = $("#club-days"), left = strip.scrollLeft;
  if (!nights.has(state.night)) state.night = keys[0] || null;
  const first = nightOf(Date.now()), last = keys[keys.length - 1], all = first + keys.join();
  if (strip.dataset.all === all) for (const b of strip.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.k === state.night));
  else { strip.replaceChildren(); strip.dataset.all = all; for (let k = first; last && k <= last; k = addDays(k, 1)) {
    const b = document.createElement("button"), n = (nights.get(k) || []).length;
    b.type = "button"; b.disabled = !n; b.dataset.k = k;
    b.setAttribute("aria-pressed", String(k === state.night));
    b.setAttribute("aria-label", `${fmtDay.format(keyToDate(k))}, ${n}`);
    b.innerHTML = `<small>${fmtWeekday.format(keyToDate(k))}</small><b>${keyToDate(k).getUTCDate()}</b>`;
    b.addEventListener("click", () => toNight(k));
    strip.append(b);
  }
  strip.scrollLeft = left; }
  glide(strip, strip.querySelector('[aria-pressed="true"]'));
  const evs = nights.get(state.night) || [], h = $("#club-title");
  h.replaceChildren();
  if (state.night) {
    const [day, ...date] = fmtDay.format(keyToDate(state.night)).replace(",", "").split(" ");
    const b = document.createElement("b"), n = document.createElement("span");
    b.textContent = day; n.className = "n"; n.textContent = evs.length;
    h.append(b, " " + date.join(" "), n);
  }
  $("#club-grid").replaceChildren(...evs.map(posterNode));
  $("#club-empty").hidden = evs.length > 0;
  if (!evs.length) $("#club-empty").innerHTML = nobodyHome("Geen clubavonden gevonden.");
  setTimeout(() => preloadClubs(keys.indexOf(state.night) + 1, 3), 300);
}

// to another night: the posters leave to one side, the next ones come in from the other
function toNight(k, from = 0) {
  if (!k || k === state.night) return;
  const box = $("#club-night"), dir = k > state.night ? 1 : -1;
  const show = () => {
    state.night = k; renderClubs(); window.scrollTo({ top: 0 });
    box.style.transform = "";
    if (calm) box.animate([{ opacity: 0, transform: `translateX(${dir * 70}px)` }, { opacity: 1, transform: "none" }], { duration: 260, easing: EASE });
  };
  if (!calm) return show();
  const days = $("#club-days");                              // the marker leaves at once, together with the finger
  for (const b of days.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.k === k));
  glide(days, days.querySelector('[aria-pressed="true"]'));
  box.animate([{ opacity: 1, transform: `translateX(${from}px)` }, { opacity: 0, transform: `translateX(${from - dir * 70}px)` }], { duration: 110, easing: "ease-in", fill: "forwards" }).finished.then((a) => { show(); a.cancel(); });
}
function bindSwipe() {                                      // left = the next night with something on, right = the one before
  const box = $("#club-night"); let x0 = null, y0 = 0, dx = 0, going = false, t0 = 0;
  const next = (d) => { const keys = [...clubNights().keys()].sort(); return keys[keys.indexOf(state.night) + d]; };
  box.addEventListener("touchstart", (e) => { const t = e.touches[0]; x0 = e.touches.length > 1 || t.clientX < 24 ? null : t.clientX; y0 = t.clientY; dx = 0; going = false; t0 = Date.now(); }, { passive: true });      // the edge belongs to the phone's own "back"
  box.addEventListener("touchmove", (e) => {
    if (x0 === null) return;
    const t = e.touches[0], mx = t.clientX - x0, my = t.clientY - y0;
    if (!going) { if (Math.abs(mx) < 10 && Math.abs(my) < 10) return; if (Math.abs(mx) < Math.abs(my) * 1.3) { x0 = null; return; } going = true; }
    e.preventDefault();
    dx = next(mx < 0 ? 1 : -1) ? mx : mx / 4;                 // nothing on that side: it gives way a little
    box.style.transform = `translateX(${dx}px)`; box.style.opacity = 1 - Math.min(.5, Math.abs(dx) / 500);
  }, { passive: false });
  const end = () => {
    if (x0 === null || !going) return;
    x0 = null; going = false; box.style.opacity = "";
    const k = Math.abs(dx) > 70 || (Math.abs(dx) > 25 && Math.abs(dx) / (Date.now() - t0) > .4) ? next(dx < 0 ? 1 : -1) : null;
    if (k) { toNight(k, dx); return; }
    box.style.transform = ""; if (calm) box.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], { duration: 220, easing: EASE });
  };
  box.addEventListener("touchend", end); box.addEventListener("touchcancel", end);
}
function renderCats() {
  const box = $("#cats");
  box.replaceChildren();
  for (const [key, label] of Object.entries(CATS)) {
    if (key === "club" || !state.events.some((e) => e.category === key)) continue;      // Club = its own tab
    const b = document.createElement("button");
    b.dataset.cat = key;
    b.className = state.cats.has(key) ? "on" : "";
    b.setAttribute("aria-pressed", String(state.cats.has(key)));
    const dot = document.createElement("span"); dot.className = "dot"; dot.style.background = "var(--c)";
    b.append(dot, label);
    box.append(b);
  }
}

// The filters slide away behind the day strip while you scroll down and come back after a small scroll up (user wish, 23 Dec 2026)
// Calm on purpose: 40 px up brings them back, 30 px down hides them, and near the top they always stay (otherwise they leave a hole there).
let catsHold = 0;
function showCats(ms) { catsHold = Date.now() + ms; $("#cats").classList.remove("away"); }
function bindCats() {
  const box = $("#cats"), strip = $("#daystrip");
  let turn = Math.max(0, window.scrollY);                             // the furthest point in the current direction
  const onScroll = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const y = Math.min(max, Math.max(0, window.scrollY));             // ignore the bounce at both ends (iPhone)
    strip.classList.toggle("stuck", y > 8);
    if (Date.now() < catsHold) { catsHold = Math.max(catsHold, Date.now() + 200); turn = y; return; }   // our own jump, until it stands still
    const away = box.classList.contains("away");
    turn = away ? Math.max(turn, y) : Math.min(turn, y);
    const flip = away ? y <= box.offsetHeight || turn - y > 40 : y > box.offsetHeight + 8 && y - turn > 30;
    if (flip) { box.classList.toggle("away", !away); turn = y; }
  };
  window.addEventListener("scroll", onScroll, { passive: true }); onScroll();
  for (const t of ["touchmove", "wheel"]) window.addEventListener(t, () => { catsHold = 0; }, { passive: true });   // the visitor takes over
  const size = () => document.documentElement.style.setProperty("--strip-h", strip.getBoundingClientRect().height + "px");
  if ("ResizeObserver" in window) new ResizeObserver(size).observe(strip); else size();
}
// Filtering halfway down the list: stay on the day you were looking at (or the next one that still has events)
function keepDay(change) {
  const line = $("#cats").getBoundingClientRect().bottom + 4;
  const day = window.scrollY > 8 && state.view === "list" && [...document.querySelectorAll("#list .day")].find((d) => d.getBoundingClientRect().bottom > line);
  const id = day && day.id;
  change();
  catsHold = Date.now() + 500;
  if (!id) return;
  const days = [...document.querySelectorAll("#list .day")], to = days.find((d) => d.id >= id) || days[days.length - 1];
  if (to) window.scrollTo({ top: to === days[0] ? 0 : to.getBoundingClientRect().top + window.scrollY - line + 4 });
}

// Visitor counter (user wish Dec 2026): GoatCounter, dashboard mokumagenda.goatcounter.com. No cookies, no stored IP addresses;
// a visitor is recognised for ~8 hours. One ping per tab that is opened, only on the real site; no script of theirs is loaded.
const counted = new Set();
let countedAt = 0;
function tally(p, t, event = true) {
  if (counted.has(p) || !/(^|\.)mokumagenda\.nl$/.test(location.hostname) || navigator.webdriver || store.get("nocount", false)) return;
  counted.add(p); countedAt = countedAt || Date.now();
  const q = new URLSearchParams({ p, t, s: screen.width, rnd: Math.random().toString(36).slice(2, 7) });
  if (event) q.set("e", "true"); else if (counted.size === 1 && document.referrer) q.set("r", document.referrer);
  new Image().src = "https://mokumagenda.goatcounter.com/count?" + q;
}
function countView() {
  const [path, title] = { list: ["/lijst", "Lijst"], club: ["/clubs", "Clubs"], map: ["/pils", "Pils"], feedback: ["/feedback", "Feedback"] }[state.view] || [];
  if (path) tally(path, title, false);
  tally("bezoek", "Bezoeken (elk bezoek één keer)");
  if (navigator.standalone || window.matchMedia("(display-mode: standalone)").matches) tally("app", "Geopend vanaf het beginscherm");
}
// what people use (user wish Dec 2026): click-throughs per venue here; sharing, filters and Pils call tally() themselves.
// Each at most once per visit, and never what someone typed.
document.addEventListener("click", (e) => {
  const v = e.target.closest && e.target.closest("a[data-to-venue]")?.dataset.toVenue;
  if (v) tally("klik: " + v, "Doorgeklikt naar een event");
}, true);
// an app that stays open in the background for hours and comes back = a new visit
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || !countedAt || Date.now() - countedAt < 8 * 3600e3) return;
  counted.clear(); countedAt = 0; countView();
});

// The owner's own phone/laptop (user wish Dec 2026): five taps on "Bijgewerkt …" at the bottom of the list switches counting off or on
// for this device. Per device instead of per IP address, because a phone's address changes all the time.
function showUpdated(text) {
  const p = $("#updated"), show = () => { p.textContent = text + (store.get("nocount", false) ? " · " + tr("dit apparaat telt niet mee") : ""); };
  let taps = 0, timer;
  p.onclick = () => {
    clearTimeout(timer); timer = setTimeout(() => { taps = 0; }, 1500);
    if (++taps < 5) return;
    taps = 0; store.set("nocount", !store.get("nocount", false)); show();
  };
  show();
}

function render() {
  countView();
  document.querySelectorAll(".tabbar button[data-view]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.view === state.view)));
  document.documentElement.dataset.view = state.view;
  $("#list").hidden = state.view !== "list";
  $("#feedback").hidden = state.view !== "feedback";
  $("#clubs").hidden = state.view !== "club";
  $("#map-view").hidden = state.view !== "map";
  syncURL();
  renderChrome();
  if (state.view === "map") { markPilsSeen(); renderMapView(); return; }
  if (state.view === "club") { $("#series").hidden = true; renderClubs(); return; }
  if (state.view === "feedback") { $("#series").hidden = true; $("#weekly").hidden = true; return; }
  renderSeries();
  renderList();
}

// ---------------------------------------------------------------- header title, tab bar, filter badge
function renderChrome() {
  const quiz = document.documentElement.dataset.pils === "quiz";
  const h1 = tr(state.view === "feedback" ? "Wat mis je?" : state.view === "map" ? (quiz ? "Pubquiz" : "Pils") : state.view === "club" ? "Clubs" : "Agenda");
  $("#top-h1").textContent = h1;
  $("#cats").hidden = state.view !== "list";   // agenda filters don't apply there
  $("#pils-plus").hidden = state.view !== "map" || quiz;   // quizzes come from our own search: nothing to add (user wish Jan 2027)
  $("#map-credits").hidden = state.view !== "feedback";   // map attribution lives here, not over the map (agreed with them, Dec 2026)
}

window.pilsChrome = renderChrome;                         // pils.js: after the Bierprijs | Pubquiz switch

function syncURL() {
  const p = new URLSearchParams(location.search);
  const name = Object.keys(URL_VIEWS).find((k) => URL_VIEWS[k] === state.view);
  if (state.view === "list") p.delete("view"); else p.set("view", name);
  p.delete("lang");                                     // the choice is remembered; keep URLs clean
  p.delete("dag");                                      // old event-map links
  const qs = p.toString();
  try { history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "") + location.hash); } catch { /* file:// */ }
}

// ---------------------------------------------------------------- Pils view (Leaflet + pils.js load on first use).
// The old event map (map.js) is kept on branch bewaard/eventkaart-2026-12.
const CDN = "https://cdnjs.cloudflare.com/ajax/libs/";
const MAP_ASSETS = [
  ["css", CDN + "leaflet/1.9.4/leaflet.css", "sha512-Zcn6bjR/8RZbLEpLIeOwNtzREBAJnUKESxces60Mpoj+2okopSAcSUIUOseddDm0cxnGQzxIR7vJgsLZbdLE3w=="],
  ["css", CDN + "maplibre-gl/4.7.1/maplibre-gl.css", "sha512-6AYkNPc8EvA9WwC0CvbRQHWpK1zV1+QeW+lVBfYqN2zTfG9IfWMRMyUDOw6GdF5US0poI/C/pz8tkiL+nfmYHg=="],
  ["js", CDN + "leaflet/1.9.4/leaflet.js", "sha512-BwHfrr4c9kmRkLw6iXFdzcdWV/PGkVgiIyIWLLlTSXzWQzxuSg4DiQUCpauz/EWjgk5TYQqX/kvn9pG1NpYfqg=="],
  // calm light base map: OpenFreeMap vector tiles (no key) drawn by MapLibre inside Leaflet; pils.js falls back to OSM raster
  ["js", CDN + "maplibre-gl/4.7.1/maplibre-gl.js", "sha512-x8Bt/82VRs91xVTqHDpQ1t8c4qit3QCRbo9BVqnUsyw5yKqzvL4BAgcz7R34BDCiCwx9ypXPTnxPaNnazQz1ag==", true],
  ["js", "vendor/leaflet-maplibre-gl.js", null, true],
  ["js", "pils/config.js", null],
  ["js", "pils.js", null],
];
let mapReady = null;
function loadAsset([kind, url, sri]) {
  return new Promise((resolve, reject) => {
    const el = document.createElement(kind === "css" ? "link" : "script");
    if (kind === "css") { el.rel = "stylesheet"; el.href = url; } else { el.src = url; el.async = false; }
    if (sri) { el.integrity = sri; el.crossOrigin = "anonymous"; el.referrerPolicy = "no-referrer"; }
    el.onload = resolve; el.onerror = () => reject(new Error("kon " + url + " niet laden"));
    document.head.append(el);
  });
}
function loadMapAssets() {
  if (!mapReady) {
    for (const [kind, url, sri] of MAP_ASSETS) {             // download the scripts side by side, run them in order below
      if (kind !== "js") continue;
      const l = document.createElement("link"); l.rel = "preload"; l.as = "script"; l.href = url;
      if (sri) { l.integrity = sri; l.crossOrigin = "anonymous"; }
      document.head.append(l);
    }
    // scripts in order (leaflet before markercluster before map.js), styles in parallel
    mapReady = Promise.all(MAP_ASSETS.filter((a) => a[0] === "css").map((a) => loadAsset(a).catch(() => {})))
      .then(() => MAP_ASSETS.filter((a) => a[0] === "js").reduce((p, a) => p.then(() => loadAsset(a)
        .catch((err) => { if (!a[3]) throw err; console.warn(err); })), Promise.resolve()));   // a[3]: optional
    mapReady.catch((err) => {
      console.error(err);
      $("#pils-map").innerHTML = `<p class="map-loading">${tr("Kon de kaart niet laden. Probeer het later opnieuw.")}</p>`;
      mapReady = null;
    });
  }
  return mapReady;
}
function renderMapView() {
  loadMapAssets().then(() => window.PilsMap && window.PilsMap.render()).catch(() => {});
}
// Warm Pils up in the background once the agenda is on screen (user wish Dec 2026): the map scripts, cafés, prices
// and map style are then ready by the time someone taps the Pils tab. Skipped with data saver on.
function preloadPils() {
  if (navigator.connection && navigator.connection.saveData) return;
  const go = () => { loadMapAssets().then(() => window.PilsMap && window.PilsMap.preload && window.PilsMap.preload()).catch(() => {}); };
  if ($("#splash")) return void setTimeout(go, 0);                     // everything loads behind the opening screen (user wish Jan 2027)
  setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(go, { timeout: 3000 }) : go()), 1500);
}

// ---------------------------------------------------------------- feedback tab (Dec 2026, replaced the Bewaard tab)
// Three buttons → a short form → Supabase table `feedback` (pils/feedback.sql): the site can only add rows, only the owner reads them.
const FEEDBACK = {
  plek: ["Ik mis een event of plek", "Welk event of welke plek?"],
  functie: ["Ik mis een functie", "Wat zou je willen kunnen?"],
  algemeen: ["Algemene feedback", "Wat wil je kwijt?"],
};
function bindFeedback() {
  const box = $("#feedback"), form = $("#fb-form"), body = $("#fb-body"), link = $("#fb-link"), send = $("#fb-send"), err = $("#fb-error");
  let kind = null;
  const step = (name) => {                             // menu | form | done
    for (const el of box.children) el.hidden = el.dataset.step !== name;
    window.scrollTo(0, 0);
  };
  const check = () => { send.disabled = body.value.trim().length < 2; };
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.kind) {
      kind = b.dataset.kind;
      $("#fb-title").textContent = tr(FEEDBACK[kind][0]);
      $("#fb-label").textContent = tr(FEEDBACK[kind][1]);
      $("#fb-link-row").hidden = kind !== "plek";
      err.hidden = true; check(); step("form");
      body.focus({ preventScroll: true });             // inside the tap: iOS only opens the keyboard then
    } else if (b.dataset.go) step(b.dataset.go);
  });
  body.addEventListener("input", check);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (send.disabled) return;
    send.disabled = true; send.textContent = tr("Versturen…"); err.hidden = true;
    try {
      if (!window.PILS_CONFIG) await loadAsset(["js", "pils/config.js", null]);
      const { api, key } = window.PILS_CONFIG;
      const res = await fetch(api.replace(/\/$/, "") + "/feedback", {
        method: "POST",
        headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({ kind, body: body.value.trim(), link: (kind === "plek" && link.value.trim()) || null }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || res.status);
      form.reset(); document.activeElement?.blur(); step("done");
    } catch (ex) {                                     // the text stays in the form
      console.warn("feedback", ex);
      err.textContent = tr(ex.message === "rate_limit" ? "Je hebt al veel gestuurd. Probeer het later nog eens." : "Versturen lukte niet. Probeer het nog eens.");
      err.hidden = false;
    }
    send.textContent = tr("Versturen"); check();
  });
}

// ---------------------------------------------------------------- events
// Static text in index.html: elements marked data-t (text), data-t-html, data-t-aria, data-t-title, data-t-ph (placeholder)
function applyLanguage() {
  document.documentElement.lang = LANG;
  if (!EN) return;
  document.querySelectorAll("[data-t]").forEach((el) => { el.textContent = tr(el.textContent.trim()); });
  document.querySelectorAll("[data-t-aria]").forEach((el) => el.setAttribute("aria-label", tr(el.getAttribute("aria-label"))));
  document.querySelectorAll("[data-t-title]").forEach((el) => { el.title = tr(el.title); });
  document.querySelectorAll("[data-t-ph]").forEach((el) => { el.placeholder = tr(el.placeholder); });
  const tplRoot = document.querySelector("#event-tpl").content;
  tplRoot.querySelectorAll("[data-t-aria]").forEach((el) => el.setAttribute("aria-label", tr(el.getAttribute("aria-label"))));
  tplRoot.querySelectorAll("[data-t-title]").forEach((el) => { el.title = tr(el.title); });
}

function setLanguage(lang) {
  if (lang === LANG) return;
  try { localStorage.setItem("agenda.lang", JSON.stringify(lang)); } catch { /* private mode */ }
  const p = new URLSearchParams(location.search);
  p.delete("lang");
  const qs = p.toString();
  location.replace(location.pathname + (qs ? "?" + qs : "") + location.hash);   // reload: dates, labels and the map in the new language
}

function bind() {
  applyLanguage();
  document.querySelectorAll(".lang-pick button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.lang === LANG)));
  document.querySelector(".lang-pick").addEventListener("click", (e) => {
    const l = e.target.closest("button")?.dataset.lang;
    if (l) setLanguage(l);
  });
  document.querySelector(".tabbar").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const v = b.dataset.view;
    if (!v) return;
    if (v === state.view) { window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    state.view = v; store.set("view", v); render(); window.scrollTo({ top: 0 });
    for (const n of [$("#top-h1"), $("#daystrip"), $("#cats"), $("#list"), $("#clubs"), $("#map-view"), $("#feedback")]) if (n.offsetWidth) fadeIn(n, 200);
  });
  $("#pils-plus").addEventListener("click", () => { renderMapView(); mapReady && mapReady.then(() => window.PilsMap.add()); });
  const pickTheme = () => document.querySelectorAll("#theme-pick button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.themePick === store.get("theme", "auto"))));
  $("#theme-pick").addEventListener("click", (e) => {
    const v = e.target.closest("button")?.dataset.themePick;
    if (!v) return;
    store.set("theme", v); applyTheme(); pickTheme();    // applyTheme: in the head of index.html
  });
  pickTheme();
  bindFeedback(); bindSwipe();
  document.addEventListener("touchstart", () => {}, { passive: true });      // iPhone: makes :active (the small press) work
  $("#cats").addEventListener("click", (e) => {
    const c = e.target.closest("button")?.dataset.cat;
    if (!c) return;
    state.cats.has(c) ? state.cats.delete(c) : state.cats.add(c);
    tally("gebruikt: filter wat", "Filter Wat (soort event)");
    store.set("cats", [...state.cats]);
    renderCats(); moveList(() => keepDay(render));
  });
  document.body.addEventListener("click", (e) => {
    const share = e.target.closest(".share[data-url]");
    if (share) { e.preventDefault(); e.stopPropagation(); shareEvent(share); return; }
  });

  const sr = $("#series");
  sr.open = store.get("seriesOpen", false);
  sr.addEventListener("toggle", () => store.set("seriesOpen", sr.open));

  bindCats();

  // keep sticky day headers just below the sticky filter bar
  const header = document.querySelector(".top");
  const setH = () => document.documentElement.style.setProperty("--header-h", header.getBoundingClientRect().height + "px");
  if ("ResizeObserver" in window) new ResizeObserver(setH).observe(header); else setH();

  // installable app: offline cache + install button where the browser offers one (Android/Chrome)
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    const first = !navigator.serviceWorker.controller;
    navigator.serviceWorker.register("sw.js").catch((err) => console.warn("service worker", err));
    // first visit: hand over what was loaded before the service worker was active, so the next time works offline (sw.js)
    if (first) setTimeout(() => navigator.serviceWorker.ready.then((reg) => {
      const key = window.PILS_CONFIG?.key;
      const keep = [...new Set(performance.getEntriesByType("resource").map((r) => r.name))].filter((u) => /^https?:/.test(u) && !/goatcounter/.test(u))
        .map((url) => ({ url, headers: key && url.startsWith(window.PILS_CONFIG.api) ? { apikey: key } : {} }));
      reg.active?.postMessage({ keep });
    }), 9000);
  }
  const net = () => document.documentElement.classList.toggle("offline", navigator.onLine === false);      // small "Offline" next to the title
  net(); addEventListener("online", net); addEventListener("offline", net);
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); installEvent = e; $("#install-btn").hidden = false;
    document.querySelector(".homescreen")?.classList.add("can-install");
  });
  $("#install-btn").addEventListener("click", installApp);
  if (window.matchMedia("(display-mode: standalone)").matches || navigator.standalone) $("#install-tip").hidden = true;

  // subscribe link: webcal:// opens the calendar app on phones
  if (location.protocol === "https:") {
    $("#ics-link").href = "webcal://" + location.host + location.pathname.replace(/[^/]*$/, "") + "events.ics";
  }
}

// ---------------------------------------------------------------- "put it on your home screen" sheet (move to mokumagenda.nl)
// Only on the new domain, on phones, not in the installed app; once ("Niet nu" is remembered). People who come from the
// farewell page on the old address (?van=oud, see moved/) always get it.
let installEvent = null;
async function installApp() {
  if (!installEvent) return false;
  const e = installEvent;
  installEvent = null; $("#install-btn").hidden = true;
  e.prompt();
  return (await e.userChoice).outcome === "accepted";
}
function homeScreenSheet() {
  const fromOld = urlParams.get("van") === "oud";
  if (fromOld) {
    const u = new URL(location.href); u.searchParams.delete("van");
    history.replaceState(history.state, "", u);
  }
  const ios = /iPhone|iPod|iPad/.test(navigator.userAgent), android = /Android/.test(navigator.userAgent);
  if (!/(^|\.)mokumagenda\.nl$/.test(location.hostname) || !(ios || android)) return false;
  if (window.matchMedia("(display-mode: standalone)").matches || navigator.standalone) return false;
  if (!fromOld && store.get("homescreen", false)) return false;
  // this sheet follows the phone's language, not the site's (user wish Dec 2026): it names the buttons on their screen
  const nl = /^nl/i.test(navigator.language), say = (t) => (nl ? t : EN_TEXT[t] || t);
  const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const SHARE = svg("M12 15V3.5M8 7l4-3.8L16 7M8 10.5H6v10h12v-10h-2");
  const ADD = svg("M6.5 4h11A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-11A2.5 2.5 0 0 1 6.5 4zM12 8.5v7M8.5 12h7");
  const MENU = `<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor"><circle cx="12" cy="5" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="12" cy="19" r="1.9"/></g></svg>`;
  const MORE = svg("M5 9l7 7 7-7");
  // Safari 26+: no share button in the bar any more, but ≡ in the address bar → Share → View More → Add to Home Screen
  // (user's screenshots Dec 2026). The version is in "Version/26.x"; the iOS number in the user agent is frozen.
  // Other browsers (user wish Dec 2026; researched per browser in their help pages/source code, see CLAUDE.md).
  const ua = navigator.userAgent, has = (re) => re.test(ua);
  // iPhone: no way to add from Brave (they chose not to) or a browser inside an app (Instagram, Facebook, Google app) → Safari
  const ddg = has(/DuckDuckGo\/|Ddg\//);
  const noAdd = ios ? !ddg && (!!navigator.brave || !has(/Safari\//) || has(/Brave\/|GSA\/|Instagram|FBA[NV]|\bLine\//))
    : !ddg && has(/; wv\)|Instagram|FBA[NV]/);
  const shareInBar = ios && has(/CriOS\/|FxiOS\//);              // Chrome and Firefox: share button in the address bar
  const other = ios && !noAdd && (shareInBar || ddg || has(/EdgiOS\/|OPT\/|OPiOS\/|OPX\/|Vivaldi|YaBrowser|Focus\/|Ecosia/));
  const safariV = ios && !noAdd && !other ? +(/Version\/(\d+)/.exec(navigator.userAgent)?.[1] || 0) : 0;
  const safari26 = safariV >= 26, safari27 = safariV >= 27;
  // opens Safari itself (iOS 17+) / the phone's own browser (Android), with this sheet
  const SAFARI = ios ? "x-safari-https://mokumagenda.nl/?van=oud" : "intent://mokumagenda.nl/?van=oud#Intent;scheme=https;end";
  const PAGE = svg("M4 6.5h16M4 12h16M4 17.5h10");
  const name = (dutch, english) => ` <b>${nl ? dutch : english}</b>`;
  const share = [SHARE, say("Tik op") + name("Deel", "Share")], add = [ADD, say("Kies") + name("Zet op beginscherm", "Add to Home Screen")];
  const DOTS = `<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></g></svg>`;
  const LINES = svg("M4 6.5h16M4 12h16M4 17.5h16");
  // Android: every browser names it differently
  function androidSteps() {
    const tap = (icon, dutch, english) => [icon, say("Tik op") + name(dutch, english)];
    const pick = (dutch, english) => [ADD, say("Kies") + name(dutch, english)];
    const dots = [MENU, say("Tik op het menu")], lines = [LINES, say("Tik op het menu")];
    if (has(/SamsungBrowser\//)) return [lines, tap(ADD, "Pagina toevoegen aan", "Add page to"), pick("Startscherm", "Home screen")];
    if (has(/EdgA\//)) return [lines, pick("Toevoegen aan telefoon", "Add to phone")];
    if (has(/OPR\//)) return [dots, tap(ADD, "Toevoegen aan", "Add to"), pick("Startscherm", "Home screen")];
    if (has(/Firefox\//)) return [dots, tap(MORE, "Meer", "More"), pick("App aan startscherm toevoegen", "Add app to Home screen")];
    if (ddg) return [dots, pick("Toevoegen aan Home Screen", "Add to Home Screen")];
    return [dots, tap(ADD, "Installeren en snelkoppeling maken", "Install and create shortcut"), pick("Installeren", "Install")];   // Chrome, Brave
  }
  // our own fixed text (no visitor text), so innerHTML is fine
  // iOS 27: ≡ in the address bar; iOS 26: a separate ••• right of it.
  // Only the steps (user wish Jan 2027): no arrow, no highlighted first step, no extra hints there.
  const first = say(safari27 ? "Tik onderin op deze knop" : "Tik rechtsonder op deze knop");
  const rows = safari26 ? [[safari27 ? PAGE : DOTS, first], share,
      [MORE, say("Tik op") + " <b>View More</b>", "round"], add]
    : noAdd ? []
    : other ? [...(shareInBar ? [] : [[LINES, say("Tik op het menu")]]), shareInBar ? [SHARE, share[1] + say(" in de adresbalk")] : share,
      [ADD, add[1] + `<small>${say("Zie je die niet? Tik dan eerst op View More.")}</small>`]]
    : ios ? [share, add]
    : androidSteps();
  // on some iPhones/browsers the share button is in sight at once, without the menu of step 1 (user wish Jan 2027)
  if (ios && rows.length && rows[0][0] !== SHARE) rows[0][1] += `<small>${say("Niet altijd nodig")}</small>`;
  const layer = document.createElement("div");
  layer.className = "homescreen" + (installEvent ? " can-install" : "");
  layer.innerHTML = `<div class="hs-card" role="dialog" aria-modal="true" aria-labelledby="hs-title"><div class="hs-head"><img src="icons/icon.svg?v=2" width="60" height="60" alt=""><h2 id="hs-title">${say("Zet mokumagenda op je beginscherm")}</h2></div>
    ${noAdd ? `<p class="hs-text">${say(ios ? "Hier kan dat niet. In Safari zie je hoe het moet." : "Hier kan dat niet. In je browser zie je hoe het moet.")}</p>` : ""}<ol>${rows.map(([i, t, cls]) => `<li class="hs-step"><span class="${cls || ""}">${i}</span><div>${t}</div></li>`).join("")}</ol>
    <button class="hs-install" type="button">${say("Installeer app")}</button>${
      noAdd ? `<a class="hs-safari hs-main" href="${SAFARI}">${say(ios ? "Open in Safari" : "Open in je browser")}</a>` : ""}<div class="hs-foot">${
      other ? `<a class="hs-safari" href="${SAFARI}">${say("Lukt het niet? Open in Safari")}</a>` : ""}<button class="hs-later" type="button">${say("Niet nu")}</button></div></div>`;
  const close = () => { store.set("homescreen", true); layer.classList.remove("in"); setTimeout(() => layer.remove(), 250); };
  layer.addEventListener("click", (e) => { if (e.target === layer) close(); });
  layer.querySelector(".hs-later").addEventListener("click", close);
  layer.querySelector(".hs-install").addEventListener("click", async () => { if (await installApp()) close(); else layer.classList.remove("can-install"); });
  document.body.append(layer);
  requestAnimationFrame(() => layer.classList.add("in"));
  return true;
}

// ---------------------------------------------------------------- one-time "what's new" tour (Dec 2026: the Pils tab)
// Shown once to everyone who opens the app after this update (remembered in localStorage); the Pils tab keeps a small
// dot until it has been opened once. Four short cards with a small picture each, tap "Volgende" or swipe (user wish
// Dec 2026: show how it works, but little to read). To announce something new later: change ANNOUNCE and TOUR.
const ANNOUNCE_ON = false;        // switched off for now (user wish Dec 2026), code kept: true shows it again
const ANNOUNCE = "pils-tour-2";   // "2": NIEUW card + spotlight on the Pils tab first
function markPilsSeen() {
  store.set("pilsVisited", true);
  document.querySelector('.tabbar button[data-view="map"]')?.classList.remove("is-new");
}
// pictures are our own fixed markup (no visitor text), built with tr() for the language
const tag = (cls, text) => `<span class="tt-tag ${cls}">${text}</span>`;
const TOUR = [
  { h: "De kaart", t: "Elk prijskaartje is wat een vaasje daar kost.",
    pic: () => `<div class="tt-map"><i class="tt-canal"></i><i class="tt-canal two"></i>
      ${tag("g a", "€ 2,80")}${tag("y b", "€ 3,50")}${tag("r c", "€ 4,60")}${tag("o d", "€ 3,90")}<i class="tt-dot e"></i><i class="tt-dot f"></i><i class="tt-dot g2"></i></div>` },
  { h: "Tik op een prijs", t: "Je ziet het café. Klopt de prijs nog? Eén tik.",
    pic: () => `<div class="tt-map short">${tag("y b sel", "€ 3,50")}<i class="tt-finger"></i></div>
      <div class="tt-sheet"><b class="tt-big">€ 3,50</b><span class="tt-small">${tr("Vaasje").toLowerCase()} · Heineken</span>
      <div class="tt-btns"><span class="tt-beer">${tr("Klopt nog")} ✓</span><span class="tt-out">${tr("Andere prijs")}</span></div></div>` },
  { h: "Weet jij een prijs?", t: "Tik op een café, of op Plek toevoegen bovenin.",
    pic: () => `<div class="tt-top"><span class="tt-plus">+ ${tr("Plek toevoegen")}</span></div>
      <div class="tt-sheet"><div class="tt-field">€ <b>3,70</b><i class="tt-caret"></i></div><span class="tt-beer wide">${tr("Opslaan")}</span></div>` },
  { h: "De goedkoopste op een rij", t: "Kijk onder Top. Groen is goedkoop, rood is duur.",
    pic: () => `<div class="tt-seg"><span>${tr("Kaart")}</span><span class="on">${tr("Top")}</span></div>
      <ol class="tt-list"><li><span>${tr("Buurtcafé")}</span>${tag("g", "€ 2,60")}</li><li><span>${tr("Bruin café")}</span>${tag("g", "€ 2,90")}</li>
      <li><span>${tr("Café op de hoek")}</span>${tag("y", "€ 3,40")}</li></ol>` },
];
// step 1: a card with a big NIEUW; "Laat zien" puts a spotlight on the Pils tab; tapping it opens the map, where the
// tour cards explain the buttons (user wish Dec 2026). Already on Pils: the tour starts right away.
function announce() {
  const tab = document.querySelector('.tabbar button[data-view="map"]');
  if (!store.get("pilsVisited", false) && tab) tab.classList.add("is-new");
  if (!ANNOUNCE_ON || store.get("announce", "") === ANNOUNCE) return;
  const box = document.createElement("div");
  box.className = "announce intro";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-labelledby", "announce-title");
  const beer = `<svg viewBox="0 0 32 40" aria-hidden="true"><path d="M5 11h22l-2.6 25.2a2 2 0 0 1-2 1.8H9.6a2 2 0 0 1-2-1.8z" fill="#e8a325"/>
    <path d="M5 11h22l-.5 5H5.5z" fill="#f3c35a" opacity=".7"/><path d="M9 16v17M14 16v18" stroke="#fff" stroke-width="1.4" opacity=".45" stroke-linecap="round"/>
    <path d="M4 12c-1.6-2.6.4-6 3.4-5.6C8.6 3 12.6 2.2 15 4.6c2.2-2.6 6.6-2.4 8 .6 3-.6 5.6 2.2 4.4 5.2C26.6 13 4.8 13.6 4 12z" fill="#fffaf0" stroke="#e9dcc0" stroke-width="1"/>
    <path d="M5 11h22l-2.6 25.2a2 2 0 0 1-2 1.8H9.6a2 2 0 0 1-2-1.8z" fill="none" stroke="#c9861a" stroke-width="1.2"/></svg>`;
  box.innerHTML = `<div class="intro-top"><span class="intro-new"></span><span class="intro-beers">${beer}${beer}${beer}</span></div><h2 id="announce-title"></h2><p></p>
    <div class="announce-actions"><button class="announce-later" type="button"></button><button class="announce-go" type="button"></button></div>`;
  box.querySelector(".intro-new").textContent = tr("Nieuw");
  box.querySelector("h2").textContent = tr("Goedkoop bier vind je hier");
  box.querySelector("p").textContent = tr("Een kaart met de prijs van een vaasje in heel Amsterdam. Laten we de kaart samen vullen!");
  const later = box.querySelector(".announce-later"), go = box.querySelector(".announce-go");
  later.textContent = tr("Later"); go.textContent = tr("Laat zien");
  const hide = () => { box.classList.remove("in"); setTimeout(() => box.remove(), 250); };
  later.addEventListener("click", () => { store.set("announce", ANNOUNCE); hide(); });
  go.addEventListener("click", () => { hide(); if (state.view === "map" || !tab) startTour(); else spotlight(tab); });
  document.body.append(box);
  requestAnimationFrame(() => box.classList.add("in"));
}
// step 2: dim everything except the Pils tab, with a pulsing ring and "Tik op Pils"
function spotlight(tab) {
  const layer = document.createElement("div");
  layer.className = "spot";
  layer.innerHTML = `<div class="spot-ring"></div><div class="spot-bubble"></div>`;
  layer.querySelector(".spot-bubble").textContent = tr("Tik op Pils");
  const place = () => {
    const r = tab.getBoundingClientRect(), pad = 6;
    Object.assign(layer.querySelector(".spot-ring").style, { left: r.left - pad + "px", top: r.top - pad + "px",
      width: r.width + pad * 2 + "px", height: r.height + pad * 2 + "px" });
    const bub = layer.querySelector(".spot-bubble");
    bub.style.left = r.left + r.width / 2 + "px";
    bub.style.bottom = window.innerHeight - r.top + 18 + "px";
  };
  place();
  window.addEventListener("resize", place);
  layer.addEventListener("click", () => {             // anywhere: the tab is what we point at, and there is no other way out
    window.removeEventListener("resize", place);
    layer.remove();
    tab.click();
    setTimeout(startTour, 700);                      // let the map appear first
  });
  document.body.append(layer);
  requestAnimationFrame(() => layer.classList.add("in"));
}
// step 3: four short cards on the map, tap "Volgende" or swipe
function startTour() {
  const onPils = state.view === "map";
  let i = 0;
  const box = document.createElement("div");
  box.className = "announce tour";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-labelledby", "tour-title");
  box.innerHTML = `<div class="tour-pic" aria-hidden="true"></div><h2 id="tour-title"></h2><p></p>
    <div class="tour-foot"><div class="tour-dots">${TOUR.map(() => "<i></i>").join("")}</div>
    <div class="announce-actions"><button class="announce-later" type="button"></button><button class="announce-go" type="button"></button></div></div>`;
  const pic = box.querySelector(".tour-pic"), h = box.querySelector("h2"), t = box.querySelector("p");
  const later = box.querySelector(".announce-later"), go = box.querySelector(".announce-go");
  const show = (n) => {
    i = Math.max(0, Math.min(TOUR.length - 1, n));
    const step = TOUR[i];
    pic.innerHTML = step.pic();
    h.textContent = tr(step.h); t.textContent = tr(step.t);
    box.querySelectorAll(".tour-dots i").forEach((d, k) => d.classList.toggle("on", k === i));
    later.textContent = i === 0 ? tr("Overslaan") : tr("Terug");
    go.textContent = i < TOUR.length - 1 ? tr("Volgende") : onPils ? tr("Aan de slag") : tr("Naar de kaart");
  };
  const close = () => { store.set("announce", ANNOUNCE); box.classList.remove("in"); setTimeout(() => box.remove(), 250); };
  go.addEventListener("click", () => {
    if (i < TOUR.length - 1) return show(i + 1);
    close();
    if (!onPils) { state.view = "map"; store.set("view", "map"); render(); window.scrollTo({ top: 0 }); }
  });
  later.addEventListener("click", () => (i === 0 ? close() : show(i - 1)));
  let x0 = null;                                       // swipe left/right
  box.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  box.addEventListener("touchend", (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) > 40) show(i + (dx < 0 ? 1 : -1));
  });
  show(0);
  document.body.append(box);
  requestAnimationFrame(() => box.classList.add("in"));
}

// the opening screen stays at least two seconds from the moment you see it, also when the agenda is ready sooner (user wish Jan 2027)
const SPLASH_MS = 2000;
window.splashLeft = () => ($("#splash") ? Math.max(0, (window.splashAt ?? performance.now()) + SPLASH_MS - performance.now()) : 0);      // pils.js: heavy work only while it covers the page
function hideSplash() {
  const s = $("#splash");
  if (!s) { document.documentElement.classList.remove("booting"); return; }
  requestAnimationFrame((t) => {
    setTimeout(() => {
      s.classList.add("out"); document.documentElement.classList.remove("booting");
      s.addEventListener("transitionend", () => s.remove(), { once: true });
      setTimeout(() => s.remove(), matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 260);
    }, Math.max(0, (window.splashAt ?? t) + SPLASH_MS - performance.now()));
  });
}

// remembers the height of the page once it has settled, so the logo on the opening screen is in the middle next time
function splashHeight() {
  const h = document.documentElement.clientHeight;
  if (!window.splashKey || h < innerWidth || document.documentElement.classList.contains("kb-open")) return;
  try { localStorage.setItem(window.splashKey, h); } catch { /* no storage */ }
}

async function load() {
  bind();
  setTimeout(splashHeight, 4000);
  if ($("#splash") && !navigator.connection?.saveData) loadMapAssets().catch(() => {});     // the map scripts come in together with the agenda
  try {
    const again = () => fetch("data/events.json", { cache: "no-cache" });
    const evRes = await (window.eventsReq || again()).catch(() => new Promise((r) => setTimeout(r, 1500)).then(again));      // already started in the head of index.html
    const data = await evRes.json();
    const loaded = data.events.map((ev) => {
      const s = new Date(ev.start);
      return { ...ev, _start: s, _day: dayKey(s), _endDay: ev.end ? dayKey(new Date(ev.end)) : null };
    });
    // fixed weekly items (Zaal 100 restaurant, Community Kitchen, voku's…) become one event per day they run,
    // so they show up in the day lists, the week, the map and under "Eten" (user wish Dec 2026)
    state.events = loaded.filter((ev) => ev.kind !== "weekly").concat(loaded.filter((ev) => ev.kind === "weekly").flatMap(expandWeekly))
      // per day: timed events first, events without a known time at the end of that day
      .sort((a, b) => a._day.localeCompare(b._day) || (a.all_day ? 1 : 0) - (b.all_day ? 1 : 0) || a._start - b._start);
    if (data.generated) showUpdated(tr("Bijgewerkt") + " " + fmtStamp.format(new Date(data.generated)));
  } catch (err) {
    $("#list").innerHTML = `<p class="empty">${tr("Kon de agenda niet laden.")}</p>`;
    console.error(err);
    hideSplash();
    return;
  }
  renderCats();
  render();
  window.appReady = true;                // index.html: from here on an error no longer restarts the app
  hideSplash();
  setTimeout(() => { if (!homeScreenSheet()) announce(); }, 1600);   // never both on one visit
  const busy = !!$("#splash");
  preloadPils();
  setTimeout(preloadClubs, busy ? 0 : 1200);
}

load();

// ---------------------------------------------------------------- iOS viewport fix
// After the keyboard closes, iOS (above all the installed app) sometimes keeps the layout viewport short, so the
// fixed tab bar floats mid-screen with the page showing below it. --kb-gap pushes the bottom bars back down to the
// real screen edge; --tabbar-h lets the café sheet sit exactly on top of the tab bar (no strip of map between).
(function fixViewport() {
  const vv = window.visualViewport, root = document.documentElement, tb = document.querySelector(".tabbar");
  const set = () => {
    // the layout viewport (what position:fixed hangs from). Not innerHeight: on iOS that shrinks with the keyboard
    // like the visual viewport does, which made the keyboard look absent and left the sheet under it.
    const H = document.documentElement.clientHeight || window.innerHeight;
    const gap = vv && vv.scale <= 1.01 ? Math.max(0, Math.round(vv.height + vv.offsetTop - H)) : 0;
    root.style.setProperty("--kb-gap", gap + "px");
    // keyboard open: lift the bottom sheets above it and fit them in the visible part, so you see what you type
    const kb = vv && vv.scale <= 1.01 ? Math.max(0, Math.round(H - vv.height - vv.offsetTop)) : 0;
    const typing = kb > 80 && document.activeElement && document.activeElement.matches("input, textarea");
    root.classList.toggle("kb-open", !!typing);
    root.style.setProperty("--kb", (typing ? kb : 0) + "px");
    if (vv) root.style.setProperty("--vvh", Math.round(vv.height) + "px");
    if (tb && tb.offsetHeight) root.style.setProperty("--tabbar-h", tb.offsetHeight + "px");
  };
  if (vv) { vv.addEventListener("resize", set); vv.addEventListener("scroll", set); }
  window.addEventListener("resize", set);
  window.addEventListener("orientationchange", () => setTimeout(set, 300));
  document.addEventListener("focusout", (e) => {
    if (!e.target.matches || !e.target.matches("input, textarea")) return;
    // nudge iOS into restoring the full viewport, then measure again
    setTimeout(() => { window.scrollTo(window.scrollX, window.scrollY); set(); }, 100);
    setTimeout(set, 500);
  });
  // focusing a field in a sheet: once the keyboard is up, scroll that field into view inside the sheet
  document.addEventListener("focusin", (e) => {
    const t = e.target;
    if (!t.matches || !t.matches("input:not([type=checkbox]), textarea") || !t.closest(".map-sheet")) return;
    // scroll only the sheet itself (scrollIntoView would also scroll the page, and on iOS that moves the visible area)
    const reveal = () => {
      set();
      const box = t.isConnected && t.closest(".map-sheet");
      if (!box || document.activeElement !== t) return;      // the field is gone (next step) or no longer focused
      const r = t.getBoundingClientRect(), b = box.getBoundingClientRect();
      if (r.top < b.top + 8 || r.bottom > b.bottom - 8) box.scrollTo({ top: box.scrollTop + r.top - b.top - Math.max(8, (b.height - r.height) / 2), behavior: "smooth" });
    };
    setTimeout(set, 50);
    setTimeout(reveal, 350);
    setTimeout(reveal, 700);                                // iOS reports the keyboard height late at times
  });
  if (tb && window.ResizeObserver) new ResizeObserver(set).observe(tb);
  set();
})();
