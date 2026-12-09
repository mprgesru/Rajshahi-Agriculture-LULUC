"""Climate and water-stress indicators for Greater Rajshahi.

Data sources (all free, no credentials):
  * CHIRPS v2.0 monthly precipitation, 0.05 deg, 1981-present. Cloud-optimized
    GeoTIFFs on the public Scigantic mirror of the CHC archive
    (s3://scigantic-chc-climate/chirps-v2.0), read by HTTP range request.
  * ERA5-Land daily Tmax / Tmin / P at six anchor points (0.1 deg) via the
    Open-Meteo archive; ET0 derived with the Hargreaves equation.

Indicators
  * seasonal and annual rainfall, anomalies vs 1991-2020
  * SPI-3, SPI-6, SPI-12 (zero-inflated gamma, per calendar month)
  * non-parametric SPEI-3 / SPEI-6 (P - ET0, Gringorten normal scores)
  * monsoon onset and season length (simplified BMD-style rule)
  * maximum dry-spell length and count of >=7-day dry spells (monsoon)
  * heat days (Tmax >= 35/36/38 C) and longest heatwave
  * Mann-Kendall / Sen's slope with Hamed-Rao autocorrelation correction

Outputs: data/processed/climate/* and data/dashboard/{layers,series}/*
"""
from __future__ import annotations

import json
import os
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

# GDAL / HTTP tuning must be set before the first raster open.
os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
os.environ.setdefault("GDAL_HTTP_TIMEOUT", "45")
os.environ.setdefault("GDAL_HTTP_MAX_RETRY", "3")
os.environ.setdefault("VSI_CACHE", "TRUE")

import geopandas as gpd
import numpy as np
import pandas as pd
import requests
import xarray as xr
from affine import Affine
from rasterio.features import rasterize
from rasterio.windows import from_bounds
from scipy import stats

from . import config, geoio

S3 = "https://scigantic-chc-climate.s3.amazonaws.com/chirps-v2.0/monthly/cogs"
METEO = "https://archive-api.open-meteo.com/v1/archive"
START = date(1981, 1, 1)
END = date(2025, 12, 31)
BASELINE = (1991, 2020)
OUT = config.PROCESSED / "climate"
OUT.mkdir(parents=True, exist_ok=True)


# --------------------------------------------------------------------------
# acquisition
# --------------------------------------------------------------------------
def _read_chirps_month(ym: str, bbox: list[float]) -> np.ndarray:
    import rasterio

    url = f"{S3}/chirps-v2.0.{ym}.cog"
    for attempt in range(4):
        try:
            with rasterio.open(url) as ds:
                arr = ds.read(1, window=from_bounds(*bbox, ds.transform))
            return arr.astype("float32")
        except Exception as e:  # transient range-request failures
            if attempt == 3:
                raise
            time.sleep(1.5 * (attempt + 1))
    return np.full((1, 1), np.nan, dtype="float32")


def fetch_chirps_monthly(bbox: list[float]) -> xr.Dataset:
    dest = OUT / "chirps_monthly.nc"
    if dest.exists():
        return xr.open_dataset(dest)

    months = pd.period_range("1981-01", "2025-12", freq="M")
    keys = [m.strftime("%Y.%m") for m in months]
    print(f"CHIRPS monthly: {len(keys)} COGs")

    def _one(k):
        a = _read_chirps_month(k, bbox)
        return a

    stack = []
    with ThreadPoolExecutor(max_workers=8) as ex:
        for i, a in enumerate(ex.map(_one, keys)):
            stack.append(a)
            if (i + 1) % 60 == 0:
                print(f"   {i+1}/{len(keys)}")

    arr = np.stack(stack).astype("float32")
    arr[arr < -100] = np.nan

    res = 0.05
    lon0, lat0, lon1, lat1 = bbox
    lons = np.round(np.arange(lon0 + res / 2, lon1, res), 4)
    lats = np.round(np.arange(lat0 + res / 2, lat1, res), 4)
    nlat, nlon = arr.shape[1], arr.shape[2]
    lats = lats[:nlat]
    lons = lons[:nlon]

    ds = xr.Dataset(
        {"precip": (("time", "latitude", "longitude"), arr)},
        coords={
            "time": pd.to_datetime([str(m.start_time.date()) for m in months]),
            "latitude": lats,
            "longitude": lons,
        },
        attrs={
            "source": "CHIRPS v2.0 monthly, 0.05 deg (Scigantic S3 mirror of CHC)",
            "units": "mm/month",
        },
    )
    ds["precip"].attrs.update(units="mm/month", long_name="monthly precipitation")
    ds.to_netcdf(dest)
    return ds


