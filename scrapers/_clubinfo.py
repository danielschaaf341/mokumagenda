"""Line-ups and ticket prices of club nights (user wish Jan 2027, for the poster view in the Clubs tab).

Line-up: from the venue's own data (Event.lineup, filled by the scrapers) or else from a title that is a list of names.
Never guessed: one name, a slogan or a genre is no line-up.
Price: most agendas don't have it, the event's own page does. `enrich` reads that page once and keeps the answer in
data/clubinfo.json; again after a week, or after two days when the night is near. Only public pages and the public
address the shop page itself uses; shops that refuse bots (fourvenues.com, Celebratix per event) are never asked.
"""
from __future__ import annotations

import json
import logging
import re
from datetime import date, timedelta
from pathlib import Path
from urllib.parse import urlparse

from bs4 import BeautifulSoup

from .base import Event, clean

CACHE = Path(__file__).resolve().parent.parent / "data" / "clubinfo.json"
PER_RUN = 70                     # pages per run; the rest follows the next day
log = logging.getLogger("clubinfo")

NO_NAME = re.compile(r"^(all ?night( long)?|open to close|extended set|t\.?b\.?[ac]\.?|and more.*|en meer.*|& more|more tba|more|special guests?|"
                     r"(and |\+ )?special guests?.*|powered by .*|18\+|21\+|a-z|live|free|gratis|line[- ]?up|\d+ ?(hrs|uur))$", re.I)


def names(parts) -> list[str] | None:
    """Clean list of acts, or None when it isn't one (fewer than two names, or sentences)."""
    out = []
    for p in parts:
        p = re.sub(r"\s*\b\d{1,2}[:.]\d{2}\s*[-–]\s*\d{1,2}[:.]\d{2}\b\s*", " ", clean(p)).strip(" ,;:–-•･|/")
        p = re.sub(r"\s+(and|\+|&|en) (more|special guests?|friends)( tba)?$", "", p, flags=re.I)
        if p and not NO_NAME.match(p) and p.casefold() not in {x.casefold() for x in out}:
            out.append(p)
    return out if len(out) >= 2 and all(len(p) <= 60 for p in out) else None


def split_list(text: str) -> list[str] | None:
    """'A, B B2B C & D' → ['A', 'B B2B C', 'D']; 'A | B' and 'A • B' too. Without a list sign: None."""
    sep = next((s for s in (r"\s*[•･|]\s*", r",\s+", r"\s+/\s+") if re.search(s, text)), None)
    if not sep:
        return None
    parts = re.split(sep, text)
    if "," in sep and " & " in parts[-1]:                     # only the last one: 'AUNT & UNK, DRUM SONG' is two acts
        parts[-1:] = parts[-1].split(" & ", 1)
    return names(parts)


def from_title(title: str) -> list[str] | None:
    t = re.split(r"\s+w/\s*", title, flags=re.I)[-1]
    head, colon, tail = t.partition(": ")
    if colon and re.search(r"[,•･|]", tail) and not re.search(r"[,•･|]", head):      # 'NYD: A • B', 'Jangala: A, B & C'
        t = tail
    return split_list(t) if re.search(r"[,•･|]", t) else None


def from_text(html: str) -> list[str] | None:
    """The lines under a 'LINE-UP' heading, until the first empty line."""
    if not re.search(r"line[- ]?up", html or "", re.I):
        return None
    text = re.sub(r"<br\s*/?>|</(p|li|div|h\d)>", "\n", html)
    lines = [clean(x) for x in text.split("\n")]
    for i, line in enumerate(lines):
        m = re.match(r"^\W*line[- ]?up\W*(.*)$", line, re.I)
        if not m:
            continue
        rest, j = ([m.group(1)] if m.group(1) else []), i + 1
        while not rest and j < len(lines) and not lines[j]:
            j += 1
        while j < len(lines) and lines[j]:
            rest.append(lines[j])
            j += 1
        return split_list(rest[0]) if len(rest) == 1 else names(rest)
    return None


RULES = re.compile(r"cookie|javascript|awareness|harass|huisregels|house rules|minimum ?age|minimumleeftijd|ear ?plugs|doorhost|listen to your body|lidmaatschap|"
                   r"membership|verkocht ticket doneert|privacy|nieuwsbrief|newsletter|stadspas|nachtpas|refund|embed|"
                   r"camera|sticker|reserve the right|zaal open|hoofdprogramma|^in paradiso\b|aanmelden|indiestadpas|this program is part|please (read|adhere)|time slots?|matineevertoning", re.I)
