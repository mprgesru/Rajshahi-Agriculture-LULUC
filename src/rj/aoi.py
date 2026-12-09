"""Build the study-area boundary, upazila layer and 1 km analysis grid.

Source: HDX / OCHA COD administrative boundaries for Bangladesh (BBS-derived).
This module is idempotent: it re-uses a cached raw download.

Outputs (data/processed/aoi/):
    districts.parquet    district polygons (3)
    upazilas.parquet     upazila polygons (25)
    aoi.parquet          dissolved study-area polygon
    grid_1km.parquet     1 km analysis grid clipped to the study area
    aoi_summary.json     areas, counts, bbox, checksums
"""
from __future__ import annotations

import json
import zipfile
from urllib.request import urlretrieve

import geopandas as gpd
import numpy as np
import pandas as pd
from shapely.geometry import box

from . import geoio

from . import config

HDX_GEOJSON = (
    "https://data.humdata.org/dataset/401d3fae-4262-48c9-891f-461fd776d49b/"
    "resource/cec2abe3-d8b7-4025-9362-9f7e780f2a07/download/bgd_admin_boundaries.geojson.zip"
)


def fetch_admin() -> dict[int, "gpd.GeoDataFrame"]:
    """Download (once) and load COD admin levels 1-3."""
    cache = config.RAW / "bgd_admin"
    marker = cache / ".complete"
    if not marker.exists():
        cache.mkdir(parents=True, exist_ok=True)
        zpath = config.RAW / "bgd_admin_boundaries.geojson.zip"
        if not zpath.exists():
            print("downloading COD admin boundaries ...")
            urlretrieve(HDX_GEOJSON, zpath)
        with zipfile.ZipFile(zpath) as zf:
            zf.extractall(cache)
        marker.write_text("ok")
    return {lvl: geoio.read_geojson(cache / f"bgd_admin{lvl}.geojson") for lvl in (1, 2, 3)}


def build() -> dict:
    sa = config.study_area()
    gdf = fetch_admin()

    districts = gdf[2]
    wanted = sa["districts"]
    districts = districts[districts["adm2_name"].isin(wanted)].copy()
    missing = set(wanted) - set(districts["adm2_name"])
    if missing:
        raise SystemExit(f"districts not found in COD: {missing}")

    districts["district"] = districts["adm2_name"].map(sa.get("district_display", {}))
    districts["district"] = districts["district"].fillna(districts["adm2_name"])
    districts = districts.rename(columns={"adm2_pcode": "pcode"})

    upazilas = gdf[3]
    upazilas = upazilas[upazilas["adm2_name"].isin(wanted)].copy()
    upazilas["district"] = upazilas["adm2_name"].map(sa.get("district_display", {}))
    upazilas["district"] = upazilas["district"].fillna(upazilas["adm2_name"])
    upazilas = upazilas.rename(
        columns={"adm3_name": "upazila", "adm3_pcode": "pcode"}
    )

    # Guard against duplicate upazila names inside a district.
    dup = upazilas.duplicated(subset=["district", "upazila"]).sum()
    if dup:
        upazilas["upazila"] = upazilas["upazila"] + " (" + upazilas["pcode"] + ")"

    keep = ["district", "upazila", "pcode", "geometry"]
    districts = districts[["district", "pcode", "geometry"]].to_crs(sa["crs_web"])
    upazilas = upazilas[keep].to_crs(sa["crs_web"])

    aoi = districts.dissolve().reset_index(drop=True)[["geometry"]]
    bbox = list(aoi.total_bounds)

    # ---- 1 km grid in projected CRS -------------------------------------
    aoi_p = aoi.to_crs(sa["crs_analysis"])
    minx, miny, maxx, maxy = aoi_p.total_bounds
    step = sa["grid_size_m"]
    xs = np.arange(np.floor(minx / step) * step, maxx + step, step)
    ys = np.arange(np.floor(miny / step) * step, maxy + step, step)
    cells = [
        box(x, y, x + step, y + step)
        for x in xs[:-1]
        for y in ys[:-1]
    ]
    grid = gpd.GeoDataFrame({"geometry": cells}, crs=sa["crs_analysis"])
    grid = gpd.clip(grid, aoi_p)
    grid = grid[~grid.is_empty].copy()
    grid["cell_id"] = np.arange(len(grid))
    # keep only cells at least 25% inside the AOI
    grid["frac_inside"] = grid.geometry.area / (step * step)
    grid = grid[grid["frac_inside"] >= 0.25].copy()

    # centroid attributes for joins
    cent = grid.geometry.centroid
    grid["lon"] = cent.x
    grid["lat"] = cent.y
    grid = grid.to_crs(sa["crs_web"])
    grid["lon"] = grid.geometry.centroid.x
    grid["lat"] = grid.geometry.centroid.y

    # ---- write ----------------------------------------------------------
    out = config.PROCESSED / "aoi"
    out.mkdir(parents=True, exist_ok=True)
    aoi.to_parquet(out / "aoi.parquet")
    districts.to_parquet(out / "districts.parquet")
    upazilas.to_parquet(out / "upazilas.parquet")
    grid.drop(columns=["frac_inside"]).to_parquet(out / "grid_1km.parquet")

    summary = {
        "districts": districts["district"].tolist(),
        "n_upazilas": int(len(upazilas)),
        "upazilas_by_district": upazilas.groupby("district")["upazila"].apply(list).to_dict(),
        "area_km2_total": round(float(aoi_p.area.sum() / 1e6), 1),
        "area_km2_by_district": {
            k: round(float(v), 1)
            for k, v in (districts.to_crs(sa["crs_analysis"]).area / 1e6)
            .groupby(districts["district"])
            .sum()
            .items()
        },
        "bbox_lonlat": [round(float(v), 5) for v in bbox],
        "n_grid_cells_1km": int(len(grid)),
        "source": HDX_GEOJSON,
    }
    config.write_manifest(out / "aoi_summary.json", summary)

    # simplified geojson for the dashboard
    gj = upazilas.copy()
    gj["geometry"] = gj.geometry.simplify(0.001, preserve_topology=True)
    geoio.write_geojson(gj, config.layer_path("upazilas.geojson"))

    print(json.dumps(summary, indent=2))
    return summary


if __name__ == "__main__":
    build()
