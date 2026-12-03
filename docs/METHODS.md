# Methods

This note documents what the pipeline actually computes, the parameter choices, and
where the evidence is weak. It is written so that the dashboard can be defended in
review without overstating what secondary data can support.

## 1. Study area

Greater Rajshahi is defined as the union of Rajshahi, Chapai Nawabganj and Naogaon
districts (OCHA COD adm2), giving 25 sub-district units (24 upazilas plus Rajshahi
City Corporation) and ~7,550 km². Analysis CRS is UTM 45N (EPSG:32645); web layers are
WGS84. A 1 km grid (7,671 cells) is used for spatial aggregation and hotspot work; it
is not itself a reporting unit.

## 2. Landsat composites

- **Sensor / product:** Landsat 4/5 TM, 7 ETM+, 8/9 OLI, Collection 2 Level-2 surface
  reflectance. Scenes are queried from the Microsoft Planetary Computer STAC API.
- **Epochs:** 1987/88, 1994/95, 2004/05, 2014/15, 2024/25. The first epoch is 1987/88,
  not 1984/85: STAC search returns no Collection 2 scenes for this path/row before
  December 1987. This is documented rather than back-filled.
- **Seasons:** dry (1 Jan – 30 Apr) and monsoon (1 Sep – 31 Oct). These bracket the
  boro and aman seasons and maximise the contrast between irrigated annual cropland
  and permanent water.
- **Scene selection:** cloud cover < 70 %, up to four scenes per calendar month and
  up to 12–16 per epoch-season, chosen by lowest cloud cover and restricted to scenes
  whose footprint contains the study-area centre. This prevents a very clear scene from an adjacent path being selected when
  it covers only a corner of the AOI.
- **Cloud mask:** QA_PIXEL bits 1–4 (dilated cloud, cirrus, cloud, cloud shadow) plus
  the fill bit. Masked pixels are excluded from the median.
- **Indices:** NDVI, NDWI (McFeeters), MNDWI, NDBI, BSI, GCVI. Reflectance is scaled
  as `DN × 2.75e-5 − 0.2`.
- **Compositing:** per-pixel median over the selected scenes, computed in 3 × 3 tiles
  to keep peak memory below ~1 GB. The seventh band stores the **number** of clear
  observations. A pixel is classified only where at least **two** scenes are
  cloud-free in both seasons, which fills the full study area without accepting
  single, potentially hazy observations.

## 3. Classification

The classification is **provisional** and is labelled as such everywhere.

- **Labels:** ESA WorldCover 2021, reprojected to the 30 m analysis grid and mapped to
  six project classes (cropland, orchard/tree, built, water, wetland, bare).
- **Features:** the 12 index bands from the 2025 dry and monsoon composites.
- **Model:** LightGBM multiclass (300 trees, 63 leaves, learning rate 0.07), trained on
  a stratified sample of 30,000 pixels (75/25 split), applied to every epoch.
- **Agreement:** measured against WorldCover on held-out pixels (68.1 % in the current
  run). This is *cross-product agreement*, not accuracy against ground truth, because
  WorldCover is also the label source.
- **Coverage:** with the dense stacks, 1987/88 dry-season coverage reaches 100 % of
  pixels with at least two clear observations. Coverage still differs slightly by
  epoch; transitions use each epoch pair's valid overlap, and composition is reported
  as a share of mapped area.
- **Post-processing:** none beyond the model output. No temporal smoothing, no minimum
  mapping unit, no manual edits.
- **Baseline for change:** 1994/95, the first epoch with at least 40 % coverage.
  1987/88 is retained as context but its coverage and class balance are weaker.

### Why this is not yet a validated land-cover map

WorldCover is a single-date (2021) product with its own errors, and it does not
distinguish mango from other tree cover or aquaculture ponds from natural water. The
historical epochs have no independent reference sample. The planned upgrade is a
stratified visual-interpretation sample (~400 points per epoch in Collect Earth
Online, two interpreters, 10 % overlap) and an Olofsson area-adjusted estimator with
95 % confidence intervals. Until that exists, transition areas are modelled signals.

