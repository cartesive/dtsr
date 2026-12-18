// Builds a DTSR 0.2 package from the decline haulage simulation:
//   examples/decline-haulage/manifest.json, data/*.czml, data/*.json (series), models/*.glb
// Run from anywhere: node demos/decline-haulage/build.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { run, ensemble, declinePos, nodeInfo, NODE_C, LENGTH, LEVEL_NODES, DRIVE, BAY_OFFSET, SURFACE, SHIFT, PAYLOAD, GRADE } from "./sim.mjs";
import { truck } from "./truckmodel.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url)), OUT = path.join(HERE, "..", "..", "examples", "decline-haulage");
fs.mkdirSync(path.join(OUT, "data"), { recursive: true }); fs.mkdirSync(path.join(OUT, "models"), { recursive: true });

// ---- scenario definition (all invented) -------------------------------------------
const ORIGIN = [146.3, -32.2];            // indicative only: Cobar Basin, NSW
const EPOCH = "2027-03-01T20:00:00Z";      // 7:00 am local
const RUNS = 200, BASE_SEED = 4100, PLAN = 2300, STOPE = 60000;
const TAKES = {
  A: { label: "Today", trucks: 4, bays: [3, 6], baysAsset: "bays-two", change: "Four trucks. Passing bays at two points on the decline." },
  B: { label: "Add a truck", trucks: 5, bays: [3, 6], baysAsset: "bays-two", change: "A fifth truck. Same two passing bays." },
  C: { label: "Add four bays", trucks: 4, bays: [1, 2, 3, 4, 5, 6], baysAsset: "bays-six", change: "Four more passing bays, one about every 360 metres. Same four trucks." },
  D: { label: "Bays, then a truck", trucks: 5, bays: [1, 2, 3, 4, 5, 6], baysAsset: "bays-six", change: "Four more passing bays and a fifth truck." },
};

// ---- geodesy ------------------------------------------------------------------------
const rad = Math.PI / 180, A = 6378137, E2 = 6.69437999014e-3;
const lam = ORIGIN[0] * rad, phi = ORIGIN[1] * rad, N0 = A / Math.sqrt(1 - E2 * Math.sin(phi) ** 2);
const O = [N0 * Math.cos(phi) * Math.cos(lam), N0 * Math.cos(phi) * Math.sin(lam), N0 * (1 - E2) * Math.sin(phi)];
const EA = [-Math.sin(lam), Math.cos(lam), 0], NO = [-Math.sin(phi) * Math.cos(lam), -Math.sin(phi) * Math.sin(lam), Math.cos(phi)], UP = [Math.cos(phi) * Math.cos(lam), Math.cos(phi) * Math.sin(lam), Math.sin(phi)];
const r2 = (v) => Math.round(v * 100) / 100;
const ecef = (x, y, z) => [0, 1, 2].map((i) => r2(O[i] + EA[i] * x + NO[i] * y + UP[i] * z));
function quat(th, pitch) { // body (x forward, y left, z up) to earth-fixed, as [x, y, z, w]
  const f = [Math.cos(th) * Math.cos(pitch), Math.sin(th) * Math.cos(pitch), -Math.sin(pitch)], l = [-Math.sin(th), Math.cos(th), 0];
  const u = [f[1] * l[2] - f[2] * l[1], f[2] * l[0] - f[0] * l[2], f[0] * l[1] - f[1] * l[0]];
  const w = (v) => [0, 1, 2].map((i) => EA[i] * v[0] + NO[i] * v[1] + UP[i] * v[2]);
  const c0 = w(f), c1 = w(l), c2 = w(u), m = [[c0[0], c1[0], c2[0]], [c0[1], c1[1], c2[1]], [c0[2], c1[2], c2[2]]];
  const tr = m[0][0] + m[1][1] + m[2][2]; let q;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(m[2][1] - m[1][2]) / s, (m[0][2] - m[2][0]) / s, (m[1][0] - m[0][1]) / s, s / 4]; }
  else if (m[0][0] > m[1][1] && m[0][0] > m[2][2]) { const s = Math.sqrt(1 + m[0][0] - m[1][1] - m[2][2]) * 2; q = [s / 4, (m[0][1] + m[1][0]) / s, (m[0][2] + m[2][0]) / s, (m[2][1] - m[1][2]) / s]; }
  else if (m[1][1] > m[2][2]) { const s = Math.sqrt(1 + m[1][1] - m[0][0] - m[2][2]) * 2; q = [(m[0][1] + m[1][0]) / s, s / 4, (m[1][2] + m[2][1]) / s, (m[0][2] - m[2][0]) / s]; }
  else { const s = Math.sqrt(1 + m[2][2] - m[0][0] - m[1][1]) * 2; q = [(m[0][2] + m[2][0]) / s, (m[1][2] + m[2][1]) / s, s / 4, (m[1][0] - m[0][1]) / s]; }
  return q.map((v) => Math.round(v * 1e5) / 1e5);
}
const iso = (t) => new Date(Date.parse(EPOCH) + t * 1000).toISOString().replace(".000Z", "Z");
const rgba = (r, g, b, a = 255) => ({ solidColor: { color: { rgba: [r, g, b, a] } } });
const write = (rel, obj) => { const s = typeof obj === "string" || obj instanceof Uint8Array ? obj : JSON.stringify(obj); fs.writeFileSync(path.join(OUT, rel), s); return fs.statSync(path.join(OUT, rel)).size; };

