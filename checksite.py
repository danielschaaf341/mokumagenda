#!/usr/bin/env python3
"""Opens the site like a visitor on a phone and checks that it really works (user wish 2 Jan 2027, after an update left the app empty).

python checksite.py _site                     # before going live: the freshly built site; exit 1 = don't deploy
python checksite.py https://mokumagenda.nl    # after going live: the real site
  --build _site   wait until the live page is this build     --report   open / close a GitHub issue (gh CLI, e-mails the owner)

Only things of our own can fail the check. Beer prices, map tiles and Leaflet come from others: a problem there is printed, not fatal.
"""
from __future__ import annotations

import argparse
import functools
import json
import os
import re
import sys
import threading
import time
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import Error, Page, sync_playwright

LIVE = "https://mokumagenda.nl"
LABEL, TITLE = "site-kapot", "⚠ De site werkt niet goed"
MIN_EVENTS = 50


class Broken(Exception):
    pass


def need(ok, what: str) -> None:
    if not ok:
        raise Broken(what)


def serve(folder: Path) -> tuple[ThreadingHTTPServer, str]:
    class Quiet(SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    srv = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(folder)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://localhost:{srv.server_port}"


def watch(page: Page, errors: list[str]) -> Page:
    page.on("pageerror", lambda e: errors.append(e.message.split("\n")[0][:160]))
    return page


def wait(page: Page, js: str, what: str, seconds: int = 20) -> None:
    try:
        page.wait_for_function(js, timeout=seconds * 1000)
    except Error:
        raise Broken(what) from None


EVENTS = f"() => document.querySelectorAll('#list .ev').length >= {MIN_EVENTS}"


def see_list(page: Page, url: str, when: str) -> None:
    page.goto(url + "/", wait_until="commit")
    wait(page, EVENTS, f"{when}: de Lijst blijft leeg")
    wait(page, "() => !document.getElementById('splash')", f"{when}: het beginscherm gaat niet weg", 12)
    need(page.inner_text("#top-h1").strip(), f"{when}: geen titel bovenaan")


def visit(browser, url: str) -> list[str]:
    """One visit: list, filter, clubs + poster view, map, feedback, then again and once more without a connection."""
    notes, errors = [], []
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="nl-NL")
    try:
        page = watch(ctx.new_page(), errors)
        see_list(page, url, "eerste bezoek")
        total = page.locator("#list .ev").count()
        page.locator("#cats button").first.click()
        wait(page, f"() => {{ const n = document.querySelectorAll('#list .ev').length; return n > 0 && n < {total}; }}", "filteren in de Lijst werkt niet")
        page.locator("#cats button").first.click()

        page.click('.tabbar [data-view="club"]')
        wait(page, "() => document.querySelectorAll('.poster').length > 0", "de tab Clubs blijft leeg")
        page.locator(".poster .po-pic").first.click()
        wait(page, "() => document.querySelector('.pv .pv-buy')?.href", "een poster gaat niet open")
        page.wait_for_timeout(600)
        page.click(".pv-x")
        wait(page, "() => !document.querySelector('.pv')", "een poster gaat niet dicht")

        page.click('.tabbar [data-view="map"]')
        try:
            page.wait_for_selector("#pils-map.leaflet-container", timeout=20000)
            if not page.locator(".pm").count():
                page.wait_for_timeout(6000)
            notes.append(f"{page.locator('.pm').count()} bierprijzen op de kaart")
            page.click('[data-layer="quiz"]')
            wait(page, "() => document.querySelectorAll('#pils-days button').length > 20", "de pubquizkaart toont geen dagen")
        except Error:
            notes.append("LET OP: de kaart kwam niet (Leaflet of kaartdienst?)")
        page.click('.tabbar [data-view="feedback"]')
        need(page.locator(".fb-row").count() == 3, "de tab Feedback mist knoppen")
        page.click('.tabbar [data-view="list"]')
        wait(page, "() => navigator.serviceWorker?.controller", "het bewaren voor offline gebruik start niet (sw.js)")
        page.close()

        page = watch(ctx.new_page(), errors)
        see_list(page, url, "tweede bezoek")
        page.close()
        ctx.set_offline(True)
        page = watch(ctx.new_page(), errors)
        see_list(page, url, "zonder verbinding")
        need(not errors, "fout in het script: " + " | ".join(dict.fromkeys(errors)))
        notes.insert(0, f"{total} events")
        return notes
    finally:
        ctx.close()


