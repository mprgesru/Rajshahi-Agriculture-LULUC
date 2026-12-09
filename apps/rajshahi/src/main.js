/* Boot, navigation, language and detail-level controls. */
import { loadAll } from "./data.js";
import { state, set, subscribe } from "./state.js";
import { setLang, applyI18n, t } from "./i18n.js";
import { initMap } from "./maps.js";
import {
  renderOverview, renderLand, renderTiming, renderClimate, renderUpazila, renderMethods, resizeAll,
} from "./views.js";

const RENDER = {
  overview: renderOverview, land: renderLand, timing: renderTiming,
  climate: renderClimate, upazila: renderUpazila, methods: renderMethods,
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

  document.querySelectorAll("#mode-toggle .seg-btn").forEach(b => b.addEventListener("click", () => {
    if (state.mode === b.dataset.mode) return;
    document.querySelectorAll("#mode-toggle .seg-btn").forEach(x => x.classList.toggle("active", x === b));
    document.body.classList.toggle("mode-expert", b.dataset.mode === "expert");
    document.body.classList.toggle("mode-simple", b.dataset.mode === "simple");
    set({ mode: b.dataset.mode });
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
