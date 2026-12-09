/* Greater Rajshahi Agricultural Land Transformation Observatory
   Static dashboard: MapLibre GL + Plotly. No runtime analysis. */

const DATA = "data/dashboard/";
const CLASS_COLORS = {
  cropland: "#E8C547", orchard: "#2E7D32", built: "#B23A48",
  water: "#1E88E5", wetland: "#4FC3F7", bare: "#A1887F",
};
const CLASS_LABEL = {
  cropland: "Annual cropland", orchard: "Orchard / tree", built: "Built-up",
  water: "Water body", wetland: "Wetland", bare: "Bare / fallow",
};
const PLOT_CFG = { displayModeBar: false, responsive: true };
const FONT = { family: "Inter, DM Sans, system-ui, sans-serif", size: 11.5, color: "#3a5563" };

window.state = null;
const state = {
  upazilas: null, climate: null, lulc: null,
  monthly: null, annual: null, lulcArea: null, transitions: null, bounds: null,
  upazilaAnnual: null, changeYear: null, changeSummary: null, upazilaChange: null,
  maps: {}, selected: null, epoch: null, spi: "spi3", metric: "c1", timingMap: "year",
};

/* ------------------------------------------------------------------ utils */
const imgSrc = (p) => (window.__IMG__ && window.__IMG__[p]) || p;

const fmt = (v, d = 0) =>
  v === null || v === undefined || Number.isNaN(v) ? "–" :
  Number(v).toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d });

async function getJSON(path) {
  try {
    const r = await fetch(path, { cache: "no-cache" });
    if (!r.ok) return null;
    return await r.json();
  } catch (e) { return null; }
}

