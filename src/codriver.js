// The co-driver sits forward under the shoulder belts. Everything below
// the helmet is rigid relative to the notes and can share the cabin batch.
import * as THREE from 'three';
import { fitTether, helmet, helmetTether } from './driver.js';
import { batchRigid, lathe, mesh, noteGlove, noteRings, roundedBox, sweep } from './cockpit_geo.js';

const { smoothstep } = THREE.MathUtils;

// Follow an actual row of the folded cloth so the piping stays in contact.
function piping(body, fabric, seg, rad, j, r, material) {
  const pts = Array.from({length:seg+1}, (_,i) =>
    new THREE.Vector3().fromBufferAttribute(fabric.attributes.position, i*(rad+1)+j));
  mesh(sweep(pts,{seg,rad:6,r}),material,body);
}

// The co-driver keeps a fixed grip, so a single tailored sleeve can run
// from inside the gauntlet to the shoulder without a separate elbow joint.
function sleeve(body, M, wrist, elbow, shoulder, side) {
  const fore = elbow.clone().sub(wrist).normalize();
  const upper = shoulder.clone().sub(elbow).normalize();
  const path = [wrist.clone().addScaledVector(fore,0.079), elbow.clone().addScaledVector(fore,-0.122)];
  const bend = new THREE.QuadraticBezierCurve3(path[1],elbow,elbow.clone().addScaledVector(upper,0.122));
  path.push(...bend.getPoints(8).slice(1), shoulder);
  const seg = 64, rad = 32;
  const cloth = sweep(path,{seg,rad,up:[side,0,0],smooth:true,uRep:2,vRep:5,
    r:(t,a) => {
      const inside = Math.exp(-(((t-0.42)/0.14)**2));
      const fold = Math.sin(63*t+2.4*Math.sin(2*a+10*t)+inside*Math.sin(35*t+a));
      const taper = 0.031+0.015*smoothstep(t,0.025,0.21)+0.018*t - 0.009*smoothstep(t,0.9,1);
      const r = taper + (0.0027+0.0015*inside)*fold + 0.002*Math.cos(5*a-24*t);
      return [r, r*(1.04+0.06*inside)];
    }});
  mesh(cloth,M.suitCo,body);
  // Bound seam below the shoulder cap, across the longitudinal piping.
  const hem = Math.round(0.77*seg);
  const join = Array.from({length:rad},(_,j) =>
    new THREE.Vector3().fromBufferAttribute(cloth.attributes.position,hem*(rad+1)+j));
  mesh(sweep(join,{closed:true,seg:rad,rad:6,r:0.002}),M.strapB,body);
  for (const [j,r,mat] of [[0,0.002,M.glovePad],[1,0.0015,M.suitRed],[2,0.00058,M.shell],[16,0.0015,M.glovePad]]) {
    piping(body,cloth,hem,rad,j,r,mat);
  }
}

function shoulder(body,M,[x,y,z],side) {
  const path = [[x-side*0.079,y-0.077,z+0.081],[x-side*0.012,y-0.009,z+0.054],
    [x,y,z],[x,y-0.027,z-0.029]];
  const seg = 28, rad = 40;
  const cap = sweep(path,{seg,rad,up:[1,0,0],smooth:true,roundEnd:true,capK:0.61,uRep:2,vRep:5,
    r:(t,a) => {
      const crown = Math.sin(t*Math.PI);
      const fold = Math.sin(10*a+16*t+2*Math.sin(3*a+6*t));
      const width = 0.071 + 0.011*crown + 0.002*fold + 0.0014*Math.cos(15*a-6*t);
      return [width,width*0.95];
    }});
  mesh(cap,M.suitCo,body);
  const seam = j => side < 0 ? rad/2+j : rad-j;
  piping(body,cap,seg,rad,seam(10),0.0024,M.strapB);
  piping(body,cap,seg,rad,seam(9),0.0016,M.suitRed);
  piping(body,cap,seg,rad,seam(8),0.00055,M.shell);
  const cuff = Array.from({length:rad},(_,j) =>
    new THREE.Vector3().fromBufferAttribute(cap.attributes.position, seg*(rad+1)+j));
  mesh(sweep(cuff,{closed:true,seg:rad,rad:5,r:0.0017}),M.strapB,body);
}

