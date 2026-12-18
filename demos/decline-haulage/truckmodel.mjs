// Procedural truck models for the stand-in replay, built as binary glTF in the browser.
// glTF axes: +Y up, +Z forward (Cesium maps glTF forward to the entity's local +X).
// Each call returns the GLB bytes. tilt (radians) raises the body about its rear hinge.

  function Builder() { this.parts = {}; }
  Builder.prototype.mat = function (name) { return (this.parts[name] = this.parts[name] || { pos: [], nor: [], idx: [] }); };
  // box from min to max corner; xf optionally transforms points and normals
  Builder.prototype.box = function (name, x0, y0, z0, x1, y1, z1, xf) {
    const m = this.mat(name);
    const faces = [
      [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0]],
      [[x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0], [-1, 0, 0]],
      [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0]],
      [[x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [0, -1, 0]],
      [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]],
      [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]],
    ];
    for (const f of faces) {
      const base = m.pos.length / 3;
      for (let i = 0; i < 4; i++) { const p = xf ? xf(f[i], false) : f[i]; m.pos.push(p[0], p[1], p[2]); const n = xf ? xf(f[4], true) : f[4]; m.nor.push(n[0], n[1], n[2]); }
      m.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  };
  // wheel: cylinder with its axis along X, centred at (cx, r, cz)
  Builder.prototype.wheel = function (cx, r, cz, w) {
    const tyre = this.mat("tyre"), hub = this.mat("hub"), N = 18;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * 2 * Math.PI, a1 = ((i + 1) / N) * 2 * Math.PI;
      const p = (a, x, rr) => [x, r + Math.cos(a) * rr, cz + Math.sin(a) * rr];
      let b = tyre.pos.length / 3;
      for (const [a, x] of [[a0, cx - w / 2], [a1, cx - w / 2], [a1, cx + w / 2], [a0, cx + w / 2]]) { tyre.pos.push(...p(a, x, r)); tyre.nor.push(0, Math.cos(a), Math.sin(a)); }
      tyre.idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
      for (const side of [-1, 1]) {
        const x = cx + (side * w) / 2;
        b = tyre.pos.length / 3;
        for (const [a, rr] of [[a0, r * 0.55], [a1, r * 0.55], [a1, r], [a0, r]]) { tyre.pos.push(...p(a, x, rr)); tyre.nor.push(side, 0, 0); }
        if (side > 0) tyre.idx.push(b, b + 1, b + 2, b, b + 2, b + 3); else tyre.idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
        b = hub.pos.length / 3;
        hub.pos.push(x, r, cz, ...p(a0, x, r * 0.55), ...p(a1, x, r * 0.55)); hub.nor.push(side, 0, 0, side, 0, 0, side, 0, 0);
        if (side > 0) hub.idx.push(b, b + 1, b + 2); else hub.idx.push(b, b + 2, b + 1);
      }
    }
  };
  Builder.prototype.glb = function (colors) {
    const names = Object.keys(this.parts), chunks = [], views = [], accessors = [], prims = [], materials = [];
    let offset = 0;
    const push = (arr, target) => { const bytes = new Uint8Array(arr.buffer); views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target }); chunks.push(bytes); offset += bytes.length; const pad = (4 - (offset % 4)) % 4; if (pad) { chunks.push(new Uint8Array(pad)); offset += pad; } return views.length - 1; };
    names.forEach((name, i) => {
      const m = this.parts[name], pos = new Float32Array(m.pos), nor = new Float32Array(m.nor), idx = new Uint32Array(m.idx);
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (let k = 0; k < pos.length; k += 3) for (let j = 0; j < 3; j++) { min[j] = Math.min(min[j], pos[k + j]); max[j] = Math.max(max[j], pos[k + j]); }
      const a = accessors.length;
      accessors.push({ bufferView: push(pos, 34962), componentType: 5126, count: pos.length / 3, type: "VEC3", min, max });
      accessors.push({ bufferView: push(nor, 34962), componentType: 5126, count: nor.length / 3, type: "VEC3" });
      accessors.push({ bufferView: push(idx, 34963), componentType: 5125, count: idx.length, type: "SCALAR" });
      const c = colors[name];
      materials.push({ name, doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [c[0], c[1], c[2], 1], metallicFactor: c[3] || 0, roughnessFactor: c[4] != null ? c[4] : 0.75 } });
      prims.push({ attributes: { POSITION: a, NORMAL: a + 1 }, indices: a + 2, material: i });
    });
    const json = { asset: { version: "2.0", generator: "ravenhall-standin" }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: prims }],
      materials, accessors, bufferViews: views, buffers: [{ byteLength: offset }] };
    let jb = new TextEncoder().encode(JSON.stringify(json));
    const jpad = (4 - (jb.length % 4)) % 4; if (jpad) { const t = new Uint8Array(jb.length + jpad).fill(32); t.set(jb); jb = t; }
    const total = 12 + 8 + jb.length + 8 + offset, out = new Uint8Array(total), dv = new DataView(out.buffer);
    dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
    dv.setUint32(12, jb.length, true); dv.setUint32(16, 0x4e4f534a, true); out.set(jb, 20);
    let o = 20 + jb.length; dv.setUint32(o, offset, true); dv.setUint32(o + 4, 0x004e4942, true); o += 8;
    for (const c of chunks) { out.set(c, o); o += c.length; }
    return out;
  };

  const hex = (h, metal, rough) => { const n = parseInt(h.slice(1), 16), lin = (v) => Math.pow(v / 255, 2.2); return [lin(n >> 16), lin((n >> 8) & 255), lin(n & 255), metal, rough]; };

  // k: {len, w, h}; bodyColor: css hex; tilt in radians
  function truck(k, bodyColor, tilt, opts = {}) {
    const b = new Builder(), L = k.len, W = k.w, H = k.h, hw = W / 2;
    const r = L > 10 ? 0.56 : 0.5, deck = r * 2 + 0.12;
    const cabLen = L > 8 ? 2.3 : 2.0, cabTop = deck + (L > 8 ? 2.15 : 1.95), front = L / 2, rear = -L / 2;
    const cabBack = front - cabLen;
    // chassis and running gear
    b.box("frame", -hw * 0.55, r * 0.9, rear + 0.3, hw * 0.55, deck, front - 0.3);
    b.box("frame", -hw, r * 0.7, front - 0.12, hw, r * 0.7 + 0.42, front + 0.1);          // front bumper
    b.box("frame", -hw * 0.9, r * 0.8, rear - 0.05, hw * 0.9, r * 0.8 + 0.22, rear + 0.2); // rear bar
    b.box("frame", -hw * 0.5, deck - 0.75, cabBack - 1.6, -hw * 0.5 + 0.55, deck - 0.1, cabBack - 0.3); // fuel tank
    const axles = [front - 1.25, rear + 1.35]; if (L > 8) axles.push(rear + 1.35 + r * 2 + 0.2); if (L > 10) axles.push(front - 1.25 - r * 2 - 0.25);
    for (const z of axles) for (const s of [-1, 1]) {
      const dual = z < 0 && L > 8;
      b.wheel(s * (hw - (dual ? 0.36 : 0.19)), r, z, dual ? 0.66 : 0.34);
      b.box("frame", s * (hw - 0.4) - 0.36, deck - 0.02, z - r - 0.14, s * (hw - 0.4) + 0.36, deck + 0.06, z + r + 0.14); // mudguard
    }
    // cab
    b.box("cab", -hw, deck, cabBack, hw, cabTop, front);
    b.box("glass", -hw + 0.12, deck + 0.95, front - 0.02, hw - 0.12, cabTop - 0.22, front + 0.03);   // windscreen
    for (const s of [-1, 1]) b.box("glass", s * hw - 0.03, deck + 0.95, cabBack + 0.45, s * hw + 0.03, cabTop - 0.25, front - 0.3);
    b.box("grille", -hw * 0.7, deck + 0.12, front - 0.02, hw * 0.7, deck + 0.7, front + 0.04);
    for (const s of [-1, 1]) b.box("lamp", s * (hw - 0.3) - 0.16, deck + 0.2, front, s * (hw - 0.3) + 0.16, deck + 0.42, front + 0.06);
    for (const s of [-1, 1]) b.box("frame", s * (hw + 0.28) - 0.05, deck + 1.0, front - 0.5, s * (hw + 0.28) + 0.05, deck + 1.55, front - 0.38); // mirrors
    b.box("beacon", -0.14, cabTop, cabBack + 0.5, 0.14, cabTop + 0.16, cabBack + 0.78);
    b.box("frame", hw - 0.32, deck, cabBack - 0.3, hw - 0.14, cabTop + 0.5, cabBack - 0.12); // exhaust stack
    // body, hinged at the rear
    const bodyFront = cabBack - 0.28, by0 = deck + 0.06, py = by0, pz = rear + 0.55;
    const cs = Math.cos(tilt), sn = Math.sin(tilt);
    const xf = tilt ? (p, isNormal) => {
      const y = isNormal ? p[1] : p[1] - py, z = isNormal ? p[2] : p[2] - pz;
      const y2 = y * cs + z * sn, z2 = z * cs - y * sn;
      return isNormal ? [p[0], y2, z2] : [p[0], y2 + py, z2 + pz];
    } : null;
    b.box("body", -hw, by0, rear + 0.1, hw, H, bodyFront, xf);
    const ribs = Math.max(3, Math.round((bodyFront - rear) / 1.1));
    for (let i = 0; i <= ribs; i++) { const z = rear + 0.2 + ((bodyFront - rear - 0.4) * i) / ribs; b.box("trim", -hw - 0.045, by0 + 0.05, z - 0.06, hw + 0.045, H + 0.04, z + 0.06, xf); }
    b.box("trim", -hw - 0.045, H - 0.14, rear + 0.1, hw + 0.045, H + 0.05, bodyFront, xf);          // top rail
    b.box("trim", -hw - 0.045, by0, rear + 0.1, hw + 0.045, by0 + 0.16, bodyFront, xf);            // bottom rail
    b.box("gate", -hw + 0.05, by0 + 0.1, rear - 0.12, hw - 0.05, H - 0.05, rear + 0.1, xf);        // tailgate
    for (const s of [-1, 1]) b.box("lamp2", s * (hw - 0.25) - 0.14, r * 0.8 + 0.02, rear - 0.08, s * (hw - 0.25) + 0.14, r * 0.8 + 0.2, rear - 0.04);
    if (opts.load) b.box("rock", -hw + 0.22, H - 0.7, rear + 0.5, hw - 0.22, H + 0.5, bodyFront - 0.45);
    if (tilt) { // hoist ram
      const rz = pz + (bodyFront - pz) * cs * 0.8, ry = py + (rz - pz) * Math.tan(tilt);
      b.box("hub", -0.1, deck, rz - 0.1, 0.1, ry, rz + 0.1);
    }
    const shade = (h, f) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * f).toString(16).padStart(2, "0")).join("");
    return b.glb({
      frame: hex("#23272c", 0.2, 0.7), tyre: hex("#15161a", 0, 0.95), hub: hex("#b8bcc2", 0.6, 0.45),
      cab: hex(opts.cab || "#f1f0ea", 0.1, 0.45), rock: hex("#6f6a62", 0, 0.95), glass: hex("#1d2b38", 0.4, 0.15), grille: hex("#2a2f35", 0.3, 0.5),
      lamp: hex("#fff4c9", 0, 0.3), lamp2: hex("#c8281e", 0, 0.4), beacon: hex("#ff9a1a", 0, 0.3),
      body: hex(bodyColor, 0.15, 0.55), trim: hex(shade(bodyColor, 0.72), 0.15, 0.6), gate: hex(shade(bodyColor, 0.55), 0.15, 0.6),
    });
  }

export { truck };
