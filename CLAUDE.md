# Amsterdam Agenda

Personal site that collects events from favourite Amsterdam venues into one calendar.
Python scrapers → `data/events.json` (+ `status.json`, `events.ics`) → static Dutch site in `site/`
→ GitHub Pages, refreshed **every day** by `.github/workflows/update.yml` (~06:00 Europe/Amsterdam; the guard skips a
scheduled run when there is data from today already; user wish 23 Dec 2026, was every 3 days). The site hides past days by the visitor's own clock.
The scheduled Claude task (Melkweg snapshot, Instagram, QA) runs every 3 days (day 1, 4, 7 … of the month) at 04:41, to save the user's Claude credit.

## Layout

```
scrapers/            one module per venue (+ shared helpers starting with "_")
  base.py            Event schema, date/category helpers, parse_ics, is_run/run_span
  http.py            polite Client: UA, 1.5 s delay per host, 6 h disk cache, Playwright render()
  _koepel.py         shared: The Movies + Filmhallen (/fk-feed/agenda JSON)
  _peppered.py       shared: Bellevue, Kleine Komedie, Frascati (Playwright, BunnyCDN JS check)
  _weticket.py       shared: WeTicket storefront RSS feeds (Skatecafé, Garage Noord, Ingang, Bitterzoet, Radio Radio, Torpedo Theater)
  _radar.py          shared: one Radar group per venue (Vrankrijk, Joe's Garage, Molli Chaoot, MKZ)
  _stager.py         shared: Stager shop JSON-LD (Nachbar, Radion, Splendor, Cinetol) – check a venue's ticket
                     links for '<org>.stager.co/shop/<shop>' first: full agenda with exact times
  _celebratix.py     shared: Celebratix ticket-shop list JSON (BRET, Club RAUM) – look for a widget's
                     data-channel; the per-event endpoint is behind DataDome, never use it
  _nuxt.py           evaluates Nuxt `window.__NUXT__` payloads with node (Rialto, ITA)
  _tribe.py          shared: WordPress 'The Events Calendar' iCal feeds (Comedy Café, Maloe Melo)
  _cards.py          generic HTML 'cards' parser (date/time/price/status from card text; Orgelpark, Pllek, …);
                     fetch_detail_times/apply_detail_times: time from the event page for date-only cards
                     (venue-specific regex, e.g. Westergas 'Tijd: 23:00 - 05:00', Mediamatic '3 Dec 2026 19:00 -21:00')
recurring.json       hand-edited weekly items (food nights at places without an agenda, e.g. De Sering)
overrides.json       per-event corrections (category/title/status/hide…) applied by run.py – see QA.md
QA.md                daily quality-check procedure (scheduled Claude task)
venues.json          map coordinates per venue name (venues / aliases / not_on_map) – see "Map view"
instagram/           accounts.json (who to follow), fetch.py (official Graph API 'Business Discovery',
                     run by workflows/instagram.yml daily → branch instagram-inbox), PROCESS.md (daily cloud
                     Claude task reads posters → events.json), events.json (read by scrapers/instagram.py);
                     BROWSER_TASK.md = alternative: weekly task in the user's own logged-in Chrome
run.py               runs all scrapers, validates, dedupes, keeps 6 weeks, writes data/
ics.py               writes data/events.ics
checksite.py         opens the site like a visitor and checks that it works (before and after going live)
build.py             assembles _site/ (site/ + data) for GitHub Pages
site/                index.html, style.css, app.js, pils.js (lazy) + pils/ – plain JS, no build step, Dutch UI
pils/                Pilskaart backend: schema.sql (Supabase), fetch_places.py (OSM seed), README.md
tests/fixtures/      one raw sample per venue (exactly what fetch() returned)
RECON.md             data-source research per venue (method, difficulty, quirks)
```

## Commands

```bash
python -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt
python -m pytest -q                               # parsers vs fixtures (fast, offline)
python run.py                                     # all scrapers (~4–5 min, uses .cache/)
python run.py --only melkweg --save-fixtures -v   # one venue, refresh its fixture
python build.py && (cd _site && python -m http.server 8000)   # preview the site
```
Playwright: pinned `playwright==1.63.0` (matches the preinstalled Chromium here). In CI the
workflow runs `playwright install --with-deps chromium`. `_nuxt.py` needs `node` on PATH.

## Event schema (`scrapers/base.py: Event`)

