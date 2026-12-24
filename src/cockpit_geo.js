// OVERCAST — procedural modelling kit for the cockpit: variable-section sweeps (tubes, fingers,
// sleeves, straps), rounded boxes, lathes, and the canvas-printed textures (pace notes, helmet livery).
import * as THREE from 'three';

const _v = new THREE.Vector3(), _t = new THREE.Vector3(), _n = new THREE.Vector3(), _b = new THREE.Vector3();
export const V3 = (a) => (a.isVector3 ? a : new THREE.Vector3(a[0], a[1], a[2]));

// Sweep a cross-section along a centripetal Catmull-Rom path with parallel-transported frames.
// r: number | [rx, ry] | (t, ang) => number | [rx, ry].  rx runs along the frame normal (seeded by `up`).
export function sweep(pts, o = {}) {
  const seg = o.seg ?? 32, rad = o.rad ?? 14, closed = !!o.closed;
  const curve = pts instanceof THREE.Curve ? pts : new THREE.CatmullRomCurve3(pts.map(V3), closed, 'centripetal');
  const len = curve.getLength();
  const T = [], N = [], B = [];
  for (let i = 0; i <= seg; i++) T.push(curve.getTangentAt(Math.min(1, i / seg)).clone());
  const up = o.up ? V3(o.up).clone() : (Math.abs(T[0].y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0));
  let n0 = up.sub(_t.copy(T[0]).multiplyScalar(up.dot(T[0]))).normalize();
  for (let i = 0; i <= seg; i++) {
    if (i > 0) { n0 = N[i - 1].clone().sub(_t.copy(T[i]).multiplyScalar(N[i - 1].dot(T[i]))).normalize(); }
    N.push(n0.clone()); B.push(new THREE.Vector3().crossVectors(T[i], n0).normalize());
  }
  const R = (t, a) => { const r = typeof o.r === 'function' ? o.r(t, a) : (o.r ?? 0.02); return Array.isArray(r) ? r : [r, r]; };
  const pos = [], nrm = [], uv = [], idx = [];
  const rings = [];
  const ring = (P, Ni, Bi, Ti, t, scale, push) => {
    const base = pos.length / 3;
    for (let j = 0; j <= rad; j++) {
      const a = (j / rad) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const [rx, ry] = R(t, a);
      _v.copy(P).addScaledVector(Ni, c * rx * scale).addScaledVector(Bi, s * ry * scale).addScaledVector(Ti, push);
      pos.push(_v.x, _v.y, _v.z);
      _n.copy(Ni).multiplyScalar(c * ry).addScaledVector(Bi, s * rx).normalize();
      if (scale < 0.999) _n.multiplyScalar(scale).addScaledVector(Ti, Math.sign(push) * Math.sqrt(Math.max(0, 1 - scale * scale))).normalize();
      nrm.push(_n.x, _n.y, _n.z);
      uv.push((j / rad) * (o.uRep ?? 1), t * len * (o.vRep ?? 10));
    }
    rings.push(base);
  };
  const CAP = 5;
  if (o.roundStart) for (let k = CAP; k >= 1; k--) { const ph = (k / CAP) * Math.PI / 2; const r0 = R(0, 0)[0]; ring(curve.getPointAt(0), N[0], B[0], T[0], 0, Math.cos(ph), -Math.sin(ph) * r0 * (o.capK ?? 1)); }
  for (let i = 0; i <= seg; i++) ring(curve.getPointAt(Math.min(1, i / seg)), N[i], B[i], T[i], i / seg, 1, 0);
  if (o.roundEnd) for (let k = 1; k <= CAP; k++) { const ph = (k / CAP) * Math.PI / 2; const r1 = R(1, 0)[0]; ring(curve.getPointAt(1), N[seg], B[seg], T[seg], 1, Math.max(0.02, Math.cos(ph)), Math.sin(ph) * r1 * (o.capK ?? 1)); }
  for (let q = 0; q < rings.length - 1; q++) {
    const a0 = rings[q], a1 = rings[q + 1];
    for (let j = 0; j < rad; j++) idx.push(a0 + j, a1 + j, a0 + j + 1, a0 + j + 1, a1 + j, a1 + j + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  if (o.smooth) g.computeVertexNormals();
  return g;
}

// Rounded box with exact outward normals.
export function roundedBox(w, h, d, r, s = 4) {
  const g = new THREE.BoxGeometry(w, h, d, s * 2, s * 2, s * 2);
  const p = g.attributes.position, n = g.attributes.normal, hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const ix = Math.max(-hx, Math.min(hx, x)), iy = Math.max(-hy, Math.min(hy, y)), iz = Math.max(-hz, Math.min(hz, z));
    _v.set(x - ix, y - iy, z - iz); if (_v.lengthSq() < 1e-12) _v.set(n.getX(i), n.getY(i), n.getZ(i)); _v.normalize();
    p.setXYZ(i, ix + _v.x * r, iy + _v.y * r, iz + _v.z * r); n.setXYZ(i, _v.x, _v.y, _v.z);
  }
  return g;
}

// Lathe from [radius, y] pairs (smooth normals).
export function lathe(profile, seg = 32) {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y)), seg);
  g.computeVertexNormals(); return g;
}