def old_app_new_data(browser, folder: Path) -> str:
    """Phones open the app they saved last time with today's data: the version that is live now must understand the new events.json."""
    errors: list[str] = []
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, service_workers="block", locale="nl-NL")
    try:
        page = ctx.new_page()
        try:                                                         # a broken live site must never hold back its own repair
            page.goto(LIVE + "/", wait_until="load", timeout=30000)
            page.wait_for_function(EVENTS, timeout=20000)
        except Error:
            return "de site die nu live staat werkt zelf niet of is onbereikbaar, overgeslagen"
        page = watch(ctx.new_page(), errors)
        page.route("**/data/events.json", lambda r: r.fulfill(path=folder / "data" / "events.json", content_type="application/json"))
        try:
            page.goto(LIVE + "/", wait_until="load", timeout=30000)
        except Error:
            return "versie van nu niet bereikbaar, overgeslagen"
        wait(page, EVENTS, "de versie die mensen nu op hun telefoon hebben, kan de nieuwe gegevens niet tonen")
        need(not errors, "de versie van nu geeft een fout met de nieuwe gegevens: " + " | ".join(dict.fromkeys(errors)))
        return "versie van nu + nieuwe gegevens: goed"
    finally:
        ctx.close()


def wait_for_build(folder: Path, url: str, seconds: int = 240) -> None:
    want = re.search(r'app\.js\?v=\w+', (folder / "index.html").read_text()).group(0)
    end = time.monotonic() + seconds
    while True:
        try:
            req = urllib.request.Request(f"{url}/?check={int(time.time())}", headers={"User-Agent": "AmsterdamAgendaBot/1.0 (site check)", "Cache-Control": "no-cache"})
            if want in urllib.request.urlopen(req, timeout=20).read().decode():
                return
        except OSError:
            pass
        need(time.monotonic() < end, "de nieuwe versie is na 4 minuten nog niet te zien")
        time.sleep(10)


def check(target: str, build: str | None) -> tuple[bool, str]:
    live, srv = target.startswith("http"), None
    url = target.rstrip("/")
    if not live:
        srv, url = serve(Path(target))
    try:
        if live and build:
            wait_for_build(Path(build), url)
        with sync_playwright() as p:
            browser = p.chromium.launch()
            for turn in (1, 2, 3):                                   # a hiccup is no outage: only three times wrong counts
                try:
                    notes = visit(browser, url)
                    if not live:
                        notes.append(old_app_new_data(browser, Path(target)))
                    return True, " · ".join(notes)
                except (Broken, Error) as exc:
                    why = str(exc).split("\n")[0][:300]
                    print(f"poging {turn}: {why}", flush=True)
                    if turn < 3:
                        time.sleep(5 if not live else 20)
            return False, why
    except Broken as exc:
        return False, str(exc)
    finally:
        if srv:
            srv.shutdown()


def report(ok: bool, text: str, live: bool) -> None:
    from notify import gh
    found = json.loads(gh("issue", "list", "--label", LABEL, "--state", "open", "--json", "number", "--limit", "3"))
    if ok:
        for i in found if live else []:                              # only the real site closes it
            gh("issue", "close", str(i["number"]), "--comment", f"De site werkt weer ✔ ({text})")
        return
    run = f"{os.environ.get('GITHUB_SERVER_URL', 'https://github.com')}/{os.environ.get('GITHUB_REPOSITORY', '')}/actions/runs/{os.environ.get('GITHUB_RUN_ID', '')}"
    body = (f"**{text}**\n\n" + ("Dit gaat over de echte site, mokumagenda.nl." if live else
            "Deze nieuwe versie is **niet** live gezet. De site draait door op de vorige versie.") + f"\n\n[Logboek]({run})\n\nDit bericht sluit vanzelf zodra alles weer werkt.")
    if found:
        gh("issue", "comment", str(found[0]["number"]), "--body-file", "-", input_text=body)
        return
    gh("label", "create", LABEL, "--color", "b60205", "--description", "De site zelf werkt niet goed", "--force")
    gh("issue", "create", "--title", TITLE, "--label", LABEL, "--body-file", "-", input_text=body)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("target")
    ap.add_argument("--build")
    ap.add_argument("--report", action="store_true")
    a = ap.parse_args()
    ok, text = check(a.target, a.build)
    print(("GOED: " if ok else "KAPOT: ") + text)
    if a.report:
        try:
            report(ok, text, a.target.startswith("http"))
        except Exception as exc:  # the message must never hide the result
            print("melden mislukt:", exc)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