| field | type | notes |
|---|---|---|
| `id` | str, required | `<module NAME>-<native id>`; stable across runs (use `make_id`) |
| `title` | str, required | clean text (use `clean()`), no "SOLD OUT" prefixes |
| `venue` | str, required | real venue name (Paradiso module yields Paradiso/Tolhuistuin/Bitterzoet/…) |
| `start` | aware datetime | Europe/Amsterdam; serialised as ISO 8601 with offset |
| `end` | datetime \| None | optional; must be ≥ start |
| `category` | `film \| music \| club \| talk \| theatre \| comedy \| jazz \| food \| other` | food = dinners, volkskeukens, eetcafé nights; comedy = stand-up, cabaret, improv (own filter since 1 Jan 2027, user wish) |
| `url` | str, required | event page (fallback: agenda page) |
| `status` | `normal \| sold_out \| cancelled \| moved` | waiting list counts as sold_out |
| `price` | str \| None | display text, e.g. `€ 15` or `€ 10,75–€ 25,00`, `gratis` |
| `image` | str \| None | absolute URL |
| `kind` | `event \| series \| weekly` | **series** = themed period/run spanning `start..end` ("Loopt nu" banner, all-day in ics); **weekly** = fixed recurring item, `subtitle` says when ("Vaste prik" row, not in ics) |
| `all_day` | bool | only the date is known (start is 00:00); site shows "–" |
| `free` | bool | free or donation-based entry; set centrally in run.py by `base.is_free()` (price "gratis"/€0/free/donation, or "gratis", "vrije toegang", "op donatie", "pay what you can" in title/subtitle). Site: only shown as "gratis" next to the event |
| `subtitle` | str \| None | company / support act / series name / hall |
| `source` | str | set by run.py = module NAME |

Validation (`Event.validate`) runs in run.py; invalid events are dropped with a warning.

## Ground rules / user preferences

- **Cinemas: no regular screenings.** Only specials (previews, Q&A, intro, live broadcasts, marathons,
  double bills, late-night) and themed periods as `kind="series"` (e.g. Filmhallen "Nineties",
  Rialto Shaw Brothers, Eye retrospectives). Filmhuis Cavia is all curated → everything counts.
- Theatre/film **runs** (many performances close together, `is_run`) → one series; monthly recurring
  shows stay individual events. Skip performances at other locations (tours). Exception: **ITA lists
  every performance** (user wish, `ita.GROUP_RUNS = False`).
- **Food** is its own category. Repeating food items (lunch/dinner/eetcafé) → `collapse_recurring` →
  kind="weekly". Places without an agenda but with fixed food nights go in `recurring.json`.
