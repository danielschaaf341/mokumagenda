"""Meervaart (Osdorp, Nieuw-West) – cabaret, dance, music, family theatre.

/agenda?month=YYYY-MM lists the productions of a month (date only); each production page carries schema.org JSON-LD with
every performance (UTC start/end, offers). NB: its eventStatus says EventCancelled for *sold-out* and past shows,
so the status comes from the visible text next to the time ('wo 30 dec - 19:30 Uitverkocht'). Runs (is_run) → one kind="series".
"""
from __future__ import annotations

import json
import re
from datetime import date, timedelta

from bs4 import BeautifulSoup

from .base import Event, clean, is_run, make_id, month_number, parse_iso, run_span

NAME = "meervaart"
VENUE = "Meervaart"
HOMEPAGE = "https://meervaart.nl/agenda"
MONTHS = ("jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec")
KEEP = ("name", "startDate", "endDate")
LABEL_RE = re.compile(r"\b(\d{1,2}) ([a-z]{3})\w* - (\d\d:\d\d) ((?:\S+ ?){1,2})")


def _performances(html: str) -> list[dict]:
    soup = BeautifulSoup(html, "html.parser")
    for tag in soup(["script", "style", "svg"]):
        tag.decompose()
    labels = {(int(d), month_number(mon), hhmm): label.strip()
              for d, mon, hhmm, label in LABEL_RE.findall(clean(soup.get_text(" "))) if mon in MONTHS}
    out = []
    for block in re.findall(r'<script type="application/ld\+json">(.*?)</script>', html, re.S):
        data = json.loads(block)
        for item in data.get("@graph", [data]) if isinstance(data, dict) else data:
            if str(item.get("@type", "")).endswith("Event") and item.get("startDate"):
                slim = {k: item.get(k) for k in KEEP}
                start = parse_iso(item["startDate"])
                slim["label"] = labels.get((start.day, start.month, f"{start:%H:%M}"), "")
                slim["image"] = (item.get("image") or [None])[0] if isinstance(item.get("image"), list) else item.get("image")
                offers = item.get("offers") or []
                offers = offers if isinstance(offers, list) else [offers]
                slim["prices"] = [o["price"] for o in offers if o.get("price")]
                out.append(slim)
    return out


def fetch(client, today: date) -> list[dict]:
    last = today + timedelta(days=42)
    months = sorted({(today + timedelta(days=n)).strftime("%Y-%m") for n in range(0, 43, 7)})
    cards: dict[str, dict] = {}
    for month in months:
        soup = BeautifulSoup(client.get_text(f"{HOMEPAGE}?month={month}"), "html.parser")
        for card in soup.select("article"):
            link = card.select_one('a[href^="/agenda/"]')
            if link:
                cards.setdefault(link["href"], {"url": link["href"], "title": clean(card.h3.get_text(" ")) if card.h3 else "",
                                                "by": clean(card.h4.get_text(" ")) if card.h4 else "",
                                                "tags": [clean(t.get_text(" ")) for t in card.select("div.w-fit")]})
    out = []
    for path, card in cards.items():
        perfs = [p for p in _performances(client.get_text("https://meervaart.nl" + path))
                 if today.isoformat() <= p["startDate"][:10] <= last.isoformat()]
        if perfs:
            out.append({**card, "performances": perfs})
    return out


def _category(tags: list[str], title: str) -> str:
    low = {t.lower() for t in tags}
    if low & {"muziek"} and not low & {"theater", "musical", "muziektheater", "dans", "cabaret", "jeugd", "opera"}:
        return "music"
    if low & {"literair", "theatercollege"} and not low & {"theater", "cabaret", "muziek", "dans"}:
        return "talk"
    return "comedy" if "cabaret" in low else "theatre"


def _price(prices: list[str]) -> str | None:
    values = [float(p) for p in prices]
    if not values:
        return None
    top = max(values)  # the lowest offers are youth/pass discounts
    return "gratis" if top == 0 else f"€ {top:.2f}".replace(".", ",").replace(",00", "")


def parse(raw: list[dict], today: date) -> list[Event]:
    out = []
    for p in raw:
        perfs = sorted(p["performances"], key=lambda x: x["startDate"])
        starts = [parse_iso(x["startDate"]) for x in perfs]
        title = clean(p["title"]) or clean(perfs[0]["name"])
        url = "https://meervaart.nl" + p["url"]
        slug = p["url"].rsplit("/", 1)[-1]
        common = dict(title=title, subtitle=clean(p.get("by")) or None, venue=VENUE, url=url,
                      category=_category(p.get("tags") or [], title), image=perfs[0].get("image"))
        if is_run(starts):
            a, b = run_span(starts)
            out.append(Event(id=make_id(NAME, f"run-{slug}"), start=a, end=b, kind="series", **common))
            continue
        for x, start in zip(perfs, starts):
            end = parse_iso(x["endDate"]) if x.get("endDate") else None
            label = (x.get("label") or "").lower()
            out.append(Event(id=make_id(NAME, f"{slug}-{start:%Y%m%d%H%M}"), start=start,
                             end=end if end and end > start else None, price=_price(x.get("prices") or []),
                             status="cancelled" if re.search("geannuleerd|afgelast", label) else "moved" if "verplaatst" in label
                             else "sold_out" if re.search("uitverkocht|wachtlijst", label) else "normal",
                             **common))
    return out
