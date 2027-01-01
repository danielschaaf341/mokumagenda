"""Het Documentaire Paviljoen (IDFA, Vondelpark) – curated documentaries, shorts programmes and talks.

Source: the public GraphQL API behind its own agenda page (my.idfa.nl, no key). Small, curated programme → every
screening counts, like Filmhuis Cavia.
"""
from __future__ import annotations

import re
from datetime import date, timedelta

from .base import Event, clean, make_id, parse_iso

NAME = "documentairepaviljoen"
VENUE = "Het Documentaire Paviljoen"
HOMEPAGE = "https://www.idfa.nl/vondelpark/agenda-het-documentaire-paviljoen/"
API = "https://my.idfa.nl/api/graphql/institute"
QUERY = """query searchCinemaSchedule($start: String, $end: String, $limit: Int, $offset: Int) {
  searchCinemaSchedule(startDate: $start, endDate: $end, limit: $limit, offset: $offset) {
    totalHits
    hits { ... on Show {
      id fullTitle ticketAvailabilityStatus startOn endOn location
      film { id fullPreferredTitle credits { fullName role { key } }
             publications { favoriteImage { jpeg: transforms(format: JPEG) { url width } } } }
      composition { id fullTitle }
    } }
  }
}"""


def fetch(client, today: date) -> list[dict]:
    end = today + timedelta(days=45)
    data = client.post_json(API, {"query": QUERY, "variables": {
        "start": f"{today}T00:00:00.000Z", "end": f"{end}T00:00:00.000Z", "limit": 100, "offset": 0}})
    if data.get("errors"):
        raise RuntimeError(f"IDFA API: {str(data['errors'])[:200]}")
    out = []
    for h in data["data"]["searchCinemaSchedule"]["hits"]:
        if not h.get("startOn"):
            continue
        film, comp = h.get("film") or {}, h.get("composition") or {}
        images = ((film.get("publications") or {}).get("favoriteImage") or {}).get("jpeg") or []
        image = next((i["url"] for i in sorted(images, key=lambda i: i["width"]) if i["width"] >= 800), None)
        out.append({"id": h["id"], "title": h["fullTitle"], "start": h["startOn"], "end": h.get("endOn"),
                    "location": h.get("location"), "availability": h.get("ticketAvailabilityStatus"),
                    "film": film.get("id"), "composition": comp.get("id"), "image": image,
                    "directors": [c["fullName"] for c in film.get("credits") or []
                                  if (c.get("role") or {}).get("key") == "director"]})
    return out


def parse(raw: list[dict], today: date) -> list[Event]:
    out = []
    for h in raw:
        if "paviljoen" not in (h.get("location") or "").lower():
            continue
        title = clean(h["title"])
        slug = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")
        kind, ident = ("composition", h["composition"]) if h.get("composition") else ("cinema", h.get("film"))
        start, end = parse_iso(h["start"]), parse_iso(h["end"]) if h.get("end") else None
        out.append(Event(
            id=make_id(NAME, h["id"]), title=title, venue=VENUE, start=start, end=end if end and end > start else None,
            subtitle=None if h.get("composition") else ", ".join(h["directors"][:2]) or None,
            url=f"https://www.idfa.nl/{kind}/{ident}/{slug}/" if ident else HOMEPAGE, image=h.get("image"),
            category="talk" if re.search(r"conversation|gesprek|\btalk\b|debat|masterclass", title, re.I) else "film",
            status="sold_out" if re.search(r"sold|^no_|unavailable|^none", h.get("availability") or "", re.I) else "normal"))
    return out
