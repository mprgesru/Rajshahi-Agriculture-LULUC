"""Annual change detection, 1988-2025 (stage B).

Instead of classifying 38 annual maps (which would multiply label noise), this
module builds one dry-season composite per year and detects the first sustained
break in the vegetation/water trajectory of each pixel.

Method
------
For every year we build a 60 m dry-season composite (Jan-Apr, up to 8 scenes,
median) of NDVI, NDWI, MNDWI and NDBI plus a clear-observation count.

For each pixel with >= 20 valid years we smooth the NDVI series with a 3-year
median and test every candidate break year t (>=1993, <=2023) with at least five
years on each side. The break with the largest absolute change in mean NDVI is
retained if |delta| >= 0.08. The change type is assigned from the concurrent
change in MNDWI (water gain) and NDBI (built-up gain).

Outputs
-------
data/processed/annual/change_year.tif   uint16, 0 = no detectable change
data/processed/annual/change_type.tif   uint8, 1..4
data/processed/annual/magnitude.tif     int16 (NDVI x 100)
data/dashboard/annual/change_year.png
data/dashboard/annual/change_type.png
data/dashboard/series/change_year.json
data/dashboard/layers/upazila_change.geojson
"""
from __future__ import annotations

import json
import os
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd
import planetary_computer as pc
import pystac_client
import rasterio
import xarray as xr
from affine import Affine
from rasterio.features import rasterize
from rasterio.transform import from_bounds

from . import config, geoio

os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
os.environ.setdefault("GDAL_HTTP_TIMEOUT", "60")
os.environ.setdefault("GDAL_HTTP_MAX_RETRY", "3")

STAC = "https://planetarycomputer.microsoft.com/api/stac/v1"
OUT = config.PROCESSED / "annual"
OUT.mkdir(parents=True, exist_ok=True)

RES = 60
BANDS = ["red", "green", "nir08", "swir16", "qa_pixel"]
MIN_YEARS = 20
MIN_SEG = 5
MIN_MAG = 0.12

TYPE_COLORS = {
    0: (230, 236, 238, 255),
    1: (46, 125, 50, 255),    # vegetation gain (crop -> orchard)
    2: (201, 98, 47, 255),    # vegetation loss
    3: (30, 136, 229, 255),   # water gain (pond)
    4: (178, 58, 72, 255),    # built-up gain
}
TYPE_NAMES = {1: "Vegetation gain", 2: "Vegetation loss", 3: "Water gain", 4: "Built-up gain"}


def _items(cat, bbox, year: int, max_scenes: int = 8):
    items = list(
        cat.search(
            collections=["landsat-c2-l2"], bbox=bbox,
            datetime=f"{year}-01-01/{year}-04-30",
            query={"eo:cloud_cover": {"lt": 70}},
        ).items()
    )
    if not items:
        return []
    cx, cy = 88.55, 24.66
    items = [
        i for i in items
        if i.bbox[0] - 0.15 <= cx <= i.bbox[2] + 0.15
        and i.bbox[1] - 0.15 <= cy <= i.bbox[3] + 0.15
    ]
    df = pd.DataFrame({
        "i": range(len(items)),
        "month": [it.datetime.month for it in items],
        "cloud": [it.properties.get("eo:cloud_cover", 100) for it in items],
    })
    keep = df.sort_values("cloud").groupby("month").head(2).sort_values("cloud").head(max_scenes)["i"].tolist()
    return [items[i] for i in keep]


