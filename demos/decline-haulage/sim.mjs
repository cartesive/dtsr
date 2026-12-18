// Decline haulage simulation: trucks on a single-lane underground ramp with passing bays.
// An ILLUSTRATIVE mine. The layout, fleet, speeds and delays are invented for the demo and
// are not any company's data. Local metres: x east, y north, z up, origin at the portal.

export const LEG = 300, RADIUS = 20, TURN = Math.PI * RADIUS, HALF = LEG + TURN, GRADE = 0.14;
export const NODE_C = [0]; for (let k = 1; k <= 9; k++) NODE_C.push(k * HALF - TURN);
export const LENGTH = NODE_C[9];
export const LEVEL_NODES = [7, 8, 9], DRIVE = 150, BAY_OFFSET = 5;
export const SURFACE = [[0, 0], [-70, 0], [-150, -34], [-240, -40]]; // portal to ROM tip
export const SHIFT = 36000, PAYLOAD = 50;

// position on the decline centreline at chainage c: {x, y, z, th} with th = heading going down
export function declinePos(c) {
  const lap = 2 * HALF, r = ((c % lap) + lap) % lap, z = -c * GRADE;
  if (r < LEG) return { x: r, y: 0, z, th: 0 };
  if (r < HALF) { const a = (r - LEG) / RADIUS; return { x: LEG + RADIUS * Math.sin(a), y: RADIUS - RADIUS * Math.cos(a), z, th: a }; }
  if (r < HALF + LEG) return { x: LEG - (r - HALF), y: 2 * RADIUS, z, th: Math.PI };
  const a = (r - HALF - LEG) / RADIUS; return { x: -RADIUS * Math.sin(a), y: RADIUS + RADIUS * Math.cos(a), z, th: Math.PI + a };
}
export function nodeInfo(k) { // where a node sits, which way its level drive runs, and which side its bay is on
  const p = declinePos(NODE_C[k]), odd = k % 2 === 1;
  return { ...p, driveDir: odd ? 1 : -1, baySide: odd ? -1 : 1 };
}

function rng(seed) {
  let a = seed | 0;
  const u = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const n = () => Math.sqrt(-2 * Math.log(u() || 1e-9)) * Math.cos(2 * Math.PI * u());
  return { u, n, logn: (mean, s) => mean * Math.exp(s * n() - (s * s) / 2), clampN: (m, s, lo, hi) => Math.min(hi, Math.max(lo, m + s * n())) };
}

