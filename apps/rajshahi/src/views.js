/* View renderers. Each is idempotent and re-runs on language/mode changes. */
import { t, fmt } from "./i18n.js";
import { state, set } from "./state.js";
import {
  plotComposition, plotMatrix, plotSPI, plotSeasonal, plotHeat, plotScatter, plotPie,
  slopeChart, sankey, cumulative, CLASS_COLORS, TYPE_COLORS,
} from "./charts.js";
import { colorMap, legend, resizeMap } from "./maps.js";

const $ = id => document.getElementById(id);
const kpi = (label, value, unit = "", foot = "") => `<div class="kpi">
  <div class="label">${label}</div><div class="value">${value}${unit ? `<small>${unit}</small>` : ""}</div>
  <div class="foot">${foot}</div></div>`;

const mean = a => { const v = a.filter(x => x != null && !Number.isNaN(x)); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : NaN; };

export function renderOverview(data) {
  const share = data.lulcArea?.share || {};
  const eps = Object.keys(share);
  const last = share[eps[eps.length - 1]] || {};
  const sum = data.lulcSummary || {};
  const chg = data.changeSummary || {};
  const mapped = sum.mapped_ha ? sum.mapped_ha[Object.keys(sum.mapped_ha).pop()] : null;

  $("ov-kpis").innerHTML = [
    kpi(t("ov.kpi.mapped"), fmt(mapped), "ha", `${fmt(100 * (mapped || 0) / (sum.aoi_ha || 1), 0)}% of study area`),
    kpi(t("ov.kpi.crop"), fmt(last.cropland, 1), "%", `${fmt((last.cropland || 0) * (mapped || 0) / 100)} ha`),
    kpi(t("ov.kpi.orch"), fmt(last.orchard, 1), "%", `${fmt((last.orchard || 0) * (mapped || 0) / 100)} ha`),
    kpi(t("ov.kpi.change"), fmt(chg.share_changed_pct, 1), "%", `${fmt(chg.area_changed_ha)} ha`),
  ].join("");

  const sel = $("ov-metric");
  if (!sel.options.length) {
    [["c1", "metric.c1"], ["c2", "metric.c2"], ["p_annual", "metric.p_annual"],
     ["heat_days_35", "metric.heat_days_35"], ["share_changed", "metric.share_changed"]]
      .forEach(([v, k]) => sel.add(new Option("", v)));
  }
  [...sel.options].forEach(o => { o.textContent = t(`metric.${o.value}`); });
  sel.value = state.metric;

  const range = colorMap(state.metric);
  legend("ov-legend", range, state.metric === "share_changed" ? "%" : state.metric === "p_annual" ? " mm" : "");
  slopeChart(data.lulcArea);
  renderWhat(data);
}

function renderWhat(data) {
  const tr = data.climateSummary?.trends || {};
  const share = data.lulcArea?.share || {};
  const eps = Object.keys(share);
  const a = share[eps[0]] || {}, b = share[eps[eps.length - 1]] || {};
  const rows = [];
  if (tr.p_annual?.slope != null) rows.push(t("what.rain", { slope: fmt(tr.p_annual.slope * 10, 1), p: fmt(tr.p_annual.p, 3) }));
  if (tr.heat_days_35?.slope != null) rows.push(t("what.heat", { slope: fmt(tr.heat_days_35.slope * 10, 1), p: fmt(tr.heat_days_35.p, 3) }));
  rows.push(t("what.crop", { a: fmt(a.cropland, 1), b: fmt(b.cropland, 1) }));
  rows.push(t("what.orch", { a: fmt(a.orchard, 1), b: fmt(b.orchard, 1) }));
  rows.push(t("what.caveat"));
  $("ov-what-list").innerHTML = rows.map(r => `<li>${r}</li>`).join("");
}

export function renderLand(data) {
  const area = data.lulcArea;
  const eps = Object.keys(area?.area || {});
  if (!eps.length) return;
  if (!state.epoch || !eps.includes(state.epoch)) state.epoch = eps[eps.length - 1];

  $("epoch-buttons").innerHTML = eps.map(e =>
    `<button class="epoch-btn ${e === state.epoch ? "active" : ""}" data-epoch="${e}">${epochLabel(e)}</button>`).join("");
  document.querySelectorAll(".epoch-btn").forEach(b => b.onclick = () => {
    state.epoch = b.dataset.epoch;
    document.querySelectorAll(".epoch-btn").forEach(x => x.classList.toggle("active", x === b));
    $("land-img").src = `data/lulc/class_${state.epoch}.png`;
    $("land-caption").textContent = t("land.caption", { epoch: epochLabel(state.epoch) });
  });
  $("land-img").src = `data/lulc/class_${state.epoch}.png`;
  $("land-caption").textContent = t("land.caption", { epoch: epochLabel(state.epoch) });
  $("land-legend").innerHTML = Object.keys(CLASS_COLORS).map(k =>
    `<span class="chip"><span class="swatch" style="background:${CLASS_COLORS[k]}"></span>${t(`class.${k}`)}</span>`).join("");

  $("land-notice").innerHTML = t("land.notice");
  plotComposition(area);
  sankey(data.transitions, area);
  plotMatrix(data.transitions, area);
}

