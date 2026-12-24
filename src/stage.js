// OVERCAST — stage: a 2,048 m closed-loop wet forest rally special.
// Pure math (no Three.js) so the same module drives physics, the AI and the node test harness.

export const LEN = 2048;           // samples, one per metre
export const ROAD = 3.7;           // half-width of tarmac
export const SHOULDER = 5.3;       // outer edge of gravel shoulder
export const DITCH = 7.6;          // ditch bottom
export const WALL = 9.6;           // soft barrier (tree line)

// Hand-shaped control loop (x, z, elevation). Rescaled so arc length = LEN exactly.
const CP = [
  [0, 0, 0], [120, 8, 2.5], [228, -12, 6], [318, 28, 9], [360, 108, 10.5], [334, 178, 8.5],
  [262, 204, 5], [226, 252, 3], [266, 312, 4.5], [342, 330, 7.5], [384, 398, 10.5], [352, 458, 12.5],
  [282, 466, 11.5], [208, 410, 9], [134, 424, 6], [62, 474, 4], [-22, 452, 2.5], [-84, 384, 4.5],
  [-62, 302, 8], [-122, 238, 10], [-172, 168, 9], [-136, 98, 6], [-84, 36, 3],
];

function cr(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

export const T = {
  x: new Float32Array(LEN), y: new Float32Array(LEN), z: new Float32Array(LEN),
  tx: new Float32Array(LEN), tz: new Float32Array(LEN), k: new Float32Array(LEN),
  bank: new Float32Array(LEN), open: new Float32Array(LEN).fill(1), line: new Float32Array(LEN),
  vmax: new Float32Array(LEN), bridge: [0, 0],
};

(function build() {
  const n = CP.length, SUB = 400;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const a = CP[(i - 1 + n) % n], b = CP[i], c = CP[(i + 1) % n], d = CP[(i + 2) % n];
    for (let j = 0; j < SUB; j++) {
      const t = j / SUB;
      raw.push([cr(a[0], b[0], c[0], d[0], t), cr(a[1], b[1], c[1], d[1], t), cr(a[2], b[2], c[2], d[2], t)]);
    }
  }
  const cum = [0];
  for (let i = 1; i <= raw.length; i++) {
    const p = raw[i - 1], q = raw[i % raw.length];
    cum.push(cum[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1]));
  }
  const total = cum[raw.length], sc = LEN / total;
  let j = 0;
  for (let s = 0; s < LEN; s++) {
    const want = s / sc;
    while (cum[j + 1] < want) j++;
    const f = (want - cum[j]) / (cum[j + 1] - cum[j]);
    const p = raw[j], q = raw[(j + 1) % raw.length];
    T.x[s] = (p[0] + (q[0] - p[0]) * f) * sc;
    T.z[s] = (p[1] + (q[1] - p[1]) * f) * sc;
    T.y[s] = p[2] + (q[2] - p[2]) * f;
  }
  // tangents, heading, curvature
  const head = new Float32Array(LEN);
  for (let s = 0; s < LEN; s++) {
    const a = (s - 1 + LEN) % LEN, b = (s + 1) % LEN;
    const dx = T.x[b] - T.x[a], dz = T.z[b] - T.z[a], l = Math.hypot(dx, dz);
    T.tx[s] = dx / l; T.tz[s] = dz / l; head[s] = Math.atan2(dz, dx);
  }
  const kraw = new Float32Array(LEN);
  for (let s = 0; s < LEN; s++) {
    let dh = head[(s + 2) % LEN] - head[(s - 2 + LEN) % LEN];
    while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
    kraw[s] = dh / 4;
  }
  smooth(kraw, T.k, 6);
  for (let s = 0; s < LEN; s++) T.bank[s] = Math.max(-0.07, Math.min(0.07, T.k[s] * 3.2));
  // racing line: towards inside of upcoming bends
  const L0 = new Float32Array(LEN);
  for (let s = 0; s < LEN; s++) L0[s] = Math.max(-2.3, Math.min(2.3, T.k[s] * 190));
  smooth(L0, T.line, 22);
  // corner speed envelope (backwards braking pass)
  const MU = 0.9, G = 9.81, DEC = 6.5;
  for (let s = 0; s < LEN; s++) T.vmax[s] = Math.min(41, Math.sqrt(MU * G / Math.max(1e-4, Math.abs(T.k[s]))) * 1.12);
  for (let pass = 0; pass < 2; pass++) for (let i = LEN * 2; i > 0; i--) {
    const s = i % LEN, nx = (i + 1) % LEN;
    T.vmax[s] = Math.min(T.vmax[s], Math.sqrt(T.vmax[nx] * T.vmax[nx] + 2 * DEC));
  }
  // bridge on the straightest 36 m stretch away from the start
  let best = 1e9, bs = 600;
  for (let s = 300; s < LEN - 300; s += 4) {
    let acc = 0; for (let q = -30; q < 66; q++) acc += Math.abs(T.k[(s + q) % LEN]);
    if (acc < best) { best = acc; bs = s; }
  }
  T.bridge = [bs, bs + 36];
})();

