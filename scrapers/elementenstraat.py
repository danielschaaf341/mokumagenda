"""Warehouse Elementenstraat (West) – HTML list on /events (Webflow): title, date, time, line-up, ticket link."""
from __future__ import annotations

import re
from datetime import date, datetime, timedelta

from bs4 import BeautifulSoup

from ._clubinfo import split_list
from .base import Event, clean, local, make_id, parse_hhmm

NAME = "elementenstraat"
VENUE = "Warehouse Elementenstraat"
HOMEPAGE = "https://elementenstraat.nl/events"
MAY_BE_EMPTY = True  # a few big nights a month; after New Year's Eve the list can be empty for weeks


def fetch(client, today: date) -> list[dict]:
    soup = BeautifulSoup(client.get_text(HOMEPAGE), "html.parser")
    if "upcoming events" not in soup.get_text(" ").lower():
        raise RuntimeError("no 'Upcoming events' on the page (site changed?)")
    out = []
    for a in soup.select("a.event-list_item"):
        cells = a.select(".event-list_date")
        out.append({"title": clean(a.select_one(".is-event").get_text(" ")) if a.select_one(".is-event") else "",
                    "when": [clean(c.get_text(" ")) for c in cells],
                    "lineup": clean(a.select_one(".event-list_ticket .truncate").get_text(" ")) if a.select_one(".event-list_ticket .truncate") else "",
                    "url": (a.get("href") or "").split("?")[0]})
    return out


def parse(raw: list[dict], today: date) -> list[Event]:
    out, seen = [], set()
    for c in raw:
        text = " ".join(c["when"])
        m = re.search(r"(\d{1,2}) ?\. ?(\d{1,2}) ?\. ?(20\d\d)", text)
        times = re.findall(r"\d{1,2}:\d{2}", text)
        if not m or not c["title"] or len(times) < 2:               # the phone copy of each row has no time
            continue
        d = date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
        start, end = (local(datetime.combine(d, parse_hhmm(t))) for t in times[:2])
        if end <= start:
            end = local(datetime.combine(d + timedelta(days=1), parse_hhmm(times[1])))
        slug = re.sub(r"[^a-z0-9]+", "-", c["title"].lower()).strip("-")
        if (slug, d) in seen:
            continue
        seen.add((slug, d))
        out.append(Event(id=make_id(NAME, f"{slug}-{d:%Y%m%d}"), title=c["title"], subtitle=c["lineup"] or None, venue=VENUE, start=start,
                         end=end, url=c["url"] if c["url"].startswith("http") else HOMEPAGE, category="club", lineup=split_list(c["lineup"]) if "," in c["lineup"] else None))
    return out
