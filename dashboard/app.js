/* Plant siting dashboard.
 *
 * Everything here is built at runtime from the CSVs the Python scripts write,
 * so changing data never needs a rebuild: re-run update.py and reload.
 *   - each plant CSV row becomes a Plant object carrying every column
 *   - enrichment CSVs (transmission, NASA POWER resource) are merged in by Plant ID
 *   - county / state grid-mix CSVs are joined on state + county
 *   - truck_routes.csv carries WKT line geometry
 * Serve the repo folder over HTTP (python -m http.server) — browsers block
 * fetch() from file:// pages.
 */
"use strict";

// ---------------------------------------------------------------- config ----
const FILES = {
  retired: "retired_plants_truck_proximity.csv",
  idle: "idle_fossil_plants.csv",
  coal: "coal_plants_truck_proximity.csv",
  retiredTx: "retired_plants_transmission.csv",
  idleTx: "idle_plants_transmission.csv",
  coalTx: "coal_plants_transmission.csv",
  resource: "site_resource.csv",
  gridEm: "plant_grid_emissions.csv",
  cambium: "plant_cambium.csv",
  community: "plant_community.csv",
  camProfile: "cambium_hourly_profile.csv",
  countyMix: "county_grid_mix.csv",
  stateMix: "state_grid_mix.csv",
  trucks: "truck_routes.csv",
};

// Plant CSVs -> Plant objects. `build` maps a row to the shared fields; every
// raw column is kept on the object as well.
const PLANT_SOURCES = [
  { file: FILES.retired, build: r => ({ category: "retired", mw: r.coal_mw, fuel: "coal", year: r.retired_yr }) },
  { file: FILES.idle, build: r => ({ category: "idle", mw: r.idle_fossil_mw, fuel: r.main_fuel, year: r.planned_retirement_yr }) },
  { file: FILES.coal, build: r => ({
      category: { "No retirement date": "none", "Retiring by 2030": "by2030", "Retiring 2031+": "after2030" }[r.status] ?? "none",
      mw: r.coal_mw, fuel: "coal", year: r.first_ret }) },
];
// Extra columns joined by Plant ID (existing columns are never overwritten).
const ENRICH = [FILES.retiredTx, FILES.idleTx, FILES.coalTx, FILES.resource, FILES.gridEm, FILES.cambium, FILES.community];

// Emissions screening constants: keep in step with scripts/grid_emissions.py.
const DIESEL_KG_MI = 10.21 / 6.5;          // EPA diesel factor / AFDC Class 8 mpg
const EV_KWH_MI = 2.0 * 1.1;               // NACFE Class 8 BEV x charging losses
const BREAK_EVEN_G_KWH = DIESEL_KG_MI * 1000 / EV_KWH_MI;
const MILES_PER_TRUCK = 150;               // assumed miles of driving each served truck gets from one stop
// Which grid-emission figure drives "CO2 avoided per truck-mile".
const CLIMATE_SRC = {
  egrid:   { label: "eGRID 2023 average (today)", short: "today's grid", col: "co2_avoided_kg_mi_egrid", g: "egrid_co2e_g_kwh_delivered" },
  cambium: { label: "Cambium marginal, 2027–46", short: "2027–46 marginal", col: "co2_avoided_kg_mi_cambium", g: "cambium_lrmer_g_kwh" },
  smart:   { label: "Cambium marginal, swap station charging in the 12 cleanest hours", short: "2027–46, smart charging", col: "co2_avoided_kg_mi_cambium_smart", g: "cambium_lrmer_smart_g_kwh" },
};
const clamp01 = v => Math.min(1, Math.max(0, v));

const CATEGORIES = [
  { id: "retired", label: "Retired coal (2015+)", color: "--s1" },
  { id: "idle", label: "Idle coal / gas / oil", color: "--s2" },
  { id: "by2030", label: "Coal, retiring by 2030", color: "--s3" },
  { id: "after2030", label: "Coal, retiring 2031+", color: "--s4", darkText: true },
  { id: "none", label: "Coal, no retirement date", color: "--neutral" },
];
const CAT = Object.fromEntries(CATEGORIES.map(c => [c.id, c]));
const FUELS = ["coal", "gas", "oil"];
const IDLE_STATUS = { OS: "Out of service (not returning next year)", OA: "Out of service (returning next year)", SB: "Standby / backup" };

const MIX = [
  { id: "coal", label: "Coal", color: "--s1" }, { id: "gas", label: "Gas", color: "--s2" },
  { id: "oil", label: "Oil", color: "--s3" }, { id: "nuclear", label: "Nuclear", color: "--s4" },
  { id: "hydro", label: "Hydro", color: "--s5" }, { id: "wind", label: "Wind", color: "--s6" },
  { id: "solar", label: "Solar", color: "--s7" }, { id: "storage", label: "Storage", color: "--s8" },
  { id: "other", label: "Geothermal / bio / other", color: "--neutral", cols: ["geothermal", "bio_other"] },
];

const num = (d = 0) => v => v == null ? null : v.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });
// Every column the UI can show, sort on, filter on or color by.
const FIELDS = {
  name:     { label: "Plant", get: p => p.plant, text: true },
  category: { label: "Type", get: p => CAT[p.category].label, text: true },
  state:    { label: "State", get: p => p.state, text: true },
  county:   { label: "County", get: p => p.county, text: true },
  fuel:     { label: "Fuel", get: p => p.fuel, text: true },
  mw:       { label: "Capacity (MW)", get: p => p.mw, fmt: num(0) },
  year:     { label: "Retired / planned", get: p => p.year, fmt: v => v == null ? null : String(Math.round(v)) },
  dist:     { label: "Freight route (mi)", get: p => p.mi_to_freight_net, fmt: num(1), lowerBetter: true },
  trucks:   { label: "Max trucks/day ≤10 mi", get: p => p.max_trucks_day_10mi, fmt: num(0) },
  // queried with no line found -> 0 kV; never queried -> null (no data)
  kv:       { label: "Max kV ≤1 mi", get: p => p.max_kv ?? (p.n_lines_1mi === 0 ? 0 : null), fmt: v => v === 0 ? "none" : num(0)(v) },
  ghi:      { label: "Solar GHI (kWh/m²/day)", get: p => p.ghi_kwh_m2_day, fmt: num(2) },
  dni:      { label: "Solar DNI (kWh/m²/day)", get: p => p.dni_kwh_m2_day, fmt: num(2) },
  wind100:  { label: "Wind 100 m est. (m/s)", get: p => p.wind_100m_ms_est, fmt: num(1) },
  wind50:   { label: "Wind 50 m (m/s)", get: p => p.wind_50m_ms, fmt: num(1) },
  temp:     { label: "Mean temp (°C)", get: p => p.temp_c, fmt: num(1) },
  cRenew:   { label: "County renewable %", get: p => p.countyMix?.renewable_pct, fmt: num(0) },
  cFossil:  { label: "County fossil %", get: p => p.countyMix?.fossil_pct, fmt: num(0) },
  sRenew:   { label: "State renewable %", get: p => p.stateMix?.renewable_pct, fmt: num(0) },
  gridG:    { label: "Grid CO₂e today (g/kWh)", get: p => p.egrid_co2e_g_kwh_delivered, fmt: num(0), lowerBetter: true },
  camG:     { label: "Marginal CO₂e 2027–46 (g/kWh)", get: p => p.cambium_lrmer_g_kwh, fmt: num(0), lowerBetter: true },
  camSmart: { label: "Marginal CO₂e, smart charging (g/kWh)", get: p => p.cambium_lrmer_smart_g_kwh, fmt: num(0), lowerBetter: true },
  avoid:    { label: "CO₂ avoided (kg/truck-mi)", get: p => p[CLIMATE_SRC[state.climateSrc].col], fmt: num(2) },
  co2Day:   { label: "Potential CO₂ avoided (t/day)", fmt: num(0), get: p => {
              const a = FIELDS.avoid.get(p);
              return isNum(a) && isNum(p.max_trucks_day_10mi) ? p.max_trucks_day_10mi * a * MILES_PER_TRUCK / 1000 : null; } },
  svi:      { label: "Social vulnerability (SVI pctl)", get: p => isNum(p.svi_overall) ? 100 * p.svi_overall : null, fmt: num(0) },
  unemp:    { label: "Unemployment %", get: p => p.unemployment_pct, fmt: num(1) },
  pov:      { label: "Below 150% poverty %", get: p => p.poverty150_pct, fmt: num(1) },
  feas:     { label: "Feasibility", get: p => p.groupScore?.feas, fmt: num(0) },
  climate:  { label: "Climate", get: p => p.groupScore?.climate, fmt: num(0) },
  benefit:  { label: "Benefit", get: p => p.groupScore?.benefit, fmt: num(0) },
  coverage: { label: "Score data", get: p => p.nWeighted ? p.nHave / p.nWeighted : null,
              fmt: v => v == null ? null : `${Math.round(100 * v)}%` },
  score:    { label: "Suitability score", get: p => p.score, fmt: num(0) },
};
const TABLE_COLS = ["name", "category", "state", "county", "fuel", "mw", "year", "dist", "trucks", "kv", "ghi", "wind100", "gridG", "avoid",
                    "svi", "feas", "climate", "benefit", "score", "coverage"];