// cfg: {trucks, bays: [node indices with a passing bay, besides the portal and level nodes]}
export function run(cfg, seed, record) {
  const R = rng(seed);
  const nodes = [...new Set([0, ...cfg.bays, ...LEVEL_NODES])].sort((a, b) => a - b); // traffic nodes
  const idxOf = (k) => nodes.indexOf(k);
  const slot = nodes.map(() => ({ down: null, up: null }));
  const segs = nodes.slice(1).map(() => []); // segs[i] lies between nodes[i] and nodes[i+1]
  const levels = Object.fromEntries(LEVEL_NODES.map((k) => [k, { busy: null, assigned: 0 }]));
  const road = R.clampN(1, 0.04, 0.9, 1.08); // road condition for the whole shift
  const V_UP = 2.2 * road, V_DOWN = 5.0 * road, V_DRIVE = 2.5, HEADWAY = 45;
  let rr = 0, tonnes = 0, loads = 0;
  const stats = { bayWait: 0, levelWait: 0, cycle: 0, breakdowns: 0, hangups: 0 };
  const trucks = [];
  for (let i = 0; i < cfg.trucks; i++) trucks.push({ id: i + 1, state: "surface_out", timer: 30 + i * 150, total: 1, loaded: false, c: 0, lat: 0, f: 1, track: [], cycleStart: 0, last: null });

  const dispatch = (t) => {
    let best = null;
    for (let j = 0; j < 3; j++) { const k = LEVEL_NODES[(rr + j) % 3]; if (best === null || levels[k].assigned < levels[best].assigned) best = k; }
    rr++; levels[best].assigned++; t.level = best;
  };
  const canEnter = (t, i, dir) => { // from traffic node index i, heading down (+1) or up (-1)
    const s = dir > 0 ? i : i - 1, j = i + dir, seg = segs[s];
    if (seg.some((o) => o.dir !== dir)) return false;
    if (j > 0 && slot[j][dir > 0 ? "down" : "up"]) return false;
    if (dir > 0 && slot[j].up && slot[j].up.state === "wait") return false; // loaded trucks have right of way
    const from = NODE_C[nodes[i]];
    if (seg.some((o) => Math.abs(o.c - from) < HEADWAY)) return false;
    return true;
  };
  const enter = (t, i, dir) => {
    const s = dir > 0 ? i : i - 1, j = i + dir;
    if (i > 0) slot[i][dir > 0 ? "down" : "up"] = null;
    if (j > 0) slot[j][dir > 0 ? "down" : "up"] = t;
    segs[s].push(t); t.seg = s; t.dir = dir; t.to = j; t.state = "move";
  };

  for (let now = 0; now <= SHIFT + 5400; now++) { // runs past the shift so trucks on the ramp finish; tonnes stop counting at SHIFT
    const order = [...trucks].sort((a, b) => (b.loaded - a.loaded) || (a.id - b.id));
    for (const t of order) {
      if (t.state === "move") {
        let v = (t.dir > 0 ? V_DOWN : V_UP) * t.f, target = NODE_C[nodes[t.to]];
        let next = t.c + t.dir * v;
        for (const o of segs[t.seg]) if (o !== t && o.dir === t.dir && (o.c - t.c) * t.dir > 0) { const lim = o.c - t.dir * HEADWAY; if ((next - lim) * t.dir > 0) next = lim; }
        if ((next - t.c) * t.dir < 0) next = t.c;
        if ((next - target) * t.dir >= 0) { next = target; segs[t.seg].splice(segs[t.seg].indexOf(t), 1); t.node = t.to; t.state = "wait"; t.waited = 0; }
        t.c = next; t.lat = Math.max(0, t.lat - 1.2);
      }
      if (t.state === "wait") {
        const i = t.node, k = nodes[i];
        if (t.loaded) {
          if (i === 0) { t.state = "surface_in"; t.timer = t.total = 105; }
          else if (canEnter(t, i, -1)) enter(t, i, -1);
        } else if (k === t.level) {
          if (!levels[k].busy) { levels[k].busy = t; slot[i].down = null; t.state = "drive_in"; t.timer = t.total = DRIVE / V_DRIVE; }
          else stats.levelWait++;
        } else if (canEnter(t, i, 1)) enter(t, i, 1);
        if (t.state === "wait") { t.waited++; if (!t.loaded && i > 0) t.lat = Math.min(BAY_OFFSET, t.lat + 1.2); if (k !== t.level || t.loaded) stats.bayWait++; }
      } else if (t.state === "drive_in") {
        if (--t.timer <= 0) { t.state = "load"; t.total = R.logn(330, 0.3); if (R.u() < 0.05) { t.total += 300 + R.u() * 600; stats.hangups++; } t.timer = t.total; }
      } else if (t.state === "load") {
        if (--t.timer <= 0) { t.loaded = true; t.state = "ready"; }
      } else if (t.state === "ready") {
        const i = idxOf(t.level);
        if (!slot[i].up) { slot[i].up = t; t.state = "drive_out"; t.timer = t.total = DRIVE / V_DRIVE; }
      } else if (t.state === "drive_out") {
        if (--t.timer <= 0) { levels[t.level].busy = null; levels[t.level].assigned--; t.node = idxOf(t.level); t.c = NODE_C[t.level]; t.state = "wait"; t.waited = 0; t.f = R.clampN(1, 0.05, 0.85, 1.15); }
      } else if (t.state === "surface_in") {
        if (--t.timer <= 0) { t.state = "dump"; t.timer = t.total = R.logn(110, 0.2); }
      } else if (t.state === "dump") {
        if (--t.timer <= 0) {
          t.loaded = false;
          if (now <= SHIFT) { tonnes += PAYLOAD; loads++; stats.cycle += now - t.cycleStart; }
          t.state = "surface_out"; t.timer = t.total = 70;
          if (R.u() < 0.012) { t.timer += 1200 + R.u() * 2400; t.total = t.timer; stats.breakdowns++; }
        }
      } else if (t.state === "surface_out") {
        if (--t.timer <= 0) {
          if (now >= SHIFT) { t.state = "parked"; }
          else { dispatch(t); t.cycleStart = now; t.node = 0; t.c = 0; t.state = "wait"; t.waited = 0; t.f = R.clampN(1, 0.05, 0.85, 1.15); }
        }
      }
      if (record) t.track.push(pose(t, now));
    }
    if (now > SHIFT && trucks.every((t) => t.state === "parked")) break;
  }

  // world pose of a truck for the recorded run
  function pose(t, now) {
    const along = (pts, f) => { // fraction f along a polyline
      let tot = 0; const d = []; for (let i = 1; i < pts.length; i++) { d.push(Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); tot += d[i - 1]; }
      let s = f * tot; for (let i = 0; i < d.length; i++) { if (s <= d[i] || i === d.length - 1) { const u = d[i] ? Math.min(1, s / d[i]) : 0; return { x: pts[i][0] + (pts[i + 1][0] - pts[i][0]) * u, y: pts[i][1] + (pts[i + 1][1] - pts[i][1]) * u, th: Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]) }; } s -= d[i]; }
    };
    const frac = t.total ? 1 - Math.max(0, t.timer) / t.total : 1;
    let x, y, z = 0, th, pitch = 0, loaded = t.loaded;
    if (t.state === "move" || t.state === "wait") {
      const p = declinePos(t.c), down = !t.loaded;
      const side = nodeInfo(Math.max(1, nodes[t.node ?? 0] || 1)).baySide;
      x = p.x; y = p.y + t.lat * side; z = p.z;
      th = down ? p.th : p.th + Math.PI; pitch = t.c > 1 ? (down ? 1 : -1) * Math.atan(GRADE) : 0;
    } else if (t.state === "drive_in" || t.state === "load" || t.state === "ready" || t.state === "drive_out") {
      const n = nodeInfo(t.level), f = t.state === "drive_in" ? frac : t.state === "drive_out" ? 1 - frac : 1;
      x = n.x + n.driveDir * DRIVE * f; y = n.y; z = n.z;
      const out = n.driveDir > 0 ? 0 : Math.PI;
      if (t.state === "drive_in") th = out;
      else if (t.state === "load") th = out + Math.PI * Math.min(1, (t.total - t.timer) / 14); // turns round at the draw point
      else th = out + Math.PI;
      if (t.state === "load") loaded = t.timer < t.total * 0.35;
    } else if (t.state === "surface_in") { const p = along(SURFACE, frac); x = p.x; y = p.y; th = p.th; }
    else if (t.state === "dump") { const e = SURFACE[SURFACE.length - 1]; x = e[0]; y = e[1]; th = Math.PI + Math.PI * Math.min(1, frac * 4); loaded = frac < 0.6; }
    else { const p = along([...SURFACE].reverse(), Math.min(1, (t.total - Math.max(0, t.timer)) / 70)); x = p.x; y = p.y; th = p.th; if (t.state === "parked" || t.timer > 70) { x = SURFACE[1][0] + 18 + t.id * 9; y = 16; th = Math.PI / 2; } }
    return { t: now, x, y, z, th, pitch, loaded, state: t.state };
  }

  const truckSeconds = cfg.trucks * SHIFT;
  return {
    tonnes, loads,
    cycleMin: loads ? stats.cycle / loads / 60 : 0,
    bayWaitPct: (100 * stats.bayWait) / truckSeconds,
    levelWaitPct: (100 * stats.levelWait) / truckSeconds,
    breakdowns: stats.breakdowns, hangups: stats.hangups,
    tracks: record ? trucks.map((t) => ({ id: t.id, samples: t.track })) : null,
    nodes,
  };
}

export function ensemble(cfg, runs, baseSeed) {
  const out = [];
  for (let i = 1; i <= runs; i++) { const r = run(cfg, baseSeed + i, false); out.push({ run: i, tonnes: r.tonnes, cycleMin: r.cycleMin, bayWaitPct: r.bayWaitPct, levelWaitPct: r.levelWaitPct }); }
  return out;
}
