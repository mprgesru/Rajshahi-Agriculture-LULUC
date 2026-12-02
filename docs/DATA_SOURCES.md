# Data sources

All inputs are free and were accessed without credentials. Access dates: December 2026.

| Dataset | Provider | Access | Resolution | Period | Licence / terms |
|---|---|---|---|---|---|
| Administrative boundaries (adm0–adm3) | OCHA / BBS via HDX, `cod-ab-bgd` | https://data.humdata.org/dataset/cod-ab-bgd | Vector | 2024 vintage | CC-BY-IGO |
| CHIRPS v2.0 monthly precipitation | UCSB Climate Hazards Center, mirrored by Scigantic on S3 | `s3://scigantic-chc-climate/chirps-v2.0/monthly/cogs/` | 0.05° | 1981–2025 | Public domain (CHC) |
| ERA5-Land daily Tmax / Tmin | ECMWF via Open-Meteo archive API | https://archive-api.open-meteo.com/v1/archive | 0.1° | 1984–2025 | Copernicus licence; Open-Meteo non-commercial terms |
| Landsat C2 Level-2 SR | USGS via Microsoft Planetary Computer STAC | https://planetarycomputer.microsoft.com/api/stac/v1 | 30 m | 1987–2025 | Public domain (USGS) |
| ESA WorldCover 2021 | ESA via Planetary Computer | collection `esa-worldcover` | 10 m | 2021 | CC-BY-4.0 |
| OpenStreetMap basemap | OSM contributors | https://tile.openstreetmap.org | 256 px tiles | live | ODbL |

## Notes and substitutions

- **CHIRPS daily** was attempted through the NOAA CoastWatch ERDDAP mirror, but that
  copy of the dataset has large gaps in the 1980s–1990s. The monthly S3 mirror is
  complete and is used for all rainfall statistics.
- **ERA5-Land via Open-Meteo** throttles multi-decade requests. The pipeline fetches
  six spatially spread anchor points and assigns each upazila to the nearest available
  anchor. If an anchor is throttled, the nearest successful anchor is used and the
  fallback is logged.
- **NASA POWER** was evaluated as a temperature source but shows a step discontinuity
  in Tmax around the late 1990s/2000s for this region (mean Tmax differs by ~5 °C
  between the 1980s and 2020s), so it is not used for heat or SPEI.
- **BWDB / BMDA / BMD / SRDI** records are not yet integrated; they require data
  requests. Their absence is recorded in the methods rather than silently proxied.

## Citation requirements

- Funk, C. et al. (2015). The climate hazards infrared precipitation with stations — a
  new environmental record for monitoring extremes. *Scientific Data* 2, 150066.
- Muñoz-Sabater, J. et al. (2021). ERA5-Land: a state-of-the-art global reanalysis
  dataset for land applications. *Earth System Science Data* 13, 4349–4383.
- Gorelick, N. et al. (2017). Google Earth Engine: planetary-scale geospatial analysis.
  *Remote Sensing of Environment* 202, 18–27 (methodological reference for Landsat C2).
- Zanaga, D. et al. (2022). ESA WorldCover 10 m 2021 v200.
