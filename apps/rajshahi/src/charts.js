/* Chart layer: Plotly for analytical charts, D3 for bespoke visuals. */
import { t, fmt } from "./i18n.js?v=11";

export const CLASS_COLORS = {
  cropland: "#E8C547", orchard: "#2E7D32", built: "#B23A48",
  water: "#1E88E5", wetland: "#4FC3F7", bare: "#A1887F",
};
export const TYPE_COLORS = {
  veg_gain: "#2E7D32", veg_loss: "#C9622F", water: "#1E88E5", built: "#B23A48",
};
const CFG = { displayModeBar: false, responsive: true };

function baseLayout(extra = {}) {
  return {
    margin: { l: 52, r: 16, t: 8, b: 36 },
    font: { family: "Inter, Noto Sans Bengali, system-ui, sans-serif", size: 11.5, color: "#3a5563" },
    paper_bgcolor: "rgba(0,0,0,0)", plot_bgcolor: "rgba(0,0,0,0)",
    hoverlabel: { bgcolor: "#0f2430", font: { color: "#fff", size: 11.5 } },
    ...extra,
  };
}
function ax(title = "", extra = {}) {
  return {
    title: title ? { text: title, font: { size: 10.5, color: "#6b8492" } } : undefined,
    gridcolor: "#eef3f5", zerolinecolor: "#dde7ec", tickfont: { size: 10 },
    ...extra,
  };
}
const el = id => document.getElementById(id);
const cls = (k, short = true) => t(`class.${short ? "short." : ""}${k}`);

/* ---------------------------------------------------------------- Plotly */
export function plotComposition(target, lulcArea) {
  const share = lulcArea?.share; if (!share) return;
  const epochs = Object.keys(share);
  const classes = ["cropland", "orchard", "wetland", "water", "built", "bare"];
  const traces = classes.map(c => ({
    type: "bar", name: cls(c), x: epochs, y: epochs.map(e => share[e]?.[c] ?? 0),
    marker: { color: CLASS_COLORS[c] },
    hovertemplate: `%{x}: %{y:.1f}%<extra>${cls(c)}</extra>`,
  }));
  Plotly.newPlot(target, traces, baseLayout({
    barmode: "stack", height: 240,
    xaxis: ax(""), yaxis: ax("", { range: [0, 100] }),
    legend: { orientation: "h", y: -0.28, font: { size: 9.5 } },
  }), CFG);
}

export function plotMatrix(transitions, lulcArea) {
  const elm = el("matrix"); if (!elm || !transitions) return;
  const eps = Object.keys(lulcArea?.area || {});
  const a = eps[0], b = eps[eps.length - 1];
  const sub = transitions.filter(x => String(x.epoch_from) === a && String(x.epoch_to) === b);
  const keys = ["cropland", "orchard", "water", "wetland", "built", "bare"];
  const mat = keys.map(f => keys.map(g => {
    const r = sub.find(x => x.from_name === f && x.to_name === g);
    return r ? r.area_ha : 0;
  }));
  const z = mat.map(r => r.map(v => Math.log10(v + 1)));
  Plotly.newPlot("matrix", [{
    type: "heatmap", z, x: keys.map(k => cls(k)), y: keys.map(k => cls(k)), customdata: mat,
    colorscale: [[0, "#f4f9fa"], [0.2, "#cfe6ea"], [0.45, "#7fb5c1"], [0.7, "#2f8496"], [1, "#0b3d47"]],
    zmin: 0, zmax: Math.max(1, ...z.flat()),
    hovertemplate: "%{y} → %{x}: %{customdata:,.0f} ha<extra></extra>",
    colorbar: { title: { text: "ha", font: { size: 10 } }, thickness: 10, len: .75,
      tickvals: [0, 1, 2, 3, 4, 5], ticktext: ["0", "10", "100", "1k", "10k", "100k"], tickfont: { size: 9 } },
  }], baseLayout({ height: 330, margin: { l: 100, r: 10, t: 6, b: 80 },
    xaxis: ax("", { tickangle: -30 }), yaxis: ax("", { autorange: "reversed" }) }), CFG);
}

