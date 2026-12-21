"""BRET (club + restaurant by Sloterdijk station). Source: its Celebratix ticket shop feed.

bret.nl answers 403; the real site is www.bret.bar (Wix). Its agenda page /ticketshop embeds a
Celebratix widget (channel fuef7) whose public list JSON has exact start/end times and posters.
Mostly club nights (21+); day parties (e.g. 16:00–00:00) are still club events.
"""
from __future__ import annotations

from datetime import date

from ._celebratix import feed_url, parse_list, trim

NAME = "bret"
VENUE = "BRET"
HOMEPAGE = "https://www.bret.bar/ticketshop"
MAY_BE_EMPTY = True     # quiet weeks happen; the shop only lists what's on sale
FEED = feed_url("fuef7")


def fetch(client, today: date):
    return trim(client.get_json(FEED))


def parse(raw, today: date):
    return parse_list(raw, NAME, VENUE, HOMEPAGE)