const SORTABLE = ["score", "feas", "climate", "benefit", "co2Day", "avoid", "gridG", "camG", "camSmart", "svi", "unemp", "pov",
                  "mw", "ghi", "dni", "wind100", "trucks", "dist", "kv", "cRenew", "sRenew", "coverage", "year", "name", "state"];
const COLOR_BY = [["category", "Plant type"], ["score", "Suitability score"], ["feas", "Feasibility score"], ["climate", "Climate score"],
                  ["benefit", "Benefit score"], ["gridG", "Grid CO₂e today (eGRID)"], ["camG", "Marginal CO₂e 2027–46 (Cambium)"],
                  ["co2Day", "Potential CO₂ avoided"], ["svi", "Social vulnerability"], ["ghi", "Solar GHI"],
                  ["wind100", "Wind speed (100 m est.)"], ["trucks", "Truck traffic nearby"]];

// Threshold sliders. dir "min" keeps plants >= value, "max" keeps <= value.
const RANGES = [
  { f: "mw", dir: "min", label: "Min capacity (MW)", step: 10, init: 20 },
  { f: "dist", dir: "max", label: "Max distance to freight route (mi)", step: 0.5 },
  { f: "trucks", dir: "min", label: "Min trucks/day within 10 mi", step: 250 },
  { f: "kv", dir: "min", label: "Min transmission kV within 1 mi", step: 5 },
  { f: "ghi", dir: "min", label: "Min solar GHI (kWh/m²/day)", step: 0.05 },
  { f: "wind100", dir: "min", label: "Min wind 100 m (m/s)", step: 0.1 },
  { f: "gridG", dir: "max", label: "Max grid CO₂e today (g/kWh)", step: 10 },
  { f: "feas", dir: "min", label: "Feasibility gate (min score)", step: 5, min: 0, max: 100 },
  { f: "benefit", dir: "min", label: "Min benefit score", step: 5, min: 0, max: 100 },
];

// Score groups (analysis.md, "Full proposed score"). Each factor is scored
// 0–1, by percentile rank among all plants or, for physical quantities with a
// meaningful scale, against fixed limits (`fixed`). Group score = weighted
// average of its factors. Suitability = Feasibility + Climate factors
// together; Benefit is kept apart and plotted against Feasibility.
const GROUPS = [
  { id: "feas", label: "Feasibility", q: "Will a hub work here?", inScore: true, factors: [
    { f: "trucks", label: "Truck traffic", init: 1 },
    { f: "dist", label: "Freight-route proximity", init: 1 },
    { f: "kv", label: "Transmission voltage", init: 1 },
    { f: "mw", label: "Site capacity", init: 0 },
  ] },
  { id: "climate", label: "Climate", q: "Does it cut emissions?", inScore: true, factors: [
    // 0 at break-even with diesel (or worse), 1 at a zero-carbon grid
    { f: "avoid", label: "CO₂ avoided per truck-mile", init: 2, fixed: v => clamp01(v / DIESEL_KG_MI) },
    { f: "ghi", label: "Solar resource", init: 1 },
    { f: "wind100", label: "Wind resource", init: 1 },
  ] },
  { id: "benefit", label: "Benefit", q: "Who gains?", factors: [
    { f: "svi", label: "Social vulnerability (SVI)", init: 1, fixed: v => v / 100 },  // already a national percentile
    { f: "unemp", label: "Unemployment", init: 1 },
    { f: "pov", label: "Poverty", init: 1 },
    { f: "mw", label: "Fossil MW lost or at risk (tax base)", init: 1 },
  ] },
];
const WEIGHTS = GROUPS.flatMap(g => g.factors.map(x => ({ ...x, group: g.id, key: `${g.id}:${x.f}` })));

const TRUCK_BINS = [
  { id: "t1", label: "1,000–2,500", min: 1000, max: 2500, w: 1, o: 0.35, on: true },
  { id: "t2", label: "2,500–5,000", min: 2500, max: 5000, w: 2, o: 0.5, on: true },
  { id: "t3", label: "5,000+", min: 5000, max: Infinity, w: 3.2, o: 0.65, on: true },
];

// ----------------------------------------------------------------- state ----
const state = {
  plants: [], filtered: [], selected: null,
  search: "", cats: new Set(CATEGORIES.map(c => c.id)), fuels: new Set(FUELS), stateCode: "",
  ranges: {}, weights: Object.fromEntries(WEIGHTS.map(w => [w.key, w.init])), climateSrc: "egrid",
  sortField: "score", sortDir: -1, colorBy: "category", typeMetric: "count",
  profiles: new Map(),
};
const $ = s => document.querySelector(s);
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const show = (f, p) => { const v = FIELDS[f].get(p); return v == null || v === "" ? null : FIELDS[f].fmt ? FIELDS[f].fmt(v) : v; };
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const isNum = v => typeof v === "number" && Number.isFinite(v);

// ------------------------------------------------------------- data load ----
function loadCSV(path, optional = false) {
  return new Promise((resolve, reject) => Papa.parse(path, {
    download: true, header: true, dynamicTyping: true, skipEmptyLines: true,
    complete: r => resolve(r.data),
    error: e => optional ? resolve([]) : reject(new Error(`${path}: ${e.message || e}`)),
  }));
}

class Plant {
  constructor(row, shared) {
    Object.assign(this, row, shared);
    this.id = row["Plant ID"];
    this.uid = `${shared.category}-${this.id}`;
  }
  merge(row) { for (const [k, v] of Object.entries(row)) if (!(k in this) || this[k] == null) this[k] = v; }
}

