#!/usr/bin/env python3
"""Build a single self-contained HTML file of the dashboard.

The result embeds the app, vendor libraries, JSON layers/series and the
classified-map PNGs, so it can be opened by double-click (file://) without a
web server. Basemap tiles still come from OpenStreetMap when online; the
choropleths and all charts render without them.

Usage:  PYTHONPATH=src python scripts/build_standalone.py
"""
from __future__ import annotations

import base64
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "Rajshahi-Dashboard.html"

JSON_FILES = [
    "data/dashboard/layers/upazilas.geojson",
    "data/dashboard/layers/upazila_climate.geojson",
    "data/dashboard/layers/upazila_lulc.geojson",
    "data/dashboard/series/monthly_climate.json",
    "data/dashboard/series/annual_climate.json",
    "data/dashboard/series/lulc_area.json",
    "data/dashboard/series/transitions.json",
    "data/dashboard/series/upazila_annual.json",
    "data/dashboard/lulc/bounds.json",
    "data/dashboard/climate_summary.json",
    "data/dashboard/lulc_summary.json",
    "data/dashboard/annual_summary.json",
    "data/dashboard/series/change_year.json",
    "data/dashboard/layers/upazila_change.geojson",
]


def esc(js: str) -> str:
    return js.replace("</script", "<\\/script")


def main() -> None:
    embedded = {}
    for rel in JSON_FILES:
        p = ROOT / rel
        if p.exists():
            embedded[rel] = json.loads(p.read_text())
        else:
            print(f"  missing (skipped): {rel}")

    images = {}
    for p in sorted(list((ROOT / "data/dashboard/lulc").glob("*.png"))
                    + list((ROOT / "data/dashboard/annual").glob("*.png"))):
        rel = str(p.relative_to(ROOT))
        images[rel] = "data:image/png;base64," + base64.b64encode(p.read_bytes()).decode()

    tiles = {}
    for p in sorted((ROOT / "assets/tiles").rglob("*.png")):
        key = "/".join(p.relative_to(ROOT / "assets/tiles").with_suffix("").parts)
        tiles[key] = base64.b64encode(p.read_bytes()).decode()

    css = (ROOT / "styles.css").read_text()
    maplibre = (ROOT / "assets/vendor/maplibre-gl.js").read_text()
    plotly = (ROOT / "assets/vendor/plotly.min.js").read_text()
    app = (ROOT / "app.js").read_text()
    html = (ROOT / "index.html").read_text()

    data_script = (
        "<script>\n"
        f"window.__EMBEDDED__ = {json.dumps(embedded, separators=(',', ':'))};\n"
        f"window.__IMG__ = {json.dumps(images, separators=(',', ':'))};\n"
        f"window.__TILES__ = {json.dumps(tiles, separators=(',', ':'))};\n"
        'window.__TILE_URL__ = "localtiles://{z}/{x}/{y}";\n'
        "(function(){\n"
        "  const decode = (b64) => {\n"
        "    const bin = atob(b64); const buf = new Uint8Array(bin.length);\n"
        "    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);\n"
        "    return buf.buffer;\n"
        "  };\n"
        "  maplibregl.addProtocol('localtiles', (params) => {\n"
        "    const key = params.url.replace('localtiles://', '');\n"
        "    const b64 = window.__TILES__[key];\n"
        "    return b64 ? Promise.resolve({data: decode(b64)}) : Promise.reject(new Error('tile ' + key));\n"
        "  });\n"
        "})();\n"
        "(function(){\n"
        "  const orig = window.fetch ? window.fetch.bind(window) : null;\n"
        "  window.fetch = function(url, opts){\n"
        "    const key = String(url);\n"
        "    if (window.__EMBEDDED__[key]) {\n"
        "      return Promise.resolve(new Response(JSON.stringify(window.__EMBEDDED__[key]),\n"
        "        {status:200, headers:{'Content-Type':'application/json'}}));\n"
        "    }\n"
        "    if (!orig) return Promise.reject(new Error('offline'));\n"
        "    return orig(url, opts);\n"
        "  };\n"
        "})();\n"
        "</script>\n"
    )

    html = html.replace(
        '<link rel="stylesheet" href="assets/vendor/maplibre-gl.css" />',
        f"<style>{(ROOT / 'assets/vendor/maplibre-gl.css').read_text()}</style>",
    )
    html = html.replace('<link rel="stylesheet" href="styles.css" />', f"<style>{css}</style>")
    html = html.replace(
        '<script src="assets/vendor/maplibre-gl.js"></script>',
        f"<script>{esc(maplibre)}</script>",
    )
    html = html.replace(
        '<script src="assets/vendor/plotly.min.js"></script>',
        f"<script>{esc(plotly)}</script>",
    )
    html = html.replace(
        '<script src="app.js"></script>',
        data_script + f"<script>{esc(app)}</script>",
    )

    OUT.write_text(html, encoding="utf-8")
    mb = OUT.stat().st_size / 1e6
    print(f"wrote {OUT}  ({mb:.1f} MB, {len(embedded)} JSON, {len(images)} maps, {len(tiles)} tiles)")


if __name__ == "__main__":
    main()
