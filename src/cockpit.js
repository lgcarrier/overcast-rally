// OVERCAST — the rally car cockpit, sculpted: padded satin-black roll cage with gussets, flocked alcantara
// dash with carbon switch panel, deep-dish suede wheel with anatomical gloved hands and Nomex sleeves,
// machined sequential shifter + hydraulic handbrake, a co-driver reading spiral pace notes, a single rally wiper.
import { dashboard, instruments, drawGauges, wheelRim } from './instruments.js';
import * as THREE from 'three';
import { Driver, helmet } from './driver.js';
import { interiorMaterial as IM, paintMaterial, glassMaterial, sideGlassMaterial, GLASS } from './shaders.js';
import { sweep, roundedBox, lathe, blob, mesh, noteGlove, driverGlove, wristFlex, racingSleeve, batchRigid, paceNoteTexture, helmetTexture } from './cockpit_geo.js';

const lerp = (a, b, t) => a + (b - a) * t;
export function glassPoint(u, v, o = new THREE.Vector3()) {
  const x = (u - 0.5) * lerp(1.46, 1.26, v);
  const y = lerp(0.878, 1.415, v);
  const z = lerp(-0.99, -0.22, v) - 0.07 * (1 - (2 * u - 1) ** 2) * (1 - 0.3 * v);
  return o.set(x, y, z);
}
// All components share the same contact plane. Prebuild the blade, spring arm
// and retainer in local (radius, offset, depth), then bend them over the glass.
function rallyWiper() {
  const profile = [], indices = [];
  const strip = (start, end, n, width0, width1, height0, height1, depth) => {
    const base = profile.length / 3, sides = 8;
    for (let j = 0; j <= n; j++) {
      const t = j / n;
      const r = lerp(start, end, t), w = lerp(width0, width1, t), h = lerp(height0, height1, t);
      for (let k = 0; k < sides; k++) {
        const a = (k + 0.5) * Math.PI * 2 / sides;
        profile.push(r, w * Math.cos(a), h + depth * Math.sin(a));
        if (j) {
          const i = base + (j - 1) * sides + k, p = base + (j - 1) * sides + (k + 1) % sides;
          indices.push(i, i + sides, p, p, i + sides, p + sides);
        }
      }
    }
    for (let i = 1; i < sides - 1; i++) {
      const fin = base + n * sides;
      indices.push(base, base + i, base + i + 1, fin, fin + i + 1, fin + i);
    }
  };
  strip(GLASS.root, GLASS.tip, 24, 0.005, 0.0045, 0.006, 0.006, 0.0058);
  strip(GLASS.root, GLASS.tip, 24, 0.006, 0.0055, 0.012, 0.012, 0.003);
  strip(0, 0.095, 4, 0.013, 0.008, 0.021, 0.023, 0.008);
  strip(0.091, 0.401, 12, 0.0075, 0.005, 0.023, 0.019, 0.0045);
  strip(0.366, 0.432, 3, 0.0095, 0.008, 0.0185, 0.0185, 0.007);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(profile.length), 3).setUsage(THREE.DynamicDrawUsage));
  geo.setIndex(indices);
  const wiper = new THREE.Mesh(geo, IM({ color: 0x393e41, rough: 0.33, side: THREE.DoubleSide }));
  wiper.frustumCulled = false;
  const v = new THREE.Vector3(), outward = new THREE.Vector3(0, 0.79, -0.54).normalize();
  let previous;
  function setAngle(angle) {
    if (angle === previous) return;
    previous = angle;
    const c = Math.cos(angle), s = Math.sin(angle), attr = geo.attributes.position;
    for (let i = 0; i < profile.length; i += 3) {
      const r = profile[i], d = profile[i + 1];
      const gx = GLASS.pivot[0] + c * r - s * d, gy = GLASS.pivot[1] + s * r + c * d;
      glassPoint(gx / GLASS.W + 0.5, gy / GLASS.H, v).addScaledVector(outward, profile[i + 2]);
      attr.setXYZ(i / 3, v.x, v.y, v.z);
    }
    attr.needsUpdate = true;
    geo.computeVertexNormals();
  }
  return { wiper, setAngle };
}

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
      const ring = bunch * 0.0045 * Math.max(0, Math.sin(t * 70 + a)) * Math.exp(-t * 7);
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