function smooth(src, dst, r) {
  const n = src.length;
  for (let s = 0; s < n; s++) {
    let a = 0, w = 0;
    for (let q = -r; q <= r; q++) { const ww = 1 - Math.abs(q) / (r + 1); a += src[(s + q + n) % n] * ww; w += ww; }
    dst[s] = a / w;
  }
}

export const wrap = (s) => ((s % LEN) + LEN) % LEN;

// Interpolated centre-line sample at fractional distance s.
export function at(s, o = {}) {
  s = wrap(s); const i = Math.floor(s), f = s - i, j = (i + 1) % LEN;
  o.x = T.x[i] + (T.x[j] - T.x[i]) * f; o.z = T.z[i] + (T.z[j] - T.z[i]) * f; o.y = T.y[i] + (T.y[j] - T.y[i]) * f;
  let tx = T.tx[i] + (T.tx[j] - T.tx[i]) * f, tz = T.tz[i] + (T.tz[j] - T.tz[i]) * f; const l = Math.hypot(tx, tz);
  o.tx = tx / l; o.tz = tz / l; o.k = T.k[i] + (T.k[j] - T.k[i]) * f; o.bank = T.bank[i] + (T.bank[j] - T.bank[i]) * f;
  o.line = T.line[i] + (T.line[j] - T.line[i]) * f; o.vmax = T.vmax[i] + (T.vmax[j] - T.vmax[i]) * f;
  o.open = T.open[i] + (T.open[j] - T.open[i]) * f;
  return o;
}

// spatial hash of centre-line samples for global queries
const CELL = 24, HASH = new Map();
for (let s = 0; s < LEN; s++) {
  const key = Math.floor(T.x[s] / CELL) + ',' + Math.floor(T.z[s] / CELL);
  if (!HASH.has(key)) HASH.set(key, []); HASH.get(key).push(s);
}