// ---- models ---------------------------------------------------------------------------
const TRUCK = { len: 10.2, w: 3.0, h: 2.8 }, YELLOW = "#e2a91a";
write("models/truck-empty.glb", truck(TRUCK, YELLOW, 0, { cab: YELLOW }));
write("models/truck-loaded.glb", truck(TRUCK, YELLOW, 0, { cab: YELLOW, load: true }));

// ---- context: the mine ----------------------------------------------------------------
const flat = (pts) => pts.flat();
const ribbon = (id, pts, width, mat, thick = 0.3) => ({ id, polylineVolume: { positions: { cartesian: flat(pts) }, shape: { cartesian2: [-width / 2, -thick / 2, width / 2, -thick / 2, width / 2, thick / 2, -width / 2, thick / 2] }, cornerType: "MITERED", material: mat } });
const label = (id, p, text, far = 3500, px = 14) => ({ id, position: { cartesian: p }, label: { text, font: `600 ${px}px sans-serif`, fillColor: { rgba: [255, 255, 255, 255] }, outlineColor: { rgba: [0, 0, 0, 255] }, outlineWidth: 3, style: "FILL_AND_OUTLINE", eyeOffset: { cartesian: [0, 0, -12] }, distanceDisplayCondition: { distanceDisplayCondition: [0, far] } } });
function mineCzml() {
  const pk = [{ id: "document", name: "Illustrative decline mine", version: "1.0" }];
  const line = []; for (let c = 0; c <= LENGTH; c += 4) { const p = declinePos(c); line.push(ecef(p.x, p.y, p.z - 0.25)); }
  pk.push(ribbon("decline", line, 5.5, rgba(92, 96, 104)));
  const arch = []; for (let i = 0; i <= 10; i++) { const t = Math.PI * (i / 10); arch.push(3.1 * Math.cos(t), 2.6 + 2.9 * Math.sin(t)); }
  pk.push({ id: "decline-tunnel", polylineVolume: { positions: { cartesian: flat(line) }, shape: { cartesian2: [3.1, -0.1, ...arch, -3.1, -0.1] }, cornerType: "MITERED", material: rgba(150, 170, 200, 26) } });
  pk.push({ id: "decline-line", polyline: { positions: { cartesian: flat(line) }, width: 1.5, arcType: "NONE", material: rgba(160, 200, 255, 150) } });
  for (const k of LEVEL_NODES) {
    const n = nodeInfo(k), i = LEVEL_NODES.indexOf(k) + 1, ex = n.x + n.driveDir * DRIVE;
    pk.push(ribbon(`drive-${i}`, [ecef(n.x, n.y, n.z - 0.25), ecef(ex + n.driveDir * 12, n.y, n.z - 0.25)], 5.5, rgba(92, 96, 104)));
    pk.push({ id: `stope-${i}`, position: { cartesian: ecef(ex + n.driveDir * 50, n.y, n.z + 16) }, box: { dimensions: { cartesian: [70, 26, 36] }, material: rgba(214, 160, 60, 70), outline: true, outlineColor: { rgba: [240, 190, 90, 200] } } });
    pk.push({ id: `muck-${i}`, position: { cartesian: ecef(ex + n.driveDir * 20, n.y, n.z) }, ellipsoid: { radii: { cartesian: [9, 5, 3.2] }, material: rgba(120, 104, 84) } });
    pk.push({ id: `loader-${i}`, position: { cartesian: ecef(ex + n.driveDir * 9, n.y + 3.6, n.z + 1.1) }, box: { dimensions: { cartesian: [8, 2.4, 2.2] }, material: rgba(226, 169, 26) } });
    pk.push(label(`level-label-${i}`, ecef(ex + n.driveDir * 50, n.y, n.z + 40), `Level ${i} · ${Math.round(-n.z)} m down`));
  }
  pk.push(ribbon("surface-road", SURFACE.map((p) => ecef(p[0], p[1], 0.1)), 8, rgba(70, 72, 76)));
  const tip = SURFACE[SURFACE.length - 1];
  pk.push({ id: "rom-pad", polygon: { positions: { cartesian: flat([[-40, -30], [40, -30], [40, 34], [-40, 34]].map((d) => ecef(tip[0] - 20 + d[0], tip[1] + d[1], 0.15))) }, perPositionHeight: true, material: rgba(150, 144, 132, 235) } });
  pk.push({ id: "rom-pile", position: { cartesian: ecef(tip[0] - 26, tip[1] + 4, 0) }, ellipsoid: { radii: { cartesian: [17, 13, 6] }, material: rgba(120, 104, 84) } });
  pk.push({ id: "portal-frame", position: { cartesian: ecef(6, 0, 3) }, box: { dimensions: { cartesian: [3, 8, 6.4] }, material: rgba(60, 62, 66, 200) } });
  pk.push(label("portal-label", ecef(0, 0, 14), "Portal")); pk.push(label("rom-label", ecef(tip[0] - 26, tip[1] + 4, 16), "ROM pad"));
  return pk;
}
function baysCzml(bays, name) {
  const pk = [{ id: "document", name, version: "1.0" }];
  for (const k of [...bays, ...LEVEL_NODES]) {
    const n = nodeInfo(k), a = ecef(n.x - 16, n.y + n.baySide * BAY_OFFSET, n.z - 0.2 + 16 * GRADE * (k % 2 ? 1 : -1)), b = ecef(n.x + 16, n.y + n.baySide * BAY_OFFSET, n.z - 0.2 - 16 * GRADE * (k % 2 ? 1 : -1));
    pk.push(ribbon(`bay-${k}`, [a, b], 6, rgba(238, 168, 52), 0.34));
    if (bays.includes(k)) pk.push(label(`bay-label-${k}`, ecef(n.x, n.y + n.baySide * 12, n.z + 7), "Passing bay", 1800, 12));
  }
  return pk;
}

