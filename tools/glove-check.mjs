// Node 22.15+. Resolve the same vendored Three module as the browser import map.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { Box3, MeshBasicMaterial, PerspectiveCamera, Raycaster, Triangle, Vector3 } from '../vendor/three.module.min.js';

registerHooks({
  resolve(id, context, next) {
    if (id !== 'three') return next(id, context);
    return { url: new URL('../vendor/three.module.min.js', import.meta.url).href, shortCircuit: true };
  },
});
const { driverGlove, wristFlex } = await import('../src/cockpit_geo.js');
const { Codriver } = await import('../src/codriver.js');
const materials = ['driverLeather', 'driverGrip', 'glovePad', 'stitch', 'suitRed', 'driverStretch',
  'suitCo', 'strapB', 'carbonF', 'shell', 'webbing', 'rubber', 'alu', 'pageEdge', 'cover', 'paper',
  'helmet', 'dark', 'cage', 'anod', 'anodRed'];
const M = Object.fromEntries(materials.map(m => [m, new MeshBasicMaterial()]));
const glove = driverGlove(M, true);
const skin = glove.children[0].geometry;
const { position } = skin.attributes;
const { aim } = wristFlex(glove);

// Every surface edge must meet exactly one neighbour with opposite winding.
function assertClosed({ index, attributes: { position } }) {
  const edges = new Map();
  for (let i = 0; i < index.count; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = index.getX(i + j), b = index.getX(i + (j + 1) % 3);
      const key = Math.min(a, b) * position.count + Math.max(a, b);
      if (!edges.has(key)) edges.set(key, []);
      edges.get(key).push(Math.sign(b - a));
    }
  }
  for (const pair of edges.values()) assert.deepEqual(pair.sort(), [-1, 1]);
  assert.equal(position.count - edges.size + index.count / 3, 2, 'Expected one closed glove');
}
assertClosed(skin);

// Sample the elbow directions for low, straight and raised grips. The cuff
// must follow the arm while the contact patch on the wheel stays planted.
const rest = position.clone();
const a = new Vector3(), b = a.clone(), c = a.clone(), n = a.clone();
for (const dir of [[0.53, -0.48, 0.70], [-0.05, -0.81, 0.58], [-0.43, -0.68, 0.59]]) {
  aim(new Vector3(...dir).normalize());
  let contacts = 0, moving = 0;
  for (let i = 0; i < position.count; i++) {
    a.fromBufferAttribute(rest, i);
    const delta = a.distanceTo(b.fromBufferAttribute(position, i));
    const radial = Math.hypot(a.x + 0.175, a.y) - 0.175;
    if (Math.hypot(radial, a.z / 1.16) < 0.020) {
      assert.equal(delta, 0, 'Grip moved off the rim');
      contacts++;
    }
    if (delta > 0.003) moving++;
  }
  assert(contacts && moving, 'Missing grip or wrist articulation');
  assertFaces(skin);
}

// Exercise intermediate finger extension as well as the open and closed
// extremes. Returning the grip to the rim must not accumulate any drift.
const direction = new Vector3(-0.28,-0.63,0.72).normalize();
aim(direction);
const gripped = position.clone();
for (const release of [0.25,0.5,0.75,1,0.75,0.5,0.25,0]) {
  aim(direction, release);
  assertFaces(skin);
  let extended = 0;
  for (let i=0; i<position.count; i++) {
    if (gripped.getZ(i) - position.getZ(i) > 0.025) extended++;
  }
  if (release === 1) assert(extended > 10, 'Fingertips did not extend');
}
assert.deepEqual(position.array,gripped.array);

function assertFaces({ index, attributes: { position, normal } }) {
  for (let i = 0; i < index.count; i += 3) {
    const x = index.getX(i), y = index.getX(i + 1), z = index.getX(i + 2);
    a.fromBufferAttribute(position, x);
    b.fromBufferAttribute(position, y).sub(a).cross(c.fromBufferAttribute(position, z).sub(a));
    n.fromBufferAttribute(normal, x).add(a.fromBufferAttribute(normal, y)).add(c.fromBufferAttribute(normal, z));
    assert(b.dot(n) > 0, 'Collapsed or reversed face at triangle ' + i / 3);
  }
}

