"""Torpedo Theater (Sint Pieterspoortsteeg) – tiny literary theatre: cabaret, readings, theatre lectures.

Source: WeTicket RSS feed of its ticket shop (torpedotheater.weticket.io), see _weticket.py.
Titles end with the date ('… - vrijdag 22 januari - UITVERKOCHT', '(15.00 uur)') → cut off, sold out → status.
"""
from __future__ import annotations

import re
from datetime import date

from ._weticket import feed_url, parse_feed

NAME = "torpedotheater"
VENUE = "Torpedo Theater"
HOMEPAGE = "https://torpedotheater.nl/"
FEED = feed_url("01a1c0fd-9747-76d0-af37-3c2c8021d68c")

SOLD_RE = re.compile(r"\s*[-–(]?\s*\b(uitverkocht|sold ?out)\b\)?\s*", re.I)
DATE_RE = re.compile(r"\s*[-–]?\s*(?:maan|dins|woens|donder|vrij|zater|zon)dag(?:middag|avond)?\s+\d{1,2}\s+[a-z]+(?:\s+20\d\d)?"
                     r"(?:\s*\([^)]*uur\))?\s*$", re.I)


def fetch(client, today: date) -> str:
    return client.get_text(FEED)


def parse(raw: str, today: date):
    events = parse_feed(raw, NAME, VENUE)
    for e in events:
        if SOLD_RE.search(e.title):
            e.status = "sold_out"
            e.title = SOLD_RE.sub(" ", e.title).strip()
        e.title = DATE_RE.sub("", e.title).strip() or e.title
        low = e.title.lower()
        e.category = ("talk" if re.search(r"college|biografie|lezing|gesprek|boek|interview|poëzie|literair|kijkclub", low)
                      else "film" if re.search(r"\bfilm", low)
                      else "music" if re.search(r"concert|muziek|liedjes", low) else "theatre")
    return events