def hargreaves_et0(tmax, tmin, lat, dates) -> np.ndarray:
    """FAO-56 Hargreaves reference evapotranspiration (mm/day)."""
    doy = pd.to_datetime(pd.Series(dates)).dt.dayofyear.to_numpy().astype(float)
    phi = np.deg2rad(lat)
    dr = 1 + 0.033 * np.cos(2 * np.pi * doy / 365)
    dec = 0.409 * np.sin(2 * np.pi * doy / 365 - 1.39)
    ws = np.arccos(np.clip(-np.tan(phi) * np.tan(dec), -1, 1))
    ra = (24 * 60 / np.pi) * 0.0820 * dr * (
        ws * np.sin(phi) * np.sin(dec) + np.cos(phi) * np.cos(dec) * np.sin(ws)
    )  # MJ m-2 d-1
    ra_mm = ra * 0.408
    tmean = (np.asarray(tmax) + np.asarray(tmin)) / 2
    tr = np.clip(np.asarray(tmax) - np.asarray(tmin), 0, None)
    return np.clip(0.0023 * ra_mm * (tmean + 17.8) * np.sqrt(tr), 0, None)


def fetch_meteo(upazilas: gpd.GeoDataFrame, crs: str) -> pd.DataFrame:
    """ERA5-Land daily Tmax/Tmin/P at six anchor points (0.1 deg).

    The Open-Meteo archive throttles large multi-point requests, so we fetch a
    small, spatially spread set of anchors and assign each upazila to its
    nearest anchor. ET0 is derived with the Hargreaves equation. Spatial heat
    patterns come from MODIS LST, not from this coarse temperature field.
    """
    from sklearn.cluster import KMeans

    dest = OUT / "upazila_meteo.parquet"
    if dest.exists():
        return pd.read_parquet(dest)

    cache = config.RAW / "meteo"
    cache.mkdir(parents=True, exist_ok=True)

    pts = gpd.GeoSeries(
        upazilas.to_crs(crs).geometry.representative_point(), crs=crs
    ).to_crs("EPSG:4326")
    lon = pts.x.to_numpy()
    lat = pts.y.to_numpy()

    km = KMeans(n_clusters=6, n_init=10, random_state=0).fit(np.c_[lon / np.cos(np.deg2rad(lat.mean())), lat])
    centers = km.cluster_centers_
    anchors = [(float(c[1]), float(c[0] * np.cos(np.deg2rad(lat.mean())))) for c in centers]
    labels = km.labels_

    end = min(date.today() - timedelta(days=8), END)
    frames = {}
    for i, (alat, alon) in enumerate(anchors):
        f = cache / f"era5land_{i}.parquet"
        if f.exists():
            frames[i] = pd.read_parquet(f)
            continue
        params = {
            "latitude": round(alat, 2), "longitude": round(alon, 2),
            "start_date": START.isoformat(), "end_date": end.isoformat(),
            "daily": "temperature_2m_max,temperature_2m_min,precipitation_sum",
            "timezone": "Asia/Dhaka",
        }
        payload = None
        for attempt in range(4):
            r = requests.get(METEO, params=params, timeout=300)
            if r.status_code == 200:
                payload = r.json()["daily"]
                break
            time.sleep(8 * (attempt + 1))
        if payload is None:
            print(f"  anchor {i} unavailable ({r.status_code}); will fall back")
            continue
        df = pd.DataFrame(
            {
                "date": pd.to_datetime(payload["time"]),
                "tmax": payload["temperature_2m_max"],
                "tmin": payload["temperature_2m_min"],
                "p_era": payload["precipitation_sum"],
            }
        )
        df["et0"] = hargreaves_et0(df["tmax"], df["tmin"], alat, df["date"])
        df.to_parquet(f, index=False)
        frames[i] = df
        print(f"  meteo anchor {i+1}/6 ({alat:.2f},{alon:.2f})")
        time.sleep(5)

    if not frames:
        raise RuntimeError("no ERA5-Land anchors could be fetched")

    avail = np.array([i for i in frames])
    acent = np.array([anchors[i] for i in avail])
    rows = []
    for i, (geom, rec) in enumerate(zip(pts, upazilas.itertuples())):
        if int(labels[i]) in frames:
            ai = int(labels[i])
        else:
            dist = ((acent[:, 0] - geom.y) ** 2) + ((acent[:, 1] - geom.x) ** 2)
            ai = int(avail[np.argmin(dist)])
        d = frames[ai].copy()
        d["upazila"] = rec.upazila
        d["district"] = rec.district
        d["lat"], d["lon"] = round(geom.y, 3), round(geom.x, 3)
        rows.append(d)
    out = pd.concat(rows, ignore_index=True)
    out.to_parquet(dest, index=False)
    return out


