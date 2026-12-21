"""Shared reader for Celebratix ticket shops (BRET, Club RAUM).

A venue's ticket widget names its shop channel (`data-channel="szraj"` on clubraum.nl; BRET's Wix
agenda loads `?channel=fuef7`). The widget's public list endpoint returns JSON:
  https://shop.celebratix.io/proxy/api/shop/v1/events?channel=<channel>&pageSize=100
  list[]: sqid, name, location, imagePath ('files/<uuid>' on img.celebratix.io),
          start/end {t: ISO UTC, z: 'Europe/Amsterdam'}
No price, status or category. The per-event endpoint sits behind DataDome (403 + captcha) → never used.
"""
from __future__ import annotations

import re
from datetime import timedelta

from .base import Event, clean, make_id, parse_iso

IMG = "https://img.celebratix.io/"
MAX_SPAN = timedelta(days=3)          # year passes ('Passe-Partout 2027', runs till 2028) are no events
PASS_RE = re.compile(r"passe[- ]?par|year ?pass|jaarkaart|membership|lidmaatschap", re.I)


def feed_url(channel: str) -> str:
    return f"https://shop.celebratix.io/proxy/api/shop/v1/events?channel={channel}&pageSize=100"


def trim(feed: dict) -> list[dict]:
    """Only what parse() needs (keeps the fixture small)."""
    keep = ("sqid", "name", "location", "imagePath", "start", "end")
    return [{k: e.get(k) for k in keep} for e in feed.get("list") or []]


def parse_list(items: list[dict], source: str, venue: str, url: str) -> list[Event]:
    out = []
    for e in items:
        title = clean(e.get("name"))
        start = parse_iso((e.get("start") or {}).get("t"))
        end_t = (e.get("end") or {}).get("t")
        end = parse_iso(end_t) if end_t else None
        if not title or PASS_RE.search(title) or (end and end - start > MAX_SPAN):
            continue
        img = e.get("imagePath")
        out.append(Event(
            id=make_id(source, e["sqid"]),
            title=title,
            venue=venue,
            start=start,
            end=end if end and end > start else None,
            url=url,
            category="club",
            image=IMG + img if img else None,
        ))
    return out
