// A minimal DTSR 0.2 player for the Ravenhall manifest, on plain CesiumJS.
// It follows the manifest for shots, cameras, clock, titles, widgets, effects and handoff.
// It does NOT load the manifest's assets (they are not published): take assets are
// replaced by tracks from sim.js, and the context by a drawn layout.
(async function () {
  "use strict";
  const C = Cesium, $ = (id) => document.getElementById(id);
  const M = await (await fetch("../../examples/ravenhall/manifest.json")).json();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---- geometry -----------------------------------------------------------
  const padLL = M.scene.anchors.pad.lonLatHeight;
  const enu = C.Transforms.eastNorthUpToFixedFrame(C.Cartesian3.fromDegrees(padLL[0], padLL[1], 0));
  const world = (x, y, z) => C.Matrix4.multiplyByPoint(enu, new C.Cartesian3(x, y, z || 0), new C.Cartesian3());
  const epoch = C.JulianDate.fromIso8601(M.scene.clock.epoch);
  const jd = (t) => C.JulianDate.addSeconds(epoch, t, new C.JulianDate());
  const END = M.scene.clock.end;

  // ---- viewer ---------------------------------------------------------------
  const viewer = new C.Viewer("map", {
    baseLayer: new C.ImageryLayer(new C.UrlTemplateImageryProvider({
      url: "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", maximumLevel: 19 })),
    animation: false, timeline: true, baseLayerPicker: false, geocoder: false, homeButton: false, sceneModePicker: false,
    navigationHelpButton: false, fullscreenButton: false, infoBox: false, selectionIndicator: false,
    useDefaultRenderLoop: false,
  });
  window.viewer = viewer;
  const scene = viewer.scene, clock = viewer.clock;
  scene.globe.depthTestAgainstTerrain = false;
  viewer.shadows = true; viewer.terrainShadows = C.ShadowMode.RECEIVE_ONLY;
  viewer.shadowMap.softShadows = true; viewer.shadowMap.size = 4096; viewer.shadowMap.maximumDistance = 900; viewer.shadowMap.darkness = 0.45;
  clock.startTime = epoch.clone(); clock.stopTime = jd(END); clock.currentTime = epoch.clone();
  clock.clockRange = C.ClockRange.CLAMPED; clock.shouldAnimate = false;
  viewer.timeline.zoomTo(clock.startTime, clock.stopTime);

  // ---- stand-in data ----------------------------------------------------------
  const sim = StandinSim.build(M), L = StandinSim.layout;
  window.sim = sim;
  const sources = {};

  function buildContext() {
    const ds = new C.CustomDataSource("context");
    const road = (pts, width, color) => ds.entities.add({ corridor: {
      positions: pts.map((p) => world(p[0], p[1], 0)), width, height: 0.2, cornerType: C.CornerType.ROUNDED,
      material: C.Color.fromCssColorString(color) } });
    road(L.SERVICE_IN, 9, "rgba(58,60,64,.92)"); road(L.ENTRY, 8, "rgba(58,60,64,.92)"); road(L.LOOP, 8, "rgba(72,70,66,.92)");
    const rect = (x0, y0, x1, y1, h, color) => ds.entities.add({ polygon: {
      hierarchy: [world(x0, y0), world(x1, y0), world(x1, y1), world(x0, y1)], height: h, material: C.Color.fromCssColorString(color) } });
    rect(-8, -50, 64, 62, 0.25, "rgba(150,148,140,.9)");       // pad
    rect(-46, -54, -8, 54, 0.22, "rgba(74,58,44,.92)");        // tipping face
    L.BAY_Y.forEach((y, i) => {
      rect(-6, y - 6, 16, y + 6, 0.3, i === 1 || i === 2 ? "rgba(120,170,120,.9)" : "rgba(176,172,160,.9)");
      for (const dy of [-6.6, 6.6]) ds.entities.add({ position: world(5, y + dy, 0.6), box: { dimensions: new C.Cartesian3(22, 0.5, 1.2), material: C.Color.fromCssColorString("#d8d2c0") } });
      ds.entities.add({ position: world(-2, y, 7), label: { text: String(i + 1), font: "600 20px sans-serif", fillColor: C.Color.WHITE, outlineColor: C.Color.BLACK, outlineWidth: 3,
        style: C.LabelStyle.FILL_AND_OUTLINE, distanceDisplayCondition: new C.DistanceDisplayCondition(0, 590), disableDepthTestDistance: Number.POSITIVE_INFINITY } });
    });
    L.BAY_Y.forEach((y, i) => ds.entities.add({ position: world(-17 - (i % 2) * 3, y + (i % 3) - 1, 0.2),
      ellipsoid: { radii: new C.Cartesian3(8 + (i % 3), 6.5, 2.2 + (i % 2) * 0.7), material: C.Color.fromCssColorString("#5b4a3a") } }));
    ds.entities.add({ position: world(L.GATE[0] + 3, L.GATE[1] + 10, 1.5), box: { dimensions: new C.Cartesian3(6, 4, 3), material: C.Color.fromCssColorString("#7b4a3a") } });
    ds.entities.add({ position: world(L.GATE[0] + 3, L.GATE[1] + 10, 3.15), box: { dimensions: new C.Cartesian3(7.2, 5.2, 0.3), material: C.Color.fromCssColorString("#30343a") } });
    ds.entities.add({ position: world(L.GATE[0] + 3, L.GATE[1] + 10, 6), label: { text: "Weighbridge", font: "500 13px sans-serif", fillColor: C.Color.WHITE, outlineColor: C.Color.BLACK, outlineWidth: 3,
      style: C.LabelStyle.FILL_AND_OUTLINE, distanceDisplayCondition: new C.DistanceDisplayCondition(0, 400), disableDepthTestDistance: Number.POSITIVE_INFINITY } });
    return ds;
  }

  const TINT = { S: "#3fa95a", M: "#c4c7ca", L: "#ee8420" };
  // Default: one real textured model, tinted by size class as the manifest's encoding describes
  // (green small, untinted medium, orange large). ?trucks=drawn switches to the generated tipping trucks.
  const REAL = new URLSearchParams(location.search).get("trucks") !== "drawn";
  const REAL_URL = "https://cdn.jsdelivr.net/gh/KhronosGroup/glTF-Sample-Assets@main/Models/CesiumMilkTruck/glTF-Binary/CesiumMilkTruck.glb";
  const REAL_SCALE = { S: 1.15, M: 1.5, L: 1.9 }, REAL_TINT = { S: "#2fa84f", M: null, L: "#f07c12" }, REAL_HEADING = 0;
  const TILTS = [0, 0.33, 0.66];
  const MODELS = {};
  for (const cls of ["S", "M", "L"]) MODELS[cls] = TILTS.map((a) => StandinTrucks.truck(StandinSim.CLASSES[cls], TINT[cls], a));
  const byId = {};
  function buildTake(assetId) {
    const take = sim[assetId], ds = new C.CustomDataSource(assetId);
    byId[assetId] = {};
    for (const tr of take.trucks) {
      byId[assetId][tr.id] = tr;
      const s = tr.track.s, times = s.map((p) => jd(p.t));
      const pos = new C.SampledPositionProperty(), rot = new C.SampledProperty(C.Quaternion), pp = [], q = [];
      for (const p of s) { const w = world(p.x, p.y, 0.3); pp.push(w); q.push(C.Transforms.headingPitchRollQuaternion(w, new C.HeadingPitchRoll(-p.th + (REAL ? REAL_HEADING : 0), 0, 0))); }
      pos.addSamples(times, pp); rot.addSamples(times, q);
      // body raises in two steps at the start of tipping and lowers at the end
      const a = tr.tipStart, b = tr.tipEnd, t0 = s[0].t, t1 = s[s.length - 1].t;
      const spans = [[[t0, a + 2], [b - 2, t1]], [[a + 2, a + 4.5], [b - 4.5, b - 2]], [[a + 4.5, b - 4.5]]];
      if (REAL) {
        ds.entities.add({ id: tr.id, position: pos, orientation: rot,
          availability: new C.TimeIntervalCollection([new C.TimeInterval({ start: times[0], stop: times[times.length - 1] })]),
          model: { uri: REAL_URL, scale: REAL_SCALE[tr.cls], runAnimations: false, shadows: C.ShadowMode.ENABLED,
            color: REAL_TINT[tr.cls] ? C.Color.fromCssColorString(REAL_TINT[tr.cls]) : undefined, colorBlendMode: C.ColorBlendMode.MIX, colorBlendAmount: REAL_TINT[tr.cls] ? 0.5 : 0 } });
        continue;
      }
      spans.forEach((list, i) => ds.entities.add({ id: tr.id + (i ? "-tilt" + i : ""), position: pos, orientation: rot,
        availability: new C.TimeIntervalCollection(list.map(([x, y]) => new C.TimeInterval({ start: jd(x), stop: jd(y), isStopIncluded: false }))),
        model: { uri: MODELS[tr.cls][i], shadows: C.ShadowMode.ENABLED } }));
    }
    return ds;
  }
  sources.context = buildContext(); await viewer.dataSources.add(sources.context);
  for (const id of ["scenario-a", "scenario-b", "scenario-c"]) { sources[id] = buildTake(id); sources[id].show = false; await viewer.dataSources.add(sources[id]); }

  // ---- manifest helpers --------------------------------------------------------
  const ORDER = ["observed", "reconstructed", "simulated", "illustrative"];
  const counts = (a) => a.role !== "dependency" && a.type !== "imagery-xyz";
  function takeTag(id) { // weakest-part rule, spec section 9
    const take = M.takes[id];
    const parts = [...take.assets, ...((M.context && M.context.assets) || [])].map((a) => M.assets[a]).filter(counts).map((a) => ORDER.indexOf(a.basis));
    let weakest = Math.max(...parts), partly = parts.some((p) => p < weakest);
    if (take.basis && ORDER.indexOf(take.basis) >= weakest) { weakest = ORDER.indexOf(take.basis); partly = false; }
    return (partly ? "PARTLY " : "") + ORDER[weakest].toUpperCase();
  }
  const EASE = { linear: (x) => x, smooth: (x) => 3 * x * x - 2 * x * x * x, in: (x) => x * x, out: (x) => 1 - (1 - x) * (1 - x) };
  const defEase = (M.style && M.style.ease) || "smooth";
  function interp(v, u) { if (typeof v === "number") return v; return v[0] + (v[1] - v[0]) * EASE[v[2] || defEase](u); }
  function simTime(v) {
    if (typeof v === "number") return v;
    if (typeof v === "string") { const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?)?$/.exec(v); return (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0); }
    const mo = M.scene.moments[v.moment]; return (typeof mo === "number" ? mo : mo.at) + (v.offset || 0);
  }
  function anchorLocal(name) { // lon/lat of an anchor as local metres; heights are flattened in this stand-in
    const a = M.scene.anchors[name].lonLatHeight;
    const p = C.Matrix4.multiplyByPoint(C.Matrix4.inverse(enu, new C.Matrix4()), C.Cartesian3.fromDegrees(a[0], a[1], 0), new C.Cartesian3());
    return [p.x, p.y];
  }
  function resolve(pos, t, u) {
    if (typeof pos === "string") { const a = M.scene.anchors[pos].lonLatHeight; return C.Cartesian3.fromDegrees(a[0], a[1], 1.5); }
    if (pos.lonLatHeight) return C.Cartesian3.fromDegrees(pos.lonLatHeight[0], pos.lonLatHeight[1], 1.5);
    if (pos.local) return world(pos.local[1], pos.local[0], pos.local[2]);
    if (pos.entity) {
      const tr = pos.asset ? byId[pos.asset][pos.entity] : Object.values(byId).map((m) => m[pos.entity]).find(Boolean);
      const p = tr && StandinSim.sample(tr, t);
      return p ? world(p.x, p.y, pos.height != null ? pos.height : 2) : null;
    }
    if (pos.from) { const a = resolve(pos.from, t, u), b = resolve(pos.to, t, u); return a && b ? C.Cartesian3.lerp(a, b, u, new C.Cartesian3()) : null; }
    return null;
  }

  // ---- shots: resolve the authoring queries against the stand-in data ------------
  // The spec says the authoring tool resolves these searches and writes entity ids and
  // start times into the file. The ids in the manifest belong to data we do not have, so
  // the same searches are re-run here.
  const cutShots = structuredClone(M.shots);
  function nearAnchor(asset, anchor, radius, from, step) {
    const [ax, ay] = anchorLocal(anchor);
    for (let t = from; t < END; t += step) for (const tr of sim[asset].trucks) {
      const p = StandinSim.sample(tr, t); if (p && Math.hypot(p.x - ax, p.y - ay) < radius) return { id: tr.id, at: t };
    }
  }
  const requery = {
    road: () => nearAnchor("scenario-a", "road", 60, 2400, 6),
    exit: () => nearAnchor("scenario-a", "exit", 60, 2520, 6),
    "slow-motion": () => { const tr = sim["scenario-a"].trucks.filter((t) => t.turnEnd >= 11160).sort((a, b) => a.turnEnd - b.turnEnd)[0]; return { id: tr.id, at: tr.turnEnd }; },
  };
  for (const s of cutShots) if (requery[s.id]) { const r = requery[s.id](); if (r) { s.camera.target.entity = r.id; s.clock.at = r.at; } }

  // simulation time as a function of shot time, per shot
  function clockFn(shot, startT, prevRate) {
    const c = shot.clock || {};
    const t0 = c.at != null ? simTime(c.at) : startT;
    if (c.to != null) { const r = (simTime(c.to) - t0) / shot.dur; return { t0, at: (x) => t0 + r * x, rate: () => r }; }
    if (Array.isArray(c.rate)) {
      const kf = c.rate, rateAt = (x) => {
        if (x <= kf[0][0]) return kf[0][1];
        for (let i = 1; i < kf.length; i++) if (x <= kf[i][0]) { const u = (x - kf[i - 1][0]) / (kf[i][0] - kf[i - 1][0]); return kf[i - 1][1] + (kf[i][1] - kf[i - 1][1]) * EASE[kf[i][2] || "linear"](u); }
        return kf[kf.length - 1][1];
      };
      const dt = 1 / 240, table = [t0]; for (let x = 0; x < shot.dur + dt; x += dt) table.push(table[table.length - 1] + rateAt(x + dt / 2) * dt);
      return { t0, at: (x) => table[Math.min(table.length - 1, Math.round(x / dt))], rate: rateAt };
    }
    const r = c.rate != null ? c.rate : prevRate;
    return { t0, at: (x) => t0 + r * x, rate: () => r };
  }
  const clamp = (t) => Math.max(0, Math.min(END, t));

  // ---- overlays -------------------------------------------------------------------
  const tz = M.scene.clock.timeZone || "UTC";
  const fmtClock = new Intl.DateTimeFormat("en-AU", { timeZone: tz, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
  const epochMs = Date.parse(M.scene.clock.epoch);
  function setClock(t, rate, show) {
    $("clock").classList.toggle("on", show);
    $("clock").querySelector("small").textContent = (M.widgets.siteClock && M.widgets.siteClock.title) || "Time";
    $("clock").querySelector("b").textContent = fmtClock.format(new Date(epochMs + t * 1000));
    const a = Math.abs(rate), n = a >= 10 ? Math.round(a) : Math.round(a * 100) / 100;
    $("rate").textContent = rate < 0 ? `◀◀ ×${n}` : rate === 0 ? "❚❚ FROZEN" : a < 0.95 ? `SLOW ×${n}` : a > 1.05 ? `▶▶ ×${n}` : "";
  }
  function setTitle(tt) {
    for (const place of ["lower", "center"]) {
      const el = $(place === "lower" ? "titleLower" : "titleCenter"), on = tt && (tt.place || "lower") === place;
      if (on) { el.querySelector("h1").textContent = tt.text; el.querySelector("p").textContent = tt.sub || ""; }
      el.classList.toggle("on", !!on);
    }
  }
  function setChip(takeId, shot) {
    const el = $("chip");
    if (!takeId) { el.classList.remove("on"); return; }
    const take = M.takes[takeId], name = shot && shot.label === null ? "" : take.label + (shot && shot.labelExtra ? " " + shot.labelExtra : "");
    el.innerHTML = ""; if (name) { const b = document.createElement("b"); b.textContent = name; el.append(b, " · "); }
    const s = document.createElement("span"); s.textContent = takeTag(takeId) + (take.basisNote ? " · " + take.basisNote : ""); el.append(s);
    el.classList.add("on");
  }
  function showTake(takeId) {
    for (const id of ["scenario-a", "scenario-b", "scenario-c"]) sources[id].show = !!takeId && M.takes[takeId].assets.includes(id);
  }
  function setEffects(list, rate) {
    const types = Object.fromEntries(list.map((e) => [e.type, e]));
    $("vignette").classList.toggle("on", !!types.vignette);
    const g = types.grade && types.grade.mode;
    viewer.canvas.style.filter = g === "vivid" ? "saturate(1.4) contrast(1.14)" : g === "desaturate" ? "grayscale(.85) contrast(1.06)" : g === "night" ? "brightness(.55) saturate(.7)" : "";
    $("tape").classList.toggle("on", !!types.tape); $("tape").classList.toggle("jitter", !!types.tape && !reduced);
    $("tapeLegend").textContent = rate < 0 ? "◀◀ REW" : "FF ▶▶";
  }

  // ---- playback ----------------------------------------------------------------------
  let mode = "idle", plan = [], playStart = 0, lastView = null;
  function buildPlan() {
    plan = []; let t = 0, rate = 1, wall = 0;
    for (const shot of cutShots) {
      const fn = clockFn(shot, t, rate); plan.push({ shot, fn, wall0: wall });
      t = clamp(fn.at(shot.dur)); rate = fn.rate(shot.dur); wall += shot.dur;
    }
    plan.total = wall;
  }
  function applyCamera(cam, t, u) {
    if (typeof cam === "string") cam = M.cameras[cam];
    const target = resolve(cam.target, t, u);
    if (cam.eye) {
      const eye = resolve(cam.eye, t, u); if (!eye || !target || C.Cartesian3.equalsEpsilon(eye, target, 1e-6)) return;
      const dir = C.Cartesian3.normalize(C.Cartesian3.subtract(target, eye, new C.Cartesian3()), new C.Cartesian3());
      viewer.camera.setView({ destination: eye, orientation: { direction: dir, up: C.Cartesian3.normalize(eye, new C.Cartesian3()) } }); return;
    }
    if (!target) { if (lastView) viewer.camera.lookAt(lastView.target, lastView.hpr); return; }
    const hpr = new C.HeadingPitchRange(C.Math.toRadians(interp(cam.heading, u)), C.Math.toRadians(interp(cam.pitch, u)), interp(cam.range, u));
    viewer.camera.lookAt(target, hpr); lastView = { target, hpr };
  }
  function frameShot(entry, x) {
    const { shot, fn } = entry, t = clamp(fn.at(x)), rate = fn.rate(x), u = Math.min(1, x / shot.dur);
    clock.currentTime = jd(t);
    showTake(shot.take); setChip(shot.take, shot);
    applyCamera(shot.camera, t, u);
    const titles = shot.titles || []; let cur = null;
    for (const tt of titles) if (x >= tt.t && (tt.until == null || x < tt.until)) cur = tt;
    setTitle(cur);
    setClock(t, rate, (shot.show || []).some((s) => M.widgets[s.widget] && M.widgets[s.widget].type === "clock" && x >= (s.t || 0)));
    setEffects([...((M.style && M.style.effects) || []), ...(shot.effects || [])], rate);
    document.body.classList.toggle("letterbox", shot.letterbox != null ? shot.letterbox : !!(M.style && M.style.letterbox));
  }

  function startReplay() {
    buildPlan(); mode = "intro"; lastView = null;
    document.body.classList.add("cine"); document.body.classList.remove("explore");
    clock.shouldAnimate = false; $("toast").classList.remove("on");
    viewer.camera.lookAtTransform(C.Matrix4.IDENTITY);
    const settle = ((M.intro && M.intro.settle) || 0) * 1000, began = performance.now();
    frameShot(plan[0], 0); setTitle(null); // hold time still at the first shot's start (spec section 10)
    const wait = () => {
      if (mode !== "intro") return;
      if (performance.now() - began >= settle || (scene.globe.tilesLoaded && performance.now() - began > 1200)) { mode = "play"; playStart = performance.now(); }
      else setTimeout(wait, 100);
    };
    wait();
  }
  function handoff(withMessage) {
    const h = M.handoff || {};
    mode = "explore";
    document.body.classList.remove("cine", "letterbox"); document.body.classList.add("explore");
    setTitle(null); setEffects([], 1);
    if (h.at != null) clock.currentTime = jd(simTime(h.at));
    if (h.camera) { applyCamera(h.camera, 0, 0); }
    viewer.camera.lookAtTransform(C.Matrix4.IDENTITY); // give the map back
    selectTake(h.take || Object.keys(M.takes)[0]);
    clock.multiplier = h.rate != null ? h.rate : 1; $("speed").value = String(clock.multiplier); clock.shouldAnimate = true; $("pause").textContent = "❚❚";
    if (C.JulianDate.secondsDifference(clock.currentTime, clock.stopTime) >= -1) clock.currentTime = jd(simTime({ moment: "peak" }));
    if (withMessage && h.message) { $("toast").textContent = h.message; $("toast").classList.add("on"); setTimeout(() => $("toast").classList.remove("on"), 4500); }
  }

  // ---- explore panel ------------------------------------------------------------------
  let currentTake = null;
  function selectTake(id) {
    currentTake = id; showTake(id);
    for (const b of $("takeBtns").children) b.classList.toggle("sel", b.dataset.take === id);
    const take = M.takes[id], out = (M.outcomes.byTake[id] || {}), mine = sim[take.assets[0]].metrics;
    $("tag").textContent = takeTag(id) + " · " + (M.assets[take.assets[0]].production.model) + " replaced by stand-in";
    $("change").textContent = take.change || take.description || "";
    const tb = $("metrics"); tb.innerHTML = "<tr><th>Outcome</th><th>Manifest</th><th>Stand-in</th></tr>";
    for (const m of out.metrics || []) {
      const tr = document.createElement("tr");
      for (const v of [m.name + (m.unit && m.unit !== "trucks" ? ` (${m.unit})` : ""), m.value, mine[m.id] != null ? mine[m.id] : "–"]) { const td = document.createElement("td"); td.textContent = v; tr.append(td); }
      tb.append(tr);
    }
  }
  for (const [id, take] of Object.entries(M.takes)) {
    const b = document.createElement("button"); b.dataset.take = id; b.innerHTML = "<small></small>"; b.querySelector("small").textContent = "TAKE " + id; b.append(take.label);
    b.onclick = () => selectTake(id); $("takeBtns").append(b);
  }
  $("exTitle").textContent = M.title; $("exSummary").textContent = M.summary;
  $("replay").onclick = startReplay;
  $("pause").onclick = () => { clock.shouldAnimate = !clock.shouldAnimate; $("pause").textContent = clock.shouldAnimate ? "❚❚" : "▶"; };
  $("speed").onchange = (e) => { clock.multiplier = +e.target.value; };
  $("skip").onclick = () => handoff(false);
  addEventListener("keydown", (e) => { if (e.key === "Escape" && (mode === "play" || mode === "intro")) handoff(false); });

  // ---- start card -----------------------------------------------------------------------
  $("stTitle").textContent = M.title; $("stSummary").textContent = M.summary; $("stDisclaimer").textContent = M.metadata.disclaimer || "";
  $("creditL").innerHTML = "<em>STAND-IN DATA</em> · not Cartesive's tracks · format: DTSR draft " + M.dtsr + (REAL ? " · Truck model: Cesium Milk Truck, CC BY 4.0" : "");
  $("play").disabled = $("toExplore").disabled = false;
  $("play").onclick = () => { $("start").classList.add("gone"); startReplay(); };
  $("toExplore").onclick = () => { $("start").classList.add("gone"); buildPlan(); handoff(false); };

  // opening view while the start card is up
  buildPlan(); frameShot(plan[0], 0); setTitle(null); setChip(null); $("clock").classList.remove("on");
  document.body.classList.remove("letterbox");

  // ---- render loop -------------------------------------------------------------------------
  function tick() {
    try {
      if (mode === "play") {
        const x = (performance.now() - playStart) / 1000;
        if (x >= plan.total) handoff(true);
        else { let e = plan[0]; for (const p of plan) if (x >= p.wall0) e = p; frameShot(e, x - e.wall0); }
      } else if (mode === "explore") {
        const t = C.JulianDate.secondsDifference(clock.currentTime, epoch);
        setClock(t, clock.shouldAnimate ? clock.multiplier : 0, true);
      }
      viewer.resize(); viewer.render();
    } catch (err) { console.error(err); }
    requestAnimationFrame(tick);
  }
  window.dtsr = { M, plan: () => plan, mode: () => mode, seek: (x) => { mode = "play"; playStart = performance.now() - x * 1000; } };
  requestAnimationFrame(tick);
})();