function hexToRgb(h) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rampColor(t, ramp) {
  t = Math.max(0, Math.min(1, t));
  const x = t * (ramp.length - 1);
  const i = Math.floor(x), f = x - i;
  const a = hexToRgb(ramp[i]), b = hexToRgb(ramp[Math.min(i + 1, ramp.length - 1)]);
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * f)},${Math.round(a[1] + (b[1] - a[1]) * f)},${Math.round(a[2] + (b[2] - a[2]) * f)})`;
}
const SEQ = ["#d3e8ec", "#a5cdd6", "#74b0bd", "#4493a3", "#227080", "#0f4f5c"];
const DIV = ["#8c2f39", "#c9622f", "#f2e8cf", "#9ec9d1", "#2c7f8f", "#12505f"];

const layout = (title = "", extra = {}) => ({
  margin: { l: 48, r: 16, t: title ? 34 : 10, b: 36 },
  title: title ? { text: title, font: { size: 12.5, color: "#0f2430" }, x: 0, xanchor: "left" } : undefined,
  font: FONT, paper_bgcolor: "rgba(0,0,0,0)", plot_bgcolor: "rgba(0,0,0,0)",
  hoverlabel: { bgcolor: "#0f2430", font: { color: "#fff", size: 11.5 } },
  ...extra,
});
const axis = (title = "", extra = {}) => ({
  title: title ? { text: title, font: { size: 11, color: "#6b8492" } } : undefined,
  gridcolor: "#eef3f5", zerolinecolor: "#dde7ec", tickfont: { size: 10.5 },
  ...extra,
});

/* ------------------------------------------------------------------- data */
async function load() {
  const [up, clim, lulc, monthly, annual, area, trans, bounds, ua] = await Promise.all([
    getJSON(DATA + "layers/upazilas.geojson"),
    getJSON(DATA + "layers/upazila_climate.geojson"),
    getJSON(DATA + "layers/upazila_lulc.geojson"),
    getJSON(DATA + "series/monthly_climate.json"),
    getJSON(DATA + "series/annual_climate.json"),
    getJSON(DATA + "series/lulc_area.json"),
    getJSON(DATA + "series/transitions.json"),
    getJSON(DATA + "lulc/bounds.json"),
    getJSON(DATA + "series/upazila_annual.json"),
  ]);
  const [chgSeries, chgBounds, chgSum, upChg] = await Promise.all([
    getJSON(DATA + "series/change_year.json"),
    getJSON(DATA + "annual/bounds.json"),
    getJSON(DATA + "annual_summary.json"),
    getJSON(DATA + "layers/upazila_change.geojson"),
  ]);
  Object.assign(state, {
    upazilas: up, climate: clim, lulc, monthly, annual,
    lulcArea: area, transitions: trans, bounds, upazilaAnnual: ua,
    changeSeries: chgSeries, annualBounds: chgBounds, changeSummary: chgSum, upazilaChange: upChg,
  });
}

function mergeUpazilaProps() {
  // join climate + lulc attributes onto the base geometry
  const base = JSON.parse(JSON.stringify(state.upazilas));
  const key = f => `${f.properties.upazila}|${f.properties.district}`;
  const climMap = new Map((state.climate?.features || []).map(f => [key(f), f.properties]));
  const lulcMap = new Map((state.lulc?.features || []).map(f => [key(f), f.properties]));
  base.features.forEach(f => {
    Object.assign(f.properties, climMap.get(key(f)) || {}, lulcMap.get(key(f)) || {});
  });
  state.joined = base;
}

/* -------------------------------------------------------------------- map */
function baseStyle() {
  return {
    version: 8,
    sources: {
      osm: {
        type: "raster", tileSize: 256, maxzoom: 10,
        tiles: [window.__TILE_URL__ || "assets/tiles/{z}/{x}/{y}.png"],
        attribution: "© OpenStreetMap contributors",
      },
    },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": "#e9f1f2" } },
      { id: "osm", type: "raster", source: "osm",
        paint: { "raster-opacity": 0.92, "raster-saturation": -0.4, "raster-contrast": 0.02, "raster-brightness-max": 1.0 } },
    ],
  };
}

function initMap(id, opts = {}) {
  const map = new maplibregl.Map({
    container: id,
    style: baseStyle(),
    center: [88.55, 24.66],
    zoom: opts.zoom || 7.7,
    attributionControl: false,
    maxZoom: 12,
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  map.addControl(new maplibregl.AttributionControl({ compact: true }));
  map.on("style.load", () => {
    map.addSource("upazilas", { type: "geojson", data: state.joined });
    map.addLayer({
      id: "up-fill", type: "fill", source: "upazilas",
      paint: { "fill-color": "#9fc0c7", "fill-opacity": 0.62 },
    });
    map.addLayer({
      id: "up-halo", type: "line", source: "upazilas",
      paint: { "line-color": "#ffffff", "line-width": 3.4, "line-opacity": 0.9 },
    });
    map.addLayer({
      id: "up-line", type: "line", source: "upazilas",
      paint: { "line-color": "#5f7d88", "line-width": 0.9, "line-opacity": 0.85 },
    });
    map.addLayer({
      id: "up-hover", type: "line", source: "upazilas",
      paint: { "line-color": "#0f2430", "line-width": 2 },
      filter: ["==", ["get", "upazila"], ""],
    });
    map.on("mousemove", "up-fill", e => {
      map.getCanvas().style.cursor = "pointer";
      if (e.features.length) {
        map.setFilter("up-hover", ["==", ["get", "upazila"], e.features[0].properties.upazila]);
      }
    });
    map.on("mouseleave", "up-fill", () => {
      map.getCanvas().style.cursor = "";
      map.setFilter("up-hover", ["==", ["get", "upazila"], ""]);
    });
    map.on("click", "up-fill", e => {
      const p = e.features[0].properties;
      selectUpazila(p.upazila);
      new maplibregl.Popup({ closeButton: false, offset: 8 })
        .setLngLat(e.lngLat)
        .setHTML(`<div class="pop-title">${p.upazila}</div>
          <div class="pop-row"><span>District</span><span>${p.district || "–"}</span></div>
          <div class="pop-row"><span>Annual rainfall</span><span>${fmt(p.p_annual)} mm</span></div>
          <div class="pop-row"><span>Heat days ≥35°C</span><span>${fmt(p.heat_days_35, 0)}</span></div>
          <div class="pop-row"><span>Cropland</span><span>${fmt(p.c1)} ha</span></div>`)
        .addTo(map);
    });
    if (opts.lulc) addLulcLayer(map, state.epoch || "2025");
    if (opts.onLoad) opts.onLoad(map);
  });
  state.maps[id] = map;
  window['map_' + id] = map;
  return map;
}

function addLulcLayer(map, epoch) {
  if (!state.bounds) return;
  if (!map.getSource("lulc")) {
    map.addSource("lulc", {
      type: "image",
      url: DATA + `lulc/class_${epoch}.png`,
      coordinates: imageCoords(state.bounds.bounds_wgs84),
    });
  }
  if (!map.getLayer("lulc-layer")) {
    map.addLayer(
      { id: "lulc-layer", type: "image", source: "lulc", paint: { "raster-opacity": 0.9 } },
      map.getLayer("up-line") ? "up-line" : undefined
    );
  }
  if (map.getLayer("up-fill")) map.setLayoutProperty("up-fill", "visibility", "none");
}

function colorUpazilas(map, metric, ramp = SEQ, diverging = false) {
  const feats = state.joined.features.filter(f => Number.isFinite(f.properties[metric]));
  if (!feats.length) return { min: 0, max: 1 };
  const vals = feats.map(f => f.properties[metric]).sort((a, b) => a - b);
  const q = p => vals[Math.min(vals.length - 1, Math.floor(p * (vals.length - 1)))];
  const min = q(0.02), max = q(0.98);
  const colors = {};
  feats.forEach(f => {
    const t = (f.properties[metric] - min) / (max - min || 1);
    colors[f.properties.upazila] = rampColor(t, ramp);
  });
  if (map.getLayer("up-fill")) {
    map.setPaintProperty("up-fill", "fill-color", [
      "match", ["get", "upazila"],
      ...Object.entries(colors).flat(),
      "#dfe9ec",
    ]);
    map.setPaintProperty("up-fill", "fill-opacity", 0.92);
  }
  return { min, max, ramp, diverging };
}

function renderLegend(el, info, unit = "", decimals = 0) {
  if (!info) { el.innerHTML = ""; return; }
  const { min, max, ramp } = info;
  const grad = `linear-gradient(90deg, ${ramp.join(",")})`;
  el.innerHTML = `<span>${fmt(min, decimals)}${unit}</span>
    <span class="ramp" style="background:${grad}"></span>
    <span>${fmt(max, decimals)}${unit}</span>`;
}

/* ---------------------------------------------------------------- KPI row */
function kpi({ label, value, unit, foot, tone = "" }) {
  return `<div class="kpi ${tone}">
    <div class="label">${label}</div>
    <div class="value">${value}${unit ? `<small>${unit}</small>` : ""}</div>
    <div class="foot">${foot || ""}</div>
  </div>`;
}

function renderKPIs() {
  const area = state.lulcArea;
  const sum = state.lulcSummary;
  const latest = area && Object.keys(area.share).length ? Object.keys(area.share).slice(-1)[0] : null;
  const share = latest && area.share[latest] ? area.share[latest] : null;
  const mapped = latest && area.mapped_ha ? area.mapped_ha[latest] : null;
  const aoi = sum ? sum.aoi_ha : null;
  const acc = sum?.accuracy?.agreement_worldcover_2025;

  const cards = [
    kpi({
      label: "Area mapped (2024/25)", unit: "ha",
      value: mapped ? fmt(mapped) : "–",
      foot: aoi ? `${fmt(100 * mapped / aoi, 0)}% of the ${fmt(aoi)} ha study area` : "awaiting classification",
    }),
    kpi({
      label: "Cropland share", unit: "%",
      value: share ? fmt(share.cropland, 1) : "–",
      foot: share ? `${fmt(share.cropland * mapped / 100)} ha · modelled` : "awaiting classification",
    }),
    kpi({
      label: "Orchard / tree share", unit: "%",
      value: share ? fmt(share.orchard, 1) : "–",
      foot: share ? `${fmt(share.orchard * mapped / 100)} ha · includes homestead trees` : "awaiting classification",
      tone: "up",
    }),
    kpi({
      label: "Model agreement", unit: "%",
      value: acc !== undefined && acc !== null ? fmt(100 * acc, 1) : "–",
      foot: "vs ESA WorldCover 2021 (held-out)",
    }),
  ];
  document.getElementById("kpis").innerHTML = cards.join("");
}

/* --------------------------------------------------------------- overview */
function renderOverview() {
  renderKPIs();
  renderComposition();
  renderRainfallChart();
  renderInsights();

  const map = state.maps["map-overview"];
  const apply = () => {
    const info = colorUpazilas(map, state.metric);
    renderLegend(document.getElementById("legend-overview"), info,
      state.metric.includes("pct") ? "%" : "", state.metric.includes("pct") ? 0 : 0);
  };
  if (map.loaded()) apply(); else map.once("idle", apply);
}

function renderComposition() {
  const share = state.lulcArea?.share;
  if (!share) { document.getElementById("chart-composition").innerHTML = empty("Run the land-cover pipeline to populate this chart."); return; }
  const epochs = Object.keys(share);
  const classes = ["cropland", "orchard", "wetland", "water", "built", "bare"];
  const traces = classes.map(c => ({
    type: "bar", name: CLASS_LABEL[c] || c,
    x: epochs, y: epochs.map(e => share[e]?.[c] ?? 0),
    marker: { color: CLASS_COLORS[c] || "#999" },
    hovertemplate: `%{x}: %{y:.1f}% of mapped area<extra>${CLASS_LABEL[c] || c}</extra>`,
  }));
  Plotly.newPlot("chart-composition", traces, layout("", {
    barmode: "stack", margin: { l: 44, r: 10, t: 8, b: 30 },
    xaxis: axis(""), yaxis: axis("% of mapped area", { range: [0, 100] }),
    legend: { orientation: "h", y: -0.24, font: { size: 10 } },
    height: 230,
  }), PLOT_CFG);
}

function renderRainfallChart() {
  const a = state.annual;
  if (!a) return;
  const years = a.year;
  const base = 2400; // approx regional normal, refined from series
  const mean = a.p_annual.reduce((s, v) => s + (v || 0), 0) / a.p_annual.filter(v => v).length;
  const colors = a.p_annual.map(v => (v < mean ? "#c9622f" : "#2c7f8f"));
  Plotly.newPlot("chart-rainfall", [
    { type: "bar", x: years, y: a.p_annual, marker: { color: colors },
      name: "Annual rainfall", hovertemplate: "%{x}: %{y:,.0f} mm<extra></extra>" },
    { type: "scatter", mode: "lines", x: years, y: years.map(() => mean),
      line: { color: "#0f2430", width: 1, dash: "dot" }, name: "Mean", hoverinfo: "skip" },
  ], layout("", {
    margin: { l: 52, r: 10, t: 8, b: 30 },
    xaxis: axis(""), yaxis: axis("mm/year"), showlegend: false, height: 220,
    shapes: [{ type: "line", x0: years[0], x1: years[years.length - 1], y0: mean, y1: mean,
      line: { color: "#0f2430", width: 1, dash: "dot" } }],
  }), PLOT_CFG);
}

function renderInsights() {
  const a = state.annual;
  const tr = state.climateSummary?.trends || {};
  const area = state.lulcArea?.area;
  const items = [];
  if (tr.p_annual && tr.p_annual.slope !== null) {
    const s = tr.p_annual.slope * 10;
    items.push(`Annual rainfall ${s < 0 ? "declined" : "increased"} by about
      <strong>${fmt(Math.abs(s), 1)} mm per decade</strong> since 1984
      (Mann–Kendall p = ${fmt(tr.p_annual.p, 3)}).`);
  }
  if (tr.heat_days_35 && tr.heat_days_35.slope !== null) {
    const s = tr.heat_days_35.slope * 10;
    items.push(`Heat exposure (days ≥35 °C) ${s > 0 ? "rose" : "fell"} by
      <strong>${fmt(Math.abs(s), 1)} days per decade</strong>
      (p = ${fmt(tr.heat_days_35.p, 3)}).`);
  }
  if (tr.p_monsoon && tr.p_monsoon.slope !== null) {
    items.push(`Monsoon rainfall trend is <strong>${fmt(tr.p_monsoon.slope * 10, 1)} mm/decade</strong>,
      with p = ${fmt(tr.p_monsoon.p, 3)}.`);
  }
  const share = state.lulcArea?.share;
  if (share) {
    const eps = Object.keys(share);
    const last = share[eps[eps.length - 1]];
    if (last?.cropland !== undefined) {
      items.push(`The 2024/25 composite maps <strong>${fmt(last.cropland, 1)}% cropland</strong>
        and <strong>${fmt(last.orchard, 1)}% orchard / tree cover</strong>.
        These are model shares, not cadastral areas.`);
    }
    const covs = Object.values(state.lulcSummary?.mapped_ha || {})
      .map(v => 100 * v / (state.lulcSummary?.aoi_ha || 1));
    const covTxt = covs.length ? `${Math.round(Math.min(...covs))}–${Math.round(Math.max(...covs))}%` : "uneven";
    items.push(`<strong>Do not read the epoch-to-epoch land-cover change as real yet.</strong>
      Coverage still differs between epochs (${covTxt} of the study area) and the classifier
      cannot reliably separate mango orchard from homestead trees in the 1980s–2000s
      composites. The apparent orchard expansion is therefore partly an artefact and
      is the first target for the reference-sample validation.`);
  }
  items.push(`Findings are <strong>associational</strong>; the dashboard does not identify
    causal effects of climate on land-use decisions.`);
  document.getElementById("insights").innerHTML = items.map(i => `<li>${i}</li>`).join("");
}

/* ------------------------------------------------------------ land change */
function renderLand() {
  const area = state.lulcArea?.area;
  const epochs = area ? Object.keys(area) : [];
  if (!state.epoch && epochs.length) state.epoch = epochs[epochs.length - 1];

  const img = document.getElementById("land-img");
  if (img) img.src = imgSrc(DATA + `lulc/class_${state.epoch}.png`);

  document.getElementById("epoch-buttons").innerHTML = epochs.map(e =>
    `<button class="epoch-btn ${e === state.epoch ? "active" : ""}" data-epoch="${e}">${epochLabel(e)}</button>`
  ).join("");
  document.querySelectorAll(".epoch-btn").forEach(b => b.onclick = () => {
    state.epoch = b.dataset.epoch;
    document.querySelectorAll(".epoch-btn").forEach(x => x.classList.toggle("active", x === b));
    const img = document.getElementById("land-img");
    if (img) img.src = imgSrc(DATA + `lulc/class_${state.epoch}.png`);
    document.getElementById("epoch-caption").textContent =
      `Epoch ${epochLabel(state.epoch)} · dry-season + monsoon median composite`;
  });
  document.getElementById("epoch-caption").textContent =
    `Epoch ${epochLabel(state.epoch)} · dry-season + monsoon median composite`;

  const legend = document.getElementById("legend-land");
  legend.innerHTML = Object.entries(CLASS_LABEL).map(([k, v]) =>
    `<span class="chip"><span class="swatch" style="background:${CLASS_COLORS[k]}"></span>${v}</span>`).join("");

  const s = state.lulcSummary;
  const notice = document.getElementById("land-notice");
  if (s && s.aoi_ha) {
    const cov = Object.entries(s.mapped_ha || {}).map(([e, v]) => `${epochLabel(e)}: ${fmt(100 * v / s.aoi_ha, 0)}%`);
    notice.innerHTML = `<strong>Provisional classification — not yet a validated change product.</strong>
      Classes come from a LightGBM model trained on ESA WorldCover 2021 and applied to
      multi-season Landsat composites. Mapped coverage differs by epoch
      (${cov.join(" · ")}), and the classifier cannot reliably separate mango orchard
      from homestead trees in the 1980s–2000s composites. Composition shares are
      therefore shown instead of absolute change, and the apparent orchard expansion
      should be read as a hypothesis for field validation, not as an established trend.`;
  }
  renderLandArea();
  renderTransitions();
  renderRank();
  renderMatrix();
}

function epochLabel(e) {
  const map = { "1988": "1987/88", "1995": "1994/95", "2005": "2004/05", "2015": "2014/15", "2025": "2024/25" };
  return map[e] || e;
}

function imageCoords(b) {
  // b = [minx, miny, maxx, maxy] in WGS84
  // MapLibre expects top-left, top-right, bottom-right, bottom-left
  return [[b[0], b[3]], [b[2], b[3]], [b[2], b[1]], [b[0], b[1]]];
}

function renderLandArea() {
  const share = state.lulcArea?.share;
  if (!share) { document.getElementById("chart-land-area").innerHTML = empty("No land-cover output yet."); return; }
  const epochs = Object.keys(share);
  const classes = ["cropland", "orchard", "wetland", "water", "built", "bare"];
  const traces = classes.map(c => ({
    type: "bar", name: CLASS_LABEL[c] || c, x: epochs,
    y: epochs.map(e => share[e]?.[c] ?? 0),
    customdata: epochs.map(e => state.lulcArea.area?.[e]?.[c] ?? null),
    marker: { color: CLASS_COLORS[c] },
    hovertemplate: `%{x}: %{y:.1f}% (%{customdata:,.0f} ha)<extra>${CLASS_LABEL[c]}</extra>`,
  }));
  Plotly.newPlot("chart-land-area", traces, layout("", {
    barmode: "stack", height: 230, margin: { l: 44, r: 10, t: 6, b: 30 },
    xaxis: axis(""), yaxis: axis("% of mapped area", { range: [0, 100] }),
    legend: { orientation: "h", y: -0.28, font: { size: 9.5 } },
  }), PLOT_CFG);
}

function renderTransitions() {
  const t = state.transitions;
  const el = document.getElementById("chart-transitions");
  if (!t) { el.innerHTML = empty("No transition output yet."); return; }
  const eps = Object.keys(state.lulcArea?.area || {});
  const a = t.filter(x => String(x.epoch_from) === eps[0] && String(x.epoch_to) === eps[eps.length - 1])
    .filter(x => x.from_name !== x.to_name)
    .sort((x, y) => y.area_ha - x.area_ha).slice(0, 8);
  const labels = a.map(x => `${CLASS_LABEL[x.from_name] || x.from_name} → ${CLASS_LABEL[x.to_name] || x.to_name}`);
  const vals = a.map(x => x.area_ha);
  Plotly.newPlot("chart-transitions", [{
    type: "bar", orientation: "h", x: vals, y: labels,
    marker: { color: "#1d7a8c" },
    hovertemplate: "%{y}: %{x:,.0f} ha<extra></extra>",
  }], layout("", {
    height: 230, margin: { l: 170, r: 12, t: 6, b: 30 },
    xaxis: axis("hectares"), yaxis: axis("", { automargin: true }),
  }), PLOT_CFG);
}

function renderRank() {
  const feats = state.joined?.features?.filter(f => Number.isFinite(f.properties[state.metric])) || [];
  if (!feats.length) { document.getElementById("chart-rank").innerHTML = empty("No upazila land-cover metrics yet."); return; }
  const metric = document.getElementById("rank-metric").value;
  const arr = feats.map(f => ({ name: f.properties.upazila, v: f.properties[metric] }))
    .filter(x => Number.isFinite(x.v)).sort((a, b) => b.v - a.v);
  const show = arr.slice(0, 12).reverse();
  Plotly.newPlot("chart-rank", [{
    type: "bar", orientation: "h", x: show.map(d => d.v), y: show.map(d => d.name),
    marker: { color: show.map(d => rampColor((d.v - arr[arr.length - 1].v) / ((arr[0].v - arr[arr.length - 1].v) || 1), SEQ)) },
    hovertemplate: "%{y}: %{x:,.0f} ha<extra></extra>",
  }], layout("", {
    height: 320, margin: { l: 130, r: 12, t: 6, b: 30 },
    xaxis: axis(""), yaxis: axis("", { automargin: true }),
  }), PLOT_CFG);
}

function renderMatrix() {
  const t = state.transitions;
  const el = document.getElementById("chart-matrix");
  if (!t) { el.innerHTML = empty("No transition output yet."); return; }
  const eps = Object.keys(state.lulcArea?.area || {});
  const sub = t.filter(x => String(x.epoch_from) === eps[0] && String(x.epoch_to) === eps[eps.length - 1]);
  const froms = ["cropland", "orchard", "water", "wetland", "built", "bare"];
  const mat = froms.map(f => froms.map(g => {
    const r = sub.find(x => x.from_name === f && x.to_name === g);
    return r ? r.area_ha : 0;
  }));
  // Log colour scale: transitions span five orders of magnitude, so a linear
  // ramp hides everything except the dominant cell.
  const z = mat.map(row => row.map(v => Math.log10(v + 1)));
  Plotly.newPlot("chart-matrix", [{
    type: "heatmap", z,
    x: froms.map(f => CLASS_LABEL[f]), y: froms.map(f => CLASS_LABEL[f]),
    customdata: mat,
    colorscale: [
      [0, "#f4f9fa"], [0.15, "#cfe6ea"], [0.35, "#8fc0cb"],
      [0.6, "#3f93a4"], [0.8, "#1d6a7a"], [1, "#0b3d47"],
    ],
    zmin: 0, zmax: Math.max(1, ...z.flat()),
    hovertemplate: "%{y} → %{x}: %{customdata:,.0f} ha<extra></extra>",
    colorbar: {
      title: { text: "hectares", font: { size: 10 } }, thickness: 10, len: 0.75,
      tickvals: [0, 1, 2, 3, 4, 5],
      ticktext: ["0", "10", "100", "1k", "10k", "100k"],
      tickfont: { size: 9.5 },
    },
  }], layout("", {
    height: 340, margin: { l: 110, r: 10, t: 6, b: 90 },
    xaxis: axis("", { tickangle: -35 }),
    yaxis: axis("", { autorange: "reversed" }),
  }), PLOT_CFG);
}

/* ----------------------------------------------------------------- climate */
function renderClimate() {
  const a = state.annual, m = state.monthly;
  if (!a || !m) return;
  const tr = state.climateSummary?.trends || {};

  document.getElementById("climate-kpis").innerHTML = [
    kpi({ label: "Mean annual rainfall", value: fmt(mean(a.p_annual)), unit: "mm",
      foot: "1984–2025 regional mean" }),
    kpi({ label: "Monsoon share", value: fmt(100 * mean(a.p_monsoon) / mean(a.p_annual), 0), unit: "%",
      foot: "June–September" }),
    kpi({ label: "Mean heat days", value: fmt(mean(a.heat_days_35), 0), unit: "d/yr",
      foot: "Tmax ≥ 35 °C" }),
    kpi({ label: "Longest dry spell", value: fmt(mean(a.cdd_monsoon), 0), unit: "days",
      foot: "monsoon season mean" }),
  ].join("");

  renderSPI();
  renderSeasonal();
  renderHeat();
  renderOnset();
  renderStress();

  document.querySelectorAll("#spi-toggle .seg-btn").forEach(b => b.onclick = () => {
    state.spi = b.dataset.spi;
    document.querySelectorAll("#spi-toggle .seg-btn").forEach(x => x.classList.toggle("active", x === b));
    renderSPI();
  });
  document.getElementById("stress-metric").onchange = renderStress;
}

const mean = arr => {
  const v = arr.filter(x => x !== null && x !== undefined && !Number.isNaN(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN;
};

function renderSPI() {
  const m = state.monthly;
  const times = m.time;
  const years = [...new Set(times.map(t => t.slice(0, 4)))];
  const z = years.map(y => {
    const row = [];
    for (let mo = 0; mo < 12; mo++) {
      const idx = times.indexOf(`${y}-${String(mo + 1).padStart(2, "0")}-01`);
      row.push(idx >= 0 ? m[state.spi][idx] : null);
    }
    return row;
  });
  Plotly.newPlot("chart-spi", [{
    type: "heatmap", z, x: ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"],
    y: years, zmin: -2.5, zmax: 2.5,
    colorscale: [[0, "#8c2f39"], [0.25, "#c9622f"], [0.5, "#f4efe6"], [0.75, "#6fb3bf"], [1, "#12505f"]],
    hovertemplate: "%{y} %{x}: %{z:.2f}<extra></extra>",
    colorbar: { title: { text: "SPI", font: { size: 10 } }, thickness: 10, len: 0.7 },
  }], layout("", {
    height: 430, margin: { l: 52, r: 10, t: 6, b: 36 },
    xaxis: axis("", { showgrid: false }), yaxis: axis("", { autorange: "reversed", dtick: 5, showgrid: false }),
  }), PLOT_CFG);
}

function renderSeasonal() {
  const a = state.annual;
  Plotly.newPlot("chart-seasonal", [
    { type: "scatter", mode: "lines", name: "Monsoon", x: a.year, y: a.p_monsoon, line: { color: "#12505f", width: 2 } },
    { type: "scatter", mode: "lines", name: "Pre-monsoon", x: a.year, y: a.p_premonsoon, line: { color: "#1d7a8c", width: 1.6 } },
    { type: "scatter", mode: "lines", name: "Winter", x: a.year, y: a.p_winter, line: { color: "#c9622f", width: 1.6 } },
  ], layout("", {
    height: 280, margin: { l: 52, r: 10, t: 6, b: 30 },
    xaxis: axis(""), yaxis: axis("mm"),
    legend: { orientation: "h", y: -0.2, font: { size: 10 } },
  }), PLOT_CFG);
}

function renderHeat() {
  const a = state.annual;
  Plotly.newPlot("chart-heat", [
    { type: "bar", name: "≥35 °C", x: a.year, y: a.heat_days_35, marker: { color: "#e0a26b" } },
    { type: "bar", name: "≥38 °C", x: a.year, y: a.heat_days_38, marker: { color: "#b23a48" } },
  ], layout("", {
    barmode: "stack", height: 280, margin: { l: 48, r: 10, t: 6, b: 30 },
    xaxis: axis(""), yaxis: axis("days"), legend: { orientation: "h", y: -0.2, font: { size: 10 } },
  }), PLOT_CFG);
}

function renderOnset() {
  const a = state.annual;
  const years = a.year.filter((_, i) => a.onset_doy[i] !== null);
  const onset = a.onset_doy.filter(v => v !== null);
  const cdd = a.cdd_monsoon.filter(v => v !== null);
  Plotly.newPlot("chart-onset", [
    { type: "scatter", mode: "lines+markers", name: "Onset (day of year)", x: years, y: onset,
      line: { color: "#1d7a8c", width: 2 }, marker: { size: 3 } },
    { type: "scatter", mode: "lines", name: "Longest dry spell (days)", x: a.year, y: a.cdd_monsoon,
      yaxis: "y2", line: { color: "#c9622f", width: 1.5, dash: "dot" } },
  ], layout("", {
    height: 300, margin: { l: 48, r: 48, t: 6, b: 30 },
    xaxis: axis(""), yaxis: axis("onset DOY"),
    yaxis2: { overlaying: "y", side: "right", title: { text: "dry days", font: { size: 10 } },
      showgrid: false, tickfont: { size: 10 } },
    legend: { orientation: "h", y: -0.22, font: { size: 10 } },
  }), PLOT_CFG);
}

function renderStress() {
  const metric = document.getElementById("stress-metric").value;
  const feats = state.joined?.features?.filter(f => Number.isFinite(f.properties[metric])) || [];
  if (!feats.length) { document.getElementById("chart-stress").innerHTML = empty("No climate attributes yet."); return; }
  const arr = feats.map(f => ({ name: f.properties.upazila, v: f.properties[metric], d: f.properties.district }))
    .sort((a, b) => b.v - a.v);
  Plotly.newPlot("chart-stress", [{
    type: "bar", x: arr.map(d => d.name), y: arr.map(d => d.v),
    marker: { color: arr.map(d => rampColor((d.v - arr[arr.length - 1].v) / ((arr[0].v - arr[arr.length - 1].v) || 1), SEQ)) },
    hovertemplate: "%{x}: %{y:,.1f}<extra></extra>",
  }], layout("", {
    height: 300, margin: { l: 48, r: 10, t: 6, b: 90 },
    xaxis: axis("", { tickangle: -45, tickfont: { size: 9.5 } }), yaxis: axis(""),
  }), PLOT_CFG);
}

/* ------------------------------------------------------------------ timing */
const CHANGE_COLORS = {1: "#2E7D32", 2: "#C9622F", 3: "#1E88E5", 4: "#B23A48"};
const CHANGE_NAMES = {1: "Vegetation gain", 2: "Vegetation loss", 3: "Water gain", 4: "Built-up gain"};

function renderTiming() {
  const sum = state.changeSummary;
  const series = state.changeSeries?.annual;
  const el = document.getElementById("timing-kpis");
  if (!sum) { el.innerHTML = ""; return; }

  el.innerHTML = [
    kpi({ label: "Area with detectable change", value: fmt(sum.area_changed_ha), unit: "ha",
      foot: `${fmt(sum.share_changed_pct, 1)}% of the study area` }),
    kpi({ label: "Median change year", value: sum.median_change_year ?? "–",
      foot: `${sum.years?.[0]}–${sum.years?.[1]} detection window` }),
    kpi({ label: "Water gain", value: fmt(sum.by_type_ha?.["Water gain"]), unit: "ha",
      foot: "pond / waterbody expansion" }),
    kpi({ label: "Vegetation gain", value: fmt(sum.by_type_ha?.["Vegetation gain"]), unit: "ha",
      foot: "crop to orchard / perennial" }),
  ].join("");

  const img = document.getElementById("timing-img");
  if (img) img.src = imgSrc(DATA + `annual/${state.timingMap === "year" ? "change_year" : "change_type"}.png`);

  const legend = document.getElementById("timing-legend");
  legend.innerHTML = state.timingMap === "year"
    ? `<span>1988</span><span class="ramp" style="width:220px;background:linear-gradient(90deg,#0f5096,#7dc869,#eb503c)"></span><span>2025</span>`
    : Object.entries(CHANGE_NAMES).map(([k, v]) =>
        `<span class="chip"><span class="swatch" style="background:${CHANGE_COLORS[k]}"></span>${v}</span>`).join("");

  if (series) {
    const years = [...new Set(series.map(d => d.year))].sort();
    const traces = [1, 2, 3, 4].map(k => ({
      type: "bar", name: CHANGE_NAMES[k], x: years,
      y: years.map(y => series.find(d => d.year === y && d.type === k)?.area_ha || 0),
      marker: { color: CHANGE_COLORS[k] },
      hovertemplate: `%{x}: %{y:,.0f} ha<extra>${CHANGE_NAMES[k]}</extra>`,
    }));
    Plotly.newPlot("chart-change-year", traces, layout("", {
      barmode: "stack", height: 300, margin: { l: 52, r: 10, t: 6, b: 30 },
      xaxis: axis(""), yaxis: axis("hectares"),
      legend: { orientation: "h", y: -0.24, font: { size: 10 } },
    }), PLOT_CFG);

    const tot = series.reduce((s, d) => s + d.area_ha, 0) || 1;
    let run = 0;
    const cum = years.map(y => {
      run += series.filter(d => d.year === y).reduce((s, d) => s + d.area_ha, 0);
      return run;
    });
    const pct = cum.map(v => 100 * v / (sum.area_changed_ha || tot));
    Plotly.newPlot("chart-cumulative", [{
      type: "scatter", mode: "lines", x: years, y: pct,
      line: { color: "#12505f", width: 2.4 }, fill: "tozeroy",
      fillcolor: "rgba(29,122,140,0.12)",
      hovertemplate: "%{x}: %{y:.1f}% of changed area<extra></extra>",
    }], layout("", { height: 230, margin: { l: 48, r: 10, t: 6, b: 30 },
      xaxis: axis(""), yaxis: axis("% of changed area") }), PLOT_CFG);
  }

  const up = state.upazilaChange?.features || [];
  if (up.length) {
    const arr = up.map(f => ({ name: f.properties.upazila, v: f.properties.share_changed }))
      .filter(d => Number.isFinite(d.v)).sort((a, b) => b.v - a.v).slice(0, 14).reverse();
    Plotly.newPlot("chart-change-rank", [{
      type: "bar", orientation: "h", x: arr.map(d => d.v), y: arr.map(d => d.name),
      marker: { color: arr.map(d => rampColor(d.v / Math.max(...arr.map(x => x.v), 1), SEQ)) },
      hovertemplate: "%{y}: %{x:.1f}% changed<extra></extra>",
    }], layout("", { height: 320, margin: { l: 130, r: 12, t: 6, b: 30 },
      xaxis: axis("% of upazila"), yaxis: axis("", { automargin: true }) }), PLOT_CFG);

    const types = [1, 2, 3, 4].map(k => {
      const key = { 1: "veg_gain_ha", 2: "veg_loss_ha", 3: "water_gain_ha", 4: "built_gain_ha" }[k];
      const v = key ? up.reduce((s, f) => s + (f.properties[key] || 0), 0) : 0;
      return { k, v };
    });
    Plotly.newPlot("chart-change-type", [{
      type: "pie", hole: 0.55,
      labels: types.map(t => CHANGE_NAMES[t.k]), values: types.map(t => t.v),
      marker: { colors: types.map(t => CHANGE_COLORS[t.k]) },
      textinfo: "percent", hovertemplate: "%{label}: %{value:,.0f} ha<extra></extra>",
    }], layout("", { height: 320, margin: { l: 10, r: 10, t: 10, b: 10 },
      legend: { orientation: "h", y: -0.1, font: { size: 10 } } }), PLOT_CFG);
  }

  document.querySelectorAll("#timing-map-toggle .seg-btn").forEach(b => b.onclick = () => {
    state.timingMap = b.dataset.map;
    document.querySelectorAll("#timing-map-toggle .seg-btn").forEach(x => x.classList.toggle("active", x === b));
    renderTiming();
  });
}

/* ----------------------------------------------------------------- upazila */
function initUpazila() {
  const names = (state.joined?.features || []).map(f => f.properties.upazila).sort();
  const sel = document.getElementById("upazila-select");
  sel.innerHTML = names.map(n => `<option value="${n}">${n}</option>`).join("");
  sel.onchange = () => selectUpazila(sel.value, false);
  if (names.length) selectUpazila(names[0], false);

  const head = `<thead><tr><th>Upazila</th><th>District</th><th class="num">Rain (mm)</th>
    <th class="num">Heat days</th><th class="num">Dry spell</th>
    <th class="num">Rain trend (mm/dec)</th></tr></thead>`;
  const rows = (state.joined?.features || []).map(f => f.properties)
    .sort((a, b) => (a.district || "").localeCompare(b.district || "") || a.upazila.localeCompare(b.upazila))
    .map(p => `<tr data-up="${p.upazila}">
      <td>${p.upazila}</td><td>${p.district || "–"}</td>
      <td class="num">${fmt(p.p_annual)}</td><td class="num">${fmt(p.heat_days_35, 0)}</td>
      <td class="num">${fmt(p.cdd_monsoon, 0)}</td>
      <td class="num">${p.p_annual_slope === undefined ? "–" : fmt(p.p_annual_slope * 10, 1)}</td></tr>`).join("");
  document.getElementById("upazila-table").innerHTML = head + `<tbody>${rows}</tbody>`;
  document.querySelectorAll("#upazila-table tbody tr").forEach(tr => {
    tr.onclick = () => { selectUpazila(tr.dataset.up); document.getElementById("upazila-select").value = tr.dataset.up; };
  });
}

function selectUpazila(name, fly = true) {
  state.selected = name;
  const f = state.joined?.features.find(x => x.properties.upazila === name);
  if (!f) return;
  const p = f.properties;
  const trendP = p.p_annual_slope, trendH = p.heat_days_35_slope;
  document.getElementById("profile").innerHTML = `
    <div class="pcard">
      <h3>${p.upazila}</h3>
      <div class="pstat"><span>District</span><b>${p.district || "–"}</b></div>
      <div class="pstat"><span>Annual rainfall (2015–25)</span><b>${fmt(p.p_annual)} mm</b></div>
      <div class="pstat"><span>Heat days ≥35 °C</span><b>${fmt(p.heat_days_35, 0)}</b></div>
      <div class="pstat"><span>Longest monsoon dry spell</span><b>${fmt(p.cdd_monsoon, 0)} days</b></div>
      <div class="pstat"><span>Mean SPI-12</span><b>${fmt(p.spi12, 2)}</b></div>
    </div>
    <div class="pcard">
      <h3>Rainfall trend</h3>
      <div class="pstat"><span>Sen's slope</span><b>${trendP === undefined ? "–" : fmt(trendP * 10, 1) + " mm/decade"}</b></div>
      <div class="pstat"><span>Mann–Kendall p</span><b>${fmt(p.p_annual_p, 3)}</b></div>
      <div class="pstat"><span>Heat trend</span><b>${trendH === undefined ? "–" : fmt(trendH * 10, 1) + " d/decade"}</b></div>
      <div class="pstat"><span>p</span><b>${fmt(p.heat_days_35_p, 3)}</b></div>
    </div>
    <div class="pcard">
      <h3>Water stress</h3>
      <div class="pstat"><span>Mean SPI-12 (2015–25)</span><b>${fmt(p.spi12, 2)}</b></div>
      <div class="pstat"><span>Onset day of year</span><b>${fmt(p.onset_doy, 0)}</b></div>
      <div class="pstat"><span>Dry-spell trend</span><b>${p.cdd_monsoon_slope === undefined ? "–" : fmt(p.cdd_monsoon_slope * 10, 1) + " d/dec"}</b></div>
      <div class="pstat"><span>p</span><b>${fmt(p.cdd_monsoon_p, 3)}</b></div>
    </div>
    <p class="profile-note">Climate indicators are aggregated from 0.05–0.1° grids to the
      upazila. Land-cover estimates are shown on the Land change tab and are provisional.</p>`;

  const map = state.maps["map-overview"];
  if (map && fly) map.flyTo({ center: [centroidLon(f), centroidLat(f)], zoom: 10, duration: 700 });

  const ua = state.upazilaAnnual?.[name];
  if (ua) {
    Plotly.newPlot("chart-up-rain", [
      { type: "bar", name: "Annual rainfall", x: ua.map(d => d.year), y: ua.map(d => d.p_annual),
        marker: { color: "#8fc4cd" } },
      { type: "scatter", mode: "lines", name: "Monsoon", x: ua.map(d => d.year), y: ua.map(d => d.p_monsoon),
        line: { color: "#12505f", width: 2 } },
    ], layout("", { height: 290, margin: { l: 50, r: 10, t: 6, b: 30 },
      xaxis: axis(""), yaxis: axis("mm"), legend: { orientation: "h", y: -0.2, font: { size: 10 } } }), PLOT_CFG);
  }

  if (ua) {
    Plotly.newPlot("chart-up-land", [
      { type: "bar", name: "Heat days ≥35 °C", x: ua.map(d => d.year), y: ua.map(d => d.heat_days_35),
        marker: { color: "#e0a26b" } },
      { type: "scatter", mode: "lines", name: "Longest dry spell", x: ua.map(d => d.year),
        y: ua.map(d => d.cdd_monsoon), yaxis: "y2", line: { color: "#c9622f", width: 1.6, dash: "dot" } },
    ], layout("", { height: 290, margin: { l: 50, r: 44, t: 6, b: 30 },
      xaxis: axis(""), yaxis: axis("heat days"),
      yaxis2: { overlaying: "y", side: "right", showgrid: false, title: { text: "dry days", font: { size: 10 } }, tickfont: { size: 10 } },
      legend: { orientation: "h", y: -0.22, font: { size: 10 } } }), PLOT_CFG);
  }
}

function centroidLon(f) {
  const c = f.geometry.type === "Polygon" ? f.geometry.coordinates[0] : f.geometry.coordinates[0][0];
  return c.reduce((s, p) => s + p[0], 0) / c.length;
}
function centroidLat(f) {
  const c = f.geometry.type === "Polygon" ? f.geometry.coordinates[0] : f.geometry.coordinates[0][0];
  return c.reduce((s, p) => s + p[1], 0) / c.length;
}

function renderManifest() {
  const eps = state.lulcArea?.area ? Object.keys(state.lulcArea.area) : [];
  const rows = [
    ["Study area", `${state.joined?.features.length || 0} upazilas · Rajshahi, Chapai Nawabganj, Naogaon`],
    ["Analysis grid", "30 m land cover · 1 km aggregation grid · upazila reporting"],
    ["Epochs", eps.length ? eps.map(epochLabel).join(" · ") : "1987/88 · 1994/95 · 2004/05 · 2014/15 · 2024/25"],
    ["Rainfall", "CHIRPS v2.0 monthly, 0.05°, 1981–2025"],
    ["Temperature / ET₀", "ERA5-Land daily at 6 anchors, ET₀ by Hargreaves, 1984–2025"],
    ["Land-cover model", state.lulcSummary?.accuracy
      ? `LightGBM · WorldCover agreement ${(100 * state.lulcSummary.accuracy.agreement_worldcover_2025).toFixed(1)}%`
      : "LightGBM trained on WorldCover 2021 (provisional)"],
    ["Household food security", "Not measured — requires primary survey (Track B)"],
  ];
  const el = document.getElementById("manifest");
  if (el) el.innerHTML = rows.map(([k, v]) => `<div><span class="k">${k}</span><span>${v}</span></div>`).join("");
}

function downloadCSV(rows, name) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const csv = [cols.join(",")].concat(
    rows.map(r => cols.map(c => {
      const v = r[c];
      return v === null || v === undefined ? "" : (typeof v === "string" && v.includes(",") ? `"${v}"` : v);
    }).join(","))
  ).join("\n");
  const blob = new Blob([csv], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ------------------------------------------------------------------ misc */
function empty(msg) {
  return `<div style="display:grid;place-items:center;height:100%;color:#6b8492;font-size:12.5px;
    text-align:center;padding:20px">${msg}</div>`;
}

