# AI usage

This project used AI assistants (large language models) as engineering and
writing support. The scientific data, methods and interpretations remain the
author's responsibility.

## Where AI helped

| Area | Examples |
|---|---|
| **Debugging Python errors** | GDAL/DuckDB driver conflict in `pyogrio`; rasterio window shape mismatches; LightGBM prediction indexing; JSON serialisation of GeoDataFrame geometry; Planet STAC signing |
| **Explaining geospatial workflows** | STAC search and cloud masking, median/medoid compositing, zonal statistics, SPI/SPEI construction, NDVI breakpoint detection, HAND/lowland logic |
| **Improving visualisations** | D3 slope and Sankey layout, Plotly axis and legend corrections, log colour scales for the transition matrix, chart sizing and label collisions |
| **Generating alternative analytical ideas** | Adding Copernicus DEM and WorldPop context; change-timing design; district aggregation; driver scatter analysis |
| **Improving dashboard layout structure** | Information architecture, linked selection, bilingual toggle, fixed footer, printable upazila brief, summary paragraphs |

## Where AI was not used

- No data were generated, synthesised or imputed by AI.
- No result was invented: every number in the README and supplementary document
  is read from `data/dashboard/` or produced by the pipeline in `src/rj/`.
- No citation was fabricated; sources are listed with URLs in
  `docs/DATA_SOURCES.md`.

## Verification

- All pipeline stages were run end to end on the study area.
- The dashboard was tested in a headless browser (tabs, filters, language
  toggle, district switching, print view) with no console errors.
- Numerical statements were cross-checked against the artifacts before writing.

## Disclosure

AI assistance is documented here for transparency, in line with the project's
commitment to reproducible and auditable research. Errors that remain are the
author's.