def _read_block(items, bounds, shape):
    import odc.stac

    x0, y0, x1, y1 = bounds
    ds = odc.stac.load(
        items, bands=BANDS, crs="EPSG:32645", resolution=RES,
        x=(x0, x1), y=(y0, y1), chunks={"x": 768, "y": 768},
        groupby="solar_day", resampling="nearest",
    )
    qa = ds["qa_pixel"].astype("uint16")
    bad = ((qa & 0b11110) != 0) | (qa == 1)

    def refl(b):
        return (ds[b].astype("float32") * 2.75e-5 - 0.2).where(~bad)

    red, green, nir, swir = refl("red"), refl("green"), refl("nir08"), refl("swir16")

    def nd(a, b):
        return (a - b) / (a + b).where((a + b) != 0)

    idx = xr.Dataset({
        "ndvi": nd(nir, red),
        "ndwi": nd(green, nir),
        "mndwi": nd(green, swir),
        "ndbi": nd(swir, nir),
        "valid": xr.ones_like(nd(nir, red)).where(~bad, 0),
    })
    med = idx[["ndvi", "ndwi", "mndwi", "ndbi"]].median("time", skipna=True).compute()
    cnt = idx["valid"].sum("time").compute()
    return med, cnt


def build_year(year: int, cat, bbox, bounds, tiles=3) -> Path | None:
    dest = OUT / f"year_{year}.tif"
    if dest.exists():
        return dest
    items = _items(cat, bbox, year)
    if len(items) < 2:
        print(f"  {year}: only {len(items)} scenes, skipped")
        return None
    items = [pc.sign(i) for i in items]

    x0, y0, x1, y1 = bounds
    ny = int(np.ceil((y1 - y0) / RES))
    nx = int(np.ceil((x1 - x0) / RES))
    out = np.full((5, ny, nx), -9999, dtype="float32")

    xs = np.linspace(x0, x1, tiles + 1)
    ys = np.linspace(y0, y1, tiles + 1)
    for iy in range(tiles):
        for ix in range(tiles):
            tb = (float(xs[ix]), float(ys[iy]), float(xs[ix + 1]), float(ys[iy + 1]))
            med, cnt = _read_block(items, tb, (ny, nx))
            block = np.stack([med[b].values for b in ("ndvi", "ndwi", "mndwi", "ndbi")]
                             + [cnt.values]).astype("float32")
            block = np.nan_to_num(block, nan=-9999)
            r0 = int(round((y1 - tb[3]) / RES))
            c0 = int(round((tb[0] - x0) / RES))
            h, w = block.shape[1], block.shape[2]
            out[:, r0:r0 + h, c0:c0 + w] = block[:, : out.shape[1] - r0, : out.shape[2] - c0]

    with rasterio.open(
        dest, "w", driver="GTiff", height=ny, width=nx, count=5, dtype="float32",
        crs="EPSG:32645", transform=from_bounds(*bounds, nx, ny), nodata=-9999,
        tiled=True, blockxsize=512, blockysize=512, compress="deflate", predictor=3,
    ) as dst:
        dst.write(out)
        for i, name in enumerate(["ndvi", "ndwi", "mndwi", "ndbi", "valid_count"], 1):
            dst.set_band_description(i, name)
    print(f"  {year}: {len(items)} scenes")
    return dest


def _series(year_files: list[Path], window, band: int = 1):
    arrs = []
    for f in year_files:
        with rasterio.open(f) as ds:
            arrs.append(ds.read(band, window=window).astype("float32"))
    return np.stack(arrs)  # (years, h, w)


