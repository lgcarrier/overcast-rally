// Shoulder camera foreground. Dimensions in metres in the same cabin frame
// as the arm solver (+Y up, -Z ahead). Only the helmet tooling is in mm.
import * as THREE from 'three';
import { interiorMaterial } from './shaders.js';
import { batchRigid, blob, lathe, mesh, roundedBox, sweep } from './cockpit_geo.js';

const { lerp, clamp, smoothstep } = THREE.MathUtils;

function print(width, height, draw) {
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function racingStripe() {
  return print(2304, 768, g => {
    // Both cheeks from nape to chin, with a strip of exposed twill at
    // the temple. Keep the lettering readable on each side of the shell.
    g.scale(1.5, 1.5);
    g.fillStyle = '#24292e'; g.fillRect(0,0,1536,512);
    for (let side = 0; side < 2; side++) {
      g.save();
      if (side) { g.translate(1536, 0); g.scale(-1, 1); }
      g.save();
      g.beginPath(); g.moveTo(0,54); g.lineTo(636,183); g.lineTo(361,300); g.lineTo(0,244); g.closePath(); g.clip();
      g.fillStyle = '#181b1e'; g.fillRect(0,0,768,352);
      for (let y=54;y<300;y+=3) for (let x=0;x<636;x+=6) {
        g.fillStyle = '#2d3033'; g.fillRect(x+(y%4)*1.5,y,2.8,2.8);
      }
      g.restore();
      const stripe = (offset, color) => {
        g.fillStyle = color;
        g.beginPath(); g.moveTo(-2,189+offset);
        g.bezierCurveTo(302,184+offset,450,363+offset,770,381+offset);
        g.lineTo(770,502); g.lineTo(-2,502); g.closePath(); g.fill();
      };
      stripe(0,'#cab387'); stripe(2,'#222126'); stripe(7,'#e0e1d8'); stripe(17,'#af1820');
      g.fillStyle = '#dad8cc';
      g.beginPath(); g.moveTo(-2,328); g.bezierCurveTo(275,312,402,433,705,457);
      g.bezierCurveTo(385,455,223,338,-2,379); g.closePath(); g.fill();
      g.fillStyle = '#16191c';
      g.beginPath(); g.moveTo(-2,360); g.bezierCurveTo(259,330,366,450,708,457);
      g.lineTo(771,480); g.lineTo(771,512); g.lineTo(0,512); g.closePath(); g.fill();
      g.fillStyle = '#8e1015';
      g.beginPath(); g.moveTo(-2,384); g.bezierCurveTo(215,347,432,474,618,478);
      g.lineTo(-2,496); g.closePath(); g.fill();
      // Printed team mark follows the sweep of the upper keyline.
      g.translate(302,192); g.rotate(0.29); g.scale(0.74,0.74); g.transform(1,0,-0.17,1,0,0);
      g.fillStyle = '#eab243'; g.fillRect(-6,0,3,13);
      g.fillStyle = '#dedcd0'; g.font = '900 18px Arial, sans-serif'; g.fillText('OVERCAST',0,13,92);
      g.restore();
    }
    // The lower painted lip picks up small scuffs where it meets the collar.
    let seed = 42;
    const rand = () => ((seed = (Math.imul(1664525,seed)+1013904223)>>>0) / 4294967296);
    for (let i=0;i<980;i++) {
      g.fillStyle = i%3 ? 'rgba(230,219,200,.25)' : 'rgba(5,4,7,.4)';
      g.fillRect(rand()*1536,483-112*rand()**4,0.4+rand()**7*5,0.35+rand()*0.7);
    }
  });
}

// Transverse sections from the rolled rubber lip to the crown. The rear
// opening rides higher to clear the head and neck restraint.
const contour = new THREE.CatmullRomCurve3([
  [-125,108,160],[-117,114,175],[-83,124,169],[-43,131,147],
  [-14,134,139],[23,134,138],[59,127,135],[90,110,118],
  [114,82,88],[130,47,51],[136,1,1],
].map(([y,w,f]) => new THREE.Vector3(y,w,f)));
const back = [102,110,126,139,146,147,138,117,91,54,1];
function driverShell(a, t, lift = 0) {
  const { x: y, y: w, z: f } = contour.getPoint(t);
  const i = Math.min(9, Math.floor(t * 10));
  const rear = lerp(back[i], back[i+1], t*10-i);
  const ca = Math.cos(a);
  // A shallow moulded rib runs over the brow. Flatten the chin sides
  // under the shield before flaring out at the lower edge.
  const rib = 2.5 * Math.exp(-(((t-0.694+0.03*ca)/0.041)**2));
  const cheek = 3.8 * Math.exp(-(((t-0.25-0.058*ca)/0.053)**2)) * (1-ca*ca);
  const temple = Math.exp(-(((t-0.42-0.15*ca)/0.15)**2)) * (1-ca*ca);
  return new THREE.Vector3(
    Math.sin(a)*(w+lift+rib-cheek+1.6*temple),
    y + 24*(1-ca)*(1-t)**3,
    -ca*((ca > 0 ? f : rear) + lift + rib)
  ).multiplyScalar(0.001);
}

function curvedPanel(cols, rows, shape, closeTop = false) {
  const pos = [], uv = [], index = [];
  const last = closeTop ? rows-1 : rows;
  for (let j = 0; j <= last; j++) for (let i = 0; i <= cols; i++) {
    const u = i/cols, v = j/rows;
    const point = shape(u,v);
    pos.push(point.x, point.y, point.z); uv.push(u,v);
    if (i && j) {
      const d = j*(cols+1)+i, b = d-cols-1;
      index.push(b-1,d-1,b,b,d-1,d);
    }
  }
  // A closed dome ends in a triangle fan, not a ring of coincident vertices.
  if (closeTop) {
    const top = pos.length/3;
    shape(0.5,1).toArray(pos,pos.length);
    uv.push(0.5,1);
    for (let i = top-cols-1; i < top-1; i++) index.push(i,top,i+1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(index); g.computeVertexNormals();
  return g;
}

// Both helmets use the same hardware. Mounting points and the visor cut
// follow the particular shell, in helmet-local coordinates.
const driverProfile = {
  shellPoint: driverShell, pivot: [0.131,-0.002,0.026], post: [0.138,-0.056,0.021],
  lining: -0.112, intake: 0.619, vent: 0.98,
  // Lower seal, upper seal and brow thickness from the centre to the hinge.
  eye: [0.293,0.585,0.074], temple: [0.399,0.497,0.032],
};

function visorHardware(h, M, side, {shellPoint, pivot, post, intake, vent}) {
  // Axial profiles around the visor pivot. The detent ring and fastener
  // sit on the same axis, normal to the shell at the mounting point.
  const hub = new THREE.Group();
  hub.position.set(side*pivot[0],pivot[1],pivot[2]);
  hub.rotation.z = -side*Math.PI/2;
  h.add(hub);
  const turn = (profile, mat) => mesh(lathe(profile.map(([r,y]) => [r/1000,y/1000]),40),mat,hub);
  turn([[21,-6],[22,4],[21,9],[19,10],[0,10]],M.rubber);
  turn([[18,10],[17,12],[16,12.5],[0,12.5]],M.cage);
  turn([[15.6,12],[15,13.5],[12,14],[11,13],[0,13]],M.anod);
  turn([[10,12],[10.5,13],[9,14.8],[7.8,15.3],[5.5,15.3],[3,14.2],[0,14.2]],M.alu);
  mesh(new THREE.CylinderGeometry(0.0044,0.0044,0.001,6),M.anod,hub,[0,0.0145,0]);
  mesh(new THREE.CylinderGeometry(0.0036,0.0036,0.001,6),M.rubber,hub,[0,0.01465,0]);
  for (let i=0;i<12;i++) {
    const a = i*Math.PI/6;
    mesh(new THREE.CylinderGeometry(0.001,0.001,0.001,8),M.rubber,hub,[Math.sin(a)*0.013,0.01365,Math.cos(a)*0.013]);
  }
  mesh(roundedBox(0.002,0.001,0.009,0.0005,1), M.anodRed,hub,[0,0.013,0.015]);
  const bolt = (x,y,z,r,d,mat,n=28) => mesh(new THREE.CylinderGeometry(r,r,d,n),mat,h,[side*x,y,z],[0,0,Math.PI/2]);
  // Tether snap captured under a mushroom stud.
  const [x,y,z] = post;
  bolt(x-0.013,y,z,0.016,0.014,M.rubber);
  bolt(x-0.006,y,z,0.013,0.005,M.anod);
  mesh(roundedBox(0.006,0.021,0.042,0.003,2), M.cage,h,[side*(x-0.003),y-0.002,z+0.013],[0.22,0,0]);
  mesh(roundedBox(0.007,0.014,0.005,0.002,2), M.rubber,h,[side*(x-0.0025),y-0.005,z+0.026],[0.22,0,0]);
  mesh(lathe([[0.01,0],[0.01,0.002],[0.008,0.0035],[0.005,0.0035],[0.004,0.003],[0,0.003]],28), M.alu,h,[side*x,y,z],[0,0,-side*Math.PI/2]);
  bolt(x+0.0033,y,z,0.0048,0.001,M.anod,6);
  bolt(x+0.0039,y,z,0.003,0.001,M.rubber,6);
  // Small upper intake with two parallel slots above the brow.
  const inlet = (u,v) => shellPoint(side*(0.83+0.52*u),intake+0.061*v-0.034*u,
    0.3 + 6.5*Math.sin(Math.PI*v)**0.5 * Math.sin(Math.PI*u)**0.4);
  mesh(curvedPanel(16,10,inlet),M.anod,h);
  for (const v of [0.36,0.64]) {
    const path = Array.from({length:12},(_,i) => inlet(0.1+0.77*i/11,v));
    mesh(sweep(path,{r:0.0018,rad:6,seg:16,roundEnd:true,roundStart:true}),M.rubber,h);
  }
  for (let k=0;k<3;k++) {
    const a = side*(vent+0.087*k);
    mesh(blob(0.0035,0.0115,0.002,12,8),M.rubber,h,shellPoint(a,0.204,0.6).toArray(),[0,-a,side*0.28,'YXZ']);
  }
}

export function helmet(M, material, profile = driverProfile) {
  const {shellPoint,eye,temple,post} = profile;
  const h = new THREE.Group();
  h.userData.snap = new THREE.Vector3(post[0]-0.002,post[1]-0.005,post[2]+0.026);
  const shell = material ?? interiorMaterial({color:0xffffff, direct:true, map:racingStripe(), rough:0.23, ao:0.67, lacquer:true});
  mesh(curvedPanel(104,56,(u,v) => shellPoint((u*2-1)*Math.PI,v),profile.closeTop), shell, h);
  const bead = (fn,r,mat) => mesh(sweep(Array.from({length:49}, (_,i) => fn(i/48)), {seg:96,rad:8,r}), mat, h);
  bead(u => shellPoint((u*2-1)*Math.PI,0,1),0.0042,M.rubber);
  bead(u => shellPoint((u*2-1)*Math.PI,0.033,1),0.0013,M.dark);
  // The padded undercut stays closed against the balaclava as the head lifts.
  mesh(curvedPanel(80,6,(u,v) => {
    const a = (u*2-1)*Math.PI;
    const lining = new THREE.Vector3(0.068*Math.sin(a),profile.lining,0.012-0.068*Math.cos(a));
    const p = shellPoint(a,0).lerp(lining,v);
    p.y -= 0.006*Math.sin(v*Math.PI);
    return p;
  }),M.strapB,h);
  const visor = (u,v) => {
    const a = (u*2-1)*1.86;
    const fade = smoothstep(Math.abs(a),1.22,1.84);
    const height = lerp(lerp(eye[0],temple[0],fade),lerp(eye[1],temple[1],fade),v);
    return shellPoint(a,height,6.6+Math.sin(v*Math.PI)*2.5);
  };
  mesh(curvedPanel(72,16,visor), interiorMaterial({color:0x0e171a,rough:0.075,metal:0.22,lacquer:true}),h);
  bead(u => visor(u,0),0.0026,M.rubber);
  bead(u => visor(u,0.024),0.00085,M.cage);
  bead(u => visor(u,1),0.002,M.rubber);
  mesh(curvedPanel(64,9,(u,v) => {
    const a = (u*2-1)*1.86;
    const fade = smoothstep(Math.abs(a),1.22,1.84);
    const lip = 4.6*Math.sin(Math.PI*v)*Math.max(0,Math.cos(a));
    const height = lerp(eye[1],temple[1],fade)+v*lerp(eye[2],temple[2],fade);
    return shellPoint(a,height,(1-v)*6.8+lip);
  }),M.rubber,h);
  for (const side of [-1,1]) {
    visorHardware(h,M,side,profile);
    // A short tear-off post sits through the shield above each rolled seal.
    const u = 0.5+side*0.345;
    const point = visor(u,0.24);
    const normal = visor(u,0.245).sub(point).cross(visor(u+0.001,0.24).sub(point)).normalize();
    const stud = mesh(lathe([[0.005,-0.002],[0.005,0.001],[0.0026,0.001],[0.0026,0.003],
      [0.004,0.003],[0.003,0.004],[0,0.004]],18),M.anod,h,point.toArray());
    stud.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),normal);
    mesh(new THREE.CylinderGeometry(0.0018,0.0018,0.0006,12),M.cage,stud,[0,0.004,0]);
  }
  return batchRigid(h);
}

// Webbing wraps around the yoke. The fine transverse picks and darker warp
// ribs use a repeatable texture, while the bound edges carry actual relief.
export function webbing() {
  const map = print(256,256,g => {
    g.fillStyle = '#a51e23'; g.fillRect(0,0,256,256);
    for (let i=0;i<256;i+=4) {
      g.fillStyle = i%8 ? '#89151c' : '#b52728'; g.fillRect(i,0,2,256);
      g.fillStyle = '#510c123d'; g.fillRect(0,i,256,1);
      g.fillStyle = '#ffc5a720'; g.fillRect(0,i+1,256,1);
    }
    for (const x of [8,248]) {
      g.fillStyle = '#490f1480'; g.fillRect(x-4,0,8,256);
      for (let y=0;y<256;y+=16) {
        g.fillStyle = '#dc5144'; g.fillRect(x-2,y,4,12);
        g.fillStyle = '#ef985d'; g.fillRect(x-2,y,1.5,12);
      }
    }
  });
  map.wrapT = THREE.RepeatWrapping;
  return interiorMaterial({color:0xffffff, map, direct:true, rep:[1,11], rough:0.73, sheen:0.67});
}

function shoulderPad(body,M,x,side) {
  const tube = (points,options,material) => mesh(sweep(points,options),material,body);
  const arc = [[x,0.76,0.535],[x,0.92,0.491],[x,0.964,0.418],[x+side*0.012,0.922,0.345]];
  const seg = 52, rad = 64;
  const fabric = sweep(arc,{up:[1,0,0],rad,seg,uRep:2,vRep:4.5,smooth:true,r:(t,a) => {
    const w = 0.082 + 0.008*Math.sin(t*Math.PI);
    // Bias-cut folds gather at the sleeve head, then fall away at the crest.
    const elbow = Math.cos(a)*side;
    const line = 11*a + 18*t + Math.sin(4*a+14*t);
    const crease = (0.0019*Math.cos(line) + 0.0012*Math.sin(17*a-20*t)) * (0.62 + 0.38*elbow);
    const r = w + crease - 0.002*Math.exp(-(((elbow-0.54)/0.08)**2));
    return [r,r*0.92];
  },roundEnd:true,capK:0.72});
  mesh(fabric,M.suit,body);
  // Trace the tessellated sleeve so the binding and flat-felled seam wrap
  // around the same folds, including along the hidden side.
  const row = (j,i) => new THREE.Vector3().fromBufferAttribute(fabric.attributes.position,
    i*(rad+1) + (side>0 ? rad-j : rad/2+j));
  const line = j => Array.from({length:seg+1},(_,i)=>row(j,i));
  tube(line(11),{seg,rad:8,r:0.002},M.strapB);
  tube(line(10),{seg,rad:8,r:0.0011},M.suitRed);
  for (const j of [8,13]) {
    for (let i=20;i<seg;i++) {
      const point = t => row(j,i).lerp(row(j,i+1),t);
      for (const start of [0,0.5]) {
        tube([point(start),point(start+0.36)],{r:0.00036,seg:1,rad:5},M.shell);
      }
    }
  }

  const bx = x-side*0.04;
  const path = [[bx,0.73,0.646],[bx,0.965,0.566],[bx,1.048,0.444],[bx,1.014,0.36],[bx,0.808,0.305]];
  tube(path,{up:[1,0,0],seg:50,rad:16,r:[0.034,0.006]},M.strapB);
  const curve = new THREE.CatmullRomCurve3(path.map(p => new THREE.Vector3(...p)));
  const cross = new THREE.Vector3(1,0,0);
  const band = (u,v) => {
    const out = cross.clone().cross(curve.getTangentAt(v));
    const height = 0.008 - 0.0017*(2*u-1)**2;
    return curve.getPointAt(v).addScaledVector(cross,0.056*(0.5-u)).addScaledVector(out,height);
  };
  mesh(curvedPanel(12,56,band),M.webbing,body);
  for (const u of [0,1]) {
    const edge = Array.from({length:57},(_,i)=>band(u,i/56));
    tube(edge,{r:0.0011,seg:56,rad:6},M.suitRed);
    mesh(curvedPanel(1,56,(k,v) => band(u,v).lerp(curve.getPointAt(v).addScaledVector(cross,0.056*(0.5-u)),k)),M.suitRed,body);
  }
}

const joints = [new THREE.Vector3(-0.54,0.952,0.419), new THREE.Vector3(-0.174,0.952,0.419)];
const anchor = new THREE.Vector3(-0.259,1.071,0.518);
const width = new THREE.Vector3(), out = new THREE.Vector3(), axis = new THREE.Vector3();
const tetherFrame = new THREE.Matrix4();

export function helmetTether(M,parent) {
  return mesh(sweep([[0,0,0],[0.005,0.35,-0.006],[0.004,0.77,-0.0055],[0,1,0]],
      {up:[1,0,0],r:[0.0017,0.009],seg:14,rad:12,vRep:0.5}),M.strapB,parent);
}

// The snap follows the helmet, while the other end stays on the yoke.
// The driver's yoke has its own pivot relative to the moving seat.
export function fitTether(tether, head, side, mount, yokeMatrix) {
  const {snap} = head.userData;
  tether.position.set(side*snap.x,snap.y,snap.z).applyMatrix4(head.matrix);
  axis.copy(mount);
  if (yokeMatrix) axis.applyMatrix4(yokeMatrix);
  axis.sub(tether.position);
  tether.scale.y = axis.length();
  axis.normalize();
  out.set(1,0,0).transformDirection(head.matrix).projectOnPlane(axis).normalize();
  width.crossVectors(out,axis);
  tether.quaternion.setFromRotationMatrix(tetherFrame.makeBasis(out,axis,width));
}

export class Driver {
  constructor(M) {
    this.group = new THREE.Group();
    const body = this.body = new THREE.Group();
    this.group.add(body);
    const tube = (points,options,material) => mesh(sweep(points,options),material,body);
    tube([[-0.36,0.65,0.51],[-0.36,0.84,0.475],[-0.36,0.94,0.46]], {
      rad:44, seg:22, up:[1,0,0], r:(t,a) => [0.185 + t*0.023 + 0.004*Math.cos(6*a+t*6),0.131+0.005*Math.cos(8*a+t*8)],roundEnd:true,capK:0.51
    },M.suit);
    tube([[-0.36,0.963,0.46],[-0.36,1.02,0.405],[-0.36,1.12,0.38]],{
      rad:40,seg:32,smooth:true,r:(t,a) => 0.085+0.01*Math.sin(t*Math.PI)+0.0027*Math.sin(28*t+2*Math.cos(3*a+5*t)),
    },M.strapB);
    // A rolled fireproof collar and rigid carbon head-restraint yoke.
    const collar = [[-0.46,1.019,0.364],[-0.458,1.032,0.47],[-0.36,1.062,0.513],
      [-0.262,1.032,0.47],[-0.26,1.019,0.364]];
    tube(collar,{rad:16,seg:38,up:[0,1,0],r:[0.023,0.015]},M.suit);
    tube(collar,{rad:16,seg:38,up:[0,1,0],r:[0.012,0.018]},M.suitRed);
    tube([[-0.49,0.95,0.356],[-0.47,1.012,0.43],[-0.451,1.039,0.47],[-0.451,1.059,0.518],
      [-0.36,1.1,0.555],[-0.269,1.059,0.518],[-0.269,1.039,0.47],[-0.25,1.012,0.43],[-0.23,0.95,0.356]],
      {seg:60,rad:20,up:[1,0,0],r:[0.013,0.012]},M.carbonF);
    mesh(roundedBox(0.016,0.024,0.028,0.004,2),M.strapB,body,anchor.toArray(),[0.2,0,-0.2]);
    mesh(new THREE.CylinderGeometry(0.0045,0.0045,0.001,12),M.cage,body,
      [anchor.x+0.008,anchor.y,anchor.z],[0,0,Math.PI/2]);

    shoulderPad(body,M,-0.54,-1);
    shoulderPad(body,M,-0.18,1);
    batchRigid(body);

    this.head = helmet(M);
    this.group.add(this.head);
    this.shoulders = joints.map(j=>j.clone());
    this.tether = helmetTether(M,this.group);
    this.reset();
  }

  reset() {
    this.lateral = this.longitudinal = this.heave = this.gaze = this.nod = 0;
  }

  update(car,t,dt=1/60,shiftImpulse=0,reach=0) {
    // The belts arrest the torso before the helmet settles. The faster
    // road input, shift nod and slower gaze have independent time constants.
    const follow = (value,goal,rate) => lerp(value,goal,1-Math.exp(-dt*rate));
    const lateral = this.lateral = follow(this.lateral,clamp(car.ay,-12,12),9);
    const ax = this.longitudinal = follow(this.longitudinal,clamp(car.ax,-13,11),10);
    const heave = this.heave = follow(this.heave,clamp(car.bump,-0.022,0.022),19);
    const turn = clamp(-0.46*car.steer + 0.24*car.slip - 0.087*car.r,-0.31,0.31);
    const gaze = this.gaze = follow(this.gaze,turn,12);
    const nod = this.nod = follow(this.nod,shiftImpulse,21);
    const breath = 0.0016*Math.sin(t*2.25) + 0.0005*Math.sin(t*3.72);
    // Rotate around the loaded left shoulder as the right reaches 45 mm
    // towards the sequential lever. Return both joint centres in car space.
    const body = this.body;
    body.rotation.set(ax*0.0009,0.123*reach,lateral*0.0011,'YXZ');
    body.position.copy(joints[0]).applyQuaternion(body.quaternion).negate().add(joints[0]);
    body.position.x -= lateral*0.00056;
    body.position.y += -0.024 + breath + heave*0.17 + 0.003*reach;
    body.position.z += 0.00054*ax - 0.002*nod;
    body.updateMatrix();
    for (let i=0;i<2;i++) this.shoulders[i].copy(joints[i]).applyMatrix4(body.matrix);

    const head = this.head;
    head.position.set(-0.364-lateral*0.00144,1.159+breath+0.46*heave+0.0017*reach,
      0.390+0.00124*ax-0.008*reach-0.004*nod);
    head.rotation.set(-0.045+0.22*car.pitch+0.0032*ax-0.024*nod+0.54*heave,
      -0.086+gaze,-0.01+lateral*0.0048-gaze*0.048,'YXZ');
    head.updateMatrix();
    fitTether(this.tether,head,1,anchor,body.matrix);
  }
}
