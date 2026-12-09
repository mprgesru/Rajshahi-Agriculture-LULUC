"""Vector I/O helpers that avoid GDAL's vector drivers.

The GDAL build bundled with the rasterio wheel in this environment fails to
initialise its DuckDB vector driver (missing libduckdb.so), so any
``gpd.read_file`` / ``to_file`` call raises. These helpers use pyarrow for
Parquet and plain JSON + shapely for GeoJSON, which is enough for this project.
"""
from __future__ import annotations

import json
from pathlib import Path

import geopandas as gpd
import pandas as pd
from shapely.geometry import mapping, shape


def _round_coords(obj, nd):
    if isinstance(obj, (list, tuple)):
        return [_round_coords(x, nd) for x in obj]
    if isinstance(obj, float):
        return round(obj, nd)
    return obj


def read_geojson(path: str | Path, crs: str = "EPSG:4326") -> gpd.GeoDataFrame:
    with open(path, encoding="utf-8") as fh:
        payload = json.load(fh)
    feats = payload["features"] if "features" in payload else []
    geoms = [shape(f["geometry"]) if f.get("geometry") else None for f in feats]
    props = [f.get("properties", {}) for f in feats]
    return gpd.GeoDataFrame(props, geometry=geoms, crs=crs)


def read_vector(path: str | Path) -> gpd.GeoDataFrame:
    path = Path(path)
    if path.suffix == ".parquet":
        return gpd.read_parquet(path)
    return read_geojson(path)


def write_geojson(
    gdf: gpd.GeoDataFrame,
    path: str | Path,
    precision: int = 5,
    drop_null: bool = True,
) -> Path:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    gdf = gdf[gdf.geometry.notna()]
    feats = []
    for rec, geom in zip(gdf.drop(columns="geometry").to_dict("records"), gdf.geometry):
        if drop_null:
            rec = {k: v for k, v in rec.items()
                   if not (v is None or (isinstance(v, float) and pd.isna(v))
                           or (isinstance(v, (pd.Timestamp,)) and pd.isna(v)))}
            rec = {k: (v.item() if hasattr(v, "item") else v) for k, v in rec.items()}
        feats.append(
            {
                "type": "Feature",
                "properties": rec,
                "geometry": _round_coords(mapping(geom), precision) if geom is not None else None,
            }
        )
    payload = {"type": "FeatureCollection", "features": feats}
    path.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    return path