// Ellipsoid blob deformed by a function (for palms, knuckle pads, helmet shells).
export function blob(rx, ry, rz, ws = 24, hs = 16, deform) {
  const g = new THREE.SphereGeometry(1, ws, hs);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    _v.set(p.getX(i), p.getY(i), p.getZ(i));
    if (deform) deform(_v);
    p.setXYZ(i, _v.x * rx, _v.y * ry, _v.z * rz);
  }
  g.computeVertexNormals(); return g;
}

export function mesh(g, m, parent, pos, rot, scl) {
  const x = new THREE.Mesh(g, m);
  if (pos) x.position.set(pos[0], pos[1], pos[2]);
  if (rot) x.rotation.set(rot[0], rot[1], rot[2], rot[3] || 'XYZ');
  if (scl) x.scale.set(scl[0], scl[1], scl[2]);
  if (parent) parent.add(x);
  return x;
}

// ---------- gloved hand (racing glove) ----------
// Local frame: the gripped bar runs along +Y through the origin; +X points radially out, +Z towards the wearer.
// fingers wrap around the bar following the angle list; iy = +1/-1 tells on which side of Y the index finger sits.
export function gloveHand(M, o = {}) {
  const g = new THREE.Group(), iy = o.iy ?? 1, R0 = o.R0 ?? 0.031;
  const ys = [0.026, 0.0088, -0.0088, -0.025], lens = [1.0, 1.1, 1.0, 0.82], fr = [0.0094, 0.0098, 0.0093, 0.0084];
  const angs = o.angs ?? [44, 12, -32, -82, -128];
  const rads = o.rads ?? [0.041, R0 + 0.003, R0, R0, R0 - 0.001];
  for (let k = 0; k < 4; k++) {
    const y = ys[k] * iy, pts = [];
    for (let q = 0; q < angs.length; q++) {
      const a = THREE.MathUtils.degToRad(q === 0 ? angs[0] : angs[0] + (angs[q] - angs[0]) * lens[k]);
      pts.push([Math.cos(a) * rads[q], y + (q === 0 ? 0 : -iy * 0.0015 * q * (k - 1.5)), Math.sin(a) * rads[q]]);
    }
    const r0 = fr[k];
    g.add(new THREE.Mesh(sweep(pts, { seg: 22, rad: 10, roundEnd: true, roundStart: true, r: (t) => r0 * (1.0 - 0.14 * t) * (1 + 0.09 * Math.exp(-(((t - 0.3) / 0.07) ** 2)) + 0.07 * Math.exp(-(((t - 0.64) / 0.07) ** 2))) }), M.glove));
    // knuckle pad
    const a0 = THREE.MathUtils.degToRad(angs[0] - 6);
    mesh(blob(0.0085, 0.009, 0.0055, 12, 8), M.glovePad, g, [Math.cos(a0) * (rads[0] + 0.008), y, Math.sin(a0) * (rads[0] + 0.008)], [0, -a0, 0]);
  }
  // back of the hand: elliptical sweep from the wrist to the knuckle line
  const W = o.wrist ?? [0.074, 0, 0.074];
  const ka = THREE.MathUtils.degToRad(angs[0]);
  const K = [Math.cos(ka) * (rads[0] - 0.004), 0, Math.sin(ka) * (rads[0] - 0.004)];
  const mid = [(W[0] + K[0]) / 2 + 0.008, 0, (W[2] + K[2]) / 2 + 0.006];
  g.add(new THREE.Mesh(sweep([W, mid, K], { seg: 16, rad: 18, up: [0, 1, 0], roundEnd: true, capK: 0.5, r: (t) => [0.031 + 0.011 * t, 0.0165 - 0.002 * t] }), M.glove));
  // padded back-of-hand panel + red accent
  mesh(blob(0.024, 0.03, 0.006, 16, 10), M.glovePad, g, [mid[0] + 0.012, 0, mid[2] + 0.012], [0, -Math.PI / 4, 0]);
  mesh(blob(0.006, 0.026, 0.004, 10, 8), M.gloveRed, g, [mid[0] + 0.019, 0, mid[2] + 0.019], [0, -Math.PI / 4, 0]);
  // thumb along the inner side of the bar
  const tp = o.thumb ?? [[0.062, 0.024 * iy, 0.056], [0.034, 0.046 * iy, 0.046], [0.002, 0.052 * iy, 0.034], [-0.022, 0.05 * iy, 0.02]];
  g.add(new THREE.Mesh(sweep(tp, { seg: 18, rad: 10, roundEnd: true, r: (t) => 0.0125 * (1 - 0.25 * t) * (1 + 0.08 * Math.exp(-(((t - 0.55) / 0.08) ** 2))) }), M.glove));
  // gauntlet cuff with velcro strap
  const C0 = [W[0] + 0.004, 0, W[2] + 0.004], C1 = [W[0] + 0.05, 0, W[2] + 0.05];
  g.add(new THREE.Mesh(sweep([C0, C1], { seg: 6, rad: 18, up: [0, 1, 0], r: (t) => [0.036 + 0.008 * t, 0.026 + 0.008 * t] }), M.glove));
  g.add(new THREE.Mesh(sweep([[C0[0] + 0.012, 0, C0[2] + 0.012], [C0[0] + 0.03, 0, C0[2] + 0.03]], { seg: 2, rad: 18, up: [0, 1, 0], r: (t) => [0.0395 + 0.004 * t, 0.0295 + 0.004 * t] }), M.gloveRed));
  g.userData.wrist = new THREE.Vector3(...C1);
  return g;
}

