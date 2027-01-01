"""Line-ups and prices of club nights (scrapers/_clubinfo.py)."""
import json
from datetime import date, datetime

from scrapers._clubinfo import about, enrich, euro, from_text, from_title, genre, paradiso_price, raum_price, split_list, weticket_price
from scrapers.base import TZ, Event
from scrapers.melkweg import page_prices


def test_lineup_from_title():
    assert from_title("Sissi's Friday w/ Jangala: Mattik, Bram Noel & Ninavannina") == ["Mattik", "Bram Noel", "Ninavannina"]
    assert from_title("NYD: Doppelgang • Emvae & Moxes • Makam • powered by BUD") == ["Doppelgang", "Emvae & Moxes", "Makam"]
    assert from_title("SKATECAFE PRESENTS W/ AUNT & UNK, DRUM SONG (DJ), UNAUNA") == ["AUNT & UNK", "DRUM SONG (DJ)", "UNAUNA"]
    for t in ("MOODY MEHRAN | ALL NIGHT", "ICONIC", "Elevate: Bakru & Jackie Ong", "De Nieuwjaarsdans w/ Tjade & Friends", "333 - 3 YEARS",
              "B-MOVIE: Lust & Sound in West-Berlin (matinee)"):
        assert from_title(t) is None, t


def test_lineup_from_text_stops_at_the_empty_line():
    html = "<p> Doors 21:00 </p><br><p> <b>LINE-UP</b> </p><p> Eileen </p><p> Retromigration </p><p> Polli Panda </p><br><p> <b>DINNER</b> </p><p> Join us </p>"
    assert from_text(html) == ["Eileen", "Retromigration", "Polli Panda"]
    assert from_text("<p>A great party</p>") is None
    assert split_list("Pedro da Mata, Not Yet, Guiz + special guests") == ["Pedro da Mata", "Not Yet", "Guiz"]


def test_about_and_genre():
    assert about(["Zaal open : 23:59 , Zaal sluit : 04:30 , Hoofdprogramma : 23:59", "Our party is back, twice as nice!Starting after midnight we dance ONWARD. ❤️🔥 Get your tickets now."]) \
        == "Our party is back, twice as nice! Starting after midnight we dance ONWARD."
    assert about(["As always, we will cover your phone’s camera with a sticker at the entrance."]) is None
    assert about(["Expect heavy percussions and familiar faces. THE NIGHT: 📍 Bitterzoet ⏰ 23:30", "LINE-UP A, B"]) == "Expect heavy percussions and familiar faces."
    long = about(["Een hele fijne avond in de club met muziek. " * 12])
    assert len(long) <= 300 and long.endswith(".")
    assert genre("Hip-hop, R&B, Reggaeton") == "Hip-hop · R&B · Reggaeton" and genre(["Techno", "Groovy", "Clubnacht"]) == "Techno · Groovy"
    assert genre(["LGBTQIA+", "DJ"]) == "Queer" and genre(["Clubnacht"]) is None and genre("") is None


def test_prices():
    assert euro([1500, 2050]) == "€ 15,00–€ 20,50" and euro([1350, 1350]) == "€ 13,50" and euro([0]) == "gratis" and euro([]) is None
    t = dict(type="ticket", online_visible=True, service_costs=50)
    assert weticket_price({"tickets": [{**t, "name": "presale", "price": 1500}, {**t, "name": "door", "price": 2000},
                                       {**t, "name": "Workshop + club", "price": 4000}, {**t, "name": "pass", "price": 0, "is_nachtpas_ticket": True}]}) == "€ 15,50–€ 20,50"
    assert raum_price("<b>€ 12,50</b> + € 1,00 servicekosten <b>€ 15,00</b> + € 1,00 servicekosten") == "€ 13,50–€ 16,00"
    assert paradiso_price('{"price":10.5,"priceCurrency":"EUR"}') == "€ 10,50"
    page = json.dumps({"ticketPrices": {"t1": {"show": True, "label": "regular", "price": "€ 22"}, "t2": {"show": True, "label": "door", "price": "€ 25,50"},
                                        "t3": {"show": False, "label": "community", "price": "€ 5"}}}, ensure_ascii=False, separators=(",", ":"))
    assert page_prices(page) == [2200, 2550]


class Shop:
    def __init__(self, fail=False):
        self.asked, self.fail = 0, fail

    def get_text(self, url):
        self.asked += 1
        if self.fail:
            raise OSError("down")
        return '"price":10.5,"priceCurrency":"EUR"'


def _night(**kw):
    return Event(id="paradiso-1", title="ICONIC", venue="Paradiso", start=datetime(2027, 1, 20, 23, 0, tzinfo=TZ), url="https://www.paradiso.nl/programma/iconic/1", category="club", **kw)


def test_enrich_asks_once_a_week(tmp_path):
    cache, shop = tmp_path / "c.json", Shop()
    for day, asked in ((1, 1), (3, 1), (8, 2)):
        e = _night()
        enrich([e], shop, date(2027, 1, day), cache)
        assert e.price == "€ 10,50" and shop.asked == asked
    e = _night()
    enrich([e], Shop(fail=True), date(2027, 1, 16), cache)               # the site is down: the last known price stays
    assert e.price == "€ 10,50"
    film = _night()
    film.category, film.lineup = "film", ["A", "B"]
    enrich([film], shop, date(2027, 1, 1), tmp_path / "d.json")
    assert film.price is None and film.lineup is None
