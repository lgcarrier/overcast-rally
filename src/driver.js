// Passenger camera foreground. The arms belong to the steering rig in cockpit.js.
// Dimensions below are in metres, modelled around the crown and shoulder pivots.
import * as THREE from 'three';
import { interiorMaterial } from './shaders.js';
import { batchRigid, blob, mesh, roundedBox, sweep } from './cockpit_geo.js';

function racingStripe() {
  const c = document.createElement('canvas');
  c.width = 1536; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#191c20'; g.fillRect(0, 0, c.width, c.height);
  // Wrapped from the nape around both cheeks. Fine keylines taper at the chin.
  for (let side = 0; side < 2; side++) {
    g.save();
    if (side) { g.translate(c.width, 0); g.scale(-1, 1); }
    g.fillStyle = '#bfc0b6';
    g.beginPath(); g.moveTo(-2, 210); g.bezierCurveTo(326, 201, 450, 386, 770, 401);
    g.lineTo(770, 499); g.lineTo(-2, 499); g.closePath(); g.fill();
    g.fillStyle = '#861416';
    g.beginPath(); g.moveTo(-2, 214); g.bezierCurveTo(326, 205, 450, 391, 770, 405);
    g.lineTo(770, 499); g.lineTo(-2, 499); g.closePath(); g.fill();
    g.fillStyle = '#e0ded5';
    g.beginPath(); g.moveTo(-2, 320); g.bezierCurveTo(245, 319, 393, 416, 640, 436);
    g.bezierCurveTo(346, 439, 216, 361, -2, 381); g.closePath(); g.fill();
    g.fillStyle = '#1b1d1e';
    g.beginPath(); g.moveTo(-2, 354); g.bezierCurveTo(250, 341, 356, 431, 642, 436);
    g.bezierCurveTo(320, 440, 222, 365, -2, 365); g.closePath(); g.fill();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// Transverse sections from the rubber lower lip to the crown. The chin projects
// forward while the rear edge curves up to clear the collar.
const contour = new THREE.CatmullRomCurve3([
  [-125,108,160],[-117,114,175],[-83,124,165],[-43,131,146],
  [-14,134,139],[23,134,138],[59,127,135],[90,110,118],
  [114,82,88],[130,47,51],[136,1,1],
].map(([y,w,f]) => new THREE.Vector3(y,w,f)));
const back = [102,110,126,139,146,147,138,117,91,54,1];
function shellPoint(a, t, lift = 0) {
  const { x: y, y: w, z: f } = contour.getPoint(t);
  const i = Math.min(9, Math.floor(t * 10));
  const rear = THREE.MathUtils.lerp(back[i], back[i+1], t*10-i);
  const ca = Math.cos(a);
  const chin = (1-t)**3;
  return new THREE.Vector3(
    Math.sin(a)*(w+lift),
    y + 24*(1-ca)*chin,
    -ca*((ca > 0 ? f : rear) + lift)
  ).multiplyScalar(0.001);
}

function curvedPanel(cols, rows, shape) {
  const pos = [], uv = [], index = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const u = i/cols, v = j/rows;
    const point = shape(u,v);
    pos.push(point.x, point.y, point.z); uv.push(u,v);
    if (i && j) {
      const d = j*(cols+1)+i, b = d-cols-1;
      index.push(b-1,d-1,b,b,d-1,d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(index); g.computeVertexNormals();
  return g;
}
export function helmet(M, material) {
  const h = new THREE.Group();
  const shell = material ?? interiorMaterial({color: 0xffffff, direct: true, map: racingStripe(), rough: 0.28, ao: 0.46, lacquer: true });
  mesh(curvedPanel(96,48,(u,v) => shellPoint((u*2-1)*Math.PI,v)), shell, h);
  const bead = (fn,r,mat) => mesh(sweep(Array.from({length:49}, (_,i) => fn(i/48)), {seg:96, rad:8, r}), mat, h);
  bead(u => shellPoint((u*2-1)*Math.PI,0,1),0.0042,M.rubber);
  bead(u => shellPoint((u*2-1)*Math.PI,0.033,1),0.0013,M.dark);
  const visor = (u,v) => {
    const a = (u*2-1)*1.86;
    const fade = THREE.MathUtils.smoothstep(Math.abs(a),1.22,1.84);
    return shellPoint(a, THREE.MathUtils.lerp(0.30+0.105*fade, 0.58-0.078*fade,v), 6.6+Math.sin(v*Math.PI)*2.5);
  };
  mesh(curvedPanel(56,12,visor), interiorMaterial({ color:0x070a0e, rough:0.075, metal:0.18, lacquer:true }), h);
  bead(u => visor(u,0),0.0026,M.rubber); bead(u => visor(u,1),0.002,M.rubber);
  // Follow the lens cutout all the way back to the hinges. The rolled
  // brow blends into the shell rather than intersecting the upper seal.
  mesh(curvedPanel(56,9,(u,v) => {
    const a = (u*2-1)*1.86;
    const fade = THREE.MathUtils.smoothstep(Math.abs(a),1.22,1.84);
    const lip = 4.6*Math.sin(Math.PI*v)*Math.max(0,Math.cos(a));
    return shellPoint(a, 0.58-0.078*fade+v*(0.074-0.042*fade), (1-v)*6.8+lip);
  }), M.rubber, h);
  for (const side of [-1,1]) {
    const bolt = (x,y,z,r,d,mat,n=32) => mesh(new THREE.CylinderGeometry(r,r,d,n),mat,h,[side*x,y,z],[0,0,Math.PI/2]);
    bolt(0.135,-0.001,0.028,0.021,0.012,M.rubber);
    bolt(0.142,-0.001,0.028,0.015,0.005,M.anod);
    bolt(0.145,-0.001,0.028,0.011,0.003,M.cage);
    mesh(roundedBox(0.0015,0.0022,0.014,0.0006,2),M.rubber,h,[side*0.147,-0.001,0.028],[0.32,0,0]);
    mesh(roundedBox(0.012,0.021,0.052,0.005,3),M.dark,h,[side*0.123,-0.057,0.029],[0.18,side*0.16,0]);
    bolt(0.13,-0.057,0.02,0.009,0.006,M.cage,6);
    bolt(0.134,-0.057,0.02,0.005,0.003,M.rubber,6);
    // Recessed diagonal intake slots above the chin.
    for (let k=0;k<3;k++) {
      const a = side*(0.56+0.079*k);
      mesh(blob(0.0034,0.0105,0.002,12,8),M.rubber,h,shellPoint(a,0.23,0.55).toArray(),[0,-a,side*0.2,'YXZ']);
    }
  }
  batchRigid(h);
  return h;
}

export class Driver {
  constructor(M) {
    this.group = new THREE.Group();
    const body = new THREE.Group();
    this.group.add(body);
    body.position.y = -0.024;
    const tube = (points,options,material) => mesh(sweep(points,options),material,body);
    tube([[-0.36,0.65,0.51],[-0.36,0.84,0.475],[-0.36,0.94,0.46]], {
      rad:44, seg:22, up:[1,0,0], r:(t,a) => [0.185 + t*0.023 + 0.004*Math.cos(6*a+t*6),0.131+0.005*Math.cos(8*a+t*8)],roundEnd:true,capK:0.51
    },M.suit);
    tube([[-0.36,0.963,0.46],[-0.36,1.02,0.405],[-0.36,1.12,0.38]],{rad:36,r:0.082},M.strapB);
    for (const x of [-0.54,-0.18]) {
      const side = x < -0.36 ? -1 : 1;
      const arc = [[x,0.76,0.535],[x,0.92,0.491],[x,0.964,0.418],[x+side*0.012,0.922,0.345]];
      tube(arc,{up:[1,0,0],rad:32,seg:30,r:(t,a) => {
        const w = 0.082 + 0.008*Math.sin(t*Math.PI) + 0.002*Math.sin(12*a+8*t);
        return [w,w*0.92];
      },roundEnd:true,capK:0.72},M.suit);
      const path = [[x-side*0.04,0.73,0.646],[x-side*0.04,0.965,0.566],[x-side*0.04,1.046,0.444],[x-side*0.04,1.014,0.36],[x-side*0.04,0.808,0.305]];
      tube(path,{up:[1,0,0],seg:46,rad:12,r:[0.036,0.004]},M.strapB);
      tube(path,{up:[1,0,0],seg:46,rad:16,r:[0.028,0.0075]},M.strap);
      tube([[x+0.046,0.74,0.603],[x+0.046,0.94,0.561],[x+0.052,1.023,0.446],[x+0.054,0.969,0.305]],{seg:42,rad:6,r:0.0017},M.strapB);
    }
    batchRigid(body);
    this.head = helmet(M); this.group.add(this.head);
  }

  update(car, t) {
    const lateral = THREE.MathUtils.clamp(car.ay,-12,12);
    this.head.position.set(-0.364-lateral*0.0012,1.159+0.002*Math.sin(t*2.4)+car.bump*0.2,0.390+car.ax*0.001);
    this.head.rotation.set(-0.045+car.pitch*0.3,-0.086-car.steer*0.46+car.slip*0.24,-0.01+lateral*0.004,'YXZ');
  }
}
