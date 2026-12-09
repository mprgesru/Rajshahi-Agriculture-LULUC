# Supplementary Dashboard Information

Companion document to the **Rajshahi Agricultural Land Transformation Dashboard**
(Greater Rajshahi, Bangladesh; 1987–2025).

---

## 1. Project overview

**Purpose.** Make the evidence on agricultural land transformation, climate
variability and water stress in Greater Rajshahi visible, comparable and usable
by researchers, extension services and local decision-makers.

**Study area.** The union of Rajshahi, Chapai Nawabganj and Naogaon districts:
7,549.8 km², 26 administrative units (25 upazilas plus Rajshahi City
Corporation), ~7.55 million people (WorldPop 2020).

**Design.** A secondary-data pipeline feeds a static, bilingual dashboard. The
analysis is comparative — across districts, upazilas and time — and explicitly
associational. It does not claim causal effects.

**What it adds.** Three things that were missing from earlier Rajshahi land-use
studies: (i) a complete-area, multi-season land-cover record; (ii) annual change
timing rather than only epoch snapshots; and (iii) terrain, population and
accessibility context to test water- and demand-related explanations.

**What it does not do.** It does not measure household food security, farm
profitability, land tenure or market access directly. Those require primary data.

---

## 2. Dataset description

| Dataset | Source (keyless) | Resolution / period | Use |
|---|---|---|---|
| Administrative boundaries | OCHA COD / BBS via HDX | District, upazila; 2024 | Units of analysis |
| Landsat 4/5/7/8/9 C2 L2 | USGS via Microsoft Planetary Computer | 30 m; 1987–2025 | Land-cover classification |
| ESA WorldCover 2021 | ESA via Planetary Computer | 10 m; 2021 | Training labels |
| CHIRPS v2.0 | UCSB CHC (S3 mirror) | 0.05°; 1981–2025 | Rainfall, SPI |
| ERA5-Land | ECMWF via Open-Meteo | 0.1°; 1984–2025 | Temperature, ET₀ |
| Copernicus DEM GLO-30 | ESA via Planetary Computer | 30 m; 2021 | Elevation, slope, lowland |
| WorldPop constrained | WorldPop | 100 m; 2020 | Population, density |
| OSM raster tiles | OpenStreetMap | z6–10, bundled | Basemap (offline) |
| OSM places / district towns | OpenStreetMap | Vector | Accessibility proxy |

**Land-cover classes (8):** annual cropland, mango orchard, other perennial,
aquaculture pond, wetland/river, built-up, fallow/bare, winter vegetables.
The published app reports six aggregated classes for stability.

**Epochs:** 1987/88, 1994/95, 2004/05, 2014/15, 2024/25, built from dry-season
(Jan–Apr) and monsoon (Sep–Oct) median composites with at least two clear
observations per pixel.

**Change timing:** one dry-season composite per year, 1988–2023, at 60 m;
single-break NDVI trajectory detection after removing each year's regional median.

**Climate indices:** seasonal rainfall, SPI-3/6/12, non-parametric SPEI-3/6,
monsoon onset, dry spells, heat days, Mann–Kendall/Sen trends with Hamed–Rao
correction.

**Terrain / population context:** elevation, slope, lowland share (<15 m and
<10 m), population and density per upazila.

All datasets are free and require no credentials. See `docs/DATA_SOURCES.md`
and `docs/METHODS.md` for the full provenance and parameter record.

---

## 3. Dashboard explanation

The dashboard is a static application: D3 for bespoke charts, Plotly for
analytical charts, MapLibre for maps, and a fixed bottom bar with authorship and
contact. All statistics are precomputed; the browser only renders.

### Views

| View | Content | Main interactions |
|---|---|---|
| **Overview** | Four KPIs, choropleth map, composition, rainfall/drought chart, interpretation list | Metric selector; map click opens an upazila |
| **Land change** | Epoch map, composition, D3 Sankey of transitions, log-scale matrix | Epoch buttons |
| **Change timing** | Change-year or change-type map, cumulative conversion curve, type donut | Click the curve to move the year marker |
| **Climate & water** | SPI heatmap (3/6/12), seasonal rainfall, heat/dry spells, exposure scatter | SPI toggle; scatter click opens a profile |
| **District profile** | District cards, composition by district, rainfall history, upazila table | District buttons; clickable bars; table rows |
| **Upazila profile** | Three profile cards, rainfall history, land-cover change, full table | Selector; table rows; printable brief |
| **Drivers & context** | Lowland vs pond gain, density vs orchard gain, rankings | Scatter click opens a profile |
| **Data and methods** | Sources, reading guidance, downloads, provenance | CSV downloads |