// ---- takes: ensembles, the run shown, tracks ----------------------------------------------
const q = (arr, p) => { const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
function stopeDays(tonnes, seed) { // days to haul STOPE tonnes at two shifts a day, resampling shifts
  let a = seed; const u = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }, out = [];
  for (let i = 0; i < 3000; i++) { let sum = 0, n = 0; while (sum < STOPE) { sum += tonnes[Math.floor(u() * tonnes.length)]; n++; } out.push(n / 2); }
  return { p50: q(out, 0.5), p90: q(out, 0.9) };
}
function trackPackets(tracks) {
  const pk = [];
  for (const tr of tracks) {
    const s = tr.samples, keep = [0];
    for (let i = 1; i < s.length - 1; i++) {
      const a = s[i - 1], b = s[i], c = s[i + 1];
      const d2 = Math.abs(c.x - 2 * b.x + a.x) + Math.abs(c.y - 2 * b.y + a.y) + Math.abs(c.z - 2 * b.z + a.z), dth = Math.abs(c.th - 2 * b.th + a.th);
      if (d2 > 0.03 || dth > 0.004 || a.loaded !== b.loaded || b.loaded !== c.loaded || a.pitch !== b.pitch || b.pitch !== c.pitch || b.t - s[keep[keep.length - 1]].t >= 600) keep.push(i);
    }
    keep.push(s.length - 1);
    const pos = [], rot = [];
    for (const i of keep) { const p = s[i]; pos.push(p.t, ...ecef(p.x, p.y, p.z + 0.1)); rot.push(p.t, ...quat(p.th, p.pitch)); }
    const spans = { true: [], false: [] }; let from = 0;
    for (let i = 1; i <= s.length; i++) if (i === s.length || s[i].loaded !== s[from].loaded) { spans[s[from].loaded].push(`${iso(s[from].t)}/${iso(i === s.length ? s[i - 1].t : s[i].t)}`); from = i; }
    const id = `truck-${tr.id}`;
    const dot = (rgb) => ({ text: "●", font: "20px sans-serif", fillColor: { rgba: [...rgb, 255] }, outlineColor: { rgba: [0, 0, 0, 255] }, outlineWidth: 2, style: "FILL_AND_OUTLINE",
      verticalOrigin: "CENTER", eyeOffset: { cartesian: [0, 0, -14] }, scaleByDistance: { nearFarScalar: [120, 0, 420, 1] } });
    pk.push({ id, name: `Truck ${tr.id}`, availability: spans.false, position: { epoch: EPOCH, cartesian: pos, interpolationAlgorithm: "LINEAR" }, orientation: { epoch: EPOCH, unitQuaternion: rot, interpolationAlgorithm: "LINEAR" },
      model: { gltf: "../models/truck-empty.glb", runAnimations: false }, label: dot([255, 255, 255]) });
    pk.push({ id: `${id}-loaded`, name: `Truck ${tr.id} (loaded)`, availability: spans.true, position: { reference: `${id}#position` }, orientation: { reference: `${id}#orientation` },
      model: { gltf: "../models/truck-loaded.glb", runAnimations: false }, label: dot([255, 150, 30]) });
  }
  return pk;
}