# --------------------------------------------------------------------------
# indices
# --------------------------------------------------------------------------
def _gamma_spi(x: np.ndarray) -> np.ndarray:
    x = np.asarray(x, dtype="float64")
    out = np.full_like(x, np.nan)
    ok = np.isfinite(x)
    if ok.sum() < 10:
        return out
    p0 = float((x[ok] <= 0).mean())
    pos = (x > 0) & ok
    if pos.sum() < 5:
        return out
    try:
        a, _, b = stats.gamma.fit(x[pos], floc=0)
    except Exception:
        return out
    cdf = np.where(
        x <= 0,
        p0 / 2.0,
        p0 + (1 - p0) * stats.gamma.cdf(x, a, loc=0, scale=b),
    )
    cdf = np.clip(cdf, 1e-4, 1 - 1e-4)
    out = stats.norm.ppf(cdf)
    out[~ok] = np.nan
    return out


def spi_cube(monthly: xr.DataArray, scale: int) -> xr.DataArray:
    roll = monthly.rolling(time=scale, min_periods=scale).sum()
    out = xr.full_like(roll, np.nan)
    for m in range(1, 13):
        sel = (roll.time.dt.month == m).values
        block = roll.values[sel]
        res = np.full_like(block, np.nan)
        for j in range(block.shape[1]):
            for k in range(block.shape[2]):
                res[:, j, k] = _gamma_spi(block[:, j, k])
        out.values[sel] = res
    out.name = f"spi{scale}"
    out.attrs.update(long_name=f"SPI-{scale}", units="z-score")
    return out


def _normal_scores(x: np.ndarray) -> np.ndarray:
    x = np.asarray(x, float)
    out = np.full_like(x, np.nan)
    ok = np.isfinite(x)
    n = ok.sum()
    if n < 10:
        return out
    r = stats.rankdata(x[ok])
    p = (r - 0.44) / (n + 0.12)
    out[ok] = stats.norm.ppf(np.clip(p, 1e-4, 1 - 1e-4))
    return out


def spei_upazila(df: pd.DataFrame, scale: int) -> pd.DataFrame:
    df = df.dropna(subset=["p_chirps"]).copy()
    df["month"] = df["date"].dt.to_period("M").dt.to_timestamp()
    m = (
        df.groupby(["upazila", "district", "month"])
        .agg(p=("p_chirps", "sum"), et0=("et0", "sum"))
        .reset_index()
    )
    m["d"] = m["p"] - m["et0"]
    out = []
    for up, g in m.groupby("upazila", sort=False):
        g = g.sort_values("month").copy()
        g["d_roll"] = g["d"].rolling(scale, min_periods=scale).sum()
        g["spei"] = np.nan
        for mo in range(1, 13):
            sel = g["month"].dt.month == mo
            g.loc[sel, "spei"] = _normal_scores(g.loc[sel, "d_roll"].values)
        out.append(g[["upazila", "month", "spei"]])
    return pd.concat(out, ignore_index=True)


