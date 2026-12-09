/* Load every pipeline artifact once and join the upazila attributes. */
const get = async (p) => {
  try {
    const r = await fetch(p, { cache: "no-cache" });
    return r.ok ? await r.json() : null;
  } catch { return null; }
};

export async function loadAll() {
  const [up, clim, lulc, chg, ctx, monthly, annual, area, trans, changeSeries,
         upAnnual, lulcBounds, annualBounds, lulcSummary, climateSummary, changeSummary, contextSummary] =
    await Promise.all([
      get("data/layers/upazilas.geojson"),
      get("data/layers/upazila_climate.geojson"),
      get("data/layers/upazila_lulc.geojson"),
      get("data/layers/upazila_change.geojson"),
      get("data/layers/upazila_context.geojson"),
      get("data/series/monthly_climate.json"),
      get("data/series/annual_climate.json"),
      get("data/series/lulc_area.json"),
      get("data/series/transitions.json"),
      get("data/series/change_year.json"),
      get("data/series/upazila_annual.json"),
      get("data/lulc/bounds.json"),
      get("data/annual/bounds.json"),
      get("data/lulc_summary.json"),
      get("data/climate_summary.json"),
      get("data/annual_summary.json"),
      get("data/context_summary.json"),
    ]);

  const key = f => `${f.properties.upazila}|${f.properties.district}`;
  const climMap = new Map((clim?.features || []).map(f => [key(f), f.properties]));
  const lulcMap = new Map((lulc?.features || []).map(f => [key(f), f.properties]));
  const chgMap = new Map((chg?.features || []).map(f => [key(f), f.properties]));
  const ctxMap = new Map((ctx?.features || []).map(f => [key(f), f.properties]));

  const joined = JSON.parse(JSON.stringify(up || { type: "FeatureCollection", features: [] }));
  joined.features.forEach(f => {
    Object.assign(f.properties, climMap.get(key(f)) || {}, lulcMap.get(key(f)) || {},
                  chgMap.get(key(f)) || {}, ctxMap.get(key(f)) || {});
  });

  return { upazilas: joined, monthly, annual, lulcArea: area, transitions: trans,
           changeSeries, upazilaAnnual: upAnnual, lulcBounds, annualBounds,
           lulcSummary, climateSummary, changeSummary, contextSummary };
}