function epochLabel(e) {
  const map = { "1988": "1987/88", "1995": "1994/95", "2005": "2004/05", "2015": "2014/15", "2025": "2024/25" };
  return map[String(e)] || String(e);
}

export function renderTiming(data) {
  const chg = data.changeSummary || {};
  $("tm-kpis").innerHTML = [
    kpi(t("tm.kpi.changed"), fmt(chg.share_changed_pct, 1), "%", `${fmt(chg.area_changed_ha)} ha`),
    kpi(t("tm.kpi.median"), chg.median_change_year ?? "–", "", `${chg.years?.[0] ?? 1988}–${chg.years?.[1] ?? 2023}`),
    kpi(t("tm.kpi.water"), fmt(chg.by_type_ha?.["Water gain"]), "ha", ""),
    kpi(t("tm.kpi.veg"), fmt(chg.by_type_ha?.["Vegetation gain"]), "ha", ""),
  ].join("");

  $("tm-img").src = `data/annual/${state.timingMap === "year" ? "change_year" : "change_type"}.png`;
  document.querySelectorAll("#tm-toggle .seg-btn").forEach(b => b.classList.toggle("active", b.dataset.map === state.timingMap));
  $("tm-legend").innerHTML = state.timingMap === "year"
    ? `<span>1988</span><span class="ramp" style="width:200px;background:linear-gradient(90deg,#0f5096,#7dc869,#eb503c)"></span><span>2023</span>`
    : Object.keys(TYPE_COLORS).map(k => `<span class="chip"><span class="swatch" style="background:${TYPE_COLORS[k]}"></span>${t(`type.${k}`)}</span>`).join("");

  const years = [...new Set((data.changeSeries?.annual || []).map(d => d.year))].sort((a, b) => a - b);
  if (!state.year || !years.includes(state.year)) state.year = years[years.length - 1];
  cumulative(data.changeSeries, state.year, y => {
    state.year = Math.min(...years.filter(v => v >= y).concat([years[years.length - 1]]));
    renderTiming(data);
  });
  const per = y => (data.changeSeries?.annual || []).filter(d => d.year === y).reduce((s, d) => s + d.area_ha, 0);
  const upto = years.filter(y => y <= state.year).reduce((s, y) => s + per(y), 0);
  const total = years.reduce((s, y) => s + per(y), 0) || 1;
  $("tm-year-label").textContent = t("tm.year", { year: state.year, pct: fmt(100 * upto / total, 1) });
  plotPie(data.changeSeries);
}

export function renderClimate(data) {
  const a = data.annual;
  if (!a) return;
  $("cl-kpis").innerHTML = [
    kpi(t("cl.kpi.rain"), fmt(mean(a.p_annual)), "mm", ""),
    kpi(t("cl.kpi.monsoon"), fmt(100 * mean(a.p_monsoon) / mean(a.p_annual), 0), "%", "Jun–Sep"),
    kpi(t("cl.kpi.heat"), fmt(mean(a.heat_days_35), 0), "d/yr", "Tmax ≥ 35 °C"),
    kpi(t("cl.kpi.dry"), fmt(mean(a.cdd_monsoon), 0), "days", ""),
  ].join("");
  document.querySelectorAll("#spi-toggle .seg-btn").forEach(b => b.classList.toggle("active", b.dataset.spi === state.spi));
  plotSPI(data.monthly, state.spi);
  plotSeasonal(a);
  plotHeat(a);
  plotScatter(data.upazilas.features, state.upazila, u => {
    set({ upazila: u, view: "upazila" });
    document.querySelector('.tab[data-view="upazila"]')?.click();
  });
}

