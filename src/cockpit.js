// OVERCAST — the rally car cockpit: roll cage, alcantara dash, physical 3D gauges, animated wheel with
// articulated gloved hands, sequential shifter + hydraulic handbrake, co-driver, windshield + wipers, hood.
import * as THREE from 'three';
import { interiorMaterial, paintMaterial, glassMaterial, sideGlassMaterial, GLASS } from './shaders.js';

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
function tube(points, r, mat, seg = 48) {
  const c = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  return new THREE.Mesh(new THREE.TubeGeometry(c, seg, r, 10, false), mat);
}
function between(mesh, a, b) { // orient a unit-Y mesh from a to b
  const d = new THREE.Vector3().subVectors(b, a), L = d.length();
  mesh.position.copy(a); mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); mesh.scale.set(1, L, 1);
}

export class Cockpit {
  constructor(tex) {
    this.interior = new THREE.Group(); this.exterior = new THREE.Group();
    const I = this.interior, E = this.exterior;
    const M = {
      dash: interiorMaterial({ map: tex.alcA, nmap: tex.alcN, color: 0x9a9a9a, rough: 0.95, rep: [3, 3], ns: 1.5 }),
      suede: interiorMaterial({ map: tex.alcA, nmap: tex.alcN, color: 0xb0b0b0, rough: 0.95, rep: [6, 1], ns: 1.2 }),
      glove: interiorMaterial({ map: tex.alcA, nmap: tex.alcN, color: 0xd8d8e0, rough: 0.8, rep: [2, 2], ns: 2.0 }),
      gloveRed: interiorMaterial({ map: tex.alcA, nmap: tex.alcN, color: 0xd02020, rough: 0.7, rep: [2, 2], ns: 2.0 }),
      sleeve: interiorMaterial({ map: tex.alcA, nmap: tex.alcN, color: 0x8aa2e0, rough: 0.85, rep: [3, 3], ns: 2.5 }),
      sleeve2: interiorMaterial({ map: tex.alcA, nmap: tex.alcN, color: 0xe0e6ee, rough: 0.85, rep: [3, 3], ns: 2.5 }),
      cage: interiorMaterial({ color: 0xb8bcc0, rough: 0.42 }),
      metal: interiorMaterial({ color: 0x5a5f66, rough: 0.3, metal: 1 }),
      dark: interiorMaterial({ color: 0x18191b, rough: 0.55 }),
      carbon: interiorMaterial({ map: tex.alcA, color: 0x3a3c40, rough: 0.35, rep: [20, 20] }),
      roof: interiorMaterial({ map: tex.alcA, nmap: tex.alcN, color: 0x6a6a6a, rough: 0.95, rep: [4, 4] }),
      red: interiorMaterial({ color: 0xc81414, rough: 0.7 }),
      white: interiorMaterial({ color: 0xa9adb0, rough: 0.35 }),
      visor: interiorMaterial({ color: 0x050607, rough: 0.05, metal: 0.3 }),
      paper: interiorMaterial({ color: 0xf0ede4, rough: 0.9 }),
      mirror: interiorMaterial({ color: 0x2a3036, rough: 0.04, metal: 1 }),
    };
    this.M = M;

    // ---------- windshield + side glass ----------
    this.glassMat = glassMaterial(null);
    const glass = new THREE.Mesh(gridGeometry(24, 12, (u, v, o) => glassPoint(u, v, o)), this.glassMat); glass.renderOrder = 1; I.add(glass);
    this.sideMat = sideGlassMaterial();
    for (const sx of [-1, 1]) {
      const sg = gridGeometry(4, 4, (u, v, o) => { const z = lerp(-0.86, 0.55, u), y = lerp(0.94, 1.36 - Math.max(0, -z - 0.25) * 0.55, v); o.set(sx * (0.8 - v * 0.06), y, z); });
      I.add(new THREE.Mesh(sg, this.sideMat));
    }

    // ---------- dashboard: swept alcantara profile with instrument binnacle ----------
    const prof = [[-1.0, 0.873], [-0.86, 0.871], [-0.72, 0.862], [-0.62, 0.848], [-0.555, 0.82], [-0.515, 0.76], [-0.505, 0.64], [-0.54, 0.47], [-0.6, 0.35]];
    const dash = gridGeometry(48, prof.length - 1, (u, v, o) => {
      const x = lerp(-0.8, 0.8, u), k = v * (prof.length - 1), i = Math.min(prof.length - 2, Math.floor(k)), f = k - i;
      let z = lerp(prof[i][0], prof[i + 1][0], f), y = lerp(prof[i][1], prof[i + 1][1], f);
      const wall = Math.min(1, Math.abs(x) / 0.8); y -= 0.05 * wall ** 6; // curve down into the doors
      z += 0.06 * Math.exp(-(((x - 0.2) / 0.25) ** 2)) * f * (i >= 4 ? 1 : 0); // centre stack bulge
      o.set(x, y, z);
    });
    I.add(new THREE.Mesh(dash, M.dash));
    // binnacle hood
    const hoodG = new THREE.CylinderGeometry(0.175, 0.175, 0.17, 28, 1, true, -Math.PI / 2, Math.PI);
    hoodG.rotateX(Math.PI / 2); hoodG.rotateZ(Math.PI / 2);
    const binn = new THREE.Mesh(hoodG, interiorMaterial({ map: tex.alcA, nmap: tex.alcN, color: 0x8a8a8a, rough: 0.95, rep: [3, 2], side: THREE.DoubleSide }));
    binn.scale.set(1, 0.42, 1); binn.position.set(-0.36, 0.872, -0.62); I.add(binn);
    // gauge face (canvas: analogue tacho + LED gear + speed)
    this.gc = document.createElement('canvas'); this.gc.width = 512; this.gc.height = 176;
    this.gctx = this.gc.getContext('2d');
    this.gtex = new THREE.CanvasTexture(this.gc); this.gtex.colorSpace = THREE.SRGBColorSpace; this.gtex.anisotropy = 4;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.103), interiorMaterial({ color: 0x050505, rough: 0.15, emap: this.gtex }));
    face.position.set(-0.36, 0.878, -0.555); face.rotation.x = -0.32; I.add(face);
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.125, 0.02), M.carbon); bezel.position.set(-0.36, 0.874, -0.565); bezel.rotation.x = -0.32; I.add(bezel);
    // shift-light LEDs on the binnacle lip
    this.leds = [];
    const ledG = new THREE.SphereGeometry(0.0075, 10, 6);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(ledG, interiorMaterial({ color: 0x111111, rough: 0.2 }));
      m.position.set(-0.36 + (i - 4.5) * 0.022, 0.948, -0.548); I.add(m); this.leds.push(m);
    }
    const ledBar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.018, 0.02), M.dark); ledBar.position.set(-0.36, 0.946, -0.553); I.add(ledBar);
    // boost charge bar (centre dash pod)
    const bpod = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.045, 0.05), M.carbon); bpod.position.set(0.03, 0.89, -0.72); bpod.rotation.x = -0.35; I.add(bpod);
    this.boostLeds = [];
    const bG = new THREE.BoxGeometry(0.014, 0.022, 0.006);
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(bG, interiorMaterial({ color: 0x0a0a0a, rough: 0.2 }));
      m.position.set(0.03 + (i - 5.5) * 0.018, 0.897, -0.697); m.rotation.x = -0.35; I.add(m); this.boostLeds.push(m);
    }
    const lc = document.createElement('canvas'); lc.width = 128; lc.height = 32; const lg = lc.getContext('2d');
    lg.fillStyle = '#000'; lg.fillRect(0, 0, 128, 32); lg.fillStyle = '#58c8ff'; lg.font = 'bold 22px sans-serif'; lg.textAlign = 'center'; lg.fillText('BOOST', 64, 24);
    const lt = new THREE.CanvasTexture(lc); lt.colorSpace = THREE.SRGBColorSpace;
    const lab = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.0175), interiorMaterial({ color: 0x000000, emap: lt })); lab.position.set(0.03, 0.874, -0.69); lab.rotation.x = -0.35; I.add(lab);
    // centre switch panel with toggles
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.13, 0.04), M.carbon); sp.position.set(0.12, 0.72, -0.53); sp.rotation.x = -0.25; I.add(sp);
    const tg = new THREE.CylinderGeometry(0.004, 0.004, 0.03, 6);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) {
      const t = new THREE.Mesh(tg, M.metal); t.position.set(0.0 + i * 0.033, 0.745 - j * 0.05, -0.505 + j * 0.012); t.rotation.x = 1.2; I.add(t);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.008, 0.012), (i + j) % 3 ? M.dark : M.red); cap.position.set(0.0 + i * 0.033, 0.76 - j * 0.05, -0.49 + j * 0.012); I.add(cap);
    }

    // ---------- roll cage ----------
    for (const sx of [-1, 1]) {
      I.add(tube([[sx * 0.7, 0.62, -0.98], [sx * 0.69, 0.9, -0.88], [sx * 0.66, 1.12, -0.6], [sx * 0.6, 1.33, -0.26], [sx * 0.585, 1.385, 0.1], [sx * 0.58, 1.39, 0.9]], 0.021, M.cage));
      I.add(tube([[sx * 0.74, 0.45, -0.9], [sx * 0.75, 0.62, -0.2], [sx * 0.74, 0.78, 0.6]], 0.02, M.cage, 24)); // door bar
      I.add(tube([[sx * 0.73, 0.82, -0.86], [sx * 0.74, 0.58, -0.1], [sx * 0.73, 0.42, 0.6]], 0.02, M.cage, 24)); // X bar
    }
    I.add(tube([[-0.6, 1.355, -0.27], [0, 1.37, -0.27], [0.6, 1.355, -0.27]], 0.02, M.cage, 24)); // windscreen header bar
    I.add(tube([[-0.585, 1.39, 0.2], [0.585, 1.39, 0.85]], 0.019, M.cage, 12)); // roof diagonal
    I.add(tube([[-0.7, 0.66, -0.85], [0, 0.69, -0.86], [0.7, 0.66, -0.85]], 0.024, M.cage, 24)); // dash bar

    // ---------- A-pillar trims, header, roof liner, doors ----------
    for (const sx of [-1, 1]) {
      const ap = gridGeometry(1, 10, (u, v, o) => { glassPoint(sx < 0 ? 0 : 1, v, o); o.x += sx * (u * 0.11 - 0.012); o.z += u * 0.14; o.y -= 0.004; });
      I.add(new THREE.Mesh(ap, interiorMaterial({ color: 0x232427, rough: 0.7, side: THREE.DoubleSide })));
      const door = gridGeometry(6, 3, (u, v, o) => o.set(sx * (0.79 - 0.03 * Math.sin(v * Math.PI)), lerp(0.3, 0.95, v), lerp(-1.0, 0.75, u)));
      I.add(new THREE.Mesh(door, interiorMaterial({ map: tex.alcA, color: 0x4a4a4c, rough: 0.6, rep: [10, 10], side: THREE.DoubleSide })));
    }
    const header = gridGeometry(10, 1, (u, v, o) => { glassPoint(u, 1, o); o.z += v * 0.12; o.y += 0.012 + v * 0.03; });
    I.add(new THREE.Mesh(header, interiorMaterial({ color: 0x2a2b2e, rough: 0.8, side: THREE.DoubleSide })));
    const roof = gridGeometry(6, 6, (u, v, o) => o.set(lerp(-0.78, 0.78, u), 1.4 + 0.03 * Math.sin(u * Math.PI) + v * 0.02, lerp(-0.13, 1.1, v)));
    I.add(new THREE.Mesh(roof, Object.assign(M.roof, { side: THREE.DoubleSide })));
    // rear-view mirror
    const mir = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.068, 0.03), M.dark); mir.position.set(0.0, 1.29, -0.33); mir.rotation.set(-0.12, 0.09, 0); I.add(mir);
    const mf = new THREE.Mesh(new THREE.PlaneGeometry(0.245, 0.055), M.mirror); mf.position.set(0.0, 1.29, -0.314); mf.rotation.set(-0.12, 0.09, 0); I.add(mf);
    const ms = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.06, 6), M.dark); ms.position.set(0, 1.335, -0.31); I.add(ms);

    // ---------- steering wheel + articulated gloved hands ----------
    this.wheel = new THREE.Group(); this.wheel.position.set(-0.36, 0.835, -0.24); this.wheel.rotation.x = -0.42; I.add(this.wheel);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.3, 12), M.dark); col.rotation.x = Math.PI / 2; col.position.z = -0.18; this.wheel.add(col);
    this.spin = new THREE.Group(); this.wheel.add(this.spin);
    const RW = 0.175;
    this.spin.add(new THREE.Mesh(new THREE.TorusGeometry(RW, 0.0185, 16, 96), M.suede));
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(RW, 0.0192, 16, 8, 0.13), M.red); stripe.rotation.z = Math.PI / 2 - 0.065; this.spin.add(stripe);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.04, 20), M.dark); hub.rotation.x = Math.PI / 2; hub.position.z = -0.055; this.spin.add(hub);
    const spG = new THREE.CylinderGeometry(0.011, 0.014, 1, 8); spG.translate(0, 0.5, 0);
    for (const a of [-Math.PI / 2, -0.12, Math.PI + 0.12]) {
      const s = new THREE.Mesh(spG, M.metal);
      between(s, new THREE.Vector3(0, 0, -0.05), new THREE.Vector3(Math.cos(a) * (RW - 0.012), Math.sin(a) * (RW - 0.012), -0.004));
      s.scale.x = s.scale.z = 1.6; this.spin.add(s);
    }
    const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 20), M.red); horn.rotation.x = Math.PI / 2; horn.position.z = -0.03; this.spin.add(horn);
    this.grip = new THREE.Group(); this.wheel.add(this.grip);
    this.hands = [];
    for (const side of [-1, 1]) this.hands.push(this.makeHand(side, RW));
    // forearms + upper arms (solved each frame between wrist and fixed elbows/shoulders)
    const fa = new THREE.CylinderGeometry(0.036, 0.044, 1, 14); fa.translate(0, 0.5, 0);
    const ua = new THREE.CylinderGeometry(0.052, 0.058, 1, 14); ua.translate(0, 0.5, 0);
    this.arms = [-1, 1].map((side) => {
      const f = new THREE.Mesh(fa, M.sleeve), u = new THREE.Mesh(ua, M.sleeve);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.047, 0.05, 14), M.glove);
      I.add(f); I.add(cuff);
      return { f, u, cuff, elbow: new THREE.Vector3(side < 0 ? -0.7 : 0.12, 0.54, 0.3), shoulder: new THREE.Vector3(side < 0 ? -0.56 : -0.1, 1.0, 0.42) };
    });

    // ---------- sequential shifter + hydraulic handbrake ----------
    this.shifter = new THREE.Group(); this.shifter.position.set(-0.07, 0.6, -0.36); I.add(this.shifter);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.012, 0.36, 10), M.metal); rod.position.y = 0.18; this.shifter.add(rod);
    const knob = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.05, 6, 12), M.suede); knob.position.y = 0.38; this.shifter.add(knob);
    const boot = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.1, 14), M.dark); boot.position.set(-0.07, 0.62, -0.36); I.add(boot);
    this.shifter.rotation.x = 0.35;
    this.hbLever = new THREE.Group(); this.hbLever.position.set(-0.03, 0.5, -0.1); I.add(this.hbLever);
    const hr = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.44, 10), M.metal); hr.position.y = 0.22; this.hbLever.add(hr);
    const hk = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, 0.09, 6, 12), M.red); hk.position.y = 0.46; this.hbLever.add(hk);
    this.hbLever.rotation.x = 0.15;
    const tunnel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.9), M.carbon); tunnel.position.set(-0.04, 0.42, -0.1); I.add(tunnel);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.4), interiorMaterial({ map: tex.alcA, nmap: tex.alcN, color: 0x6a6a6a, rough: 0.95, rep: [6, 8] }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0.2, -0.1); I.add(floor);
    const fw = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.5), M.dark); fw.position.set(0, 0.38, -1.02); fw.rotation.x = -0.6; I.add(fw);
    const cush = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.5), M.dark); cush.position.set(-0.36, 0.36, 0.45); I.add(cush);
    for (const lx of [-0.45, -0.27]) {
      const th = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.36, 6, 12), M.sleeve); between(th, new THREE.Vector3(lx, 0.45, 0.42), new THREE.Vector3(lx + 0.02, 0.56, 0.0)); th.scale.x = th.scale.z = 1; I.add(th);
      const sh = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.4, 6, 12), M.sleeve); between(sh, new THREE.Vector3(lx + 0.02, 0.56, 0.0), new THREE.Vector3(lx + 0.03, 0.3, -0.55)); I.add(sh);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.26), M.dark); boot.position.set(lx + 0.03, 0.27, -0.66); boot.rotation.x = 0.5; I.add(boot);
    }
    // ---------- co-driver (leaning into the pace notes) + seats ----------
    this.codriver = new THREE.Group(); I.add(this.codriver);
    const C = this.codriver;
    const seatG = new THREE.BoxGeometry(0.5, 0.75, 0.1);
    for (const sx of [-1, 1]) { const st = new THREE.Mesh(seatG, M.dark); st.position.set(sx * 0.36, 0.78, 0.62); st.rotation.x = -0.18; I.add(st); }
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.36, 8, 16), M.sleeve2); torso.position.set(0.36, 0.78, 0.22); torso.rotation.x = 0.42; torso.scale.set(1.05, 1, 0.8); C.add(torso);
    this.helmet = new THREE.Group(); this.helmet.position.set(0.42, 1.06, 0.1); this.helmet.rotation.set(0.5, -0.25, 0); C.add(this.helmet);
    const hs = new THREE.Mesh(new THREE.SphereGeometry(0.125, 24, 18), M.white); hs.scale.set(1, 1.05, 1.12); this.helmet.add(hs);
    const hstr = new THREE.Mesh(new THREE.TorusGeometry(0.127, 0.012, 8, 32, Math.PI), interiorMaterial({ color: 0x1d4fa0, rough: 0.3 })); hstr.rotation.y = Math.PI / 2; hstr.scale.set(1, 1.05, 1.12); this.helmet.add(hstr);
    const vis = new THREE.Mesh(new THREE.SphereGeometry(0.128, 24, 10, -0.9, 1.8, 1.15, 0.6), M.visor); vis.rotation.y = Math.PI; vis.scale.set(1, 1.05, 1.12); this.helmet.add(vis);
    const hans = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.03, 8, 20, Math.PI * 1.2), M.dark); hans.position.set(0.36, 0.95, 0.12); hans.rotation.set(Math.PI / 2 + 0.4, 0, -0.3); C.add(hans);
    for (const [ax, ay] of [[0.2, 1], [0.52, -1]]) {
      const u = new THREE.Mesh(ua, M.sleeve2); between(u, new THREE.Vector3(ax, 0.96, 0.12), new THREE.Vector3(ax + ay * 0.02, 0.8, -0.12)); C.add(u);
      const f = new THREE.Mesh(fa, M.sleeve2); between(f, new THREE.Vector3(ax + ay * 0.02, 0.8, -0.12), new THREE.Vector3(0.36 - ay * 0.08, 0.83, -0.33)); C.add(f);
      const gl = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 8), M.glove); gl.position.set(0.36 - ay * 0.09, 0.83, -0.34); gl.scale.set(1, 0.7, 1.3); C.add(gl);
    }
    const notes = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.012, 0.15), M.paper); notes.position.set(0.36, 0.82, -0.36); notes.rotation.x = 0.55; C.add(notes);
    const ncov = new THREE.Mesh(new THREE.BoxGeometry(0.205, 0.006, 0.155), M.red); ncov.position.set(0.36, 0.812, -0.355); ncov.rotation.x = 0.55; C.add(ncov);
    for (const lx of [0.27, 0.45]) { const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.45, 6, 12), M.sleeve2); leg.position.set(lx, 0.5, -0.25); leg.rotation.x = 1.25; C.add(leg); }

    // ---------- exterior: rally hood with scoop, cowl, wipers ----------
    const hood = gridGeometry(24, 14, (u, v, o) => {
      const x = lerp(-0.9, 0.9, u), z = lerp(-1.0, -2.1, v);
      let y = 0.875 - 0.085 * v - 0.05 * v * v + 0.03 * (1 - (x / 0.9) ** 2);
      y -= 0.1 * Math.max(0, Math.abs(x) - 0.72) / 0.18;
      const sc = Math.exp(-((x / 0.2) ** 4)) * Math.exp(-(((z + 1.45) / 0.22) ** 4)); y += 0.05 * sc;
      o.set(x, y, z);
    });
    E.add(new THREE.Mesh(hood, paintMaterial({ base: 0x15191e, stripe: 0xd8551c })));
    const scoopMouth = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.035, 0.02), interiorMaterial({ color: 0x050505, rough: 0.9 }));
    scoopMouth.position.set(0, 0.9, -1.665); E.add(scoopMouth);
    const cowl = gridGeometry(10, 1, (u, v, o) => { glassPoint(u, 0, o); o.z -= v * 0.06; o.y -= 0.01 + v * 0.002; });
    E.add(new THREE.Mesh(cowl, interiorMaterial({ color: 0x0c0d0e, rough: 0.6, side: THREE.DoubleSide })));
    this.wipers = [0, 1].map(() => {
      const g = new THREE.BufferGeometry(); const N = 12;
      g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(N * 2 * 2 * 3), 3));
      const idx = []; for (let s = 0; s < 2; s++) for (let i = 0; i < N - 1; i++) { const a = s * N * 2 + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      g.setIndex(idx);
      const m = new THREE.Mesh(g, interiorMaterial({ color: 0x0a0a0a, rough: 0.5, side: THREE.DoubleSide })); m.frustumCulled = false; E.add(m); return m;
    });
    this.prevGear = 1; this.shiftAnim = 0; this.gaugeT = 0; this.lastG = '';
    this._v = new THREE.Vector3(); this._w = new THREE.Vector3();
  }

  makeHand(side, RW) {
    const M = this.M, phi = side < 0 ? Math.PI - 0.12 : 0.12;
    const h = new THREE.Group(); h.position.set(Math.cos(phi) * RW, Math.sin(phi) * RW, 0); h.rotation.z = phi; this.grip.add(h);
    // local: +x radial out, +y along rim tangent, +z towards the driver
    const fg = (r, t) => { const g = new THREE.TorusGeometry(r, t, 8, 12, 4.1); g.rotateX(Math.PI / 2); g.rotateY(Math.PI * 0.95); return g; };
    [[-0.029, 0.023, 0.0092], [-0.0095, 0.025, 0.0102], [0.0095, 0.0255, 0.0104], [0.029, 0.024, 0.0098]].forEach(([y, r, t], i) => {
      const f = new THREE.Mesh(fg(r, t), M.glove); f.position.y = y * side; h.add(f);
      const kn = new THREE.Mesh(new THREE.SphereGeometry(t * 1.15, 10, 8), M.glove); kn.position.set(0.024, y * side, 0.012); h.add(kn);
    });
    const back = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), M.glove); back.scale.set(0.034, 0.052, 0.024); back.position.set(0.034, 0, 0.03); back.rotation.y = 0.55; h.add(back);
    const panel = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), M.gloveRed); panel.scale.set(0.02, 0.036, 0.012); panel.position.set(0.042, 0, 0.044); panel.rotation.y = 0.55; h.add(panel);
    const th = new THREE.Mesh(new THREE.CapsuleGeometry(0.0105, 0.04, 6, 10), M.glove); th.position.set(-0.004, -side * 0.036, 0.024); th.rotation.z = side * 0.25; h.add(th);
    const wrist = new THREE.Object3D(); wrist.position.set(0.066, 0, 0.062); h.add(wrist);
    return { h, wrist };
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
    // steering wheel (lock + road kickback)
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
      between(A.f, wp, el); A.f.scale.x = A.f.scale.z = 1;
      A.cuff.position.copy(wp); A.cuff.quaternion.copy(A.f.quaternion);
    }
    // shifter & handbrake
    if (car.gear !== this.prevGear) { this.shiftAnim = car.gear > this.prevGear ? 1 : -1; this.prevGear = car.gear; }
    this.shiftAnim *= Math.exp(-dt * 9);
    this.shifter.rotation.x = 0.35 + this.shiftAnim * 0.3;
    this.hbLever.rotation.x = 0.15 + (car.hb || 0) * 0.55;
    // gauges @ ~30 Hz
    this.gaugeT += dt; if (this.gaugeT > 1 / 30) { this.gaugeT = 0; this.drawGauges(car); }
    const rpm = car.rpm, flash = rpm > 7450 && Math.floor(time * 12) % 2 === 0;
    this.leds.forEach((m, i) => {
      const on = rpm > 5300 + i * 230;
      const c = flash ? [0.2, 0.5, 4] : i < 4 ? [0.2, 3.2, 0.4] : i < 7 ? [3.2, 2.2, 0.2] : [4, 0.25, 0.15];
      m.material.uniforms.uEmissive.value.setRGB(...(on || flash ? c : [0.01, 0.01, 0.01]));
    });
    const lit = Math.round((car.boost || 0) * 12), pulse = car.boosting ? 0.6 + 0.4 * Math.sin(time * 30) : 1;
    this.boostLeds.forEach((m, i) => m.material.uniforms.uEmissive.value.setRGB(...(i < lit ? [0.25 * pulse, 1.6 * pulse, 3.4 * pulse] : [0.01, 0.012, 0.015])));
    // co-driver bob with suspension + lateral g
    this.codriver.position.y = (car.bump || 0) * 0.8 + Math.sin(time * 1.3) * 0.003;
    this.codriver.position.x = -(car.ay || 0) * 0.004;
    this.helmet.rotation.z = (car.ay || 0) * 0.012;
    // wipers
    const P = [GLASS.P1, GLASS.P2], L = [GLASS.L1, GLASS.L2], v = this._v;
    for (let w = 0; w < 2; w++) {
      const a = rain.wAng[w], arr = this.wipers[w].geometry.attributes.position.array, N = 12;
      let o = 0;
      const put = (gx, gy, off) => { glassPoint(gx / GLASS.W + 0.5, gy / GLASS.H, v); v.addScaledVector(GN, off); arr[o++] = v.x; arr[o++] = v.y; arr[o++] = v.z; };
      const ca = Math.cos(a), sa = Math.sin(a), nx = -sa, ny = ca;
      for (let i = 0; i < N; i++) { // blade (rubber, sits on glass)
        const r = lerp(0.09, L[w], i / (N - 1));
        put(P[w][0] + ca * r + nx * 0.011, P[w][1] + sa * r + ny * 0.011, 0.008);
        put(P[w][0] + ca * r - nx * 0.011, P[w][1] + sa * r - ny * 0.011, 0.008);
      }
      for (let i = 0; i < N; i++) { // arm (raised slightly above the blade)
        const r = lerp(0.0, L[w] * 0.82, i / (N - 1));
        put(P[w][0] + ca * r + nx * 0.013, P[w][1] + sa * r + ny * 0.013, 0.026 - 0.01 * (i / N));
        put(P[w][0] + ca * r - nx * 0.013, P[w][1] + sa * r - ny * 0.013, 0.026 - 0.01 * (i / N));
      }
      this.wipers[w].geometry.attributes.position.needsUpdate = true;
    }
  }
}
