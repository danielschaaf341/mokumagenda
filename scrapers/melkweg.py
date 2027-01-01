"""Melkweg. Source: the full agenda embedded as JSON in __NEXT_DATA__ on /nl/agenda/ (one request)."""
from __future__ import annotations

import json
import re
import sys
from datetime import date, datetime, timedelta
from pathlib import Path

from bs4 import BeautifulSoup

from ._clubinfo import about, euro, genre, split_list
from .base import Event, clean, guess_category, make_id, parse_iso

NAME = "melkweg"
VENUE = "Melkweg"
ANNIE = "Club Annie"          # Melkweg's club across the street (Lijnbaansgracht 238), opened Oct 2026
HOMEPAGE = "https://www.melkweg.nl/nl/agenda/"

PROFILE_CATEGORY = {
    "concert": "music", "clubnacht": "club", "film": "film", "expositie": "other",
    "festival": "music", "theater": "theatre", "talk": "talk", "lezing": "talk",
}


# From GitHub Actions the agenda page often comes back as an empty 200 (CloudFront); try the same
# agenda under its other addresses before giving up (run.py then keeps last week's Melkweg events).
URLS = (HOMEPAGE, "https://www.melkweg.nl/en/agenda/", "https://melkweg.nl/nl/agenda/")


# Fallback for GitHub Actions: the Claude task (every 3 days) (which Melkweg does not block) saves a trimmed copy
# of the agenda here with `python -m scrapers.melkweg --snapshot`; used when it is at most 7 days old
# (the task runs every 3 days, so one or even two missed runs still leave a usable copy).
SNAPSHOT = Path(__file__).resolve().parent.parent / "snapshots" / "melkweg.json"
SNAPSHOT_MAX_AGE = timedelta(days=7)
KEEP = ("name", "startTime", "startDate", "endDate", "isPrivateEvent", "profile", "tags", "isCancelled",
        "isMovedToNewDate", "isSoldOut", "isMultiDayEvent", "artists", "url", "locations", "prices", "about")
LOCATION_DAYS = 45            # how far ahead the snapshot looks up the hall on the event page


def _live(client) -> str:
    sizes = []
    for url in URLS:
        html = client.get_text(url)
        if "__NEXT_DATA__" in html:
            return html
        sizes.append(f"{url} → {len(html)} bytes")
    raise ValueError("no __NEXT_DATA__ on any Melkweg agenda URL: " + "; ".join(sizes))


def _wrap(events: list[dict]) -> str:
    data = {"props": {"pageProps": {"pageData": {"attributes": {"content": [
        {"attributes": {"initialEvents": events}}]}}}}}
    return '<script id="__NEXT_DATA__" type="application/json">' + json.dumps(data, ensure_ascii=False) + "</script>"


def _known_locations() -> dict:
    """Hall per event id from the last snapshot (the agenda itself doesn't say; only event pages do)."""
    if not SNAPSHOT.exists():
        return {}
    return {str(e["id"]): e["attributes"]["locations"] for e in json.loads(SNAPSHOT.read_text()).get("events", [])
            if e["attributes"].get("locations")}


def _known_info() -> dict:
    """Prices and text per club night from the last snapshot."""
    if not SNAPSHOT.exists():
        return {}
    return {str(e["id"]): {"prices": e["attributes"]["prices"], "about": e["attributes"]["about"]}
            for e in json.loads(SNAPSHOT.read_text()).get("events", []) if "about" in e["attributes"]}


def page_prices(html: str) -> list[int]:
    """Cents per ticket shown on an event page ('ticketPrices'), without members' and hidden ones."""
    out = []
    m = re.search(r'"ticketPrices":(\{(?:[^{}]|\{[^{}]*\})*\})', html.replace('\\"', '"'))
    for t in (json.loads(m.group(1)) if m else {}).values():
        p = re.search(r"(\d+)(?:[.,](\d\d?))?", str(t.get("price") or "")) if isinstance(t, dict) and t.get("show") and not t.get("membership_required") else None
        if p:
            out.append(int(p.group(1)) * 100 + int((p.group(2) or "0").ljust(2, "0")))
    return sorted(set(out))


def page_about(html: str) -> str | None:
    soup = BeautifulSoup(html, "html.parser")
    for t in soup(["script", "style", "nav", "footer", "header"]):
        t.decompose()
    return about(p.get_text(" ") for p in soup.select("main p") or soup.select("p"))


def _slim(item: dict, locations: dict, info: dict | None = None) -> dict:
    a = item["attributes"]
    images = (a.get("media") or {}).get("featuredImage") or []
    slim = {k: a[k] for k in KEEP if k in a}
    if images:
        slim["media"] = {"featuredImage": [{"filename": images[0]["filename"]}]}
    if str(item["id"]) in locations:
        slim["locations"] = locations[str(item["id"])]
    slim.update((info or {}).get(str(item["id"]), {}))
    return {"id": item["id"], "attributes": slim}


