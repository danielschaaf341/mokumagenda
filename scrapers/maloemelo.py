"""Maloe Melo (blues café, Lijnbaansgracht). Source: The Events Calendar iCal feed."""
from __future__ import annotations

import re
from datetime import date

from ._tribe import feed_url, parse_feed

NAME = "maloemelo"
VENUE = "Maloe Melo"
HOMEPAGE = "https://www.maloemelo.com/"
MAY_BE_EMPTY = True  # only when the homepage itself says there is nothing, see fetch()


def fetch(client, today: date) -> str:
    if "ecs-no-events" in client.get_text(HOMEPAGE):
        return "BEGIN:VCALENDAR\nEND:VCALENDAR\n"          # empty agenda: the feed is then an empty response
    raw = client.get_text(feed_url(HOMEPAGE))
    if "BEGIN:VEVENT" not in raw:
        raise RuntimeError("empty iCal feed, but the homepage doesn't say the agenda is empty")
    return raw


def parse(raw: str, today: date):
    return parse_feed(raw, today, NAME, VENUE, HOMEPAGE, default_category="music",
                      category_fn=lambda t, c: "jazz" if re.search(r"jazz", f"{t} {c}", re.I) else "music")