export function plotSPI(monthly, spiKey) {
  const elm = el("spi"); if (!elm || !monthly) return;
  const years = [...new Set(monthly.time.map(d => d.slice(0, 4)))];
  const z = years.map(y => Array.from({ length: 12 }, (_, m) => {
    const i = monthly.time.indexOf(`${y}-${String(m + 1).padStart(2, "0")}-01`);
    return i >= 0 ? monthly[spiKey][i] : null;
  }));
  Plotly.newPlot("spi", [{
    type: "heatmap", z, x: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], y: years,
    zmin: -2.5, zmax: 2.5,
    colorscale: [[0, "#8c2f39"], [.25, "#c9622f"], [.5, "#f4efe6"], [.75, "#6fb3bf"], [1, "#12505f"]],
    hovertemplate: "%{y} %{x}: %{z:.2f}<extra></extra>",
    colorbar: { title: { text: "SPI", font: { size: 10 } }, thickness: 10, len: .7, tickfont: { size: 9 } },
  }], baseLayout({ height: 410, margin: { l: 50, r: 10, t: 6, b: 32 },
    xaxis: ax("", { type: "category", dtick: 1, showgrid: false }), yaxis: ax("", { autorange: "reversed", dtick: 5, showgrid: false }) }), CFG);
}

export function plotSeasonal(annual) {
  if (!annual) return;
  Plotly.newPlot("seasonal", [
    { type: "scatter", mode: "lines", name: t("season.monsoon"), x: annual.year, y: annual.p_monsoon, line: { color: "#12505f", width: 2 } },
    { type: "scatter", mode: "lines", name: t("season.premonsoon"), x: annual.year, y: annual.p_premonsoon, line: { color: "#1d7a8c", width: 1.5 } },
    { type: "scatter", mode: "lines", name: t("season.winter"), x: annual.year, y: annual.p_winter, line: { color: "#c9622f", width: 1.5 } },
  ], baseLayout({ height: 270, xaxis: ax(""), yaxis: ax("mm"),
    legend: { orientation: "h", y: -0.2, font: { size: 10 } } }), CFG);
}

export function plotHeat(annual) {
  if (!annual) return;
  Plotly.newPlot("heat", [
    { type: "bar", name: "≥35 °C", x: annual.year, y: annual.heat_days_35, marker: { color: "#e0a26b" } },
    { type: "bar", name: "≥38 °C", x: annual.year, y: annual.heat_days_38, marker: { color: "#b23a48" } },
    { type: "scatter", mode: "lines", name: t("up.dry"), x: annual.year, y: annual.cdd_monsoon,
      yaxis: "y2", line: { color: "#12505f", width: 1.6, dash: "dot" } },
  ], baseLayout({ height: 270, barmode: "stack", xaxis: ax(""), yaxis: ax("days"),
    yaxis2: { overlaying: "y", side: "right", showgrid: false, tickfont: { size: 9.5 },
      title: { text: "dry days", font: { size: 9.5 } } },
    legend: { orientation: "h", y: -0.22, font: { size: 9.5 } } }), CFG);
}

export function plotScatter(features, selected, onSelect) {
  const elm = el("scatter"); if (!elm) return;
  const rows = features.filter(f => Number.isFinite(f.properties.p_annual) && Number.isFinite(f.properties.heat_days_35));
  Plotly.newPlot("scatter", [{
    type: "scatter", mode: "markers",
    x: rows.map(f => f.properties.p_annual), y: rows.map(f => f.properties.heat_days_35),
    text: rows.map(f => f.properties.upazila),
    customdata: rows.map(f => f.properties.share_changed ?? 0),
    marker: {
      size: rows.map(f => 8 + 0.25 * (f.properties.share_changed || 0)),
      color: rows.map(f => f.properties.share_changed || 0),
      colorscale: [[0, "#cfe6ea"], [1, "#12505f"]], showscale: true,
      colorbar: { title: { text: "% changed", font: { size: 9.5 } }, thickness: 9, len: .7, tickfont: { size: 9 } },
      line: { width: 0.6, color: "#fff" }, opacity: .9,
    },
    hovertemplate: "%{text}<br>Rain %{x:,.0f} mm · heat %{y:,.0f} d<br>change %{customdata:.1f}%<extra></extra>",
  }], baseLayout({ height: 330, xaxis: ax("annual rainfall (mm)"), yaxis: ax("heat days ≥35 °C") }), CFG);
  elm.removeAllListeners?.("plotly_click");
  elm.on("plotly_click", d => { const u = d.points[0].text; if (u) onSelect(u); });
}