const results = {}, sizes = {};
sizes.mine = write("data/mine.czml", mineCzml());
write("data/bays-two.czml", baysCzml([3, 6], "Two passing bays")); write("data/bays-six.czml", baysCzml([1, 2, 3, 4, 5, 6], "Six passing bays"));
for (const [id, tk] of Object.entries(TAKES)) {
  const cfg = { trucks: tk.trucks, bays: tk.bays }, ens = ensemble(cfg, RUNS, BASE_SEED), tonnes = ens.map((e) => e.tonnes);
  const sorted = [...ens].sort((a, b) => a.tonnes - b.tonnes || a.run - b.run), shown = sorted[Math.floor(RUNS / 2)];
  const rec = run(cfg, BASE_SEED + shown.run, true);
  if (rec.tonnes !== shown.tonnes) throw new Error("recorded run differs from its ensemble result");
  sizes[id] = write(`data/run-${id.toLowerCase()}.czml`, [{ id: "document", name: `Take ${id}, run ${shown.run} of ${RUNS}`, version: "1.0" }, ...trackPackets(rec.tracks)]);
  // cumulative tonnes at the ROM pad for the run shown, every 5 minutes
  const dumps = []; for (const tr of rec.tracks) for (let i = 1; i < tr.samples.length; i++) if (tr.samples[i - 1].state === "dump" && tr.samples[i].state !== "dump") dumps.push(tr.samples[i].t);
  const values = []; for (let t = 0; t <= SHIFT; t += 300) values.push(dumps.filter((d) => d <= t).length * PAYLOAD);
  write(`data/tonnes-${id.toLowerCase()}.json`, { start: 0, step: 300, values });
  const sd = stopeDays(tonnes, 99);
  results[id] = { cfg, ens, tonnes, shown, rec, sd, p10: q(tonnes, 0.1), p50: q(tonnes, 0.5), p90: q(tonnes, 0.9), pPlan: tonnes.filter((t) => t >= PLAN).length / RUNS,
    cycle: mean(ens.map((e) => e.cycleMin)), bayWait: mean(ens.map((e) => e.bayWaitPct)) };
  console.log(id, tk.label.padEnd(20), "shown run", shown.run, shown.tonnes, "P10/50/90", results[id].p10, results[id].p50, results[id].p90, "P(plan)", results[id].pPlan, "bayWait%", results[id].bayWait.toFixed(1), "stope d", sd.p50, sd.p90, "czml kB", Math.round(sizes[id] / 1024));
}

