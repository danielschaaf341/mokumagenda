"""Nationale Opera & Ballet (Waterlooplein). Source: HTML month calendar /programma/kalender?month=YYYY-MM.

One request per month in the six-week window. Every performance is a card inside a day column ('Vrijdag 1 jan'),
with category (opera, ballet, concert, …), time and hall. Runs (is_run) → one kind="series", like Carré.
"""
from __future__ import annotations

import re
from datetime import date, datetime, timedelta

from bs4 import BeautifulSoup

from .base import Event, clean, is_run, local, make_id, parse_hhmm, run_span

NAME = "operaballet"
VENUE = "Nationale Opera & Ballet"
HOMEPAGE = "https://www.operaballet.nl/programma/kalender"
CATEGORY = {"concert": "music", "context": "talk"}


def _cards(html: str, month: str) -> list[dict]:
    out = []
    for day in BeautifulSoup(html, "html.parser").select(".calendar__day"):
        head = day.select_one(".calendar__exact-day")
        m = re.match(r"(\d{1,2})\b", clean(head.get_text(" "))) if head else None
        if not m:
            continue
        for card in day.select("article.calendar-card"):
            def text(sel):
                el = card.select_one(sel)
                return clean(el.get_text(" ")) if el else ""
            link = card.select_one("a[href]")
            out.append({"date": f"{month}-{int(m.group(1)):02d}", "title": text(".calendar-card__title"),
                        "category": text(".calendar-card__category"), "time": text(".calendar-card__time"),
                        "hall": text(".calendar-card__location"), "label": text(".calendar-card__label-desktop"),
                        "url": link["href"] if link else ""})
    return out


def fetch(client, today: date) -> list[dict]:
    months = sorted({(today + timedelta(days=n)).strftime("%Y-%m") for n in range(0, 43, 7)})
    return [c for month in months for c in _cards(client.get_text(f"{HOMEPAGE}?month={month}"), month)]


def parse(raw: list[dict], today: date) -> list[Event]:
    groups: dict[tuple, list[tuple[datetime, dict]]] = {}
    for c in raw:
        if not c["title"] or c["hall"].lower() == "diverse locaties":  # tour, not in this building
            continue
        try:
            start = local(datetime.combine(date.fromisoformat(c["date"]), parse_hhmm(c["time"])))
        except ValueError:
            continue
        groups.setdefault((c["title"], c["url"]), []).append((start, c))
    out = []
    for (title, path), perfs in groups.items():
        perfs.sort(key=lambda p: p[0])
        starts = [p[0] for p in perfs]
        first = perfs[0][1]
        url = "https://www.operaballet.nl" + path if path.startswith("/") else path or HOMEPAGE
        category = "other" if "workshop" in title.lower() else CATEGORY.get(first["category"].lower(), "theatre")
        subtitle = " · ".join(x for x in ("" if "&" in first["category"] else first["category"].capitalize(), first["hall"]) if x) or None
        slug = path.rstrip("/").rsplit("/", 1)[-1] or title
        if is_run(starts):
            a, b = run_span(starts)
            out.append(Event(id=make_id(NAME, f"run-{slug}"), title=title, subtitle=subtitle, venue=VENUE, start=a, end=b,
                             url=url, category=category, kind="series"))
            continue
        for start, c in perfs:
            label = c["label"].lower()
            out.append(Event(id=make_id(NAME, f"{slug}-{start:%Y%m%d%H%M}"), title=title, subtitle=subtitle, venue=VENUE,
                             start=start, url=url, category=category,
                             status="sold_out" if "uitverkocht" in label else
                             "cancelled" if "geannuleerd" in label or "afgelast" in label else "normal"))
    return out