EMOJI = re.compile("[\U0001F000-\U0001FAFF\u2600-\u27BF\u2B00-\u2BFF\uFE0F\u200D\u2300-\u23FF]+")
PLACE_TIME = re.compile("[\U0001F4CD\U0001F5D3\U0001F4C5\u23F0\U0001F39F]")      # a list with pin, calendar, clock, ticket
SALES = re.compile(r"^(\W*(get|grab|buy|koop|haal) .*tickets?\b.*|.*klik hier.*|.*tickets? (are |zijn )?(now )?(available|verkrijgbaar).*|.*(coming|announced|revealed) soon.*|see you .*|stay tuned.*|.*\bfollow (us|@).*|re-?entry.*|tot dan.*|doors? (open|at).*|"
                   r"\W*(line[- ]?up|date|datum|when|where|locatie|location|time|tijd)\b.*)$", re.I)


def about(paragraphs, title: str = "", most: int = 300) -> str | None:
    """The first real sentences of the venue's own text, at most `most` characters. House rules, sales talk and headings are left out."""
    out = ""
    for p in paragraphs:
        p = PLACE_TIME.split(clean(p))[0]
        p = re.sub(r"https?://\S+|\S+@\S+\.\w+", "", EMOJI.sub(" ", p))
        p = re.sub(r"\s+([,.!?])", r"\1", re.sub(r"([a-zà-ÿ][.!?])(?=[A-Z][a-z])", r"\1 ", clean(p)))
        p = re.sub(r"\s*\b[A-Z ]{5,}:\s*$", "", p)                     # 'THE NIGHT:' with the list cut off
        if p.count("●") + p.count("•") >= 3:
            continue                                                # names, not a text
        if re.match(r"^\W*(line[- ]?up|good to know|dinner|diner)\b", p, re.I):
            break                                                   # from here on it is a list or practical
        if len(p) < 40 or RULES.search(p) or p.upper() == p or p.casefold() == title.casefold():
            if out and RULES.search(p):
                break
            continue
        for s in re.split(r"(?<=[.!?…])\s+(?=[\"'“‘A-ZÀ-Ý0-9])", p):
            if SALES.match(s) or (title and s.casefold().strip(" .!") == title.casefold()):
                continue
            if len(out) + len(s) + 1 > most:
                return out.strip() or None if out else s[:most].rsplit(" ", 1)[0].rstrip(" ,;:–-") + "…"
            out += s + " "
    return out.strip() or None


def paragraphs(html: str) -> list[str]:
    """Shop text (HTML with <p> and <br>) → its paragraphs."""
    return [clean(x) for x in re.split(r"(?:<br\s*/?>\s*){2,}|</(?:p|div|h\d|li)>", html or "") if clean(x)]


def genre(text) -> str | None:
    """'Hip Hop, R&B, Throwbacks' or ['Techno', 'Clubnacht'] → 'Techno · Groovy'; None when it reads like a sentence."""
    parts = text if isinstance(text, (list, tuple)) else re.split(r"\s*[,/|·]\s*", clean(text))
    parts = [clean(p) for p in parts]
    parts = [p for p in parts if p and not re.match(r"^(clubnacht|club ?night|concert|club|dance|overig|other|dj|producer|dansbaar|feest|hitjes|live)$", p, re.I)]
    parts = ["Queer" if p == "LGBTQIA+" else p for p in parts]
    return " · ".join(parts[:4]) if parts and all(len(p) <= 28 for p in parts[:4]) else None


def euro(amounts) -> str | None:
    """Prices in cents → '€ 12,50' or '€ 12,50–€ 18,00'; only zeros → 'gratis'."""
    amounts = sorted({int(a) for a in amounts})
    paid = [a for a in amounts if a > 0]
    if not paid:
        return "gratis" if amounts else None
    fmt = lambda a: f"€ {a // 100},{a % 100:02d}"
    return fmt(paid[0]) if paid[0] == paid[-1] else f"{fmt(paid[0])}–{fmt(paid[-1])}"


# ---------------------------------------------------------------- prices from the event's own page
def _weticket(client, url: str) -> str | None:
    """The event page names its organisation and time slot; the shop then loads its ticket types from this address."""
    m = re.search(r'__NEXT_DATA__"[^>]*>(.*?)</script>', client.get_text(url), re.S)
    e = json.loads(m.group(1))["props"]["pageProps"]["event"]
    slot = (e.get("first_timeslot") or {}).get("uuid")
    org = (e.get("organisation") or {}).get("uuid")
    if not slot or not org:
        return None
    data = client.get_json(f"https://api.weticket.io/v2/api/visitor/organisations/{org}/shops/{e['uuid']}/product-types",
                           params={"selectedTimeslotUuid": slot})
    return weticket_price(data)


