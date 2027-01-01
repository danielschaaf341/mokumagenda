#!/usr/bin/env python3
"""Small copies of the club posters for the Clubs tab (user wish 1 Jan 2027: the venues' own files are up to 6 MB, so they loaded slowly).

Each picture of a club night becomes a WebP of at most 480×600 (4:5, ~30 kB) in .posters/<hash of its url>.webp; build.py copies them to
_site/posters/ and puts the path in the event as "poster". Run by the update workflow after the scrape; .posters/ is kept between runs
(actions/cache), so only new pictures are fetched. A picture that fails is skipped: the site then uses the venue's own file.
"""
from __future__ import annotations

import hashlib
import io
import json
import sys
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlparse

import requests
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent
OUT = ROOT / ".posters"
W, H = 480, 600
BIG = 2                          # the poster view gets a copy of twice that size (<name>-l.webp), only fetched when someone opens it
UA = {"User-Agent": "AmsterdamAgendaBot/1.0 (personal event calendar; small poster previews)"}


def name(url: str) -> str:
    return hashlib.sha1(url.encode()).hexdigest()[:16] + ".webp"


def large(url: str) -> str:
    return name(url).replace(".webp", "-l.webp")


def wanted(events: list[dict]) -> list[str]:
    return list(dict.fromkeys(e["image"] for e in events if e.get("category") == "club" and e.get("image")))


def shrink(data: bytes, W: int = W, H: int = H, quality: int = 74) -> bytes:
    img = ImageOps.exif_transpose(Image.open(io.BytesIO(data)))
    img = img.convert("RGBA" if img.mode in ("RGBA", "LA", "PA") or "transparency" in img.info else "RGB")
    scale = min(1, img.width / W, img.height / H)             # never bigger than the original
    img = ImageOps.fit(img, (max(1, round(W * scale)), max(1, round(H * scale))), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, "WEBP", quality=quality, method=6)
    return buf.getvalue()


def _host(urls: list[str]) -> list[str]:
    failed = []
    for url in urls:
        try:
            r = requests.get(url, headers=UA, timeout=25)
            r.raise_for_status()
            (OUT / large(url)).write_bytes(shrink(r.content, W * BIG, H * BIG, 70))
            (OUT / name(url)).write_bytes(shrink(r.content))
        except Exception as exc:  # one broken picture must not stop the rest
            failed.append(f"{url}: {type(exc).__name__}")
        time.sleep(0.4)
    return failed


def main() -> int:
    urls = wanted(json.loads((ROOT / "data" / "events.json").read_text())["events"])
    OUT.mkdir(exist_ok=True)
    keep = {f(u) for u in urls for f in (name, large)}
    for old in OUT.glob("*.webp"):
        if old.name not in keep:
            old.unlink()
    hosts = defaultdict(list)
    for u in urls:
        if not (OUT / name(u)).exists() or not (OUT / large(u)).exists():
            hosts[urlparse(u).netloc].append(u)
    with ThreadPoolExecutor(8) as pool:                       # one worker per host, so each site gets one request at a time
        failed = [f for part in pool.map(_host, hosts.values()) for f in part]
    files = list(OUT.glob("*.webp"))
    print(f"posters: {sum(map(len, hosts.values())) - len(failed)} new, {len(files)} in total, {sum(f.stat().st_size for f in files) // 1024} kB")
    for f in failed:
        print("  failed", f)
    return 0


if __name__ == "__main__":
    sys.exit(main())