## 4. Climate indicators

- **Rainfall:** CHIRPS v2.0 monthly, 0.05°, 1981–2025. Region series are the unweighted
  mean of the 22 × 23 CHIRPS cells covering the AOI; upazila series are area-weighted
  zonal means using an all-touched rasterisation of upazila polygons.
- **Temperature and ET₀:** ERA5-Land daily at six anchor points (k-means on upazila
  centroids), each upazila assigned to the nearest available anchor. ET₀ is computed
  with the Hargreaves equation (FAO-56), using extraterrestrial radiation from latitude
  and day of year.
- **SPI:** zero-inflated gamma fitted separately for each calendar month at 3-, 6- and
  12-month accumulation windows, transformed to standard normal scores. Forty-five
  years give 45 samples per month; estimates at the tails are therefore noisy.
- **SPEI:** non-parametric (Gringorten plotting positions) on the monthly water balance
  `P − ET₀`, at 3- and 6-month windows, computed per upazila.
- **Monsoon onset:** first day after 15 May with a 5-day rainfall total ≥ 20 mm whose
  following 15 days deliver ≥ 30 mm. Withdrawal: last 5-day total ≥ 10 mm before
  15 November. This is a simplified rule, not the official BMD definition.
- **Dry spells:** maximum consecutive days with rainfall < 1 mm within June–September,
  and the count of spells reaching 7 days.
- **Heat:** days with Tmax ≥ 35, 36 and 38 °C; longest run of consecutive days ≥ 36 °C.
- **Trends:** Mann–Kendall with the Hamed–Rao autocorrelation correction, Sen's slope.
  Reported with p-values; no trend is claimed where p ≥ 0.05.

## 5. Aggregation and scale

Climate grids (0.05°–0.1°) are aggregated to upazilas; 30 m land cover is aggregated to
upazilas and to the 1 km grid. The mismatch between a ~5 km rainfall cell and a 30 m
pixel is explicit: no pixel-level climate attribution is made, and the dashboard
reports climate at upazila level only.

## 5b. Annual change detection (1988–2023)

A second product answers *when* change happened, rather than *what* each pixel was.

- One dry-season composite per year at **60 m** (Jan–Apr, up to eight scenes, median
  of NDVI, NDWI, MNDWI and NDBI, plus a clear-observation count). The series stops at
  2023 because the 2024–25 composites show a sensor/processing step that would be
  misattributed to a break year.
- Per pixel with at least 20 valid years, the NDVI series is smoothed with a 3-year
  median and every candidate break from 1993 to 2023 is tested with at least five
  years on each side.
- The break with the largest absolute change in mean NDVI is retained if
  |ΔNDVI| ≥ 0.12, after removing each year's regional median (sensor-step
  normalisation). Type is assigned from concurrent changes: MNDWI gain > 0.06 →
  water gain; NDBI gain > 0.05 → built-up gain; otherwise positive ΔNDVI →
  vegetation gain, negative → vegetation loss.
- Outputs: change year (1988–2025), change type, magnitude, annual converted area by
  type, and per-upazila share changed.

This is a single-break detector, so a pixel that changes twice is dated at its
dominant break. It is a screening product for targeting validation and for policy
narrative, not a substitute for the reference sample.

## 6. What the design cannot do

- It cannot identify causal effects of climate on land-use decisions. Conversion is
  compared with climate, terrain and (later) prices and market access; the language is
  associational.
- It cannot measure household food security. That requires the primary survey
  (Track B); the dashboard reserves the space but does not fabricate proxies beyond
  land-use and climate exposure.
- It cannot separate mango orchard from homestead tree cover reliably at 30 m without
  the reference sample.
- It cannot resolve ponds smaller than roughly 0.1 ha, the 30 m pixel limit.

## 7. Reproducibility

Each stage writes a manifest with source URLs and parameters. The pipeline is
idempotent: cached raw downloads and composites are reused. `make all` rebuilds
everything from scratch; individual stages can be rerun independently.