// ---------- canvas textures ----------
function jitterText(g, txt, x, y, size, rot = 0) {
  let cx = x;
  for (const ch of txt) {
    g.save(); g.translate(cx, y + (Math.random() - 0.5) * size * 0.08); g.rotate(rot + (Math.random() - 0.5) * 0.08);
    g.fillText(ch, 0, 0); g.restore();
    cx += g.measureText(ch).width * (0.92 + Math.random() * 0.12);
  }
  return cx;
}
function scrawl(g, pts, w) { g.lineWidth = w; g.beginPath(); pts.forEach(([x, y], i) => { const jx = x + (Math.random() - 0.5) * 1.5, jy = y + (Math.random() - 0.5) * 1.5; i ? g.lineTo(jx, jy) : g.moveTo(jx, jy); }); g.stroke(); }
export function paceNoteTexture() {
  const c = document.createElement('canvas'); c.width = 768; c.height = 576; const g = c.getContext('2d');
  // warm off-white paper with fibres and a little damp cockling
  g.fillStyle = '#e9e4d6'; g.fillRect(0, 0, 768, 576);
  for (let i = 0; i < 2600; i++) { g.fillStyle = 'rgba(' + (120 + Math.random() * 60 | 0) + ',110,90,' + (Math.random() * 0.05).toFixed(3) + ')'; g.fillRect(Math.random() * 768, Math.random() * 576, 1 + Math.random() * 3, 1); }
  const grd = g.createRadialGradient(384, 300, 100, 384, 300, 520); grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(70,60,40,0.18)'); g.fillStyle = grd; g.fillRect(0, 0, 768, 576);
  g.strokeStyle = 'rgba(70,110,170,0.35)'; g.lineWidth = 1.5;
  for (let y = 120; y < 576; y += 56) { g.beginPath(); g.moveTo(0, y); g.lineTo(768, y); g.stroke(); }
  g.strokeStyle = 'rgba(200,60,60,0.45)'; g.beginPath(); g.moveTo(92, 60); g.lineTo(92, 576); g.stroke();
  // spiral punch holes
  for (let x = 30; x < 768; x += 34) { g.fillStyle = '#4a4640'; g.beginPath(); g.ellipse(x, 26, 7, 9, 0, 0, 7); g.fill(); }
  g.fillStyle = '#1b2a6b'; g.strokeStyle = '#1b2a6b'; g.textBaseline = 'alphabetic';
  g.font = 'bold 30px "Comic Sans MS", "Segoe Print", "Bradley Hand", cursive';
  jitterText(g, 'SS4  "KAPOWSIN"', 110, 92, 30);
  g.font = 'bold 44px "Comic Sans MS", "Segoe Print", "Bradley Hand", cursive';
  const lines = [['12', 'R4 / 60 / L3 CREST'], ['', '!! DONT CUT  > 100'], ['', 'L5+ TIGHTENS R2'], ['', 'OVER BRIDGE  KR'], ['', '150  R6 LONG / JUMP'], ['', 'MUD ON EXIT  CAUTION']];
  lines.forEach(([n, t], i) => {
    const y = 160 + i * 56; if (n) { g.fillStyle = '#9b1c1c'; jitterText(g, n, 22, y, 44); }
    g.fillStyle = i === 1 || i === 5 ? '#9b1c1c' : '#1b2a6b'; jitterText(g, t, 110, y, 44, -0.01);
  });
  // hand-drawn corner symbols in the margin
  g.strokeStyle = '#1b2a6b'; g.lineCap = 'round';
  scrawl(g, [[40, 250], [40, 222], [52, 208], [70, 204]], 4); scrawl(g, [[62, 196], [72, 204], [62, 212]], 4);
  scrawl(g, [[60, 362], [60, 332], [46, 318], [26, 316]], 4); scrawl(g, [[36, 308], [24, 316], [36, 324]], 4);
  scrawl(g, [[24, 470], [70, 470]], 3); scrawl(g, [[30, 480], [64, 460]], 3);
  g.strokeStyle = '#9b1c1c'; scrawl(g, [[470, 176], [540, 178], [600, 172]], 3); scrawl(g, [[600, 236], [700, 240]], 3);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
export function helmetTexture() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
  g.fillStyle = '#eceef0'; g.fillRect(0, 0, 1024, 512);
  // red side band + black pinstripes (u wraps around, v from top)
  g.fillStyle = '#b4161b'; g.fillRect(0, 250, 1024, 70);
  g.fillStyle = '#111'; g.fillRect(0, 238, 1024, 7); g.fillRect(0, 326, 1024, 5);
  g.fillStyle = '#1d3f8f'; g.beginPath(); g.moveTo(0, 120); g.bezierCurveTo(300, 60, 700, 200, 1024, 110); g.lineTo(1024, 150); g.bezierCurveTo(700, 240, 300, 100, 0, 160); g.fill();
  g.fillStyle = '#111'; g.font = 'bold 54px Arial, sans-serif'; g.textAlign = 'center';
  g.fillText('OVERCAST', 512, 300); g.fillText('OVERCAST', 0, 300); g.fillText('OVERCAST', 1024, 300);
  g.font = 'bold 40px Arial, sans-serif'; g.fillStyle = '#fff'; g.fillText('7', 256, 302); g.fillText('7', 768, 302);
  g.fillStyle = 'rgba(0,0,0,0.06)'; for (let i = 0; i < 4000; i++) g.fillRect(Math.random() * 1024, Math.random() * 512, 1, 1);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
export function labelTexture(items, w = 512, h = 128, fg = '#d8dade') {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.font = 'bold 15px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const [t, x, y] of items) g.fillText(t, x, y);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
