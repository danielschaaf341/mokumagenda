"""Conservatorium van Amsterdam (Oosterdokseiland) – student concerts, recitals, young talent.

Source: HTML cards on /agenda/. Only concerts in its own building: the same list also has concerts at the
Muziekgebouw (own scraper), in churches and outside Amsterdam.
"""
from __future__ import annotations

import re
from datetime import date, datetime

from bs4 import BeautifulSoup

from .base import Event, clean, local, make_id

NAME = "conservatorium"
VENUE = "Conservatorium van Amsterdam"
HOMEPAGE = "https://www.conservatoriumvanamsterdam.nl/agenda/"
BASE = "https://www.conservatoriumvanamsterdam.nl"
CATEGORY = {"jazz": "jazz", "dnoa": "theatre", "opera": "theatre"}


def fetch(client, today: date) -> list[dict]:
    out = []
    for card in BeautifulSoup(client.get_text(HOMEPAGE), "html.parser").select(".agenda-list-event"):
        def text(sel):
            el = card.select_one(sel)
            return clean(el.get_text(" ")) if el else ""
        link = card.select_one(".agenda-list-title a[href]")
        if link:
            out.append({"url": link["href"], "title": text(".agenda-list-title"), "date": text(".agenda-list-date"),
                        "location": text(".agenda-list-location")})
    return out


def parse(raw: list[dict], today: date) -> list[Event]:
    out = []
    for c in raw:
        m = re.search(r"(\d\d)\.(\d\d)\.(\d\d)(?:,\s*(\d\d):(\d\d))?", c["date"])
        if not m or "conservatorium van amsterdam" not in c["location"].lower():
            continue
        d, mon, y, hh, mm = m.groups()
        start = local(datetime(2000 + int(y), int(mon), int(d), int(hh or 0), int(mm or 0)))
        genre, _, title = c["title"].partition("|")
        genre, title = (genre.strip(), title.strip()) if title.strip() else ("", c["title"])
        hall = c["location"].split(",")[0] if "," in c["location"] else ""
        out.append(Event(
            id=make_id(NAME, c["url"].strip("/").split("agenda/", 1)[-1].replace("/", "-")), title=title,
            subtitle=" · ".join(x for x in (genre, hall) if x) or None, venue=VENUE, start=start, all_day=hh is None,
            url=BASE + c["url"] if c["url"].startswith("/") else c["url"],
            category="other" if "open dag" in title.lower() else CATEGORY.get(genre.lower(), "music")))
    return out