# --------------------------------------------------------------------------
# events and trends
# --------------------------------------------------------------------------
def monsoon_onset(daily: pd.Series) -> pd.DataFrame:
    rows = []
    for year, g in daily.groupby(daily.index.year):
        g = g.sort_index()
        s = g[(g.index >= f"{year}-05-15") & (g.index <= f"{year}-09-30")]
        if len(s) < 60:
            rows.append({"year": year, "onset_doy": np.nan, "onset_date": None,
                         "withdrawal_doy": np.nan, "season_length": np.nan})
            continue
        roll5 = s.rolling(5, min_periods=5).sum()
        onset = None
        for d, v in roll5.items():
            if v >= 20:
                fwd = s.loc[d : d + pd.Timedelta(days=14)].sum()
                if fwd >= 30:
                    onset = d
                    break
        wd = None
        if onset is not None:
            tail = g[(g.index >= f"{year}-09-01") & (g.index <= f"{year}-11-15")]
            r5 = tail.rolling(5, min_periods=5).sum()
            wet = r5[r5 >= 10]
            if len(wet):
                wd = wet.index[-1]
        rows.append(
            {
                "year": year,
                "onset_doy": onset.dayofyear if onset is not None else np.nan,
                "onset_date": onset.date().isoformat() if onset is not None else None,
                "withdrawal_doy": wd.dayofyear if wd is not None else np.nan,
                "season_length": (wd - onset).days if (wd is not None and onset is not None) else np.nan,
            }
        )
    return pd.DataFrame(rows)


def dry_spells(daily: pd.Series, thresh: float = 1.0) -> pd.DataFrame:
    rows = []
    for year, g in daily.groupby(daily.index.year):
        s = g[(g.index >= f"{year}-06-01") & (g.index <= f"{year}-09-30")]
        wet = (s.values >= thresh).astype(int)
        cdd = cur = best = 0
        n7 = 0
        for w in wet:
            cur = 0 if w else cur + 1
            best = max(best, cur)
            if cur == 7:
                n7 += 1
        rows.append({"year": year, "cdd_monsoon": best, "n_dry7": n7})
    return pd.DataFrame(rows)


def heat_metrics(df: pd.DataFrame) -> pd.DataFrame:
    rows = []
    for up, g in df.groupby("upazila"):
        g = g.sort_values("date")
        for year, y in g.groupby(g["date"].dt.year):
            t = y["tmax"].values
            run = best = 0
            for v in t:
                run = run + 1 if v >= 36 else 0
                best = max(best, run)
            rows.append(
                {
                    "upazila": up, "year": int(year),
                    "heat_days_35": int((t >= 35).sum()),
                    "heat_days_36": int((t >= 36).sum()),
                    "heat_days_38": int((t >= 38).sum()),
                    "max_heatwave_len": best,
                    "gdd_base10": float(np.clip(t - 10, 0, None).sum()),
                }
            )
    return pd.DataFrame(rows)


def mk_trend(x: np.ndarray) -> dict:
    x = np.asarray(x, float)
    x = x[np.isfinite(x)]
    if len(x) < 10:
        return {"slope": np.nan, "p": np.nan, "tau": np.nan, "n": int(len(x))}
    try:
        import pymannkendall as mk

        r = mk.hamed_rao_modification_test(x)
        return {
            "slope": float(mk.sens_slope(x).slope),
            "p": float(r.p),
            "tau": float(r.tau),
            "n": int(len(x)),
        }
    except Exception:
        r = stats.kendalltau(np.arange(len(x)), x)
        return {
            "slope": float(stats.theilslopes(x)[0]),
            "p": float(r.pvalue),
            "tau": float(r.statistic),
            "n": int(len(x)),
        }