export class Cockpit {
  constructor(tex) {
    this.interior = new THREE.Group(); this.exterior = new THREE.Group();
    const I = this.interior, E = this.exterior;
    const fab = (color, o = {}) => IM({ map: tex.nomA, nmap: tex.nomN, color, rough: 0.9, rep: [1.2, 1.2], ns: 1.3, sheen: 1.0, mapAmt: 0.5, ...o });
    const M = this.M = {
      dash: IM({ map: tex.alcA, nmap: tex.alcN, color: 0x55575a, rough: 0.94, rep: [6, 3], ns: 0.95, sheen: 1.3, mapAmt: 0.54 }),
      suede: IM({ map: tex.alcA, nmap: tex.alcN, color: 0x222225, rough: 0.97, rep: [1, 1], ns: 1.5, sheen: 0.8 }),
      glove: IM({ map: tex.alcA, nmap: tex.alcN, color: 0x979f9b, rough: 0.91, rep: [1.04, 0.81], ns: 0.8, sheen: 0.44, mapAmt: 0.35 }),
      driverLeather: IM({ map: tex.alcA, nmap: tex.alcN, color: 0x929895, rough: 0.85, ns: 1.22, sheen: 0.53, mapAmt: 0.49 }),
      driverGrip: IM({ map: tex.nomA, nmap: tex.nomN, color: 0x565c5e, rough: 0.76, ns: 0.54, sheen: 0.25, mapAmt: 0.24 }),
      driverStretch: IM({ map: tex.nomA, nmap: tex.alcN, color: 0x818987, rough: 0.94, ns: 1.12, sheen: 0.48, mapAmt: 0.35 }),
      glovePad: IM({ map: tex.carA, color: 0x34363b, rough: 0.55, rep: [3, 3], mapAmt: 0.25, sheen: 0.3 }),
      stitch: IM({ color: 0xb5b19b, rough: 0.84, sheen: 0.3 }),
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
      mirror: new THREE.ShaderMaterial({
        uniforms: { rear: { value: null } },
        vertexShader: `varying vec2 vUv;
          void main() { vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
        fragmentShader: `uniform sampler2D rear; varying vec2 vUv;
          void main(){
            vec2 p = vUv - 0.5;
            vec2 uv = vec2(-p.x,p.y)*(0.955+0.08*dot(p,p)) + 0.5;
            float glass = smoothstep(0.,0.07,0.47-abs(p.y));
            vec3 reflected = texture(rear,uv).rgb * vec3(0.49,0.54,0.56);
            gl_FragColor = vec4(mix(vec3(0.006),reflected,glass),0.);
          }`,
      }),
      helmet: IM({ map: helmetTexture(), direct: true, color: 0x909598, rough: 0.24, lacquer: true }),
      paper: IM({ map: paceNoteTexture(), direct: true, color: 0xffffff, rough: 0.92 }),
      pageEdge: IM({ color: 0xd9d4c4, rough: 0.95 }),
      cover: IM({ color: 0x4a1215, rough: 0.6, sheen: 0.4 }),
      strap: fab(0x81171b, { mapAmt: 0.34, rep: [1, 10], ns: 0.5 }),
      strapB: fab(0x1c1d20, { mapAmt: 0.25, rep: [1, 10], ns: 0.5 }),
    };

    // ---------- windshield + side glass ----------
    this.glassMat = glassMaterial(null);
    const glass = new THREE.Mesh(gridGeometry(24, 12, (u, v, o) => glassPoint(u, v, o)), this.glassMat); glass.renderOrder = 1; I.add(glass);
    this.sideMat = sideGlassMaterial();
    for (const sx of [-1, 1]) {
      const sg = gridGeometry(4, 8, (u, v, o) => {
        glassPoint(sx < 0 ? 0 : 1, v, o);
        o.x = lerp(o.x + sx * 0.047, sx * (0.8 - v * 0.06), u);
        o.z = lerp(o.z + 0.055, 0.72, u);
      });
      I.add(new THREE.Mesh(sg, this.sideMat));
    }

    dashboard(I, M, tex, gridGeometry);
    // coiled intercom cable from the dash to the co-driver's helmet jack
    this.intercom = new THREE.Mesh(sweep(helix([0.26, 0.69, -0.52], [0.31, 0.93, -0.12], 0.008, 42), { seg: 700, rad: 5, r: 0.0019, vRep: 30 }), M.rubber); I.add(this.intercom);

    // ---------- roll cage: satin charcoal tube, SFI foam padding, gussets ----------
    const tube = (pts, r, mat, seg = 48) => { const m = new THREE.Mesh(sweep(pts, { seg, rad: 16, r, vRep: 4 }), mat); I.add(m); return m; };
    const pad = (pts, mat = M.foam) => tube(pts, (t, a) => 0.035 + 0.0016 * Math.exp(-((a - Math.PI) ** 2) / 0.015) + 0.0008 * Math.sin(t * 60), mat, 40);
    for (const sx of [-1, 1]) {
      const hoop = [[sx * 0.7, 0.62, -0.98], [sx * 0.69, 0.9, -0.88], [sx * 0.66, 1.12, -0.6], [sx * 0.6, 1.385, -0.26], [sx * 0.585, 1.385, 0.1], [sx * 0.58, 1.39, 0.9]];
      tube(hoop, 0.021, M.cage);
      pad([[sx * 0.665, 1.1, -0.63], [sx * 0.63, 1.24, -0.43], [sx * 0.6, 1.385, -0.26], [sx * 0.587, 1.383, 0.05], [sx * 0.582, 1.389, 0.45]]);
      tube([[sx * 0.74, 0.45, -0.9], [sx * 0.75, 0.62, -0.2], [sx * 0.74, 0.78, 0.6]], 0.02, M.cage, 24);
      tube([[sx * 0.73, 0.82, -0.86], [sx * 0.74, 0.58, -0.1], [sx * 0.73, 0.42, 0.6]], 0.02, M.cage, 24);
      pad([[sx * 0.745, 0.6, -0.45], [sx * 0.75, 0.66, 0.05], [sx * 0.745, 0.74, 0.45]]);
      const J = new THREE.Vector3(sx * 0.6, 1.41, -0.27);
      gusset(J, new THREE.Vector3(-sx, 0, 0), new THREE.Vector3(sx * 0.06, -0.21, -0.34).normalize(), 0.085, M.cage, I);
      const D = new THREE.Vector3(sx * 0.7, 0.66, -0.85);
      gusset(D, new THREE.Vector3(-sx, 0.02, 0).normalize(), new THREE.Vector3(-sx * 0.01, 0.24, 0.1).normalize(), 0.07, M.cage, I);
      // weld beads
      mesh(new THREE.TorusGeometry(0.023, 0.0035, 6, 20), M.cage, I, [J.x, J.y, J.z], [0, Math.PI / 2, 0]);
    }
    tube([[-0.6, 1.41, -0.27], [0, 1.425, -0.27], [0.6, 1.41, -0.27]], 0.02, M.cage, 24);
    pad([[-0.42, 1.417, -0.27], [0, 1.427, -0.27], [0.42, 1.417, -0.27]]);
    tube([[-0.585, 1.39, 0.2], [0.585, 1.39, 0.85]], 0.019, M.cage, 12);
    tube([[-0.7, 0.66, -0.85], [0, 0.69, -0.86], [0.7, 0.66, -0.85]], 0.024, M.cage, 24);

    // ---------- painted shell: A-pillars, header, roof skin, door cards ----------
    for (const sx of [-1, 1]) {
      const ap = gridGeometry(3, 16, (u, v, o) => { glassPoint(sx < 0 ? 0 : 1, v, o); const c = Math.sin(u * Math.PI) * 0.012; o.x += sx * (u * 0.085 - 0.006 + c * 0.3); o.z += u * 0.11 + c; o.y -= 0.004; });
      I.add(new THREE.Mesh(ap, M.shell));
      const door = gridGeometry(8, 8, (u, v, o) => o.set(sx * (0.79 - 0.03 * Math.sin(v * Math.PI)), lerp(0.36, 0.95, v), lerp(-0.92, 0.7, u)));
      I.add(new THREE.Mesh(door, IM({ map: tex.carA, nmap: tex.carN, color: 0x23262a, rough: 0.65, rep: [3, 2], ns: 0.22, mapAmt: 0.28 })));
      const ledge = gridGeometry(4,2,(u,v,o) => o.set(sx*(0.78-0.036*v),0.946-0.060*v,lerp(-0.98,0.72,u)));
      I.add(new THREE.Mesh(ledge, M.dark));
      // door pull strap
      I.add(new THREE.Mesh(sweep([[sx * 0.775, 0.8, -0.35], [sx * 0.74, 0.7, -0.2], [sx * 0.775, 0.8, -0.05]], { seg: 16, rad: 8, up: [1, 0, 0], r: [0.002, 0.012] }), M.strap));
    }
    const header = gridGeometry(28, 4, (u, v, o) => {
      glassPoint(u, 1, o);
      o.x *= 1.20; o.z += v*0.065;
      o.y += lerp(-0.022,0.018,v);
    });
    I.add(new THREE.Mesh(header, M.dark));
    // Door-top seals, pillars and the gusseted tube form continuous boundaries.
    for (const sx of [-1,1]) {
      tube([[sx*0.732,0.864,-0.99],[sx*0.688,1.14,-0.602],[sx*0.632,1.402,-0.224]],0.009,M.rubber,16);
      tube([[sx*0.781,0.942,-0.91],[sx*0.77,0.94,-0.47],[sx*0.766,0.94,0.68]],0.015,M.dark,18);
      tube([[sx*0.775,0.89,-0.92],[sx*0.748,0.89,-0.5],[sx*0.751,0.89,0.62]],0.017,M.cage,18);
      for (let i=0;i<7;i++) {
        const t = 0.12 + i * 0.124;
        const edge = glassPoint(sx<0?0:1,t);
        const pad = new THREE.Vector3(sx*(0.686-0.093*t),0.895+t*0.51,-0.89+t*0.66);
        tube([edge,pad],0.004,M.cage,3);
      }
    }
    // Continuous headlining folds around the header and down the sides of the cage.
    const liner = gridGeometry(32, 4, (u, v, o) => {
      glassPoint(u, 1, o);
      o.x = lerp(o.x * 1.25, (u - 0.5) * 1.59, v);
      o.y += 0.035 * Math.sin(v * Math.PI) - 0.005; o.z += v * 0.32;
    });
    I.add(new THREE.Mesh(liner, M.foam));
    const roof = gridGeometry(8, 8, (u, v, o) => o.set(lerp(-0.78, 0.78, u), 1.4 + 0.03 * Math.sin(u * Math.PI) + v * 0.02 - 0.006 * Math.sin(u * 18) * (1 - v), lerp(-0.13, 1.1, v)));
    I.add(new THREE.Mesh(roof, M.shell));
    // rear-view mirror: housing, glass, stem
    const mir = this.mirror = new THREE.Group(); mir.position.set(0.0, 1.335, -0.335); mir.rotation.set(-0.12, -0.16, 0); I.add(mir);
    mesh(roundedBox(0.255, 0.07, 0.03, 0.013), M.dark, mir, [0, 0, -0.006]);
    mesh(new THREE.PlaneGeometry(0.236, 0.052), M.mirror, mir, [0, 0, 0.0095]);
    this.stem = new THREE.Mesh(sweep([[0, 1.44, -0.228], [0, 1.395, -0.286], [0, 1.357, -0.34]], { seg: 10, rad: 10, r: 0.0065 }), M.anod); I.add(this.stem);

    // ---------- deep-dish suede wheel ----------
    this.wheel = new THREE.Group(); this.wheel.position.set(-0.36, 0.851, -0.24); this.wheel.rotation.x = -0.42; I.add(this.wheel);
    mesh(lathe([[0.034, -0.36], [0.034, -0.16], [0.04, -0.15], [0.04, -0.11], [0.03, -0.1]], 24), M.dark, this.wheel, [0, 0, 0], [Math.PI / 2, 0, 0]);
    // knurled quick-release boss
    const qr = []; for (let i = 0; i <= 16; i++) qr.push([0.028 + 0.0012 * (i % 2), -0.1 + i * 0.0025]);
    mesh(lathe(qr, 32), M.alu, this.wheel, [0, 0, 0], [Math.PI / 2, 0, 0]);
    instruments(this, this.wheel, M);
    this.spin = new THREE.Group(); this.wheel.add(this.spin);
    const RW = 0.175;
    wheelRim(this.spin, M, tex, Arc, RW);
    // The hands and rim have a single steering pivot, including at full lock.
    const glove = driverGlove(M);
    this.hands = [-1, 1].map((side) => {
      const phi = side < 0 ? Math.PI - 0.18 : 0.18;
      const h = new THREE.Group(); h.position.set(Math.cos(phi) * RW, Math.sin(phi) * RW, 0); h.rotation.z = phi; this.spin.add(h);
      h.scale.y = side;
      const hand = side < 0 ? glove : glove.clone();
      if (side > 0) hand.traverse(m => { if (m.isMesh) m.geometry = m.geometry.clone(); });
      h.add(hand);
      return { h, ...wristFlex(hand) };
    });
    // Nomex sleeves: forearm + upper arm re-solved every frame from wrist to elbow to shoulder
    const ua = sleeveGeometry(0.055, 0.062, 0.5, 1.7), forearm = racingSleeve(M);
    this.arms = [-1, 1].map(side => {
      const f = forearm.clone(), u = new THREE.Mesh(ua, M.suit), e = new THREE.Mesh(blob(0.055, 0.055, 0.055, 20, 14), M.suit);
      I.add(f, u, e);
      return { f, u, e, side, shoulder: new THREE.Vector3(side < 0 ? -0.54 : -0.174, 0.928, 0.419) };
    });

    // ---------- tunnel and short-throw controls ----------
    const tunnel = new THREE.Group();
    mesh(roundedBox(0.26, 0.24, 0.92, 0.035), M.dark, tunnel, [-0.04, 0.42, -0.1]);
    mesh(roundedBox(0.28, 0.19, 0.21, 0.013), M.rubber, tunnel, [0.053, 0.47, -0.532]);
    mesh(roundedBox(0.19, 0.014, 0.54, 0.006), M.carbon, tunnel, [-0.04, 0.54, -0.17]);
    const bolt = new THREE.CylinderGeometry(0.0045, 0.0045, 0.005, 6);
    const shiftBoot = (x, z, rings) => {
      mesh(roundedBox(0.112, 0.014, 0.123, 0.006, 2), M.anod, tunnel, [x, 0.552, z]);
      for (const dx of [-0.044, 0.044]) for (const dz of [-0.048, 0.048]) {
        mesh(bolt, M.alu, tunnel, [x + dx, 0.561, z + dz]);
      }
      const profile = [];
      for (let i = 0; i <= rings; i++) {
        const t = i / rings;
        profile.push([lerp(0.046, 0.011, t ** 0.8) + 0.004 * Math.sin(i * 1.9) * (1 - t), t * 0.049]);
      }
      mesh(lathe(profile, 24), M.leather, tunnel, [x, 0.557, z]);
    };
    shiftBoot(-0.07, -0.36, 15);
    this.shifter = new THREE.Group(); this.shifter.position.set(-0.07, 0.601, -0.36); I.add(this.shifter);
    mesh(sweep([[0, -0.02, 0], [0, 0.046, 0.01], [-0.009, 0.08, 0.038]], {
      seg: 16, rad: 12, r: t => 0.0095 - 0.002 * t,
    }), M.alu, this.shifter);
    const knob = mesh(lathe([[0, 0], [0.011, 0.004], [0.017, 0.012], [0.022, 0.034],
      [0.022, 0.052], [0.019, 0.06], [0, 0.061]], 32), M.leather, this.shifter, [-0.009, 0.075, 0.033]);
    mesh(lathe([[0.0175, 0], [0.0182, 0.004], [0.0182, 0.009], [0.0175, 0.01]], 32), M.anodRed, knob, [0, 0.009, 0]);
    mesh(lathe([[0.019, 0], [0.019, 0.003], [0.016, 0.006], [0, 0.007]], 32), M.alu, knob, [0, 0.059, 0]);
    batchRigid(this.shifter);

    // Hydraulic handbrake: reservoir, master cylinder and knurled aluminium grip.
    shiftBoot(-0.03, -0.1, 12);
    mesh(roundedBox(0.064, 0.022, 0.12, 0.006, 2), M.anod, tunnel, [-0.03, 0.555, 0.018]);
    mesh(new THREE.CylinderGeometry(0.019, 0.021, 0.108, 20), M.alu, tunnel, [-0.03, 0.577, 0.016], [Math.PI / 2, 0, 0]);
    mesh(lathe([[0.016, 0], [0.016, 0.035], [0.012, 0.042], [0, 0.043]], 20), M.rubber, tunnel, [-0.03, 0.588, 0.032]);
    this.hbLever = new THREE.Group(); this.hbLever.position.set(-0.03, 0.601, -0.1); I.add(this.hbLever);
    mesh(sweep([[0, -0.025, 0], [0, 0.041, 0.004], [0, 0.077, 0.016]], {
      seg: 10, rad: 12, up: [1, 0, 0], r: [0.0055, 0.012],
    }), M.alu, this.hbLever);
    const kn = [];
    for (let i = 0; i <= 28; i++) kn.push([0.016 + 0.0011 * (i % 2), i / 28 * 0.065]);
    const grip = mesh(lathe(kn, 24), M.anod, this.hbLever, [0, 0.075, 0.016]);
    mesh(lathe([[0.017, 0], [0.0175, 0.006], [0.012, 0.011], [0, 0.012]], 28), M.anodRed, grip, [0, 0.064, 0]);
    I.add(batchRigid(tunnel));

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

    this.driver = new Driver(M); I.add(this.driver.group);

    // ---------- co-driver, leaning into the pace notes ----------
    this.codriver = new THREE.Group(); I.add(this.codriver);
    const C = this.codriver;
    // bucket seat shell
    this.seats = new THREE.Group(); I.add(this.seats);
    for (const sx of [-1, 1]) {
      mesh(roundedBox(0.52, 0.8, 0.09, 0.04), IM({ map: tex.alcA, nmap: tex.alcN, color: 0x232326, rough: 0.95, rep: [3, 4], sheen: 0.8 }), this.seats, [sx * 0.36, 0.8, 0.66], [-0.18, 0, 0]);
      for (const bx of [-1, 1]) mesh(roundedBox(0.07, 0.62, 0.2, 0.03), M.dark, this.seats, [sx * 0.36 + bx * 0.25, 0.75, 0.56], [-0.18, 0, 0]);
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
    this.helmet = helmet(M, M.helmet);
    this.helmet.position.set(0.365, 1.058, -0.025);
    this.helmet.rotation.set(-0.36, 0.165, 0.04, 'YXZ'); C.add(this.helmet);
    this.helmet.add(new THREE.Mesh(sweep([[-0.135, -0.05, -0.02], [-0.12, -0.1, -0.1], [-0.06, -0.12, -0.15], [-0.02, -0.11, -0.16]], { seg: 20, rad: 8, r: 0.0032 }), M.anod));
    mesh(blob(0.012, 0.011, 0.014, 12, 10), M.rubber, this.helmet, [-0.015, -0.11, -0.165]);
    // spiral-bound pace notes held at a natural reading angle
    const NB = new THREE.Group(); NB.position.set(0.335, 0.84, -0.37); NB.rotation.set(-0.72, 0.1, 0.06, 'YXZ'); C.add(NB);
    mesh(roundedBox(0.214, 0.154, 0.012, 0.003), M.pageEdge, NB, [0, 0, 0]);
    mesh(roundedBox(0.222, 0.16, 0.004, 0.002), M.cover, NB, [0, -0.001, -0.008]);
    mesh(new THREE.PlaneGeometry(0.206, 0.146), M.paper, NB, [0, -0.002, 0.0063]);
    const ringG = new THREE.TorusGeometry(0.0065, 0.0011, 6, 16, Math.PI * 1.6); ringG.rotateY(Math.PI / 2);
    for (let i = 0; i < 15; i++) mesh(ringG, M.alu, NB, [-0.098 + i * 0.014, 0.077, 0.0], [0.6, 0, 0]);
    const lh = noteGlove(M, -1);
    lh.position.set(-0.105, -0.015, 0); lh.rotation.z = Math.PI; NB.add(lh);
    const rh = noteGlove(M, 1);
    rh.position.set(0.105, -0.025, 0); NB.add(rh);
    C.updateMatrixWorld(true);
    const coF = sleeveGeometry(0.032, 0.048, 1, 2.1), coU = sleeveGeometry(0.05, 0.056, 0.3, 0.9);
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

    // ---------- exterior: rally hood with scoop, cowl, a single rally wiper ----------
    const hood = gridGeometry(32, 18, (u, v, o) => {
      const x = lerp(-0.9, 0.9, u), z = lerp(-1.0, -2.1, v);
      let y = 0.852 - 0.17 * v - 0.125 * v * v + 0.013 * (1 - (x / 0.9) ** 2);
      y -= 0.1 * Math.max(0, Math.abs(x) - 0.72) / 0.18;
      const sc = Math.exp(-((x / 0.2) ** 4)) * Math.exp(-(((z + 1.45) / 0.22) ** 4)); y += 0.016 * sc;
      o.set(x, y, z);
    });
    E.add(new THREE.Mesh(hood, paintMaterial({ base: 0x15191e, stripe: 0xd8551c })));
    const scoopMouth = new THREE.Mesh(roundedBox(0.34, 0.035, 0.02, 0.008), IM({ color: 0x050505, rough: 0.9 }));
    scoopMouth.position.set(0, 0.713, -1.665); E.add(scoopMouth);
    const cowl = gridGeometry(10, 1, (u, v, o) => { glassPoint(u, 0, o); o.z -= v * 0.06; o.y -= 0.01 + v * 0.002; });
    E.add(new THREE.Mesh(cowl, IM({ color: 0x0c0d0e, rough: 0.6, side: THREE.DoubleSide })));
    this.blade = rallyWiper();
    E.add(this.blade.wiper);
    this.prevGear = 1; this.shiftAnim = 0; this.gaugeT = 1 / 30; this.lastG = '';
    this._v = new THREE.Vector3(); this._w = new THREE.Vector3();
  }

  setShoulderView(shoulder) {
    this.driver.group.visible = shoulder;
    this.codriver.visible = this.seats.visible = this.intercom.visible = !shoulder;
    this.mirror.visible = this.stem.visible = !shoulder;
  }

  update(dt, car, rain, time) {
    const kick = (car.bumpV || 0) * 0.15 + (car.wallHit || 0) * Math.sin(time * 60) * 0.12;
    // Visual steering ratio only. Ease the last part of the wheel travel
    // into the driver's comfortable reach while keeping the cluster visible.
    const input = kick - car.steer * 4.2, travel = Math.abs(input);
    const linear = 0.50, reserve = 0.30;
    const target = travel <= linear ? input : Math.sign(input) * (linear + reserve * Math.tanh((travel-linear)/reserve));
    this.spin.rotation.z += (target - this.spin.rotation.z) * Math.min(1, dt * 30);
    // Two-link reach with a downward/outward elbow pole. Keep bone lengths
    // and the grip fixed while the wrist flexes toward the solved forearm.
    const lowerArm = 0.34, upperArm = 0.37;
    this.interior.updateMatrixWorld(true);
    for (let i = 0; i < 2; i++) {
      const A = this.arms[i], hand = this.hands[i];
      const wp = this.interior.worldToLocal(hand.h.localToWorld(this._v.copy(hand.wrist)));
      const reach = _a.subVectors(A.shoulder, wp), length = reach.length();
      reach.normalize();
      // The raised elbow opens outward as its hand travels over the top.
      const lift = this.spin.rotation.z * A.side;
      const flare = 0.2 + 0.16*lift + 0.82*Math.max(0,lift)**2;
      const pole = _b.set(flare*A.side, -1, 0).projectOnPlane(reach).normalize();
      const d = (length*length + lowerArm**2 - upperArm**2) / (2*length);
      const radius = Math.sqrt(Math.max(0, lowerArm**2 - d*d));
      const el = this._w.copy(wp).addScaledVector(reach, d).addScaledVector(pole, radius);
      hand.aim(hand.h.worldToLocal(this.interior.localToWorld(_a.copy(el))).sub(hand.wrist).normalize());
      A.e.position.copy(el);
      between(A.f, wp, el);
      between(A.u, el, A.shoulder);
    }
    if (car.gear !== this.prevGear) { this.shiftAnim = car.gear > this.prevGear ? 1 : -1; this.prevGear = car.gear; }
    this.shiftAnim *= Math.exp(-dt * 9);
    this.shifter.rotation.x = 0.35 + this.shiftAnim * 0.3;
    this.hbLever.rotation.x = 0.34 + (car.hb || 0) * 0.55;
    this.gaugeT += dt; if (this.gaugeT >= 1 / 30) { this.gaugeT %= 1 / 30; drawGauges(this, car, time); }
    const rpm = car.rpm, flash = rpm > 7450 && Math.floor(time * 12) % 2 === 0;
    this.leds.forEach((m, i) => {
      const on = rpm > 5300 + i * 230;
      const c = flash ? [0.2, 0.5, 4] : i < 4 ? [0.2, 3.2, 0.4] : i < 7 ? [3.2, 2.2, 0.2] : [4, 0.25, 0.15];
      m.material.uniforms.uEmissive.value.setRGB(...(on || flash ? c : [0, 0, 0]));
    });
    this.driver.update(car, time);
    this.codriver.position.y = (car.bump || 0) * 0.8 + Math.sin(time * 1.3) * 0.003;
    this.codriver.position.x = -(car.ay || 0) * 0.004;
    this.helmet.rotation.z = 0.04 + (car.ay || 0) * 0.012;
    this.blade.setAngle(rain.bladeAngle);
    this.glassMat.uniforms.uBlade.value = rain.bladeAngle - GLASS.PARK;
    this.glassMat.uniforms.uCycle.value = rain.cycle;
    this.sideMat.uniforms.uSpeed.value = Math.abs(car.u);
  }
}