function harness(body,M,side) {
  const x = 0.37+side*0.099;
  // A padded carbon wing sits between the webbing and each shoulder.
  const wing = [[x,0.972,0.124],[x,0.981,0.065],[x,0.957,0.002],
    [x,0.913,-0.038],[x,0.859,-0.054],[x-side*0.007,0.815,-0.046]];
  mesh(sweep(wing,{seg:26,rad:14,up:[1,0,0],r:[0.036,0.016],roundStart:true,roundEnd:true,capK:0.33}),M.carbonF,body);
  const path = [[x,1.044,0.68],[x,1.006,0.22],[x,0.999,0.072],[x,0.973,-0.007],
    [x,0.922,-0.055],[x,0.858,-0.073],[x-side*0.009,0.799,-0.062],
    [x-side*0.026,0.724,0.009],[0.36+side*0.02,0.615,0.131]];
  const seg = 48, rad = 16;
  // A flattened section with rolled edges. Carry the warp down the strap
  // and the stitched selvedges along either side on both faces.
  const scale = a => (Math.cos(a)**8 + Math.sin(a)**8)**(-1/8);
  const strap = sweep(path,{seg,rad,up:[1,0,0],vRep:1,smooth:true,
    r:(t,a) => [0.028*scale(a),0.0035*scale(a)]});
  const uv = strap.attributes.uv;
  for (let i=0; i<uv.count; i++) {
    const a = uv.getX(i)*2*Math.PI;
    uv.setX(i,0.5+0.5*Math.cos(a)*scale(a));
  }
  mesh(strap,M.webbing,body);
  const hub = [0.36+side*0.02,0.615,0.131];
  mesh(sweep([[0.36+side*0.195,0.47,0.44],[0.36+side*0.18,0.53,0.248],
    [0.36+side*0.102,0.613,0.15],hub],{seg:14,rad:10,up:[0,1,0],r:[0.03,0.004]}),M.strapB,body);
  mesh(sweep([[0.36+side*0.026,0.421,0.224],[0.36+side*0.021,0.546,0.122],hub],
    {seg:10,rad:8,up:[1,0,0],r:[0.018,0.003]}),M.strapB,body);
}

function leg(body,M,side) {
  const x = 0.36+side*0.09;
  const knee = [x+0.01,0.57,-0.12];
  const seg = 18, rad = 16;
  const thigh = sweep([[x,0.45,0.4],[x+0.005,0.53,0.12],knee],{
    seg,rad,up:[1,0,0],vRep:4,smooth:true,roundEnd:true,
    r:(t,a) => {
      const r = 0.082-0.015*t+0.003*Math.sin(37*t+2*Math.cos(2*a+7*t));
      return [r,r*0.96];
    }});
  mesh(thigh,M.suitCo,body);
  piping(body,thigh,seg,rad,side<0 ? 10 : 14,0.0018,M.suitRed);
  mesh(sweep([knee,[x+0.015,0.42,-0.38],[x+0.02,0.28,-0.6]],{
    seg:12,rad:12,smooth:true,r:(t,a) => 0.059-0.017*t+0.003*Math.sin(3*a+14*t),
  }),M.suitCo,body);
  mesh(roundedBox(0.1,0.1,0.248,0.034,1),M.rubber,body,[x+0.02,0.302,-0.678],[0.5,0,0]);
}

function codriverSuit(M, shoulders) {
  const body = new THREE.Group();
  mesh(sweep([[0.36,0.455,0.427],[0.364,0.64,0.284],[0.369,0.788,0.132],[0.37,0.886,0.055]],{
    seg:24,rad:32,up:[1,0,0],smooth:true,roundEnd:true,capK:0.56,
    r:(t,a) => [0.163+0.024*t+0.003*Math.sin(6*a+10*t),0.11+0.005*t+0.003*Math.cos(8*a-11*t)],
  }),M.suitCo,body);
  // The balaclava rises inside the lining, behind the bound collar.
  mesh(sweep([[0.37,0.909,0.048],[0.364,0.975,-0.005],[0.359,1.052,-0.037]],{
    seg:32,rad:28,smooth:true,up:[1,0,0],vRep:3,
    r:(t,a) => {
      const r = 0.061+0.018*(1-t)**3+0.002*Math.sin(32*t+2*Math.sin(3*a+7*t));
      return [r,r*0.95];
    },
  }),M.strapB,body);
  const collar = [[0.29,0.915,-0.046],[0.284,0.965,0.039],[0.37,0.988,0.109],
    [0.456,0.965,0.039],[0.45,0.915,-0.046]];
  mesh(sweep(collar,{seg:26,rad:12,up:[0,1,0],r:[0.02,0.017]}),M.suitCo,body);
  mesh(sweep(collar,{seg:26,rad:10,up:[0,1,0],r:[0.009,0.019]}),M.suitRed,body);
  mesh(sweep([[0.27,0.964,0.12],[0.307,0.979,0.138],[0.32,1.016,0.146],
    [0.37,1.028,0.154],[0.42,1.016,0.146],[0.433,0.979,0.138],[0.47,0.964,0.12]],
    {seg:32,rad:12,up:[0,1,0],r:[0.014,0.011]}),M.carbonF,body);
  for (const side of [-1,1]) {
    shoulder(body,M,shoulders[side<0 ? 0 : 1],side);
    harness(body,M,side);
    leg(body,M,side);
  }
  const lock = mesh(lathe([[0,0],[0.04,0],[0.042,0.007],[0.038,0.015],[0,0.015]],24),
    M.alu,body,[0.36,0.616,0.132],[-Math.PI/2-0.49,0,0]);
  mesh(new THREE.CylinderGeometry(0.031,0.033,0.006,24),M.strapB,lock,[0,0.017,0]);
  mesh(roundedBox(0.052,0.01,0.013,0.004,1),M.suitRed,lock,[0,0.023,0],[0,0.45,0]);
  return body;
}