export function plotPie(changeSeries) {
  const elm = el("tm-pie"); if (!elm || !changeSeries?.annual) return;
  const sums = {};
  const TYPES = { 1: "veg_gain", 2: "veg_loss", 3: "water", 4: "built" };
  changeSeries.annual.forEach(r => {
    const k = TYPES[r.type] || r.type;
    sums[k] = (sums[k] || 0) + r.area_ha;
  });
  const labels = ["veg_gain", "veg_loss", "water", "built"];
  Plotly.newPlot("tm-pie", [{
    type: "pie", hole: .55,
    labels: labels.map(k => t(`type.${k}`)), values: labels.map(k => sums[k] || 0),
    marker: { colors: labels.map(k => TYPE_COLORS[k]) },
    textinfo: "percent", hovertemplate: "%{label}: %{value:,.0f} ha<extra></extra>",
  }], baseLayout({ height: 240, margin: { l: 8, r: 8, t: 8, b: 8 },
    legend: { orientation: "h", y: -0.12, font: { size: 9.5 } } }), CFG);
}

export function plotRainfall(annual) {
  if (!annual) return;
  const mean = annual.p_annual.reduce((s, v) => s + (v || 0), 0) / annual.p_annual.filter(v => v).length;
  Plotly.newPlot("rainfall", [
    { type: "bar", x: annual.year, y: annual.p_annual, name: "", marker: { color: annual.p_annual.map(v => v < mean ? "#c9622f" : "#1d7a8c") },
      hovertemplate: "%{x}: %{y:,.0f} mm<extra></extra>" },
  ], baseLayout({ height: 240, showlegend: false, xaxis: ax(""), yaxis: ax("mm/year"),
    shapes: [{ type: "line", x0: annual.year[0], x1: annual.year[annual.year.length - 1], y0: mean, y1: mean,
      line: { color: "#0f2430", width: 1, dash: "dot" } }] }), CFG);
}

export function plotDistrictComposition(features, onSelect) {
  const districts = [...new Set(features.map(f => f.properties.district))].sort();
  const classes = ["cropland", "orchard", "wetland", "water", "built", "bare"];
  const totals = {}, shares = {};
  districts.forEach(d => {
    const fs = features.filter(f => f.properties.district === d);
    const sum = c => fs.reduce((s, f) => s + (f.properties[c] || 0), 0);
    totals[d] = classes.reduce((s, c) => s + sum("c" + (classes.indexOf(c) + 1)), 0) || 1;
    shares[d] = {};
    classes.forEach((c, i) => { shares[d][c] = 100 * sum("c" + (i + 1)) / totals[d]; });
  });
  const traces = classes.map(c => ({
    type: "bar", name: cls(c), x: districts.map(d => t(`district.${d}`)), y: districts.map(d => shares[d][c]),
    marker: { color: CLASS_COLORS[c] }, customdata: districts,
    hovertemplate: `%{x}: %{y:.1f}%<extra>${cls(c)}</extra>`,
  }));
  Plotly.newPlot("dist-comp", traces, baseLayout({ barmode: "stack", height: 260,
    margin: { l: 44, r: 10, t: 6, b: 74 },
    xaxis: ax("", { tickfont: { size: 9.5 } }), yaxis: ax("", { range: [0, 100] }),
    legend: { orientation: "h", y: -0.42, font: { size: 9 } } }), CFG);
  const elm = el("dist-comp");
  elm.on("plotly_click", d => {
    const name = d.points?.[0]?.customdata;
    if (name && onSelect) onSelect(name);
  });
}

export function driverScatter(target, rows, xKey, yKey, xTitle, yTitle, onSelect) {
  const pts = rows.filter(r => Number.isFinite(r[xKey]) && Number.isFinite(r[yKey]));
  Plotly.newPlot(target, [{
    type: "scatter", mode: "markers", x: pts.map(r => r[xKey]), y: pts.map(r => r[yKey]),
    text: pts.map(r => r.upazila),
    marker: { size: 7, color: "#1d7a8c", opacity: .8, line: { width: .6, color: "#fff" } },
    hovertemplate: "%{text}<br>" + xTitle + " %{x:.1f} · " + yTitle + " %{y:.1f}<extra></extra>",
  }], baseLayout({ height: 300, xaxis: ax(xTitle), yaxis: ax(yTitle) }), CFG);
  const elm = el(target);
  elm.on("plotly_click", d => { const u = d.points[0].text; if (u && onSelect) onSelect(u); });
}

