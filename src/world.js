// OVERCAST — world builder: road ribbon, forest-floor heightfield, conifers, undergrowth and roadside props.
import * as THREE from 'three';
import { T, LEN, at, heightAt, locate, ROAD, SHOULDER, onBridge, vnoise } from './stage.js';
import { roadMaterial, terrainMaterial, treeMaterial, propMaterial, skyMaterial, U } from './shaders.js';
import { buildLandscape, spruceAtlas } from './landscape.js';
import { eventProps, nearTimingPoint } from './event-props.js';

function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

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
  const terrain = [];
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
    const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; scene.add(m); terrain.push(m);
  }
  // Interpolate the same two triangles used by the visible bank. Analytic
  // heightAt() alone can miss a coarse ditch surface by half a metre.
  function bankY(x,z) {
    const u = (x - minx) / step, v = (z - minz) / step;
    const i = Math.floor(u), j = Math.floor(v);
    const fx = u - i, fz = v - j, k = j * NX + i;
    return fx + fz < 1
      ? H[k] * (1 - fx - fz) + H[k+1] * fx + H[k+NX] * fz
      : H[k+NX+1] * (fx + fz - 1) + H[k+1] * (1 - fz) + H[k+NX] * (1 - fx);
  }
  return { tris, bankY, terrain };
}
function smoothstep(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

// One branching alder spray shared by the young trees. Paint the two faces
// of each leaf at different brightnesses into a linear coverage/light map.
function alderTexture() {
  const canvas = document.createElement('canvas'), random = rng(1180);
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  function twig(x, y, angle, length, depth) {
    for (let i = 1; i <= 7; i++) {
      const nx = x + Math.cos(angle)*length/7, ny = y + Math.sin(angle)*length/7;
      ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(nx,ny);
      ctx.lineWidth = (1.2 + depth*2.3) * (1.2 - i/9);
      ctx.strokeStyle = '#171717'; ctx.stroke();
      x = nx; y = ny; angle += (random()-0.5)*0.24;
      if (i === 1 && depth === 2) continue;
      const sign = i%2 ? 1 : -1;
      if (depth) {
        twig(x,y, angle + sign*(0.68 + random()*0.65), length*(0.57 - 0.29*i/7), depth-1);
      } else {
        ctx.save(); ctx.translate(x,y); ctx.rotate(angle+sign*(0.25 + random()*0.95));
        const l = 13 + random()*22, w = l*(0.24 + random()*0.24);
        const brightness = 89 + random()*151;
        for (const side of [-1,1]) {
          const c = Math.floor(brightness * (side === -1 ? 1 : 0.7));
          ctx.fillStyle = 'rgb('+c+','+c+','+c+')';
          ctx.beginPath(); ctx.moveTo(0,0);
          ctx.bezierCurveTo(l*0.24,w*side,l*0.63,w*side,l,0);
          ctx.fill();
        }
        ctx.restore();
      }
    }
  }
  for (const angle of [-0.38,0.36,0.02]) twig(0,256,angle,344+random()*36,2);
  return new THREE.CanvasTexture(canvas);
}

// ---------------- trees (normalised: height 1) ----------------
function branches(random, alder = false, limb = false) {
  const pos = [], nrm = [], uv = [], kind = [], idx = [];
  const push = (x, y, z, nx, ny, nz, u, v, k) => {
    pos.push(x, y, z); nrm.push(nx, ny, nz); uv.push(u, v); kind.push(k);
  };
  // The two fir tiles are mirrored vertically. Anchor the woody axis (21%
  // down the source photo at the cut end) rather than the centre of the fan.
  function spray(x, y, z, angle, length, rise, width, side, sag = 0) {
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const roll = 0.34 + random()*0.96, twist = (random()-0.5)*1.2;
    const flip = random() < 0.5;
    const steps = sag ? 2 : 1;
    for (let j = 0; j <= steps; j++) {
      const t = j / steps, b = pos.length / 3;
      const stem = alder ? 0.5 : 0.21 + 0.16*t*t;
      const a = roll + twist*t, w = width * (alder ? 0.72+0.28*t : 0.39+0.61*t);
      const h = y + rise*t - 4*sag*t*(1-t);
      for (const edge of [0,1]) {
        const d = (edge-stem)*w, off = side * d*Math.cos(a);
        const turn = side * (edge-0.5)*0.9;
        const v = flip ? edge : 1-edge;
        push(x+dx*length*t-dz*off, h-d*Math.sin(a), z+dz*length*t+dx*off,
          dx-dz*turn, 1.05-0.59*edge+0.3*Math.cos(a), dz+dx*turn,
          alder ? t : 0.006+t*0.488, alder ? v : (flip ? 0.004 : 0.504)+0.492*v, limb ? 1.2 : 1);
      }
      if (j) idx.push(b-2,b-1,b, b-1,b+1,b);
    }
  }
  const finish = () => geo(pos, nrm, uv, idx, { aKind: { a: kind, n: 1 } });
  return { push, spray, idx, finish };
}

function treeGeometry(tiers, near, random, alder = false) {
  const { push, spray, idx, finish } = branches(random, alder);
  const n = near && !alder ? 8 : 6;
  const stride = near ? 4 : 2;
  for (let i = 0; i <= n; i++) {
    const a = i / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const r = 0.010 + 0.001 * Math.sin(a * 3);
    if (near) {
      const foot = r * (1.63 + 0.4*Math.cos(4*a));
      push(c * foot, 0, s * foot, c, 0.19, s, i / n, 0, 0);
      push(c * r, 0.049, s * r, c, 0, s, i / n, 0.049, 0);
      // Follow the quadratic wind bend where the lower crown attaches.
      push(c * r*0.66, 0.43, s * r*0.66, c, 0, s, i / n, 0.43, 0);
    } else push(c * r, 0, s * r, c, 0, s, i / n, 0, 0);
    push(c * 0.001, 1, s * 0.001, c, 0, s, i / n, 1, 0);
    if (i === n) continue;
    for (let j = i * stride; j < i * stride + stride - 1; j++)
      idx.push(j, j + 1, j + stride, j + stride, j + 1, j + stride + 1);
  }
  // A folded inner crown fills the gaps between sprays. Its centre follows
  // the trunk, with a middle row to carry the wind bend through the foliage.
  if (!alder) {
    let b = (n+1)*stride;
    for (let plane = 0; plane < 3; plane++) {
      for (const v of [0, 0.5, 1]) {
        const angle = plane * Math.PI*2/3 + 0.14*v;
        const c = Math.cos(angle), s = Math.sin(angle);
        for (const side of [-1, 0, 1]) {
          const r = (0.165-0.045*v)*side, fold = Math.abs(r)*(0.18 - 0.09*v);
          push(c*r-s*fold, 0.14+0.86*v, s*r+c*fold,
            c*side, 0.48+0.42*v, s*side, (1+side)/2, v, 2);
          if (v && side !== -1) idx.push(b-4,b-3,b-1, b-3,b,b-1);
          b++;
        }
      }
    }
  }
  for (let t = 0; t < tiers; t++) {
    const y = alder ? 0.24 + t/(tiers-1)*0.56 : 0.21 + t/(tiers-1)*0.75;
    const num = Math.ceil((near ? 7 : 5) - 3.4 * y);
    for (let i = 0; i < num; i++) {
      const a = (i + random() * 0.78) / num * Math.PI * 2 + 2.4 * t;
      const h = Math.min(0.98, y + (random() - 0.5) * 0.12);
      const side = random() < 0.5 ? -1 : 1;
      if (alder) {
        // Broader through the middle with forks that reach across the gaps
        // between tiers. Curve the more exposed branches up towards the sun.
        const r = (0.16 + Math.sin(h*Math.PI)*0.15) * (0.71+random()*0.41);
        const rise = r*(h*0.81 + random()*0.62 - 0.24);
        spray(0,h,0, a,r,rise, r*1.46, side);
        if (i%2 === 0) {
          spray(Math.cos(a)*r*0.43,h+rise*0.43,Math.sin(a)*r*0.43,
            a - side*1.0,r*0.67,r*0.48,r*1.24,-side);
        }
        continue;
      }
      // Old firs shed their longest lower limbs. Shorten the remaining
      // sprays under the crown so their drooping tips clear the road.
      const span = (0.015 + 0.16 * (1 - h)) * (0.5 + 0.5*smoothstep(0.16,0.35,h));
      const r = span * (0.69 + random()*0.52);
      const rise = r * (0.54*h - 0.2 - random()*0.43);
      if (near && h < 0.8) {
        // A bowed main stem with a second spray growing out of its crook.
        const sag = r*(0.055 + random()*0.14);
        spray(0,h,0, a,r,rise, r*(0.83 + random()*0.33), side, sag);
        const len = r * (0.36 + random()*0.26);
        spray(Math.cos(a)*r/2, h+rise/2-sag, Math.sin(a)*r/2,
          a-side*(0.68+random()*0.6), len,-len*(0.12+random()*0.74), len, -side);
      } else {
        spray(0,h,0, a,r,rise, r*1.36,side);
      }
    }
  }
  return finish();
}

function overhangGeometry(random) {
  const { push, spray, idx, finish } = branches(random, false, true);
  // A narrow three-sided spine remains visible from underneath the branch.
  const height = x => -0.16*x*x + 0.07*x;
  for (let i = 0; i <= 3; i++) {
    const x = i/3, r = 0.013 - 0.012*x;
    for (let j = 0; j <= 3; j++) {
      const a = j * Math.PI * 2/3, c = Math.cos(a), s = Math.sin(a);
      push(x, height(x)+r*c, r*s, 0,c,s, j/3,x*0.33,0.2);
      const b = 4*i+j;
      if (i && j) idx.push(b-5,b-4,b-1, b-4,b,b-1);
    }
  }
  for (let i = 0; i < 21; i++) {
    const side = i%2 ? 1 : -1;
    const x = 0.06 + (i+random()*0.82)*0.044;
    const angle = side*(1.12 - 0.79*x + 0.62*(random()-0.5));
    const len = (0.48 - 0.29*x)*(0.45 + 0.55*random());
    const rise = -len*(0.12 + random()*0.58);
    spray(x,height(x),0, angle,len,rise, len*(0.74+random()*0.39), -side, i%4 ? 0 : len*0.17);
  }
  return finish();
}

function fernGeometry(random) {
  const pos = [], nrm = [], uv = [], idx = [];
  // Longer outer fronds arch back down. Space the joints by bend angle so
  // the crown turns gradually even on the most upright leaves.
  for (let f = 0; f < 7; f++) {
    const a = f * 2.4 + random() * 0.3, dx = Math.cos(a), dz = Math.sin(a);
    const age = 1-f/6, reach = 0.48 + 0.31*age + 0.17*random();
    const rise = 0.72 - 0.39*age + 0.08*random();
    const base = 1.46 - 0.25*age, tip = 0.15 + 0.68*age;
    const twist = random() - 0.5;
    const b = pos.length / 3;
    for (let j = 0; j <= 4; j++) {
      const t = j/4, angle = base - (base+tip)*t;
      const r = reach*(Math.sin(base)-Math.sin(angle))/(Math.sin(base)+Math.sin(tip));
      const y = rise*(Math.cos(angle)-Math.cos(base))/(1-Math.cos(base));
      const w = 0.083 + 0.055*Math.sin(t*Math.PI), roll = twist*(1.7*t-0.65);
      for (const side of [-1,1]) {
        pos.push(dx*r-dz*w*side, y+w*side*roll, dz*r+dx*w*side);
        nrm.push(-dx*Math.sin(angle)+dz*roll, 0.48+Math.cos(angle), -dz*Math.sin(angle)-dx*roll);
        uv.push(0.505 + t*0.49, 0.75 + 0.245*side);
      }
      if (j) { const q = b + (j - 1) * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
    }
  }
  return geo(pos, nrm, uv, idx);
}

// Four sedge profiles. Green stores linear blade light, alpha is coverage.
// Separate little groups of shoots break up the foot of each roadside clump.
function sedgeTexture() {
  const canvas = document.createElement('canvas'), random = rng(803);
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  for (let i = 0; i < 4; i++) {
    ctx.setTransform(1,0,0,-1, 256*(i%2), 512-256*Math.floor(i/2));
    for (let g = 0; g < 8; g++) {
      const root = 21 + (g+0.8*random())*27;
      const height = 120+124*random(), lean = (random()-0.5)*58;
      for (let j = 0; j < 14; j++) {
        const x = root + 20*random()-10, w = 2.2+random()*3.1;
        const h = height*(0.38+0.62*random());
        const end = x+lean+(random()-0.5)*96;
        if (end < 5 || end > 251) continue;
        const mid = x+(end-x)*0.28, light = Math.floor(58+random()*101);
        ctx.fillStyle = 'rgb(0,'+light+',0)';
        ctx.beginPath(); ctx.moveTo(x-w/2,4);
        ctx.quadraticCurveTo(mid-w/2,h*0.77,end,h);
        ctx.quadraticCurveTo(mid+w/2,h*0.77,x+w/2,4);
        ctx.fill();
      }
    }
  }
  return new THREE.CanvasTexture(canvas);
}

function grassGeometry(random) {
  const pos = [], nrm = [], uv = [], idx = [];
  for (let i = 0; i < 4; i++) {
    const a = i*2.4 + random()*0.48, c = Math.cos(a), s = Math.sin(a);
    const h = 0.38 + random()*0.28, offset = random()*0.21;
    const lean = 0.03 + random()*0.24, b = pos.length / 3;
    const u = (i%2)*0.5, v = Math.floor(i/2)*0.5;
    for (const t of [0, 0.57, 1]) {
      const r = offset + t*t*lean, w = 0.38 + 0.05*t;
      for (const side of [-1,1]) {
        pos.push(c*r-s*w*side, h*t, s*r+c*w*side);
        nrm.push(c-s*side*0.5, 0.6+t, s+c*side*0.5);
        uv.push(u + 0.25 + side*0.246, v + 0.004 + 0.492*t);
      }
    }
    idx.push(b,b+1,b+2, b+1,b+2,b+3, b+2,b+3,b+4, b+3,b+4,b+5);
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
function inst(geom, mat, list, scene, chunk = CH) {
  // list of {x,y,z, ry, rx, rz, sx, sy, sz, s}
  const groups = new Map();
  for (const it of list) { const k = Math.floor(it.s / chunk); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it); }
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

// A few stands of younger, shorter trees on the outside of bends reveal
// the valley. Keep the inside banks tall to frame the view from the road.
const clearings = [
  // stage metres, side, half-length
  [179, 1, 124], [385, -1, 82], [822, -1, 74], [1038, -1, 97],
  [1310, -1, 75], [1743, -1, 93], [1940, -1, 97],
];
function clearing(s, side) {
  let amount = 0;
  for (const [center, bank, radius] of clearings) {
    if (side === bank) amount = Math.max(amount, 1-smoothstep(radius*0.48, radius, Math.abs(s-center)));
  }
  return amount;
}

export function buildWorld(scene, tex, tier) {
  const stats = { trees: 0, ferns: 0 };
  // sky
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMaterial()); sky.frustumCulled = false; sky.renderOrder = 3; scene.add(sky);
  const crowns = spruceAtlas(rng(732));
  buildLandscape(scene, rng(413), crowns, tier);
  const roadMat = roadMaterial(tex);
  const road = buildRoad(scene, roadMat);
  U.uBridge.value.set(T.bridge[0], T.bridge[1]);
  const { tris, bankY, terrain } = buildTerrain(scene, terrainMaterial(tex), tier.terrainStep);
  stats.terrainTris = tris;

  // Give the camera and its reflection the same visible cells. The vertex
  // shaders ease small plants away in the distance before a whole cell retires.
  const cells = [];
  function track(meshes, range) {
    for (const mesh of meshes) {
      const sphere = mesh.boundingSphere || mesh.geometry.boundingSphere;
      cells.push({ mesh, center: sphere.center, limit: (range + sphere.radius) ** 2 });
    }
  }
  function updateVisibility(p) {
    for (const cell of cells) {
      const dx = p.x - cell.center.x, dz = p.z - cell.center.z;
      cell.mesh.visible = dx*dx + dz*dz < cell.limit;
    }
  }

  // Independent random streams keep the same root positions, clearings and
  // landmarks as the number of boughs or blades changes between quality tiers.
  const forest = rng(20261224), canopy = rng(486372), lo = {};
  const near = [], far = [], over = [], young = [], alder = [];
  const density = tier.treeDensity / 1.25;
  const openness = new Float32Array(LEN);
  for (let s = 0; s < LEN; s++) for (const side of [-1, 1]) {
    for (let j = 0; j < 2; j++) {
      const pick = forest(), d = side * (7.7 + Math.pow(forest(), 1.5) * 49);
      const ss = s + forest(), p = at(ss);
      const x = p.x - p.tz * d, z = p.z + p.tx * d;
      const vista = clearing(ss,side);
      const stand = vnoise(x*0.032, z*0.032);
      const h = (11 + Math.pow(forest(),0.8)*22) * (0.74+0.44*stand) * (1-0.66*vista);
      const width = h * (0.86 + forest()*0.57 + 0.35*vista);
      const ry = forest() * Math.PI * 2, tilt = (forest() - 0.5) * 0.095;
      const gap = smoothstep(0.5, 0.92, vnoise(ss * 0.019, side * 4 + 4));
      if (pick > (j ? 0.25 : 1) * (1 - gap * (Math.abs(d) < 20 ? 0.84 : 0.4)) * (1 - 0.77*vista)) continue;
      locate(x, z, -1, lo);
      if (lo.dist < 7.1 || (onBridge(lo.s) && lo.dist < 22)) continue;
      const y = bankY(x,z) - 0.24;
      const clearance = nearTimingPoint(lo.s) ? 6.8 : 4.3;
      const it = { x, y, z, ry, rz: tilt, sx: Math.min(width, (lo.dist - clearance)*6.4), sy: h, s: ss };
      if (lo.dist < 23) {
        for (let q = -24; q <= 24; q++) {
          const k = (s + q + LEN) % LEN;
          openness[k] += h / 25 * (1 - Math.abs(q) / 25) * (1 - (lo.dist-7) / 19);
        }
      }
      if (pick < density || lo.dist < 14) (lo.dist < 25 ? near : far).push(it);
      if (lo.dist > 13.5 || canopy() < 0.41 + 0.59*vista || h < 13) continue;
      const reach = Math.max(3.2, lo.dist - 1.5 - canopy() * 3.5);
      const height = Math.max(p.y + 4.0 + reach * 0.32, y + h * (0.19 + canopy() * 0.23));
      const drift = -Math.sin(tilt) * (height - y);
      over.push({ x: x + drift * Math.cos(ry), y: height, z: z - drift * Math.sin(ry),
        ry: Math.atan2(z - p.z, p.x - x) + (canopy() - 0.5) * 0.55, rz: (canopy()-0.45) * 0.14, sx: reach, s: ss });
    }
  }
  for (let s = 0; s < LEN; s++) T.open[s] = 0.9 - 0.7 * smoothstep(3, 25, openness[s]);

  // Banks of grass on the shoulder, deeper fern colonies, and young firs
  // filling the space between the ditch and the first row of mature trunks.
  const ferns = [], grass = [], detail = tier.fernDensity / 0.9;
  function populate(list, seed, attempts, density, distance, size) {
    const random = rng(seed);
    for (let s = 0; s < LEN; s++) for (const side of [-1,1]) {
      const colony = vnoise(s * 0.16, seed + side);
      for (let i = 0; i < attempts; i++) {
        const chance = random(), ss = s + random(), d = side * distance(random(), colony);
        const scale = size(random(), colony, Math.abs(d)), aspect = random(), ry = random() * 6.28;
        if (chance > density * (0.55 + 0.65 * colony) || (ss > T.bridge[0]-2 && ss < T.bridge[1]+2)) continue;
        if ((list === young || list === alder) && nearTimingPoint(ss) && Math.abs(d) < 9.4) continue;
        const p = at(ss), x = p.x - p.tz * d, z = p.z + p.tx * d;
        const y = Math.abs(d) < 5.45 ? heightAt(ss, d) + 0.02 : bankY(x,z);
        list.push({ x, y: y - (list === grass ? 0.105 : 0.04) * scale, z, ry, sx: scale, sy: scale * (0.68 + 0.64*aspect), s: ss });
      }
    }
  }
  populate(grass, 432, 13, 0.35 + detail * 0.65,
    (r,c) => ROAD + 0.09 + (1-c)*0.53 + r*r * 3,
    (r,c,d) => (0.45 + 0.65*r + c*0.53) * (0.34 + 0.66*smoothstep(4.0, 5.35, d)));
  populate(ferns, 762, 4, 0.24 + detail * 0.76,
    (r,c) => 5.7 - c * 0.72 + Math.pow(r,1.8)*8.5, (r,c) => 0.46 + r * 0.56 + 0.41*c);
  populate(young, 158, 1, 0.48 + density * 0.35,
    (r,c) => 8.1 + r*r*13 - c*1.4, (r,c) => 2.3 + r*r * (4.1 + 3*c));
  populate(alder, 332, 1, 0.48 + density * 0.37,
    (r,c) => 8.1 + r*r*9.5 - c*0.95, (r,c) => 1.3 + r*r*(3.8 + 1.4*c));

  // Sapling clumps beyond the ditch cover exposed banks without blocking
  // the skyline. Reuse the low-detail fir batch in the second stand.
  const sapling = rng(8309);
  for (let s = 0; s < LEN; s++) for (const side of [-1,1]) {
    const vista = clearing(s,side);
    if (!vista) continue;
    const d = side*(15+sapling()*44), p = at(s);
    const x = p.x-p.tz*d, z = p.z+p.tx*d;
    const stand = vnoise(x/19,z/19);
    if (sapling() > vista*(0.13+stand) || locate(x,z,-1,lo).dist < 13) continue;
    const h = 1.3 + (1+sapling()*5)*stand;
    far.push({ x, y: bankY(x,z)-0.19, z, s, ry: sapling()*6.28, sx: h*(1.4+sapling()), sy: h });
  }

  const gNear = treeGeometry(tier.tiers + 2, true, rng(136));
  const gFar = treeGeometry(Math.max(5, tier.tiers - 4), false, rng(318));
  const gYoung = treeGeometry(Math.max(5, tier.tiers - 5), true, rng(792));
  const gAlder = treeGeometry(Math.max(4, tier.tiers - 4), true, rng(730), true);
  const treeRange = 185, saplingRange = 120;
  const treeMat = treeMaterial(tex, crowns, treeRange, tier.msaa);
  track(terrain, treeRange);
  track(inst(gNear, treeMat, near, scene, 64), treeRange);
  track(inst(gFar, treeMat, far, scene, 96), treeRange);
  track(inst(gYoung, treeMaterial(tex, crowns, saplingRange, tier.msaa), young, scene, 48), saplingRange);
  track(inst(gAlder, treeMaterial(tex, crowns, saplingRange, tier.msaa, alderTexture()), alder, scene, 48), saplingRange);
  track(inst(overhangGeometry(rng(68)), treeMat, over, scene, 64), treeRange);
  track(inst(fernGeometry(rng(8)), propMaterial({ map: tex.foliage, alpha: true }), ferns, scene, 32), 65);
  track(inst(grassGeometry(rng(73)), propMaterial({ map: sedgeTexture(), alpha: true, grass: true }), grass, scene, 32), 65);
  stats.overhangs = over.length;
  stats.trees = near.length + far.length + young.length + alder.length;
  stats.treeTris = (near.length * gNear.index.count + far.length * gFar.index.count + young.length * gYoung.index.count + alder.length * gAlder.index.count) / 3;
  stats.ferns = ferns.length + grass.length;

  // mossy boulders
  const rockG = new THREE.IcosahedronGeometry(1, 2); const rp = rockG.attributes.position;
  for (let i = 0; i < rp.count; i++) { _v.fromBufferAttribute(rp, i); const n = 0.75 + 0.5 * vnoise(_v.x * 1.7 + 3, _v.z * 1.7 + _v.y * 2.1); _v.multiplyScalar(n); _v.y *= 0.62; rp.setXYZ(i, _v.x, _v.y, _v.z); }
  rockG.computeVertexNormals();
  const rocks = [], R = rng(46384);
  for (let k = 0; k < 260; k++) {
    const s = R() * LEN, side = R() < 0.5 ? -1 : 1, d = side * (8.2 + Math.pow(R(), 1.5) * 26), p = at(s);
    const x = p.x - p.tz * d, z = p.z + p.tx * d; locate(x, z, s, lo); if (lo.dist < 8) continue;
    rocks.push({ x, y: bankY(x,z) - 0.2, z, ry: R() * 6.3, rx: (R() - 0.5) * 0.4, sx: 0.4 + Math.pow(R(), 2) * 1.8, s });
  }
  inst(rockG, propMaterial({ rock: true, rough: 0.6 }), rocks, scene);

  // fallen logs
  const logG = new THREE.CylinderGeometry(1, 0.85, 1, 10, 1); logG.rotateZ(Math.PI / 2);
  const logs = [];
  for (let k = 0; k < 90; k++) {
    const s = R() * LEN, side = R() < 0.5 ? -1 : 1, d = side * (10 + R() * 24), p = at(s);
    const x = p.x - p.tz * d, z = p.z + p.tx * d; locate(x, z, s, lo); if (lo.dist < 9.5) continue;
    const r = 0.18 + R() * 0.22;
    const ry = R() * 6.3, length = 3 + R() * 6, dx = Math.cos(ry)*length*0.5, dz = -Math.sin(ry)*length*0.5;
    const y0 = bankY(x-dx,z-dz), y1 = bankY(x+dx,z+dz);
    logs.push({ x, y: (y0+y1)*0.5 + r*0.5, z, ry, rz: Math.atan2(y1-y0,length), sx: length, sy: r, sz: r, s });
  }
  inst(logG, propMaterial({ map: tex.barkA, rep: [3, 1], color: 0xb0a090 }), logs, scene);

  const gates = eventProps();
  scene.add(...gates);
  track(gates,treeRange);

  // marker posts with orange reflectors
  const postG = new THREE.BoxGeometry(0.1, 1.0, 0.1); postG.translate(0, 0.5, 0);
  const refG = new THREE.BoxGeometry(0.11, 0.16, 0.11); refG.translate(0, 0.82, 0);
  const posts = [];
  for (let s = 5; s < LEN; s += 25) for (const side of [-1, 1]) {
    if (onBridge(s)) continue; const p = at(s), d = side * 5.7;
    const x = p.x - p.tz*d, z = p.z + p.tx*d;
    posts.push({ x, y: bankY(x,z) - 0.09, z, ry: -Math.atan2(p.tz, p.tx), sx: 1, s });
  }
  inst(postG, propMaterial({ color: 0xafafa4, rough: 0.5 }), posts, scene);
  inst(refG, propMaterial({ color: 0xd45514, retro: true, rough: 0.2 }), posts, scene);

  // chevron boards on the outside of tight bends
  const chevL = [], chevR = [];
  for (let s = 0; s < LEN; s++) {
    const k = T.k[s];
    if (Math.abs(k) < 1 / 75 || Math.abs(k) < Math.abs(T.k[(s + 1) % LEN]) || Math.abs(k) < Math.abs(T.k[(s - 1 + LEN) % LEN])) continue;
    for (const off of [-16, -8, 0, 8, 16]) {
      const ss = (s + off + LEN) % LEN, p = at(ss), d = -Math.sign(k) * 5.95;
      const x = p.x - p.tz * d, z = p.z + p.tx * d;
      const face = Math.atan2(-p.tx, -p.tz) + Math.sign(k) * 0.5; // face back towards approaching car
      const y = nearTimingPoint(ss) ? heightAt(ss,Math.sign(d)*5) + 0.34 : bankY(x,z) + 0.25;
      (k > 0 ? chevR : chevL).push({ x, y, z, ry: face, sx: 1, s: ss });
    }
  }
  const boardG = new THREE.PlaneGeometry(1.0, 0.75); boardG.translate(0, 1.05, 0);
  const stickG = new THREE.BoxGeometry(0.07, 2.1, 0.07); stickG.translate(0, 0, -0.04);
  inst(boardG, propMaterial({ map: chevronTexture(1), retro: true, rough: 0.3 }), chevR, scene);
  inst(boardG, propMaterial({ map: chevronTexture(-1), retro: true, rough: 0.3 }), chevL, scene);
  inst(stickG, propMaterial({ color: 0x404040 }), chevL.concat(chevR), scene);

  // timber bridge: posts, rails, beams + creek
  const [b0, b1] = T.bridge;
  const wood = propMaterial({ map: tex.barkA, rep: [1, 4], color: 0xcebc96, rough: 0.45 });
  const bp = [], rails = [];
  for (let s = b0 - 2; s <= b1 + 2; s += 2) for (const side of [-1, 1]) {
    const p = at(s), d = side * 4.95, y0 = heightAt(s,d);
    const x0 = p.x - p.tz*d, z0 = p.z + p.tx*d;
    bp.push({ x: x0, y: y0 - 0.21, z: z0, ry: -Math.atan2(p.tz, p.tx), sx: 0.2, sy: 1.55, sz: 0.2, s });
    if (s === b1 + 2) continue;
    // The deck is cambered. Fit the continuous sill and both rails to
    // adjacent footings, including at the two sloping approaches.
    const q = at(s + 2), x1 = q.x - q.tz*d, z1 = q.z + q.tx*d, y1 = heightAt(s+2,d);
    const span = Math.hypot(x1-x0,z1-z0);
    for (const [rise,h,w] of [[0.06,0.4,0.36],[0.65,0.125,0.11],[1.2,0.16,0.13]]) {
      rails.push({ x: (x0+x1)/2, y: (y0+y1)/2+rise, z: (z0+z1)/2,
        ry: -Math.atan2(z1-z0,x1-x0), rz: Math.atan2(y1-y0, span),
        sx: Math.hypot(span,y1-y0)+0.01, sy: h, sz: w, s });
    }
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

  return { sky, road, stats, updateVisibility };
}
