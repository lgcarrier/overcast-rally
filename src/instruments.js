// Cockpit hard points in metres. The instrument pack is attached to the
// column. Only the rim and its controls spin with the shaft.
import * as THREE from 'three';
import { interiorMaterial as IM } from './shaders.js';
import { sweep, roundedBox, lathe, mesh, batchRigid } from './cockpit_geo.js';

const front = [Math.PI / 2, 0, 0];
const cap = (r, h, n = 24) => new THREE.CylinderGeometry(r, r, h, n);
function screw(parent, M, x, y, z, radius = 0.004) {
  // Counterbore, turned chamfer, deep hex socket.
  mesh(cap(radius * 1.28, 0.001, 16), M.rubber, parent, [x, y, z + 0.0004], front);
  mesh(lathe([[radius, 0], [radius, 0.0017], [radius * 0.83, 0.0023], [0, 0.0023]], 16),
    M.alu, parent, [x, y, z + 0.0004], front);
  mesh(cap(radius * 0.51, 0.0005, 6), M.rubber, parent, [x, y, z + 0.0026], front);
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
  function label(text, x, y, color = '#787f81', size = 34) {
    g.save();
    g.scale(0.00025, -0.00025);
    g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold ' + size + 'px Arial, sans-serif'; g.fillText(text, x * 4000, -y * 4000);
    g.restore();
  }
  for (const y of [0.033, -0.036]) {
    g.fillStyle = '#35383a'; g.fillRect(-0.095, y, 0.19, 0.0009);
    g.fillStyle = '#6d7372'; g.fillRect(-0.095, y, 0.008, 0.0009);
    g.fillRect(0.087, y, 0.008, 0.0009);
  }
  const print = new THREE.CanvasTexture(canvas);
  print.colorSpace = THREE.SRGBColorSpace; print.anisotropy = 4;
  mesh(roundedBox(0.216, 0.27, 0.07, 0.01), M.dark, panel, [0, 0, -0.041]);
  mesh(roundedBox(0.211, 0.261, 0.012, 0.005), M.cage, panel, [0, 0, -0.0065]);
  const face = IM({ color: 0x36393b, map: tex.carA, nmap: tex.carN, rep: [2.7, 3.4], mapAmt: 0.44, ns: 0.49, rough: 0.43, emap: print });
  mesh(new THREE.PlaneGeometry(0.2, 0.25), face, panel);
  for (const x of [-0.092, 0.092]) for (const y of [-0.116, 0.116]) screw(panel, M, x, y, 0);

  const toggle = (x, y, up) => {
    mesh(cap(0.011, 0.004), M.rubber, panel, [x, y, 0.002], front);
    mesh(cap(0.009, 0.004, 6), M.alu, panel, [x, y, 0.005], front);
    mesh(cap(0.0061, 0.003), M.anod, panel, [x, y, 0.007], front);
    const lever = lathe([[0.0035, 0], [0.0025, 0.009], [0.003, 0.019], [0.003, 0.021], [0, 0.022]], 12);
    const stem = mesh(lever, M.alu, panel, [x, y, 0.008], [up ? 0.86 : 2.28, 0, 0]);
    mesh(lathe([[0.0033, 0.014], [0.0037, 0.015], [0.0037, 0.023], [0.0024, 0.024], [0, 0.024]], 12),
      up ? M.white : M.cage, stem);
  };
  const button = (x, y, mat, scale = 1) => {
    mesh(cap(0.015 * scale, 0.005), M.rubber, panel, [x, y, 0.0025], front);
    const bezel = lathe([[0.0136, 0.004], [0.0136, 0.008], [0.0123, 0.009], [0.0107, 0.009], [0.0107, 0.004]], 24);
    mesh(bezel, M.cage, panel, [x, y, 0], front, [scale, 1, scale]);
    const push = lathe([[0.0102, 0.004], [0.0102, 0.012], [0.009, 0.014], [0, 0.0146]], 24);
    mesh(push, mat, panel, [x, y, 0], front, [scale, 1, scale]);
  };
  toggle(-0.062, 0.079, true);
  // Anodized ears protect the ignition toggle from a glancing glove.
  for (const x of [-0.076, -0.048]) {
    mesh(roundedBox(0.0045, 0.043, 0.024, 0.002, 2), M.anodRed, panel, [x, 0.079, 0.012]);
  }
  button(0, 0.079, M.dark, 1.25);
  const amber = IM({ color: 0x9c5d17, emissive: 0xc26e16 });
  mesh(new THREE.TorusGeometry(0.014, 0.0014, 6, 36), amber, panel, [0, 0.079, 0.009]);
  for (const x of [-0.024, 0.024]) {
    mesh(sweep([[x, 0.058, 0], [x, 0.061, 0.025], [x, 0.096, 0.025], [x, 0.1, 0]], { seg: 14, rad: 8, r: 0.0021 }), M.alu, panel);
  }
  button(0.062, 0.079, M.anodRed, 1.62);
  const kill = mesh(roundedBox(0.047, 0.011, 0.016, 0.003, 2), M.red, panel, [0.062, 0.079, 0.021], [0, 0, 0.53]);
  mesh(new THREE.BoxGeometry(0.008, 0.0024, 0.0008), M.white, kill, [0.017, 0, 0.008]);
  g.strokeStyle = '#823021'; g.lineWidth = 0.002;
  g.beginPath(); g.arc(0.062, 0.079, 0.029, 0.51, 2.63); g.stroke();
  label('OFF', 0.034, 0.103, '#874531', 24);
  label('ON', 0.09, 0.103, '#757c7b', 24);
  label('I', -0.062, 0.111, '#8c908a', 29);
  ['IGN', 'START', 'CUT'].forEach((name, i) => label(name, (i - 1) * 0.062, 0.046));
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.047;
    toggle(x, 0.001, i % 2 === 0);
    button(x, -0.069, i === 3 ? M.red : M.anod);
    label(['WIPER', 'PUMP', 'FAN', 'FOG'][i], x, -0.023);
    label(['LIGHT', 'MODE', 'AUX', 'MAP'][i], x, -0.097);
    for (const y of [0.022, -0.049]) {
      const lamp = ['#d69235', '#151818', '#27947c', '#1a1c1c'][y > 0 ? i : (i + 2) % 4];
      g.fillStyle = lamp;
      g.shadowColor = lamp; g.shadowBlur = 17;
      g.fillRect(x - 0.0055, y, 0.011, 0.0036);
      g.shadowBlur = 0;
    }
  }
}