def annual_medians(years: list[int], shape) -> dict[int, tuple[float, float, float]]:
    """Regional median NDVI / MNDWI / NDBI per year (sensor-step normalisation)."""
    out = {}
    ny, nx = shape
    small = (max(1, ny // 12), max(1, nx // 12))
    for y in years:
        f = OUT / f"year_{y}.tif"
        if not f.exists():
            continue
        with rasterio.open(f) as ds:
            v = ds.read(1, out_shape=small)
            w = ds.read(3, out_shape=small)
            b = ds.read(4, out_shape=small)
            c = ds.read(5, out_shape=small)
        v = v[(c >= 2) & (v > -100)]
        w = w[(c >= 2) & (w > -100)]
        b = b[(c >= 2) & (b > -100)]
        out[y] = (
            float(np.median(v)) if len(v) else 0.0,
            float(np.median(w)) if len(w) else 0.0,
            float(np.median(b)) if len(b) else 0.0,
        )
    return out


def detect(bounds, years: list[int], medians: dict, tiles=3) -> dict:
    pairs = [(y, OUT / f"year_{y}.tif") for y in years]
    pairs = [(y, f) for y, f in pairs if f.exists()]
    years = [y for y, _ in pairs]
    files = [f for _, f in pairs]
    if len(files) < MIN_YEARS:
        raise RuntimeError("not enough annual composites")

    x0, y0, x1, y1 = bounds
    ny = int(np.ceil((y1 - y0) / RES))
    nx = int(np.ceil((x1 - x0) / RES))
    transform = from_bounds(*bounds, nx, ny)

    year_arr = np.zeros((ny, nx), dtype="uint16")
    type_arr = np.zeros((ny, nx), dtype="uint8")
    mag_arr = np.zeros((ny, nx), dtype="int16")

    tile_h = int(np.ceil(ny / tiles))
    tile_w = int(np.ceil(nx / tiles))
    for r0 in range(0, ny, tile_h):
        for c0 in range(0, nx, tile_w):
            h = min(tile_h, ny - r0)
            w = min(tile_w, nx - c0)
            win = rasterio.windows.Window(c0, r0, w, h)
            ndvi = _series(files, win, 1)
            mndwi = _series(files, win, 3)
            ndbi = _series(files, win, 4)
            vc = _series(files, win, 5)
            ndvi[vc < 2] = np.nan
            mndwi[vc < 2] = np.nan
            ndbi[vc < 2] = np.nan
            # remove year-wide (sensor/phenology) shifts so the break detector
            # responds to pixel-specific change, not to the Landsat 5->8 step
            for i, y in enumerate(years):
                if y in medians:
                    ndvi[i] -= medians[y][0]
                    mndwi[i] -= medians[y][1]
                    ndbi[i] -= medians[y][2]

            # 3-year nan-aware median smoothing
            sm = np.full_like(ndvi, np.nan)
            for i in range(len(years)):
                sl = ndvi[max(0, i - 1): i + 2]
                with np.errstate(all="ignore"):
                    sm[i] = np.nanmedian(sl, axis=0)

            valid = np.isfinite(sm)
            n = valid.sum(axis=0)
            good = n >= MIN_YEARS

            filled = np.where(valid, sm, 0.0)
            cs = np.cumsum(filled, axis=0)
            cc = np.cumsum(valid, axis=0)
            total = cs[-1]
            ntot = cc[-1]

            best_mag = np.zeros((h, w), dtype="float32")
            best_t = np.zeros((h, w), dtype="int32")
            best_dw = np.zeros((h, w), dtype="float32")
            best_db = np.zeros((h, w), dtype="float32")

            for t in range(MIN_SEG, len(years) - MIN_SEG):
                pre_n = cc[t - 1]
                post_n = ntot - pre_n
                ok = (pre_n >= MIN_SEG) & (post_n >= MIN_SEG)
                pre = np.where(pre_n > 0, cs[t - 1] / np.maximum(pre_n, 1), np.nan)
                post = np.where(post_n > 0, (total - cs[t - 1]) / np.maximum(post_n, 1), np.nan)
                d = post - pre
                upd = ok & np.isfinite(d) & (np.abs(d) > np.abs(best_mag))
                best_mag = np.where(upd, d, best_mag)
                best_t = np.where(upd, t, best_t)

            # concurrent water / built-up change at the chosen break
            filled_w = np.where(np.isfinite(mndwi), mndwi, 0.0)
            filled_b = np.where(np.isfinite(ndbi), ndbi, 0.0)
            cw = np.cumsum(filled_w, axis=0)
            cb = np.cumsum(filled_b, axis=0)
            vw = np.cumsum(np.isfinite(mndwi), axis=0)
            vb = np.cumsum(np.isfinite(ndbi), axis=0)
            for t in range(MIN_SEG, len(years) - MIN_SEG):
                sel = best_t == t
                if not sel.any():
                    continue
                pn = cc[t - 1]
                qn = ntot - pn
                pw = np.where(vw[t - 1] > 0, cw[t - 1] / np.maximum(vw[t - 1], 1), 0)
                qw = np.where(vw[-1] - vw[t - 1] > 0, (cw[-1] - cw[t - 1]) / np.maximum(vw[-1] - vw[t - 1], 1), 0)
                pb = np.where(vb[t - 1] > 0, cb[t - 1] / np.maximum(vb[t - 1], 1), 0)
                qb = np.where(vb[-1] - vb[t - 1] > 0, (cb[-1] - cb[t - 1]) / np.maximum(vb[-1] - vb[t - 1], 1), 0)
                best_dw = np.where(sel, qw - pw, best_dw)
                best_db = np.where(sel, qb - pb, best_db)

            change = good & (np.abs(best_mag) >= MIN_MAG)
            yr = np.where(change, np.array(years)[np.clip(best_t, 0, len(years) - 1)], 0)
            typ = np.zeros((h, w), dtype="uint8")
            typ[change & (best_mag > 0)] = 1
            typ[change & (best_mag < 0)] = 2
            typ[change & (best_mag < -0.10) & (best_dw > 0.15)] = 3
            typ[change & (best_mag < -0.15) & (best_db > 0.12) & (best_dw <= 0.15)] = 4

            year_arr[r0:r0 + h, c0:c0 + w] = yr.astype("uint16")
            type_arr[r0:r0 + h, c0:c0 + w] = typ
            mag_arr[r0:r0 + h, c0:c0 + w] = np.clip(best_mag * 100, -32768, 32767).astype("int16")
            print(f"    tile {r0//tile_h+1},{c0//tile_w+1}: changed {100*change.mean():.1f}%")

    for name, arr, dt in [
        ("change_year.tif", year_arr, "uint16"),
        ("change_type.tif", type_arr, "uint8"),
        ("magnitude.tif", mag_arr, "int16"),
    ]:
        with rasterio.open(
            OUT / name, "w", driver="GTiff", height=ny, width=nx, count=1, dtype=dt,
            crs="EPSG:32645", transform=transform, nodata=0,
            tiled=True, blockxsize=512, blockysize=512, compress="deflate",
        ) as dst:
            dst.write(arr, 1)

    return {"years": years, "shape": (ny, nx), "crs": "EPSG:32645",
            "bounds": [x0, y0, x1, y1]}


def export(upazilas, meta) -> dict:
    from PIL import Image

    D = config.DASH
    (D / "annual").mkdir(parents=True, exist_ok=True)
    aoi = gpd.read_parquet(config.PROCESSED / "aoi" / "aoi.parquet").to_crs(32645)
    ny, nx = meta["shape"]
    transform = from_bounds(*meta["bounds"], nx, ny)
    inside = rasterize([(aoi.geometry.iloc[0], 1)], out_shape=(ny, nx),
                       transform=transform, fill=0, dtype="uint8").astype(bool)

    with rasterio.open(OUT / "change_year.tif") as ds:
        yr = ds.read(1)
    with rasterio.open(OUT / "change_type.tif") as ds:
        tp = ds.read(1)

    # --- change-year map: discrete ramp from 1988 to 2025
    years = meta["years"]
    ramp = np.zeros((len(years) + 1, 4), dtype="uint8")
    for i, y in enumerate(years):
        t = i / max(1, len(years) - 1)
        ramp[i + 1] = [
            int(15 + 220 * t), int(80 + 120 * (1 - abs(t - 0.5) * 2)), int(150 - 90 * t), 255
        ]
    rgb = np.zeros((*yr.shape, 4), dtype="uint8")
    for i, y in enumerate(years):
        rgb[(yr == y) & inside] = ramp[i + 1]
    rgb[(yr == 0) & inside] = (226, 232, 234, 255)
    img = Image.fromarray(rgb)
    img.thumbnail((1800, 1800), Image.NEAREST)
    img.save(D / "annual" / "change_year.png", optimize=True)

    rgb2 = np.zeros((*tp.shape, 4), dtype="uint8")
    for k, col in TYPE_COLORS.items():
        rgb2[(tp == k) & inside] = col
    img2 = Image.fromarray(rgb2)
    img2.thumbnail((1800, 1800), Image.NEAREST)
    img2.save(D / "annual" / "change_type.png", optimize=True)

    (D / "annual" / "bounds.json").write_text(json.dumps(
        {"bounds_utm": meta["bounds"], "epsg": 32645,
         "resolution": RES,
         "bounds_wgs84": list(gpd.GeoSeries([aoi.geometry.iloc[0]], crs=32645).to_crs(4326).total_bounds.tolist())}))

    # --- series: converted area by year and type
    px_ha = RES * RES / 10_000
    rows = []
    for y in years:
        m = inside & (yr == y)
        for k in (1, 2, 3, 4):
            rows.append({"year": y, "type": k, "name": TYPE_NAMES[k],
                         "area_ha": float((m & (tp == k)).sum() * px_ha)})
    df = pd.DataFrame(rows)
    (D / "series" / "change_year.json").write_text(json.dumps(
        {"meta": {"resolution_m": RES, "method": "single-break NDVI trajectory",
                  "min_magnitude": MIN_MAG, "min_years": MIN_YEARS},
         "annual": df.to_dict("records")}))

    # --- per-upazila
    labels = rasterize(
        [(g, i + 1) for i, g in enumerate(upazilas.to_crs(32645).geometry)],
        out_shape=(ny, nx), transform=transform, fill=0, dtype="int32")
    changed = (yr > 0) & inside
    recs = []
    for i, up in enumerate(upazilas.itertuples()):
        m = labels == (i + 1)
        tot = m.sum()
        ch = (m & changed).sum()
        if not tot:
            continue
        ys = yr[m & changed]
        recs.append({
            "upazila": up.upazila, "district": up.district,
            "share_changed": round(100 * ch / tot, 1),
            "median_year": int(np.median(ys)) if len(ys) else None,
            "water_gain_ha": round(float(((m & (tp == 3)).sum()) * px_ha), 0),
            "veg_gain_ha": round(float(((m & (tp == 1)).sum()) * px_ha), 0),
            "veg_loss_ha": round(float(((m & (tp == 2)).sum()) * px_ha), 0),
            "built_gain_ha": round(float(((m & (tp == 4)).sum()) * px_ha), 0),
        })
    g = upazilas.merge(pd.DataFrame(recs), on=["upazila", "district"], how="left")
    geoio.write_geojson(g, D / "layers" / "upazila_change.geojson")

    summary = {
        "years": [min(years), max(years)],
        "share_changed_pct": round(float(100 * changed.sum() / inside.sum()), 1),
        "area_changed_ha": round(float(changed.sum() * px_ha), 0),
        "median_change_year": int(np.median(yr[changed])) if changed.any() else None,
        "by_type_ha": {TYPE_NAMES[k]: round(float(((tp == k) & inside).sum() * px_ha), 0)
                       for k in (1, 2, 3, 4)},
    }
    config.write_manifest(OUT / "annual_summary.json", summary)
    config.write_manifest(D / "annual_summary.json", summary)
    return summary


def run():
    sa = config.study_area()
    up = gpd.read_parquet(config.PROCESSED / "aoi" / "upazilas.parquet")
    aoi = gpd.read_parquet(config.PROCESSED / "aoi" / "aoi.parquet")
    bounds = tuple(map(float, aoi.to_crs(32645).total_bounds))
    bbox = tuple(aoi.total_bounds)
    cat = pystac_client.Client.open(STAC)
    years = list(range(1988, 2024))

    import sys

    detect_only = "--detect-only" in sys.argv
    if not detect_only:
        print("== annual composites")
        for y in years:
            build_year(y, cat, bbox, bounds)

    x0, y0, x1, y1 = bounds
    shape = (int(np.ceil((y1 - y0) / RES)), int(np.ceil((x1 - x0) / RES)))
    print("== regional medians")
    med = annual_medians(years, shape)

    print("== change detection")
    meta = detect(bounds, years, med)
    print("== export")
    summary = export(up, meta)
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    run()
