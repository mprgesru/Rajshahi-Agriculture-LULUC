/* MapLibre choropleth with the bundled local tiles. */
import { set } from "./state.js?v=10";
import { t, fmt } from "./i18n.js?v=10";

const SEQ = ["#d3e8ec", "#a5cdd6", "#74b0bd", "#4493a3", "#227080", "#0f4f5c"];
let map = null;
let joined = null;

export function initMap(features) {
  joined = features;
  map = new maplibregl.Map({
    container: "map-overview",
    style: {
      version: 8,
      sources: {
        osm: {
          type: "raster", tileSize: 256, minzoom: 6, maxzoom: 10,
          bounds: [87.85, 23.95, 89.30, 25.35],
          tiles: ["tiles/{z}/{x}/{y}.png"],
          attribution: "© OpenStreetMap contributors",
        },
      },
      layers: [
        { id: "bg", type: "background", paint: { "background-color": "#e6eef0" } },
        { id: "osm", type: "raster", source: "osm",
          paint: { "raster-opacity": 0.9, "raster-saturation": -0.4, "raster-contrast": 0.02 } },
      ],
    },
    center: [88.55, 24.66], zoom: 7.6, minZoom: 6.4, maxZoom: 12,
    attributionControl: false,
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  map.addControl(new maplibregl.AttributionControl({ compact: true }));

  map.on("style.load", () => {
    map.addSource("upazilas", { type: "geojson", data: joined });
    map.addLayer({ id: "up-fill", type: "fill", source: "upazilas",
      paint: { "fill-color": "#9fc0c7", "fill-opacity": 0.62 } });
    map.addLayer({ id: "up-halo", type: "line", source: "upazilas",
      paint: { "line-color": "#ffffff", "line-width": 3.2 } });
    map.addLayer({ id: "up-line", type: "line", source: "upazilas",
      paint: { "line-color": "#5f7d88", "line-width": 0.9 } });

    map.on("mousemove", "up-fill", e => {
      map.getCanvas().style.cursor = "pointer";
      if (e.features.length) map.setFilter("up-halo", ["==", ["get", "upazila"], e.features[0].properties.upazila]);
    });
    map.on("mouseleave", "up-fill", () => {
      map.getCanvas().style.cursor = "";
      map.setFilter("up-halo", ["==", ["get", "upazila"], ""]);
    });
    map.on("click", "up-fill", e => {
      const p = e.features[0].properties;
      set({ upazila: p.upazila, view: "upazila" });
      document.querySelector('.tab[data-view="upazila"]')?.click();
      new maplibregl.Popup({ closeButton: false, offset: 8 }).setLngLat(e.lngLat)
        .setHTML(`<strong>${p.upazila}</strong><br>${p.district || ""}<br>
          ${t("up.rain")}: ${fmt(p.p_annual)} mm<br>
          ${t("up.heat")}: ${fmt(p.heat_days_35)}`)
        .addTo(map);
    });
  });
  return map;
}

export function colorMap(metric) {
  if (!map || !joined) return null;
  const feats = joined.features.filter(f => Number.isFinite(f.properties[metric]));
  if (!feats.length) return null;
  const vals = feats.map(f => f.properties[metric]).sort((a, b) => a - b);
  const q = p => vals[Math.min(vals.length - 1, Math.floor(p * (vals.length - 1)))];
  const lo = q(0.02), hi = q(0.98);
  const colors = {};
  feats.forEach(f => {
    const tt = (f.properties[metric] - lo) / ((hi - lo) || 1);
    colors[f.properties.upazila] = ramp(tt);
  });
  map.setPaintProperty("up-fill", "fill-color",
    ["match", ["get", "upazila"], ...Object.entries(colors).flat(), "#dfe9ec"]);
  map.setPaintProperty("up-fill", "fill-opacity", 0.92);
  return { lo, hi };
}

function ramp(tt) {
  tt = Math.max(0, Math.min(1, tt));
  const x = tt * (SEQ.length - 1), i = Math.floor(x), f = x - i;
  const a = hex(SEQ[i]), b = hex(SEQ[Math.min(i + 1, SEQ.length - 1)]);
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * f)},${Math.round(a[1] + (b[1] - a[1]) * f)},${Math.round(a[2] + (b[2] - a[2]) * f)})`;
}
function hex(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }

export function legend(container, range, unit = "") {
  const el = document.getElementById(container);
  if (!el || !range) { if (el) el.innerHTML = ""; return; }
  el.innerHTML = `<span>${fmt(range.lo)}${unit}</span>
    <span class="ramp" style="background:linear-gradient(90deg,${SEQ.join(",")})"></span>
    <span>${fmt(range.hi)}${unit}</span>`;
}

export function resizeMap() { if (map) map.resize(); }
