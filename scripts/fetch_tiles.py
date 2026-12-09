#!/usr/bin/env python3
"""Download OSM raster tiles covering the study area (z6-z10) for local use.

The dashboard previously relied on tile.openstreetmap.org at runtime, which is
blocked in some workspace/proxy environments. Bundling a small AOI extract makes
the basemap work offline and through any proxy.

Tiles: ~150 files, roughly 2-4 MB. Attribution: © OpenStreetMap contributors.
"""
from __future__ import annotations

import math
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets" / "tiles"
BBOX = (87.85, 23.95, 89.30, 25.35)  # lon_min, lat_min, lon_max, lat_max
ZOOMS = range(6, 11)
UA = {"User-Agent": "Rajshahi-LULUC/1.0 (research dashboard; contact: project owner)"}


def deg2num(lat: float, lon: float, z: int) -> tuple[int, int]:
    n = 2 ** z
    x = int((lon + 180.0) / 360.0 * n)
    lat_r = math.radians(lat)
    y = int((1.0 - math.asinh(math.tan(lat_r)) / math.pi) / 2.0 * n)
    return x, y


def tiles() -> list[tuple[int, int, int]]:
    out = []
    for z in ZOOMS:
        x0, y0 = deg2num(BBOX[3], BBOX[0], z)
        x1, y1 = deg2num(BBOX[1], BBOX[2], z)
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                out.append((z, x, y))
    return out


def fetch(t: tuple[int, int, int]) -> str:
    z, x, y = t
    dest = OUT / str(z) / str(x) / f"{y}.png"
    if dest.exists() and dest.stat().st_size > 0:
        return "cached"
    dest.parent.mkdir(parents=True, exist_ok=True)
    url = f"https://tile.openstreetmap.org/{z}/{x}/{y}.png"
    for attempt in range(3):
        r = requests.get(url, headers=UA, timeout=30)
        if r.status_code == 200 and r.content:
            dest.write_bytes(r.content)
            return "ok"
        time.sleep(2 * (attempt + 1))
    return f"fail {z}/{x}/{y} {r.status_code}"


def main() -> None:
    ts = tiles()
    print(f"{len(ts)} tiles for z{ZOOMS.start}-{ZOOMS.stop - 1}")
    stats: dict[str, int] = {}
    with ThreadPoolExecutor(max_workers=4) as ex:
        for i, res in enumerate(ex.map(fetch, ts)):
            stats[res.split()[0]] = stats.get(res.split()[0], 0) + 1
            if (i + 1) % 40 == 0:
                print(f"  {i + 1}/{len(ts)}  {stats}")
    total = sum(p.stat().st_size for p in OUT.rglob("*.png"))
    print(f"done: {stats}, {total / 1e6:.1f} MB in {OUT}")


if __name__ == "__main__":
    main()
