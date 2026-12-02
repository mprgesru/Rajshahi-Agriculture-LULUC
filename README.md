# Greater Rajshahi Agricultural Land Transformation Observatory

A reproducible, secondary-data pipeline and static dashboard for tracking agricultural
land-cover change, climate variability and water stress across the Greater Rajshahi
region of Bangladesh (Rajshahi, Chapai Nawabganj and Naogaon districts).

**Live outputs** are generated from open data with no credentials:

- Landsat 4/5/7/8/9 Collection 2 surface reflectance (1987–2025)
- CHIRPS v2.0 monthly rainfall (1981–2025)
- ERA5-Land daily temperature at six anchor points (1984–2025)
- ESA WorldCover 2021 (class priors)
- OCHA COD administrative boundaries (BBS)
- A bundled OSM raster tile extract for the study area (z6–10), so the basemap
  does not depend on external tile servers

## What is here

```
conf/                 study area, epochs, class schema
src/rj/               pipeline modules
  aoi.py              boundaries, upazila layer, 1 km grid
  climate.py          rainfall, SPI/SPEI, heat, dry spells, monsoon onset, trends
  landsat.py          multi-season composites, classification, transitions
  geoio.py            GDAL-free vector I/O helpers
  config.py           paths and manifests
index.html            dashboard shell
app.js                dashboard logic (MapLibre + Plotly)
styles.css            dashboard styling
assets/vendor/        MapLibre GL and Plotly (vendored, no CDN at runtime)
data/                 generated artifacts (not committed)
docs/                 data sources, methods, data dictionary
```

## Reproduce

```bash
make env        # Python 3.12 environment (uv)
make aoi        # boundaries + 1 km grid
make climate    # CHIRPS + ERA5-Land + indices  (~10 min)
make land       # Landsat composites + classification (~40 min, ~3 GB disk)
make serve      # http://localhost:8000
```

For a server-free copy, `python scripts/build_standalone.py` writes
`Rajshahi-Dashboard.html` (self-contained: data, charts, classified maps and a
1.2 MB local OSM tile extract for the study area). It opens by double-click and
works without any network access.

Requires ~5 GB RAM headroom and ~10 GB disk. The Landsat stage is tile-wise and
memory-bounded.

## Dashboard

Five views: Overview, Land change, Climate & water, Upazila profiles, Methods & data.
All statistics are precomputed; the browser only renders. MapLibre GL renders the
choropleth and epoch imagery; Plotly renders the charts.

## Evidence status — read before citing

| Component | Status |
|---|---|
| Boundaries, rainfall, temperature, SPI/SPEI, heat, dry spells | **Operational**, standard methods, documented uncertainty |
| Land-cover classification | **Provisional**: WorldCover-trained model; no field/visual reference sample yet |
| Transition matrices | **Provisional**, inherits classification uncertainty |
| Household food security | **Not measured** — requires primary survey (Track B) |

The dashboard deliberately separates these tiers and labels the provisional layers.

## Licence

Code: MIT. Derived data: CC-BY-4.0. Source datasets retain their own licences — see
`docs/DATA_SOURCES.md`.