export function renderUpazila(data) {
  const feats = data.upazilas.features.slice()
    .sort((p, q) => (p.properties.district || "").localeCompare(q.properties.district || "") || p.properties.upazila.localeCompare(q.properties.upazila));
  const names = feats.map(f => f.properties.upazila);
  if (!state.upazila || !names.includes(state.upazila)) state.upazila = names[0];

  const sel = $("up-select");
  sel.innerHTML = feats.map(f => `<option value="${f.properties.upazila}">${f.properties.upazila}</option>`).join("");
  sel.value = state.upazila;
  sel.onchange = () => { set({ upazila: sel.value }); };

  const f = feats.find(x => x.properties.upazila === state.upazila);
  const p = f.properties;
  const total = ["c1", "c2", "c3", "c4", "c5", "c6"].reduce((s, k) => s + (p[k] || 0), 0) || 1;

  $("brief-name").textContent = p.upazila;
  $("brief-district").textContent = p.district || "";

  const card = (title, rows) => `<div class="pcard"><h3>${title}</h3>
    ${rows.map(([k, v]) => `<div class="pstat"><span>${k}</span><b>${v}</b></div>`).join("")}</div>`;
  $("up-cards").innerHTML = [
    card(t("up.climate"), [
      [t("up.rain"), `${fmt(p.p_annual)} mm`],
      [t("up.heat"), fmt(p.heat_days_35, 0)],
      [t("up.dry"), `${fmt(p.cdd_monsoon, 0)} d`],
      [t("up.spi"), fmt(p.spi12, 2)],
    ]),
    card(t("up.changed"), [
      [t("up.changed"), `${fmt(p.share_changed, 1)}%`],
      [t("up.year"), p.median_year ?? "–"],
      [t("up.trend"), `${fmt((p.p_annual_slope || 0) * 10, 1)}`],
      [t("up.p"), fmt(p.p_annual_p, 3)],
    ]),
    card(t("land.comp.title"), [
      [t("up.crop"), `${fmt(100 * (p.c1 || 0) / total, 1)}%`],
      [t("up.orch"), `${fmt(100 * (p.c2 || 0) / total, 1)}%`],
      ["Water", `${fmt(100 * (p.c4 || 0) / total, 1)}%`],
      ["Built", `${fmt(100 * (p.c3 || 0) / total, 1)}%`],
    ]),
    card(t("up.landha"), [
      ["Cropland", `${fmt(p.c1)} ha`],
      ["Orchard", `${fmt(p.c2)} ha`],
      ["Water", `${fmt(p.c4)} ha`],
      ["Total", `${fmt(total)} ha`],
    ]),
  ].join("");

  const ua = data.upazilaAnnual?.[p.upazila];
  if (ua) {
    Plotly.newPlot("up-rain", [
      { type: "bar", name: t("up.rain"), x: ua.map(d => d.year), y: ua.map(d => d.p_annual), marker: { color: "#a5cdd6" } },
      { type: "scatter", mode: "lines", name: t("season.monsoon"), x: ua.map(d => d.year), y: ua.map(d => d.p_monsoon), line: { color: "#12505f", width: 2 } },
    ], { margin: { l: 46, r: 10, t: 6, b: 28 }, height: 240, font: { size: 10.5, color: "#3a5563" },
      paper_bgcolor: "rgba(0,0,0,0)", plot_bgcolor: "rgba(0,0,0,0)",
      legend: { orientation: "h", y: -0.22, font: { size: 9 } },
      xaxis: { gridcolor: "#eef3f5" }, yaxis: { gridcolor: "#eef3f5", title: { text: "mm", font: { size: 9 } } } }, { displayModeBar: false, responsive: true });

    Plotly.newPlot("up-heat", [
      { type: "bar", name: "≥35 °C", x: ua.map(d => d.year), y: ua.map(d => d.heat_days_35), marker: { color: "#e0a26b" } },
      { type: "scatter", mode: "lines", name: t("up.dry"), x: ua.map(d => d.year), y: ua.map(d => d.cdd_monsoon), yaxis: "y2", line: { color: "#12505f", width: 1.5, dash: "dot" } },
    ], { margin: { l: 46, r: 40, t: 6, b: 28 }, height: 240, font: { size: 10.5, color: "#3a5563" },
      paper_bgcolor: "rgba(0,0,0,0)", plot_bgcolor: "rgba(0,0,0,0)",
      yaxis2: { overlaying: "y", side: "right", showgrid: false, tickfont: { size: 9 } },
      legend: { orientation: "h", y: -0.22, font: { size: 9 } },
      xaxis: { gridcolor: "#eef3f5" }, yaxis: { gridcolor: "#eef3f5", title: { text: "days", font: { size: 9 } } } }, { displayModeBar: false, responsive: true });
  }

  $("up-table").innerHTML =
    `<thead><tr><th>${t("table.upazila")}</th><th>${t("table.district")}</th>
      <th class="num">${t("table.rain")}</th><th class="num">${t("table.heat")}</th>
      <th class="num">${t("table.dry")}</th><th class="num">${t("table.changed")}</th>
      <th class="num">${t("table.year")}</th></tr></thead><tbody>` +
    feats.map(x => {
      const q = x.properties;
      return `<tr data-up="${q.upazila}" class="${q.upazila === state.upazila ? "selected" : ""}">
        <td>${q.upazila}</td><td>${q.district || ""}</td>
        <td class="num">${fmt(q.p_annual)}</td><td class="num">${fmt(q.heat_days_35, 0)}</td>
        <td class="num">${fmt(q.cdd_monsoon, 0)}</td><td class="num">${fmt(q.share_changed, 1)}</td>
        <td class="num">${q.median_year ?? "–"}</td></tr>`;
    }).join("") + "</tbody>";
  document.querySelectorAll("#up-table tbody tr").forEach(tr => {
    tr.onclick = () => { set({ upazila: tr.dataset.up }); };
  });
}