// Nearest point on the centre line: returns {s, d} (d > 0 = right of travel direction).
export function locate(x, z, hint = -1, o = {}) {
  let bi = 0, bd = 1e18;
  if (hint >= 0) {
    for (let q = -24; q <= 24; q++) { const s = (Math.round(hint) + q + LEN) % LEN; const dx = x - T.x[s], dz = z - T.z[s], d = dx * dx + dz * dz; if (d < bd) { bd = d; bi = s; } }
  }
  if (hint < 0 || bd > 30 * 30) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let r = 1; r <= 6 && (bd > (r - 1) * CELL * (r - 1) * CELL || r === 1); r++) {
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
        const l = HASH.get((cx + a) + ',' + (cz + b)); if (!l) continue;
        for (const s of l) { const dx = x - T.x[s], dz = z - T.z[s], d = dx * dx + dz * dz; if (d < bd) { bd = d; bi = s; } }
      }
      if (bd < 1e17) break;
    }
  }
  // refine on the two adjacent segments
  let best = { s: bi, d2: 1e18, sd: 0 };
  for (const a of [(bi - 1 + LEN) % LEN, bi]) {
    const b = (a + 1) % LEN, ex = T.x[b] - T.x[a], ez = T.z[b] - T.z[a], ll = ex * ex + ez * ez;
    let t = ((x - T.x[a]) * ex + (z - T.z[a]) * ez) / ll; t = Math.max(0, Math.min(1, t));
    const px = T.x[a] + ex * t, pz = T.z[a] + ez * t, dx = x - px, dz = z - pz, d2 = dx * dx + dz * dz;
    if (d2 < best.d2) { const l = Math.sqrt(ll); best = { s: a + t, d2, sd: (dx * (-ez) + dz * ex) / l }; }
  }
  o.s = wrap(best.s); o.d = best.sd; o.dist = Math.sqrt(best.d2);
  return o;
}

// Deterministic hash noise, shared shape with GLSL versions in shaders.js
function h2(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
export function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = h2(ix, iy), b = h2(ix + 1, iy), c = h2(ix, iy + 1), d = h2(ix + 1, iy + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

// Puddle mask on the road — identical formula in GLSL (shaders.js: puddle()).
export function puddle(s, d) {
  const ad = Math.abs(d);
  let p = 0.5 + 0.5 * Math.sin(s * 0.21 + 1.7 * Math.sin(s * 0.047)) * Math.cos(d * 0.9 + s * 0.033 + 1.3 * Math.sin(s * 0.013));
  p += 0.16 * smoothstep(1.8, 3.4, ad) + 0.1 * Math.exp(-(((ad - 1.0) / 0.4) ** 2));
  return smoothstep(0.8, 0.9, p) * (1 - smoothstep(4.2, 4.8, ad));
}
export function smoothstep(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

function bridgeW(s) {
  const [a, b] = T.bridge; if (s < a - 14 || s > b + 14) return 0;
  return smoothstep(a - 14, a + 2, s) * (1 - smoothstep(b - 2, b + 14, s));
}
export function onBridge(s) { return s > T.bridge[0] && s < T.bridge[1]; }

// Cross-section height profile at (s, d). Used by road mesh, terrain mesh and physics.
const _a = {};
export function heightAt(s, d, x = null, z = null) {
  at(s, _a);
  const ad = Math.abs(d);
  let y = _a.y + _a.bank * d;                           // banked/cambered corners
  y -= 0.012 * Math.min(ad, ROAD) * Math.min(ad, ROAD) * (1 - Math.abs(_a.bank) * 10); // crown
  if (ad > ROAD) y -= (Math.min(ad, SHOULDER) - ROAD) * 0.06;   // shoulder fall-off
  const bw = bridgeW(s);
  if (ad > SHOULDER) {
    const dt = ad - SHOULDER;
    // drainage ditch
    let ditch = -0.65 * Math.exp(-(((ad - DITCH) / 1.0) ** 2));
    // cut slopes / embankments rising away from the road
    const px = x ?? _a.x, pz = z ?? _a.z;
    const side = Math.sign(d) * (vnoise(s * 0.013, d > 0 ? 3 : 9) - 0.42);
    const n1 = vnoise(px * 0.035, pz * 0.035), n2 = vnoise(px * 0.11, pz * 0.11);
    const rise = smoothstep(0, 24, dt - 2.5);
    ditch += rise * (side * 9 + (n1 - 0.5) * 8 + (n2 - 0.5) * 1.6) + smoothstep(1, 4, dt) * (n2 - 0.5) * 0.4;
    ditch = ditch * (1 - bw) + bw * (-7.5 * smoothstep(0.5, 6, dt) + (n2 - 0.5) * 0.6);
    y += ditch;
  }
  return y;
}
