"""Wide weekly search for pub quizzes: every Amsterdam café website we know + their Instagram accounts.

    python pils/quiz/scan.py --sites            # ~800 café sites, home page + up to 3 quiz/agenda pages (~2–4 min)
    python pils/quiz/scan.py --instagram 0      # one seventh (0–6) of the accounts, official Graph API (IG_TOKEN, IG_USER_ID)
    python pils/quiz/scan.py --todo             # what changed since the last review (read by the Claude task, see README.md)
    python pils/quiz/scan.py --done             # mark everything as reviewed

Nothing goes on the map by itself: this only collects evidence (the text around the word 'quiz') in evidence.json.
site/pils/quizzes.json holds the reviewed quizzes. Run by .github/workflows/quiz.yml.
Bot checks are never bypassed: a site that refuses us is skipped.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urljoin, urlparse

import requests
from bs4 import BeautifulSoup

HERE = Path(__file__).resolve().parent
SOURCES, EVIDENCE = HERE / "sources.json", HERE / "evidence.json"
UA = {"User-Agent": "AmsterdamAgendaBot/1.0 (personal event calendar; weekly pub quiz check)", "Accept-Language": "nl,en;q=0.8"}
QUIZ_RE = re.compile(r"(?:pub|pop|muziek|music|kennis|movie|film)?[ -]?quiz|trivia", re.I)
LINK_RE = re.compile(r"quiz|trivia|agenda|event|evenement|activit|programma|kalender|calendar|whats?-?on", re.I)
BOT_RE = re.compile(r"<title>(One moment, please|Just a moment|Even geduld)", re.I)
POST_DAYS = 35
PAGES = 3


def page(html: str) -> tuple[str, list[tuple[str, str]]]:
    soup = BeautifulSoup(html, "html.parser")
    links = [(a["href"], a.get_text(" ", strip=True)) for a in soup.select("a[href]")]
    for tag in soup(["script", "style", "svg"]):
        tag.decompose()
    return re.sub(r"\s+", " ", soup.get_text(" ")), links


def snippets(text: str, before: int = 160, after: int = 420, most: int = 4) -> list[str]:
    """The text around each mention of a quiz; menus (a mention without a day, date or time nearby) are left out."""
    out, end = [], -1
    for m in QUIZ_RE.finditer(text):
        if m.start() < end:
            continue
        start, end = max(0, m.start() - before, end), m.end() + after
        out.append(text[start:end].strip())
    useful = [s for s in out if re.search(r"\d{1,2}[.:]\d\d|(maan|dins|woens|donder|vrij|zater|zon)dag|(mon|tues|wednes|thurs|fri|satur|sun)day"
                                          r"|\b\d{1,2} (jan|feb|m(aa)?rt|apr|mei|jun|jul|aug|sep|okt|nov|dec)", s, re.I)]
    return (useful or out[:1])[:most]


def _get(url: str) -> requests.Response | None:
    r = requests.get(url, headers=UA, timeout=12)
    if not r.ok or BOT_RE.search(r.text[:3000]):
        return None
    if "charset" not in r.headers.get("content-type", "").lower():
        r.encoding = "utf-8"
    return r


def check_site(src: dict) -> dict | None:
    """→ {url, text} ('' = the site works but names no quiz), None = the site could not be read."""
    most = 80 if src.get("id", "").startswith("list-") else 4       # an overview page names dozens of cafés
    url = src["web"] if src["web"].startswith("http") else "https://" + src["web"]
    try:
        r = _get(url)
        if r is None:
            return None
        text, links = page(r.text)
        found = [(r.url, s) for s in snippets(text, most=most)]
        host, todo = urlparse(r.url).netloc, {}
        for href, label in links:
            full = urljoin(r.url, href).split("#")[0]
            if urlparse(full).netloc == host and full != r.url and LINK_RE.search(href + " " + label) \
                    and not re.search(r"\.(pdf|jpe?g|png|ics)$|mailto:|format=ical", full):
                todo.setdefault(full, 0 if QUIZ_RE.search(href + " " + label) else 1)
        for full in sorted(todo, key=todo.get)[:PAGES]:
            time.sleep(1)
            try:
                r = _get(full)
            except requests.RequestException:
                continue
            if r is not None:
                found += [(full, s) for s in snippets(page(r.text)[0])]
    except (requests.RequestException, ValueError):
        return None
    seen, keep = set(), []
    for u, s in found:
        if s not in seen:
            seen.add(s)
            keep.append((u, s))
    best = next((u for u, _ in keep if QUIZ_RE.search(u)), keep[0][0] if keep else None)
    return {"url": best, "text": "\n".join(s for _, s in keep[:most + 1])}


def scan_sites(sources: list[dict], ev: dict) -> None:
    todo = [s for s in sources if s.get("web")]
    with ThreadPoolExecutor(16) as pool:
        results = list(pool.map(check_site, todo))
    ok = hits = 0
    for src, res in zip(todo, results):
        if res is None:
            continue                                     # keep what we had: a site that is down is not a quiz that stopped
        ok += 1
        old = ev.get(src["id"], {})
        if res["text"]:
            hits += 1
        if res["text"] or old.get("text"):
            ev[src["id"]] = {**old, "name": src["name"], "url": res["url"] or old.get("url"), "text": res["text"], "checked": date.today().isoformat()}
    print(f"sites: {ok}/{len(todo)} read, {hits} mention a quiz")


def scan_instagram(sources: list[dict], ev: dict, part: int, only: str = "") -> None:
    sys.path.insert(0, str(HERE.parent.parent / "instagram"))
    from fetch import discover                           # official Graph API, Business Discovery
    token, user = os.environ["IG_TOKEN"], os.environ["IG_USER_ID"]
    # cafés that already mentioned a quiz come first, so part 0 holds the most likely ones
    accounts = sorted((s for s in sources if s.get("ig")), key=lambda s: (s["id"] not in ev, s["id"]))
    size = -(-len(accounts) // 7)
    bad = ev.setdefault("_private", {})                  # personal accounts: the API can't read them; tried again after 8 weeks
    session = requests.Session()
    session.headers["User-Agent"] = UA["User-Agent"]
    ok = hits = 0
    if only:                                             # a few accounts by name, e.g. cafés that were just added
        names = {n.strip().lstrip("@") for n in only.split(",")}
        accounts, part, size = [s for s in accounts if s["ig"] in names], 0, len(accounts)
    for src in accounts[part * size:(part + 1) * size]:
        if bad.get(src["ig"], "") > (date.today() - timedelta(days=56)).isoformat():
            continue
        try:
            posts = discover(session, user, token, src["ig"])
        except Exception as exc:
            if re.search(r"\(#(4|17|32)\)", str(exc)):
                print("STOP: Meta request limit reached; the rest follows next week")
                break
            if "nvalid user id" in str(exc):
                bad[src["ig"]] = date.today().isoformat()
            else:
                print(f"{src['ig']}: {str(exc)[:160]}")
            continue
        finally:
            time.sleep(1)
        ok += 1
        cutoff = datetime.now(timezone.utc) - timedelta(days=POST_DAYS)
        found = [{"date": p["timestamp"][:10], "url": p.get("permalink"), "text": re.sub(r"\s+", " ", p["caption"])[:600]} for p in posts
                 if QUIZ_RE.search(p.get("caption") or "") and datetime.strptime(p["timestamp"], "%Y-%m-%dT%H:%M:%S%z") > cutoff][:3]
        old = ev.get(src["id"], {})
        if found or old.get("posts"):
            ev[src["id"]] = {**old, "name": src["name"], "posts": found}
        hits += bool(found)
    print(f"instagram part {part}: {ok} accounts read, {hits} posted about a quiz")


def fingerprint(e: dict) -> str:
    text = (e.get("text") or "") + "|".join(p["url"] or "" for p in e.get("posts") or [])
    return hashlib.sha1(re.sub(r"\W+", "", text).lower().encode()).hexdigest()[:12]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--sites", action="store_true")
    ap.add_argument("--instagram", type=int, choices=range(7), metavar="0-6")
    ap.add_argument("--accounts", default="", help="with --instagram: only these Instagram names, comma separated")
    ap.add_argument("--todo", action="store_true")
    ap.add_argument("--done", action="store_true")
    args = ap.parse_args()
    sources = json.loads(SOURCES.read_text())["sources"]
    ev = json.loads(EVIDENCE.read_text()) if EVIDENCE.exists() else {}
    cafes = {k: v for k, v in ev.items() if not k.startswith("_")}
    if args.todo:
        new = {k: v for k, v in cafes.items() if fingerprint(v) != v.get("reviewed")}
        for k, v in new.items():
            print(f"\n## {k} · {v['name']} · {v.get('url')}\n{v.get('text') or '(the site no longer mentions a quiz)'}")
            for p in v.get("posts") or []:
                print(f"  instagram {p['date']} {p['url']}: {p['text']}")
        print(f"\n{len(new)} of {len(cafes)} cafés changed; last review {ev.get('_reviewed', 'never')}")
        return 0
    if args.done:
        for v in cafes.values():
            v["reviewed"] = fingerprint(v)
        ev["_reviewed"] = date.today().isoformat()
    if args.sites:
        scan_sites(sources, ev)
    if args.instagram is not None:
        scan_instagram(sources, ev, args.instagram, args.accounts)
    EVIDENCE.write_text(json.dumps(ev, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
