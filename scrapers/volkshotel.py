"""Volkshotel (Wibautstraat): Doka (basement club), Werkplaats, Canvas. Source: HTML cards on /agenda/.

Only cards with a real date count; hotel fixtures ('ma, wo & za' yoga, massage, hairdresser) have weekdays only → skipped.
Doka is its own venue, the other rooms become the subtitle.
"""
from __future__ import annotations

import re
from datetime import date, datetime, timedelta

from bs4 import BeautifulSoup

from .base import Event, clean, guess_category, infer_year, local, make_id, month_number, parse_hhmm

NAME = "volkshotel"
VENUE = "Volkshotel"
HOMEPAGE = "https://www.volkshotel.nl/agenda/"
DATE_RE = re.compile(r"\b(\d{1,2})\s+([a-z]{3,9})\b", re.I)


def fetch(client, today: date) -> list[dict]:
    out = []
    for a in BeautifulSoup(client.get_text(HOMEPAGE), "html.parser").select("a.card.agenda"):
        def text(sel):
            el = a.select_one(sel)
            return clean(el.get_text(" ")) if el else ""
        bg = re.search(r"url\(['\"]?(.*?)['\"]?\)", str(a.select_one(".bg") or ""))
        out.append({"url": a.get("href"), "title": text("h2"), "date": text(".event-date"), "time": text(".event-time"),
                    "price": text(".event-price"), "room": text(".post-type-tag"), "image": re.sub(r"-\d+x\d+(?=\.\w+$)", "", bg.group(1)) if bg else None})
    return out


def parse(raw: list[dict], today: date) -> list[Event]:
    out = []
    for c in raw:
        m = DATE_RE.search(c["date"])
        if not m or not c["title"]:
            continue
        try:
            d = infer_year(int(m.group(1)), month_number(m.group(2)), today)
        except (KeyError, ValueError):
            continue
        times = re.findall(r"\d{1,2}[:.]\d{2}", c["time"])
        start = local(datetime.combine(d, parse_hhmm(times[0]) if times else datetime.min.time()))
        end = local(datetime.combine(d, parse_hhmm(times[1]))) if len(times) > 1 else None
        if end and end <= start:
            end = local(datetime.combine(d + timedelta(days=1), parse_hhmm(times[1])))
        room = c["room"]
        price = re.search(r"€\s?(\d+(?:[.,]\d{2})?)", c["price"])
        late = bool(times) and (start.hour >= 22 or start.hour < 5)
        category = "club" if late or re.search(r"\bNYE\b", c["title"]) else guess_category(c["title"], "music")
        if re.search(r"\bmovie|\bfilm", c["title"], re.I):
            category = "film"
        out.append(Event(
            id=make_id(NAME, f"{(c['url'] or '').rstrip('/').rsplit('/', 1)[-1]}-{d:%Y%m%d}"),
            title=re.sub(r"\s*\|\s*", " | ", c["title"]),
            subtitle=None if room in ("", "Doka") or room.lower() in c["title"].lower() else room,
            venue="Doka" if room == "Doka" else VENUE,
            start=start, end=end, all_day=not times, url=c["url"] or HOMEPAGE, category=category,
            price="gratis" if "gratis" in c["price"].lower() else f"€ {price.group(1)}" if price else None,
            image=c["image"]))
    return out
