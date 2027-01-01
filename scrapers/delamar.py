"""DeLaMar (Marnixstraat) – musicals, cabaret, plays, concerts, talks.

Source: the JSON behind its own agenda page (/Entity/GetProductions): every production with all its performances,
local times, status and price. Runs (is_run) → one kind="series"; a production that returns months later is split
at gaps of more than three weeks, so each block is judged by itself.
"""
from __future__ import annotations

from datetime import date, timedelta

from .base import Event, clean, is_run, make_id, parse_iso, run_span

NAME = "delamar"
VENUE = "DeLaMar"
HOMEPAGE = "https://delamar.nl/agenda/"
BASE = "https://delamar.nl"
API = BASE + ("/Entity/GetProductions?id=1106&isMobile=false&culture=nl-NL&genre=&datepart=&datum=&searchTerm="
              "&onlyUniqueProductions=true&p={page}&pageSize=100")
HORIZON = 60


def fetch(client, today: date) -> list[dict]:
    out, page = [], 1
    until = (today + timedelta(days=HORIZON)).isoformat()
    while page <= 3:
        paged = client.get_json(API.format(page=page))["pagedList"]
        for p in paged.get("items") or []:
            dates = [{k: d.get(k) for k in ("date", "url", "status", "pricesFromEuro", "location")}
                     for d in p.get("dates") or []]
            if any((d["date"] or "9")[:10] <= until for d in dates):
                out.append({"url": p["url"], "title": p["title"], "subtitle": p.get("subtitle"), "hall": p.get("hall"),
                            "age": p.get("ageIndication"), "image": p.get("imageAbsolute"),
                            "genres": [g["key"] for g in p.get("genres") or []], "dates": dates})
        if page >= paged["paginator"]["totalPages"]:
            break
        page += 1
    return out


def _category(genres: list[str], title: str) -> str:
    if "concert" in genres:
        return "music"
    talk = "college" in title.lower() or "talkshow" in title.lower() or "live" in title.lower().split()
    if genres == ["specials"] and talk:
        return "talk"
    return "comedy" if "cabaret" in genres else "theatre"


def parse(raw: list[dict], today: date) -> list[Event]:
    out = []
    for p in raw:
        perfs = sorted(((parse_iso(d["date"], assume_local=True), d) for d in p["dates"]
                        if d.get("date") and not d.get("location")), key=lambda x: x[0])
        blocks: list[list] = []
        for start, d in perfs:
            if start.date() < today:
                continue
            if blocks and (start - blocks[-1][-1][0]).days <= 21:
                blocks[-1].append((start, d))
            else:
                blocks.append([(start, d)])
        slug = p["url"].rstrip("/").rsplit("/", 1)[-1]
        title = clean(p["title"])
        common = dict(title=title, subtitle=clean(p.get("subtitle")) or None, venue=VENUE, image=p.get("image"),
                      category=_category(p["genres"], f"{title} {p.get('subtitle') or ''}"))
        for block in blocks:
            starts = [s for s, _ in block]
            if is_run(starts):
                a, b = run_span(starts)
                out.append(Event(id=make_id(NAME, f"run-{slug}-{b:%Y%m}"), start=a, end=b, kind="series",
                                 url=BASE + p["url"], **common))
                continue
            for start, d in block:
                status = (d.get("status") or "").lower()
                price = (d.get("pricesFromEuro") or "").replace(",00", "")
                out.append(Event(id=make_id(NAME, f"{slug}-{start:%Y%m%d%H%M}"), start=start,
                                 url=BASE + (d.get("url") or p["url"]), price=f"vanaf {price}" if price else None,
                                 status="cancelled" if "geannuleerd" in status or "afgelast" in status else
                                 "moved" if "verplaatst" in status else
                                 "sold_out" if "uitverkocht" in status else "normal", **common))
    return out
