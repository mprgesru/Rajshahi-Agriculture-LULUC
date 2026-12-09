# Rajshahi Agricultural Land Transformation Dashboard

A reproducible, open-data pipeline and bilingual dashboard tracking agricultural
land-cover change, climate variability and water stress across **Greater Rajshahi**
(Rajshahi, Chapai Nawabganj and Naogaon districts, Bangladesh), 1987–2025.

**Live (behind Cloudflare Access + hub password):**

- Hub — <https://dashboard.mprgesru.com>
- Dashboard — <https://dashboard.mprgesru.com/land-transformation/>
- Legacy standalone edition — <https://dashboard.mprgesru.com/rajshahi/>

The app has eight views, English and Bangla interfaces, district and upazila
profiles, printable briefs, and is built with **D3 + Plotly + MapLibre** on a
static, build-free stack.

---

## What the analysis shows

### Land-cover change, 1987/88 → 2024/25

| Class | 1987/88 | 2024/25 |
|---|---|---|
| Annual cropland | 57.1% | 68.9% |
| Orchard / tree | 20.7% | 26.2% |
| Water body | 8.0% | 3.3% |
| Bare / fallow | 9.4% | 0.3% |

All five epochs now cover **100% of the study area** (755,192 ha). The model
agreement with ESA WorldCover is **69.7%**.

> **Read this as provisional.** The direction of cropland change is
> classifier-dependent: the dense 1987/88 composite maps more cropland than the
> earlier sparse version, and orchard and homestead trees remain hard to separate
> in historical imagery. The dashboard uses neutral wording and flags the
> uncertainty on every land-cover view. The reference-sample validation is the
> next planned step.

### Change timing, 1988–2023

- **35.0%** of the area (264,505 ha) shows a detectable break in annual NDVI.
- Median change year: **2010**.
- Vegetation gain **100,474 ha**, vegetation loss **134,305 ha**,
  water gain **18,723 ha**, built-up gain **11,003 ha**.

Linear seams along Landsat path boundaries and the final candidate years remain
artefacts; the map is a screening product, not a validated transition date.

### Climate

- Mean annual rainfall **1,519 mm**, 73% in the monsoon.
- Mean **34 heat days** ≥35 °C per year; longest monsoon dry spell **5 days**
  (conservative: ERA5-Land precipitation is smoothed).
- **No statistically significant trend** in annual rainfall (−34.4 mm/decade,
  p = 0.18) or heat days (−1.0 day/decade, p = 0.60).

---

## Which districts are more or less affected

| District | Area (km²) | Population 2020 | Density /km² | Cropland | Orchard | Lowland (<15 m) | Detectable change | Rain (mm) | Heat days |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Chapai Nawabganj** | 1,689 | 1,872,273 | 1,109 | 56.8% | 35.0% | 7.5% | **50.5%** | 1,493 | 31 |
| **Rajshahi** | 2,422 | 2,908,811 | 1,201 | 62.1% | 31.0% | 30.8% | 34.7% | 1,528 | 32 |
| **Naogaon** | 3,439 | 2,772,995 | 806 | 79.7% | 18.5% | 26.7% | **27.7%** | 1,614 | 28 |

**Chapai Nawabganj is the transformation frontier** — highest orchard share,
highest detectable change, lowest lowland share. **Naogaon is the most stable
cropland core**, with the highest cropland share and lowest change. **Rajshahi
sits between the two**, but holds the largest lowland area, which matters for
water management.

### Upazila extremes

- **Most changed:** Bholahat (82.2%), Shibganj (68.9%), Bagha (66.8%),
  Charghat (54.9%), Tanore (47.2%).
- **Least changed:** Badalgachhi (13.2%), Porsha (14.0%), Godagari (15.5%),
  Niamatpur (16.2%), Sapahar (22.2%).

### Environmental conditions

- **Wettest:** Dhamoirhat (1,788 mm) · **driest:** Bholahat (1,412 mm).
- **Hottest:** Chapai Nawabganj Sadar (33 heat days) · **coolest:** Badalgachhi (27).
- Lowland share is concentrated in Rajshahi (30.8%) and Naogaon (26.7%);
  Chapai is largely Barind highland (7.5%).

---

## Which variables matter

Exploratory correlations across 26 upazilas (Pearson r):

