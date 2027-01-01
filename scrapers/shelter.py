"""Shelter (under the A'DAM tower, Noord) – its own site lists the whole programme since late 2026 (HTML, /#events).

One card per night: date ('01.01' + data-month '2027-01'), title, two rooms with times, artists. Many nights are just called
'Club Night' → the first artists become the title. Tickets run through fourvenues.com, which refuses bots: only linked, never read.
"""
from __future__ import annotations

import re
from datetime import date, datetime, timedelta

from bs4 import BeautifulSoup

from ._clubinfo import names
from .base import Event, clean, local, make_id, parse_hhmm

NAME = "shelter"
VENUE = "Shelter"
HOMEPAGE = "https://shelteramsterdam.nl/"


def fetch(client, today: date) -> list[dict]:
    out, seen = [], set()
    for card in BeautifulSoup(client.get_text(HOMEPAGE), "html.parser").select("article.event[data-month]"):
        day = card.select_one(".event-date__value")
        title = card.select_one(".event-title")
        if not day or not title:
            continue
        key = (card["data-month"], clean(day.get_text()))           # the page holds a phone and a desktop copy of every card
        if key in seen:
            continue
        seen.add(key)
        link = card.select_one("a[href]")
        out.append({"month": key[0], "day": key[1], "title": clean(title.get_text(" ")), "url": link["href"] if link else None,
                    "times": [clean(t.get_text()) for t in card.select(".event-room-title-time")],
                    "artists": [clean(a.get_text(" ")) for a in card.select(".event-artist")]})
    if not out:
        raise RuntimeError("no events found")
    return out


def parse(raw: list[dict], today: date) -> list[Event]:
    out = []
    for c in raw:
        m = re.match(r"(\d{1,2})\.(\d{1,2})$", c["day"])
        spans = [re.findall(r"\d{1,2}:\d{2}", t) for t in c["times"]]
        spans = [s for s in spans if len(s) == 2]
        if not m or not spans:
            continue
        d = date(int(c["month"][:4]), int(m.group(2)), int(m.group(1)))
        start = local(datetime.combine(d, parse_hhmm(spans[0][0])))
        end = max(local(datetime.combine(d + timedelta(days=1), parse_hhmm(s[1]))) for s in spans)
        artists = [a for a in c["artists"] if a]
        generic = c["title"].lower() in ("club night", "")
        title = ", ".join(artists[:3]) if generic and artists else c["title"] or "Club Night"
        rest = artists[3:] if generic else artists
        out.append(Event(id=make_id(NAME, f"{d:%Y%m%d}"), title=title, subtitle=", ".join(rest) or None, venue=VENUE, start=start,
                         end=end, url=c["url"] or HOMEPAGE, category="club", lineup=names(artists)))
    return out
