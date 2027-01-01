"""CC Amstel (Cullinanplein, Zuid) – theatre, dance, circus, drag and family shows.

Source: HTML cards on /programma/: an image block (genre, title, company) and an info block with every date and time
('wo 20 jan <span>19:30</span>'). Days for professionals are skipped.
"""
from __future__ import annotations

import re
from datetime import date, datetime

from bs4 import BeautifulSoup

from .base import Event, clean, infer_year, is_run, local, make_id, month_number, parse_hhmm, run_span

NAME = "ccamstel"
VENUE = "CC Amstel"
HOMEPAGE = "https://ccamstel.nl/programma/"
WHEN_RE = re.compile(r"(\d{1,2}) ([a-z]{3,}) (\d{1,2}:\d{2})")


def fetch(client, today: date) -> list[dict]:
    out = []
    for row in BeautifulSoup(client.get_text(HOMEPAGE), "html.parser").select(".custom-row:has(.info-block)"):
        def text(sel):
            el = row.select_one(sel)
            return clean(el.get_text(" ")) if el else ""
        link, img = row.select_one("a.image-block[href]"), row.select_one(".image-block img")
        if link:
            out.append({"url": link["href"], "title": text("h2"), "genre": text(".subtitle"), "by": text(".content .light"),
                        "image": img.get("src") if img else None, "tags": text(".tags"),
                        "dates": [clean(u.get_text(" ")) for u in row.select(".dates-block ul")]})
    return out


def parse(raw: list[dict], today: date) -> list[Event]:
    out: dict[str, Event] = {}
    for c in raw:
        if not c["title"] or "professionals" in c["title"].lower():
            continue
        starts = []
        for text in c["dates"]:
            m = WHEN_RE.search(text.lower())
            if m:
                day = infer_year(int(m.group(1)), month_number(m.group(2)), today)
                starts.append(local(datetime.combine(day, parse_hhmm(m.group(3)))))
        if not starts:
            continue
        starts.sort()
        slug = c["url"].rstrip("/").rsplit("/", 1)[-1]
        common = dict(title=c["title"], subtitle=c["by"] or None, venue=VENUE, url="https://ccamstel.nl" + c["url"]
                      if c["url"].startswith("/") else c["url"], image=c["image"],
                      category="talk" if "conferentie" in c["title"].lower() else
                      "music" if c["genre"].lower() in ("muziek", "concert") else "theatre")
        if is_run(starts):
            a, b = run_span(starts)
            out[slug] = Event(id=make_id(NAME, f"run-{slug}"), start=a, end=b, kind="series", **common)
            continue
        for start in starts:
            ev = Event(id=make_id(NAME, f"{slug}-{start:%Y%m%d%H%M}"), start=start, **common)
            out[ev.id] = ev
    return list(out.values())
