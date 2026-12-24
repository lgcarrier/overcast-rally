// Node 22.15+. Resolve the same vendored Three module as the browser import map.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { MeshBasicMaterial, Vector3 } from '../vendor/three.module.min.js';

registerHooks({
  resolve(id, context, next) {
    if (id !== 'three') return next(id, context);
    return { url: new URL('../vendor/three.module.min.js', import.meta.url).href, shortCircuit: true };
  },
});
const { driverGlove, wristFlex } = await import('../src/cockpit_geo.js');
const materials = ['driverLeather', 'driverGrip', 'glovePad', 'stitch', 'suitRed', 'driverStretch'];
const glove = driverGlove(Object.fromEntries(materials.map(m => [m, new MeshBasicMaterial()])), true);
const { index, attributes: { position, normal } } = glove.children[0].geometry;
const { aim } = wristFlex(glove);

// Every surface edge must meet exactly one neighbour with opposite winding.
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
  assertFaces();
}

// Exercise intermediate finger extension as well as the open and closed
// extremes. Returning the grip to the rim must not accumulate any drift.
const direction = new Vector3(-0.28,-0.63,0.72).normalize();
aim(direction);
const gripped = position.clone();
for (const release of [0.25,0.5,0.75,1,0.75,0.5,0.25,0]) {
  aim(direction, release);
  assertFaces();
  let extended = 0;
  for (let i=0; i<position.count; i++) {
    if (gripped.getZ(i) - position.getZ(i) > 0.025) extended++;
  }
  if (release === 1) assert(extended > 10, 'Fingertips did not extend');
}
assert.deepEqual(position.array,gripped.array);

function assertFaces() {
  for (let i = 0; i < index.count; i += 3) {
    const x = index.getX(i), y = index.getX(i + 1), z = index.getX(i + 2);
    a.fromBufferAttribute(position, x);
    b.fromBufferAttribute(position, y).sub(a).cross(c.fromBufferAttribute(position, z).sub(a));
    n.fromBufferAttribute(normal, x).add(a.fromBufferAttribute(normal, y)).add(c.fromBufferAttribute(normal, z));
    assert(b.dot(n) > 0, 'Collapsed or reversed face at triangle ' + i / 3);
  }
}
console.log('Glove topology, finger extension, wrist flex and rim contact passed.');