// The outlet sits proud of the dash. A broad radiused lip rolls into the
// dark duct and the vanes sit several millimetres behind it.
function airVent(dash, M, x) {
  const vent = new THREE.Group();
  dash.add(vent);
  vent.position.set(x, 0.697, -0.508);
  vent.rotation.set(-0.085, -0.075 * Math.sign(x), 0);
  mesh(cap(0.071, 0.018, 48), M.rubber, vent, [0, 0, -0.002], front);
  mesh(lathe([[0.073, -0.023], [0.073, 0.012], [0.071, 0.017], [0.066, 0.019], [0.062, 0.018],
    [0.058, 0.014], [0.058, 0.005]], 40), M.anod, vent, null, front);
  mesh(new THREE.TorusGeometry(0.065, 0.0016, 6, 48), M.alu, vent, [0, 0, 0.019]);
  mesh(new THREE.TorusGeometry(0.073, 0.0023, 6, 48), M.rubber, vent, [0, 0, 0.007]);
  for (let i = -3; i <= 3; i++) {
    const l = 2 * Math.sqrt(0.058 ** 2 - (i * 0.015) ** 2);
    mesh(new THREE.BoxGeometry(l, 0.0035, 0.009), M.cage, vent, [0, i * 0.015, 0.011], [-0.28, 0, 0]);
  }
  mesh(roundedBox(0.032, 0.009, 0.015, 0.003, 2), M.anod, vent, [0, 0, 0.019]);
  mesh(new THREE.BoxGeometry(0.016, 0.0018, 0.001), M.alu, vent, [0, 0, 0.0265]);
}

