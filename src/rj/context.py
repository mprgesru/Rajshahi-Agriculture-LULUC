"""Terrain, population and accessibility context for the study area.

Keyless layers added for the drivers analysis:
  * Copernicus DEM GLO-30  -> elevation, slope, lowland share per upazila
  * WorldPop 2020 (100 m)  -> population and density per upazila
  * straight-line distance from each upazila centroid to the nearest district
    town, used only as a coarse accessibility proxy (not a market-access model)

Outputs:
  data/dashboard/layers/upazila_context.geojson
  data/dashboard/context_summary.json
"""
from __future__ import annotations

import json

import geopandas as gpd
import numpy as np
import pandas as pd
import planetary_computer as pc
import pystac_client
import rasterio
from pyproj import Geod
from rasterio.features import rasterize
from rasterio.warp import Resampling, reproject
from rasterio.windows import from_bounds

from . import config, geoio

STAC = "https://planetarycomputer.microsoft.com/api/stac/v1"
OUT = config.PROCESSED / "context"
OUT.mkdir(parents=True, exist_ok=True)
DASH = config.DASH / "layers"
WORLDPOP = ("https://data.worldpop.org/GIS/Population/Global_2000_2020_Constrained/"
            "2020/BSGM/BGD/bgd_ppp_2020_constrained.tif")
TOWNS = {"Rajshahi": (88.601, 24.374), "Chapai Nawabganj": (88.279, 24.596), "Naogaon": (88.751, 24.793)}
RES = 30


def _grid(bounds, res=RES):
    x0, y0, x1, y1 = bounds
    nx = int(np.ceil((x1 - x0) / res))
    ny = int(np.ceil((y1 - y0) / res))
    return ny, nx, rasterio.transform.from_bounds(*bounds, nx, ny)


def dem(bounds):
    dest = config.RAW / "cop_dem_aoi.tif"
    if dest.exists():
        return dest
    cat = pystac_client.Client.open(STAC)
    aoi = gpd.read_parquet(config.PROCESSED / "aoi" / "aoi.parquet")
    items = list(cat.search(collections=["cop-dem-glo-30"], bbox=tuple(aoi.total_bounds)).items())
    if not items:
        raise RuntimeError("no DEM tiles")
    href = pc.sign(items[0]).assets["data"].href
    with rasterio.open(href) as src:
        win = from_bounds(*aoi.total_bounds, src.transform)
        data = src.read(1, window=win).astype("float32")
        tr = src.window_transform(win)
    dest.parent.mkdir(parents=True, exist_ok=True)
    with rasterio.open(dest, "w", driver="GTiff", height=data.shape[0], width=data.shape[1],
                       count=1, dtype="float32", crs="EPSG:4326", transform=tr) as dst:
        dst.write(data, 1)
    return dest