export function renderMethods(data) {
  const rows = [
    [t("me.col.dataset"), "Source", "Period"],
    ["Administrative boundaries", "OCHA COD / BBS (HDX)", "2024"],
    ["Rainfall", "CHIRPS v2.0 monthly · 0.05°", "1981–2025"],
    ["Temperature, ET₀", "ERA5-Land · 0.1° · Hargreaves ET₀", "1984–2025"],
    ["Land surface", "Landsat 4/5/7/8/9 C2 L2 · 30 m", "1987–2025"],
    ["Class labels", "ESA WorldCover 2021", "2021"],
    ["Change timing", "Annual NDVI break detection · 60 m", "1988–2023"],
  ];
  $("me-sources").innerHTML = `<thead><tr>${rows[0].map((h, i) => `<th${i ? "" : ""}>${h}</th>`).join("")}</tr></thead><tbody>` +
    rows.slice(1).map(r => `<tr>${r.map(c => `<td>${c}</td>`).join("")}</tr>`).join("") + "</tbody>";

  $("me-read").innerHTML = ["read.assoc", "read.scale", "read.provisional", "read.food"]
    .map(k => `<li>${t(k)}</li>`).join("");

  $("downloads").innerHTML = [
    ["upazila", t("download.upazila")],
    ["lulc", t("download.lulc")],
    ["change", t("download.change")],
  ].map(([k, label]) => `<a href="#" data-dl="${k}">${label}</a>`).join("");
  document.querySelectorAll("[data-dl]").forEach(a => a.onclick = e => {
    e.preventDefault();
    downloadCSV(a.dataset.dl, data);
  });

  const sum = data.lulcSummary || {};
  $("manifest").innerHTML = [
    ["Study area", "Greater Rajshahi · 26 units · 755,192 ha"],
    ["Epochs", "1987/88 · 1994/95 · 2004/05 · 2014/15 · 2024/25"],
    ["Model agreement", `${fmt(100 * (sum.accuracy?.agreement_worldcover_2025 || 0), 1)}% vs WorldCover`],
    ["Change window", "1988–2023"],
    ["Food security", "Not measured — requires primary survey"],
  ].map(([k, v]) => `<div><span class="k">${k}</span><span>${v}</span></div>`).join("");
}

function downloadCSV(kind, data) {
  let rows = [];
  if (kind === "upazila") {
    rows = data.upazilas.features.map(f => ({
      upazila: f.properties.upazila, district: f.properties.district,
      rainfall_mm: f.properties.p_annual, heat_days_35: f.properties.heat_days_35,
      dry_spell_days: f.properties.cdd_monsoon, spi12: f.properties.spi12,
      changed_pct: f.properties.share_changed, median_year: f.properties.median_year,
      cropland_ha: f.properties.c1, orchard_ha: f.properties.c2, water_ha: f.properties.c4,
    }));
  } else if (kind === "lulc") {
    rows = Object.entries(data.lulcArea?.area || {}).flatMap(([e, v]) =>
      Object.entries(v).map(([c, ha]) => ({ epoch: e, class: c, area_ha: ha })));
  } else {
    rows = (data.changeSeries?.annual || []).map(r => ({ year: r.year, type: r.name, area_ha: r.area_ha }));
  }
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const csv = [cols.join(",")].concat(rows.map(r => cols.map(c => r[c] ?? "").join(","))).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = `rajshahi_${kind}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function resizeAll() {
  resizeMap();
  document.querySelectorAll(".view.active .js-plotly-plot").forEach(p => { try { Plotly.Plots.resize(p); } catch {} });
}