// ---- authoring queries: resolved here and written into the manifest as ids and times --------
const recA = results.A.rec;
function findClimb() { for (const tr of recA.tracks) for (const p of tr.samples) if (p.t > 2400 && p.loaded && p.state === "move" && p.z < -150 && p.z > -260) return { id: `truck-${tr.id}`, at: p.t }; }
function findWait() { // an empty truck held in a passing bay for at least four minutes
  for (const tr of recA.tracks) { let start = null; for (const p of tr.samples) { const w = p.state === "wait" && !p.loaded && p.z < -20 && p.t > 5000; if (w && start === null) start = p.t; if (!w) { if (start !== null && p.t - start >= 240) return { id: `truck-${tr.id}`, at: start + 15 }; start = null; } } }
}
const climb = findClimb(), wait = findWait();

// ---- manifest ---------------------------------------------------------------------------------
const R = results, f0 = (v) => Math.round(v), pct = (v) => Math.round(v * 100);
const likelihood = (pMiss) => (pMiss < 0.05 ? "rare" : pMiss < 0.25 ? "unlikely" : pMiss < 0.5 ? "possible" : pMiss < 0.9 ? "likely" : "almost-certain");
const production = (id) => ({ model: "decline-haulage (sim.mjs)", version: "0.1", date: new Date().toISOString().slice(0, 10), seed: BASE_SEED + R[id].shown.run,
  parameters: { trucks: TAKES[id].trucks, passingBays: TAKES[id].bays.length, payloadTonnes: PAYLOAD, shiftHours: SHIFT / 3600, loadedSpeedKmh: 7.9, emptySpeedKmh: 18, gradient: "1 in 7", declineMetres: f0(LENGTH) },
  ensemble: { runs: RUNS, run: R[id].shown.run, selection: "median", criterion: "Median tonnes hauled to the ROM pad in the shift." } });