# --------------------------------------------------------------------------
# zonal
# --------------------------------------------------------------------------
def zonal_weights(upazilas: gpd.GeoDataFrame, lats: np.ndarray, lons: np.ndarray):
    res = float(np.round(np.diff(lons).mean(), 6))
    transform = Affine(res, 0, lons[0] - res / 2, 0, -res, lats[-1] + res / 2)
    labels = rasterize(
        [(g, i) for i, g in enumerate(upazilas.geometry)],
        out_shape=(len(lats), len(lons)),
        transform=transform, fill=255, all_touched=True, dtype="uint8",
    )
    n = len(upazilas)
    w = np.zeros((n, len(lats), len(lons)), dtype="float32")
    for i in range(n):
        m = labels == i
        if m.sum():
            w[i] = m / m.sum()
    return w, labels


def apply_w(arr: np.ndarray, w: np.ndarray) -> np.ndarray:
    flat = arr.reshape(-1, arr.shape[-2], arr.shape[-1])
    out = np.einsum("tij,uij->tu", flat, w, optimize=True)
    return out.reshape(arr.shape[:-2] + (w.shape[0],))


# --------------------------------------------------------------------------
# main
# --------------------------------------------------------------------------
def run() -> dict:
    sa = config.study_area()
    up = gpd.read_parquet(config.PROCESSED / "aoi" / "upazilas.parquet").reset_index(drop=True)
    summary = json.loads((config.PROCESSED / "aoi" / "aoi_summary.json").read_text())
    bbox = summary["bbox_lonlat"]

    print("== CHIRPS monthly")
    ds = fetch_chirps_monthly(bbox)
    P = ds["precip"]

    print("== ERA5-Land daily (6 anchors)")
    met = fetch_meteo(up, sa["crs_analysis"])
    met["date"] = pd.to_datetime(met["date"])

    reg = met.groupby("date").agg(p=("p_era", "mean"), et0=("et0", "mean"), tmax=("tmax", "mean")).sort_index()

    print("== SPI")
    spis = []
    for k in (3, 6, 12):
        print(f"   SPI-{k}")
        spis.append(spi_cube(P, k))
    spi_ds = xr.merge(spis)

    print("== zonal aggregation")
    lats, lons = P.latitude.values, P.longitude.values
    W, _ = zonal_weights(up, lats, lons)
    names = up["upazila"].tolist()
    districts = up["district"].tolist()

    monthly = P.resample(time="MS").sum()
    mvals = apply_w(monthly.values, W)
    times = pd.to_datetime(monthly.time.values)

    up_month = pd.DataFrame(
        {
            "month": np.repeat(times, len(names)),
            "upazila": np.tile(names, len(times)),
            "district": np.tile(districts, len(times)),
            "p": mvals.reshape(-1),
        }
    )
    for k, da in zip((3, 6, 12), spis):
        up_month[f"spi{k}"] = apply_w(da.values, W).reshape(-1)

    met["month"] = met["date"].dt.to_period("M").dt.to_timestamp()
    met_m = (
        met.groupby(["upazila", "district", "month"])
        .agg(tmax=("tmax", "mean"), tmin=("tmin", "mean"),
             et0=("et0", "sum"), p_era=("p_era", "sum"))
        .reset_index()
    )
    up_month = up_month.merge(met_m, on=["upazila", "district", "month"], how="left")
    met_daily = met.merge(up_month[["upazila", "month", "p"]], on=["upazila", "month"], how="left")
    met_daily = met_daily.rename(columns={"p": "p_chirps"})

    print("== SPEI")
    spei3 = spei_upazila(met_daily, 3).rename(columns={"spei": "spei3"})
    spei6 = spei_upazila(met_daily, 6).rename(columns={"spei": "spei6"})
    up_month = up_month.merge(spei3, on=["upazila", "month"], how="left")
    up_month = up_month.merge(spei6, on=["upazila", "month"], how="left")

    print("== events")
    o_rows, d_rows = [], []
    for up_name, g in met.groupby("upazila"):
        ser = g.sort_values("date").set_index("date")["p_era"]
        o = monsoon_onset(ser)
        o["upazila"] = up_name
        d = dry_spells(ser)
        d["upazila"] = up_name
        o_rows.append(o)
        d_rows.append(d)
    onset = pd.concat(o_rows, ignore_index=True)
    spells = pd.concat(d_rows, ignore_index=True)
    heat = heat_metrics(met)

    up_month["year"] = up_month["month"].dt.year
    up_month["season_year"] = np.where(up_month["month"].dt.month == 12, up_month["year"] + 1, up_month["year"])
    annual = (
        up_month.groupby(["upazila", "district", "year"])
        .agg(
            p_annual=("p", "sum"),
            tmax_mean=("tmax", "mean"),
            et0_annual=("et0", "sum"),
            spi12_dec=("spi12", "last"),
            spei6_dec=("spei6", "last"),
        )
        .reset_index()
    )

    def season_sum(months, name):
        sub = up_month[up_month["month"].dt.month.isin(months)]
        return sub.groupby(["upazila", "year"])["p"].sum().rename(name).reset_index()

    annual = annual.merge(season_sum([6, 7, 8, 9], "p_monsoon"), on=["upazila", "year"], how="left")
    winter = (
        up_month[up_month["month"].dt.month.isin([12, 1, 2])]
        .groupby(["upazila", "season_year"])["p"].sum().rename("p_winter").reset_index()
        .rename(columns={"season_year": "year"})
    )
    annual = annual.merge(winter, on=["upazila", "year"], how="left")
    annual = annual.merge(season_sum([3, 4, 5], "p_premonsoon"), on=["upazila", "year"], how="left")
    annual = annual.merge(heat, on=["upazila", "year"], how="left")
    annual = annual.merge(onset[["upazila", "year", "onset_doy", "season_length"]], on=["upazila", "year"], how="left")
    annual = annual.merge(spells, on=["upazila", "year"], how="left")

    for col in ["p_annual", "p_monsoon", "p_winter", "p_premonsoon"]:
        mu = annual[(annual["year"] >= BASELINE[0]) & (annual["year"] <= BASELINE[1])].groupby("upazila")[col].mean()
        annual[col + "_base"] = annual["upazila"].map(mu)
        annual[col + "_anom_pct"] = 100 * (annual[col] - annual[col + "_base"]) / annual[col + "_base"]

    annual.to_parquet(OUT / "upazila_climate.parquet", index=False)

    print("== trends")
    trows = []
    for up_name, g in annual.groupby("upazila"):
        g = g.sort_values("year")
        row = {"upazila": up_name, "district": g["district"].iloc[0]}
        for col in ["p_annual", "p_monsoon", "p_winter", "p_premonsoon",
                    "heat_days_35", "heat_days_36", "heat_days_38",
                    "max_heatwave_len", "cdd_monsoon", "onset_doy", "tmax_mean"]:
            t = mk_trend(g[col].values)
            row[f"{col}_slope"] = t["slope"]
            row[f"{col}_p"] = t["p"]
        trows.append(row)
    trends = pd.DataFrame(trows)
    trends.to_csv(OUT / "climate_trends.csv", index=False)

    # ------------------------------------------------------------- export
    D = config.DASH
    (D / "series").mkdir(parents=True, exist_ok=True)

    reg_month = up_month.groupby("month").agg(
        p=("p", "mean"), tmax=("tmax", "mean"), et0=("et0", "mean"),
        spi3=("spi3", "mean"), spi6=("spi6", "mean"), spi12=("spi12", "mean"),
        spei3=("spei3", "mean"), spei6=("spei6", "mean"),
    ).reset_index()

    def clean(v):
        return None if pd.isna(v) else round(float(v), 3)

    (D / "series" / "monthly_climate.json").write_text(
        json.dumps(
            {
                "meta": {
                    "rain": "CHIRPS v2.0 monthly (0.05 deg)",
                    "temp": "ERA5-Land daily (0.1 deg, 6 anchors); ET0 by Hargreaves",
                    "baseline": f"{BASELINE[0]}-{BASELINE[1]}",
                    "units": {"p": "mm/month", "tmax": "degC", "et0": "mm/month"},
                },
                "time": [d.strftime("%Y-%m-%d") for d in reg_month["month"]],
                **{c: [clean(v) for v in reg_month[c]]
                   for c in ["p", "tmax", "et0", "spi3", "spi6", "spi12", "spei3", "spei6"]},
            }
        )
    )

    reg_year = annual.groupby("year").agg(
        p_annual=("p_annual", "mean"), p_monsoon=("p_monsoon", "mean"),
        p_winter=("p_winter", "mean"), p_premonsoon=("p_premonsoon", "mean"),
        heat_days_35=("heat_days_35", "mean"), heat_days_38=("heat_days_38", "mean"),
        cdd_monsoon=("cdd_monsoon", "mean"), onset_doy=("onset_doy", "mean"),
        season_length=("season_length", "mean"), tmax_mean=("tmax_mean", "mean"),
    ).reset_index()
    (D / "series" / "annual_climate.json").write_text(
        json.dumps(
            {
                "year": [int(v) for v in reg_year["year"]],
                **{c: [clean(v) for v in reg_year[c]] for c in reg_year.columns if c != "year"},
            }
        )
    )

    recent = annual[annual["year"] >= 2015].groupby("upazila").agg(
        p_annual=("p_annual", "mean"), p_monsoon=("p_monsoon", "mean"),
        heat_days_35=("heat_days_35", "mean"), cdd_monsoon=("cdd_monsoon", "mean"),
        spi12=("spi12_dec", "mean"), onset_doy=("onset_doy", "mean"),
    ).reset_index()
    tr = trends[["upazila", "p_annual_slope", "p_annual_p", "p_monsoon_slope", "p_monsoon_p",
                 "heat_days_35_slope", "heat_days_35_p", "cdd_monsoon_slope", "cdd_monsoon_p",
                 "onset_doy_slope", "onset_doy_p"]]
    gdf = up.merge(recent, on="upazila", how="left").merge(tr, on="upazila", how="left")
    gj = gdf.copy()
    gj["geometry"] = gj.geometry.simplify(0.001, preserve_topology=True)
    geoio.write_geojson(gj, D / "layers" / "upazila_climate.geojson")

    # per-upazila annual series for the profile charts
    ua = {}
    for up_name, g in annual.sort_values("year").groupby("upazila"):
        ua[up_name] = [
            {
                "year": int(r.year),
                "p_annual": clean(r.p_annual),
                "p_monsoon": clean(r.p_monsoon),
                "p_winter": clean(r.p_winter),
                "heat_days_35": clean(r.heat_days_35),
                "cdd_monsoon": clean(r.cdd_monsoon),
                "spi12": clean(r.spi12_dec),
            }
            for r in g.itertuples()
        ]
    (D / "series" / "upazila_annual.json").write_text(json.dumps(ua))

    meta = {
        "n_upazila": int(len(up)),
        "period": [str(times.min().date()), str(times.max().date())],
        "chirps_cells": [int(len(lats)), int(len(lons))],
        "baseline": list(BASELINE),
        "trends": {
            k: {kk: (None if pd.isna(vv) else round(float(vv), 4)) for kk, vv in mk_trend(reg_year[k].values).items()}
            for k in ["p_annual", "p_monsoon", "p_premonsoon", "heat_days_35", "cdd_monsoon", "onset_doy"]
        },
    }
    config.write_manifest(OUT / "climate_summary.json", meta)
    config.write_manifest(D / "climate_summary.json", meta)
    print(json.dumps(meta, indent=2))
    return meta


if __name__ == "__main__":
    run()
