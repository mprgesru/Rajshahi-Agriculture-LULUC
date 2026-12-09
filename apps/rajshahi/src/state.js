/* Shared application state with a tiny pub/sub. */
export const state = {
  lang: "en",
  mode: "simple",
  view: "overview",
  upazila: null,
  district: null,
  metric: "c1",
  epoch: "2025",
  spi: "spi3",
  timingMap: "year",
  year: null,
};

const subs = new Set();
export function set(patch) {
  Object.assign(state, patch);
  subs.forEach(fn => fn(patch));
}
export function subscribe(fn) { subs.add(fn); }
