// Cockpit hard points in metres. The instrument pack is attached to the
// column. Only the rim and its controls spin with the shaft.
import * as THREE from 'three';
import { interiorMaterial as IM } from './shaders.js';
import { sweep, roundedBox, lathe, mesh, batchRigid } from './cockpit_geo.js';

const front = [Math.PI / 2, 0, 0];
const cap = (r, h, n = 24) => new THREE.CylinderGeometry(r, r, h, n);
function screw(parent, M, x, y, z, radius = 0.004) {
  mesh(cap(radius, 0.002, 12), M.alu, parent, [x, y, z + 0.001], front);
  mesh(cap(radius * 0.55, 0.0005, 6), M.rubber, parent, [x, y, z + 0.0022], front);
}

function switchPanel(parent, M, tex) {
  const panel = new THREE.Group();
  panel.position.set(0.055, 0.692, -0.438);
  panel.rotation.set(-0.37, -0.1, 0, 'YXZ');
  parent.add(panel);

  // Silkscreen and pilot lamps share a single emission map at the same
  // scale as the machined parts. y runs up from the centre of the face.
  const canvas = document.createElement('canvas');
  canvas.width = 800; canvas.height = 1000;
  const g = canvas.getContext('2d');
  g.translate(400, 500);
  g.scale(4000, -4000);
  g.fillStyle = '#000'; g.fillRect(-0.1, -0.125, 0.2, 0.25);
  function label(text, x, y) {
    g.save();
    g.scale(0.00025, -0.00025);
    g.fillStyle = '#596064'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 31px Arial, sans-serif'; g.fillText(text, x * 4000, -y * 4000);
    g.restore();
  }
  for (const y of [0.033, -0.039]) {
    g.fillStyle = '#2a2a2a'; g.fillRect(-0.095, y, 0.19, 0.00065);
  }
  const print = new THREE.CanvasTexture(canvas);
  print.colorSpace = THREE.SRGBColorSpace;
  mesh(roundedBox(0.216, 0.27, 0.07, 0.01), M.dark, panel, [0, 0, -0.041]);
  mesh(roundedBox(0.212, 0.262, 0.012, 0.005), M.anod, panel, [0, 0, -0.007]);
  const face = IM({ color: 0x45494d, map: tex.carA, nmap: tex.carN, rep: [2, 2.5], mapAmt: 0.5, ns: 0.55, rough: 0.52, emap: print });
  mesh(new THREE.PlaneGeometry(0.2, 0.25), face, panel);
  for (const x of [-0.092, 0.092]) for (const y of [-0.116, 0.116]) screw(panel, M, x, y, 0);

  const toggle = (x, y, up) => {
    mesh(cap(0.011, 0.004), M.rubber, panel, [x, y, 0.002], front);
    mesh(cap(0.008, 0.004, 6), M.alu, panel, [x, y, 0.005], front);
    mesh(cap(0.0061, 0.003), M.anod, panel, [x, y, 0.007], front);
    const lever = lathe([[0.0028, 0], [0.0021, 0.009], [0.003, 0.019], [0.003, 0.021], [0, 0.022]], 10);
    mesh(lever, M.alu, panel, [x, y, 0.008], [up ? 0.88 : 2.26, 0, 0]);
  };
  const button = (x, y, mat, scale = 1) => {
    mesh(cap(0.015 * scale, 0.005), M.rubber, panel, [x, y, 0.003], front);
    mesh(cap(0.013 * scale, 0.005), M.anod, panel, [x, y, 0.006], front);
    mesh(cap(0.0105 * scale, 0.005), mat, panel, [x, y, 0.009], front);
  };
  toggle(-0.062, 0.079, true);
  button(0, 0.079, M.dark, 1.25);
  const amber = IM({ color: 0x9c5d17, emissive: 0xa46622 });
  mesh(new THREE.TorusGeometry(0.014, 0.0013, 6, 36), amber, panel, [0, 0.079, 0.011]);
  for (const x of [-0.024, 0.024]) {
    mesh(sweep([[x, 0.058, 0], [x, 0.061, 0.025], [x, 0.096, 0.025], [x, 0.1, 0]], { seg: 14, rad: 8, r: 0.0021 }), M.alu, panel);
  }
  button(0.062, 0.079, M.red, 1.62);
  mesh(roundedBox(0.038, 0.009, 0.009, 0.003, 2), M.red, panel, [0.062, 0.079, 0.015], [0, 0, -0.27]);
  for (let i = 0; i <= 12; i++) {
    const a = 0.26 + i * 0.22;
    g.save(); g.translate(0.062, 0.079); g.rotate(a);
    g.fillStyle = '#666463'; g.fillRect(0.026, -0.0005, 0.003, 0.001);
    g.restore();
  }
  ['IGN', 'START', 'CUT'].forEach((name, i) => label(name, (i - 1) * 0.062, 0.046));
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.047;
    toggle(x, 0.001, i % 2 === 0);
    button(x, -0.069, i === 3 ? M.red : M.dark);
    label(['WIPER', 'PUMP', 'FAN', 'FOG'][i], x, -0.023);
    label(['LIGHT', 'MODE', 'AUX', 'MAP'][i], x, -0.097);
    for (const y of [0.022, -0.049]) {
      g.fillStyle = ['#be7924', '#232627', '#27947c', '#ad712c'][y > 0 ? i : (i + 2) % 4];
      g.fillRect(x - 0.006, y, 0.012, 0.0033);
    }
  }
}

