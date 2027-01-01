"""Sissi's (Anthony Fokkerweg 3, Zuid) – club nights on Friday and Saturday. WeTicket RSS feed of its ticket shop
(sissisamsterdam.weticket.io, linked from sissisamsterdam.nl), see _weticket.py."""
from __future__ import annotations

import re
from datetime import date

from ._weticket import feed_url, parse_feed

NAME = "sissis"
VENUE = "Sissi's"
HOMEPAGE = "https://sissisamsterdam.nl/agenda"
FEED = feed_url("147fb61d-7728-41da-b751-7ce4b5e815e8")


def fetch(client, today: date) -> str:
    return client.get_text(FEED)


def parse(raw: str, today: date):
    events = parse_feed(raw, NAME, VENUE)
    for e in events:
        if not re.search(r"dinner|diner|brunch|karaoke", e.title, re.I):
            e.category = "club"
    return events
