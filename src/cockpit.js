// OVERCAST — the rally car cockpit, sculpted: padded satin-black roll cage with gussets, flocked alcantara
// dash with carbon switch panel, deep-dish suede wheel with anatomical gloved hands and Nomex sleeves,
// machined sequential shifter + hydraulic handbrake, a co-driver reading spiral pace notes, thin wipers.
import * as THREE from 'three';
import { interiorMaterial as IM, paintMaterial, glassMaterial, sideGlassMaterial, GLASS } from './shaders.js';
import { sweep, roundedBox, lathe, blob, mesh, gloveHand, paceNoteTexture, helmetTexture, labelTexture } from './cockpit_geo.js';

const lerp = (a, b, t) => a + (b - a) * t;
export function glassPoint(u, v, o = new THREE.Vector3()) {
  const x = (u - 0.5) * lerp(1.46, 1.26, v);
  const y = lerp(0.878, 1.36, v);
  const z = lerp(-0.99, -0.22, v) - 0.07 * (1 - (2 * u - 1) ** 2) * (1 - 0.3 * v);
  return o.set(x, y, z);
}
const GN = new THREE.Vector3(0, 0.85, -0.53).normalize(); // outward glass normal (approx)

function gridGeometry(nu, nv, fn) {
  const pos = [], uv = [], idx = [], v3 = new THREE.Vector3();
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { fn(i / nu, j / nv, v3); pos.push(v3.x, v3.y, v3.z); uv.push(i / nu, j / nv); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0);
function between(m, a, b, keepScale = false) { // orient a unit-Y mesh from a to b
  const d = _a.subVectors(b, a), L = d.length();
  m.position.copy(a); m.quaternion.setFromUnitVectors(_y, d.normalize()); m.scale.set(1, L, 1);
}
// triangular welded gusset plate between two tubes meeting at p
function gusset(p, e1, e2, s, mat, parent) {
  const n = new THREE.Vector3().crossVectors(e1, e2).normalize().multiplyScalar(0.0016);
  const A = p.clone(), B = p.clone().addScaledVector(e1, s), C = p.clone().addScaledVector(e2, s);
  const P = [A, B, C].flatMap((q) => [q.clone().add(n), q.clone().sub(n)]);
  const tri = [0, 2, 4, 1, 5, 3, 0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5, 4, 5, 0, 0, 5, 1];
  const pos = []; for (const i of tri) pos.push(P[i].x, P[i].y, P[i].z);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  const m = new THREE.Mesh(g, mat); parent.add(m); return m;
}
// unit-length (along +Y) sleeve with fabric folds, bunching near the cuff
function sleeveGeometry(r0, r1, bunch = 1, seed = 0) {
  return sweep([[0, 0, 0], [0, 0.5, 0], [0, 1, 0]], { seg: 28, rad: 20, uRep: 1, vRep: 1,
    r: (t, a) => {
      const base = lerp(r0, r1, t) + 0.008 * Math.sin(Math.PI * Math.min(1, t * 1.2));
      const fold = 0.0032 * Math.sin(a * 2 + t * 11 + seed) * Math.sin(Math.PI * t) + 0.0022 * Math.sin(a * 3 - t * 17 + seed * 2);
      const ring = bunch * 0.0045 * Math.max(0, Math.sin(t * 70 + a * 0.6)) * Math.exp(-t * 7);
      const r = base + fold + ring; return [r, r * 0.9];
    } });
}
class Arc extends THREE.Curve {
  constructor(R, a0, a1, z = 0) { super(); this.R = R; this.a0 = a0; this.a1 = a1; this.z = z; }
  getPoint(t, o = new THREE.Vector3()) { const a = this.a0 + (this.a1 - this.a0) * t; return o.set(Math.cos(a) * this.R, Math.sin(a) * this.R, this.z); }
}
function helix(S, E, r, turns, n = 480) {
  const s = new THREE.Vector3(...S), e = new THREE.Vector3(...E), d = e.clone().sub(s), L = d.length(); d.normalize();
  const u = new THREE.Vector3(0, 1, 0).cross(d).normalize(), w = d.clone().cross(u);
  const pts = []; for (let i = 0; i <= n; i++) { const t = i / n, a = t * turns * Math.PI * 2, sag = Math.sin(Math.PI * t) * 0.06;
    pts.push(s.clone().addScaledVector(d, L * t).addScaledVector(u, Math.cos(a) * r).addScaledVector(w, Math.sin(a) * r).add(new THREE.Vector3(0, -sag, 0))); }
  return pts;
}

function mirrorTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, 64); bg.addColorStop(0, '#15181b'); bg.addColorStop(1, '#0b0c0d'); g.fillStyle = bg; g.fillRect(0, 0, 256, 64);
  const w = g.createLinearGradient(0, 8, 0, 44); w.addColorStop(0, '#8d979c'); w.addColorStop(0.55, '#5b6a63'); w.addColorStop(1, '#27302b');
  g.fillStyle = w; g.beginPath(); g.moveTo(40, 12); g.lineTo(216, 12); g.lineTo(206, 44); g.lineTo(50, 44); g.closePath(); g.fill();
  g.fillStyle = 'rgba(20,30,22,0.8)'; for (let i = 0; i < 14; i++) { const x = 46 + i * 12 + Math.random() * 6; g.fillRect(x, 24 + Math.random() * 6, 3 + Math.random() * 3, 20); }
  g.fillStyle = '#2b2d30'; g.fillRect(0, 46, 256, 3); g.fillRect(124, 12, 8, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export class Cockpit {
  constructor(tex) {
    this.interior = new THREE.Group(); this.exterior = new THREE.Group();
    const I = this.interior, E = this.exterior;
    const fab = (color, o = {}) => IM({ map: tex.nomA, nmap: tex.nomN, color, rough: 0.9, rep: [1.2, 1.2], ns: 1.3, sheen: 1.0, mapAmt: 0.5, ...o });
    const M = this.M = {
      dash: IM({ map: tex.alcA, nmap: tex.alcN, color: 0x3d3d41, rough: 0.96, rep: [5, 5], ns: 1.3, sheen: 1.1 }),
      suede: IM({ map: tex.alcA, nmap: tex.alcN, color: 0x222225, rough: 0.97, rep: [16, 1], ns: 1.5, sheen: 0.8 }),
      glove: IM({ map: tex.alcA, nmap: tex.alcN, color: 0xc9cdd2, rough: 0.8, rep: [3, 3], ns: 1.0, sheen: 0.9, mapAmt: 0.25 }),
      glovePad: IM({ map: tex.carA, color: 0x34363b, rough: 0.55, rep: [3, 3], mapAmt: 0.25, sheen: 0.3 }),
      gloveRed: IM({ color: 0xb3161b, rough: 0.6, sheen: 0.5 }),
      suit: fab(0x262a33),
      suitCo: fab(0x2c313c),
      suitRed: fab(0x9e1519, { mapAmt: 0.3 }),
      cage: IM({ color: 0x3a3d42, rough: 0.4, metal: 0.55 }),
      foam: IM({ map: tex.alcA, nmap: tex.alcN, color: 0x1f1f21, rough: 0.98, rep: [2, 6], ns: 2.6, sheen: 0.7 }),
      carbon: IM({ map: tex.carA, nmap: tex.carN, color: 0x303237, rough: 0.3, rep: [6, 6], ns: 0.8 }),
      carbonF: IM({ map: tex.carA, nmap: tex.carN, color: 0x303237, rough: 0.34, rep: [3, 3], ns: 0.8 }),
      alu: IM({ color: 0xaab0b6, rough: 0.24, metal: 1 }),
      anod: IM({ color: 0x2c2f34, rough: 0.33, metal: 0.85 }),
      anodRed: IM({ color: 0x8e1417, rough: 0.3, metal: 0.8 }),
      dark: IM({ color: 0x1b1c1e, rough: 0.6 }),
      rubber: IM({ color: 0x121213, rough: 0.82 }),
      leather: IM({ map: tex.alcA, nmap: tex.nomN, color: 0x1d1d1f, rough: 0.48, rep: [2, 2], ns: 1.2, mapAmt: 0.25 }),
      shell: IM({ color: 0x5b5e63, rough: 0.5, sheen: 0.3 }),
      red: IM({ color: 0xc0181c, rough: 0.45 }),
      white: IM({ color: 0xdadde0, rough: 0.5 }),
      visor: IM({ color: 0x06070a, rough: 0.04, metal: 0.3 }),
      mirror: IM({ color: 0x000000, rough: 0.05, emap: mirrorTexture() }),
      helmet: IM({ map: helmetTexture(), direct: true, color: 0xffffff, rough: 0.2 }),
      paper: IM({ map: paceNoteTexture(), direct: true, color: 0xffffff, rough: 0.92 }),
      pageEdge: IM({ color: 0xd9d4c4, rough: 0.95 }),
      cover: IM({ color: 0x4a1215, rough: 0.6, sheen: 0.4 }),
      strap: fab(0xa3161b, { mapAmt: 0.25, rep: [1, 10], ns: 0.5 }),
      strapB: fab(0x1c1d20, { mapAmt: 0.25, rep: [1, 10], ns: 0.5 }),
    };

    // ---------- windshield + side glass ----------
    this.glassMat = glassMaterial(null);
    const glass = new THREE.Mesh(gridGeometry(24, 12, (u, v, o) => glassPoint(u, v, o)), this.glassMat); glass.renderOrder = 1; I.add(glass);
    this.sideMat = sideGlassMaterial();
    for (const sx of [-1, 1]) {
      const sg = gridGeometry(4, 4, (u, v, o) => { const z = lerp(-0.86, 0.55, u), y = lerp(0.94, 1.36 - Math.max(0, -z - 0.25) * 0.55, v); o.set(sx * (0.8 - v * 0.06), y, z); });
      I.add(new THREE.Mesh(sg, this.sideMat));
    }

    // ---------- dashboard: swept flocked-alcantara shell ----------
    const prof = [[-1.0, 0.873], [-0.86, 0.871], [-0.72, 0.862], [-0.62, 0.848], [-0.555, 0.82], [-0.515, 0.76], [-0.505, 0.64], [-0.54, 0.47], [-0.6, 0.35]];
    const dash = gridGeometry(64, (prof.length - 1) * 2, (u, v, o) => {
      const x = lerp(-0.8, 0.8, u), k = v * (prof.length - 1), i = Math.min(prof.length - 2, Math.floor(k)), f = k - i;
      const s = f * f * (3 - 2 * f);
      let z = lerp(prof[i][0], prof[i + 1][0], s), y = lerp(prof[i][1], prof[i + 1][1], s);
      const wall = Math.min(1, Math.abs(x) / 0.8); y -= 0.05 * wall ** 6;
      z += 0.06 * Math.exp(-(((x - 0.2) / 0.25) ** 2)) * f * (i >= 4 ? 1 : 0);
      y += 0.004 * Math.sin(x * 40) * Math.exp(-(((v - 0.25) / 0.05) ** 2)); // stitched seam ridge
      o.set(x, y, z);
    });
    I.add(new THREE.Mesh(dash, M.dash));
    // instrument binnacle: sculpted hood
    const binn = new THREE.Mesh(sweep(new Arc(0.17, 0.08, Math.PI - 0.08), { seg: 40, rad: 12, up: [0, 0, 1], r: (t) => [0.085, 0.012 + 0.004 * Math.sin(Math.PI * t)] }), M.dash);
    binn.rotation.x = -0.1; binn.scale.set(1, 0.5, 1); binn.position.set(-0.36, 0.875, -0.62); I.add(binn);
    // gauge face (canvas: analogue tacho + LED gear + speed)
    this.gc = document.createElement('canvas'); this.gc.width = 512; this.gc.height = 176;
    this.gctx = this.gc.getContext('2d');
    this.gtex = new THREE.CanvasTexture(this.gc); this.gtex.colorSpace = THREE.SRGBColorSpace; this.gtex.anisotropy = 4;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.103), IM({ color: 0x050505, rough: 0.1, emap: this.gtex }));
    face.position.set(-0.36, 0.878, -0.555); face.rotation.x = -0.32; I.add(face);
    const bezel = mesh(roundedBox(0.335, 0.13, 0.022, 0.009), M.carbon, I, [-0.36, 0.874, -0.567], [-0.32, 0, 0]);
    // shift-light LEDs in a machined strip on the binnacle lip
    this.leds = [];
    const ledG = lathe([[0, 0.004], [0.0065, 0.003], [0.0075, 0.0], [0.0075, -0.003]], 16);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(ledG, IM({ color: 0x111111, rough: 0.15 }));
      m.position.set(-0.36 + (i - 4.5) * 0.022, 0.948, -0.547); m.rotation.x = Math.PI / 2 - 0.3; I.add(m); this.leds.push(m);
    }
    mesh(roundedBox(0.245, 0.02, 0.016, 0.006), M.anod, I, [-0.36, 0.946, -0.554], [-0.3, 0, 0]);
    // boost charge bar (centre dash pod)
    mesh(roundedBox(0.26, 0.05, 0.05, 0.012), M.carbon, I, [0.03, 0.89, -0.72], [-0.35, 0, 0]);
    this.boostLeds = [];
    const bG = roundedBox(0.0135, 0.021, 0.006, 0.002, 2);
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(bG, IM({ color: 0x0a0a0a, rough: 0.15 }));
      m.position.set(0.03 + (i - 5.5) * 0.018, 0.897, -0.696); m.rotation.x = -0.35; I.add(m); this.boostLeds.push(m);
    }
    const lc = document.createElement('canvas'); lc.width = 128; lc.height = 32; const lg = lc.getContext('2d');
    lg.fillStyle = '#000'; lg.fillRect(0, 0, 128, 32); lg.fillStyle = '#58c8ff'; lg.font = 'bold 22px sans-serif'; lg.textAlign = 'center'; lg.fillText('BOOST', 64, 24);
    const lt = new THREE.CanvasTexture(lc); lt.colorSpace = THREE.SRGBColorSpace;
    const lab = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.0175), IM({ color: 0x000000, emap: lt })); lab.position.set(0.03, 0.874, -0.69); lab.rotation.x = -0.35; I.add(lab);

    // ---------- carbon switch panel: metal toggles, guarded ignition, start button, status LEDs ----------
    const SP = new THREE.Group(); SP.position.set(0.13, 0.715, -0.525); SP.rotation.x = -0.25; I.add(SP);
    mesh(roundedBox(0.31, 0.15, 0.022, 0.008), M.carbonF, SP, [0, 0, -0.011]);
    const nut = new THREE.CylinderGeometry(0.0058, 0.0058, 0.004, 6); nut.rotateX(Math.PI / 2);
    const lev = new THREE.CylinderGeometry(0.0016, 0.0021, 0.018, 8); lev.translate(0, 0.009, 0);
    const tip = new THREE.SphereGeometry(0.0029, 10, 8);
    const names = ['WIPER', 'LIGHTS', 'FAN', 'FUEL', 'DEMIST', 'HORN', 'SPOTS', 'RAIN', 'PUMP', 'ANTILAG', 'MAP', 'PIT'];
    for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) {
      const x = -0.115 + i * 0.033, y = 0.03 - j * 0.058;
      mesh(nut, M.alu, SP, [x, y, 0.002]);
      const up = (i + j * 2) % 3 !== 0;
      const L = mesh(lev, M.alu, SP, [x, y, 0.004], [up ? 1.1 : 2.0, 0, 0]);
      const tp = mesh(tip, M.alu, L, [0, 0.019, 0]);
    }
    const labs = []; for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) labs.push([names[i + j * 6], 32 + i * 66, 22 + j * 116]);
    mesh(new THREE.PlaneGeometry(0.2, 0.077), IM({ color: 0x000000, emap: labelTexture(labs, 400, 154), transparent: false }), SP, [-0.0325, 0.006, 0.0005]);
    // guarded ignition: red flip cover over a toggle, a red push-button starter beside it
    mesh(roundedBox(0.026, 0.012, 0.01, 0.003), M.anod, SP, [0.115, 0.045, 0.004]);
    const cov = new THREE.Group(); cov.position.set(0.115, 0.051, 0.008); cov.rotation.x = -0.75; SP.add(cov);
    mesh(roundedBox(0.024, 0.04, 0.014, 0.004), M.red, cov, [0, -0.02, 0.004]);
    mesh(nut, M.alu, SP, [0.115, 0.022, 0.002]);
    mesh(lev, M.alu, SP, [0.115, 0.022, 0.004], [1.2, 0, 0]);
    mesh(lathe([[0.011, 0], [0.011, 0.006], [0.009, 0.007]], 24), M.alu, SP, [0.115, -0.035, 0.0], [Math.PI / 2, 0, 0]);
    mesh(lathe([[0.0085, 0], [0.0085, 0.006], [0.007, 0.009], [0.0, 0.0095]], 24), M.red, SP, [0.115, -0.035, 0.002], [Math.PI / 2, 0, 0]);
    this.statusLeds = [];
    const sl = new THREE.SphereGeometry(0.0032, 10, 8);
    [[0x00ff40, 0.09], [0xffa000, 0.075], [0x00ff40, 0.06]].forEach(([c, y], k) => {
      const m = mesh(sl, IM({ color: 0x111111, rough: 0.1, emissive: c }), SP, [0.142, y - 0.12, 0.003]);
      m.material.uniforms.uEmissive.value.multiplyScalar(k === 1 ? 1.2 : 0.8); this.statusLeds.push(m);
    });
    // coiled intercom cable from the dash to the co-driver's helmet jack
    I.add(new THREE.Mesh(sweep(helix([0.26, 0.69, -0.52], [0.31, 0.93, -0.12], 0.008, 42), { seg: 700, rad: 5, r: 0.0019, vRep: 30 }), M.rubber));

    // ---------- roll cage: satin charcoal tube, SFI foam padding, gussets ----------
    const tube = (pts, r, mat, seg = 48) => { const m = new THREE.Mesh(sweep(pts, { seg, rad: 16, r, vRep: 4 }), mat); I.add(m); return m; };
    const pad = (pts, mat = M.foam) => tube(pts, (t, a) => 0.035 + 0.0016 * Math.exp(-((a - Math.PI) ** 2) / 0.015) + 0.0008 * Math.sin(t * 60), mat, 40);
    for (const sx of [-1, 1]) {
      const hoop = [[sx * 0.7, 0.62, -0.98], [sx * 0.69, 0.9, -0.88], [sx * 0.66, 1.12, -0.6], [sx * 0.6, 1.33, -0.26], [sx * 0.585, 1.385, 0.1], [sx * 0.58, 1.39, 0.9]];
      tube(hoop, 0.021, M.cage);
      pad([[sx * 0.665, 1.1, -0.63], [sx * 0.63, 1.24, -0.43], [sx * 0.6, 1.33, -0.26], [sx * 0.587, 1.383, 0.05], [sx * 0.582, 1.389, 0.45]]);
      tube([[sx * 0.74, 0.45, -0.9], [sx * 0.75, 0.62, -0.2], [sx * 0.74, 0.78, 0.6]], 0.02, M.cage, 24);
      tube([[sx * 0.73, 0.82, -0.86], [sx * 0.74, 0.58, -0.1], [sx * 0.73, 0.42, 0.6]], 0.02, M.cage, 24);
      pad([[sx * 0.745, 0.6, -0.45], [sx * 0.75, 0.66, 0.05], [sx * 0.745, 0.74, 0.45]]);
      const J = new THREE.Vector3(sx * 0.6, 1.355, -0.27);
      gusset(J, new THREE.Vector3(-sx, 0, 0), new THREE.Vector3(sx * 0.06, -0.21, -0.34).normalize(), 0.085, M.cage, I);
      const D = new THREE.Vector3(sx * 0.7, 0.66, -0.85);
      gusset(D, new THREE.Vector3(-sx, 0.02, 0).normalize(), new THREE.Vector3(-sx * 0.01, 0.24, 0.1).normalize(), 0.07, M.cage, I);
      // weld beads
      mesh(new THREE.TorusGeometry(0.023, 0.0035, 6, 20), M.cage, I, [J.x, J.y, J.z], [0, Math.PI / 2, 0]);
    }
    tube([[-0.6, 1.355, -0.27], [0, 1.37, -0.27], [0.6, 1.355, -0.27]], 0.02, M.cage, 24);
    pad([[-0.42, 1.362, -0.27], [0, 1.372, -0.27], [0.42, 1.362, -0.27]]);
    tube([[-0.585, 1.39, 0.2], [0.585, 1.39, 0.85]], 0.019, M.cage, 12);
    tube([[-0.7, 0.66, -0.85], [0, 0.69, -0.86], [0.7, 0.66, -0.85]], 0.024, M.cage, 24);

    // ---------- painted shell: A-pillars, header, roof skin, door cards ----------
    for (const sx of [-1, 1]) {
      const ap = gridGeometry(3, 16, (u, v, o) => { glassPoint(sx < 0 ? 0 : 1, v, o); const c = Math.sin(u * Math.PI) * 0.012; o.x += sx * (u * 0.085 - 0.006 + c * 0.3); o.z += u * 0.11 + c; o.y -= 0.004; });
      I.add(new THREE.Mesh(ap, M.shell));
      const door = gridGeometry(8, 8, (u, v, o) => o.set(sx * (0.79 - 0.03 * Math.sin(v * Math.PI)), lerp(0.36, 0.95, v), lerp(-0.92, 0.7, u)));
      I.add(new THREE.Mesh(door, IM({ map: tex.carA, nmap: tex.carN, color: 0x2a2c30, rough: 0.35, rep: [12, 5], ns: 0.7 })));
      // door pull strap
      I.add(new THREE.Mesh(sweep([[sx * 0.775, 0.8, -0.35], [sx * 0.74, 0.7, -0.2], [sx * 0.775, 0.8, -0.05]], { seg: 16, rad: 8, up: [1, 0, 0], r: [0.002, 0.012] }), M.strap));
    }
    const header = gridGeometry(16, 3, (u, v, o) => { glassPoint(u, 1, o); o.z += v * 0.13; o.y += v * 0.035 + 0.004; });
    I.add(new THREE.Mesh(header, M.shell));
    const roof = gridGeometry(8, 8, (u, v, o) => o.set(lerp(-0.78, 0.78, u), 1.4 + 0.03 * Math.sin(u * Math.PI) + v * 0.02 - 0.006 * Math.sin(u * 18) * (1 - v), lerp(-0.13, 1.1, v)));
    I.add(new THREE.Mesh(roof, M.shell));
    // rear-view mirror: housing, glass, stem
    const mir = new THREE.Group(); mir.position.set(0.0, 1.285, -0.335); mir.rotation.set(-0.12, 0.1, 0); I.add(mir);
    mesh(roundedBox(0.255, 0.07, 0.03, 0.013), M.dark, mir, [0, 0, -0.006]);
    mesh(new THREE.PlaneGeometry(0.236, 0.052), M.mirror, mir, [0, 0, 0.0095]);
    I.add(new THREE.Mesh(sweep([[0, 1.4, -0.27], [0, 1.36, -0.3], [0.0, 1.322, -0.34]], { seg: 10, rad: 10, r: 0.0065 }), M.anod));

    // ---------- deep-dish suede wheel ----------
    this.wheel = new THREE.Group(); this.wheel.position.set(-0.36, 0.835, -0.24); this.wheel.rotation.x = -0.42; I.add(this.wheel);
    mesh(lathe([[0.034, -0.36], [0.034, -0.16], [0.04, -0.15], [0.04, -0.11], [0.03, -0.1]], 24), M.dark, this.wheel, [0, 0, 0], [Math.PI / 2, 0, 0]);
    // knurled quick-release boss
    const qr = []; for (let i = 0; i <= 16; i++) qr.push([0.028 + 0.0012 * (i % 2), -0.1 + i * 0.0025]);
    mesh(lathe(qr, 32), M.alu, this.wheel, [0, 0, 0], [Math.PI / 2, 0, 0]);
    this.spin = new THREE.Group(); this.wheel.add(this.spin);
    const RW = 0.175;
    const grips = (t) => { const a = t * Math.PI * 2; const g = Math.exp(-(((Math.cos(a) - 1) ** 2 + Math.sin(a) ** 2) / 0.25)) + Math.exp(-(((Math.cos(a) + 1) ** 2 + Math.sin(a) ** 2) / 0.25)); return g; };
    this.spin.add(new THREE.Mesh(sweep(new Arc(RW, 0, Math.PI * 2), { seg: 160, rad: 18, up: [0, 0, 1], uRep: 1, vRep: 6,
      r: (t) => { const g = grips(t); return [0.0205 + 0.0035 * g, 0.0165 + 0.0025 * g]; } }), M.suede));
    this.spin.add(new THREE.Mesh(sweep(new Arc(RW, Math.PI / 2 - 0.07, Math.PI / 2 + 0.07), { seg: 12, rad: 18, up: [0, 0, 1], r: [0.0213, 0.0173] }), IM({ map: tex.alcA, color: 0xb3161b, rough: 0.55, rep: [6, 1], mapAmt: 0.4 })));
    // anodised three-spoke centre with lightening slots, dish towards the column
    for (const a of [-Math.PI / 2, -0.12, Math.PI + 0.12]) {
      const c = Math.cos(a), s = Math.sin(a);
      this.spin.add(new THREE.Mesh(sweep([[c * 0.035, s * 0.035, -0.066], [c * 0.09, s * 0.09, -0.05], [c * (RW - 0.012), s * (RW - 0.012), -0.008]], { seg: 16, rad: 12, up: [0, 0, 1], r: (t) => [0.0042, 0.019 - 0.005 * t] }), M.anod));
    }
    mesh(lathe([[0.046, 0], [0.046, 0.01], [0.042, 0.016], [0.0, 0.018]], 40), M.rubber, this.spin, [0, 0, -0.075], [Math.PI / 2, 0, 0]);
    const hexG = new THREE.CylinderGeometry(0.0045, 0.0045, 0.005, 6); hexG.rotateX(Math.PI / 2);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + 0.3; mesh(hexG, M.alu, this.spin, [Math.cos(a) * 0.037, Math.sin(a) * 0.037, -0.054]); }
    mesh(lathe([[0.024, 0], [0.024, 0.006], [0.02, 0.01], [0.0, 0.011]], 32), M.rubber, this.spin, [0, 0, -0.056], [Math.PI / 2, 0, 0]);
    mesh(lathe([[0.012, 0], [0.012, 0.004], [0.0, 0.0045]], 24), M.red, this.spin, [0, 0, -0.045], [Math.PI / 2, 0, 0]);
    // gloved hands on the rim (they slide back towards 9-and-3 at full lock)
    this.grip = new THREE.Group(); this.wheel.add(this.grip);
    this.hands = [-1, 1].map((side) => {
      const phi = side < 0 ? Math.PI - 0.1 : 0.1;
      const h = new THREE.Group(); h.position.set(Math.cos(phi) * RW, Math.sin(phi) * RW, 0); h.rotation.z = phi; this.grip.add(h);
      const hand = gloveHand(M, { iy: side < 0 ? -1 : 1, R0: 0.031 }); h.add(hand);
      const wrist = new THREE.Object3D(); wrist.position.copy(hand.userData.wrist); h.add(wrist);
      return { h, wrist };
    });
    // Nomex sleeves: forearm + upper arm re-solved every frame from wrist to elbow to shoulder
    const fa = sleeveGeometry(0.041, 0.05, 1, 0.3), ua = sleeveGeometry(0.052, 0.058, 0.3, 1.7);
    const band = sweep([[0, 0.05, 0], [0, 0.075, 0]], { seg: 2, rad: 20, r: 0.05 });
    this.arms = [-1, 1].map((side) => {
      const f = new THREE.Mesh(fa, M.suit), u = new THREE.Mesh(ua, M.suit), b = new THREE.Mesh(band, M.suitRed), e = new THREE.Mesh(blob(0.054, 0.054, 0.054, 20, 14), M.suit);
      I.add(f); I.add(u); f.add(b); I.add(e);
      return { f, u, e, elbow: new THREE.Vector3(side < 0 ? -0.68 : 0.1, 0.56, 0.28), shoulder: new THREE.Vector3(side < 0 ? -0.56 : -0.12, 1.0, 0.45) };
    });

    // ---------- sequential shifter: machined base, bent lever, ergonomic knob, stitched leather boot ----------
    mesh(roundedBox(0.26, 0.24, 0.92, 0.035), M.carbon, I, [-0.04, 0.42, -0.1]);
    this.shifter = new THREE.Group(); this.shifter.position.set(-0.07, 0.6, -0.36); I.add(this.shifter);
    mesh(roundedBox(0.075, 0.03, 0.12, 0.008), M.alu, I, [-0.07, 0.548, -0.36]);
    for (const dx of [-0.028, 0.028]) for (const dz of [-0.048, 0.048]) mesh(hexG, M.anod, I, [-0.07 + dx, 0.565, -0.36 + dz], [Math.PI / 2, 0, 0]);
    this.shifter.add(new THREE.Mesh(sweep([[0, -0.03, 0], [0, 0.16, 0.01], [-0.01, 0.3, 0.06]], { seg: 20, rad: 12, r: (t) => 0.0095 - 0.002 * t }), M.alu));
    const knob = mesh(lathe([[0.0, 0], [0.011, 0.004], [0.017, 0.02], [0.021, 0.05], [0.022, 0.075], [0.019, 0.095], [0.011, 0.104], [0.0, 0.106]], 32), M.leather, this.shifter, [-0.01, 0.29, 0.058], [0.35, 0, 0]);
    mesh(lathe([[0.0175, 0], [0.0182, 0.004], [0.0182, 0.01], [0.0175, 0.014]], 32), M.anodRed, knob, [0, 0.012, 0]);
    const bootP = []; for (let i = 0; i <= 18; i++) { const y = i / 18 * 0.09; bootP.push([lerp(0.05, 0.013, Math.pow(i / 18, 0.8)) + 0.0045 * Math.sin(i * 1.9) * (1 - i / 18), y]); }
    mesh(lathe(bootP, 28), M.leather, I, [-0.07, 0.56, -0.36]);
    this.shifter.rotation.x = 0.35;
    // ---------- hydraulic handbrake: master cylinder, flat alloy lever, knurled anodised grip ----------
    mesh(lathe([[0.019, -0.07], [0.021, -0.065], [0.021, 0.06], [0.017, 0.07]], 24), M.alu, I, [-0.03, 0.55, -0.06], [Math.PI / 2, 0, 0]);
    mesh(lathe([[0.016, 0], [0.016, 0.035], [0.012, 0.042], [0.0, 0.043]], 20), IM({ color: 0x3a3226, rough: 0.2, metal: 0.1 }), I, [-0.03, 0.57, 0.02]);
    for (const zz of [-0.1, -0.02]) mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.02, 8), M.anod, I, [-0.03, 0.545, zz], [0, 0, Math.PI / 2]);
    this.hbLever = new THREE.Group(); this.hbLever.position.set(-0.03, 0.55, -0.1); I.add(this.hbLever);
    this.hbLever.add(new THREE.Mesh(sweep([[0, 0, 0], [0, 0.18, 0.015], [0, 0.33, 0.04]], { seg: 16, rad: 12, up: [1, 0, 0], r: [0.0055, 0.012] }), M.alu));
    const kn = []; for (let i = 0; i <= 40; i++) { const y = i / 40 * 0.12; kn.push([0.0165 + (i > 3 && i < 37 ? 0.0011 * (i % 2) : -0.001), y]); }
    kn.unshift([0.0, 0]); kn.push([0.0, 0.122]);
    const hg = mesh(lathe(kn, 28), M.anod, this.hbLever, [0, 0.33, 0.04], [0.08, 0, 0]);
    mesh(lathe([[0.0172, 0], [0.0175, 0.012], [0.012, 0.018], [0.0, 0.019]], 28), M.anodRed, hg, [0, 0.12, 0]);
    const hbBoot = []; for (let i = 0; i <= 14; i++) hbBoot.push([lerp(0.04, 0.012, i / 14) + 0.003 * Math.sin(i * 2.3) * (1 - i / 14), i / 14 * 0.07]);
    mesh(lathe(hbBoot, 24), M.leather, I, [-0.03, 0.54, -0.1]);
    this.hbLever.rotation.x = 0.15;

    // ---------- floor, firewall, driver's legs ----------
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.4), IM({ map: tex.carA, nmap: tex.carN, color: 0x1e1f22, rough: 0.6, rep: [10, 14] }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0.2, -0.1); I.add(floor);
    mesh(new THREE.PlaneGeometry(1.6, 0.5), M.dark, I, [0, 0.38, -1.02], [-0.6, 0, 0]);
    for (const lx of [-0.46, -0.27]) {
      const hip = [lx, 0.45, 0.42], knee = [lx + 0.02, 0.585, -0.02], ank = [lx + 0.03, 0.3, -0.56];
      I.add(new THREE.Mesh(sweep([hip, [lx + 0.012, 0.53, 0.2], knee], { seg: 16, rad: 18, r: (t, a) => { const r = 0.078 - 0.018 * t + 0.003 * Math.sin(a * 3 + t * 9); return [r, r * 0.92]; }, roundEnd: true }), M.suit));
      I.add(new THREE.Mesh(sweep([knee, [lx + 0.025, 0.45, -0.3], ank], { seg: 16, rad: 18, r: (t, a) => 0.058 - 0.014 * t + 0.0025 * Math.sin(a * 2 + t * 13) }), M.suit));
      mesh(roundedBox(0.1, 0.1, 0.27, 0.035), M.rubber, I, [lx + 0.03, 0.27, -0.67], [0.5, 0, 0]);
    }

    // ---------- co-driver, leaning into the pace notes ----------
    this.codriver = new THREE.Group(); I.add(this.codriver);
    const C = this.codriver;
    // bucket seat shell
    for (const sx of [-1, 1]) {
      mesh(roundedBox(0.52, 0.8, 0.09, 0.04), IM({ map: tex.alcA, nmap: tex.alcN, color: 0x232326, rough: 0.95, rep: [3, 4], sheen: 0.8 }), I, [sx * 0.36, 0.8, 0.66], [-0.18, 0, 0]);
      for (const bx of [-1, 1]) mesh(roundedBox(0.07, 0.62, 0.2, 0.03), M.dark, I, [sx * 0.36 + bx * 0.25, 0.75, 0.56], [-0.18, 0, 0]);
    }
    // torso + shoulders in Nomex
    C.add(new THREE.Mesh(sweep([[0.36, 0.46, 0.44], [0.365, 0.7, 0.24], [0.37, 0.88, 0.05]], { seg: 18, rad: 24, up: [1, 0, 0], r: (t, a) => { const w = 0.165 + 0.02 * Math.sin(Math.PI * t), d = 0.105 + 0.012 * t; const f = 1 + 0.025 * Math.sin(a * 4 + t * 7); return [w * f, d * f]; }, roundEnd: true, capK: 0.6 }), M.suitCo));
    const shL = [0.215, 0.885, 0.06], shR = [0.53, 0.885, 0.06];
    for (const s of [shL, shR]) mesh(blob(0.068, 0.062, 0.07, 20, 14), M.suitCo, C, s);
    // HANS collar + prongs
    C.add(new THREE.Mesh(sweep([[0.275, 0.94, -0.03], [0.29, 0.975, 0.08], [0.37, 0.995, 0.13], [0.45, 0.975, 0.08], [0.465, 0.94, -0.03]], { seg: 30, rad: 12, up: [0, 1, 0], r: [0.028, 0.011], roundEnd: true, roundStart: true }), M.carbonF));
    for (const px of [0.28, 0.46]) C.add(new THREE.Mesh(sweep([[px, 0.945, -0.03], [px + (px < 0.36 ? 0.01 : -0.01), 0.9, -0.075], [px + (px < 0.36 ? 0.02 : -0.02), 0.82, -0.085]], { seg: 10, rad: 10, up: [0, 0, 1], r: [0.009, 0.026], roundEnd: true }), M.carbonF));
    // 6-point harness: shoulder straps over the HANS, lap belts, cam-lock buckle
    for (const sx of [0.3, 0.44]) {
      C.add(new THREE.Mesh(sweep([[sx, 1.1, 0.42], [sx, 1.0, 0.13], [sx, 0.955, 0.0], [sx + (sx < 0.36 ? 0.012 : -0.012), 0.86, -0.075], [sx + (sx < 0.36 ? 0.04 : -0.04), 0.66, -0.03]], { seg: 30, rad: 8, up: [0, 0, -1], r: [0.0035, 0.037] }), M.strap));
    }
    for (const sx of [0.2, 0.52]) C.add(new THREE.Mesh(sweep([[sx, 0.48, 0.25], [sx + (sx < 0.36 ? 0.06 : -0.06), 0.57, 0.08], [0.36 + (sx < 0.36 ? -0.03 : 0.03), 0.62, 0.0]], { seg: 14, rad: 8, up: [0, 0, -1], r: [0.0035, 0.037] }), M.strapB));
    mesh(lathe([[0.0, 0], [0.04, 0.0], [0.042, 0.006], [0.038, 0.014], [0.0, 0.015]], 32), M.alu, C, [0.36, 0.635, -0.005], [-Math.PI / 2 + 0.4, 0, 0]);
    // helmet: glossy livery shell, sun peak, visor strip, ear cups, boom mic
    this.helmet = new THREE.Group(); this.helmet.position.set(0.36, 1.03, -0.06); this.helmet.rotation.set(-0.5, 0.12, 0.04, 'YXZ'); C.add(this.helmet);
    const shellG = blob(0.128, 0.132, 0.145, 40, 28, (v) => { if (v.y < -0.35) v.y = -0.35 - (v.y + 0.35) * 0.3; if (v.z < -0.55 && v.y < 0.25 && v.y > -0.4) v.z = -0.55 + (v.z + 0.55) * 0.25; });
    mesh(shellG, M.helmet, this.helmet, [0, 0, 0]);
    mesh(blob(0.085, 0.07, 0.03, 20, 12), IM({ color: 0x0b0b0c, rough: 0.9 }), this.helmet, [0, -0.03, -0.128]);
    const peak = new THREE.Mesh(sweep(new Arc(0.134, Math.PI * 1.15, Math.PI * 1.85, 0), { seg: 28, rad: 10, up: [0, 0, 1], r: (t) => [0.0028, 0.012 + 0.03 * Math.sin(Math.PI * t)] }), M.white);
    peak.rotation.x = Math.PI / 2; peak.position.y = 0.06; peak.scale.set(1, 1.12, 1); this.helmet.add(peak);
    const visorStrip = new THREE.Mesh(sweep(new Arc(0.142, Math.PI * 1.25, Math.PI * 1.75, 0), { seg: 24, rad: 10, up: [0, 0, 1], r: [0.016, 0.003] }), M.visor);
    visorStrip.rotation.x = Math.PI / 2; visorStrip.position.y = 0.022; visorStrip.scale.set(1, 1.04, 1); this.helmet.add(visorStrip);
    for (const ex of [-1, 1]) {
      mesh(lathe([[0.0, 0], [0.026, 0.0], [0.028, 0.006], [0.024, 0.012], [0.0, 0.013]], 28), M.dark, this.helmet, [ex * 0.122, -0.03, 0.0], [0, 0, -ex * Math.PI / 2]);
      mesh(new THREE.TorusGeometry(0.027, 0.002, 6, 28), M.anod, this.helmet, [ex * 0.125, -0.03, 0.0], [0, Math.PI / 2, 0]);
    }
    this.helmet.add(new THREE.Mesh(sweep([[-0.135, -0.05, -0.02], [-0.12, -0.1, -0.1], [-0.06, -0.12, -0.15], [-0.02, -0.11, -0.16]], { seg: 20, rad: 8, r: 0.0032 }), M.anod));
    mesh(blob(0.012, 0.011, 0.014, 12, 10), M.rubber, this.helmet, [-0.015, -0.11, -0.165]);
    // spiral-bound pace notes held at a natural reading angle
    const NB = new THREE.Group(); NB.position.set(0.335, 0.84, -0.37); NB.rotation.set(-0.72, 0.1, 0.06, 'YXZ'); C.add(NB);
    mesh(roundedBox(0.214, 0.154, 0.012, 0.003), M.pageEdge, NB, [0, 0, 0]);
    mesh(roundedBox(0.222, 0.16, 0.004, 0.002), M.cover, NB, [0, -0.001, -0.008]);
    mesh(new THREE.PlaneGeometry(0.206, 0.146), M.paper, NB, [0, -0.002, 0.0063]);
    const ringG = new THREE.TorusGeometry(0.0065, 0.0011, 6, 16, Math.PI * 1.6); ringG.rotateY(Math.PI / 2);
    for (let i = 0; i < 15; i++) mesh(ringG, M.alu, NB, [-0.098 + i * 0.014, 0.077, 0.0], [0.6, 0, 0]);
    const lh = gloveHand(M, { iy: -1, R0: 0.016, angs: [52, 22, -28, -84, -118], rads: [0.034, 0.021, 0.016, 0.016, 0.015],
      thumb: [[0.06, -0.02, 0.045], [0.03, -0.03, 0.028], [-0.005, -0.032, 0.017], [-0.034, -0.028, 0.0145]] });
    lh.position.set(-0.105, -0.015, 0); lh.rotation.z = Math.PI; NB.add(lh);
    const rh = gloveHand(M, { iy: 1, R0: 0.016, angs: [52, 22, -28, -84, -118], rads: [0.034, 0.021, 0.016, 0.016, 0.015],
      thumb: [[0.06, 0.02, 0.045], [0.03, 0.03, 0.028], [-0.005, 0.032, 0.017], [-0.034, 0.028, 0.0145]] });
    rh.position.set(0.105, -0.025, 0); NB.add(rh);
    C.updateMatrixWorld(true);
    const coF = sleeveGeometry(0.039, 0.048, 1, 2.1), coU = sleeveGeometry(0.05, 0.056, 0.3, 0.9);
    [[lh, shL, [0.2, 0.7, -0.14]], [rh, shR, [0.53, 0.7, -0.16]]].forEach(([h, sh, el]) => {
      const w = h.localToWorld(h.userData.wrist.clone()); C.worldToLocal(w);
      const e = new THREE.Vector3(...el), s = new THREE.Vector3(...sh);
      const f = new THREE.Mesh(coF, M.suitCo); between(f, w, e); C.add(f);
      const u = new THREE.Mesh(coU, M.suitCo); between(u, e, s); C.add(u);
      mesh(blob(0.051, 0.051, 0.051, 18, 12), M.suitCo, C, el);
    });
    for (const lx of [0.27, 0.45]) {
      C.add(new THREE.Mesh(sweep([[lx, 0.45, 0.4], [lx + 0.005, 0.53, 0.12], [lx + 0.01, 0.57, -0.12]], { seg: 14, rad: 16, r: 0.075, roundEnd: true }), M.suitCo));
      C.add(new THREE.Mesh(sweep([[lx + 0.01, 0.57, -0.12], [lx + 0.015, 0.42, -0.38], [lx + 0.02, 0.28, -0.6]], { seg: 14, rad: 16, r: 0.055 }), M.suitCo));
    }

    // ---------- exterior: rally hood with scoop, cowl, thin wipers ----------
    const hood = gridGeometry(32, 18, (u, v, o) => {
      const x = lerp(-0.9, 0.9, u), z = lerp(-1.0, -2.1, v);
      let y = 0.875 - 0.085 * v - 0.05 * v * v + 0.03 * (1 - (x / 0.9) ** 2);
      y -= 0.1 * Math.max(0, Math.abs(x) - 0.72) / 0.18;
      const sc = Math.exp(-((x / 0.2) ** 4)) * Math.exp(-(((z + 1.45) / 0.22) ** 4)); y += 0.05 * sc;
      o.set(x, y, z);
    });
    E.add(new THREE.Mesh(hood, paintMaterial({ base: 0x15191e, stripe: 0xd8551c })));
    const scoopMouth = new THREE.Mesh(roundedBox(0.34, 0.035, 0.02, 0.008), IM({ color: 0x050505, rough: 0.9 }));
    scoopMouth.position.set(0, 0.9, -1.665); E.add(scoopMouth);
    const cowl = gridGeometry(10, 1, (u, v, o) => { glassPoint(u, 0, o); o.z -= v * 0.06; o.y -= 0.01 + v * 0.002; });
    E.add(new THREE.Mesh(cowl, IM({ color: 0x0c0d0e, rough: 0.6, side: THREE.DoubleSide })));
    // wiper = slim triangular arm + low rubber blade, rebuilt each frame along its sweep angle
    const wMat = IM({ color: 0x141517, rough: 0.45, side: THREE.DoubleSide });
    this.wipers = [0, 1].map(() => {
      const g = new THREE.BufferGeometry(), N = 14;
      g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(N * 3 * 2 * 3), 3));
      const idx = []; for (let s = 0; s < 2; s++) for (let i = 0; i < N - 1; i++) { const a = s * N * 3 + i * 3, b = a + 3; idx.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2); }
      g.setIndex(idx);
      const m = new THREE.Mesh(g, wMat); m.frustumCulled = false; E.add(m); return m;
    });
    this.prevGear = 1; this.shiftAnim = 0; this.gaugeT = 0; this.lastG = '';
    this._v = new THREE.Vector3(); this._w = new THREE.Vector3(); this._u = new THREE.Vector3();
  }

  drawGauges(car) {
    const g = this.gctx, W = 512, H = 176;
    const rpm = car.rpm, gear = car.gear === 0 ? 'R' : String(car.gear), kmh = Math.round(Math.abs(car.u) * 3.6);
    const key = Math.round(rpm / 40) + gear + kmh;
    if (key === this.lastG) return; this.lastG = key;
    g.fillStyle = '#020203'; g.fillRect(0, 0, W, H);
    // analogue tacho
    const cx = 120, cy = 100, R = 78, a0 = Math.PI * 0.8, a1 = Math.PI * 2.2;
    g.lineWidth = 3;
    for (let i = 0; i <= 90; i++) {
      const v = i / 10, a = a0 + (a1 - a0) * (v / 9), big = i % 10 === 0, mid = i % 5 === 0;
      g.strokeStyle = v >= 7.5 ? '#ff3020' : '#d8dde0'; g.lineWidth = big ? 4 : 1.5;
      const r0 = R - (big ? 14 : mid ? 9 : 5);
      g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.stroke();
      if (big) { g.fillStyle = v >= 8 ? '#ff4030' : '#e8ecef'; g.font = 'bold 15px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(v), cx + Math.cos(a) * (R - 26), cy + Math.sin(a) * (R - 26)); }
    }
    g.strokeStyle = '#ff3020'; g.lineWidth = 5; g.beginPath(); g.arc(cx, cy, R + 4, a0 + (a1 - a0) * (7.5 / 9), a1); g.stroke();
    const na = a0 + (a1 - a0) * Math.min(1, rpm / 9000);
    g.shadowColor = '#ff7a20'; g.shadowBlur = 12; g.strokeStyle = '#ff8a2a'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(cx - Math.cos(na) * 12, cy - Math.sin(na) * 12); g.lineTo(cx + Math.cos(na) * (R - 4), cy + Math.sin(na) * (R - 4)); g.stroke();
    g.shadowBlur = 0; g.fillStyle = '#222'; g.beginPath(); g.arc(cx, cy, 9, 0, 7); g.fill();
    g.fillStyle = '#7d8790'; g.font = '11px sans-serif'; g.fillText('x1000 rpm', cx, cy + 34);
    // LED gear indicator
    g.fillStyle = '#100604'; g.fillRect(250, 18, 110, 140);
    g.shadowColor = '#ff5a10'; g.shadowBlur = 18; g.fillStyle = gear === 'R' ? '#ff2a2a' : '#ffae2a';
    g.font = 'bold 120px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(gear, 305, 92);
    g.shadowBlur = 0;
    // digital speed
    g.fillStyle = '#9ff0ff'; g.shadowColor = '#40d0ff'; g.shadowBlur = 10; g.font = 'bold 54px monospace'; g.textAlign = 'right'; g.fillText(String(kmh).padStart(3, ' '), 496, 80);
    g.shadowBlur = 0; g.fillStyle = '#6a8a90'; g.font = 'bold 15px sans-serif'; g.fillText('km/h', 496, 122);
    g.fillStyle = '#3a4a50'; g.fillRect(380, 140, 116, 3);
    this.gtex.needsUpdate = true;
  }

  update(dt, car, rain, time) {
    const kick = (car.bumpV || 0) * 0.15 + (car.wallHit || 0) * Math.sin(time * 60) * 0.12;
    const target = -Math.max(-1.7, Math.min(1.7, car.steer * 4.2)) + kick;
    this.spin.rotation.z += (target - this.spin.rotation.z) * Math.min(1, dt * 30);
    this.grip.rotation.z = Math.max(-0.75, Math.min(0.75, this.spin.rotation.z));
    // arms: wrist -> elbow -> shoulder
    this.interior.updateMatrixWorld(true);
    for (let i = 0; i < 2; i++) {
      const A = this.arms[i], wp = this.hands[i].wrist.getWorldPosition(this._v);
      this.interior.worldToLocal(wp);
      const el = this._w.copy(A.elbow); el.x += (wp.x - (i ? -0.19 : -0.53)) * 0.5; el.y += (wp.y - 0.84) * 0.6;
      between(A.f, wp, el);
      const elc = this._u.copy(el);
      A.e.position.copy(elc);
      between(A.u, elc, A.shoulder);
    }
    if (car.gear !== this.prevGear) { this.shiftAnim = car.gear > this.prevGear ? 1 : -1; this.prevGear = car.gear; }
    this.shiftAnim *= Math.exp(-dt * 9);
    this.shifter.rotation.x = 0.35 + this.shiftAnim * 0.3;
    this.hbLever.rotation.x = 0.15 + (car.hb || 0) * 0.55;
    this.gaugeT += dt; if (this.gaugeT > 1 / 30) { this.gaugeT = 0; this.drawGauges(car); }
    const rpm = car.rpm, flash = rpm > 7450 && Math.floor(time * 12) % 2 === 0;
    this.leds.forEach((m, i) => {
      const on = rpm > 5300 + i * 230;
      const c = flash ? [0.2, 0.5, 4] : i < 4 ? [0.2, 3.2, 0.4] : i < 7 ? [3.2, 2.2, 0.2] : [4, 0.25, 0.15];
      m.material.uniforms.uEmissive.value.setRGB(...(on || flash ? c : [0.01, 0.01, 0.01]));
    });
    const lit = Math.round((car.boost || 0) * 12), pulse = car.boosting ? 0.6 + 0.4 * Math.sin(time * 30) : 1;
    this.boostLeds.forEach((m, i) => m.material.uniforms.uEmissive.value.setRGB(...(i < lit ? [0.25 * pulse, 1.6 * pulse, 3.4 * pulse] : [0.01, 0.012, 0.015])));
    this.codriver.position.y = (car.bump || 0) * 0.8 + Math.sin(time * 1.3) * 0.003;
    this.codriver.position.x = -(car.ay || 0) * 0.004;
    this.helmet.rotation.z = 0.04 + (car.ay || 0) * 0.012;
    // wipers: three-row prism strips (arm raised, blade low on the glass)
    const P = [GLASS.P1, GLASS.P2], L = [GLASS.L1, GLASS.L2], v = this._v;
    for (let w = 0; w < 2; w++) {
      const a = rain.wAng[w], arr = this.wipers[w].geometry.attributes.position.array, N = 14;
      let o = 0;
      const put = (gx, gy, off) => { glassPoint(gx / GLASS.W + 0.5, gy / GLASS.H, v); v.addScaledVector(GN, off); arr[o++] = v.x; arr[o++] = v.y; arr[o++] = v.z; };
      const ca = Math.cos(a), sa = Math.sin(a), nx = -sa, ny = ca;
      for (let i = 0; i < N; i++) { // blade: rubber lip on the glass + slim spine
        const r = lerp(0.08, L[w], i / (N - 1));
        const bx = P[w][0] + ca * r, by = P[w][1] + sa * r;
        put(bx + nx * 0.0045, by + ny * 0.0045, 0.002); put(bx, by, 0.012); put(bx - nx * 0.0045, by - ny * 0.0045, 0.002);
      }
      for (let i = 0; i < N; i++) { // arm: tapered channel, raised off the glass
        const t = i / (N - 1), r = lerp(0.0, L[w] * 0.56, t), hw = lerp(0.0075, 0.0045, t);
        const bx = P[w][0] + ca * r, by = P[w][1] + sa * r, h = lerp(0.03, 0.016, t);
        put(bx + nx * hw, by + ny * hw, h - 0.006); put(bx, by, h + 0.002); put(bx - nx * hw, by - ny * hw, h - 0.006);
      }
      this.wipers[w].geometry.attributes.position.needsUpdate = true;
      this.wipers[w].geometry.computeVertexNormals();
    }
  }
}
