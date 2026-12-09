/* Boot, navigation, language and detail-level controls. */
import { loadAll } from "./data.js?v=11";
import { state, set, subscribe } from "./state.js?v=11";
import { setLang, applyI18n, t } from "./i18n.js?v=11";
import { initMap } from "./maps.js?v=11";
import {
  renderOverview, renderLand, renderTiming, renderClimate, renderDistrict, renderUpazila,
  renderDrivers, renderMethods, resizeAll,
} from "./views.js?v=11";

const RENDER = {
  overview: renderOverview, land: renderLand, timing: renderTiming,
  climate: renderClimate, district: renderDistrict, upazila: renderUpazila,
  drivers: renderDrivers, methods: renderMethods,
};

let data = null;
const rendered = new Set();

function render(view = state.view) {
  if (!data || !RENDER[view]) return;
  RENDER[view](data);
  rendered.add(view);
}

function activate(view) {
  set({ view });
  document.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x.dataset.view === view));
  document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === `view-${view}`));
  requestAnimationFrame(() => {
    resizeAll();
    render(view);
    resizeAll();
  });
}

async function boot() {
  data = await loadAll();
  applyI18n();
  initMap(data.upazilas);

  document.querySelectorAll(".tab").forEach(tab => {
    tab.addEventListener("click", () => activate(tab.dataset.view));
  });

  document.querySelectorAll("#lang-toggle .seg-btn").forEach(b => b.addEventListener("click", () => {
    if (state.lang === b.dataset.lang) return;
    document.querySelectorAll("#lang-toggle .seg-btn").forEach(x => x.classList.toggle("active", x === b));
    setLang(b.dataset.lang);
    set({ lang: b.dataset.lang });
    applyI18n();
    rendered.clear();
    render(state.view);
  }));

  document.getElementById("ov-metric").addEventListener("change", e => {
    set({ metric: e.target.value });
    render("overview");
  });

  document.querySelectorAll("#spi-toggle .seg-btn").forEach(b => b.addEventListener("click", () => {
    set({ spi: b.dataset.spi });
    render("climate");
  }));

  document.querySelectorAll("#tm-toggle .seg-btn").forEach(b => b.addEventListener("click", () => {
    set({ timingMap: b.dataset.map });
    render("timing");
  }));

  document.getElementById("print-btn").addEventListener("click", () => window.print());

  subscribe(patch => {
    if (!data) return;
    if (patch.upazila !== undefined && state.view === "upazila") render("upazila");
    if (patch.district !== undefined && state.view === "district") render("district");
  });

  window.addEventListener("resize", () => {
    clearTimeout(window.__rz);
    window.__rz = setTimeout(() => { resizeAll(); render(state.view); }, 200);
  });

  activate("overview");
}

boot().catch(err => {
  console.error(err);
  document.querySelector("main").innerHTML =
    `<div class="card"><h2>Could not load the dashboard data</h2>
     <p class="body-text">${err.message}</p></div>`;
});