function initTabs() {
  document.querySelectorAll(".tab").forEach(t => {
    t.onclick = () => {
      document.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x === t));
      document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === "view-" + t.dataset.view));
      const view = document.getElementById("view-" + t.dataset.view);
      setTimeout(() => {
        Object.values(state.maps).forEach(m => m.resize());
        view.querySelectorAll(".js-plotly-plot").forEach(p => Plotly.Plots.resize(p));
      }, 80);
    };
  });
}

async function main() {
  await load();
  mergeUpazilaProps();

  // climate summary is embedded in the layer file? fall back to a small fetch
  state.climateSummary = await getJSON(DATA + "climate_summary.json");
  state.lulcSummary = await getJSON(DATA + "lulc_summary.json");

  initMap("map-overview", { zoom: 7.7 });
  // map-land is created lazily when its tab is first opened (MapLibre needs a
  // visible container to render and apply layer updates reliably)
  initTabs();

  document.getElementById("overview-metric").onchange = e => {
    state.metric = e.target.value;
    const info = colorUpazilas(state.maps["map-overview"], state.metric);
    renderLegend(document.getElementById("legend-overview"), info,
      state.metric.includes("pct") ? "%" : "", 0);
  };
  document.getElementById("rank-metric").onchange = renderRank;

  renderOverview();
  renderLand();
  renderClimate();
  renderTiming();
  initUpazila();

  document.getElementById("dl-upazila")?.addEventListener("click", () => {
    const rows = (state.joined?.features || []).map(f => ({
      upazila: f.properties.upazila, district: f.properties.district,
      rainfall_mm: f.properties.p_annual, heat_days_35: f.properties.heat_days_35,
      dry_spell_days: f.properties.cdd_monsoon, spi12: f.properties.spi12,
      cropland_ha: f.properties.c1, orchard_ha: f.properties.c2,
      water_ha: f.properties.c4, cropland_change_pct: f.properties.crop_change_pct,
    }));
    downloadCSV(rows, "rajshahi_upazila_indicators.csv");
  });
  document.getElementById("dl-land")?.addEventListener("click", () => {
    const a = state.lulcArea?.area || {};
    const rows = Object.entries(a).flatMap(([epoch, v]) =>
      Object.entries(v).map(([cls, ha]) => ({ epoch, class: cls, area_ha: ha })));
    downloadCSV(rows, "rajshahi_lulc_area.csv");
  });
  renderManifest();
  document.getElementById("build-stamp").textContent =
    "Built " + new Date().toISOString().slice(0, 10) + " · static, no runtime computation";
}

main();
