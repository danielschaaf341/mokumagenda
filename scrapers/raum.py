"""Club RAUM (Humberweg 3, Westpoort by Sloterdijk; queer-run techno club). Sources: programme page + Celebratix feed.

www.clubraum.nl/program (Webflow, server-rendered) lists every night: /events/<slug>, title, date as
weekday · DD · MM · YY, and a 'SOLD OUT' block. Its ticket widget (Celebratix channel szraj) gives the
exact times and posters; the two are matched by local date (+ title when a date has more than one).
Programme items without a feed match stay date-only; feed items missing from the page are kept too.
"""
from __future__ import annotations

import re
from datetime import date, datetime
from difflib import SequenceMatcher

from ._celebratix import PASS_RE, feed_url, parse_list, trim
from .base import TZ, Event, clean, local, make_id

NAME = "raum"
VENUE = "Club RAUM"
HOMEPAGE = "https://www.clubraum.nl/program"
BASE = "https://www.clubraum.nl"
FEED = feed_url("szraj")

ITEM_RE = re.compile(r'<a href="(/events/[^"]+)"[^>]*class="event-block[^"]*">(.*?)</a>', re.S)
DATE_RE = re.compile(r'<div class="date">\s*([^<]*?)\s*</div>')
NAME_RE = re.compile(r'<div class="event-name">(.*?)</div>', re.S)


def fetch(client, today: date):
    html = client.get_text(HOMEPAGE)
    i = html.find('class="events-container"')
    j = html.find("</footer", i) if i >= 0 else -1
    program = html[i:j if j > 0 else i + 60000] if i >= 0 else ""
    if "event-block" not in program:
        raise RuntimeError("RAUM programme: no event blocks found")
    return {"program": program, "feed": trim(client.get_json(FEED))}


def _program(html: str):
    for m in ITEM_RE.finditer(html):
        parts = DATE_RE.findall(m.group(2))
        name = NAME_RE.search(m.group(2))
        if len(parts) < 4 or not name:
            continue
        try:
            day = date(2000 + int(parts[3]), int(parts[2]), int(parts[1]))
        except ValueError:
            continue
        yield {"slug": m.group(1), "title": clean(re.sub(r"<[^>]+>", " ", name.group(1))), "date": day,
               "sold_out": "sold-out" in m.group(2) and "SOLD OUT" in m.group(2).upper()}


def _sim(a: str, b: str) -> float:
    return SequenceMatcher(None, a.lower(), b.lower()).ratio()


def parse(raw, today: date):
    feed = parse_list(raw.get("feed") or [], NAME, VENUE, HOMEPAGE)
    by_day: dict[date, list[Event]] = {}
    for e in feed:
        by_day.setdefault(local(e.start).date(), []).append(e)
    out, used = [], set()
    for p in _program(raw.get("program") or ""):
        if PASS_RE.search(p["title"]):
            continue
        cands = [e for e in by_day.get(p["date"], []) if id(e) not in used]
        match = max(cands, key=lambda e: _sim(e.title, p["title"]), default=None)
        if match:
            used.add(id(match))
            match.title, match.url = p["title"], BASE + p["slug"]
            if p["sold_out"]:
                match.status = "sold_out"
            out.append(match)
        else:
            out.append(Event(
                id=make_id(NAME, p["slug"].rsplit("/", 1)[-1]),
                title=p["title"], venue=VENUE,
                start=local_midnight(p["date"]), url=BASE + p["slug"], category="club",
                status="sold_out" if p["sold_out"] else "normal", all_day=True,
            ))
    out += [e for e in feed if id(e) not in used]
    return out


def local_midnight(d: date) -> datetime:
    return datetime(d.year, d.month, d.day, tzinfo=TZ)
