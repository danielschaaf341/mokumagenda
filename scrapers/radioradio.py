"""Radio Radio (Westergas, Pazzanistraat 3) – club and radio station.

radioradio.radio links its ticket shop radioradio.weticket.io → public WeTicket RSS feed, see _weticket.py.
Everything here is a DJ/live-act night, also when it starts at 21:00 or runs through the day (NYD) → club.
"""
from __future__ import annotations

from datetime import date

from ._weticket import feed_url, parse_feed

NAME = "radioradio"
VENUE = "Radio Radio"
HOMEPAGE = "https://radioradio.weticket.io/"
FEED = feed_url("0196fd81-db41-73e5-8f42-44fbcd7834cf")


def fetch(client, today: date) -> str:
    return client.get_text(FEED)


def parse(raw: str, today: date):
    events = parse_feed(raw, NAME, VENUE)
    for e in events:
        if e.category == "music":
            e.category = "club"
    return events