def build_context():
    up = gpd.read_parquet(config.PROCESSED / "aoi" / "upazilas.parquet")
    aoi = gpd.read_parquet(config.PROCESSED / "aoi" / "aoi.parquet")
    up_utm = up.to_crs(32645)
    bounds = tuple(map(float, aoi.to_crs(32645).total_bounds))
    ny, nx, transform = _grid(bounds)
    labels = rasterize([(g, i + 1) for i, g in enumerate(up_utm.geometry)],
                       out_shape=(ny, nx), transform=transform, fill=0, dtype="int32")

    # ---- DEM mosaic -> UTM grid ---------------------------------------
    cat = pystac_client.Client.open(STAC)
    items = list(cat.search(collections=["cop-dem-glo-30"], bbox=tuple(aoi.total_bounds)).items())
    if not items:
        raise RuntimeError("no DEM tiles")
    elev = np.full((ny, nx), -9999.0, dtype="float32")
    for it in items:
        href = pc.sign(it).assets["data"].href
        with rasterio.open(href) as ds:
            win = from_bounds(*aoi.total_bounds, ds.transform)
            win = win.intersection(rasterio.windows.Window(0, 0, ds.width, ds.height))
            if win.width <= 0 or win.height <= 0:
                continue
            data = ds.read(1, window=win).astype("float32")
            tr = ds.window_transform(win)
        tmp = np.full((ny, nx), -9999.0, dtype="float32")
        reproject(data, tmp, src_transform=tr, src_crs=ds.crs, src_nodata=None,
                  dst_nodata=-9999.0, dst_transform=transform, dst_crs="EPSG:32645",
                  resampling=Resampling.bilinear)
        ok = tmp > -9998
        elev[ok] = tmp[ok]
    elev[elev <= -9998] = np.nan
    gy, gx = np.gradient(elev, RES)
    slope = np.degrees(np.arctan(np.hypot(gx, gy))).astype("float32")

    # ---- WorldPop at native 100 m, summed per upazila ------------------
    wpath = config.RAW / "worldpop_bgd_2020.tif"
    if not wpath.exists():
        import urllib.request
        print("downloading WorldPop ...")
        urllib.request.urlretrieve(WORLDPOP, wpath)
    with rasterio.open(wpath) as ds:
        win = from_bounds(*aoi.total_bounds, ds.transform)
        pv = ds.read(1, window=win).astype("float64")
        pv[pv < 0] = 0.0
        h, w = pv.shape
        ptr = ds.window_transform(win)
    lab_w = rasterize([(g, i + 1) for i, g in enumerate(up.to_crs(4326).geometry)],
                      out_shape=(h, w), transform=ptr, fill=0, dtype="int32")
    pop_by = np.bincount(lab_w.ravel(), weights=np.nan_to_num(pv.ravel()), minlength=len(up) + 1)

    rows = []
    for i, rec in enumerate(up_utm.itertuples()):
        m = labels == (i + 1)
        if not m.any():
            continue
        e = elev[m]
        e = e[np.isfinite(e)]
        area_km2 = float(up_utm.geometry.iloc[i].area / 1e6)
        pop = float(pop_by[i + 1])
        rows.append({
            "upazila": rec.upazila, "district": rec.district,
            "elev_mean_m": round(float(np.mean(e)), 1),
            "elev_min_m": round(float(np.min(e)), 1),
            "elev_max_m": round(float(np.max(e)), 1),
            "lowland_share_pct": round(float(100 * np.mean(e < 15)), 1),
            "very_lowland_share_pct": round(float(100 * np.mean(e < 10)), 1),
            "slope_mean_deg": round(float(np.nanmean(slope[m])), 2),
            "population_2020": int(round(pop)),
            "density_per_km2": int(round(pop / area_km2)) if area_km2 else None,
            "area_km2": round(area_km2, 1),
        })

    ctx = pd.DataFrame(rows)
    geod = Geod(ellps="WGS84")
    cents = up.to_crs(4326).geometry.representative_point()
    ctx["dist_town_km"] = [
        round(min(geod.inv(pt.x, pt.y, lon, lat)[2] / 1000 for lon, lat in TOWNS.values()), 1)
        for pt in cents
    ]

    g = up.merge(ctx, on=["upazila", "district"], how="left")
    geoio.write_geojson(g, DASH / "upazila_context.geojson")

    ctx.to_parquet(OUT / "upazila_context.parquet", index=False)
    summary = {
        "elev_mean_m": round(float(ctx.elev_mean_m.mean()), 1),
        "lowland_share_pct": round(float(ctx.lowland_share_pct.mean()), 1),
        "population_2020": int(ctx.population_2020.sum()),
        "density_per_km2": int(round(ctx.population_2020.sum() / ctx.area_km2.sum())),
        "n_upazila": int(len(ctx)),
    }
    config.write_manifest(OUT / "context_summary.json", summary)
    config.write_manifest(config.DASH / "context_summary.json", summary)
    print(json.dumps(summary, indent=2))
    return summary


if __name__ == "__main__":
    build_context()