async function loadAll() {
  const plantRows = await Promise.all(PLANT_SOURCES.map(s => loadCSV(s.file)));
  const [enrich, countyMix, stateMix, trucks, profile] = await Promise.all([
    Promise.all(ENRICH.map(f => loadCSV(f, true))),
    loadCSV(FILES.countyMix, true), loadCSV(FILES.stateMix, true), loadCSV(FILES.trucks, true), loadCSV(FILES.camProfile, true),
  ]);
  for (const r of profile) {
    if (!state.profiles.has(r.cambium_gea)) state.profiles.set(r.cambium_gea, Array(24).fill(null));
    state.profiles.get(r.cambium_gea)[r.hour] = r.lrmer_g_kwh;
  }

  const plants = [];
  PLANT_SOURCES.forEach((src, i) => {
    for (const row of plantRows[i]) if (row["Plant ID"] != null) plants.push(new Plant(row, src.build(row)));
  });
  // A coal plant whose units are all idle is shown once, as idle.
  const idleIds = new Set(plants.filter(p => p.category === "idle").map(p => p.id));
  const out = plants.filter(p => p.category === "idle" || p.category === "retired" || !idleIds.has(p.id));

  const byId = new Map();
  for (const p of out) (byId.get(p.id) ?? byId.set(p.id, []).get(p.id)).push(p);
  for (const rows of enrich) for (const r of rows) for (const p of byId.get(r["Plant ID"]) ?? []) p.merge(r);

  const cIdx = new Map(countyMix.map(r => [`${r.state}|${r.county}`, r]));
  const sIdx = new Map(stateMix.map(r => [r.state, r]));
  for (const p of out) { p.countyMix = cIdx.get(`${p.state}|${p.county}`) ?? null; p.stateMix = sIdx.get(p.state) ?? null; }
  return { plants: out, trucks };
}

// --------------------------------------------------------------- scoring ----
function percentileRank(f) {
  const vals = state.plants.map(p => FIELDS[f].get(p)).filter(isNum).sort((a, b) => a - b);
  return v => {
    if (!isNum(v) || vals.length < 2) return null;
    let lo = 0, hi = vals.length;               // count of values < v
    while (lo < hi) { const m = (lo + hi) >> 1; vals[m] < v ? lo = m + 1 : hi = m; }
    let r = lo; while (r < vals.length && vals[r] === v) r++;
    const pct = ((lo + r - 1) / 2) / (vals.length - 1);   // mid-rank for ties
    return FIELDS[f].lowerBetter ? 1 - pct : pct;
  };
}

function computeScores() {
  const scale = {};
  for (const w of WEIGHTS) {
    const rank = w.fixed ? null : percentileRank(w.f);
    scale[w.key] = v => !isNum(v) ? null : w.fixed ? w.fixed(v) : rank(v);
  }
  for (const p of state.plants) {
    // A factor with no data counts as the worst (0), so missing data can
    // never lift a plant above one that was measured. Coverage records how
    // many weighted factors each plant actually had.
    const acc = Object.fromEntries(GROUPS.map(g => [g.id, { sum: 0, wsum: 0 }]));
    p.scoreMissing = []; p.factorScore = {}; p.nHave = 0; p.nWeighted = 0;
    for (const w of WEIGHTS) {
      const wt = state.weights[w.key];
      const r = scale[w.key](FIELDS[w.f].get(p));
      p.factorScore[w.key] = r;
      if (!wt) continue;
      p.nWeighted++;
      if (r == null) p.scoreMissing.push(`${w.label.toLowerCase()} (${GROUPS.find(g => g.id === w.group).label.toLowerCase()})`);
      else p.nHave++;
      acc[w.group].sum += wt * (r ?? 0); acc[w.group].wsum += wt;
    }
    p.groupScore = Object.fromEntries(GROUPS.map(g => [g.id, acc[g.id].wsum ? Math.round(100 * acc[g.id].sum / acc[g.id].wsum) : null]));
    const inScore = GROUPS.filter(g => g.inScore).map(g => acc[g.id]);
    const ws = inScore.reduce((s, a) => s + a.wsum, 0);
    p.score = ws ? Math.round(100 * inScore.reduce((s, a) => s + a.sum, 0) / ws) : null;
  }
}

// ------------------------------------------------------------- filtering ----
function applyFilters() {
  const q = state.search.trim().toLowerCase();
  state.filtered = state.plants.filter(p => {
    if (!state.cats.has(p.category) || !state.fuels.has(p.fuel)) return false;
    if (state.stateCode && p.state !== state.stateCode) return false;
    if (q && ![p.plant, p.owner, p.county, p.state, p.nearest_freight_rte].some(s => s && String(s).toLowerCase().includes(q))) return false;
    for (const r of RANGES) {
      const cur = state.ranges[r.f];
      if (!cur || !cur.active) continue;
      const v = FIELDS[r.f].get(p);
      if (!isNum(v)) return false;
      if (r.dir === "min" ? v < cur.value : v > cur.value) return false;
    }
    return true;
  });
  const f = FIELDS[state.sortField], d = state.sortDir;
  state.filtered.sort((a, b) => {
    const x = f.get(a), y = f.get(b);
    if (x == null || x === "") return 1;
    if (y == null || y === "") return -1;
    return (f.text ? String(x).localeCompare(String(y)) : x - y) * d;
  });
}

// ------------------------------------------------------------------- map ----
let map, baseLayer, plantLayer;
const truckLayers = {};
const markers = new Map();

function initMap(trucks) {
  map = L.map("map", { preferCanvas: true, minZoom: 3, zoomSnap: 0.5 }).fitBounds([[24.5, -124.8], [49.4, -66.9]]);
  setBasemap();
  const renderer = L.canvas({ padding: 0.5 });
  const groups = Object.fromEntries(TRUCK_BINS.map(b => [b.id, []]));
  for (const t of trucks) {
    if (!t.wkt) continue;
    const bin = TRUCK_BINS.find(b => t.trucks_day >= b.min && t.trucks_day < b.max);
    if (!bin) continue;
    groups[bin.id].push(L.polyline(parseWKT(t.wkt), { renderer, color: css("--truck"), weight: bin.w, opacity: bin.o, interactive: true })
      .bindTooltip(`${esc(t.route) || "Route"} · ${t.trucks_day.toLocaleString()} trucks/day`, { sticky: true }));
  }
  for (const b of TRUCK_BINS) { truckLayers[b.id] = L.layerGroup(groups[b.id]); if (b.on) truckLayers[b.id].addTo(map); }
  plantLayer = L.layerGroup().addTo(map);
}

