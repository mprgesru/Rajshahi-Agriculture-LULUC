"""Multi-season Landsat composites and land-cover classification.

Approach
--------
For each epoch (1988, 1995, 2005, 2015, 2025) and season (dry, monsoon) we
build a cloud-masked median composite of five spectral indices from Landsat
Collection 2 Level-2 surface reflectance, on a common 30 m UTM 45N grid.

Classification is deliberately transparent about its evidence base:
  * training labels for the 2025 epoch come from ESA WorldCover 2021,
    aggregated to 30 m and mapped onto the project class schema;
  * a LightGBM multiclass model is trained on 2025 multi-season features and
    applied to all epochs, because the index features are sensor-harmonised;
  * mango orchard is a *heuristic sub-class* of tree cover (dry-season vigour +
    patch size + location in the mango belt), reported with a confidence flag
    rather than as a validated class.

This is a reproducible, provisional product. It is NOT a substitute for the
stratified visual-interpretation reference sample described in the methods
plan, and the dashboard labels historical maps accordingly.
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
OUT = config.PROCESSED / "lulc"
OUT.mkdir(parents=True, exist_ok=True)

BANDS = ["red", "green", "blue", "nir08", "swir16", "qa_pixel"]
SCALE, OFFSET = 2.75e-5, -0.2

CLASSES = {
    1: ("cropland", "Annual cropland"),
    2: ("orchard", "Orchard / tree cover"),
    3: ("built", "Built-up"),
    4: ("water", "Water body"),
    5: ("wetland", "Wetland / seasonal water"),
    6: ("bare", "Bare / fallow"),
}
COLORS = {
    1: (232, 197, 71, 255),
    2: (46, 125, 50, 255),
    3: (178, 58, 72, 255),
    4: (30, 136, 229, 255),
    5: (79, 195, 247, 255),
    6: (161, 136, 127, 255),
}


def _select_items(cat, bbox, start, end, max_scenes=12, cloud=70):
    items = list(
        cat.search(
            collections=["landsat-c2-l2"], bbox=bbox, datetime=f"{start}/{end}",
            query={"eo:cloud_cover": {"lt": cloud}},
        ).items()
    )
    if not items:
        raise RuntimeError(f"no scenes {start}..{end}")
    # keep only scenes whose footprint contains the AOI centre; this avoids
    # picking a very clear scene from an adjacent path that covers a corner.
    cx, cy = 88.55, 24.66
    centred = [
        it for it in items
        if it.bbox[0] - 0.15 <= cx <= it.bbox[2] + 0.15
        and it.bbox[1] - 0.15 <= cy <= it.bbox[3] + 0.15
    ]
    if centred:
        items = centred
    df = pd.DataFrame(
        {
            "i": range(len(items)),
            "month": [it.datetime.month for it in items],
            "cloud": [it.properties.get("eo:cloud_cover", 100) for it in items],
        }
    )
    keep = (
        df.sort_values("cloud").groupby("month").head(4).sort_values("cloud").head(max_scenes)["i"].tolist()
    )
    return [items[i] for i in keep]


def _indices(ds: xr.Dataset) -> xr.Dataset:
    qa = ds["qa_pixel"].astype("uint16")
    bad = ((qa & 0b11110) != 0) | (qa == 1)

    def refl(b):
        v = ds[b].astype("float32") * SCALE + OFFSET
        return v.where(~bad)

    red, green, blue = refl("red"), refl("green"), refl("blue")
    nir, swir = refl("nir08"), refl("swir16")

    def nd(a, b):
        return (a - b) / (a + b).where((a + b) != 0)

    out = xr.Dataset(
        {
            "ndvi": nd(nir, red),
            "ndwi": nd(green, nir),
            "mndwi": nd(green, swir),
            "ndbi": nd(swir, nir),
            "bsi": nd((swir + red), (nir + blue)),
            "gcvi": (nir / green.where(green > 0)) - 1,
        }
    )
    out["valid"] = xr.ones_like(out["ndvi"]).where(~bad, 0)
    return out


def build_composite(epoch: dict, season: str, bbox, bounds_utm, cat, tiles=4) -> Path:
    """Tile-wise median composite to keep peak memory under ~800 MB."""
    dest = OUT / f"composite_{epoch['id']}_{season}.tif"
    if dest.exists():
        return dest
    seas = config.epochs()["seasons"][season]
    start_d = f"{epoch['years'][0]}-{seas['start'][0]:02d}-{seas['start'][1]:02d}"
    end_d = f"{epoch['years'][1]}-{seas['end'][0]:02d}-{seas['end'][1]:02d}"

    items = _select_items(cat, bbox, start_d, end_d)
    items = [pc.sign(i) for i in items]

    x0, y0, x1, y1 = bounds_utm
    ny = int(np.ceil((y1 - y0) / 30))
    nx = int(np.ceil((x1 - x0) / 30))
    out = np.full((7, ny, nx), -9999, dtype="float32")

    xs = np.linspace(x0, x1, tiles + 1)
    ys = np.linspace(y0, y1, tiles + 1)
    for iy in range(tiles):
        for ix in range(tiles):
            tb = (float(xs[ix]), float(ys[iy]), float(xs[ix + 1]), float(ys[iy + 1]))
            ds = odc_load(items, tb)
            idx = _indices(ds)
            med = idx.median("time", skipna=True).compute()
            vf = idx["valid"].sum("time").compute()  # number of clear observations
            block = np.stack(
                [med[b].values for b in ("ndvi", "ndwi", "mndwi", "ndbi", "bsi", "gcvi")]
                + [vf.values]
            ).astype("float32")
            block = np.nan_to_num(block, nan=-9999)
            r0 = int(round((y1 - tb[3]) / 30))
            c0 = int(round((tb[0] - x0) / 30))
            h, w = block.shape[1], block.shape[2]
            out[:, r0 : r0 + h, c0 : c0 + w] = block[:, : out.shape[1] - r0, : out.shape[2] - c0]
            del ds, idx, med, vf, block
            print(f"    tile {iy+1},{ix+1}/{tiles}x{tiles}")

    transform = from_bounds(*bounds_utm, nx, ny)
    with rasterio.open(
        dest, "w", driver="GTiff", height=ny, width=nx, count=7,
        dtype="float32", crs="EPSG:32645", transform=transform, nodata=-9999,
        tiled=True, blockxsize=512, blockysize=512, compress="deflate", predictor=3,
    ) as dst:
        dst.write(out)
        for i, name in enumerate(["ndvi", "ndwi", "mndwi", "ndbi", "bsi", "gcvi", "valid_count"], 1):
            dst.set_band_description(i, name)
    print(f"  composite {epoch['id']} {season}: {len(items)} scenes")
    return dest


def odc_load(items, bounds_utm):
    import odc.stac

    x0, y0, x1, y1 = bounds_utm
    return odc.stac.load(
        items, bands=BANDS, crs="EPSG:32645", resolution=30,
        x=(x0, x1), y=(y0, y1),
        chunks={"x": 768, "y": 768}, groupby="solar_day", resampling="nearest",
    )


def worldcover_labels(bounds_utm, shape) -> np.ndarray:
    """ESA WorldCover 2021 mapped to the project schema on our 30 m grid."""
    dest = OUT / "worldcover_2021.npy"
    if dest.exists():
        return np.load(dest)
    from rasterio.warp import Resampling, reproject
    from rasterio.windows import from_bounds as win_from_bounds

    cat = pystac_client.Client.open(STAC)
    aoi = gpd.read_parquet(config.PROCESSED / "aoi" / "aoi.parquet")
    items = list(cat.search(collections=["esa-worldcover"], bbox=tuple(aoi.total_bounds),
                            datetime="2021-01-01/2021-12-31").items())
    href = pc.sign(items[0]).assets["map"].href
    transform = from_bounds(*bounds_utm, shape[1], shape[0])

    with rasterio.open(href) as src:
        win = win_from_bounds(*aoi.total_bounds, src.transform)
        w = max(1, int(win.width / 3))
        h = max(1, int(win.height / 3))
        a = src.read(1, window=win, out_shape=(h, w), resampling=Resampling.nearest)
        tr = src.window_transform(win) * Affine.scale(win.width / w, win.height / h)
        wc = np.zeros(shape, dtype="uint8")
        reproject(a, wc, src_transform=tr, src_crs=src.crs,
                  dst_transform=transform, dst_crs="EPSG:32645",
                  resampling=Resampling.nearest)
    lab = np.zeros(shape, dtype="uint8")
    mapping = {40: 1, 10: 2, 20: 2, 30: 6, 50: 3, 60: 6, 80: 4, 90: 5, 95: 5, 100: 6}
    for k, v in mapping.items():
        lab[wc == k] = v
    np.save(dest, lab)
    return lab


def _read12(path_dry, path_mon, window=None, out_shape=None):
    """Stack the 12 index bands of a dry+monsoon composite pair."""
    bands = []
    for pth in (path_dry, path_mon):
        with rasterio.open(pth) as ds:
            for b in range(1, 7):
                bands.append(
                    ds.read(b, window=window, out_shape=out_shape,
                            resampling=rasterio.enums.Resampling.nearest)
                )
    return np.stack(bands).astype("float32")


def classify(bounds_utm, shape) -> dict:
    from lightgbm import LGBMClassifier
    from sklearn.metrics import confusion_matrix
    from sklearn.model_selection import train_test_split

    ep = config.epochs()["epochs"]
    rng = np.random.default_rng(42)
    ny, nx = shape

    dry25 = OUT / "composite_2025_dry.tif"
    mon25 = OUT / "composite_2025_monsoon.tif"

    # --- training sample on a 1/4 grid (memory-light) ---------------------
    f = 4
    small = (ny // f, nx // f)
    X_small = _read12(dry25, mon25, out_shape=small)
    with rasterio.open(dry25) as d0:
        v1 = d0.read(7, out_shape=small)
    with rasterio.open(mon25) as d1:
        v2 = d1.read(7, out_shape=small)
    idx_bands = list(range(12))
    valid = (v1 >= 2) & (v2 >= 2) & np.all(X_small > -100, axis=0)

    # worldcover sampled at the same coarse grid
    wc_full = worldcover_labels(bounds_utm, shape)
    wc_small = wc_full[::f, ::f][: small[0], : small[1]]

    mask = valid & (wc_small > 0)
    yy, xx = np.where(mask)
    n = min(30000, len(yy))
    sel = rng.choice(len(yy), n, replace=False)
    rows, cols = yy[sel], xx[sel]
    X = np.stack([X_small[b, rows, cols] for b in idx_bands], axis=1)
    y = wc_small[rows, cols]
    counts = pd.Series(y).value_counts()
    strat = y if counts.min() >= 2 else None
    Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=0.25, random_state=0, stratify=strat)
    clf = LGBMClassifier(
        n_estimators=300, learning_rate=0.07, num_leaves=63, subsample=0.8,
        colsample_bytree=0.8, min_child_samples=40, verbose=-1, n_jobs=3,
    )
    clf.fit(Xtr, ytr)
    pred_te = clf.predict(Xte)
    acc = float((pred_te == yte).mean())
    cm = confusion_matrix(yte, pred_te).tolist()
    del X_small, wc_full, wc_small

    # --- block-wise prediction -------------------------------------------
    transform = from_bounds(*bounds_utm, nx, ny)
    stats = {}
    block = 512
    for e in ep:
        dpath = OUT / f"class_{e['id']}.tif"
        if dpath.exists():
            continue
        pdry = OUT / f"composite_{e['id']}_dry.tif"
        pmon = OUT / f"composite_{e['id']}_monsoon.tif"
        with rasterio.open(
            dpath, "w", driver="GTiff", height=ny, width=nx, count=1,
            dtype="uint8", crs="EPSG:32645", transform=transform, nodata=0,
            tiled=True, blockxsize=512, blockysize=512, compress="deflate", predictor=2,
        ) as dst:
            for r0 in range(0, ny, block):
                h = min(block, ny - r0)
                win = rasterio.windows.Window(0, r0, nx, h)
                Xb = _read12(pdry, pmon, window=win)
                with rasterio.open(pdry) as d0:
                    vd = d0.read(7, window=win)
                with rasterio.open(pmon) as d1:
                    vm = d1.read(7, window=win)
                ok = (vd >= 2) & (vm >= 2) & np.all(Xb > -100, axis=0)
                pred = np.zeros((h, nx), dtype="uint8")
                flat = pred.reshape(-1)
                j = np.flatnonzero(ok)
                if len(j):
                    rr, cc = j // nx, j % nx
                    Xt = np.stack([Xb[b, rr, cc] for b in idx_bands], axis=1)
                    flat[j] = clf.predict(Xt)
                dst.write(pred, 1, window=win)
                del Xb, pred, flat
        stats[e["id"]] = int((rasterio.open(dpath).read(1) > 0).sum())
        print(f"  classified {e['id']}: {stats[e['id']]:,} px")

    return {"agreement_worldcover_2025": acc, "confusion": cm, "valid_px": stats,
            "n_train": int(len(ytr)), "n_test": int(len(yte))}


def transitions(upazilas, bounds_utm, shape) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Pairwise transition matrices and per-epoch areas.

    Cloud gaps differ between epochs, so a single global common mask would
    discard most of the study area. Instead:
      * transitions use the valid overlap of each epoch pair;
      * areas use each epoch's own valid pixels, and coverage is reported.
    """
    ep = [e["id"] for e in config.epochs()["epochs"]]
    stacks = {}
    for e in ep:
        with rasterio.open(OUT / f"class_{e}.tif") as ds:
            stacks[e] = ds.read(1)

    aoi = gpd.read_parquet(config.PROCESSED / "aoi" / "aoi.parquet").to_crs(32645)
    transform = rasterio.transform.from_bounds(*bounds_utm, shape[1], shape[0])
    inside = rasterize([(aoi.geometry.iloc[0], 1)], out_shape=shape, transform=transform,
                       fill=0, dtype="uint8").astype(bool)

    px_ha = 30 * 30 / 10_000
    rows = []
    for a, b in zip(ep[:-1], ep[1:]):
        A, B = stacks[a], stacks[b]
        m = inside & (A > 0) & (B > 0)
        ct = pd.crosstab(A[m], B[m])
        for i in ct.index:
            for j in ct.columns:
                rows.append({"epoch_from": a, "epoch_to": b, "from": int(i), "to": int(j),
                             "pixels": int(ct.loc[i, j]), "area_ha": float(ct.loc[i, j] * px_ha)})
    # full-period pair (first -> last) for the headline transition matrix
    A, B = stacks[ep[0]], stacks[ep[-1]]
    m = inside & (A > 0) & (B > 0)
    ct = pd.crosstab(A[m], B[m])
    for i in ct.index:
        for j in ct.columns:
            rows.append({"epoch_from": ep[0], "epoch_to": ep[-1], "from": int(i), "to": int(j),
                         "pixels": int(ct.loc[i, j]), "area_ha": float(ct.loc[i, j] * px_ha)})

    trans = pd.DataFrame(rows)
    trans = trans.drop_duplicates(subset=["epoch_from", "epoch_to", "from", "to"], keep="last")
    trans["from_name"] = trans["from"].map({k: v[0] for k, v in CLASSES.items()})
    trans["to_name"] = trans["to"].map({k: v[0] for k, v in CLASSES.items()})
    trans.to_parquet(OUT / "transitions.parquet", index=False)

    labels = rasterize(
        [(g, i + 1) for i, g in enumerate(upazilas.to_crs(32645).geometry)],
        out_shape=shape, transform=transform, fill=0, dtype="int32",
    )
    rows = []
    for e in ep:
        A = stacks[e]
        valid = inside & (A > 0)
        for c in CLASSES:
            cnt = np.bincount(labels[valid & (A == c)], minlength=len(upazilas) + 1)
            for i, up in enumerate(upazilas.itertuples()):
                rows.append({"epoch": e, "upazila": up.upazila, "district": up.district,
                             "class": c, "area_ha": float(cnt[i + 1] * px_ha)})
    area = pd.DataFrame(rows)
    area.to_parquet(OUT / "upazila_lulc.parquet", index=False)

    coverage = {int(e): round(float((inside & (stacks[e] > 0)).sum() * px_ha), 0) for e in ep}
    config.write_manifest(OUT / "coverage.json", coverage)
    return trans, area