// All contact points are in the notebook's frame. This keeps the fingers
// planted as the reader and the book move together over bumps.
function paceNotes(M, body, shoulders) {
  const book = new THREE.Group();
  book.position.set(0.335,0.84,-0.37);
  book.rotation.set(-0.72,-0.055,0.06,'YXZ');
  mesh(roundedBox(0.214,0.154,0.012,0.003),M.pageEdge,book);
  mesh(roundedBox(0.222,0.16,0.004,0.002),M.cover,book,[0,-0.001,-0.008]);
  mesh(new THREE.PlaneGeometry(0.206,0.146),M.paper,book,[0,-0.002,0.0063]);
  const ring = new THREE.TorusGeometry(0.012,0.00095,6,24).rotateY(Math.PI/2);
  for (const x of noteRings) mesh(ring,M.alu,book,[x,0.073,-0.002]);
  batchRigid(book);

  book.updateMatrix();
  const toBook = book.matrix.clone().invert();
  const elbows = [[0.106,0.638,-0.048],[0.603,0.625,-0.07]];
  const grips = [[-0.120,-0.035,0],[0.111,-0.019,0]];
  for (const [i,side] of [-1,1].entries()) {
    const elbow = new THREE.Vector3(...elbows[i]);
    const edge = new THREE.Vector3(...grips[i]);
    const glove = noteGlove(M,side,elbow.clone().applyMatrix4(toBook).sub(edge));
    glove.position.copy(edge);
    const wrist = glove.userData.wrist.clone().add(edge).applyMatrix4(book.matrix);
    sleeve(body,M,wrist,elbow,new THREE.Vector3(...shoulders[i]),side);
    book.add(glove);
  }
  return book;
}

// Width, height and fore/aft radius in mm. The jaw recedes into the
// rolled lower rim, and the dome rounds off behind the eye port.
const sections = new THREE.CatmullRomCurve3([
  [91,-103,109],[104,-98,127],[113,-77,137],[120,-45,139],
  [124,-14,138],[125,17,137],[119,53,128],[105,85,111],
  [81,111,86],[45,128,48],[0,135,0],
].map(p => new THREE.Vector3(...p)),false,'catmullrom');

const readerProfile = {
  closeTop: true,
  pivot: [0.122,-0.001,0.025], post: [0.125,-0.052,0.019],
  lining: -0.091, intake: 0.571, vent: 0.89,
  eye: [0.326,0.56,0.053], temple: [0.416,0.49,0.024],
  shellPoint(a,t,lift=0) {
    const {x:w,y,z:d} = sections.getPoint(t);
    const c = Math.cos(a), s = Math.sin(a);
    const jaw = (1-t)**4;
    const centre = 7-30*jaw+6*smoothstep(t,0.55,1);
    const cheek = Math.exp(-(((t-0.255-0.05*c)/0.065)**2));
    const ridge = 1.7*Math.exp(-(((t-0.627+0.022*c)/0.03)**2));
    const chin = Math.max(c,0)**5;
    const radius = lift+ridge+4*chin*Math.exp(-(((t-0.21)/0.1)**2));
    return new THREE.Vector3(
      s*(w+radius-3.2*cheek-17*jaw*Math.max(0,c)),
      y+20*(1-c)*jaw,
      centre-c*(d+radius-3.2*cheek*s*s)
    ).multiplyScalar(0.001);
  },
};

const mount = new THREE.Vector3(0.303,1.010,0.144);
const up = new THREE.Vector3(0,1,0);
const jack = new THREE.Vector3(-0.131,-0.071,-0.032);
const span = new THREE.Vector3();