// Recessed crew intercom with two gain dials, strain reliefs and a pair
// of leads tucked behind the lower trim.
function intercom(dash, M) {
  const radio = new THREE.Group();
  radio.position.set(0.323, 0.703, -0.503);
  radio.rotation.x = -0.095;
  dash.add(radio);
  mesh(roundedBox(0.224, 0.128, 0.067, 0.013, 3), M.rubber, radio, [0, 0, -0.024]);
  mesh(roundedBox(0.217, 0.122, 0.012, 0.005, 2), M.cage, radio, [0, 0, 0.005]);
  const c = document.createElement('canvas');
  c.width = 832; c.height = 448;
  const g = c.getContext('2d');
  g.fillStyle = '#191d20'; g.fillRect(0, 0, c.width, c.height);
  g.textAlign = 'center'; g.font = 'bold 32px Arial, sans-serif';
  g.fillStyle = '#c8ccc7'; g.fillText('INTERCOM', 416, 108);
  for (const side of [-1, 1]) {
    const x = 0.056 * side;
    g.fillText(side < 0 ? 'DRIVER' : 'NAV', 416 + x * 4000, 247);
    for (let i = -5; i <= 5; i++) {
      g.save(); g.translate(416 + x * 4000, 124); g.rotate(i * 0.432);
      g.fillRect(-3, -97, 6, i % 5 ? 11 : 18);
      g.restore();
    }
    for (const y of [-0.046, 0.046]) screw(radio, M, 0.094 * side, y, 0.011);
    mesh(cap(0.018, 0.009), M.anod, radio, [x, 0.025, 0.016], front);
    const profile = [[0.015, 0], [0.016, 0.003], [0.016, 0.019], [0.013, 0.021], [0, 0.021]];
    const knob = lathe(profile, 40);
    const p = knob.attributes.position;
    for (let i = 0; i < p.count; i++) {
      if (Math.floor(i / profile.length) % 2) p.setXYZ(i, p.getX(i) * 0.90, p.getY(i), p.getZ(i) * 0.90);
    }
    knob.computeVertexNormals();
    const dial = mesh(knob, M.cage, radio, [x, 0.025, 0.020], [Math.PI / 2, 0, -side * 0.56, 'ZXY']);
    mesh(new THREE.BoxGeometry(0.0025, 0.001, 0.010), M.white, dial, [0, 0.021, -0.008]);
    mesh(cap(0.013, 0.012, 6), M.alu, radio, [x, -0.028, 0.017], front);
    mesh(lathe([[0.010, 0], [0.010, 0.012], [0.008, 0.016], [0.008, 0.026], [0.005, 0.030]], 16),
      M.dark, radio, [x, -0.028, 0.023], front);
    mesh(cap(0.009, 0.005, 16), side < 0 ? M.anodRed : M.cage, radio, [x, -0.028, 0.040], front);
    const cable = [[x, -0.028, 0.049], [x, -0.035, 0.076], [x * 0.8, -0.087, 0.092],
      [x * 0.3, -0.139, 0.060], [x * 0.25, -0.152, -0.025]];
    mesh(sweep(cable, { seg: 20, rad: 9, r: 0.0045 }), M.dark, radio);
  }
  // The co-driver's coiled lead plugs into the larger centre socket.
  mesh(cap(0.014, 0.011, 6), M.alu, radio, [0, -0.032, 0.017], front);
  mesh(lathe([[0.012, 0], [0.012, 0.015], [0.011, 0.022], [0.010, 0.031], [0, 0.031]], 20),
    M.dark, radio, [0, -0.032, 0.021], front);
  mesh(cap(0.0123, 0.004, 18), M.anodRed, radio, [0, -0.032, 0.036], front);
  const legend = new THREE.CanvasTexture(c);
  legend.colorSpace = THREE.SRGBColorSpace; legend.anisotropy = 4;
  const face = IM({ map: legend, direct: true, color: 0xffffff, rough: 0.42 });
  mesh(new THREE.PlaneGeometry(0.208, 0.112), face, radio, [0, 0, 0.0111]);
  mesh(roundedBox(0.070, 0.028, 0.036, 0.006, 2), M.rubber, radio, [0, -0.15, -0.014]);
}