- Radar (squat.net) city-wide is declined by the user; per-venue Radar groups are fine (`_radar.py`,
  used for Vrankrijk and Joe's Garage, whose own sites show that same agenda). Don't use DJGuide (blocks automated access on
  purpose). Instagram only through the official Graph API with the user's own token (`instagram/`) –
  never scraping services, fake logins or browser tricks. For small clubs, look for a ticket shop with a feed first:
  `<name>.weticket.io` exposes `api.weticket.io/storefront/organizations/<uuid>/events.xml`;
  `<name>.stager.co/shop/<name>` has schema.org Event JSON-LD; WordPress "The Events Calendar" sites
  have `?post_type=tribe_events&ical=1`. Ticketswap is resale and answers bots with 403 (checked Dec 2026) – not used.
- **Never bypass bot protection** (Cloudflare Turnstile, "One moment, please…" pages, stealth tricks,
  UA spoofing to dodge blocks). The client raises `BlockedError` on such pages. A plain headless
  browser that passes a JS check (BunnyCDN `/csq/`) is fine. If a site blocks us: set `ENABLED = False`
  + `DISABLED_REASON`, document it in RECON.md and tell the user (Kriterion → Filmvandaag; LAB111 off).
- Be polite: use `Client` (identifying UA, delay, cache); keep request counts low (~230 per daily run,
  a handful per site). Instagram: official Graph API only (token in GitHub secrets IG_TOKEN/IG_USER_ID,
  permissions incl. instagram_manage_insights – without it business_discovery gives '(#10)').
- One scraper failing must never break the run – just raise; run.py logs it into status.json and keeps
  that source's events from the previous run (seen only in status.json; the site shows no list of sources, user wish Dec 2026). Empty responses are retried twice (10 s, 30 s); the workflow rebases + retries its data push so the fallback data is never lost.

## How to add a venue ("add venue X")

1. **Recon** (record in RECON.md table): look for, in this order: iCal/RSS or a public JSON API
   (page source, `wp-json`, `/fk-feed/`, Next `__NEXT_DATA__`/RSC, Nuxt `__NUXT__`, XHRs via
   Playwright) → JSON-LD → plain HTML → Playwright. Check bot protection with a plain request first.
2. **Module** `scrapers/<name>.py` (file name == `NAME`):
   ```python
   NAME = "venuename"          # id prefix + status key
   VENUE = "Display Name"      # default venue name
   HOMEPAGE = "https://…"      # goes into status.json
   # ENABLED = False; DISABLED_REASON = "…"   (optional)

   def fetch(client, today: date):        # network only; return str | list | dict (JSON-able)
       return client.get_json(URL)        # or get_text / post_json / render(url, wait_selector=…)

   def parse(raw, today: date) -> list[Event]:   # pure: no network, deterministic for a given today
       ...
   ```
   Keep `fetch()` output small (trim HTML to the relevant part) – it becomes the fixture.
   Reuse helpers: `clean`, `make_id`, `parse_iso(…, assume_local=)`, `local`, `infer_year`,
   `month_number` (NL/EN), `parse_hhmm`, `guess_category`, `parse_ics`, `is_run`, `run_span`.
   For yearless dates use `infer_year` (or weekday matching like `nieuweanita.resolve_date`).
3. **Fixture + test**: `python run.py --only <name> --save-fixtures -v`, then add `test_<name>` to
   `tests/test_venues.py` with a few concrete assertions (title, exact start, category, status).
   `tests/test_all_scrapers.py` automatically checks the module contract against the fixture.
   Fixture date is fixed: `FIXTURE_DATE = 2026-11-23` in `tests/conftest.py` – if you refresh
   fixtures on another day, update it and the dated assertions.
4. **Run & check**: `python -m pytest -q`, `python run.py --only <name>`, inspect `data/events.json`
   (counts per category/status, times in local time, no regular cinema screenings, no duplicates),
   `python build.py` and look at the site on a phone-sized viewport.
5. If the venue is also covered by an aggregator (jazzin), add it to `jazzin.OWN_SCRAPER_VENUES`.
6. Update the RECON.md table (method, difficulty, notes) and commit.

## Site filters

"Loopt nu" (kind=series) is collapsed by default (state remembered) and sits under the first day of the list (user wish Dec 2026). **Weekly items (kind=weekly) are shown as a
normal event on every day they run** (app.js `expandWeekly`, 6 weeks ahead, user wish Dec 2026: "Eten" must list
all food places on each day) – there is no separate "Vaste prik" list any more. Days/time are parsed from the
subtitle "Elke wo, do 12:00–14:00 · …" – keep that format in scrapers and recurring.json. Don't add a weekly
item that an aggregator already lists per day (Zaal 100: jazzin has wo/do separately → recurring.json only ma).
**Layout (Dec 2026)**: slim header (only the title that names the current view; no date or small line above it, user wish Jan 2027) and a **bottom tab bar** Lijst · Clubs · Pils · Feedback (floating pill ≥ 900 px). **Filters (user choice C, 23 Dec 2026)**: only the
eight categories without Club (`#cats`), two rows directly under the day strip; several can be on, remembered in
localStorage. They slide away behind the day strip while scrolling down and return after a small scroll up
(`bindCats`, user wish), but stay near the top and when a day is tapped; the day strip always stays. Filtering halfway down keeps the day in view (`keepDay`). The Filters button, the filter sheet, the venue filter and ★ favourite
venues were removed, and so was the search button (user wish, 23 Dec 2026; cafés in Pils can still be searched). Taal and Kleur
(Auto/Licht/Donker: `applyTheme()` in the head of index.html sets `data-theme` on <html>; dark CSS uses `[data-theme="dark"]`, never the media query)
are switches at the bottom of the Feedback menu (`.settings`). Design: only **beeld** is left (thin 5 px colour
bar above events without a picture); the switch "Weergave" with Programma was removed on 2 Jan 2027 (user wish). The list starts today (past days of yesterday's data are hidden).
Per day, timed events come first; date-only events (all_day) follow under a small "Tijd nog onbekend" heading
(user wish Dec 2026: they cluttered the top of each day). Better still: get the time from the source – many
venue pages show it (see `_cards.fetch_detail_times`, Lofi via its Weeztix shop JSON).
**Language switch** (user wish Dec 2026): bottom of the Feedback menu (Nederlands / English, remembered; without a choice the phone's language: nl → Dutch, anything else → English, user wish Dec 2026;
`?lang=en`). The site's own text is written in Dutch and translated by `tr()` via `EN_TEXT` in app.js (also used by
map.js); static text in index.html is marked `data-t` / `data-t-aria` / `data-t-title` / `data-t-ph`. Switching reloads
the page (dates via Intl `en-GB`). Event titles/descriptions stay as the venue wrote them; `localText()` only translates
our own "Elke wo, do …" subtitles and "gratis". New UI text: write it in Dutch and add the English to `EN_TEXT`. Say "deze knop", never "dit knopje" (user wish). Keep every text as short as possible: a few words, no explaining sentences (the user finds those "AI-achtig", said twice in Jan 2027).
Filters: categories only. The Wanneer (today/weekend/week), Clubavonden (on/only/off) and "€0 gratis" filters were
removed on 23 Dec 2026 (user wish: hardly used); the day strip jumps to a day, "Club" is a category, `free` stays in the data. `guess_category` only says "club" for real club words (clubnacht, DJ, techno…),
not for a bare "club" (Club Amsterdam Klezmer, book club).

## Clubs (tab 2, replaced Week 1 Jan 2027, user wish)

`?view=clubs` (old `?view=week` links open the list). Everything with category `club` is shown only here, not in Lijst and not as a filter; it stays in `events.ics`.
Mockup B (user choice): pink day strip + two posters next to each other per night (`renderClubs`, `clubNights`, `posterNode` in app.js). A night runs until 06:00 (`nightOf`), a party
without an end counts until 05:00, a 48-hour party stays under tonight; 23:59 is shown as 00:00. Posters are our own small copies (`posters.py` in the workflow → `_site/posters/`, field `poster` added by build.py;
the venues' files are up to 6 MB); the next three nights are fetched in the background (`preloadClubs`). No poster = tile in the club's own colour with the name of the night (`tileColor`, user choice F). Opens on the first night that has something.
**Poster view** (user choice A, 2 Jan 2027; `openPoster` in app.js): a tap lets the poster grow to the full screen with date, times, address + route, price, line-up and "Tickets"
(the venue's page; "Meer info" when sold out, free or from Instagram). Close: X, the phone's back, pull down, Esc. Closing (`fly`/`shut`, user 2 Jan 2027: was not smooth) starts from where the finger let go and lands exactly on the card;
only transform and opacity move, never size or layout. Uses `<hash>-l.webp`, a copy of twice the size, only fetched on opening.
**Line-ups and prices** (`scrapers/_clubinfo.py`, run by every `run.py`): line-up from the venue's own data or a title that is a list of names, never guessed; price incl. fees from the event
page, once a week per night (WeTicket, Club RAUM, Paradiso; Lofi via Weeztix, Melkweg via the snapshot), kept in `data/clubinfo.json`. Counts in `status.json → clubs` (QA.md).
`genre` (Melkweg, Bitterzoet, Thuishaven) and `about` (the club's own first sentences, ≤ 300 characters, `about()` leaves out house rules and sales talk) because the view felt empty
(user, 2 Jan 2027); little to tell = the poster takes the free room. Not possible: Shelter (fourvenues.com refuses bots), BRET (DataDome).

**Motion** (user wish 2 Jan 2027: like the Bierprijs/Pubquiz switch; short, calm, shows where things go; nothing bounces): `glide` (coloured day block slides, Clubs + Pubquiz),
`toNight`/`bindSwipe` (swipe between nights, only nights with something on), `moveList` (filters: what stays slides to its place), `fadeIn` (tabs, pictures), small press on cards (`:active`).
All in app.js, all off with reduced motion (`calm`).

## Feedback tab (tab 4, replaced Bewaard Dec 2026)

`?view=feedback`, title "Wat mis je?": three buttons (event of plek / functie / algemene feedback) → short form (text; a link only for
event/plek; no name, user wish) → "Bedankt!". Code: `bindFeedback()` in app.js. Stored in Supabase table `feedback` (`pils/feedback.sql`, also in
schema.sql): insert-only, 5/hour per IP hash, 200/day; nobody can read it through the site, the owner reads it in the Table Editor.
The flag next to a price in the café sheet (`flagBtn` in pils.js, second tap confirms) writes kind 'prijs' to the same table; the price stays until the owner hides the report.
Every message is mailed to the owner by trigger `feedback_mail` (pg_net → Resend; key and address only in Supabase Vault as `resend_key` / `feedback_mail`; without them no mail).
Saving events (☆, "Alleen bewaard") was removed on 23 Dec 2026 (user wish); old `?view=bewaard` links open the list.

## Pils (tab 3, replaced the event map Dec 2026)

Crowd-sourced beer prices: "what does a vaasje cost in every café in Amsterdam" (user idea Dec 2026; the event
map was hardly used – it is kept on branch `bewaard/eventkaart-2026-12` to restore). `?view=pils` (old `?view=kaart`
links land here too; internal view id stays "map"). `app.js` lazy-loads Leaflet 1.9.4 + `site/pils/config.js` +
`site/pils.js` – in the background ~1.5 s after the agenda shows (`preloadPils`, also cafés/prices; then the whole map is drawn invisibly at its real size, `warm()` + `.warming`, user wish Jan 2027; skipped with data saver), so the tab opens fast. Agenda filters are hidden in this view. Details and setup: `pils/README.md`.
- Cafés: `site/pils/places.json` (~770; OSM amenity=bar|pub|biergarten|nightclub + craft=brewery with a name, plus
  the agenda's own venues from venues.json – Pllek, Paradiso, … are often tagged restaurant/theatre in OSM – with
  id "u-"+uuid5; seeded by `pils/fetch_places.py`, OSM addr:* → "addr"; ODbL attribution) + cafés visitors add
  (Supabase `places`). The header button reads "+ Plek toevoegen".
- Prices: Supabase (`pils/schema.sql`): anyone may INSERT (no accounts), nobody may update/delete; the owner sets
  `hidden = true` afterwards. Sizes (user wish Dec 2026, pils/sizes.sql): vaasje 25 cl (default), pint 50 cl, or any other glass as `cl<n>` ('cl40' = 0,4 l; form button "Andere maat"); fluitje was removed. Pint/Andere maat only show once the SQL has run (`sizesOn` probe).
  Price € 1–15, happy-hour flag, optional brand, "Klopt nog" = a confirming report. Limits in a trigger: 20/hour per
  IP hash, same café+size once per 10 min, 5 new cafés/hour. Map/list show `pils_prices` = median (percentile_disc)
  of the last 10 visible reports per café/size within 18 months. Map and Top show a café's vaasje; only without one the pint, then another size, always with the size next to the price
  ("€ 6,50 pint", user wish). Ranking/colour go by price per litre; no per-litre toggle, no "nearby"
  (user wish Dec 2026). Colour buckets in €/l: < 12, 14, 16, 18, ≥ 18. Adding = the "+" in the header (search a
  café → price form; "Café staat er niet bij?" → tap the map; long-press works too). In that tap-the-map step a hint floats
  over the map with a "Mijn locatie" button (flies to you at zoom 18; automatic when location is already allowed).
- `site/pils/config.js` holds the REST base + public anon key (safe to publish); empty = read-only cafés.
  The update workflow pings the API daily so the free project doesn't pause.
- Visitor text (café names, brands) is only ever set with textContent.
- Typing on phones (app.js `fixViewport`): while the keyboard is open (`html.kb-open`, `--kb`, `--vvh` from visualViewport)
  the café sheet sits on top of the keyboard and the focused field scrolls into view; the tab bar hides.
  Fields focus inside the tap (iOS only opens the keyboard then); Enter: price/brand → Opslaan, note → name, name → Plaatsen,
  café search → closes the keyboard. While a new price is typed (`.pricing`) notes/recent reports hide so the form fits.
- After a saved price: `cheers()` – the screen fills with beer (foam, bubbles, "Proost!") and drains away in ~2.6 s
  (pointer-events none; reduced motion = light flash only) (user idea Dec 2026).
- Aanpassen / Weghalen (pils/edit.sql, also in schema.sql): each report/note carries a random `edit_key` kept only in
  this browser (localStorage `pilsMine`, 24 h); RPC `pils_retract(key)` sets hidden+retracted within 24 h, retracted rows
  don't count for the 10-minute rule. UI is icons, hardly any text (user wish): note step "€ x staat erop ✓" + pencil; café sheet
  "Jouw prijs € x" + pencil + trash (first tap turns it into a red "Weghalen?") / "Jouw notitie" + trash. Aanpassen = filled-in form; saving
  retracts the old report and adds the new one. Until the SQL has run (`editOn` probe) none of this shows.
- Design (Dec 2026, unslop direction A + B/D): calm light base map in every theme = OpenFreeMap "positron" vector
  tiles drawn by MapLibre GL 4.7.1 inside Leaflet (`site/vendor/leaflet-maplibre-gl.js`, vendored) with blue water /
  green parks, starts at zoom 13 for both layers, so switching to Pubquiz never moves or reloads the map (user wish Jan 2027), locked to Amsterdam + margin (`BOUNDS` in pils.js, minZoom 11; user wish Dec 2026); fallback OSM raster with a CSS filter. Flat white price tags, price text in the bucket colour, no legend; cafés without a price are quiet grey
  dots, shown only with the "Alle cafés" switch next to Kaart/Top (off by default, remembered as pilsAll; search still finds every café) (user wish Dec 2026); search hits get a name tag. Prices older than a year are faded ("laatst gemeld in
  <maand>"). Café sheet (Dec 2026): half height, the café gets a dark tag on the map and is panned above the sheet; big price in the bucket colour + 'vaasje · <brand of the latest report>' (else '25 cl'), no counts/ranking; buttons 'Klopt nog ✓' / 'Andere prijs' in a soft beer yellow (no black); the form (price field, Vaasje/Pint/Andere maat switch, Happy hour + '+ Merk' chips, Opslaan disabled until a valid amount) is open at once for cafés without a price; route/share/close icons; share link ?view=pils&cafe=<id>. After a report: the price tag flashes and the sheet asks "Notitie achterlaten?" (placeholder "I got absolutely plastered here", ≤ 140 chars, no links) then "Je naam erbij?" (optional, remembered as pilsName) – both skippable; notes live in Supabase `notes` (pils/notes.sql, also in schema.sql; insert-only, 10/hour per IP hash, one per café per 10 min, view `pils_notes`); the café sheet shows the latest note as a quote under the price and the others under "Meer notities", with name but no date. Until the table exists (`notesOn` probe) the note step is skipped and a toast is shown instead. Optional ◎ button shows the phone's location as a dot
  (nothing stored). A one-time intro (**switched off since 23 Dec 2026, user wish; code kept, `ANNOUNCE_ON = true` brings it back**; app.js `ANNOUNCE`, remembered in localStorage): a card with a big NIEUW → "Laat zien" dims the page and puts a pulsing spotlight + "Tik op Pils" on the Pils tab → the map opens and four short tour cards with a small picture each explain it (map, tap a price, add a price, Top; Volgende or swipe; `TOUR`). Already on Pils: the tour starts at once and a dot on the
  Pils tab until it has been opened.
  Pils opens on the map (user wish Dec 2026); the second segment "Top" is a plain ranked list "Goedkoop bier vind je
  hier" (ten cheapest with address, colour only on the podium prices; the chalkboard was dropped), "Net gemeld"
  (latest reports), then the rest. Search (user choice B, 23 Dec 2026): a magnifier next to Kaart/Top, map only; a tap turns the whole row into the field
  (`findOpen` in pils.js), "Klaar" clears it and brings the row back; an empty field closes by itself. No attribution over the map: it sits at the bottom of the Feedback view
  (`#map-credits`, agreed with them by the user), and the agenda footer is hidden in the Pils view.

**Pubquiz layer** (user wish 1 Jan 2027, mockup A): switch "Bierprijs | Pubquiz" on the map (`setLayer` in pils.js, always opens on Bierprijs); day buttons with
real dates, four weeks ahead, next to the search (`drawDays`, user choice 1 Jan 2027: no "Ma/Di" on the map); the map shows only the quizzes that are certain on that date
("third Tuesday" only on that Tuesday; "every other week" without dates only via search) as blue tags with the time ("?" = unknown); searching finds every quiz café, whatever the day.
Button "Alleen Engels" bottom left (`onlyEn`, remembered, off by default; user wish) keeps only quizzes whose `lang` has EN. Data: `site/pils/quizzes.json`, filled by our own weekly search of ~800 café sites + Instagram (Graph API) in `pils/quiz/`
(README.md there; workflow quiz.yml; reviewed by the scheduled Claude task). No way for visitors to add one (user wish): "+ Plek toevoegen" and Kaart/Top are hidden in this layer
and the page title reads "Pubquiz" (user wish). 
Switching is animated (user wish 1 Jan 2027: `smoothSwitch`, `swapTags` in pils.js): the coloured block glides, old tags shrink, new ones pop up from the middle; off with reduced motion.
The café sheet shows the beer price under the address when it is known (user choice); a tap opens the café in Bierprijs.
Keep that sheet short (user wish): language as "NL"/"EN", no "language not stated", no source or check date.
Share link: `?view=pils&laag=quiz&cafe=<id>`.

`venues.json` (venue coordinates) is still kept up to date for the agenda data (`unmapped_venues`), but no view
shows it any more.

## Own domain (move to mokumagenda.nl, Dec 2026)

Domain at STRATO, DNS points to GitHub Pages (A/AAAA apex, `www` CNAME, a `_github-pages-challenge-…` TXT that must stay).
The repo was renamed `amsterdam-agenda` → `mokumagenda` on 23 Dec 2026. A cloud session may still start with `origin` on the old name:
check `git remote -v` before pulling or pushing, it must be `danielschaaf341/mokumagenda` (`git remote set-url origin …`). The small repo `danielschaaf341/amsterdam-agenda` serves only
`moved/` (English "We've moved" page for old home-screen apps) at the old address: never push the agenda there. The app name is Mokumagenda.
`homeScreenSheet()` in app.js: phones on the new domain, outside the installed app, once get "Zet mokumagenda op je beginscherm"
(Safari 27: ≡ in the address bar → Share → View More → Add to Home Screen, per the user's screenshots; Safari 26: ••• right of the bar, then the same;; older iPhones: Share → Add;
Android: menu, or an install button where the browser offers one; the whole sheet follows the phone's language, not the site's). Steps per browser (researched Dec 2026). iPhone: Chrome + Firefox = share button in the address bar → Add; DuckDuckGo/Edge/Opera = menu → Share → Add
(their share sheet gets the web view, iOS 16.4+), each with a "Not working? Open in Safari" link; Brave deliberately has no Add to Home Screen, and browsers inside apps
can't either → only "Open in Safari". Android: Chrome/Brave "Install and create shortcut" → "Install" (Google help), Firefox ⋮ → More → "Add app to Home screen",
Edge "Add to phone", Samsung "Add page to" → "Home screen", Opera "Add to" → "Home screen", DuckDuckGo "Add to Home Screen"; in-app → "Open in your browser".
Only numbered steps (user wish 1 Jan 2027: the bouncing arrow, the yellow first step and the extra hint did not work well).
The farewell page opens Safari itself via `x-safari-https://` (works on the user's iPhone); `?van=oud` always shows it (the old app is only mentioned on the farewell page).

## Visitor counter

GoatCounter (`mokumagenda.goatcounter.com`, the user's account, Dec 2026): `countView()` in app.js sends one image ping per opened tab
(/lijst, /clubs, /pils, /feedback) plus event `app` when started from the home screen. Events via `tally()` (also used by pils.js), each once per visit: `bezoek` (= the number of visits, ~8 h; the user chose to keep it at 8 h, no per-day counter in the site), `klik: <venue>`, `delen: event/café`,
`gebruikt: filter wat`, `pils: café geopend / prijs gemeld / prijs bevestigd`. Never what someone typed. Only on mokumagenda.nl, never in automated browsers;
no cookies, no script of theirs. Unique = recognised for ~8 hours, so not strictly per day.
Owner's devices: five taps on "Bijgewerkt …" (footer of the list) = not counted on that device (`nocount`), five more = counted again.

## App, share link, dedupe, notifications

- **Findable in Google** (user wish, 23 Dec 2026; was noindex before): title, description, canonical and og: tags in index.html, plus
  `site/robots.txt` and `site/sitemap.xml` (one URL). The farewell page in `moved/` stays noindex.
- **Installable app (PWA)**: `site/manifest.webmanifest`, `site/icons/`, `site/sw.js`. **Works offline after one visit** (user wish 2 Jan 2027):
  the page opens from the saved copy at once (a new version shows at the **second** opening), events/cafés/quizzes fresh from the network, the saved copy when there is none or it takes > 3.5 s; `?v=` files, posters, fonts, Leaflet and map tiles
  saved first; beer prices: the last ones. A page is only saved together with all files it names (`savePage`). Small "Offline" next to the title (`html.offline`). Footer shows install tips
  (+ an install button where the browser fires `beforeinstallprompt`). Bump `CACHE` in sw.js only when the
  cache layout changes – content updates arrive anyway (network-first).
  Icon (user choice 1 Jan 2027): two canal houses forming an M with one yellow window; source `site/icons/icon.svg`, PNGs next to it (maskable = drawn at 84 %).
  In the app (user choice): next to the title, opening screen (`#splash`, once per session, at least 2 s in sight; one still picture, only the yellow window lights up after 1 s (no flicker), the word is a drawing in the SVG, its spot is fixed in px for the height of last time (`splashHeight`), in the middle of the whole screen including the status bar (the iPhone changes the height while opening); quick fade, no sliding (user wish); on leaving it is no longer `fixed`, so iOS recolours the status bar along with it; map scripts, cafés and club posters load behind it), home screen popup, and "Niemand thuis" with both lights out for an empty list.
  Changed the icon? Raise `?v=` in index.html and the manifest, phones keep old ones for long.
- **Page and scripts always from the same build** (2 Jan 2027: a new index.html with a script the phone still had for 10 minutes left the app empty):
  build.py adds `?v=<hash>` to style.css and the scripts (`version_assets`; a new script in the site must be listed there), sw.js always checks the page with
  the server, and a small script in index.html reloads everything once when the app breaks before `window.appReady`.
- **Site check** (user wish 2 Jan 2027): `checksite.py` opens the site as a phone (list, filter, clubs + poster view, map, feedback, second visit, offline) in the update workflow:
  before the deploy on `_site` (fails = nothing goes live; also tests the live version with the new events.json, because phones open their saved app first) and afterwards on
  mokumagenda.nl. Broken → GitHub issue `site-kapot` (e-mail to the owner), closed by itself. Run `python checksite.py _site` before every push that touches `site/`.
  Changed an element it uses (#list .ev, .poster, .pv, .pm, .fb-row, #pils-days)? Change the check too.
- **Share button**: the standard share icon on each event in the list
  opens the phone's share sheet (`navigator.share({url})` – only the link, no pre-written message); without
  Web Share (most desktops) it opens WhatsApp (`wa.me/?text=<url>`). User wish Dec 2026. The Spotify/YouTube
  listen links were removed on request.
- **Past events**: events that started > 2 h ago are hidden (`isOver` in app.js) unless their `end` is still
  ahead; series and all-day items stay for the whole day.
- **Dedupe** (`run.py: dedupe`): exact duplicates, then cross-source merges: same venue (incl. venues.json
  aliases), same day, ≤ 90 min apart, `similar_titles()`. The venue's own scraper beats `AGGREGATORS`
  (jazzin, amsterdamalternative, instagram); price/image/subtitle are filled in from the dropped copy.
  Two items from the **same** source are never merged (matinee + evening shows).
- **Broken-source notification**: status.json keeps `fail_streak` per source; `notify.py` (workflow step,
  `GH_TOKEN`) opens one issue labelled `bron-kapot` when a source failed ≥ 2 runs in a row, comments when
  a new one breaks, closes it when all work again. `python notify.py --dry-run` prints the text.
- `MAY_BE_EMPTY = True` on a module: 0 events is not an error (small venues with empty agendas).
- **Quality check** (QA.md): `overrides.json` corrections per event id are applied after every scrape
  (`run.apply_overrides`; invalid ones are ignored, `hide` drops the event). Every event carries `added`
  (first-seen date); the Claude task (every 3 days) reviews events added since `_last_review`. Systematic errors are
  fixed in scrapers/base rules instead. Venues marked "buiten Amsterdam" in venues.json are dropped.

## Quirks worth remembering

- jazzin renumbered all its events on 2026-12-05 → jazzin ids are a hash of venue + start + title
  (not the native id), so overrides keep working; exact repeats in its feed are dropped.
- De Balie `vo.date_time_raw` says `+00:00` but is local time → `parse_iso(…, assume_local=True)`.
- Melkweg `isPublished: false` means "ticket sale closed" (sold out/cancelled), not hidden.
- Paradiso GraphQL: `site=paradisoNederlands`, paginate with `searchAfter` = last `sort`;
  public token from paradiso.nl JS (use approved by the user).
- De Nieuwe Anita homepage grid is unreliable → REST list + detail pages (weekday pins the year).
- Peppered theatres list tour dates elsewhere; `data-event-start` on order buttons is exact.
- Rialto 'verwacht' programs are placeholders (00:00, location "Onbekend.") → not events.
- jazzin's De Richel data was wrong (invented café nights, duplicate titles) → `richel.py` (WP REST
  `evenementen` + detail pages for time/price); De Richel is in `jazzin.OWN_SCRAPER_VENUES`.
- Melkweg serves GitHub Actions an empty 200 page → `melkweg.URLS` tries /en/ and no-www too, then falls back
  to `snapshots/melkweg.json` (≤ 7 days old, so one missed task run is no problem), which the Claude task (every 3 days) writes with
  `python -m scrapers.melkweg --snapshot` (Melkweg doesn't block the cloud session).
- Club Annie (Melkweg's club across the street) is only recognisable by "locations" on the event page: the snapshot looks that up once
  per new event (≤ 45 days ahead) and `fetch()` reuses it. An Annie night announced since the last snapshot shows as Melkweg until then.
- Meervaart's JSON-LD says EventCancelled for sold-out shows → `meervaart.py` uses the visible label.
- Workflow guard: GitHub starts cron jobs hours late; scheduled runs proceed unless data/events.json was
  already generated today (Amsterdam). Quote step names that contain a colon (YAML!).
- Lofi's JSON-LD has dates only; times come from its Weeztix shop: `weeztix.shop/<code>` 302 →
  `shop.weeztix.com/<uuid>` → public JSON `shop.api.openticket.tech/<uuid>/data` (`Client.redirect_target`).
- Boom Chicago sells via FareHarbor (JS widget, no open feed) → its dated specials stay date-only.
- '23:59' starts (Nachbar, Paradiso, Melkweg club nights) are the venues' own notation for "from midnight".
- Radar descriptions: only clear phrases count as free ("donation", "free entry"); "collecting
  DONATIONS for …" (plural, a donation drive) does not.