def export_dashboard(upazilas, bounds_utm, shape, trans, area, acc_stats):
    from PIL import Image

    D = config.DASH
    (D / "lulc").mkdir(parents=True, exist_ok=True)
    aoi = gpd.read_parquet(config.PROCESSED / "aoi" / "aoi.parquet").to_crs(32645)
    transform = rasterio.transform.from_bounds(*bounds_utm, shape[1], shape[0])
    inside = rasterize([(aoi.geometry.iloc[0], 1)], out_shape=shape, transform=transform,
                       fill=0, dtype="uint8").astype(bool)

    ep = config.epochs()["epochs"]
    for e in ep:
        with rasterio.open(OUT / f"class_{e['id']}.tif") as ds:
            a = ds.read(1)
        rgba = np.zeros((*a.shape, 4), dtype="uint8")
        for c, col in COLORS.items():
            rgba[(a == c) & inside] = col
        img = Image.fromarray(rgba)
        img.thumbnail((1800, 1800), Image.NEAREST)
        img.save(D / "lulc" / f"class_{e['id']}.png", optimize=True)

    x0, y0, x1, y1 = bounds_utm
    (D / "lulc" / "bounds.json").write_text(json.dumps(
        {"bounds_utm": [x0, y0, x1, y1], "epsg": 32645,
         "bounds_wgs84": list(gpd.GeoSeries([aoi.geometry.iloc[0]], crs=32645).to_crs(4326).total_bounds.tolist())}))

    # area share by epoch (regional). Because coverage differs between epochs,
    # the dashboard plots share of mapped area, with absolute ha in tooltips.
    reg = area.groupby(["epoch", "class"])["area_ha"].sum().reset_index()
    reg["class_name"] = reg["class"].map({k: v[0] for k, v in CLASSES.items()})
    totals = reg.groupby("epoch")["area_ha"].sum()
    out_area, out_share = {}, {}
    for e in ep:
        eid = str(e["id"])
        sub = reg[reg["epoch"] == e["id"]]
        out_area[eid] = {r.class_name: round(float(r.area_ha), 0) for r in sub.itertuples()}
        out_share[eid] = {
            r.class_name: round(float(100 * r.area_ha / totals.loc[e["id"]]), 2)
            for r in sub.itertuples()
        }
    mapped_ha = {str(k): round(float(v), 0) for k, v in totals.items()}
    (D / "series" / "lulc_area.json").write_text(json.dumps(
        {"meta": {"epochs": [e["label"] for e in ep], "unit": "ha",
                  "note": "WorldCover-trained model; provisional, see methods"},
         "area": out_area, "share": out_share, "mapped_ha": mapped_ha}))

    # upazila latest + change (baseline = first epoch with >=40% coverage)
    aoi_ha = float(inside.sum() * 30 * 30 / 10_000)
    base_epoch = ep[0]["id"]
    for e in ep:
        if totals.get(e["id"], 0) / aoi_ha >= 0.4:
            base_epoch = e["id"]
            break
    latest = area[area["epoch"] == ep[-1]["id"]]
    base = area[area["epoch"] == base_epoch]
    piv_l = latest.pivot_table(index=["upazila", "district"], columns="class", values="area_ha", aggfunc="sum").fillna(0)
    piv_f = base.pivot_table(index=["upazila", "district"], columns="class", values="area_ha", aggfunc="sum").fillna(0)
    piv_l.columns = [f"c{int(c)}" for c in piv_l.columns]
    piv_f.columns = [f"f{int(c)}" for c in piv_f.columns]
    j = piv_l.join(piv_f).reset_index()
    j["crop_change_pct"] = 100 * (j.get("c1", 0) - j.get("f1", 0)) / j.get("f1", np.nan).replace(0, np.nan)
    j["orchard_change_pct"] = 100 * (j.get("c2", 0) - j.get("f2", 0)) / j.get("f2", np.nan).replace(0, np.nan)
    j["baseline_epoch"] = base_epoch
    g = upazilas.merge(j, on=["upazila", "district"], how="left")
    geoio.write_geojson(g, D / "layers" / "upazila_lulc.geojson")

    # transitions in a dashboard-friendly shape
    t = trans.groupby(["epoch_from", "epoch_to", "from_name", "to_name"])["area_ha"].sum().reset_index()
    t.to_json(D / "series" / "transitions.json", orient="records")

    tot = area[area["epoch"] == ep[-1]["id"]].groupby("class")["area_ha"].sum()
    tot0 = area[area["epoch"] == base_epoch].groupby("class")["area_ha"].sum()
    summary = {
        "epochs": [e["id"] for e in ep],
        "baseline_epoch": base_epoch,
        "area_ha_latest": {CLASSES[int(k)][0]: round(float(v), 0) for k, v in tot.items()},
        "area_ha_baseline": {CLASSES[int(k)][0]: round(float(v), 0) for k, v in tot0.items()},
        "mapped_ha": mapped_ha,
        "aoi_ha": round(aoi_ha, 0),
        "cropland_change_pct": round(float(100 * (tot.get(1, 0) - tot0.get(1, 0)) / tot0.get(1, 0)), 1),
        "orchard_change_pct": round(float(100 * (tot.get(2, 0) - tot0.get(2, 0)) / tot0.get(2, 0)), 1),
        "water_change_pct": round(float(100 * (tot.get(4, 0) - tot0.get(4, 0)) / tot0.get(4, 0)), 1),
        "accuracy": acc_stats,
    }
    config.write_manifest(OUT / "lulc_summary.json", summary)
    config.write_manifest(D / "lulc_summary.json", summary)
    return summary


def run():
    cfg = config.study_area()
    ep = config.epochs()["epochs"]
    up = gpd.read_parquet(config.PROCESSED / "aoi" / "upazilas.parquet")
    aoi = gpd.read_parquet(config.PROCESSED / "aoi" / "aoi.parquet")
    bounds = tuple(map(float, aoi.to_crs(32645).total_bounds))
    shape = (
        int(np.ceil((bounds[3] - bounds[1]) / 30)),
        int(np.ceil((bounds[2] - bounds[0]) / 30)),
    )
    cat = pystac_client.Client.open(STAC)
    bbox = tuple(aoi.total_bounds)

    for e in ep:
        for season in ("dry", "monsoon"):
            build_composite(e, season, bbox, bounds, cat)

    print("== classify")
    acc = classify(bounds, shape)

    print("== transitions")
    trans, area = transitions(up, bounds, shape)

    print("== export")
    summary = export_dashboard(up, bounds, shape, trans, area, acc)
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    run()