const anchor = (x, y, z) => ({ local: [r2(x), r2(-y), r2(z)] }); // frame bearing 90: along is east, cross is south
const lvl = LEVEL_NODES.map((k) => nodeInfo(k));
const assets = {
  imagery: { type: "imagery-xyz", role: "context", redistributable: false, href: "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Imagery: Esri, Maxar, Earthstar Geographics", basisNote: "Real imagery of an indicative location. The mine drawn beneath it does not exist." },
  mine: { type: "czml", role: "context", href: "data/mine.czml", basis: "illustrative", basisNote: "An invented decline, three levels and a surface pad. Not a real mine design." },
  "bays-two": { type: "czml", role: "take", href: "data/bays-two.czml", basis: "illustrative", basisNote: "Bay positions are invented." },
  "bays-six": { type: "czml", role: "take", href: "data/bays-six.czml", basis: "illustrative", basisNote: "Bay positions are invented." },
  "truck-empty": { type: "gltf", role: "dependency", href: "models/truck-empty.glb", usedBy: ["run-a", "run-b", "run-c", "run-d"] },
  "truck-loaded": { type: "gltf", role: "dependency", href: "models/truck-loaded.glb", usedBy: ["run-a", "run-b", "run-c", "run-d"] },
};
for (const id of Object.keys(TAKES)) {
  const l = id.toLowerCase();
  assets[`run-${l}`] = { type: "czml", role: "take", href: `data/run-${l}.czml`, basis: "simulated", production: production(id),
    encodings: [{ channel: "color", meaning: "Dot colour shows load: orange is a loaded truck, white is an empty one." }] };
  assets[`tonnes-${l}`] = { type: "series", role: "data", href: `data/tonnes-${l}.json`, unit: "t", interpolate: "step", basis: "simulated", production: production(id),
    thresholds: { plan: { value: PLAN, label: "Shift plan" } } };
}
const takes = {}, byTake = {}, widgets = { siteClock: { type: "clock", title: "Shift time", format: "HH:mm" } };
for (const [id, tk] of Object.entries(TAKES)) {
  const r = R[id], l = id.toLowerCase();
  takes[id] = { label: tk.label, assets: [tk.baysAsset, `run-${l}`], divergesAt: 0, change: tk.change };
  byTake[id] = { basis: "simulated", summary: `Median ${r.p50.toLocaleString("en-AU")} t a shift; plan met in ${pct(r.pPlan)}% of ${RUNS} runs.`,
    ratings: { "plan-miss": { likelihood: likelihood(1 - r.pPlan), consequence: "minor", scope: "ensemble", note: "Likelihood is the share of runs under plan. The consequence rating is a placeholder." } },
    metrics: [
      { id: "tonnes-shown", name: "Tonnes hauled, run shown", value: r.shown.tonnes, unit: "t", scope: "run" },
      { id: "tonnes-p10", name: "Tonnes a shift, 1 run in 10 is below", value: r.p10, unit: "t", scope: "ensemble" },
      { id: "tonnes-p50", name: "Tonnes a shift, median", value: r.p50, unit: "t", scope: "ensemble" },
      { id: "tonnes-p90", name: "Tonnes a shift, 1 run in 10 is above", value: r.p90, unit: "t", scope: "ensemble" },
      { id: "plan-met", name: "Shifts that meet plan", value: pct(r.pPlan), unit: "%", scope: "ensemble", risk: "plan-miss" },
      { id: "cycle", name: "Average truck cycle", kind: "delay", value: Math.round(r.cycle * 10) / 10, unit: "min", scope: "ensemble" },
      { id: "bay-wait", name: "Truck time spent waiting in bays", value: Math.round(r.bayWait), unit: "%", scope: "ensemble" },
      { id: "stope-days", name: `Days to haul a ${STOPE / 1000},000 t stope, median`, kind: "delay", value: r.sd.p50, unit: "d", scope: "ensemble" },
      { id: "stope-days-p90", name: `Days to haul it, 9 times in 10 within`, kind: "delay", value: r.sd.p90, unit: "d", scope: "ensemble" },
    ] };
  widgets[`gauge${id}`] = { type: "gauge", series: `tonnes-${l}`, title: "Hauled this shift", max: 3200, threshold: "plan" };
}
widgets.risk = { type: "table", title: `Shifts that meet the ${PLAN.toLocaleString("en-AU")} t plan`, metrics: ["A.plan-met", "B.plan-met", "C.plan-met", "D.plan-met"] };
widgets.stope = { type: "table", title: "Days to haul a 60,000 t stope (9 in 10)", metrics: ["A.stope-days-p90", "B.stope-days-p90", "C.stope-days-p90", "D.stope-days-p90"] };