export function dashboard(parent, M, tex, gridGeometry) {
  const dash = new THREE.Group();
  const contour = new THREE.CatmullRomCurve3([
    [-1.08, 0.878], [-0.89, 0.874], [-0.68, 0.863], [-0.584, 0.852],
    [-0.55, 0.839], [-0.531, 0.808], [-0.524, 0.764], [-0.509, 0.56], [-0.59, 0.35],
  ].map(([z, y]) => new THREE.Vector3(0, y, z)));
  const height = x => 0.036 * (x / 0.82) ** 6;
  const profile = Array.from({ length: 41 }, (_, i) => contour.getPointAt(i / 40));
  mesh(gridGeometry(64, 40, (u, v, out) => {
    const x = 1.64 * (u - 0.5), p = profile[Math.round(v * 40)];
    return out.set(x, p.y - height(x), p.z);
  }), M.dash, dash);
  // Wrapped pad edge, stitching and the rubber seal at the windscreen.
  for (const [y, z, r, mat] of [[0.805, -0.53, 0.0032, M.rubber], [0.811, -0.53, 0.0011, M.suede], [0.878, -1.022, 0.008, M.rubber]]) {
    const pts = Array.from({ length: 17 }, (_, i) => {
      const x = (i - 8) * 0.1;
      return [x, y - height(x), z === -1.022 ? z + 0.058 * (x / 0.8) ** 2 : z];
    });
    mesh(sweep(pts, { seg: 36, rad: 8, r }), mat, dash);
  }
  // Defroster channels and the two recessed louvred cabin vents.
  for (const side of [-1, 1]) {
    const ventX = side * 0.265;
    mesh(roundedBox(0.377, 0.004, 0.027, 0.002, 2), M.rubber, dash, [ventX, 0.872, -0.82], [0.05, 0, 0]);
    for (let i = -8; i <= 8; i++) mesh(new THREE.BoxGeometry(0.002, 0.003, 0.025), M.anod, dash, [ventX + i * 0.021, 0.874, -0.82]);
    mesh(new THREE.BoxGeometry(0.37, 0.002, 0.002), M.anod, dash, [ventX, 0.874, -0.82]);
    const x = side < 0 ? -0.472 : 0.548, y = 0.704;
    mesh(cap(0.07, 0.016, 48), M.rubber, dash, [x, y, -0.517], front);
    mesh(new THREE.TorusGeometry(0.066, 0.005, 10, 48), M.anod, dash, [x, y, -0.505]);
    for (let i = -3; i <= 3; i++) {
      const l = 2 * Math.sqrt(0.063 ** 2 - (i * 0.016) ** 2);
      mesh(new THREE.BoxGeometry(l, 0.0035, 0.005), M.dark, dash, [x, y + i * 0.016, -0.506], [0.24, 0, 0]);
    }
    mesh(roundedBox(0.023, 0.006, 0.01, 0.0015, 2), M.anod, dash, [x, y, -0.501]);
  }
  switchPanel(dash, M, tex);
  // Short intercom patch cable and two knurled jacks.
  mesh(roundedBox(0.156, 0.044, 0.012, 0.005, 2), M.carbonF, dash, [0.332, 0.732, -0.516]);
  for (const x of [0.28, 0.384]) {
    mesh(cap(0.012, 0.016, 8), M.anod, dash, [x, 0.732, -0.504], front);
    mesh(cap(0.009, 0.02, 16), M.dark, dash, [x, 0.732, -0.487], front);
  }
  mesh(sweep([[0.28, 0.732, -0.48], [0.28, 0.705, -0.453], [0.319, 0.616, -0.452],
    [0.381, 0.669, -0.444], [0.384, 0.732, -0.48]], { seg: 36, rad: 8, r: 0.0042 }), M.dark, dash);
  parent.add(batchRigid(dash));
}

