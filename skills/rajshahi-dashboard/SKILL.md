---
name: rajshahi-dashboard
description: Build the Rajshahi agricultural land-transformation dashboard end to end from open, keyless data — boundaries, climate indices, Landsat land cover, annual change timing, terrain and population context, the static dashboard and the hub site.
version: 1.0.0
author: Md Masud Parves Rana
license: MIT
platforms: [linux, macos]
metadata:
  hermes:
    tags: [agriculture, land-cover, climate, dashboard, bangladesh, plotly, d3]
    category: research
    requires_toolsets: [terminal]
---

# Rajshahi Agricultural Land Transformation Dashboard

A reusable, end-to-end workflow that rebuilds the dashboard from open data. It is
designed for the Greater Rajshahi study area but works for any district set by
editing `conf/study_area.yml`.

## When to use

- Rebuilding the Rajshahi dashboard after a data or method change.
- Applying the same pipeline to another set of districts in Bangladesh.
- Producing a static dashboard and hub folder for publishing.

## Inputs

| File | Purpose |
|---|---|
| `conf/study_area.yml` | districts, CRS, grid size, display names |
| `conf/epochs.yml` | epoch years, seasonal windows, cloud thresholds |
| `conf/classes.yml` | class schema, colours, definitions |

## Commands

From the repository root:

```bash
# 1. environment (once)
make env

# 2. full rebuild: boundaries → climate → land cover → change timing → context
python skills/rajshahi-dashboard/scripts/run.py --all

# 3. dashboard only (uses existing artifacts)
python skills/rajshahi-dashboard/scripts/run.py --app

# 4. app + hub folder + local preview
python skills/rajshahi-dashboard/scripts/run.py --app --site --serve
```

Individual stages are also available: `--only aoi,climate,land,annual,context`.

## Outputs

- `data/dashboard/` — the JSON, GeoJSON and PNG artifacts the app reads.
- `apps/rajshahi/` — the static dashboard (data, tiles, vendored libraries).
- `site/` — the hub with the new dashboard card and the legacy edition.

## Requirements

- Python 3.12, ~3 GB RAM headroom, ~10 GB disk.
- No API keys: CHIRPS, ERA5-Land, Landsat, WorldCover, Copernicus DEM and
  WorldPop are all accessed anonymously.
- See `requirements.txt` for the dependency list.

## Caveats

- Land-cover classification is provisional until validated with a stratified
  visual-interpretation sample.
- Change timing is a screening product: path seams and late-series artefacts
  remain.
- Climate grids are aggregated to upazilas; no pixel-level climate claims.

## Reuse for another area

1. Edit `conf/study_area.yml` (district names must match the COD/BBS spellings).
2. Adjust `conf/epochs.yml` if the Landsat archive differs.
3. Run the pipeline; the dashboard and hub are regenerated with the new area.
