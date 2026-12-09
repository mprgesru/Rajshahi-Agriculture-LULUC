#!/usr/bin/env python3
"""Assemble the static hub site for cf-pin.

Copies each built dashboard into site/<slug>/index.html so the landing page can
link to a stable route. Generated dashboard folders are gitignored; the source
files stay at the repository root.

Usage: python scripts/build_site.py
"""
from __future__ import annotations

import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "site"

# slug -> source file (add future dashboards here)
DASHBOARDS = {
    "rajshahi": ROOT / "Rajshahi-Dashboard.html",
}


def main() -> None:
    for slug, src in DASHBOARDS.items():
        if not src.exists():
            print(f"  skip {slug}: {src.name} not found")
            continue
        dest_dir = SITE / slug
        dest_dir.mkdir(parents=True, exist_ok=True)
        dest = dest_dir / "index.html"
        shutil.copyfile(src, dest)
        print(f"  {src.name} -> site/{slug}/index.html ({dest.stat().st_size/1e6:.1f} MB)")

    # A manifest of what was copied, useful for deployment checks.
    (SITE / "build.json").write_text(
        '{"dashboards": [' + ", ".join(f'"{s}"' for s in DASHBOARDS) + "]}",
        encoding="utf-8",
    )
    print(f"site ready: {SITE}")


if __name__ == "__main__":
    main()