export function instruments(cockpit, wheel, M) {
  const cluster = new THREE.Group();
  cluster.position.set(-0.009, 0.125, -0.15);
  wheel.add(cluster);
  const pack = new THREE.Group();
  mesh(roundedBox(0.093, 0.095, 0.05, 0.01), M.anod, pack, [0.016, -0.077, -0.029]);
  mesh(roundedBox(0.146, 0.093, 0.045, 0.008), M.carbonF, pack, [0, 0.003, -0.0225]);
  mesh(roundedBox(0.133, 0.07, 0.006, 0.002), M.rubber, pack, [0, -0.004, 0.001]);
  for (const x of [-0.068, 0.068]) for (const y of [-0.036, 0.04]) screw(pack, M, x, y, 0, 0.0029);
  const gauge = document.createElement('canvas');
  gauge.width = 384; gauge.height = 192;
  cockpit.gctx = gauge.getContext('2d');
  cockpit.gtex = new THREE.CanvasTexture(gauge);
  cockpit.gtex.colorSpace = THREE.SRGBColorSpace;
  const display = IM({ color: 0x08090a, rough: 0.48, ao: 0.3, emap: cockpit.gtex });
  mesh(new THREE.PlaneGeometry(0.126, 0.063), display, pack, [0, -0.004, 0.0052]);
  cockpit.leds = [];
  for (let i = 0; i < 10; i++) {
    const x = (i - 4.5) * 0.0117;
    mesh(cap(0.0051, 0.002, 16), M.anod, pack, [x, 0.039, 0.001], front);
    const lens = IM({ color: i < 4 ? 0x163025 : i < 7 ? 0x432810 : 0x481411, rough: 0.2 });
    cockpit.leds.push(mesh(cap(0.004, 0.003, 16), lens, cluster, [x, 0.039, 0.002], front));
  }
  cluster.add(batchRigid(pack));
}

export function drawGauges(cockpit, car, time) {
  const g = cockpit.gctx;
  const gear = car.gear === 0 ? 'R' : String(car.gear), speed = Math.round(Math.abs(car.u) * 3.6);
  const charge = Math.round(12 * car.boost), rpm = Math.round(car.rpm / 100);
  const pulse = car.boosting && Math.sin(time * 30) > 0;
  const key = [gear, speed, rpm, charge, pulse].join('/');
  if (cockpit.lastG === key) return;
  cockpit.lastG = key;
  g.fillStyle = '#242c34'; g.fillRect(0, 0, 384, 192);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'italic bold 190px Arial, sans-serif';
  g.fillStyle = gear === 'R' ? '#ed9a5f' : '#ced8dd';
  g.fillText(gear, 78, 110);
  g.font = 'bold 85px Arial, sans-serif'; g.fillStyle = '#ccd6da';
  g.fillText(speed, 263, 57);
  g.font = 'bold 24px Arial, sans-serif'; g.fillStyle = '#89989e'; g.fillText('KM/H', 263, 105);
  g.fillStyle = '#11171b'; g.fillRect(163, 8, 3, 176);
  g.fillStyle = '#8b979c'; g.fillText('BOOST', 263, 142);
  for (let i = 0; i < 12; i++) {
    g.fillStyle = i >= charge ? '#0f1518' : pulse ? '#b2ffff' : '#40a297';
    g.fillRect(177 + i * 15, 163, 12, 15);
  }
  g.fillStyle = rpm >= 72 ? '#d75029' : '#6f8889';
  g.fillRect(6, 179, Math.min(145, rpm * 1.86), 5);
  cockpit.gtex.needsUpdate = true;
}

