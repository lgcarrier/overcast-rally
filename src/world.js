// OVERCAST — world builder: road ribbon, forest-floor heightfield, conifers, undergrowth and roadside props.
import * as THREE from 'three';
import { T, LEN, at, heightAt, locate, ROAD, SHOULDER, onBridge, vnoise } from './stage.js';
import { roadMaterial, terrainMaterial, treeMaterial, propMaterial, skyMaterial, U } from './shaders.js';

function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(20261224);
const CH = 128; // chunk length (m) for frustum culling

function geo(pos, nrm, uv, idx, extra = {}) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (nrm) g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  for (const k in extra) g.setAttribute(k, new THREE.Float32BufferAttribute(extra[k].a, extra[k].n));
  if (idx) g.setIndex(idx);
  if (!nrm) g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

// ---------------- road ribbon (chunks) ----------------
function buildRoad(scene, mat) {
  const D = [-5.45, -4.7, -4.0, -3.6, -2.8, -1.9, -1.0, 0, 1.0, 1.9, 2.8, 3.6, 4.0, 4.7, 5.45];
  const meshes = [];
  for (let c0 = 0; c0 < LEN; c0 += CH) {
    const pos = [], aS = [], aD = [], aT = [], idx = [];
    const rows = Math.min(CH, LEN - c0);
    for (let r = 0; r <= rows; r++) {
      const s = c0 + r, p = at(s);
      for (const d of D) {
        pos.push(p.x - p.tz * d, heightAt(s, d) + 0.02, p.z + p.tx * d);
        aS.push(s); aD.push(d); aT.push(p.tx, 0, p.tz);
      }
    }
    const n = D.length;
    for (let r = 0; r < rows; r++) for (let i = 0; i < n - 1; i++) {
      const a = r * n + i, b = a + 1, c = a + n, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    const g = geo(pos, null, null, idx, { aS: { a: aS, n: 1 }, aD: { a: aD, n: 1 }, aT: { a: aT, n: 3 } });
    const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; scene.add(m); meshes.push(m);
  }
  // make sure normals face up (winding check)
  return meshes;
}

// ---------------- forest-floor heightfield (tiles, only near the stage) ----------------
function buildTerrain(scene, mat, step) {
  let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9;
  for (let s = 0; s < LEN; s++) { minx = Math.min(minx, T.x[s]); maxx = Math.max(maxx, T.x[s]); minz = Math.min(minz, T.z[s]); maxz = Math.max(maxz, T.z[s]); }
  const PAD = 72; minx -= PAD; minz -= PAD; maxx += PAD; maxz += PAD;
  const NX = Math.ceil((maxx - minx) / step) + 1, NZ = Math.ceil((maxz - minz) / step) + 1;
  const H = new Float32Array(NX * NZ), Dd = new Float32Array(NX * NZ), Ss = new Float32Array(NX * NZ), DIST = new Float32Array(NX * NZ);
  const lo = {};
  let hint = -1;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const x = minx + i * step, z = minz + j * step;
    locate(x, z, -1, lo);
    const k = j * NX + i;
    let y = heightAt(lo.s, lo.d, x, z);
    const ad = Math.abs(lo.d);
    y -= 0.4 * (1 - smoothstep(SHOULDER - 0.9, SHOULDER + 0.1, ad));
    H[k] = y; Dd[k] = lo.d; Ss[k] = lo.s; DIST[k] = lo.dist;
  }
  const TILE = 48;
  let tris = 0;
  for (let tj = 0; tj < NZ - 1; tj += TILE) for (let ti = 0; ti < NX - 1; ti += TILE) {
    const pos = [], aD = [], aS = [], aSh = [], idx = [], map = new Map();
    const vid = (i, j) => {
      const key = j * NX + i; if (map.has(key)) return map.get(key);
      const id = pos.length / 3; map.set(key, id);
      pos.push(minx + i * step, H[key], minz + j * step); aD.push(Dd[key]); aS.push(Ss[key]);
      aSh.push(0.8 + 0.2 * vnoise(i * 0.3, j * 0.3)); return id;
    };
    for (let j = tj; j < Math.min(tj + TILE, NZ - 1); j++) for (let i = ti; i < Math.min(ti + TILE, NX - 1); i++) {
      const k = j * NX + i;
      if (Math.min(DIST[k], DIST[k + 1], DIST[k + NX], DIST[k + NX + 1]) > 70) continue;
      const a = vid(i, j), b = vid(i + 1, j), c = vid(i, j + 1), d = vid(i + 1, j + 1);
      idx.push(a, c, b, b, c, d); tris += 2;
    }
    if (!idx.length) continue;
    const g = geo(pos, null, null, idx, { aD: { a: aD, n: 1 }, aS: { a: aS, n: 1 }, aShade: { a: aSh, n: 1 } });
    const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; scene.add(m);
  }
  return tris;
}
function smoothstep(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

// ---------------- conifer geometry (normalised: height 1) ----------------
function coniferGeometry(NT, NBmax, cross) {
  const pos = [], nrm = [], uv = [], kind = [], idx = [];
  const push = (p, n, u, k) => { pos.push(...p); nrm.push(...n); uv.push(...u); kind.push(k); return pos.length / 3 - 1; };
  // trunk
  const SEG = 7;
  for (let i = 0; i <= SEG; i++) {
    const a = i / SEG * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    push([c * 0.017, 0, s * 0.017], [c, 0, s], [i / SEG, 0], 0);
    push([c * 0.003, 1, s * 0.003], [c, 0, s], [i / SEG, 1], 0);
  }
  for (let i = 0; i < SEG; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  const Rr = (y) => 0.17 * Math.pow(Math.max(0, 1 - y), 0.85) + 0.012;
  // dark inner core (keeps the crown from looking see-through)
  const y0 = 0.2, cs = 8, base = pos.length / 3;
  for (let i = 0; i <= cs; i++) {
    const a = i / cs * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), r = Rr(y0) * 0.5;
    push([c * r, y0, s * r], [c, 0.4, s], [0, 0], 2);
    push([0, 1.0, 0], [c, 0.4, s], [0, 1], 2);
  }
  for (let i = 0; i < cs; i++) { const a = base + i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  // boughs: drooping cards radiating from the trunk
  let ang = 0;
  for (let t = 0; t < NT; t++) {
    const y = 0.17 + (0.97 - 0.17) * (t / (NT - 1)) + (R() - 0.5) * 0.02;
    const rr = Rr(y) * (0.9 + R() * 0.25);
    const nb = Math.max(3, Math.round(NBmax - (NBmax - 3) * y));
    for (let b = 0; b < nb; b++) {
      ang += 2.39996 + (R() - 0.5) * 0.4;
      const dx = Math.cos(ang), dz = Math.sin(ang);
      const droop = rr * (0.25 + 0.25 * R());
      const v0 = R() < 0.5 ? 0.5 : 0.0;
      const rolls = cross ? [0.85, -0.85] : [0.6 * (R() < 0.5 ? 1 : -1)];
      for (const roll of rolls) {
        const sx = -dz, sz = dx; // side axis
        const wv = [sx * Math.cos(roll), Math.sin(roll), sz * Math.cos(roll)];
        const w = rr * 0.32;
        const p0 = [0, y + 0.005, 0], p1 = [dx * rr, y - droop, dz * rr];
        const L = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
        let n = [L[1] * wv[2] - L[2] * wv[1], L[2] * wv[0] - L[0] * wv[2], L[0] * wv[1] - L[1] * wv[0]];
        const nl = Math.hypot(...n); n = n.map((q) => q / nl); if (n[1] < 0) n = n.map((q) => -q);
        const i0 = push([p0[0] - wv[0] * w * 0.4, p0[1] - wv[1] * w * 0.4, p0[2] - wv[2] * w * 0.4], n, [0.0, v0], 1);
        push([p0[0] + wv[0] * w * 0.4, p0[1] + wv[1] * w * 0.4, p0[2] + wv[2] * w * 0.4], n, [0.0, v0 + 0.5], 1);
        push([p1[0] - wv[0] * w, p1[1] - wv[1] * w, p1[2] - wv[2] * w], n, [0.5, v0], 1);
        push([p1[0] + wv[0] * w, p1[1] + wv[1] * w, p1[2] + wv[2] * w], n, [0.5, v0 + 0.5], 1);
        idx.push(i0, i0 + 2, i0 + 1, i0 + 1, i0 + 2, i0 + 3);
      }
    }
  }
  // top spire
  const g = geo(pos, nrm, uv, idx, { aKind: { a: kind, n: 1 } });
  return g;
}

function overhangGeometry() {
  const pos = [], nrm = [], uv = [], kind = [], idx = [];
  const push = (p, n, u) => { pos.push(...p); nrm.push(...n); uv.push(...u); kind.push(1.2); return pos.length / 3 - 1; };
  const NB = 11;
  for (let b = 0; b < NB; b++) {
    const t = b / (NB - 1), x0 = 0.04 + t * 0.78 + (R() - 0.5) * 0.04, y0 = -0.16 * t * t - R() * 0.02;
    const side = (b % 2 ? 1 : -1) * (0.05 + R() * 0.12);
    const L = 0.22 + R() * 0.2 + (1 - t) * 0.08;
    let dv = [0.7, -0.3 - R() * 0.3, side * 3.2]; const dl = Math.hypot(...dv); dv = dv.map((q) => q / dl);
    const p0 = [x0, y0, side * 0.2], p1 = [p0[0] + dv[0] * L, p0[1] + dv[1] * L, p0[2] + dv[2] * L];
    const v0 = R() < 0.5 ? 0.5 : 0.0;
    for (const roll of [0.75, -0.75]) {
      const sx = -dv[2], sz = dv[0], sl = Math.hypot(sx, sz) || 1;
      const wv = [sx / sl * Math.cos(roll), Math.sin(roll), sz / sl * Math.cos(roll)];
      const wd = L * 0.42;
      const Ld = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
      let n = [Ld[1] * wv[2] - Ld[2] * wv[1], Ld[2] * wv[0] - Ld[0] * wv[2], Ld[0] * wv[1] - Ld[1] * wv[0]];
      const nl = Math.hypot(...n); n = n.map((q) => q / nl); if (n[1] < 0) n = n.map((q) => -q);
      const i0 = push([p0[0] - wv[0] * wd * 0.35, p0[1] - wv[1] * wd * 0.35, p0[2] - wv[2] * wd * 0.35], n, [0.0, v0]);
      push([p0[0] + wv[0] * wd * 0.35, p0[1] + wv[1] * wd * 0.35, p0[2] + wv[2] * wd * 0.35], n, [0.0, v0 + 0.5]);
      push([p1[0] - wv[0] * wd, p1[1] - wv[1] * wd, p1[2] - wv[2] * wd], n, [0.5, v0]);
      push([p1[0] + wv[0] * wd, p1[1] + wv[1] * wd, p1[2] + wv[2] * wd], n, [0.5, v0 + 0.5]);
      idx.push(i0, i0 + 2, i0 + 1, i0 + 1, i0 + 2, i0 + 3);
    }
  }
  return geo(pos, nrm, uv, idx, { aKind: { a: kind, n: 1 } });
}

function fernGeometry() {
  const pos = [], nrm = [], uv = [], idx = [];
  const F = 6;
  for (let f = 0; f < F; f++) {
    const a = f / F * Math.PI * 2 + R() * 0.5, dx = Math.cos(a), dz = Math.sin(a), sx = -dz, sz = dx;
    const L = 0.8 + R() * 0.4, rise = 0.45 + R() * 0.2;
    const pts = [[0, 0.02, 0], [dx * L * 0.45, rise, dz * L * 0.45], [dx * L, rise * 0.55, dz * L]];
    const b = pos.length / 3;
    pts.forEach((p, i) => {
      const w = 0.17 * (i === 0 ? 0.6 : 1);
      pos.push(p[0] - sx * w, p[1], p[2] - sz * w, p[0] + sx * w, p[1], p[2] + sz * w);
      nrm.push(0, 1, 0, 0, 1, 0);
      const u = 0.5 + i / 2 * 0.5; uv.push(u, 0.5, u, 1.0);
    });
    for (let i = 0; i < 2; i++) { const q = b + i * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
  }
  return geo(pos, nrm, uv, idx);
}
function grassGeometry() {
  const pos = [], nrm = [], uv = [], idx = [];
  for (let k = 0; k < 2; k++) {
    const a = k * Math.PI / 2, dx = Math.cos(a) * 0.5, dz = Math.sin(a) * 0.5, b = pos.length / 3;
    pos.push(-dx, 0, -dz, dx, 0, dz, -dx, 0.7, -dz, dx, 0.7, dz); nrm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    uv.push(0.5, 0, 1, 0, 0.5, 0.5, 1, 0.5); idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
  }
  return geo(pos, nrm, uv, idx);
}

function chevronTexture(dir) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 192; const g = c.getContext('2d');
  g.fillStyle = '#111'; g.fillRect(0, 0, 256, 192);
  g.fillStyle = '#f2c21b';
  for (let k = 0; k < 2; k++) {
    const x0 = 50 + k * 80; g.beginPath();
    if (dir > 0) { g.moveTo(x0, 30); g.lineTo(x0 + 45, 96); g.lineTo(x0, 162); g.lineTo(x0 + 30, 162); g.lineTo(x0 + 75, 96); g.lineTo(x0 + 30, 30); }
    else { g.moveTo(x0 + 75, 30); g.lineTo(x0 + 30, 96); g.lineTo(x0 + 75, 162); g.lineTo(x0 + 45, 162); g.lineTo(x0, 96); g.lineTo(x0 + 45, 30); }
    g.closePath(); g.fill();
  }
  g.strokeStyle = '#f2c21b'; g.lineWidth = 6; g.strokeRect(6, 6, 244, 180);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
function inst(geom, mat, list, scene, chunked = true) {
  // list of {x,y,z, ry, rx, rz, sx, sy, sz, s}
  const groups = new Map();
  for (const it of list) { const k = chunked ? Math.floor(it.s / CH) : 0; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it); }
  const out = [];
  for (const [, arr] of groups) {
    const im = new THREE.InstancedMesh(geom, mat, arr.length);
    arr.forEach((it, i) => {
      _e.set(it.rx || 0, it.ry || 0, it.rz || 0, 'YXZ'); _q.setFromEuler(_e);
      _m.compose(_v.set(it.x, it.y, it.z), _q, _s.set(it.sx, it.sy ?? it.sx, it.sz ?? it.sx));
      im.setMatrixAt(i, _m);
    });
    im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.matrixAutoUpdate = false;
    scene.add(im); out.push(im);
  }
  return out;
}

export function buildWorld(scene, tex, tier) {
  const stats = { trees: 0, ferns: 0 };
  // sky
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMaterial()); sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
  const roadMat = roadMaterial(tex);
  const road = buildRoad(scene, roadMat);
  U.uBridge.value.set(T.bridge[0], T.bridge[1]);
  stats.terrainTris = buildTerrain(scene, terrainMaterial(tex), tier.terrainStep);

  // trees
  const near = [], far = [], dens = tier.treeDensity;
  const lo = {};
  for (let s = 0; s < LEN; s += 1) for (const side of [-1, 1]) {
    let n = dens; while (n > 0) {
      if (R() > n) break; n -= 1;
      const d = side * (7.4 + Math.pow(R(), 1.6) * 50);
      const ss = s + R(); const p = at(ss);
      const x = p.x - p.tz * d, z = p.z + p.tx * d;
      locate(x, z, -1, lo); if (lo.dist < 7.1) continue;
      if (onBridge(lo.s) && Math.abs(lo.d) < 22) continue;
      const y = heightAt(lo.s, lo.d, x, z) - 0.3;
      const h = 17 + Math.pow(R(), 0.7) * 22;
      const it = { x, y, z, ry: R() * 6.28, sx: h * (0.85 + R() * 0.35), sy: h, s: ss, ad: Math.abs(lo.d) };
      (Math.abs(d) < 30 ? near : far).push(it);
    }
  }
  // canopy openness per metre (tree mass within 24 m)
  const cnt = new Float32Array(LEN);
  for (const it of near.concat(far)) { const s0 = Math.floor(it.s); for (let q = -24; q <= 24; q++) { const k = (s0 + q + LEN) % LEN; cnt[k] += it.sy / 22 * (it.ad < 18 ? 1.4 : 0.6); } }
  for (let s = 0; s < LEN; s++) T.open[s] = Math.max(0.12, Math.min(1, 1.15 - cnt[s] / 120));
  const treeMat = treeMaterial(tex);
  const gNear = coniferGeometry(tier.tiers, 8, true), gFar = coniferGeometry(Math.max(5, tier.tiers - 4), 6, false);
  inst(gNear, treeMat, near, scene); inst(gFar, treeMat, far, scene);
  // overhanging limbs: heavy wet boughs reaching out over the road from the first row of trunks,
  // leaving only a narrow luminous strip of overcast sky above the crown of the road
  const gOver = overhangGeometry(), over = [];
  for (const it of near) {
    if (it.ad > 13.5 || R() > 0.8) continue;
    const p = at(it.s), dx = p.x - it.x, dz = p.z - it.z;
    const nOv = 1 + (R() < 0.55 ? 1 : 0);
    for (let k = 0; k < nOv; k++) {
      const reach = Math.max(3.2, it.ad - 1.6 - R() * 2.4);
      const yA = it.y + Math.min(it.sy * 0.72, 5.5 + R() * 8 + k * 3.5);
      over.push({ x: it.x, y: yA, z: it.z, ry: Math.atan2(-dz, dx) + (R() - 0.5) * 0.5, rz: (R() - 0.3) * 0.12, sx: reach, s: it.s });
    }
  }
  inst(gOver, treeMat, over, scene);
  stats.overhangs = over.length;
  stats.trees = near.length + far.length; stats.treeTris = near.length * gNear.index.count / 3 + far.length * gFar.index.count / 3;

  // undergrowth: ferns + sedge tufts on the verges
  const fernMat = propMaterial({ map: tex.foliage, alpha: true, color: 0x6a7658 });
  const ferns = [], grass = [];
  for (let s = 0; s < LEN; s += 0.5) for (const side of [-1, 1]) {
    if (R() > tier.fernDensity) continue;
    const d = side * (6.0 + Math.pow(R(), 1.3) * 12); const ss = s + R() * 0.5, p = at(ss);
    const x = p.x - p.tz * d, z = p.z + p.tx * d; locate(x, z, ss, lo); if (lo.dist < 5.8) continue;
    const y = heightAt(lo.s, lo.d, x, z) - 0.05;
    if (Math.abs(Math.abs(d) - 7.6) < 0.8 && R() < 0.7) grass.push({ x, y, z, ry: R() * 6.3, sx: 0.8 + R() * 0.8, s: ss });
    else ferns.push({ x, y, z, ry: R() * 6.3, sx: 0.6 + R() * 0.7, s: ss });
  }
  inst(fernGeometry(), fernMat, ferns, scene); inst(grassGeometry(), fernMat, grass, scene);
  stats.ferns = ferns.length + grass.length;

  // mossy boulders
  const rockG = new THREE.IcosahedronGeometry(1, 2); const rp = rockG.attributes.position;
  for (let i = 0; i < rp.count; i++) { _v.fromBufferAttribute(rp, i); const n = 0.75 + 0.5 * vnoise(_v.x * 1.7 + 3, _v.z * 1.7 + _v.y * 2.1); _v.multiplyScalar(n); _v.y *= 0.62; rp.setXYZ(i, _v.x, _v.y, _v.z); }
  rockG.computeVertexNormals();
  const rocks = [];
  for (let k = 0; k < 260; k++) {
    const s = R() * LEN, side = R() < 0.5 ? -1 : 1, d = side * (8.2 + Math.pow(R(), 1.5) * 26), p = at(s);
    const x = p.x - p.tz * d, z = p.z + p.tx * d; locate(x, z, s, lo); if (lo.dist < 8) continue;
    rocks.push({ x, y: heightAt(lo.s, lo.d, x, z) - 0.2, z, ry: R() * 6.3, rx: (R() - 0.5) * 0.4, sx: 0.4 + Math.pow(R(), 2) * 1.8, s });
  }
  inst(rockG, propMaterial({ rock: true, rough: 0.6 }), rocks, scene);

  // fallen logs
  const logG = new THREE.CylinderGeometry(1, 0.85, 1, 10, 1); logG.rotateZ(Math.PI / 2);
  const logs = [];
  for (let k = 0; k < 90; k++) {
    const s = R() * LEN, side = R() < 0.5 ? -1 : 1, d = side * (10 + R() * 24), p = at(s);
    const x = p.x - p.tz * d, z = p.z + p.tx * d; locate(x, z, s, lo); if (lo.dist < 9.5) continue;
    const r = 0.18 + R() * 0.22;
    logs.push({ x, y: heightAt(lo.s, lo.d, x, z) + r * 0.6, z, ry: R() * 6.3, rz: (R() - 0.5) * 0.15, sx: 3 + R() * 6, sy: r, sz: r, s });
  }
  inst(logG, propMaterial({ map: tex.barkA, rep: [3, 1], color: 0xb0a090 }), logs, scene);

  // marker posts with orange reflectors
  const postG = new THREE.BoxGeometry(0.1, 1.0, 0.1); postG.translate(0, 0.5, 0);
  const refG = new THREE.BoxGeometry(0.11, 0.16, 0.11); refG.translate(0, 0.82, 0);
  const posts = [];
  for (let s = 5; s < LEN; s += 25) for (const side of [-1, 1]) {
    if (onBridge(s)) continue; const p = at(s), d = side * 5.7;
    posts.push({ x: p.x - p.tz * d, y: heightAt(s, d) - 0.1, z: p.z + p.tx * d, ry: -Math.atan2(p.tz, p.tx), sx: 1, s });
  }
  inst(postG, propMaterial({ color: 0xd8d8d2, rough: 0.5 }), posts, scene);
  inst(refG, propMaterial({ color: 0xff7a1a, retro: true, rough: 0.2 }), posts, scene);

  // chevron boards on the outside of tight bends
  const chevL = [], chevR = [];
  for (let s = 0; s < LEN; s++) {
    const k = T.k[s];
    if (Math.abs(k) < 1 / 75 || Math.abs(k) < Math.abs(T.k[(s + 1) % LEN]) || Math.abs(k) < Math.abs(T.k[(s - 1 + LEN) % LEN])) continue;
    for (const off of [-16, -8, 0, 8, 16]) {
      const ss = (s + off + LEN) % LEN, p = at(ss), d = -Math.sign(k) * 7.0;
      const x = p.x - p.tz * d, z = p.z + p.tx * d;
      const face = Math.atan2(-p.tx, -p.tz) + Math.sign(k) * 0.5; // face back towards approaching car
      (k > 0 ? chevR : chevL).push({ x, y: heightAt(ss, d) + 0.25, z, ry: face, sx: 1, s: ss });
    }
  }
  const boardG = new THREE.PlaneGeometry(1.0, 0.75); boardG.translate(0, 1.05, 0);
  const stickG = new THREE.BoxGeometry(0.07, 1.4, 0.07); stickG.translate(0, 0.35, -0.04);
  inst(boardG, propMaterial({ map: chevronTexture(1), retro: true, rough: 0.3 }), chevR, scene);
  inst(boardG, propMaterial({ map: chevronTexture(-1), retro: true, rough: 0.3 }), chevL, scene);
  inst(stickG, propMaterial({ color: 0x404040 }), chevL.concat(chevR), scene);

  // timber bridge: posts, rails, beams + creek
  const [b0, b1] = T.bridge;
  const wood = propMaterial({ map: tex.barkA, rep: [1, 4], color: 0x9a8268, rough: 0.6 });
  const bp = [], rails = [];
  for (let s = b0 - 2; s <= b1 + 2; s += 2) for (const side of [-1, 1]) {
    const p = at(s), d = side * 4.95, yaw = -Math.atan2(p.tz, p.tx);
    bp.push({ x: p.x - p.tz * d, y: heightAt(s, 0) - 0.05, z: p.z + p.tx * d, ry: yaw, sx: 0.2, sy: 1.15, sz: 0.2, s });
    const q = at(s + 1);
    for (const hh of [0.55, 1.0]) rails.push({ x: q.x - q.tz * d, y: heightAt(s + 1, 0) + hh, z: q.z + q.tx * d, ry: yaw, sx: 2.05, sy: 0.14, sz: 0.09, s });
  }
  const box = new THREE.BoxGeometry(1, 1, 1); const boxUp = box.clone(); boxUp.translate(0, 0.5, 0);
  inst(boxUp, wood, bp, scene); inst(box, wood, rails, scene);
  const beams = [];
  for (let s = b0; s <= b1; s += 4) { const p = at(s); beams.push({ x: p.x, y: heightAt(s, 0) - 0.45, z: p.z, ry: -Math.atan2(p.tz, p.tx) + Math.PI / 2, sx: 10.4, sy: 0.4, sz: 0.35, s }); }
  inst(box, wood, beams, scene);
  const mid = at((b0 + b1) / 2);
  const creek = new THREE.Mesh(new THREE.PlaneGeometry(70, 26), propMaterial({ color: 0x0b1210, rough: 0.02 }));
  creek.rotation.x = -Math.PI / 2; creek.rotation.z = -Math.atan2(mid.tz, mid.tx) + Math.PI / 2;
  creek.position.set(mid.x, heightAt((b0 + b1) / 2, 0) - 6.9, mid.z); scene.add(creek);

  return { sky, road, stats };
}
