"""Akhnaton – world music / club nights, Nieuwezijds Kolk. Source: agenda HTML cards (see _cards.py)."""
from __future__ import annotations

from datetime import date

from ._cards import fetch_cards, parse_cards

NAME = "akhnaton"
VENUE = "Akhnaton"
HOMEPAGE = "https://akhnaton.nl/agenda/"
SELECTOR = "div.e-loop-item"
MAY_BE_EMPTY = True  # quiet weeks happen (Dec 2026); the page then says so, see fetch()


def fetch(client, today: date) -> str:
    if "e-loop-nothing-found-message" in client.get_text(HOMEPAGE):
        return ""                                       # empty agenda, not a broken page
    return fetch_cards(client, HOMEPAGE, SELECTOR)


def parse(raw: str, today: date):
    return parse_cards(raw, today, NAME, VENUE, title_sel="h2", default_category="music")