export function barRanking(target, rows, key, unit, color = "#1d7a8c") {
  const arr = rows.filter(r => Number.isFinite(r[key])).sort((a, b) => b[key] - a[key]).slice(0, 14).reverse();
  Plotly.newPlot(target, [{
    type: "bar", orientation: "h", x: arr.map(r => r[key]), y: arr.map(r => r.upazila),
    marker: { color }, hovertemplate: "%{y}: %{x:,.1f}" + unit + "<extra></extra>",
  }], baseLayout({ height: 320, margin: { l: 130, r: 12, t: 6, b: 30 },
    xaxis: ax(unit), yaxis: ax("", { automargin: true }) }), CFG);
}

/* ------------------------------------------------------------------- D3 */
export function slopeChart(lulcArea) {
  const host = el("slope"); if (!host || !lulcArea?.share) return;
  host.innerHTML = "";
  const share = lulcArea.share;
  const eps = Object.keys(share);
  const a = eps[0], b = eps[eps.length - 1];
  const rows = [
    { key: "cropland", a: share[a].cropland || 0, b: share[b].cropland || 0 },
    { key: "orchard", a: share[a].orchard || 0, b: share[b].orchard || 0 },
    { key: "water", a: share[a].water || 0, b: share[b].water || 0 },
    { key: "other", a: (share[a].built || 0) + (share[a].wetland || 0) + (share[a].bare || 0),
      b: (share[b].built || 0) + (share[b].wetland || 0) + (share[b].bare || 0) },
  ];
  const W = host.clientWidth || 520, H = host.clientHeight || 280;
  const m = { t: 18, r: 66, b: 22, l: 96 };
  const svg = d3.select(host).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", "100%").attr("height", "100%");
  const x = d3.scalePoint().domain([a, b]).range([m.l, W - m.r]);
  const y = d3.scaleLinear().domain([0, 100]).range([H - m.b, m.t]);
  svg.append("g").attr("transform", `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x).tickSize(0)).call(g => g.select(".domain").attr("stroke", "#dde7ec"));
  svg.append("text").attr("x", W - m.r + 4).attr("y", m.t + 2).attr("font-size", 9.5).attr("fill", "#6b8492").text("% of area");

  const dodge = (vals) => {
    const order = vals.map((v, i) => [i, v]).sort((p, q) => p[1] - q[1]);
    let last = -1e9;
    const out = new Array(vals.length);
    order.forEach(([i, v]) => { const yv = Math.max(v, last + 13); out[i] = yv; last = yv; });
    return out;
  };
  const ya = dodge(rows.map(d => y(d.a)));
  const yb = dodge(rows.map(d => y(d.b)));

  rows.forEach((d, i) => {
    const col = CLASS_COLORS[d.key] || "#8a9ba3";
    const g = svg.append("g");
    g.append("path").attr("d", d3.line().x(p => x(p[0])).y(p => y(p[1]))([[a, d.a], [b, d.b]]))
      .attr("fill", "none").attr("stroke", col).attr("stroke-width", 2.4).attr("stroke-linecap", "round");
    g.append("circle").attr("cx", x(a)).attr("cy", y(d.a)).attr("r", 3).attr("fill", col);
    g.append("circle").attr("cx", x(b)).attr("cy", y(d.b)).attr("r", 3).attr("fill", col);
    g.append("text").attr("x", x(a) - 9).attr("y", ya[i] + 3).attr("text-anchor", "end")
      .attr("font-size", 10).attr("fill", "#3a5563").text(`${cls(d.key)} ${fmt(d.a, 1)}%`);
    g.append("text").attr("x", x(b) + 9).attr("y", yb[i] + 3)
      .attr("font-size", 10).attr("fill", col).attr("font-weight", 600).text(`${fmt(d.b, 1)}%`);
  });
}

export function sankey(transitions, lulcArea) {
  const host = el("sankey"); if (!host || !transitions) return;
  host.innerHTML = "";
  const eps = Object.keys(lulcArea?.area || {});
  const a = eps[0], b = eps[eps.length - 1];
  const sub = transitions.filter(x => String(x.epoch_from) === a && String(x.epoch_to) === b && x.from_name !== x.to_name);
  const links = sub.map(x => ({
    source: x.from_name, target: x.to_name, area: x.area_ha, value: Math.sqrt(x.area_ha),
  })).filter(l => l.area >= 200).sort((p, q) => q.area - p.area).slice(0, 14);

  const sources = [...new Set(links.map(l => l.source))];
  const targets = [...new Set(links.map(l => l.target))];
  const nodes = [
    ...sources.map(k => ({ id: `L:${k}`, key: k })),
    ...targets.map(k => ({ id: `R:${k}`, key: k })),
  ];
  const W = host.clientWidth || 520, H = host.clientHeight || 250;
  const svg = d3.select(host).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", "100%").attr("height", "100%");

  const graph = d3.sankey().nodeId(d => d.id).nodeWidth(8).nodePadding(8)
    .extent([[92, 12], [W - 74, H - 12]])({
      nodes: nodes.map(n => ({ ...n })),
      links: links.map(l => ({ source: `L:${l.source}`, target: `R:${l.target}`, value: l.value, area: l.area, from: l.source })),
    });

  svg.append("g").selectAll("path").data(graph.links).join("path")
    .attr("d", d3.sankeyLinkHorizontal())
    .attr("fill", "none")
    .attr("stroke", d => CLASS_COLORS[d.from] || "#999")
    .attr("stroke-opacity", .32)
    .attr("stroke-width", d => Math.max(1, d.width))
    .append("title")
    .text(d => `${cls(d.from)} → ${cls(d.target)}: ${fmt(d.area)} ha`);

  const node = svg.append("g").selectAll("g").data(graph.nodes).join("g");
  node.append("rect").attr("x", d => d.x0).attr("y", d => d.y0)
    .attr("width", d => d.x1 - d.x0).attr("height", d => Math.max(2, d.y1 - d.y0))
    .attr("fill", d => CLASS_COLORS[d.key] || "#999").attr("rx", 2);
  node.append("text").attr("x", d => d.x0 < W / 2 ? d.x0 - 5 : d.x1 + 5)
    .attr("y", d => (d.y0 + d.y1) / 2).attr("dy", "0.35em")
    .attr("text-anchor", d => d.x0 < W / 2 ? "end" : "start")
    .attr("font-size", 9.5).attr("fill", "#3a5563")
    .text(d => cls(d.key));
}

export function cumulative(changeSeries, year, onYear) {
  const host = el("cumulative"); if (!host || !changeSeries?.annual) return;
  host.innerHTML = "";
  const years = [...new Set(changeSeries.annual.map(d => d.year))].sort((p, q) => p - q);
  const per = years.map(y => changeSeries.annual.filter(d => d.year === y).reduce((s, d) => s + d.area_ha, 0));
  let run = 0;
  const cum = per.map(v => (run += v));
  const total = cum[cum.length - 1] || 1;

  const W = host.clientWidth || 520, H = host.clientHeight || 270;
  const m = { t: 12, r: 14, b: 28, l: 52 };
  const svg = d3.select(host).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", "100%").attr("height", "100%");
  const x = d3.scaleLinear().domain(d3.extent(years)).range([m.l, W - m.r]);
  const y = d3.scaleLinear().domain([0, total]).nice().range([H - m.b, m.t]);

  svg.append("g").attr("transform", `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(6).tickFormat(d3.format("d")));
  svg.append("g").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickFormat(d => d3.format("~s")(d)));

  const area = d3.area().x((d, i) => x(years[i])).y0(H - m.b).y1(d => y(d)).curve(d3.curveMonotoneX);
  svg.append("path").datum(cum).attr("fill", "rgba(29,122,140,.14)").attr("d", area);
  svg.append("path").datum(cum).attr("fill", "none").attr("stroke", "#12505f").attr("stroke-width", 2)
    .attr("d", d3.line().x((d, i) => x(years[i])).y(d => y(d)).curve(d3.curveMonotoneX));

  const chosen = year ?? years[years.length - 1];
  const ci = Math.max(0, years.indexOf(Math.min(...years.filter(v => v >= chosen))));
  const cx = x(chosen), cy = y(cum[ci] ?? 0);
  svg.append("line").attr("x1", cx).attr("x2", cx).attr("y1", m.t).attr("y2", H - m.b)
    .attr("stroke", "#c9622f").attr("stroke-dasharray", "4 3").attr("stroke-width", 1.3);
  svg.append("circle").attr("cx", cx).attr("cy", cy).attr("r", 4).attr("fill", "#c9622f");

  const overlay = svg.append("rect").attr("x", m.l).attr("y", m.t)
    .attr("width", W - m.l - m.r).attr("height", H - m.t - m.b)
    .attr("fill", "transparent").style("cursor", "crosshair");
  overlay.on("click", ev => {
    const [mx] = d3.pointer(ev);
    const yr = Math.round(x.invert(mx));
    if (Number.isFinite(yr)) onYear(yr);
  });
}