| Variable | Orchard gain | Pond gain | Overall change |
|---|---:|---:|---:|
| Mean elevation | **−0.42** | −0.11 | −0.14 |
| Population density | **+0.31** | −0.17 | −0.08 |
| Heat days ≥35 °C | **+0.31** | +0.14 | +0.24 |
| Annual rainfall | −0.13 | +0.16 | −0.31 |
| Lowland share | +0.15 | **+0.01** | 0.00 |
| Distance to district town | −0.19 | +0.01 | −0.02 |

- **Orchard expansion** is most associated with **low elevation, high population
  density and heat exposure** — not with rainfall.
- **Pond expansion is not explained by lowland share** at upazila scale
  (r = 0.01). The waterlogging hypothesis is not supported by this evidence;
  market access, tenure and profitability data are needed before drawing a
  conclusion.
- **Climate trends are not significant**, and cross-sectional climate
  associations are weak. Climate should not be treated as the sole driver.

---

## What decisions the analysis can inform

1. **Target validation and extension work** in Bholahat, Shibganj and Bagha,
   where detectable change is highest, and in Chapai Nawabganj generally.
2. **Water management** in the lowland belts of Rajshahi and Naogaon, where
   lowland share is 27–31% and pond/water transitions are concentrated.
3. **Orchard suitability and diversification advice** on low-elevation,
   densely populated land, where orchard gain is strongest.
4. **Do not attribute change to climate alone.** Price, market access and tenure
   data are missing and must be collected before policy conclusions.
5. **Invest in the reference sample** (stratified visual interpretation) to turn
   the provisional land-cover signal into a validated change product.

---

## Repository layout

```
conf/                     study area, epochs, class schema
src/rj/                   pipeline: aoi, climate, landsat, annual, context
apps/rajshahi/            new dashboard (D3 + Plotly, bilingual)
app.js, index.html, ...   legacy observatory (kept untouched at root)
site/                     dashboard hub source (cards, login page)
skills/rajshahi-dashboard/ reusable end-to-end skill
scripts/                  build helpers (app, site, tiles, standalone)
docs/                     methods, sources, data dictionary, supplementary info
data/dashboard/           small JSON/GeoJSON/PNG artifacts (committed)
data/processed/           rasters (gitignored, regenerable)
```

---

## Run the pipeline

Requires Python 3.12 and ~3 GB RAM headroom. No API keys.

```bash
make env                 # create .venv and install requirements
make aoi                 # boundaries, upazilas, 1 km grid
make climate             # CHIRPS + ERA5-Land indices
make land                # Landsat composites, classification, transitions
make annual              # annual change detection (change year/type)
make context             # Copernicus DEM + WorldPop
```

## Run / rebuild the dashboard

```bash
python scripts/build_app.py       # copy data, tiles and libs into apps/rajshahi
python -m http.server 8000        # from the repo root
# open http://localhost:8000/apps/rajshahi/
```

`make site` assembles the hub (legacy + new app) into `site/` for publishing.

## Use the reusable skill

```bash
python skills/rajshahi-dashboard/scripts/run.py --all
```

The skill reads `conf/study_area.yml`, so another district set can reuse the same
pipeline by editing that file. See `skills/rajshahi-dashboard/SKILL.md`.

---

## Dependencies

Python only — no Node or bundler.

- `requirements.txt` — direct dependencies with versions
- `requirements-lock.txt` — full environment freeze

## Data policy

- Raw and intermediate rasters (`data/raw`, `data/processed`) are **not**
  committed; they are regenerated by the pipeline.
- `data/dashboard/` (12 MB) **is** committed so the app runs without a rebuild.
- The legacy build `Rajshahi-Dashboard.html` (17.8 MB) is kept intentionally
  because the hub still serves it.

## AI usage

AI tools were used for debugging, geospatial workflow explanations, chart
iteration, alternative analysis ideas and layout structure. The data were not
AI-generated, and every output was checked against the underlying artifacts.
Details: [`docs/AI_USAGE.md`](docs/AI_USAGE.md).

## Documentation

- [`docs/Supplementary Dashboard Info.md`](docs/Supplementary%20Dashboard%20Info.md)
- [`docs/METHODS.md`](docs/METHODS.md)
- [`docs/DATA_SOURCES.md`](docs/DATA_SOURCES.md)
- [`docs/DATA_DICTIONARY.md`](docs/DATA_DICTIONARY.md)

## Licence and contact

Code: MIT (`LICENSE`). Derived data: CC-BY-4.0.
Contact: Dr Md Masud Parves Rana · mprges@ru.ac.bd