// Work in the notebook frame, including the mirrored left glove. Use the
// actual printed sheet and backing dimensions, with 0.05 mm contact tolerance.
const crew = new Codriver(M);
const { book, helmet, cord } = crew;
const hands = book.children.filter(m => m.isGroup);
assert.deepEqual(hands.map(h => Math.sign(h.position.x)).sort(), [-1, 1], 'Expected one hand on each edge');
const bounds = material => new Box3().setFromBufferAttribute(
  book.children.find(m => m.material === material).geometry.attributes.position);
const paper = bounds(M.paper), cover = bounds(M.cover), tolerance = 0.00005;
const inside = cover.clone().union(paper).expandByScalar(-tolerance);
cover.max.z = cover.min.z;
cover.expandByScalar(tolerance);
paper.expandByScalar(tolerance);
const triangle = new Triangle();
for (const hand of hands) {
  const surface = hand.children[0].geometry;
  assertClosed(surface);
  assertFaces(surface);
  hand.updateMatrix();
  const { index, attributes: { position } } = surface;
  const points = Array.from({ length: position.count }, (_, i) =>
    new Vector3().fromBufferAttribute(position, i).applyMatrix4(hand.matrix));
  for (let i = 0; i < index.count; i += 3) {
    triangle.set(points[index.getX(i)], points[index.getX(i+1)], points[index.getX(i+2)]);
    assert(!inside.intersectsTriangle(triangle), 'Glove penetrated notebook at triangle ' + i/3);
  }
  assert(points.some(p => paper.containsPoint(p)), 'Thumb lost contact with page');
  // Gaps of at least 1 cm separate finger pads along the edge of the book.
  const pads = points.filter(p => cover.containsPoint(p)).map(p => p.y).sort((a,b) => a-b);
  assert.equal(pads.filter((y,i) => !i || y-pads[i-1] >= 0.01).length, 4, 'Expected four fingers on the back cover');
}

// Place a small eye-facing circle in the helmet's rest frame, then aim the
// driver's camera down the road. Compare opposite points in square pixels
// so the small near/far difference across each diameter cancels out.
const camera = new PerspectiveCamera(52, 2.5, 0.02, 8);
camera.position.set(-0.32, 1.17, 0.49);
const center = helmet.getWorldPosition(new Vector3());
camera.lookAt(center);
const restHead = helmet.matrix.clone();
const ring = Array.from({ length: 32 }, (_, i) => {
  const phase = i * Math.PI / 16;
  const point = new Vector3(Math.cos(phase), Math.sin(phase), 0).multiplyScalar(0.008);
  return helmet.worldToLocal(point.applyQuaternion(camera.quaternion).add(center));
});
const plug = helmet.children.find(m => m.isGroup);
const shell = helmet.children.find(m => m.material === M.helmet);
assertFaces(shell.geometry);
// The plug's axis must reach the shell before the end of the socket.
crew.updateMatrixWorld(true);
const axis = new Vector3(0,1,0).transformDirection(plug.matrixWorld);
const base = plug.getWorldPosition(new Vector3());
const socket = new Box3().setFromBufferAttribute(plug.children[0].geometry.attributes.position);
const surface = new Raycaster(base, axis).intersectObject(shell)[0];
assert(surface && socket.containsPoint(plug.worldToLocal(surface.point)), 'Intercom socket floats above shell');
const cable = cord.geometry.attributes.position;
const worldToCar = crew.matrixWorld.clone().invert();
for (const edge of [true, true, false]) {
  if (edge) camera.rotation.set(-0.12, -0.045, 0, 'YXZ');
  else camera.lookAt(center);
  camera.updateMatrixWorld();
  crew.update({ lateral: 0, longitudinal: 0, heave: 0, nod: 0 }, 0, camera, worldToCar);
  crew.updateMatrixWorld(true);
  const projected = ring.map(p => helmet.localToWorld(p.clone()).project(camera));
  const diameters = projected.slice(0, 16).map((p, i) => {
    const delta = p.sub(projected[i+16]);
    return Math.hypot(delta.x * camera.aspect, delta.y);
  });
  assert(Math.max(...diameters) / Math.min(...diameters) < 1.03, 'Helmet stretched in projection');
  if (!edge) assert.deepEqual(helmet.matrix, restHead, 'Helmet retained off-axis correction');
  const tip = cord.localToWorld(new Vector3().fromBufferAttribute(cable, cable.count - 1));
  assert(tip.distanceTo(plug.getWorldPosition(new Vector3())) < 0.003, 'Intercom cable detached');
}
console.log('Glove geometry and contacts, helmet projection and intercom checks passed.');