// A bias-cut gaiter seals each 42 mm cage tube where it pierces the
// sloping pad. The inner opening rises and moves aft with the hoop.
function cageSeal(dash, M, side) {
  const boot = lathe([[0.051, -0.007], [0.051, 0.003], [0.049, 0.006], [0.039, 0.006],
    [0.036, 0.005], [0.033, 0.007], [0.027, 0.016], [0.024, 0.017], [0.020, 0.016]], 36);
  const p = boot.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    p.setXYZ(i, x, y - 0.11 * x * side, z * 1.12 + 0.55 * y);
  }
  boot.computeVertexNormals();
  mesh(boot, M.rubber, dash, [side * 0.692, 0.862, -0.903]);
}

export function dashboard(parent, M, tex, gridGeometry) {
  const dash = new THREE.Group();
  const contour = new THREE.CatmullRomCurve3([
    [-1.08, 0.878], [-0.89, 0.874], [-0.68, 0.863], [-0.584, 0.852],
    [-0.55, 0.839], [-0.531, 0.808], [-0.524, 0.764], [-0.509, 0.56], [-0.59, 0.35],
  ].map(([z, y]) => new THREE.Vector3(0, y, z)));
  const height = x => 0.036 * (x / 0.82) ** 6;
  // The driver's instrument binnacle is moulded into the flocked pad.
  // Taper its rise back to the standard profile at the demister slots.
  const brow = x => 0.057 / (1 + ((x + 0.36) / 0.185) ** 6);
  const rise = (x, y, z) => brow(x) * THREE.MathUtils.smoothstep(z, -0.82, -0.60)
    * THREE.MathUtils.smoothstep(y, 0.72, 0.85);
  const profile = Array.from({ length: 41 }, (_, i) => contour.getPointAt(i / 40));
  mesh(gridGeometry(64, 40, (u, v, out) => {
    const x = 1.64 * (u - 0.5), p = profile[Math.round(v * 40)];
    const lift = rise(x, p.y, p.z);
    return out.set(x, p.y - height(x) + lift, p.z + 0.43 * lift);
  }), M.dash, dash);
  // Wrapped pad edge and the rubber seal at the windscreen.
  for (const [y, z, r, mat] of [[0.805, -0.53, 0.0035, M.rubber], [0.878, -1.022, 0.008, M.rubber]]) {
    const pts = Array.from({ length: 49 }, (_, i) => {
      const x = (i - 24) / 30, lift = rise(x, y, z);
      return [x, y - height(x) + lift, z === -1.022 ? z + 0.058 * (x / 0.8) ** 2 : z + 0.43 * lift];
    });
    mesh(sweep(pts, { seg: 76, rad: 8, r }), mat, dash);
  }
  // The piping follows the changing section of the brow. Each lockstitch
  // arches over the fabric, leaving a small gap at both pierce points.
  const thread = IM({ color: 0xa08672, rough: 0.88 });
  for (let i = -100; i < 100; i++) {
    const path = [0, 1, 2].map(j => {
      const x = i * 0.008 + j * 0.003, lift = rise(x, 0.814, -0.532);
      return [x, 0.814 - height(x) + lift, -0.532 + 0.43 * lift + (j === 1 ? 0.0012 : 0)];
    });
    mesh(sweep(path, { seg: 2, rad: 4, r: 0.00065 }), thread, dash);
  }
  // Defroster channels and the two recessed louvred cabin vents.
  for (const side of [-1, 1]) {
    cageSeal(dash, M, side);
    const ventX = side * 0.265;
    const slot = mesh(roundedBox(0.384, 0.009, 0.039, 0.004, 2), M.dark, dash,
      [ventX, 0.871, -0.82], [0.05, 0, 0]);
    mesh(new THREE.BoxGeometry(0.358, 0.002, 0.029), M.rubber, slot, [0, 0.004, 0]);
    for (let i = -8; i <= 8; i++) mesh(new THREE.BoxGeometry(0.002, 0.004, 0.029), M.anod, slot, [i * 0.021, 0.005, 0]);
    mesh(new THREE.BoxGeometry(0.358, 0.003, 0.003), M.cage, slot, [0, 0.006, 0]);
    airVent(dash, M, side < 0 ? -0.472 : 0.548);
  }
  switchPanel(dash, M, tex);
  intercom(dash, M);
  parent.add(batchRigid(dash));
}

