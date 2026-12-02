# Data dictionary

All paths are relative to the repository root. Generated files live under `data/` and
are not committed.

## Vector layers (dashboard)

### `data/dashboard/layers/upazilas.geojson`
Base geometry, one feature per upazila.

| Field | Type | Description |
|---|---|---|
| `district` | string | District name (Rajshahi, Chapai Nawabganj, Naogaon) |
| `upazila` | string | Upazila name; Rajshahi City Corporation included as a unit |
| `pcode` | string | BBS/admin p-code |

### `data/dashboard/layers/upazila_climate.geojson`
Climate attributes joined to the same geometry.

| Field | Unit | Description |
|---|---|---|
| `p_annual` | mm | Mean annual rainfall, 2015–2025 |
| `p_monsoon` | mm | Mean monsoon (Jun–Sep) rainfall, 2015–2025 |
| `heat_days_35` | days/yr | Mean days with Tmax ≥ 35 °C, 2015–2025 |
| `cdd_monsoon` | days | Mean longest dry spell in monsoon, 2015–2025 |
| `spi12` | z | Mean December SPI-12, 2015–2025 |
| `onset_doy` | day of year | Mean monsoon onset day |
| `p_annual_slope`, `p_annual_p` | mm/yr, p | Sen's slope and Mann–Kendall p (annual rainfall) |
| `p_monsoon_slope`, `p_monsoon_p` | mm/yr, p | Monsoon rainfall trend |
| `heat_days_35_slope`, `heat_days_35_p` | days/yr, p | Heat-day trend |
| `cdd_monsoon_slope`, `cdd_monsoon_p` | days/yr, p | Dry-spell trend |
| `onset_doy_slope`, `onset_doy_p` | days/yr, p | Onset-date trend |

### `data/dashboard/layers/upazila_lulc.geojson`
Provisional land-cover aggregates.

| Field | Unit | Description |
|---|---|---|
| `c1` … `c6` | ha | Area by class in 2024/25: cropland, orchard, built, water, wetland, bare |
| `f1` … `f6` | ha | Area by class in 1987/88 |
| `crop_change_pct` | % | Change in cropland area, first → last epoch |
| `orchard_change_pct` | % | Change in orchard/tree area, first → last epoch |

## Time series (dashboard)

### `data/dashboard/series/monthly_climate.json`
Regional monthly series, 540 months (1981-01 to 2025-12).

| Key | Unit | Description |
|---|---|---|
| `time` | date | First day of month |
| `p` | mm/month | Area-mean CHIRPS rainfall |
| `tmax` | °C | Mean daily maximum temperature |
| `et0` | mm/month | Hargreaves reference evapotranspiration |
| `spi3`, `spi6`, `spi12` | z | Standardised precipitation index |
| `spei3`, `spei6` | z | Non-parametric SPEI |

### `data/dashboard/series/annual_climate.json`
Regional annual series, 1984–2025.

| Key | Unit | Description |
|---|---|---|
| `p_annual` | mm | Annual rainfall |
| `p_monsoon`, `p_premonsoon`, `p_winter` | mm | Seasonal rainfall |
| `heat_days_35`, `heat_days_38` | days | Heat days |
| `cdd_monsoon` | days | Longest monsoon dry spell |
| `onset_doy` | day of year | Monsoon onset |
| `season_length` | days | Onset to withdrawal |
| `tmax_mean` | °C | Mean Tmax |

### `data/dashboard/series/upazila_annual.json`
Per-upazila annual series keyed by upazila name, same fields as above plus `spi12`.

### `data/dashboard/series/lulc_area.json`
Land-cover area by epoch.

```json
{"meta": {...}, "area": {"1988": {"cropland": 0, "orchard": 0, ...}, ...}}
```

### `data/dashboard/series/transitions.json`
Long-format transition table: `epoch_from`, `epoch_to`, `from_name`, `to_name`,
`area_ha`.

## Raster outputs (`data/processed/lulc/`)

| File | Bands | Description |
|---|---|---|
| `composite_{epoch}_{season}.tif` | 7 | ndvi, ndwi, mndwi, ndbi, bsi, gcvi, valid_fraction; 30 m, EPSG:32645 |
| `class_{epoch}.tif` | 1 | Class codes 1–6, 0 = no data |
| `worldcover_2021.npy` | – | WorldCover mapped to project classes on the analysis grid |

## Tabular outputs (`data/processed/`)

### `climate/upazila_climate.parquet`
One row per upazila-year (1984–2025), 40+ columns: rainfall by season, heat metrics,
SPI/SPEI, onset, dry spells, anomalies and baseline means.

### `climate/climate_trends.csv`
One row per upazila: Sen's slope and p-value for each indicator.

### `lulc/upazila_lulc.parquet`
Long format: `epoch`, `upazila`, `district`, `class`, `area_ha`.

### `lulc/transitions.parquet`
Long format: `epoch_from`, `epoch_to`, `from`, `to`, `pixels`, `area_ha`, names.

### `aoi/`
`aoi.parquet`, `districts.parquet`, `upazilas.parquet`, `grid_1km.parquet`,
`aoi_summary.json`.

## Class codes

| Code | Key | Label |
|---|---|---|
| 1 | cropland | Annual cropland (rice / other) |
| 2 | orchard | Orchard / tree cover |
| 3 | built | Built-up |
| 4 | water | Water body |
| 5 | wetland | Wetland / seasonal water |
| 6 | bare | Bare / fallow |
