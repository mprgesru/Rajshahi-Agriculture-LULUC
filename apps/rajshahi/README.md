# Rajshahi Agricultural Land Transformation Dashboard (v2)

A modular, bilingual dashboard built on the pipeline outputs in `data/dashboard/`.
It is intentionally **standalone and build-free**: plain HTML, CSS and ES modules,
with D3, Plotly and MapLibre vendored locally.

## Run locally

```bash
python scripts/build_app.py     # copies data, tiles and libraries
python -m http.server 8000      # from the repository root
# open http://localhost:8000/apps/rajshahi/
```

## Structure

```
index.html        shell and view containers
styles.css        design system, print styles
src/i18n.js       English / Bangla strings
src/state.js      shared state (upazila, year, language, detail level)
src/data.js       loads and joins the pipeline artifacts
src/charts.js     Plotly charts + D3 slope, Sankey, cumulative
src/maps.js       MapLibre choropleth with local tiles
src/views.js      six view renderers
src/main.js       boot, tabs, toggles
data/             generated: copy of data/dashboard (gitignored)
tiles/            generated: local OSM extract (gitignored)
vendor/           generated: d3, d3-sankey, plotly, maplibre (gitignored)
```

## Features

- Eight views: Overview, Land change, Change timing, Climate & water, District profile, Upazila profile, Drivers, Methods
- Bangla / English toggle
- Linked upazila selection across map, scatter and table
- Click-to-select year on the cumulative conversion chart
- Terrain and population drivers (Copernicus DEM, WorldPop)
- Summary paragraph at the foot of every view except Overview
- Printable upazila brief (print CSS)
- CSV downloads generated from the same loaded files

## Publishing to the hub (later)

Copy this folder to `site/rajshahi-v2/`, add an entry to `site/dashboards.js`, and
rebuild with `python scripts/build_site.py`. The hub is additive: the existing
Rajshahi card stays in place.