def fetch(client, today: date) -> str:
    try:
        known, info = _known_locations(), _known_info()
        return _wrap([_slim(item, known, info) for item in _initial_events(_live(client))])
    except Exception as exc:
        if SNAPSHOT.exists():
            snap = json.loads(SNAPSHOT.read_text())
            age = datetime.now() - datetime.fromisoformat(snap["fetched"])
            if age <= SNAPSHOT_MAX_AGE and snap.get("events"):
                return _wrap(snap["events"])
        raise exc


def snapshot(client, today: date) -> int:
    """Save the upcoming agenda (trimmed to the fields parse() uses) to SNAPSHOT; returns the count."""
    events, known, info = [], _known_locations(), _known_info()
    until = (today + timedelta(days=LOCATION_DAYS)).isoformat()
    for item in _initial_events(_live(client)):
        a = item["attributes"]
        if (a.get("endDate") or a.get("startDate") or "")[:10] < today.isoformat():
            continue
        club = (a.get("profile") or "").lower() == "clubnacht"
        if (str(item["id"]) not in known or club and str(item["id"]) not in info) and (a.get("startDate") or "")[:10] <= until:
            try:  # one request per new event; later snapshots reuse it
                page = client.get_text("https://www.melkweg.nl" + a["url"])
                if club:
                    info[str(item["id"])] = {"prices": page_prices(page), "about": page_about(page)}
                m = re.search(r'"locations":\[(.*?)\]', page.replace('\\"', '"'))
                known[str(item["id"])] = json.loads(f"[{m.group(1)}]") if m else []
            except Exception as exc:  # a missing hall is no reason to lose the snapshot
                print(f"no location for {a['url']}: {exc}", file=sys.stderr)
        events.append(_slim(item, known, info))
    SNAPSHOT.parent.mkdir(exist_ok=True)
    SNAPSHOT.write_text(json.dumps({"fetched": datetime.now().isoformat(timespec="seconds"), "events": events},
                                   ensure_ascii=False, separators=(",", ":")) + "\n")
    return len(events)


def _initial_events(html: str) -> list[dict]:
    m = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', html, re.S)
    if not m:
        title = re.search(r"<title[^>]*>(.*?)</title>", html, re.S)
        raise ValueError(f"no __NEXT_DATA__ on Melkweg agenda page (got {len(html)} bytes, "
                         f"title {clean(title.group(1))[:80] if title else '–'!r})")
    data = json.loads(m.group(1))
    for block in data["props"]["pageProps"]["pageData"]["attributes"]["content"]:
        events = (block.get("attributes") or {}).get("initialEvents")
        if events:
            return events
    raise ValueError("no initialEvents block in Melkweg __NEXT_DATA__")


def parse(raw: str, today: date) -> list[Event]:
    out = []
    for item in _initial_events(raw):
        a = item["attributes"]
        # NB: isPublished=False means "ticket sale closed" (sold out / cancelled), not hidden.
        if a.get("isPrivateEvent"):
            continue
        title = clean(a["name"])
        start = parse_iso(a.get("startTime") or a["startDate"])
        end = parse_iso(a["endDate"]) if a.get("endDate") else None
        if end and end < start:
            end = None
        profile = (a.get("profile") or "").lower()
        tags = " ".join(a.get("tags") or [])
        category = PROFILE_CATEGORY.get(profile) or guess_category(f"{title} {tags}")
        # 'Jazz' tag (not 'Jazzy' = hiphop with a jazz feel) upgrades concerts only, not a film/club night about jazz
        if category in ("music", "other") and any(t.lower() == "jazz" for t in a.get("tags") or []):
            category = "jazz"
        if a.get("isCancelled"):
            status = "cancelled"
        elif a.get("isMovedToNewDate"):
            status = "moved"
        elif a.get("isSoldOut"):
            status = "sold_out"
        else:
            status = "normal"
        images = (a.get("media") or {}).get("featuredImage") or []
        multi_day = bool(a.get("isMultiDayEvent")) and end and (end - start).days >= 2
        out.append(Event(
            id=make_id(NAME, item["id"]),
            title=title,
            subtitle=clean(a.get("artists")) or None,
            venue=ANNIE if any("annie" in str(x).lower() for x in a.get("locations") or []) else VENUE,
            start=start,
            end=end,
            url="https://www.melkweg.nl" + a["url"],
            category=category,
            status=status,
            image=images[0]["filename"] if images else None,
            genre=genre(a.get("tags") or []) if category == "club" else None,
            about=a.get("about") if category == "club" else None,
            price=euro(a["prices"]) if a.get("prices") and category == "club" else None,
            lineup=split_list(clean(a.get("artists"))) if category == "club" and " / " in (a.get("artists") or "") else None,
            kind="series" if multi_day else "event",
        ))
    return out


if __name__ == "__main__" and "--snapshot" in sys.argv:
    from scrapers.http import Client  # noqa: E402
    c = Client(use_cache=False)
    try:
        print(f"Melkweg snapshot: {snapshot(c, date.today())} events → {SNAPSHOT}")
    finally:
        c.close()
