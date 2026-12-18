// Stand-in truck simulation for the Ravenhall DTSR example.
// NOT Cartesive's landfill-sim: the manifest's data files are not published, so this
// regenerates plausible truck tracks from the parameters the manifest states
// (132 trucks, six bays, three bay rules, mean tipping times, sigma 0.3, seed 8).
// Coordinates are local metres from the "pad" anchor: x east, y north. th is the
// direction the truck faces, radians anticlockwise from east.
(function (root) {
  "use strict";

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(rnd) {
    let u = 0, v = 0;
    while (u === 0) u = rnd();
    while (v === 0) v = rnd();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  // ---- layout -------------------------------------------------------------
  function chaikin(pts, n) {
    for (let k = 0; k < n; k++) {
      const out = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
        out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
      out.push(pts[pts.length - 1]);
      pts = out;
    }
    return pts;
  }
  const GATE = [337, 110];
  const QUEUE_HEAD = [77, -15];
  const EXIT = [165, 120];
  const SERVICE_IN = chaikin([[560, 158], [450, 135], GATE], 2);
  const ENTRY = chaikin([GATE, [290, 86], [235, 42], [185, 8], [135, -11], QUEUE_HEAD], 3);
  const LOOP = chaikin([[40, 62], [58, 96], [105, 116], EXIT, [250, 136], [337, 130], [450, 152], [560, 176]], 3);
  const BAY_Y = [37.5, 22.5, 7.5, -7.5, -22.5, -37.5]; // bay 1 is northmost
  const BAY_X = 2, STAGE_X = 27, LANE_IN_X = 50, LANE_OUT_X = 40;
  const SLOT = 13; // metres between queued trucks
  const CLASSES = {
    S: { n: 60, len: 6.5, w: 2.4, h: 2.7 },
    M: { n: 49, len: 9, w: 2.5, h: 3.3 },
    L: { n: 23, len: 12, w: 2.6, h: 3.7 },
  };

  function pathLen(p) { let s = 0; for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return s; }
  const ENTRY_LEN = pathLen(ENTRY);
  // point at distance s along a path, with heading
  function along(p, s) {
    for (let i = 1; i < p.length; i++) {
      const d = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
      if (s <= d || i === p.length - 1) {
        const f = d ? Math.min(1, Math.max(0, s / d)) : 0;
        return { x: p[i - 1][0] + (p[i][0] - p[i - 1][0]) * f, y: p[i - 1][1] + (p[i][1] - p[i - 1][1]) * f,
                 th: Math.atan2(p[i][1] - p[i - 1][1], p[i][0] - p[i - 1][0]) };
      }
      s -= d;
    }
  }
  // the vertices of a path between distances s0 < s1
  function slice(p, s0, s1) {
    const out = [along(p, s0)]; let acc = 0;
    for (let i = 1; i < p.length; i++) {
      acc += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
      if (acc > s0 + 0.01 && acc < s1 - 0.01) out.push({ x: p[i][0], y: p[i][1] });
    }
    out.push(along(p, s1));
    return out;
  }

  // A track is a list of samples {t, x, y, th}. drive() appends a move through points.
  function Track() { this.s = []; }
  Track.prototype.last = function () { return this.s[this.s.length - 1]; };
  Track.prototype.put = function (t, x, y, th) {
    const l = this.last();
    if (l && t <= l.t) t = l.t + 0.01;
    this.s.push({ t, x, y, th });
  };
  Track.prototype.holdUntil = function (t) { const l = this.last(); if (t > l.t) this.put(t, l.x, l.y, l.th); };
  Track.prototype.drive = function (pts, speed, reverse) {
    let l = this.last();
    for (const p of pts) {
      const d = Math.hypot(p.x - l.x, p.y - l.y);
      if (d < 0.05) continue;
      let th = Math.atan2(p.y - l.y, p.x - l.x);
      if (reverse) th = l.th;
      else if (Math.abs(angDiff(th, l.th)) > 0.02) this.put(l.t + Math.min(1.2, d / speed / 3), l.x + (p.x - l.x) * 0.15, l.y + (p.y - l.y) * 0.15, th);
      l = this.last();
      this.put(l.t + Math.hypot(p.x - l.x, p.y - l.y) / speed, p.x, p.y, th);
      l = this.last();
    }
    return this.last().t;
  };
  Track.prototype.turnTo = function (th, secs) { const l = this.last(); this.put(l.t + secs, l.x, l.y, th); };
  function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }

  // ---- arrivals (shared by all takes) --------------------------------------
  // The arrival profile is not in the manifest. api.tune was searched so that the
  // three takes come out roughly like the manifest's figures (see README note in index.html).
  function arrivals(seed, params) {
    const rnd = mulberry32(seed);
    const T = api.tune;
    const dens = (t, cls) => {
      const late = Math.exp(-Math.pow((t - T.c2) / T.w2, 2));
      return T.base + Math.exp(-Math.pow((t - 5400) / 2400, 2)) + (cls === "S" ? T.aS : T.aML) * late;
    };
    const top = T.base + 1 + Math.max(T.aS, T.aML);
    const list = [];
    for (const cls of ["S", "M", "L"]) {
      for (let i = 0; i < CLASSES[cls].n; i++) {
        let t;
        do { t = rnd() * 14100; } while (rnd() * top > dens(t, cls));
        const mean = params.serviceMeanSeconds[cls], sg = params.serviceSigma;
        const service = mean * Math.exp(sg * gauss(rnd) - sg * sg / 2);
        list.push({ cls, spawn: t, service });
      }
    }
    list.sort((a, b) => a.spawn - b.spawn);
    // keep trucks from spawning on top of each other
    for (let i = 1; i < list.length; i++) if (list[i].spawn < list[i - 1].spawn + 9) list[i].spawn = list[i - 1].spawn + 9;
    const count = { S: 0, M: 0, L: 0 };
    for (const a of list) a.num = ++count[a.cls];
    return list;
  }

  const SMALL_BAYS = [1, 2]; // bay indices (0-based) of bays 2 and 3
  function eligible(policy, cls, bay) {
    if (policy !== "dedicated") return true;
    return (cls === "S") === SMALL_BAYS.includes(bay);
  }
  function preferred(cls, bay) { return (cls === "S") === SMALL_BAYS.includes(bay); }

  // ---- one take ------------------------------------------------------------
  function runTake(letter, policy, arr) {
    const trucks = arr.map((a) => {
      const tr = new Track();
      tr.put(a.spawn, SERVICE_IN[0][0], SERVICE_IN[0][1], Math.PI);
      tr.drive(SERVICE_IN.slice(1).map((p) => ({ x: p[0], y: p[1] })), 9);
      tr.holdUntil(tr.last().t + 20); // weighbridge
      const gateOut = tr.last().t;
      return { id: `truck-${letter}-${a.cls}-${String(a.num).padStart(2, "0")}`, cls: a.cls, service: a.service, spawn: a.spawn,
               track: tr, gateOut, q: gateOut + ENTRY_LEN / 6, s: 0 };
    });
    const queue = [];
    const bayFree = [0, 0, 0, 0, 0, 0]; // time each bay becomes free
    const bayTruck = [null, null, null, null, null, null];
    const events = trucks.map((t) => ({ t: t.q, kind: "join", truck: t }));
    let peakQueue = 0;
    const queueLog = []; // [t, length]
    const idleLog = []; // intervals where a small bay is free while trucks queue

    function moveUp(truck, t, slot) {
      const target = ENTRY_LEN - slot * SLOT;
      const tr = truck.track;
      if (tr.last().t < t) tr.holdUntil(t);
      if (target > truck.s + 0.05) { tr.drive(slice(ENTRY, truck.s, target).slice(1), 3); truck.s = target; }
    }
    function dispatch(t) {
      for (;;) {
        let pick = null;
        const free = [];
        for (let b = 0; b < 6; b++) if (bayFree[b] <= t && !bayTruck[b]) free.push(b);
        if (!free.length || !queue.length) break;
        if (policy === "dedicated") {
          for (const truck of queue) {
            const b = free.find((b) => eligible(policy, truck.cls, b));
            if (b !== undefined) { pick = [truck, b]; break; }
          }
        } else if (policy === "any") {
          pick = [queue[0], free[0]];
        } else {
          const b = free.find((b) => preferred(queue[0].cls, b));
          pick = [queue[0], b !== undefined ? b : free[0]];
        }
        if (!pick) break;
        const [truck, bay] = pick;
        const slot = queue.indexOf(truck);
        queue.splice(slot, 1);
        truck.call = t; truck.bay = bay;
        const tr = truck.track, by = BAY_Y[bay];
        if (tr.last().t < t) tr.holdUntil(t);
        const pts = [];
        if (slot > 0) { // pull out past the trucks ahead
          const here = along(ENTRY, truck.s), head = along(ENTRY, ENTRY_LEN);
          pts.push({ x: here.x - Math.sin(here.th) * 5.5, y: here.y + Math.cos(here.th) * 5.5 });
          pts.push({ x: head.x + 6, y: head.y + 5.5 });
        } else if (truck.s < ENTRY_LEN - 0.05) {
          pts.push(...slice(ENTRY, truck.s, ENTRY_LEN).slice(1));
        }
        pts.push({ x: LANE_IN_X + 6, y: by * 0.75 - 4 }, { x: LANE_IN_X - 6, y: by }, { x: STAGE_X, y: by });
        tr.drive(pts, 4.5);
        tr.turnTo(0, 7); // turn on the spot to face east
        truck.turnEnd = tr.last().t;
        tr.drive([{ x: BAY_X, y: by }], 1.6, true); // reverse in
        truck.tipStart = tr.last().t;
        tr.holdUntil(truck.tipStart + truck.service);
        truck.tipEnd = tr.last().t;
        tr.drive([{ x: LANE_OUT_X - 6, y: by }, { x: LANE_OUT_X, y: Math.min(by + 12, 50) }, { x: LOOP[0][0], y: LOOP[0][1] }], 4.5);
        tr.drive(LOOP.slice(1).map((p) => ({ x: p[0], y: p[1] })), 8);
        truck.leave = tr.last().t;
        bayTruck[bay] = truck;
        bayFree[bay] = truck.tipEnd + 9;
        events.push({ t: bayFree[bay], kind: "free", bay });
        queue.forEach((q, i) => moveUp(q, t, i));
      }
    }

    let lastT = 0, idleSmall = 0;
    for (;;) {
      events.sort((a, b) => a.t - b.t);
      const ev = events.shift();
      if (!ev) break;
      // bay 2/3 idle time while trucks are queued
      const smallFree = SMALL_BAYS.filter((b) => !bayTruck[b]).length;
      if (queue.length && smallFree) idleSmall += (ev.t - lastT) * smallFree;
      lastT = ev.t;
      if (ev.kind === "join") {
        const truck = ev.truck;
        queue.push(truck);
        const slot = queue.length - 1;
        const target = ENTRY_LEN - slot * SLOT;
        // drive up the entry road to the back of the queue (arrives a little before the join time)
        truck.track.drive(slice(ENTRY, 0, Math.max(1, target)).slice(1), 6);
        truck.s = Math.max(1, target);
      } else {
        bayTruck[ev.bay] = null;
      }
      dispatch(ev.t);
      peakQueue = Math.max(peakQueue, queue.length);
      queueLog.push([ev.t, queue.length]);
    }

    const waits = trucks.map((t) => (t.call - t.q) / 60);
    const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
    const by = (c) => mean(trucks.filter((t) => t.cls === c).map((t) => (t.call - t.q) / 60));
    const r1 = (x) => Math.round(x * 10) / 10;
    const metrics = {
      served: trucks.length,
      "avg-wait": r1(mean(waits)),
      "avg-wait-small": r1(by("S")), "avg-wait-medium": r1(by("M")), "avg-wait-large": r1(by("L")),
      "longest-wait": r1(Math.max(...waits)),
      "peak-queue": peakQueue,
      "waits-over-15": waits.filter((w) => w > 15).length,
      "idle-while-queued": policy === "dedicated" ? Math.round(idleSmall / 60) : undefined, // only defined here for bays 2 and 3
      "time-on-site": r1(mean(trucks.map((t) => (t.leave - t.spawn) / 60))),
    };
    const queueAt = (t) => { let n = 0; for (const [qt, len] of queueLog) { if (qt > t) break; n = len; } return n; };
    return { letter, policy, trucks, metrics, queueAt, lastLeave: Math.max(...trucks.map((t) => t.leave)) };
  }

  function build(manifest) {
    const out = {};
    const prodA = manifest.assets["scenario-a"].production;
    const arr = arrivals(prodA.seed, prodA.parameters);
    for (const [assetId, letter] of [["scenario-a", "A"], ["scenario-b", "B"], ["scenario-c", "C"]]) {
      out[assetId] = runTake(letter, manifest.assets[assetId].production.parameters.policy, arr);
    }
    return out;
  }

  // position of a truck at time t (null when it is not on site)
  function sample(truck, t) {
    const s = truck.track.s;
    if (t < s[0].t || t > s[s.length - 1].t) return null;
    let lo = 0, hi = s.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m].t <= t) lo = m; else hi = m; }
    const a = s[lo], b = s[hi], f = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, th: a.th + angDiff(b.th, a.th) * f };
  }

  const api = { tune: { base: 0.38955499548465017, c2: 9626.570198312402, w2: 1803.2843974651769, aS: 0.2526341462507844, aML: 0.8389241357799619 }, build, sample, CLASSES, layout: { GATE, QUEUE_HEAD, EXIT, SERVICE_IN, ENTRY, LOOP, BAY_Y, BAY_X, STAGE_X } };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.StandinSim = api;
})(typeof self !== "undefined" ? self : this);