// A bent, bead-blasted plate with real lightening holes and bevelled rims.
function spokePlate() {
  const outline = new THREE.Shape();
  outline.moveTo(0.026, -0.031);
  outline.bezierCurveTo(0.055, -0.011, 0.064, -0.017, 0.105, -0.016);
  outline.quadraticCurveTo(0.139, -0.016, 0.163, -0.023);
  outline.lineTo(0.163, 0.023);
  outline.bezierCurveTo(0.11, 0.011, 0.054, 0.009, 0.026, 0.031);
  outline.closePath();
  for (const x of [0.067, 0.092]) {
    const hole = new THREE.Path();
    hole.absarc(x, 0, 0.009, 0, 2 * Math.PI, false);
    outline.holes.push(hole);
  }
  const g = new THREE.ExtrudeGeometry(outline, {
    depth: 0.005, bevelSegments: 2, bevelSize: 0.001, bevelThickness: 0.001, curveSegments: 12,
  });
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    p.setZ(i, p.getZ(i) - 0.057 + 0.37 * (p.getX(i) - 0.03));
  }
  g.computeVertexNormals();
  return g;
}

export function wheelRim(spin, M, tex, Arc, radius) {
  const full = Math.PI * 2;
  const profile = a => 0.017 + 0.0025 * Math.exp(-10 * Math.sin(a) ** 2);
  mesh(sweep(new Arc(radius, 0, full), { seg: 144, rad: 20, up: [0, 0, 1], vRep: 7,
    r: t => [profile(t * full) * 1.16, profile(t * full)] }), M.suede, spin);
  const yellow = IM({ map: tex.alcA, color: 0xe6ae31, rough: 0.85, rep: [1.5, 1], mapAmt: 0.25 });
  mesh(sweep(new Arc(radius, Math.PI / 2 - 0.064, Math.PI / 2 + 0.064), {
    seg: 8, rad: 20, up: [0, 0, 1], r: [0.0203, 0.01755],
  }), yellow, spin);
  // Contrasting binding on the inside of the rim. Each little crossing
  // follows the changing section of the hand grips.
  const thread = IM({ color: 0x83817a, rough: 0.85 });
  const stitches = 166;
  const point = (a, phase) => {
    const r = profile(a), d = radius - Math.cos(phase) * r;
    return [Math.cos(a) * d, Math.sin(a) * d, Math.sin(phase) * r * 1.16];
  };
  for (let i = 0; i < stitches; i++) {
    const a = i / stitches * full;
    const path = [point(a, 0.46), point(a + 0.015, 0.65), point(a + 0.03, 0.46)];
    mesh(sweep(path, { r: 0.00055, seg: 2, rad: 4 }), thread, spin);
  }
  const plate = IM({ color: 0x50555a, metal: 0.63, rough: 0.37, map: tex.alcA, rep: [4, 9], mapAmt: 0.12 });
  const blue = IM({ color: 0x185485, rough: 0.5 });
  const spoke = spokePlate();
  for (const [a, button] of [[-0.03, blue], [Math.PI + 0.03, M.red], [-Math.PI / 2, null]]) {
    const part = mesh(spoke, plate, spin, null, [0, 0, a]);
    if (button) {
      mesh(cap(0.013, 0.006), M.rubber, part, [0.127, 0, -0.014], [Math.PI / 2, 0, 0.34]);
      mesh(lathe([[0.0105, 0], [0.0105, 0.005], [0.009, 0.007], [0, 0.008]], 24),
        button, part, [0.126, 0, -0.012], [Math.PI / 2, 0, 0.34]);
    }
  }
  mesh(lathe([[0.047, 0], [0.049, 0.021], [0.049, 0.025], [0.047, 0.027], [0, 0.027]], 64),
    plate, spin, [0, 0, -0.07], front);
  for (let i = 0; i < 6; i++) {
    const a = (i + 0.5) / 6 * full;
    const x = Math.cos(a) * 0.039, y = Math.sin(a) * 0.039;
    mesh(cap(0.0064, 0.002, 18), M.rubber, spin, [x, y, -0.0425], front);
    screw(spin, M, x, y, -0.042, 0.0049);
  }
  mesh(new THREE.TorusGeometry(0.026, 0.003, 10, 48), M.anod, spin, [0, 0, -0.042]);
  mesh(cap(0.025, 0.004, 48), M.carbonF, spin, [0, 0, -0.042], front);
  batchRigid(spin);
}
