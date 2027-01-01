#!/usr/bin/env python3
"""Assemble the static site in _site/: site/* + data/events.json, data/status.json, venues.json, events.ics."""
import hashlib
import json
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "_site"


def version_assets(out: Path) -> None:
    """style.css → style.css?v=<hash of its content>, same for the scripts. Phones keep files for 10 minutes: without this a new page could
    run with an old script, which left the whole app empty on 2 Jan 2027. Now a page always gets exactly the files it was built with."""
    def stamp(path: str) -> str:
        return f"{path}?v={hashlib.sha1((out / path).read_bytes()).hexdigest()[:10]}"

    def replace(file: str, paths: list[str]) -> None:
        text = (out / file).read_text()
        for p in paths:
            text, n = re.subn(f'"{re.escape(p)}"', f'"{stamp(p)}"', text)
            assert n, f"{p} not found in {file}"
        (out / file).write_text(text)

    replace("app.js", ["pils.js", "pils/config.js", "vendor/leaflet-maplibre-gl.js"])      # first: this changes app.js itself
    replace("index.html", ["app.js", "style.css"])


def add_addresses(path: Path) -> None:
    """Street and position of the venue in each club night, for the poster view."""
    venues = json.loads((ROOT / "venues.json").read_text())
    data = json.loads(path.read_text())
    for e in data["events"]:
        v = venues["venues"].get(e["venue"]) or venues["venues"].get(venues.get("aliases", {}).get(e["venue"], ""))
        if e.get("category") == "club" and v:
            e["place"] = {"addr": re.split(r",|\(", v.get("address") or "")[0].strip(), "lat": v["lat"], "lng": v["lng"]}
    path.write_text(json.dumps(data, ensure_ascii=False))


def main() -> None:
    if OUT.exists():
        shutil.rmtree(OUT)
    shutil.copytree(ROOT / "site", OUT)
    (OUT / "data").mkdir()
    for name in ("events.json", "status.json"):
        shutil.copy2(ROOT / "data" / name, OUT / "data" / name)
    add_addresses(OUT / "data" / "events.json")
    if (ROOT / ".posters").is_dir():                        # small club posters, see posters.py
        data = json.loads((OUT / "data" / "events.json").read_text())
        for e in data["events"]:
            name = hashlib.sha1((e.get("image") or "").encode()).hexdigest()[:16] + ".webp"
            if e.get("category") == "club" and (ROOT / ".posters" / name).exists():
                e["poster"] = "posters/" + name
                if (ROOT / ".posters" / name.replace(".webp", "-l.webp")).exists():
                    e["big"] = True                                 # the larger copy for the poster view
        (OUT / "data" / "events.json").write_text(json.dumps(data, ensure_ascii=False))
        shutil.copytree(ROOT / ".posters", OUT / "posters")
    shutil.copy2(ROOT / "data" / "events.ics", OUT / "events.ics")
    shutil.copy2(ROOT / "venues.json", OUT / "data" / "venues.json")
    version_assets(OUT)
    (OUT / ".nojekyll").touch()
    print(f"built {OUT}")


if __name__ == "__main__":
    main()