### Language and modes

- **English / বাংলা** toggle translates labels, narratives and district names.
- Every view except Overview ends with a short summary paragraph generated from
  the current numbers.

### Printing

The upazila brief uses dedicated print CSS: only the brief (cards, charts, note,
summary) is printed. The fixed footer and navigation are hidden.

### Downloads

Three CSV files are generated in the browser from the same data the charts use:
upazila indicators, land-cover area by epoch, and annual change by type.

---

## 4. Analytical interpretation

### Patterns and trends

- The model maps cropland at 57% in 1987/88 and 69% in 2024/25, orchard at 21%
  and 26%, and water at 8% and 3.3%. The direction is classifier-dependent and
  provisional; the app labels it as such.
- **35% of the area** (264,505 ha) shows a detectable NDVI break, with a median
  year of **2010**. Vegetation gain (100,474 ha) and loss (134,305 ha) are both
  large, consistent with two-way conversion rather than one-way abandonment.
- Neither annual rainfall nor heat days shows a statistically significant trend
  (p = 0.18 and 0.60).

### Geography of change

- **Chapai Nawabganj** is the frontier: 50.5% detectable change, 35% orchard,
  only 7.5% lowland.
- **Naogaon** is the stable cropland core: 79.7% cropland, 27.7% change.
- **Rajshahi** is intermediate but holds the largest lowland share (30.8%).
- Upazila hotspots: Bholahat (82%), Shibganj (69%), Bagha (67%), Charghat (55%),
  Tanore (47%). Coldspots: Badalgachhi (13%), Porsha (14%), Godagari (15.5%),
  Niamatpur (16%), Sapahar (22%).

### Environmental conditions

- Rainfall ranges from 1,412 mm (Bholahat) to 1,788 mm (Dhamoirhat).
- Heat exposure ranges from 27 (Badalgachhi) to 33 days (Chapai Sadar).
- Lowland is concentrated in Rajshahi and Naogaon, not in Chapai.

### Variable importance (exploratory, n = 26)

- **Orchard gain:** elevation −0.42, population density +0.31, heat +0.31.
- **Pond gain:** lowland share +0.01, density −0.17, rainfall +0.16. The
  waterlogging hypothesis is **not supported** at this scale.
- **Overall change:** rainfall −0.31, heat +0.24, elevation −0.14; all weak.
- Market access is only a straight-line proxy and shows weak associations.
- Conclusion: terrain and population pressure matter more than climate for
  orchard expansion; pond expansion needs market, tenure and profitability data.

### Implications

1. Prioritise validation in Chapai Nawabganj (Bholahat, Shibganj, Bagha).
2. Target water management in the lowland belts of Rajshahi and Naogaon.
3. Frame orchard advice around low-elevation, high-density areas.
4. Do not use climate alone as the explanation for land change.
5. Invest in the stratified reference sample and in price/market data.

### Limitations

- Provisional land-cover classification; mango vs homestead-tree confusion.
- Change timing has path seams and late-series artefacts.
- Climate grids (0.05–0.1°) are aggregated to upazilas; no pixel-level claims.
- Cross-sectional associations with 26 units are weak and not causal.
- No household food-security, income or tenure data.

---

## 5. AI usage documentation

AI tools (large language models) assisted the project in the following areas:

- **Debugging Python errors** — GDAL/DuckDB driver conflicts, rasterio window
  mismatches, Ecdf/JSON serialisation, LightGBM prediction indexing.
- **Explaining geospatial workflows** — STAC queries, cloud masking, median
  compositing, zonal statistics, SPI/SPEI construction, breakpoint detection.
- **Improving visualisations** — D3 slope and Sankey layout, Plotly axis and
  legend corrections, colour scales, mobile and print layouts.
- **Generating alternative analytical ideas** — terrain and population drivers,
  change-timing design, district-level aggregation.
- **Improving dashboard layout structure** — information architecture, linked
  selection, bilingual toggles, fixed footer, printable brief.

**What AI did not do:** generate, invent or substitute data. Every figure derives
from the artifacts in `data/dashboard/` or the pipeline outputs. Numerical claims
in this document were cross-checked against those artifacts. All code is
committed and reproducible, and the limitations above are stated deliberately.

---

*Contact: Dr Md Masud Parves Rana · mprges@ru.ac.bd*
