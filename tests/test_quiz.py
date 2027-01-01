"""Pub quizzes on the Pils map: the reviewed file and the weekly search (pils/quiz/scan.py)."""
import importlib.util
import json
import re
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("quizscan", ROOT / "pils" / "quiz" / "scan.py")
scan = importlib.util.module_from_spec(spec)
spec.loader.exec_module(scan)


def test_quizzes_json():
    data = json.loads((ROOT / "site" / "pils" / "quizzes.json").read_text())
    date.fromisoformat(data["updated"])
    ids = [c["id"] for c in data["cafes"]]
    assert len(ids) == len(set(ids)) and len(ids) >= 10
    for c in data["cafes"]:
        assert c["name"] and c["url"].startswith("https://") and 52.27 < c["lat"] < 52.44 and 4.72 < c["lng"] < 5.08, c["id"]
        assert c["quizzes"]
        for q in c["quizzes"]:
            assert sum(k in q for k in ("every", "nth", "dates")) == 1, c["name"]
            if "dates" in q:
                assert q["dates"] and all(date.fromisoformat(d) for d in q["dates"])
            else:
                assert q["day"] in range(7) and q.get("every", "week") in ("week", "2weeks")
                assert all(n in (-1, 1, 2, 3, 4) for n in q.get("nth", []))
            assert re.fullmatch(r"\d\d:\d\d", q.get("time", "20:00"))


def test_snippets_skip_menus():
    text = "Home Menu Pubquiz Contact " + "x " * 400 + "Elke maandag pubquiz om 19:30 uur, 5 euro." + " y" * 300 + " Pubquiz Privacy"
    out = scan.snippets(text)
    assert len(out) == 1 and "19:30" in out[0]
    assert scan.snippets("Wij schenken bier.") == []


def test_check_site_follows_quiz_page_first(monkeypatch):
    pages = {"https://cafe.nl/": '<a href="/agenda">Agenda</a><a href="/quiz">Pubquiz</a>',
             "https://cafe.nl/quiz": "Iedere dinsdag pubquiz om 20:00 uur", "https://cafe.nl/agenda": "Zondag jazz"}

    class R:
        ok, headers = True, {"content-type": "text/html; charset=utf-8"}

        def __init__(self, url):
            self.url, self.text = url, pages[url]

    monkeypatch.setattr(scan.requests, "get", lambda url, **k: R(url))
    monkeypatch.setattr(scan.time, "sleep", lambda s: None)
    res = scan.check_site({"web": "https://cafe.nl/"})
    assert res["url"] == "https://cafe.nl/quiz" and "dinsdag" in res["text"]


def test_unreadable_site_keeps_evidence(monkeypatch):
    monkeypatch.setattr(scan, "check_site", lambda s: None)
    ev = {"a": {"name": "A", "text": "pubquiz"}}
    scan.scan_sites([{"id": "a", "name": "A", "web": "a.nl"}], ev)
    assert ev["a"]["text"] == "pubquiz"


def test_build_versions_assets(tmp_path):
    """A page must never run with a script of another build (empty app on 2 Jan 2027)."""
    import shutil
    import sys
    sys.path.insert(0, str(ROOT))
    import build
    shutil.copytree(ROOT / "site", tmp_path / "s")
    build.version_assets(tmp_path / "s")
    page, app = (tmp_path / "s" / "index.html").read_text(), (tmp_path / "s" / "app.js").read_text()
    assert re.search(r'src="app\.js\?v=\w{10}"', page) and re.search(r'href="style\.css\?v=\w{10}"', page)
    assert not re.search(r'"(pils|app)\.js"', app + page)