export function instruments(cockpit, wheel, M) {
  const cluster = new THREE.Group();
  cluster.position.set(-0.009, 0.125, -0.15);
  wheel.add(cluster);
  const pack = new THREE.Group();
  mesh(roundedBox(0.093, 0.095, 0.05, 0.01), M.anod, pack, [0.016, -0.077, -0.029]);
  mesh(roundedBox(0.153, 0.100, 0.048, 0.009), M.carbonF, pack, [0, 0.003, -0.026]);
  mesh(roundedBox(0.152, 0.098, 0.010, 0.004), M.cage, pack, [0, 0.003, -0.0045]);
  mesh(roundedBox(0.137, 0.074, 0.006, 0.002), M.rubber, pack, [0, -0.005, 0.001]);
  // Overhanging glare shield, cooling ribs and a continuous lamp recess.
  mesh(roundedBox(0.157, 0.005, 0.029, 0.002, 2), M.anod, pack, [0, 0.052, 0.001]);
  mesh(roundedBox(0.120, 0.013, 0.006, 0.002, 2), M.rubber, pack, [0, 0.040, 0.001]);
  for (const side of [-1, 1]) {
    for (const y of [-0.037, 0.041]) screw(pack, M, side * 0.071, y, 0.0005, 0.003);
    for (let i = 0; i < 5; i++) {
      mesh(new THREE.BoxGeometry(0.006, 0.056, 0.0026), M.anod, pack, [side * 0.077, 0.001, -0.010 - i * 0.006]);
    }
  }
  const gauge = document.createElement('canvas');
  gauge.width = 384; gauge.height = 192;
  cockpit.gctx = gauge.getContext('2d');
  const glass = cockpit.gctx.createLinearGradient(0, 0, 50, 192);
  glass.addColorStop(0, '#182124'); glass.addColorStop(1, '#0b1013');
  cockpit.gaugeGlass = glass;
  cockpit.gtex = new THREE.CanvasTexture(gauge);
  cockpit.gtex.colorSpace = THREE.SRGBColorSpace;
  cockpit.gtex.anisotropy = 4;
  const display = IM({ color: 0x08090a, rough: 0.18, ao: 0.55, emap: cockpit.gtex });
  mesh(new THREE.PlaneGeometry(0.131, 0.0655), display, pack, [0, -0.005, 0.0042]);
  cockpit.leds = [];
  for (let i = 0; i < 10; i++) {
    const x = (i - 4.5) * 0.0117;
    mesh(cap(0.0051, 0.002, 16), M.anod, pack, [x, 0.040, 0.004], front);
    const lens = IM({ color: i < 4 ? 0x163025 : i < 7 ? 0x432810 : 0x481411, rough: 0.2 });
    cockpit.leds.push(mesh(lathe([[0.004, 0], [0.004, 0.002], [0.003, 0.0032], [0, 0.0035]], 16),
      lens, cluster, [x, 0.040, 0.0045], front));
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
  g.fillStyle = cockpit.gaugeGlass; g.fillRect(0, 0, 384, 192);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'bold 194px Arial, sans-serif';
  g.fillStyle = gear === 'R' || rpm >= 72 ? '#f56534' : '#efb44c';
  g.fillText(gear, 78, 102);
  g.font = 'bold 91px Arial, sans-serif'; g.fillStyle = '#cfdbde';
  g.fillText(speed, 269, 57);
  g.font = 'bold 27px Arial, sans-serif'; g.fillStyle = '#818e90'; g.fillText('KM/H', 269, 106);
  g.fillStyle = '#374244'; g.fillRect(156, 6, 3, 180);
  g.fillStyle = '#748785'; g.fillText('BOOST', 269, 142);
  for (let i = 0; i < 12; i++) {
    g.fillStyle = i >= charge ? '#273235' : pulse ? '#b2ffff' : '#32a595';
    g.fillRect(169 + i * 17, 161, 14, 20);
  }
  for (let i = 0; i < 13; i++) {
    g.fillStyle = i >= rpm / 6 ? '#273235' : i < 11 ? '#74898d' : '#e45125';
    g.fillRect(8 + i * 11, 173, 9, 8);
  }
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
  const yellow = IM({ map: tex.alcA, nmap: tex.alcN, color: 0xe6ae31, rough: 0.78, rep: [1.5, 1], mapAmt: 0.38 });
  mesh(sweep(new Arc(radius, Math.PI / 2 - 0.064, Math.PI / 2 + 0.064), {
    seg: 8, rad: 20, up: [0, 0, 1], r: [0.0203, 0.01755],
  }), yellow, spin);
  // Turned edges of the leather centre marker.
  for (const side of [-1, 1]) {
    const a = Math.PI / 2 + side * 0.067;
    mesh(new THREE.TorusGeometry(0.0174, 0.0009, 5, 28), M.leather, spin,
      [radius * Math.cos(a), radius * Math.sin(a), 0], [Math.PI / 2, 0, a, 'ZXY'], [1, 1.16, 1]);
  }
  // Contrasting binding on the inside of the rim. Each little crossing
  // follows the changing section of the hand grips.
  const thread = IM({ color: 0xa19b89, rough: 0.85 });
  const stitches = 166;
  const point = (a, phase) => {
    const r = profile(a), d = radius - Math.cos(phase) * r;
    return [Math.cos(a) * d, Math.sin(a) * d, Math.sin(phase) * r * 1.16];
  };
  for (let i = 0; i < stitches; i++) {
    const a = i / stitches * full;
    const path = [point(a, 0.4), point(a + 0.016, 0.68), point(a + 0.033, 0.4)];
    mesh(sweep(path, { r: 0.00063, seg: 2, rad: 4 }), thread, spin);
  }
  const plate = IM({ color: 0x41444a, metal: 0.64, rough: 0.34, map: tex.alcA, rep: [4, 9], mapAmt: 0.18 });
  const blue = IM({ color: 0x185485, rough: 0.29 });
  const spoke = spokePlate();
  for (const [a, button] of [[-0.03, blue], [Math.PI + 0.03, M.red], [-Math.PI / 2, null]]) {
    const part = mesh(spoke, plate, spin, null, [0, 0, a]);
    if (!button) continue;
    // The machined socket face lies in the slope of the dished spoke.
    const pod = new THREE.Group();
    pod.position.set(0.127, 0, -0.016); pod.rotation.y = -Math.atan(0.37);
    part.add(pod);
    mesh(cap(0.015, 0.005), M.rubber, pod, [0, 0, 0.002], front);
    mesh(lathe([[0.014, 0.002], [0.014, 0.007], [0.0128, 0.0085], [0.011, 0.0085], [0.0107, 0.006]], 24),
      M.cage, pod, null, front);
    mesh(lathe([[0.0103, 0.004], [0.0103, 0.010], [0.009, 0.0115], [0, 0.012]], 24), button, pod, null, front);
  }
  mesh(lathe([[0.047, 0], [0.049, 0.021], [0.049, 0.025], [0.047, 0.027], [0, 0.027]], 64),
    plate, spin, [0, 0, -0.07], front);
  for (let i = 0; i < 6; i++) {
    const a = (i + 0.5) / 6 * full;
    const x = Math.cos(a) * 0.039, y = Math.sin(a) * 0.039;
    screw(spin, M, x, y, -0.043, 0.0049);
  }
  mesh(new THREE.TorusGeometry(0.048, 0.001, 6, 64), M.cage, spin, [0, 0, -0.044]);
  mesh(lathe([[0.031, 0], [0.031, 0.004], [0.028, 0.008], [0.025, 0.008], [0.025, 0.004]], 48),
    M.anod, spin, [0, 0, -0.043], front);
  mesh(new THREE.TorusGeometry(0.0256, 0.001, 6, 48), M.alu, spin, [0, 0, -0.035]);
  mesh(cap(0.025, 0.006, 48), M.carbonF, spin, [0, 0, -0.039], front);
  // Raised inlay in the recessed carbon horn cap, a pair of mountain ridges.
  for (const [points, mat] of [
    [[[-18, -6], [-6, 9], [-1, 3], [-4, -1], [-6, 2], [-12, -6]], M.white],
    [[[-8, -6], [5, 11], [18, -6], [12, -6], [5, 4], [-2, -6]], M.white],
    [[[1, -6], [5, 0], [9, -6]], yellow],
  ]) {
    const ridge = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x / 1000, y / 1000)));
    mesh(new THREE.ExtrudeGeometry(ridge, { depth: 0.001, bevelEnabled: false }), mat, spin, [0, 0, -0.036]);
  }
  batchRigid(spin);
}