function setBasemap() {
  const dark = isDark();
  if (baseLayer) map.removeLayer(baseLayer);
  baseLayer = L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_${dark ? "Dark" : "Light"}_Gray_Base/MapServer/tile/{z}/{y}/{x}`,
    { maxZoom: 16, attribution: "Basemap © Esri, HERE, Garmin, © OpenStreetMap contributors" }).addTo(map);
  baseLayer.bringToBack();
}

// WKT LINESTRING / MULTILINESTRING -> Leaflet lat/lng arrays
function parseWKT(w) {
  return (w.match(/\([^()]+\)/g) || []).map(part => part.slice(1, -1).split(",").map(pt => {
    const [x, y] = pt.trim().split(/\s+/).map(Number);
    return [y, x];
  }));
}

const radius = mw => Math.max(3.5, Math.sqrt(mw || 0) / 3);

function colorScale() {
  if (state.colorBy === "category") return { color: p => css(CAT[p.category].color) };
  const f = FIELDS[state.colorBy];
  const vals = state.plants.map(p => f.get(p)).filter(isNum).sort((a, b) => a - b);
  const q = [0.2, 0.4, 0.6, 0.8].map(t => vals[Math.floor(t * (vals.length - 1))]);
  const steps = ["--seq-1", "--seq-2", "--seq-3", "--seq-4", "--seq-5"].map(css);
  const better = v => f.lowerBetter ? -v : v;
  return {
    steps, q, f, min: vals[0], max: vals[vals.length - 1],
    color: p => {
      const v = f.get(p);
      if (!isNum(v)) return css("--neutral");
      let i = q.filter(t => v > t).length;
      return steps[f.lowerBetter ? 4 - i : i] ?? steps[0];
    },
  };
}

function renderMap() {
  plantLayer.clearLayers(); markers.clear();
  const scale = colorScale();
  const surface = css("--surface");
  [...state.filtered].sort((a, b) => b.mw - a.mw).forEach(p => {
    if (!isNum(p.lat) || !isNum(p.lon)) return;
    const m = L.circleMarker([p.lat, p.lon], {
      radius: radius(p.mw), color: surface, weight: 1.5, fillColor: scale.color(p), fillOpacity: 0.9,
    }).bindTooltip(`<b>${esc(p.plant)}</b><br>${esc(CAT[p.category].label)} · ${show("mw", p) ?? "—"} MW`)
      .on("click", () => select(p, false));
    m.addTo(plantLayer); markers.set(p.uid, m);
  });
  highlightMarker();
  renderLegend(scale);
}

function highlightMarker() {
  for (const [uid, m] of markers) {
    const sel = state.selected?.uid === uid;
    m.setStyle({ color: sel ? css("--ink") : css("--surface"), weight: sel ? 3 : 1.5 });
    if (sel) m.bringToFront();
  }
}

function renderLegend(scale) {
  const el = $("#map-legend");
  if (state.colorBy === "category") {
    el.innerHTML = `<div class="field-label">Plant type · size ∝ MW</div>` + CATEGORIES.filter(c => state.cats.has(c.id))
      .map(c => `<div class="item"><span class="dot" style="background:${css(c.color)}"></span>${c.label}</div>`).join("");
  } else {
    const f = scale.f;
    const steps = f.lowerBetter ? [...scale.steps].reverse() : scale.steps;
    el.innerHTML = `<div class="field-label">${f.label}</div>
      <div class="ramp">${steps.map(s => `<span style="background:${s}"></span>`).join("")}</div>
      <div class="ends"><span>${f.fmt(f.lowerBetter ? scale.max : scale.min)}</span>
      <span>${f.fmt(f.lowerBetter ? scale.min : scale.max)}</span></div>
      <div class="item" style="margin-top:4px"><span class="dot" style="background:${css("--neutral")}"></span>No data</div>
      <div class="note" style="margin:2px 0 0">Darker = ${f.lowerBetter ? "closer" : "higher"} · quintiles of all plants</div>`;
  }
}

// ---------------------------------------------------------------- charts ----
Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
Chart.defaults.font.size = 12;
const charts = {};

function chartTheme() {
  Chart.defaults.color = css("--ink-2");
  Chart.defaults.borderColor = css("--grid");
}
function axes(horizontal, valueTitle) {
  const val = { grid: { color: css("--grid") }, border: { display: false }, beginAtZero: true,
    ticks: { color: css("--muted") }, title: valueTitle ? { display: true, text: valueTitle, color: css("--muted") } : undefined };
  const cat = { grid: { display: false }, border: { color: css("--axis") }, ticks: { color: css("--ink-2"), autoSkip: false } };
  return horizontal ? { x: val, y: cat } : { x: cat, y: val };
}
const tooltip = { backgroundColor: () => css("--surface"), titleColor: () => css("--ink"), bodyColor: () => css("--ink-2"),
  borderColor: () => css("--axis"), borderWidth: 1, padding: 8, boxPadding: 4 };

function upsert(id, config) {
  if (charts[id]) { charts[id].data = config.data; charts[id].options = config.options; charts[id].update("none"); return; }
  charts[id] = new Chart(document.getElementById(id), config);
}

function barConfig(labels, values, colors, { horizontal = true, title, onClick, fmt = v => v.toLocaleString("en-US", { maximumFractionDigits: 0 }) } = {}) {
  return {
    type: "bar",
    data: { labels, datasets: [{ data: values, backgroundColor: colors, borderRadius: 4, borderSkipped: false, maxBarThickness: 26, categoryPercentage: 0.8 }] },
    options: {
      indexAxis: horizontal ? "y" : "x", maintainAspectRatio: false, animation: false,
      scales: axes(horizontal, title),
      plugins: { legend: { display: false }, tooltip: { ...tooltip, callbacks: { label: c => " " + fmt(c.raw) + (title ? " " + title : "") } } },
      onClick: onClick ? (e, els) => els.length && onClick(els[0].index) : undefined,
      onHover: (e, els) => { e.native.target.style.cursor = onClick && els.length ? "pointer" : "default"; },
    },
  };
}

function renderCharts() {
  chartTheme();
  const P = state.filtered;
  const sum = (arr, f) => arr.reduce((s, p) => s + (isNum(f(p)) ? f(p) : 0), 0);

  // plants by type
  const cats = CATEGORIES.filter(c => state.cats.has(c.id));
  const mwMode = state.typeMetric === "mw";
  upsert("c-type", barConfig(cats.map(c => c.label),
    cats.map(c => { const g = P.filter(p => p.category === c.id); return mwMode ? sum(g, p => p.mw) : g.length; }),
    cats.map(c => css(c.color)),
    { title: mwMode ? "MW" : "plants", onClick: i => { state.cats = new Set([cats[i].id]); syncChecks(); update(); } }));

  // by fuel
  const fuels = FUELS.filter(f => state.fuels.has(f));
  upsert("c-fuel", barConfig(fuels.map(f => f[0].toUpperCase() + f.slice(1)), fuels.map(f => sum(P.filter(p => p.fuel === f), p => p.mw)),
    css("--s1"), { title: "MW" }));

  // top states
  const byState = {};
  for (const p of P) byState[p.state] = (byState[p.state] || 0) + (p.mw || 0);
  const top = Object.entries(byState).sort((a, b) => b[1] - a[1]).slice(0, 12);
  upsert("c-state", barConfig(top.map(t => t[0]), top.map(t => t[1]), css("--s1"),
    { title: "MW", onClick: i => { state.stateCode = top[i][0]; $("#f-state").value = state.stateCode; update(); } }));

  // solar vs wind scatter
  const pts = P.filter(p => isNum(p.ghi_kwh_m2_day) && isNum(p.wind_100m_ms_est));
  const sel = state.selected;
  upsert("c-scatter", {
    type: "scatter",
    data: { datasets: [
      { data: pts.map(p => ({ x: p.ghi_kwh_m2_day, y: p.wind_100m_ms_est, p })), backgroundColor: css("--s1") + "b3",
        borderColor: css("--surface"), borderWidth: 1, pointRadius: 4, pointHoverRadius: 6, pointHitRadius: 6 },
      ...(sel && isNum(sel.ghi_kwh_m2_day) ? [{ data: [{ x: sel.ghi_kwh_m2_day, y: sel.wind_100m_ms_est, p: sel }],
        backgroundColor: css("--ink"), borderColor: css("--surface"), borderWidth: 2, pointRadius: 7 }] : []),
    ] },
    options: {
      maintainAspectRatio: false, animation: false,
      scales: {
        x: { title: { display: true, text: "Solar GHI (kWh/m²/day)", color: css("--muted") }, grid: { color: css("--grid") }, border: { color: css("--axis") } },
        y: { title: { display: true, text: "Wind 100 m est. (m/s)", color: css("--muted") }, grid: { color: css("--grid") }, border: { display: false } },
      },
      plugins: { legend: { display: false }, tooltip: { ...tooltip, callbacks: {
        title: c => c[0].raw.p.plant, label: c => ` ${c.raw.x.toFixed(2)} kWh/m²/day · ${c.raw.y.toFixed(1)} m/s · ${c.raw.p.state}` } } },
      onClick: (e, els, chart) => els.length && select(chart.data.datasets[els[0].datasetIndex].data[els[0].index].p, true),
      onHover: (e, els) => { e.native.target.style.cursor = els.length ? "pointer" : "default"; },
    },
  });

  // score histogram
  const bins = Array.from({ length: 10 }, (_, i) => i * 10);
  const counts = bins.map(b => P.filter(p => isNum(p.score) && p.score >= b && (b === 90 ? p.score <= 100 : p.score < b + 10)).length);
  upsert("c-score", barConfig(bins.map(b => `${b}–${b + (b === 90 ? 10 : 9)}`), counts, css("--s1"), { horizontal: false, title: "plants" }));

  renderFeasBenefit(P, sel);
  renderMixSummary(P);
}

// Feasibility (x) vs Benefit (y). The guide lines sit at the feasibility gate
// (when set, else 50) and at benefit 50; the upper-right box is the shortlist.
function guides() {
  const g = state.ranges.feas, b = state.ranges.benefit;
  return { x: g?.active ? g.value : 50, y: b?.active ? b.value : 50 };
}
const quadrantPlugin = {
  id: "quadrant",
  beforeDatasetsDraw(chart) {
    if (chart.canvas.id !== "c-fb") return;
    const { ctx, chartArea: a, scales: { x, y } } = chart, gl = guides();
    const gx = x.getPixelForValue(gl.x), gy = y.getPixelForValue(gl.y);
    ctx.save();
    ctx.fillStyle = css("--s3") + "1f";
    ctx.fillRect(gx, a.top, a.right - gx, gy - a.top);
    ctx.strokeStyle = css("--axis"); ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(gx, a.top); ctx.lineTo(gx, a.bottom); ctx.moveTo(a.left, gy); ctx.lineTo(a.right, gy); ctx.stroke();
    ctx.setLineDash([]); ctx.fillStyle = css("--ink-2"); ctx.font = `600 11px ${Chart.defaults.font.family}`;
    ctx.textAlign = "right"; ctx.fillText("Shortlist", a.right - 6, a.top + 14);
    ctx.restore();
  },
};
Chart.register(quadrantPlugin);

function renderFeasBenefit(P, sel) {
  const pts = P.filter(p => isNum(p.groupScore?.feas) && isNum(p.groupScore?.benefit));
  const gl = guides();
  const short = pts.filter(p => p.groupScore.feas >= gl.x && p.groupScore.benefit >= gl.y).length;
  $("#fb-note").textContent = `${short.toLocaleString()} of ${pts.length.toLocaleString()} plants shown fall in the shortlist box. ` +
    `Color = plant type. Move the "Feasibility gate" and "Min benefit score" thresholds to shift the box.`;
  const cats = CATEGORIES.filter(c => state.cats.has(c.id));
  upsert("c-fb", {
    type: "scatter",
    data: { datasets: [
      ...cats.map(c => ({ label: c.label, data: pts.filter(p => p.category === c.id).map(p => ({ x: p.groupScore.feas, y: p.groupScore.benefit, p })),
        backgroundColor: css(c.color) + "c0", borderColor: css("--surface"), borderWidth: 1, pointRadius: 4, pointHoverRadius: 6, pointHitRadius: 6 })),
      ...(sel && isNum(sel.groupScore?.feas) && isNum(sel.groupScore?.benefit) ? [{ label: "Selected",
        data: [{ x: sel.groupScore.feas, y: sel.groupScore.benefit, p: sel }],
        backgroundColor: css("--ink"), borderColor: css("--surface"), borderWidth: 2, pointRadius: 7 }] : []),
    ] },
    options: {
      maintainAspectRatio: false, animation: false,
      scales: {
        x: { min: 0, max: 100, title: { display: true, text: "Feasibility score →", color: css("--muted") }, grid: { color: css("--grid") }, border: { color: css("--axis") } },
        y: { min: 0, max: 100, title: { display: true, text: "Benefit score →", color: css("--muted") }, grid: { color: css("--grid") }, border: { display: false } },
      },
      plugins: { legend: { display: false }, tooltip: { ...tooltip, callbacks: {
        title: c => c[0].raw.p.plant,
        label: c => ` Feasibility ${c.raw.x} · Benefit ${c.raw.y} · Climate ${c.raw.p.groupScore.climate ?? "—"} · ${c.raw.p.state}` } } },
      onClick: (e, els, chart) => els.length && select(chart.data.datasets[els[0].datasetIndex].data[els[0].index].p, true),
      onHover: (e, els) => { e.native.target.style.cursor = els.length ? "pointer" : "default"; },
    },
  });
}

// 24-hour Cambium marginal-emission profile for the selected plant's region.
function renderProfile(p) {
  if (charts["c-profile"]) { charts["c-profile"].destroy(); delete charts["c-profile"]; }
  const prof = state.profiles.get(p.cambium_gea), el = document.getElementById("c-profile");
  if (!prof || !el) return;
  const clean = new Set(prof.map((v, h) => [v, h]).sort((a, b) => a[0] - b[0]).slice(0, 12).map(x => x[1]));
  const cfg = barConfig(prof.map((_, h) => String(h)), prof, prof.map((_, h) => css(clean.has(h) ? "--s3" : "--neutral")),
    { horizontal: false, title: "g/kWh", fmt: v => Math.round(v).toLocaleString() });
  cfg.options.scales.x.ticks = { ...cfg.options.scales.x.ticks, autoSkip: true, maxRotation: 0, callback: (v, i) => i % 3 ? "" : `${i}h` };
  cfg.options.plugins.tooltip.callbacks.title = c => `${c[0].label}:00 local time`;
  charts["c-profile"] = new Chart(el, cfg);
}

function mixParts(row) {
  if (!row) return null;
  return MIX.map(m => ({ ...m, mw: (m.cols || [m.id]).reduce((s, c) => s + (row[`mw_${c}`] || 0), 0) }));
}
function mixBar(parts, total) {
  return `<div class="mixbar" role="img" aria-label="${parts.filter(p => p.mw > 0).map(p => `${p.label} ${(100 * p.mw / total).toFixed(0)}%`).join(", ")}">` +
    parts.filter(p => p.mw > 0).map(p => `<span style="flex:${p.mw};background:${css(p.color)}" title="${p.label}: ${(100 * p.mw / total).toFixed(1)}% (${Math.round(p.mw).toLocaleString()} MW)"></span>`).join("") + "</div>";
}
function mixLegend(parts, total) {
  return `<div class="mixlegend">${parts.filter(p => p.mw > 0).map(p => `<span><i style="background:${css(p.color)}"></i>${p.label} ${(100 * p.mw / total).toFixed(0)}%</span>`).join("")}</div>`;
}

function renderMixSummary(P) {
  const withMix = P.filter(p => p.countyMix);
  const el = $("#mix-summary");
  if (!withMix.length) { el.innerHTML = `<p class="note">No county grid-mix data for these plants.</p>`; return; }
  // average of each county's percentage shares (each plant's county counts once per plant)
  const parts = MIX.map(m => ({ ...m, mw: withMix.reduce((s, p) => s + (m.cols || [m.id]).reduce((t, c) => t + (p.countyMix[`pct_${c}`] || 0), 0), 0) / withMix.length }));
  const total = parts.reduce((s, p) => s + p.mw, 0);
  el.innerHTML = mixBar(parts, total) + `<table>${parts.filter(p => p.mw > 0.05).sort((a, b) => b.mw - a.mw)
    .map(p => `<tr><td><span class="mixlegend"><span><i style="background:${css(p.color)}"></i>${p.label}</span></span></td><td>${p.mw.toFixed(1)}%</td></tr>`).join("")}</table>
    <p class="note">${withMix.length} of ${P.length} plants have county data.</p>`;
}

// ----------------------------------------------------------------- table ----
function renderTable() {
  const thead = $("#table thead"), tbody = $("#table tbody");
  thead.innerHTML = "<tr>" + TABLE_COLS.map(c => {
    const f = FIELDS[c], on = state.sortField === c;
    return `<th data-f="${c}" class="${f.text ? "" : "num"} ${on ? "sorted" : ""}" aria-sort="${on ? (state.sortDir > 0 ? "ascending" : "descending") : "none"}">${f.label}${on ? (state.sortDir > 0 ? " ↑" : " ↓") : ""}</th>`;
  }).join("") + "</tr>";
  tbody.innerHTML = state.filtered.map(p => `<tr data-uid="${p.uid}" class="${state.selected?.uid === p.uid ? "sel" : ""}">` + TABLE_COLS.map(c => {
    const v = show(c, p), f = FIELDS[c];
    if (c === "category") return `<td><span class="dot" style="display:inline-block;vertical-align:-1px;margin-right:6px;background:${css(CAT[p.category].color)}"></span>${esc(v)}</td>`;
    return `<td class="${c === "name" ? "name" : f.text ? "" : "num"}">${v == null ? '<span class="na">—</span>' : esc(v)}</td>`;
  }).join("") + "</tr>").join("");
  $("#table-title").textContent = `Plants (${state.filtered.length.toLocaleString()})`;
}

// ---------------------------------------------------------------- detail ----
function select(p, pan) {
  state.selected = p;
  renderDetail();
  $("#detail").scrollTop = 0;
  highlightMarker();
  document.querySelectorAll("#table tbody tr").forEach(tr => tr.classList.toggle("sel", tr.dataset.uid === p.uid));
  renderCharts();
  if (pan && isNum(p.lat)) map.flyTo([p.lat, p.lon], Math.max(map.getZoom(), 8), { duration: 0.6 });
}

// Non-CSV properties kept on each Plant (left out of "All CSV fields" and the export).
const DERIVED = ["countyMix", "stateMix", "uid", "scoreMissing", "groupScore", "factorScore", "nHave", "nWeighted"];

function scoreBlock(p) {
  const bar = v => v == null ? '<span class="na">no data</span>'
    : `<span class="sbar"><i style="width:${Math.round(100 * v)}%"></i></span>${Math.round(100 * v)}`;
  return GROUPS.map(g => {
    const rows = g.factors.filter(x => state.weights[`${g.id}:${x.f}`]).map(x =>
      `<tr><td>${x.label}</td><td>${bar(p.factorScore?.[`${g.id}:${x.f}`])}</td></tr>`).join("");
    return `<tr class="grp"><td>${g.label} <span class="q">${g.q}</span></td><td><b>${p.groupScore?.[g.id] ?? "—"}</b></td></tr>${rows}`;
  }).join("") + `<tr class="grp"><td>Burden <span class="q">Who could be harmed?</span></td><td><span class="na">not yet mapped</span></td></tr>`;
}

function renderDetail() {
  const p = state.selected, el = $("#detail");
  if (!p) return;
  const avoidRow = (label, col) => {
    const a = p[col];
    if (!isNum(a)) return "";
    const pct = Math.round(100 * a / DIESEL_KG_MI);
    return row(label, a > 0 ? `${a.toFixed(2)} kg/mi (${pct}% below diesel)` : `<span style="color:${css("--s8")}">${a.toFixed(2)} kg/mi: no better than diesel</span>`);
  };
  const g = v => isNum(v) ? `${Math.round(v).toLocaleString()} g/kWh` : null;
  const c = CAT[p.category];
  const row = (k, v) => v == null || v === "" ? "" : `<tr><td>${k}</td><td>${v}</td></tr>`;
  const kv = rows => rows.join("") ? `<table class="kv">${rows.join("")}</table>` : "";
  const mixBlock = (title, mix) => {
    const parts = mixParts(mix);
    if (!parts) return `<h4>${title}</h4><p class="note">No operating generators listed here in EIA-860M.</p>`;
    return `<h4>${title} · ${Math.round(mix.total_mw).toLocaleString()} MW, ${mix.n_plants} plants</h4>${mixBar(parts, mix.total_mw)}${mixLegend(parts, mix.total_mw)}`;
  };
  const raw = Object.entries(p).filter(([k, v]) => !DERIVED.includes(k) && v != null && v !== "")
    .map(([k, v]) => row(esc(k), esc(typeof v === "number" ? +v.toFixed(4) : v))).join("");

  el.innerHTML = `
    <h3>${esc(p.plant)}</h3>
    <div class="sub">${esc(p.county ?? "")}${p.county ? " County, " : ""}${esc(p.state)} · ${esc(p.owner ?? "")}</div>
    <span class="tag ${c.darkText ? "dark-text" : ""}" style="background:${css(c.color)}">${c.label}</span>
    ${isNum(p.score) ? `<span class="tag" style="background:${css("--ink-2")};color:${css("--surface")}">Score ${p.score}</span>` : ""}
    <h4>Scores (0–100)</h4><table class="kv scores">${scoreBlock(p)}</table>
    <p class="note">Suitability ${p.score ?? "—"} = Feasibility + Climate factors. ${p.nHave ?? 0} of ${p.nWeighted ?? 0} weighted factors had data.</p>
    <h4>Plant</h4>${kv([
      row(p.category === "idle" ? "Idle fossil capacity" : "Coal capacity", show("mw", p) + " MW"),
      row("Main fuel", p.fuel),
      row("Idle status", IDLE_STATUS[p.main_status]),
      row("Units", p.n_idle_units ?? p.n_units),
      row(p.category === "retired" ? "Retired" : "First planned retirement", show("year", p) ?? (p.category === "retired" ? null : "None announced")),
      row("Score note", p.scoreMissing?.length ? `No data for ${p.scoreMissing.join(", ")}, counted as worst` : null),
      row("Other operating MW (non-fossil)", p.other_operating_mw ? show("mw", { mw: p.other_operating_mw }) : null),
    ])}
    <h4>Solar &amp; wind (NASA POWER, 2001–2025 mean)</h4>${kv([
      row("Solar GHI", show("ghi", p) && show("ghi", p) + " kWh/m²/day"),
      row("Solar DNI", show("dni", p) && show("dni", p) + " kWh/m²/day"),
      row("Clearness index", p.clearness_index),
      row("Wind 50 m", show("wind50", p) && show("wind50", p) + " m/s"),
      row("Wind 100 m (est.)", show("wind100", p) && show("wind100", p) + " m/s"),
      row("Mean air temp", show("temp", p) && show("temp", p) + " °C"),
    ]) || `<p class="note">No data.</p>`}
    <h4>Grid &amp; freight access</h4>${kv([
      row("Transmission ≤1 mi", p.n_lines_1mi == null ? "Not queried" : p.n_lines_1mi ? `up to ${show("kv", p)} kV (${p.n_lines_1mi} segments)` : "None mapped"),
      row("Voltages", p.voltages_kv),
      row("Nearest freight route", p.mi_to_freight_net == null ? null : `${esc(p.nearest_freight_rte ?? "—")} (${show("dist", p)} mi)`),
      row("Busiest segment ≤10 mi", p.max_trucks_day_10mi == null ? null : p.max_trucks_day_10mi ? show("trucks", p) + " trucks/day" : "None ≥1,000/day"),
    ])}
    <h4>Grid emissions &amp; CO₂ avoided</h4>${kv([
      row("eGRID subregion", p.egrid_subregion ? `${esc(p.egrid_subregion)} (${esc(p.egrid_subregion_name)})` : null),
      row("Average today (eGRID 2023, delivered)", g(p.egrid_co2e_g_kwh_delivered)),
      row("Cambium region", p.cambium_gea ? esc(p.cambium_gea) : (p.egrid_subregion ? "Not modeled outside the lower 48" : null)),
      row("Marginal 2025 (Cambium)", g(p.cambium_lrmer_2025_g_kwh)),
      row("Marginal, levelized 2027–46", g(p.cambium_lrmer_g_kwh)),
      row("…charging in 12 cleanest hours", g(p.cambium_lrmer_smart_g_kwh)),
      avoidRow("Avoided vs diesel, today", "co2_avoided_kg_mi_egrid"),
      avoidRow("Avoided, 2027–46 marginal", "co2_avoided_kg_mi_cambium"),
      avoidRow("Avoided, smart swap charging", "co2_avoided_kg_mi_cambium_smart"),
      row(`Potential avoided (${CLIMATE_SRC[state.climateSrc].short})`, show("co2Day", p) && `${show("co2Day", p)} t CO₂/day`),
    ]) || `<p class="note">No data.</p>`}
    ${state.profiles.has(p.cambium_gea) ? `<div class="field-label" style="margin-top:8px">Marginal CO₂e by hour, levelized 2027–46 (g/kWh)</div>
      <div class="profile-box"><canvas id="c-profile"></canvas></div>
      <p class="note">Green = the 12 cleanest hours of the average day, when a swap station would charge its battery stock. Diesel break-even ≈ ${Math.round(BREAK_EVEN_G_KWH)} g/kWh.
      "Potential avoided" assumes every truck on the busiest segment within 10 mi is served for ${MILES_PER_TRUCK} mi: an upper bound for comparing sites, not a forecast.</p>` : ""}
    <h4>Community (CDC SVI 2022, county)</h4>${kv([
      row("Social vulnerability", isNum(p.svi_overall) ? `${show("svi", p)}th percentile of U.S. counties` : null),
      row("Unemployment", show("unemp", p) && show("unemp", p) + "%"),
      row("Below 150% of poverty line", show("pov", p) && show("pov", p) + "%"),
      row("County population", isNum(p.county_pop) ? p.county_pop.toLocaleString() : null),
    ]) || `<p class="note">No SVI match (Puerto Rico and Connecticut aren't covered by the 2022 county file).</p>`}
    ${mixBlock(`${esc(p.county ?? "County")} County capacity mix`, p.countyMix)}
    ${mixBlock(`${esc(p.state)} statewide capacity mix`, p.stateMix)}
    <details class="raw"><summary>All CSV fields</summary><table class="kv">${raw}</table></details>`;
  renderProfile(p);
}

// --------------------------------------------------------------- sidebar ----
function buildSidebar() {
  const count = (k, v) => state.plants.filter(p => p[k] === v).length;
  $("#f-category").innerHTML = CATEGORIES.map(c => `<label><input type="checkbox" data-cat="${c.id}" checked>
    <span class="dot" style="background:${css(c.color)}"></span>${c.label}<span class="n">${count("category", c.id)}</span></label>`).join("");
  $("#f-fuel").innerHTML = FUELS.map(f => `<label><input type="checkbox" data-fuel="${f}" checked>${f[0].toUpperCase() + f.slice(1)}<span class="n">${count("fuel", f)}</span></label>`).join("");
  const states = [...new Set(state.plants.map(p => p.state))].filter(Boolean).sort();
  $("#f-state").insertAdjacentHTML("beforeend", states.map(s => `<option>${s}</option>`).join(""));

  $("#f-ranges").innerHTML = RANGES.map(r => {
    const vals = state.plants.map(p => FIELDS[r.f].get(p)).filter(isNum);
    r.min ??= Math.floor(Math.min(...vals) / r.step) * r.step;
    r.max ??= Math.ceil(Math.max(...vals) / r.step) * r.step;
    r.off = r.dir === "min" ? r.min : r.max;
    const v = r.init ?? r.off;
    state.ranges[r.f] = { value: v, active: v !== r.off };
    return `<div class="range" data-f="${r.f}"><div class="top"><span>${r.label}</span><span class="val"></span></div>
      <input type="range" min="${r.min}" max="${r.max}" step="${r.step}" value="${v}" aria-label="${r.label}"></div>`;
  }).join("");
  RANGES.forEach(r => paintRange(r));

  $("#weights").innerHTML = GROUPS.map(g => `<div class="wgroup"><div class="wgroup-head">${g.label} <span>${g.q}${g.inScore ? "" : " · kept out of suitability"}</span></div>` +
    WEIGHTS.filter(w => w.group === g.id).map(w => `<div class="range" data-w="${w.key}"><div class="top"><span>${w.label}</span><span class="val">${w.init}</span></div>
    <input type="range" min="0" max="5" step="1" value="${w.init}" aria-label="${g.label}: ${w.label} weight"></div>`).join("") + "</div>").join("");
  $("#climate-src").innerHTML = Object.entries(CLIMATE_SRC).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join("");
  $("#climate-src").value = state.climateSrc;

  $("#sort-field").innerHTML = SORTABLE.map(f => `<option value="${f}">${FIELDS[f].label}</option>`).join("");
  $("#color-by").innerHTML = COLOR_BY.map(([v, l]) => `<option value="${v}">${l}</option>`).join("");
  $("#f-trucks").innerHTML = TRUCK_BINS.map(b => `<label><input type="checkbox" data-truck="${b.id}" ${b.on ? "checked" : ""}>
    <span class="line-sw" style="height:${b.w + 1}px;opacity:${b.o + 0.25}"></span>${b.label}</label>`).join("");
  syncSort();
}

function paintRange(r) {
  const el = document.querySelector(`.range[data-f="${r.f}"]`), cur = state.ranges[r.f];
  el.classList.toggle("active", cur.active);
  el.querySelector(".val").textContent = cur.active ? `${r.dir === "min" ? "≥" : "≤"} ${FIELDS[r.f].fmt(cur.value)}` : "any";
}
function syncChecks() {
  document.querySelectorAll("[data-cat]").forEach(i => i.checked = state.cats.has(i.dataset.cat));
  document.querySelectorAll("[data-fuel]").forEach(i => i.checked = state.fuels.has(i.dataset.fuel));
}
function syncSort() {
  $("#sort-field").value = SORTABLE.includes(state.sortField) ? state.sortField : "";
  $("#sort-dir").textContent = state.sortDir > 0 ? "↑" : "↓";
}

function wireEvents() {
  let t;
  $("#search").addEventListener("input", e => { clearTimeout(t); t = setTimeout(() => { state.search = e.target.value; update(); }, 150); });
  $("#f-category").addEventListener("change", e => { e.target.checked ? state.cats.add(e.target.dataset.cat) : state.cats.delete(e.target.dataset.cat); update(); });
  $("#f-fuel").addEventListener("change", e => { e.target.checked ? state.fuels.add(e.target.dataset.fuel) : state.fuels.delete(e.target.dataset.fuel); update(); });
  $("#f-state").addEventListener("change", e => { state.stateCode = e.target.value; update(); });
  $("#f-ranges").addEventListener("input", e => {
    const f = e.target.closest(".range").dataset.f, r = RANGES.find(x => x.f === f), v = +e.target.value;
    state.ranges[f] = { value: v, active: v !== r.off };
    paintRange(r); update();
  });
  $("#weights").addEventListener("input", e => {
    const box = e.target.closest(".range"); state.weights[box.dataset.w] = +e.target.value;
    box.querySelector(".val").textContent = e.target.value;
    computeScores(); update(); renderDetail();
  });
  $("#climate-src").addEventListener("change", e => { state.climateSrc = e.target.value; computeScores(); update(); renderDetail(); });
  $("#sort-field").addEventListener("change", e => {
    state.sortField = e.target.value; state.sortDir = FIELDS[state.sortField].text || FIELDS[state.sortField].lowerBetter ? 1 : -1; syncSort(); update();
  });
  $("#sort-dir").addEventListener("click", () => { state.sortDir *= -1; syncSort(); update(); });
  $("#color-by").addEventListener("change", e => { state.colorBy = e.target.value; renderMap(); });
  $("#f-trucks").addEventListener("change", e => { const l = truckLayers[e.target.dataset.truck]; e.target.checked ? l.addTo(map) : map.removeLayer(l); });
  $("#type-metric").addEventListener("click", e => {
    if (!e.target.dataset.v) return;
    state.typeMetric = e.target.dataset.v;
    $("#type-metric").querySelectorAll("button").forEach(b => b.classList.toggle("on", b === e.target));
    renderCharts();
  });
  $("#table thead").addEventListener("click", e => {
    const f = e.target.closest("th")?.dataset.f; if (!f) return;
    if (state.sortField === f) state.sortDir *= -1;
    else { state.sortField = f; state.sortDir = FIELDS[f].text || FIELDS[f].lowerBetter ? 1 : -1; }
    syncSort(); update();
  });
  $("#table tbody").addEventListener("click", e => {
    const uid = e.target.closest("tr")?.dataset.uid; const p = state.plants.find(x => x.uid === uid);
    if (p) select(p, true);
  });
  $("#export").addEventListener("click", exportCSV);
  $("#reset").addEventListener("click", reset);
  $("#theme-toggle").addEventListener("click", toggleTheme);
  $("#sidebar-toggle").addEventListener("click", () => {
    const open = $("#sidebar").classList.toggle("open");
    $("#sidebar-toggle").setAttribute("aria-expanded", open);
  });
}

function reset() {
  Object.assign(state, { search: "", cats: new Set(CATEGORIES.map(c => c.id)), fuels: new Set(FUELS), stateCode: "",
    weights: Object.fromEntries(WEIGHTS.map(w => [w.key, w.init])), climateSrc: "egrid", sortField: "score", sortDir: -1 });
  $("#search").value = ""; $("#f-state").value = ""; $("#climate-src").value = state.climateSrc; syncChecks(); syncSort();
  for (const r of RANGES) {
    const v = r.init ?? r.off;
    state.ranges[r.f] = { value: v, active: v !== r.off };
    document.querySelector(`.range[data-f="${r.f}"] input`).value = v; paintRange(r);
  }
  document.querySelectorAll("#weights .range").forEach(b => {
    const v = state.weights[b.dataset.w]; b.querySelector("input").value = v; b.querySelector(".val").textContent = v;
  });
  computeScores(); update(); renderDetail();
}

function exportCSV() {
  const rows = state.filtered.map(p => {
    const o = {};
    for (const [k, v] of Object.entries(p)) if (!DERIVED.includes(k)) o[k] = v;
    for (const g of GROUPS) o[`${g.id}_score`] = p.groupScore?.[g.id] ?? null;
    o.suitability_score = p.score; o.score_factors_with_data = `${p.nHave}/${p.nWeighted}`;
    o.county_renewable_pct = p.countyMix?.renewable_pct ?? null; o.county_fossil_pct = p.countyMix?.fossil_pct ?? null;
    o.state_renewable_pct = p.stateMix?.renewable_pct ?? null;
    return o;
  });
  const cols = [...new Set(rows.flatMap(Object.keys))];
  const blob = new Blob([Papa.unparse(rows, { columns: cols })], { type: "text/csv" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "filtered_plants.csv" });
  a.click(); URL.revokeObjectURL(a.href);
}

// ------------------------------------------------------------------ KPIs ----
function renderKPIs() {
  const P = state.filtered;
  const med = f => { const v = P.map(p => FIELDS[f].get(p)).filter(isNum).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };
  const gw = P.reduce((s, p) => s + (p.mw || 0), 0) / 1000;
  const hv = P.filter(p => p.max_kv >= 230 * 0.95).length;
  const k = [
    [P.length.toLocaleString(), "plants shown"],
    [gw.toFixed(1) + " GW", "capacity shown"],
    [hv.toLocaleString(), "with a 230 kV+ line ≤1 mi"],
    [med("ghi")?.toFixed(2) ?? "—", "median solar GHI (kWh/m²/day)"],
    [med("wind100")?.toFixed(1) ?? "—", "median wind 100 m (m/s)"],
    [med("gridG") != null ? Math.round(med("gridG")).toLocaleString() : "—", "median grid CO₂e today (g/kWh)"],
    [P.filter(p => FIELDS.avoid.get(p) > 0).length.toLocaleString(), `where an e-truck beats diesel (${CLIMATE_SRC[state.climateSrc].short})`],
  ];
  $("#kpis").innerHTML = k.map(([v, l]) => `<div class="kpi"><div class="v">${v}</div><div class="l">${l}</div></div>`).join("");
}

// ----------------------------------------------------------------- theme ----
function isDark() {
  const t = document.documentElement.dataset.theme;
  return t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
}
function toggleTheme() {
  const next = isDark() ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem("theme", next); } catch (_) {}
  rethemed();
}
function rethemed() {
  setBasemap();
  for (const id in truckLayers) truckLayers[id].eachLayer(l => l.setStyle({ color: css("--truck") }));
  buildCategoryDots();
  renderMap(); renderCharts(); renderDetail();
}
function buildCategoryDots() {
  document.querySelectorAll("[data-cat]").forEach(i => i.parentElement.querySelector(".dot").style.background = css(CAT[i.dataset.cat].color));
}

// ------------------------------------------------------------------ main ----
function update() {
  applyFilters();
  if (state.selected && !state.filtered.includes(state.selected)) { /* keep detail open; just unhighlight in lists */ }
  renderKPIs(); renderMap(); renderCharts(); renderTable();
}

(async function main() {
  try { const t = localStorage.getItem("theme"); if (t) document.documentElement.dataset.theme = t; } catch (_) {}
  const status = $("#status");
  if (location.protocol === "file:") {
    status.className = "status error";
    status.innerHTML = `Browsers block reading CSVs from a <code>file://</code> page. From the repo folder run <code>python -m http.server 8000</code> and open <a href="http://localhost:8000/">http://localhost:8000/</a>.`;
    return;
  }
  try {
    const { plants, trucks } = await loadAll();
    state.plants = plants;
    computeScores();
    buildSidebar();
    wireEvents();
    initMap(trucks);
    update();
    status.textContent = `${plants.length} plants and ${trucks.length.toLocaleString()} truck-route segments loaded from CSV.`;
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (!document.documentElement.dataset.theme) rethemed(); });
  } catch (e) {
    status.className = "status error";
    status.textContent = "Couldn't load data: " + e.message + ". Run update.py to generate the CSVs.";
    console.error(e);
  }
})();
