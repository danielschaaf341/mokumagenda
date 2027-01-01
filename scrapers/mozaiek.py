"""Podium Mozaïek (theatre, music, comedy; Bos en Lommer). Source: HTML rows on /agenda/?toon=100 (new WordPress site
since Dec 2026; the old JSON /api/events is gone). One row per day: date, '11.30U & 14.00U', title, maker, tags, ticket.
The id stays the Ticketmatic event number from the ticket link, as before, so overrides keep working.
"""
from __future__ import annotations

import re
from datetime import date, datetime

from bs4 import BeautifulSoup

from .base import Event, clean, guess_category, local, make_id, parse_hhmm

NAME = "mozaiek"
VENUE = "Podium Mozaïek"
HOMEPAGE = "https://podiummozaiek.nl/agenda/"
ENABLED = False
DISABLED_REASON = "user wish 2 Jan 2027: too many events from this venue"


def fetch(client, today: date) -> list[dict]:
    soup = BeautifulSoup(client.get_text(HOMEPAGE + "?toon=100"), "html.parser")
    for template in soup.select("template"):          # the same programme again, as tiles
        template.decompose()
    out = []
    for row in soup.select("li.programme-row"):
        def text(sel):
            el = row.select_one(sel)
            return clean(el.get_text(" ")) if el else ""
        day, link = row.select_one("time[datetime]"), row.select_one("a.programme-row__title")
        if not day or not link:
            continue
        ticket = re.search(r"[?&]event=(\d+)", str(row.select_one(".programme-row__ticket") or "").replace("&amp;", "&"))
        out.append({"date": day["datetime"][:10], "when": text(".programme-row__when"), "title": clean(link.get_text(" ")),
                    "url": link["href"], "maker": text(".programme-row__maker"), "label": text(".programme-row__ticket"),
                    "tags": [clean(t.get_text(" ")) for t in row.select(".tag")], "event": ticket.group(1) if ticket else None})
    if not out:
        raise RuntimeError("no programme rows found")
    return out


def parse(raw: list[dict], today: date) -> list[Event]:
    out = []
    for r in raw:
        day = date.fromisoformat(r["date"])
        times = [parse_hhmm(t.replace(".", ":")) for t in re.findall(r"\d{1,2}[.:]\d{2}", r["when"])]
        slug = r["url"].rstrip("/").rsplit("/", 1)[-1]
        label = r["label"].lower()
        tags = ", ".join(r["tags"])
        maker = r["maker"] if r["maker"].lower() not in r["title"].lower() else ""
        category = guess_category(f"{r['title']} {tags}", "theatre")
        if category == "club" and any(re.fullmatch(r"\d{1,2}\+", t) for t in r["tags"]):
            category = "theatre"                         # 'Silent Disco' for children (2+)
        for n, t in enumerate(times or [None]):
            base = r["event"] or f"{slug}-{day:%Y%m%d}"
            out.append(Event(
                id=make_id(NAME, base if n == 0 else f"{base}-{t:%H%M}"),
                title=r["title"],
                subtitle=" · ".join(x for x in (maker, tags) if x) or None,
                venue=VENUE,
                start=local(datetime.combine(day, t or datetime.min.time())),
                all_day=t is None,
                url=r["url"],
                category=category,
                status="sold_out" if "uitverkocht" in label else
                "cancelled" if re.search("geannuleerd|afgelast", label) else "normal",
            ))
    return out