const dAB = R.B.p50 - R.A.p50, dAC = R.C.p50 - R.A.p50, dCD = R.D.p50 - R.C.p50, n = (v) => v.toLocaleString("en-AU");
const XRAY = { subsurface: { surfaceOpacity: 0.18 } }, UNDER = { subsurface: { surfaceOpacity: 0 } }, SURF = { subsurface: { surfaceOpacity: 1 } };
const wide = (h0, h1) => ({ target: "mid", heading: [h0, h1], pitch: [-24, -16], range: [1500, 1250] });
const manifest = {
  dtsr: "0.2", id: "decline-haulage-truck-or-bays", title: "One more truck, or more passing bays?",
  summary: "One day shift on a single-lane underground decline, simulated 200 times under four fleet and passing-bay options.",
  metadata: { version: "0.1", created: new Date().toISOString().slice(0, 10), language: "en-AU", authors: [{ name: "Demo build script", role: "generator" }], license: "NOASSERTION",
    disclaimer: "An illustrative mine. The layout, fleet, speeds, delays and the shift plan are invented. This is not any company's data, design or plan.",
    generator: { name: "demos/decline-haulage/build.mjs", version: "0.1" }, type: "operations", keywords: ["underground", "decline", "haulage", "passing-bays", "fleet", "ensemble"] },
  requires: { view: "3d", ground: "ellipsoid" },
  assets,
  scene: {
    frame: { origin: ORIGIN, bearing: 90 }, clock: { epoch: EPOCH, end: SHIFT, timeZone: "Australia/Sydney" },
    moments: { shiftStart: { at: 0, label: "Shift starts, 7:00 am" }, compare: { at: wait.at, label: "An empty truck is held in a bay while loaded trucks climb past" }, shiftEnd: { at: SHIFT, label: "Shift ends, 5:00 pm" } },
    anchors: { portal: anchor(0, 0, 2), rom: anchor(SURFACE[3][0], SURFACE[3][1], 2), mid: anchor(150, 20, -215), level1: anchor(lvl[0].x, lvl[0].y, lvl[0].z), level3: anchor(lvl[2].x + 60, lvl[2].y, lvl[2].z + 4) },
    ready: { assets: ["mine", "bays-two", "run-a"] },
  },
  context: { summary: `Trucks carry ${PAYLOAD} tonnes from three levels up a ${n(f0(LENGTH))} metre decline to the ROM pad. The decline is one lane wide. Loaded trucks have right of way; empty trucks going down wait in passing bays until the lane ahead is clear.`,
    place: "Illustrative underground mine (location indicative, Cobar Basin, NSW)", window: [0, SHIFT], rule: "Loaded trucks have right of way.", assets: ["imagery", "mine"] },
  takes,
  assumptions: [
    { id: "layout", basis: "illustrative", appliesTo: ["mine", "bays-two", "bays-six"], statement: `The decline is ${n(f0(LENGTH))} m long at 1 in 7, reaching ${f0(LENGTH * GRADE)} m depth, with three loading levels. It is invented.` },
    { id: "speeds", basis: "illustrative", appliesTo: ["run-a", "run-b", "run-c", "run-d"], statement: "Loaded trucks climb at about 8 km/h and empty trucks descend at about 18 km/h, varying a few percent by trip and by shift." },
    { id: "delays", basis: "illustrative", appliesTo: ["run-a", "run-b", "run-c", "run-d"], statement: "Loading takes about 5.5 minutes; 1 load in 20 is held up a further 5 to 15 minutes; about 1 cycle in 80 ends in a 20 to 60 minute breakdown." },
    { id: "plan", basis: "illustrative", appliesTo: ["tonnes-a", "tonnes-b", "tonnes-c", "tonnes-d"], statement: `The shift plan of ${n(PLAN)} t is invented.` },
    { id: "stope", basis: "illustrative", appliesTo: ["outcomes"], statement: "Stope haulage days assume two shifts a day and that shifts are independent of each other." },
    { id: "cost", basis: "illustrative", appliesTo: ["outcomes"], statement: "No costs are modelled. The price of a truck against the price of cutting bays is not compared." },
  ],
  subjects: { fleet: { name: "Haul trucks", kind: "vehicle" }, decline: { name: "Decline", kind: "structure", entities: [{ asset: "mine", entity: "decline" }] } },
  outcomes: {
    verdict: `On this decline the lane is the constraint, not the fleet. A fifth truck adds ${n(dAB)} t to the median shift, because trucks already spend ${f0(R.A.bayWait)}% of their time waiting in bays. Four more bays add ${n(dAC)} t with the same four trucks, and only then does a fifth truck pay, adding a further ${n(dCD)} t. Costs are not modelled.`,
    risks: { "plan-miss": { event: `A shift hauls less than the ${n(PLAN)} t plan`, subject: "fleet", criteria: "Share of 200 simulated shifts under plan." } },
    byTake,
  },
  widgets,
  cameras: { xray: wide(35, 70) },
  style: { letterbox: true, hostUi: false, ease: "smooth", effects: [{ type: "vignette" }], credit: "Illustrative mine · Imagery: Esri, Maxar, Earthstar Geographics · CesiumJS" },
  cuts: { trailer: { shots: "*" } },
  intro: { settle: 4 },
  shots: [
    { id: "surface", dur: 6, take: "A", clock: { at: 420, rate: 30 }, camera: { target: "portal", heading: [300, 340], pitch: [-32, -22], range: [700, 420] },
      show: [{ widget: "siteClock" }], titles: [{ t: 0.5, text: "One decline. One lane.", sub: "Day shift · 7:00 am" }], extensions: SURF },
    { id: "xray", dur: 7, take: "A", clock: { rate: 90 }, camera: "xray",
      show: [{ widget: "siteClock" }, { widget: "gaugeA" }], titles: [{ t: 0.5, text: `Every load climbs ${f0(LENGTH * GRADE)} metres.`, sub: `${n(f0(LENGTH))} m of ramp · four trucks` }], extensions: XRAY },
    { id: "climb", dur: 6, take: "A", clock: { at: climb.at, rate: 5 }, camera: { target: { entity: climb.id, asset: "run-a" }, heading: [150, 215], pitch: [-14, -8], range: [70, 38] },
      show: [{ widget: "siteClock" }], titles: [{ t: 0.6, text: "Loaded trucks have right of way." }],
      extensions: { ...UNDER, authoring: { query: "First loaded truck climbing between 150 m and 260 m depth after 7:40 am." } } },
    { id: "wait", dur: 7, take: "A", clock: { at: { moment: "compare" }, rate: 14 }, camera: { target: { entity: wait.id, asset: "run-a" }, heading: [20, 75], pitch: [-22, -14], range: [120, 75] },
      show: [{ widget: "siteClock" }], titles: [{ t: 0.5, text: "So empty trucks wait.", sub: `${f0(R.A.bayWait)}% of truck time is spent in a bay` }],
      extensions: { ...UNDER, authoring: { query: "First empty truck held in a passing bay for four minutes or more after 8:23 am; start 15 s into the wait." } } },
    { id: "add-truck", dur: 6.5, take: "B", clock: { at: SHIFT - 1500, rate: 220 }, camera: wide(70, 100),
      show: [{ widget: "siteClock" }, { widget: "gaugeB" }], titles: [{ t: 0.4, text: "Add a fifth truck?", sub: `${dAB >= 0 ? "+" : "−"}${n(Math.abs(dAB))} t a shift · plan still missed` }], extensions: XRAY },
    { id: "rewind", dur: 3.2, take: "B", clock: { to: { moment: "shiftStart" } }, camera: wide(100, 86),
      show: [{ widget: "siteClock" }], effects: [{ type: "tape" }, { type: "grade", mode: "desaturate" }], titles: [{ t: 0.15, text: "Rewind.", place: "center" }], extensions: XRAY },
    { id: "add-bays", dur: 7.5, take: "C", clock: { at: 300, to: SHIFT }, camera: wide(86, 130),
      show: [{ widget: "siteClock" }, { widget: "gaugeC" }], titles: [{ t: 0.4, text: "Or cut four more passing bays.", sub: `+${n(dAC)} t a shift · same four trucks` }], extensions: XRAY },
    { id: "both", dur: 6, take: "D", clock: { at: { moment: "compare" }, rate: 40 }, camera: { target: "level1", heading: [200, 250], pitch: [-18, -10], range: [520, 380] },
      show: [{ widget: "siteClock" }, { widget: "gaugeD" }], titles: [{ t: 0.4, text: "Then the fifth truck pays.", sub: `A further +${n(dCD)} t a shift` }], extensions: UNDER },
    { id: "risk", dur: 8, take: "C", clock: { rate: 60 }, camera: wide(130, 165),
      show: [{ widget: "risk" }, { widget: "stope", t: 3.6 }], titles: [{ t: 0.4, text: "200 shifts each. Not one lucky run." }], extensions: XRAY },
  ],
  handoff: { take: "C", at: 5400, rate: 60, camera: { target: "mid", heading: 60, pitch: -20, range: 1350 }, message: "Your turn. Drag the timeline." },
  extensions: {
    subsurface: { surfaceOpacity: 0.18, note: "Not in DTSR 0.2. Shots set how opaque the ground surface is: 1 is solid, 0 is hidden." },
    "x-ensemble": { note: "Not in DTSR 0.2. Tonnes hauled in each of the runs, so a reader can draw the spread.", plan: PLAN, unit: "t", tonnes: Object.fromEntries(Object.keys(TAKES).map((id) => [id, R[id].tonnes])) },
  },
  extensionsRequired: ["subsurface"],
};
// number arrays on one line, so the manifest stays readable
write("manifest.json", JSON.stringify(manifest, null, 1).replace(/\[\s+(-?[\d.]+(?:,\s+-?[\d.]+)*)\s+\]/g, (m, body) => "[" + body.replace(/\s+/g, " ") + "]") + "\n");
console.log("climb", climb, "wait", wait, "verdict:", manifest.outcomes.verdict);
