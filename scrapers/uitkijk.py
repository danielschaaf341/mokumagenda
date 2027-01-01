"""Filmtheater De Uitkijk (Prinsengracht). Specials only, no regular screenings (house rule for cinemas).

* /specials: film series with a month caption ('December - januari') → kind="series"; series with a lecture or
  introduction before every film ('filmcolleges') → the films themselves, dates from the film pages (one request each);
  'Elke zondag in januari om 21.00u' (Zondagklassieker) → one event per Sunday.
* /evenementen: one-off evenings with an exact date.
Some titles on the site itself are double-encoded ('AmÃ©lie') → repaired in _fix.
"""
from __future__ import annotations

import calendar
import re
from datetime import date, datetime, timedelta

from bs4 import BeautifulSoup

from .base import Event, clean, local, make_id, month_number, parse_hhmm, parse_iso

NAME = "uitkijk"
VENUE = "De Uitkijk"
HOMEPAGE = "https://uitkijk.nl/specials"
BASE = "https://uitkijk.nl"
MAX_FILM_PAGES = 12
LECTURE_RE = re.compile(r"college|inleiding|inleid|nagesprek|Q\s?&\s?A|lezing", re.I)
SUNDAY_RE = re.compile(r"elke zondag in (\w+) om (\d{1,2}[.:]\d{2})", re.I)


def _fix(text: str) -> str:
    text = clean(text)
    for enc in ("cp1252", "latin-1"):
        try:
            return text.encode(enc).decode("utf-8")
        except UnicodeError:
            continue
    return text


def _films(section) -> list[dict]:
    seen = {}
    for a in section.select('a[href^="/film/"]'):
        seen.setdefault(a["href"], _fix(a.get_text(" ")))
    return [{"url": u, "title": t} for u, t in seen.items()]


def _lecture(section: dict) -> bool:
    return bool(LECTURE_RE.search(section["title"]))


def fetch(client, today: date) -> dict:
    specials = []
    for sec in BeautifulSoup(client.get_text(HOMEPAGE), "html.parser").select("section:has(h3)"):
        films = [] if sec.h3.select_one("time") else _films(sec)
        p = sec.find("p")
        if films and p:
            specials.append({"caption": _fix(p.get_text(" ")), "title": _fix(sec.h3.get_text(" ")), "films": films})
    left = MAX_FILM_PAGES
    for sec in specials:
        for film in sec["films"] if _lecture(sec) else []:
            if left:
                left -= 1
                soup = BeautifulSoup(client.get_text(BASE + film["url"]), "html.parser")
                film["shows"] = [a["data-date"] for a in soup.select('section[aria-label="Tickets"] a[data-date]')]
    evenings = []
    for sec in BeautifulSoup(client.get_text(BASE + "/evenementen"), "html.parser").select("section:has(h4)"):
        times = [t["datetime"] for t in sec.select("time[datetime]")]
        if times and sec.h3:
            evenings.append({"title": _fix(sec.h3.get_text(" ")), "times": times, "films": _films(sec)})
    return {"specials": specials, "evenings": evenings}


def _span(caption: str, today: date) -> tuple[date, date] | None:
    """'December - januari' → first day of the first month .. last day of the last, around today."""
    months = []
    for word in re.findall(r"[a-z]{3,}", caption.lower()):
        try:
            months.append(month_number(word))
        except ValueError:
            continue
    if not months:
        return None
    first, last = months[0], months[-1]
    for year in (today.year, today.year + 1):
        end = date(year, last, calendar.monthrange(year, last)[1])
        start = date(year - (first > last), first, 1)
        if end >= today:
            return (start, end) if (start - today).days < 120 else None
    return None


def parse(raw: dict, today: date) -> list[Event]:
    out: dict[str, Event] = {}

    def add(film: dict, start: datetime, subtitle: str) -> None:
        subtitle = re.sub(r"^[A-Z ]{6,}(?=:)", lambda m: m.group(0).title(), subtitle)
        subtitle = None if subtitle.lower() in film["title"].lower() else subtitle
        slug = film["url"].rsplit("/", 1)[-1]
        ev = Event(id=make_id(NAME, f"{slug}-{start:%Y%m%d%H%M}"), title=film["title"], subtitle=subtitle, venue=VENUE,
                   start=start, url=BASE + film["url"], category="film")
        out.setdefault(ev.id, ev)

    for sec in raw["evenings"]:
        for value in sec["times"]:
            start = parse_iso(value, assume_local=True)
            film = sec["films"][0] if sec["films"] else {"url": "/evenementen", "title": sec["title"]}
            add(film, start, sec["title"])
    for sec in raw["specials"]:
        span = _span(sec["caption"], today)
        sunday = SUNDAY_RE.search(sec["caption"])
        if sunday and span:
            day = span[0]
            while day <= span[1]:
                if day.weekday() == 6 and day >= today:
                    add(sec["films"][0], local(datetime.combine(day, parse_hhmm(sunday.group(2)))), "Zondagklassieker")
                day += timedelta(days=1)
        elif _lecture(sec):
            for film in sec["films"]:
                for show in film.get("shows") or []:  # '06-01-27-21:00'
                    add(film, local(datetime.strptime(show, "%d-%m-%y-%H:%M")), sec["title"])
        elif span and len(sec["films"]) > 1:
            out[sec["title"]] = Event(
                id=make_id(NAME, f"reeks-{sec['title']}-{span[0]:%Y%m}"), title=sec["title"], subtitle="Filmreeks",
                venue=VENUE, start=local(datetime.combine(span[0], datetime.min.time())),
                end=local(datetime.combine(span[1], datetime.min.time())), url=HOMEPAGE, category="film",
                kind="series", all_day=True)
    return list(out.values())