def weticket_price(data: dict) -> str | None:
    return euro(t["price"] + (t.get("service_costs") or 0) if t["price"] else 0 for t in data.get("tickets") or []
                if t.get("type") == "ticket" and t.get("online_visible") and not t.get("is_nachtpas_ticket") and not t.get("is_locked_with_voucher")
                and not re.search(r"workshop|dinner|diner|locker|guest ?list", t.get("name") or "", re.I))


def raum_price(html: str) -> str | None:
    text = clean(BeautifulSoup(html, "html.parser").get_text(" "))
    num = lambda s: int(s.replace(".", "").replace(",", ""))
    return euro(num(a) + num(b) for a, b in re.findall(r"€ ?(\d+,\d\d) ?\+ ?€ ?(\d+,\d\d) ?servicekosten", text))


def paradiso_price(html: str) -> str | None:
    return euro(round(float(p) * 100) for p in re.findall(r'"price":"?(\d+(?:\.\d+)?)"?,"priceCurrency":"EUR"', html.replace('\\"', '"')))


def _page(price):
    """Price and text from one page; texts of the shop feeds come with the feed."""
    def read(client, url: str) -> dict:
        html = client.get_text(url)
        soup = BeautifulSoup(html, "html.parser")
        for t in soup(["script", "style", "nav", "footer", "header"]):
            t.decompose()
        ps = [p.get_text(" ") for p in soup.select("p")]
        acts = names(x for p in ps if p.count("●") >= 3 for x in p.split("●"))
        return {"price": price(html), "about": about(ps), **({"lineup": acts} if acts else {})}
    return read


READERS = {"weticket.io": lambda c, u: {"price": _weticket(c, u)}, "clubraum.nl": _page(raum_price), "paradiso.nl": _page(paradiso_price)}


def _reader(url: str):
    host = urlparse(url).netloc
    return next((f for h, f in READERS.items() if host == h or host.endswith("." + h)), None)


def enrich(events: list[Event], client, today: date, cache_path: Path = CACHE) -> dict:
    """Fill lineup and price of club nights in place. Any failure leaves the event as it was. Returns the counts for status.json."""
    try:
        cache = json.loads(cache_path.read_text())
    except (OSError, ValueError):
        cache = {}
    for e in events:
        if e.category != "club":
            e.lineup = e.genre = e.about = None
    clubs, asked, failed = [e for e in events if e.category == "club" and e.kind == "event"], 0, {}
    for e in clubs:
        e.lineup = max((e.lineup, from_title(e.title)), key=lambda x: len(x or ()))      # a shop text sometimes stops halfway
        e.price = re.sub(r"€(?=\d)", "€ ", e.price) if e.price else None
        host = urlparse(e.url).netloc
        read = None if e.price else _reader(e.url)
        if not read:
            continue
        old = cache.get(e.url)
        if old and "about" not in old and not host.endswith("weticket.io"):
            old = None                                          # kept from before the texts were read too
        keep = 2 if e.start.date() <= today + timedelta(days=3) else 7
        due = not old or date.fromisoformat(old["checked"]) + timedelta(days=keep) <= today
        if due and asked < PER_RUN and failed.get(host, 0) < 3:          # a site that fails three times is left alone this run
            asked += 1
            try:
                old = {**read(client, e.url), "checked": today.isoformat()}
                cache[e.url] = old
            except Exception as exc:  # a price is a bonus
                failed[host] = failed.get(host, 0) + 1
                log.warning("no price from %s: %s: %s", e.url, type(exc).__name__, str(exc)[:120])
        e.price, e.about = (old or {}).get("price"), e.about or (old or {}).get("about")
        e.lineup = e.lineup or (old or {}).get("lineup")
        e.free = e.free or e.price == "gratis"
    wanted = {e.url for e in clubs}
    cache_path.write_text(json.dumps({u: v for u, v in sorted(cache.items()) if u in wanted}, ensure_ascii=False, indent=1) + "\n")
    counts = {"nights": len(clubs), "lineup": sum(bool(e.lineup) for e in clubs), "price": sum(bool(e.price) for e in clubs),
              "genre": sum(bool(e.genre) for e in clubs), "about": sum(bool(e.about) for e in clubs),
              "pages_read": asked, "pages_failed": sum(failed.values())}
    log.info("clubs: %s", counts)
    return counts
