// A small DTSR 0.2 player on plain CesiumJS. It loads the package's own assets (CZML, series,
// imagery) and plays the manifest's shots. It supports one extension, "subsurface", which sets
// how opaque the ground is so that shots can go underground.
(async function () {
  "use strict";
  const C = Cesium, $ = (id) => document.getElementById(id), PKG = "../../examples/decline-haulage/";
  const M = await (await fetch(PKG + "manifest.json")).json();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const SUPPORTED = ["subsurface", "x-ensemble", "authoring"];
  const missing = (M.extensionsRequired || []).filter((e) => !SUPPORTED.includes(e));
  if (missing.length) { $("stTitle").textContent = "Cannot play"; $("stSummary").textContent = "This package requires extensions this player lacks: " + missing.join(", "); return; }

  // ---- scene frame and clock (spec section 8) --------------------------------------------
  const fr = M.scene.frame, b = C.Math.toRadians(fr.bearing);
  const enu = C.Transforms.eastNorthUpToFixedFrame(C.Cartesian3.fromDegrees(fr.origin[0], fr.origin[1], 0));
  const local = (along, cross, up) => C.Matrix4.multiplyByPoint(enu, new C.Cartesian3(along * Math.sin(b) + cross * Math.cos(b), along * Math.cos(b) - cross * Math.sin(b), up), new C.Cartesian3());
  const epoch = C.JulianDate.fromIso8601(M.scene.clock.epoch), END = M.scene.clock.end;
  const jd = (t) => C.JulianDate.addSeconds(epoch, t, new C.JulianDate());
  const clamp = (t) => Math.max(0, Math.min(END, t));

  // ---- viewer ---------------------------------------------------------------------------------
  const imagery = Object.values(M.assets).find((a) => a.type === "imagery-xyz");
  const viewer = new C.Viewer("map", {
    baseLayer: imagery ? new C.ImageryLayer(new C.UrlTemplateImageryProvider({ url: imagery.href, maximumLevel: 18 })) : false,
    animation: false, timeline: true, baseLayerPicker: false, geocoder: false, homeButton: false, sceneModePicker: false,
    navigationHelpButton: false, fullscreenButton: false, infoBox: false, selectionIndicator: false, useDefaultRenderLoop: false,
  });
  window.viewer = viewer;
  const scene = viewer.scene, clock = viewer.clock, globe = scene.globe;
  scene.screenSpaceCameraController.enableCollisionDetection = false;
  scene.backgroundColor = C.Color.fromCssColorString("#0a0c0f");
  scene.skyBox.show = false; scene.sun.show = false; scene.moon.show = false;
  globe.baseColor = C.Color.fromCssColorString("#1a1d22");
  clock.startTime = epoch.clone(); clock.stopTime = jd(END); clock.currentTime = epoch.clone();
  clock.clockRange = C.ClockRange.CLAMPED; clock.shouldAnimate = false;
  viewer.timeline.zoomTo(clock.startTime, clock.stopTime);

  let surfaceNow = null;
  function setSurface(op) { // the "subsurface" extension
    if (op === surfaceNow) return; surfaceNow = op;
    globe.show = op > 0.01;
    globe.translucency.enabled = op < 0.99;
    globe.translucency.frontFaceAlpha = op; globe.translucency.backFaceAlpha = 0;
    globe.depthTestAgainstTerrain = op >= 0.99;
    scene.skyAtmosphere.show = op >= 0.99;
  }
  const defaultSurface = (M.extensions && M.extensions.subsurface && M.extensions.subsurface.surfaceOpacity) ?? 1;
  const shotSurface = (shot) => (shot.extensions && shot.extensions.subsurface ? shot.extensions.subsurface.surfaceOpacity : defaultSurface);

  // ---- assets ------------------------------------------------------------------------------------
  const sources = {}, series = {};
  const contextIds = new Set((M.context && M.context.assets) || []);
  await Promise.all(Object.entries(M.assets).map(async ([id, a]) => {
    if (a.type === "czml") { sources[id] = await C.CzmlDataSource.load(PKG + a.href); sources[id].show = contextIds.has(id); await viewer.dataSources.add(sources[id]); }
    else if (a.type === "series") series[id] = await (await fetch(PKG + a.href)).json();
  }));
  function seriesAt(id, t) {
    const s = series[id], x = (t - s.start) / s.step, i = Math.max(0, Math.min(s.values.length - 1, Math.floor(x)));
    if (M.assets[id].interpolate === "step" || i >= s.values.length - 1) return s.values[i];
    return s.values[i] + (s.values[i + 1] - s.values[i]) * (x - i);
  }

  // ---- manifest helpers ------------------------------------------------------------------------------
  const ORDER = ["observed", "reconstructed", "simulated", "illustrative"];
  const counts = (a) => a.role !== "dependency" && a.type !== "imagery-xyz";
  function takeTag(id) { // weakest-part rule, spec section 9
    const take = M.takes[id];
    const parts = [...take.assets, ...contextIds].map((a) => M.assets[a]).filter(counts).map((a) => ORDER.indexOf(a.basis));
    let weakest = Math.max(...parts), partly = parts.some((p) => p < weakest);
    if (take.basis && ORDER.indexOf(take.basis) >= weakest) { weakest = ORDER.indexOf(take.basis); partly = false; }
    return (partly ? "PARTLY " : "") + ORDER[weakest].toUpperCase();
  }
  function ensembleLines(id) {
    return M.takes[id].assets.map((a) => M.assets[a].production && M.assets[a].production.ensemble).filter(Boolean)
      .map((e) => `RUN ${e.run} OF ${e.runs} · ${e.selection.replace("-", " ").toUpperCase()}`);
  }
  const EASE = { linear: (x) => x, smooth: (x) => 3 * x * x - 2 * x * x * x, in: (x) => x * x, out: (x) => 1 - (1 - x) * (1 - x) };
  const defEase = (M.style && M.style.ease) || "smooth";
  const interp = (v, u) => (typeof v === "number" ? v : v[0] + (v[1] - v[0]) * EASE[v[2] || defEase](u));
  function simTime(v) {
    if (typeof v === "number") return v;
    if (typeof v === "string") { const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?)?$/.exec(v); return (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0); }
    const mo = M.scene.moments[v.moment]; return (typeof mo === "number" ? mo : mo.at) + (v.offset || 0);
  }
  function resolve(pos, t, u) {
    if (typeof pos === "string") return resolve(M.scene.anchors[pos], t, u);
    if (pos.lonLatHeight) return C.Cartesian3.fromDegrees(pos.lonLatHeight[0], pos.lonLatHeight[1], pos.lonLatHeight[2]);
    if (pos.local) return local(pos.local[0], pos.local[1], pos.local[2]);
    if (pos.entity) {
      const list = pos.asset ? [sources[pos.asset]] : Object.values(sources);
      for (const ds of list) { const e = ds && ds.entities.getById(pos.entity); const p = e && e.position && e.position.getValue(jd(t)); if (p) return p; }
      return null;
    }
    if (pos.from) { const a = resolve(pos.from, t, u), c = resolve(pos.to, t, u); return a && c ? C.Cartesian3.lerp(a, c, u, new C.Cartesian3()) : null; }
    return null;
  }
  function clockFn(shot, startT, prevRate) {
    const c = shot.clock || {}, t0 = c.at != null ? simTime(c.at) : startT;
    if (c.to != null) { const r = (simTime(c.to) - t0) / shot.dur; return { at: (x) => t0 + r * x, rate: () => r }; }
    if (Array.isArray(c.rate)) {
      const kf = c.rate, rateAt = (x) => { if (x <= kf[0][0]) return kf[0][1]; for (let i = 1; i < kf.length; i++) if (x <= kf[i][0]) { const u = (x - kf[i - 1][0]) / (kf[i][0] - kf[i - 1][0]); return kf[i - 1][1] + (kf[i][1] - kf[i - 1][1]) * EASE[kf[i][2] || "linear"](u); } return kf[kf.length - 1][1]; };
      const dt = 1 / 240, table = [t0]; for (let x = 0; x < shot.dur + dt; x += dt) table.push(table[table.length - 1] + rateAt(x + dt / 2) * dt);
      return { at: (x) => table[Math.min(table.length - 1, Math.round(x / dt))], rate: rateAt };
    }
    const r = c.rate != null ? c.rate : prevRate;
    return { at: (x) => t0 + r * x, rate: () => r };
  }

  // ---- overlays ---------------------------------------------------------------------------------------
  const tz = M.scene.clock.timeZone || "UTC", epochMs = Date.parse(M.scene.clock.epoch);
  const fmtClock = new Intl.DateTimeFormat("en-AU", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const num = (v) => (typeof v === "number" ? v.toLocaleString("en-AU") : v);
  const clockWidget = Object.values(M.widgets || {}).find((w) => w.type === "clock");
  function setClock(t, rate, show) {
    $("clock").classList.toggle("on", show);
    $("clock").querySelector("small").textContent = (clockWidget && clockWidget.title) || "Time";
    $("clock").querySelector("b").textContent = fmtClock.format(new Date(epochMs + t * 1000));
    const a = Math.abs(rate), n = a >= 10 ? Math.round(a) : Math.round(a * 100) / 100;
    $("rate").textContent = rate < 0 ? `◀◀ ×${n}` : rate === 0 ? "❚❚ PAUSED" : a < 0.95 ? `SLOW ×${n}` : a > 1.05 ? `▶▶ ×${n}` : "";
  }
  function setGauge(w, t) {
    const el = $("gauge"); el.classList.toggle("on", !!w); if (!w) return;
    const a = M.assets[w.series], v = seriesAt(w.series, t), th = a.thresholds && a.thresholds[w.threshold], lim = th && (typeof th === "number" ? th : th.value);
    el.querySelector("small").innerHTML = ""; el.querySelector("small").append(w.title || w.series); const tag = document.createElement("span"); tag.className = "basis"; tag.textContent = a.basis.toUpperCase(); el.querySelector("small").append(tag);
    el.querySelector("b").textContent = `${num(Math.round(v))} ${a.unit}`;
    el.querySelector(".fill").style.width = Math.min(100, (100 * v) / w.max) + "%"; el.querySelector(".fill").classList.toggle("ok", lim != null && v >= lim);
    el.querySelector(".tick").style.left = lim != null ? (100 * lim) / w.max + "%" : "-10px";
    el.querySelector(".lim").textContent = lim != null ? `${(th.label || "Limit")}: ${num(lim)} ${a.unit}` : "";
  }
  const tableEls = {};
  function buildTable(id, w) {
    const el = document.createElement("div"); el.className = "tbl";
    const rows = (w.metrics || []).map((ref) => { const [tk, mid] = ref.split("."); const out = M.outcomes.byTake[tk], m = out.metrics.find((x) => x.id === mid); return { tk, m, basis: m.basis || out.basis }; });
    const head = document.createElement("small"); head.append(w.title || ""); const tag = document.createElement("span"); tag.className = "basis";
    tag.textContent = [...new Set(rows.map((r) => r.basis.toUpperCase()))].join(" / ") + (rows.every((r) => r.m.scope === "ensemble") ? " · ALL RUNS" : ""); head.append(tag); el.append(head);
    const max = Math.max(...rows.map((r) => +r.m.value || 0)) || 1;
    for (const r of rows) {
      const d = document.createElement("div"); d.className = "r";
      const n = document.createElement("span"); n.textContent = M.takes[r.tk].label; const bar = document.createElement("i"), fill = document.createElement("u"); fill.style.width = (100 * r.m.value) / max + "%"; bar.append(fill);
      const v = document.createElement("b"); v.textContent = num(r.m.value) + (r.m.unit === "%" ? "%" : " " + (r.m.unit || "")); d.append(n, bar, v); el.append(d);
    }
    $("tables").append(el); tableEls[id] = el;
  }
  for (const [id, w] of Object.entries(M.widgets || {})) if (w.type === "table") buildTable(id, w);
  function setTitle(tt) {
    for (const place of ["lower", "center"]) {
      const el = $(place === "lower" ? "titleLower" : "titleCenter"), on = tt && (tt.place || "lower") === place;
      if (on) { el.querySelector("h1").textContent = tt.text; el.querySelector("p").textContent = tt.sub || ""; }
      el.classList.toggle("on", !!on);
    }
  }
  function setChip(takeId, shot) {
    const el = $("chip"); if (!takeId) { el.classList.remove("on"); return; }
    const take = M.takes[takeId], name = shot && shot.label === null ? "" : take.label + (shot && shot.labelExtra ? " " + shot.labelExtra : "");
    el.innerHTML = ""; if (name) { const s = document.createElement("b"); s.textContent = name; el.append(s, " · "); }
    const s = document.createElement("span"); s.textContent = takeTag(takeId) + (take.basisNote ? " · " + take.basisNote : ""); el.append(s);
    for (const line of ensembleLines(takeId)) { const e = document.createElement("em"); e.textContent = line; el.append(e); }
    el.classList.add("on");
  }
  function showTake(takeId) {
    const on = new Set(takeId ? M.takes[takeId].assets : []);
    for (const [id, ds] of Object.entries(sources)) ds.show = contextIds.has(id) || on.has(id);
  }
  function setEffects(list, rate) {
    const types = Object.fromEntries(list.map((e) => [e.type, e]));
    $("vignette").classList.toggle("on", !!types.vignette);
    const g = types.grade && types.grade.mode;
    viewer.canvas.style.filter = g === "vivid" ? "saturate(1.4) contrast(1.14)" : g === "desaturate" ? "grayscale(.85) contrast(1.06)" : g === "night" ? "brightness(.55) saturate(.7)" : "";
    $("tape").classList.toggle("on", !!types.tape); $("tape").classList.toggle("jitter", !!types.tape && !reduced);
    $("tapeLegend").textContent = rate < 0 ? "◀◀ REW" : "FF ▶▶";
  }

  // ---- playback -----------------------------------------------------------------------------------------
  let mode = "idle", plan = [], playStart = 0, lastView = null;
  function buildPlan() {
    plan = []; let t = 0, rate = 1, wall = 0;
    for (const shot of M.shots) { const fn = clockFn(shot, t, rate); plan.push({ shot, fn, wall0: wall }); t = clamp(fn.at(shot.dur)); rate = fn.rate(shot.dur); wall += shot.dur; }
    plan.total = wall;
  }
  function applyCamera(cam, t, u) {
    if (typeof cam === "string") cam = M.cameras[cam];
    const target = resolve(cam.target, t, u);
    if (cam.eye) {
      const eye = resolve(cam.eye, t, u); if (!eye || !target || C.Cartesian3.equalsEpsilon(eye, target, 1e-6)) return;
      viewer.camera.setView({ destination: eye, orientation: { direction: C.Cartesian3.normalize(C.Cartesian3.subtract(target, eye, new C.Cartesian3()), new C.Cartesian3()), up: C.Cartesian3.normalize(eye, new C.Cartesian3()) } }); return;
    }
    if (!target) { if (lastView) viewer.camera.lookAt(lastView.target, lastView.hpr); return; }
    const hpr = new C.HeadingPitchRange(C.Math.toRadians(interp(cam.heading, u)), C.Math.toRadians(interp(cam.pitch, u)), interp(cam.range, u));
    viewer.camera.lookAt(target, hpr); lastView = { target, hpr };
  }
  function frameShot(entry, x) {
    const { shot, fn } = entry, t = clamp(fn.at(x)), rate = fn.rate(x), u = Math.min(1, x / shot.dur);
    clock.currentTime = jd(t);
    setSurface(shotSurface(shot)); showTake(shot.take); setChip(shot.take, shot);
    applyCamera(shot.camera, t, u);
    let cur = null; for (const tt of shot.titles || []) if (x >= tt.t && (tt.until == null || x < tt.until)) cur = tt;
    setTitle(cur);
    const shown = (shot.show || []).filter((s) => x >= (s.t || 0)).map((s) => [s.widget, M.widgets[s.widget]]);
    setClock(t, rate, shown.some(([, w]) => w.type === "clock"));
    const g = shown.find(([, w]) => w.type === "gauge"); setGauge(g && g[1], t);
    for (const [id, el] of Object.entries(tableEls)) el.classList.toggle("on", shown.some(([wid]) => wid === id));
    setEffects([...((M.style && M.style.effects) || []), ...(shot.effects || [])], rate);
    document.body.classList.toggle("letterbox", shot.letterbox != null ? shot.letterbox : !!(M.style && M.style.letterbox));
  }
  function startReplay() {
    buildPlan(); mode = "intro"; lastView = null;
    document.body.classList.add("cine"); document.body.classList.remove("explore");
    clock.shouldAnimate = false; $("toast").classList.remove("on");
    viewer.camera.lookAtTransform(C.Matrix4.IDENTITY);
    const settle = ((M.intro && M.intro.settle) || 0) * 1000, began = performance.now();
    frameShot(plan[0], 0); setTitle(null); // time is held at the first shot's start until playback begins
    const wait = () => { if (mode !== "intro") return; if (performance.now() - began >= settle || (globe.tilesLoaded && performance.now() - began > 1200)) { mode = "play"; playStart = performance.now(); } else setTimeout(wait, 100); };
    wait();
  }
  function handoff(withMessage) {
    const h = M.handoff || {}; mode = "explore";
    document.body.classList.remove("cine", "letterbox"); document.body.classList.add("explore");
    setTitle(null); setEffects([], 1); setGauge(null); for (const el of Object.values(tableEls)) el.classList.remove("on");
    if (h.at != null) clock.currentTime = jd(simTime(h.at));
    setSurface(defaultSurface); $("ground").value = defaultSurface;
    if (h.camera) applyCamera(h.camera, C.JulianDate.secondsDifference(clock.currentTime, epoch), 0);
    viewer.camera.lookAtTransform(C.Matrix4.IDENTITY);
    selectTake(h.take || Object.keys(M.takes)[0]);
    clock.multiplier = h.rate != null ? h.rate : 1; $("speed").value = String(clock.multiplier); clock.shouldAnimate = true; $("pause").textContent = "❚❚";
    if (withMessage && h.message) { $("toast").textContent = h.message; $("toast").classList.add("on"); setTimeout(() => $("toast").classList.remove("on"), 4500); }
  }

  // ---- explore panel ----------------------------------------------------------------------------------------
  let currentTake = null;
  const ens = M.extensions && M.extensions["x-ensemble"];
  function drawHist() {
    const svg = $("hist"); if (!ens) { svg.style.display = "none"; return; }
    const ids = Object.keys(ens.tonnes), all = ids.flatMap((i) => ens.tonnes[i]), lo = Math.floor(Math.min(...all) / 100) * 100 - 50, hi = Math.ceil(Math.max(...all) / 100) * 100 + 50, bin = 50;
    const W = 320, rowH = 30, X = (v) => 4 + ((v - lo) / (hi - lo)) * (W - 8);
    let s = "";
    ids.forEach((id, r) => {
      const y0 = 8 + r * rowH, countsBy = {}; for (const v of ens.tonnes[id]) { const k = Math.floor(v / bin) * bin; countsBy[k] = (countsBy[k] || 0) + 1; }
      const top = Math.max(...Object.values(countsBy)), sel = id === currentTake;
      for (const [k, n] of Object.entries(countsBy)) { const h = (n / top) * (rowH - 9); s += `<rect x="${X(+k) + 0.5}" y="${y0 + rowH - 6 - h}" width="${X(+k + bin) - X(+k) - 1}" height="${h}" fill="${sel ? "#ffb547" : "rgba(244,241,234,.3)"}"/>`; }
      s += `<text x="4" y="${y0 + 6}" style="${sel ? "fill:#ffb547;font-weight:600" : ""}">${id} · ${M.takes[id].label}</text>`;
    });
    const base = 8 + ids.length * rowH - 4;
    s += `<line x1="${X(ens.plan)}" x2="${X(ens.plan)}" y1="4" y2="${base}" stroke="#f4f1ea" stroke-dasharray="3 3"/><text x="${X(ens.plan) + 4}" y="${base + 10}">plan ${num(ens.plan)} ${ens.unit}</text>`;
    s += `<text x="4" y="${base + 10}">${num(lo + 50)}</text><text x="${W - 4}" y="${base + 10}" text-anchor="end">${num(hi - 50)} ${ens.unit} a shift</text>`;
    svg.innerHTML = s;
  }
  function selectTake(id) {
    currentTake = id; showTake(id);
    for (const btn of $("takeBtns").children) btn.classList.toggle("sel", btn.dataset.take === id);
    const take = M.takes[id], out = M.outcomes.byTake[id] || {};
    $("tag").innerHTML = ""; $("tag").append(takeTag(id)); for (const l of ensembleLines(id)) { const d = document.createElement("div"); d.id = "ens"; d.textContent = l; $("tag").append(d); }
    $("change").textContent = take.change || take.description || "";
    const tb = $("metrics"); tb.innerHTML = "<tr><th>Outcome</th><th></th></tr>";
    for (const m of out.metrics || []) {
      const tr = document.createElement("tr"), a = document.createElement("td"), c = document.createElement("td");
      a.textContent = m.name + (m.scope === "ensemble" ? "" : " (this run)"); c.textContent = num(m.value) + (m.unit === "%" ? "%" : m.unit ? " " + m.unit : ""); tr.append(a, c); tb.append(tr);
    }
    drawHist();
  }
  for (const [id, take] of Object.entries(M.takes)) {
    const btn = document.createElement("button"); btn.dataset.take = id; btn.innerHTML = "<small></small>"; btn.querySelector("small").textContent = "TAKE " + id; btn.append(take.label);
    btn.onclick = () => selectTake(id); $("takeBtns").append(btn);
  }
  $("takeBtns").style.flexWrap = "wrap"; for (const btn of $("takeBtns").children) btn.style.flex = "1 1 44%";
  $("exTitle").textContent = M.title; $("exSummary").textContent = M.outcomes.verdict || M.summary;
  $("replay").onclick = startReplay;
  $("pause").onclick = () => { clock.shouldAnimate = !clock.shouldAnimate; $("pause").textContent = clock.shouldAnimate ? "❚❚" : "▶"; };
  $("speed").onchange = (e) => { clock.multiplier = +e.target.value; };
  $("ground").oninput = (e) => setSurface(+e.target.value);
  $("skip").onclick = () => handoff(false);
  addEventListener("keydown", (e) => { if (e.key === "Escape" && (mode === "play" || mode === "intro")) handoff(false); });

  // ---- start card ----------------------------------------------------------------------------------------------
  $("stTitle").textContent = M.title; $("stSummary").textContent = M.summary; $("stDisclaimer").textContent = M.metadata.disclaimer || "";
  $("creditL").textContent = "DTSR draft " + M.dtsr + " · " + ((M.style && M.style.credit) || "");
  $("creditR").textContent = M.metadata.disclaimer ? "Illustrative · not any company's data" : "";
  $("play").disabled = $("toExplore").disabled = false;
  $("play").onclick = () => { $("start").classList.add("gone"); startReplay(); };
  $("toExplore").onclick = () => { $("start").classList.add("gone"); buildPlan(); handoff(false); };
  buildPlan(); frameShot(plan[0], 0); setTitle(null); setChip(null); $("clock").classList.remove("on"); document.body.classList.remove("letterbox");

  // ---- render loop ------------------------------------------------------------------------------------------------
  function tick() {
    try {
      if (mode === "play") {
        const x = (performance.now() - playStart) / 1000;
        if (x >= plan.total) handoff(true);
        else { let e = plan[0]; for (const p of plan) if (x >= p.wall0) e = p; frameShot(e, x - e.wall0); }
      } else if (mode === "explore") setClock(C.JulianDate.secondsDifference(clock.currentTime, epoch), clock.shouldAnimate ? clock.multiplier : 0, true);
      viewer.resize(); viewer.render();
    } catch (err) { console.error(err); }
    requestAnimationFrame(tick);
  }
  window.dtsr = { M, plan: () => plan, mode: () => mode, seek: (x) => { mode = "play"; playStart = performance.now() - x * 1000; } };
  requestAnimationFrame(tick);
})();