// Taper the last turns into straight tails at both strain reliefs. Build
// along +Y and stretch only the pitch as the helmet moves relative to the dash.
const cordLength = 0.51;
function intercom(M, head) {
  const plug = new THREE.Group();
  plug.position.copy(jack);
  plug.scale.setScalar(0.85);
  plug.quaternion.setFromUnitVectors(up,new THREE.Vector3(0.72,0.48,0.50).normalize());
  const collar = (profile,material) => mesh(lathe(profile,24),material,plug);
  collar([[0.010,0.016],[0.014,0.019],[0.014,0.032],[0.011,0.036]],M.rubber);
  collar([[0.008,0.010],[0.01,0.011],[0.01,0.017],[0.012,0.018],[0.012,0.02]],M.anod);
  collar([[0.009,0.008],[0.01,0.009],[0.01,0.011],[0.008,0.012]],M.anodRed);
  collar([[0,0],[0.004,-0.002],[0.006,0.007],[0.008,0.009]],M.rubber);
  head.add(plug);
  const points = Array.from({length:481},(_,i) => {
    const t = i/480, a = t*80*Math.PI;
    const r = 0.008*smoothstep(Math.min(t,1-t),0.044,0.086);
    return [Math.cos(a)*r,cordLength*t,Math.sin(a)*r+0.046*Math.sin(Math.PI*t)];
  });
  const cord = mesh(sweep(points,{seg:650,rad:6,r:0.0022,vRep:30}),M.rubber);
  cord.position.set(0.323,0.676,-0.45);
  return cord;
}

// A wide rectilinear view magnifies radial distances by an extra 1/cos(angle).
// Compensate about the helmet centre, keeping the eye ray and the transverse
// direction fixed. The visor, fasteners, tether and cable share this transform.
const ray = new THREE.Vector3(), radial = new THREE.Vector3();
const correction = new THREE.Matrix4();
function correctPerspective(head, offset, camera, worldToCar) {
  ray.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(worldToCar).sub(offset).sub(head.position).normalize();
  radial.setFromMatrixColumn(camera.matrixWorld,2).transformDirection(worldToCar);
  const cosine = radial.dot(ray);
  if (cosine <= 0 || cosine > 0.999999) return;
  // The radial tangent has length sin(angle), so -sin²/(1+cos) = cos-1.
  // Tilt it halfway toward the image plane to balance near/far foreshortening
  // while keeping the shell's reflections and the fit against the neck.
  const {x,y,z} = radial.addScaledVector(ray,-cosine);
  const d = radial.multiplyScalar(-1/(1+cosine)).addScaledVector(ray,-0.5);
  correction.set(
    1+d.x*x,d.x*y,d.x*z,0,
    d.y*x,1+d.y*y,d.y*z,0,
    d.z*x,d.z*y,1+d.z*z,0,
    0,0,0,1
  );
  head.matrix.premultiply(correction).setPosition(head.position);
}

export class Codriver extends THREE.Group {
  constructor(M) {
    super();
    const shoulders = [[0.215,0.885,0.06],[0.53,0.885,0.06]];
    const suit = codriverSuit(M,shoulders);
    this.book = paceNotes(M,suit,shoulders);
    this.body = new THREE.Group();
    this.helmet = helmet(M,M.helmet,readerProfile);
    this.helmet.matrixAutoUpdate = false;
    this.cord = intercom(M,this.helmet);
    mesh(roundedBox(0.023,0.024,0.029,0.004,2),M.strapB,suit,mount.toArray(),[0.2,0,0.24]);
    mesh(new THREE.CylinderGeometry(0.005,0.005,0.003,16),M.cage,suit,
      [mount.x-0.011,mount.y,mount.z],[0,0,Math.PI/2]);
    this.tether = helmetTether(M,this.body);
    this.body.add(batchRigid(suit),this.book,this.helmet);
    this.add(this.body,this.cord);
    this.update({lateral:0,longitudinal:0,heave:0,nod:0},0);
  }

  update({ lateral, longitudinal, heave, nod }, time, camera, worldToCar) {
    // Share the driver's filtered chassis loads. The belts hold the torso
    // while the head nods independently, looking down at the notes.
    this.body.position.set(-0.0013*lateral,0.32*heave+0.002*Math.sin(time*1.3),0.0007*longitudinal);
    const head = this.helmet;
    head.position.set(0.353-0.0008*lateral,1.104+0.2*heave,-0.042+0.0006*longitudinal);
    head.rotation.set(-0.345+0.0024*longitudinal-0.023*nod,0.16,0.015+0.005*lateral,'YXZ');
    head.updateMatrix();
    if (camera && this.visible) correctPerspective(head,this.body.position,camera,worldToCar);
    fitTether(this.tether,head,-1,mount);
    span.copy(jack).applyMatrix4(head.matrix).add(this.body.position).sub(this.cord.position);
    this.cord.scale.y = span.length()/cordLength;
    this.cord.quaternion.setFromUnitVectors(up,span.normalize());
  }
}
