#!/usr/bin/env python3
"""Prepare the standalone static app under apps/rajshahi/.

Copies the pipeline outputs, vendored libraries and the local OSM tiles so the
app folder can be served as-is (and later copied to site/rajshahi/).
"""
from __future__ import annotations

import shutil
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "apps" / "rajshahi"

D3_URL = "https://cdn.jsdelivr.net/npm/d3@7.9.0/dist/d3.min.js"
SANKEY_URL = "https://cdn.jsdelivr.net/npm/d3-sankey@0.12.3/dist/d3-sankey.min.js"


def copy_tree(src: Path, dst: Path, label: str) -> None:
    if not src.exists():
        print(f"  missing {label}: {src}")
        return
    if dst.exists():
        shutil.rmtree(dst)
    shutil.copytree(src, dst)
    print(f"  {label}: {sum(p.stat().st_size for p in dst.rglob('*') if p.is_file())/1e6:.1f} MB")


def main() -> None:
    (APP / "vendor").mkdir(parents=True, exist_ok=True)
    copy_tree(ROOT / "data" / "dashboard", APP / "data", "data")
    copy_tree(ROOT / "assets" / "tiles", APP / "tiles", "tiles")

    for name in ["plotly.min.js", "maplibre-gl.js", "maplibre-gl.css"]:
        src = ROOT / "assets" / "vendor" / name
        if src.exists():
            shutil.copyfile(src, APP / "vendor" / name)
    for name, url in [("d3.min.js", D3_URL), ("d3-sankey.min.js", SANKEY_URL)]:
        dest = APP / "vendor" / name
        if not dest.exists():
            print(f"  downloading {name} ...")
            urllib.request.urlretrieve(url, dest)
    print("app ready:", APP)


if __name__ == "__main__":
    main()
