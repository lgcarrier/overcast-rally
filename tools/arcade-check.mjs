// Fixed 120 Hz keyboard tests. Use the same digital steering ramp as the browser.
import assert from 'node:assert/strict';
import { Arcade } from '../src/arcade.js';
import { Input } from '../src/input.js';
import { Car, DT } from '../src/physics.js';
import { at, LEN, ROAD } from '../src/stage.js';
import { MEDALS, PENALTY } from '../src/trial.js';

function drive(s = 0, d = 0, speed = 0) {
  const car = new Car(), arcade = new Arcade();
  const keys = Object.assign(Object.create(Input.prototype), {
    k: new Set(['ArrowUp']), steerK: 0, touch: { steer: 0, gas: 0, brake: 0, hb: 0, boost: 0 },
  });
  car.reset(s, d, speed);
  function tick(direction, { hb = false, boost = false, assisted = true } = {}) {
    // Pedals stay held until explicitly released, without key repeats.
    for (const key of ['ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft']) keys.k.delete(key);
    if (direction) keys.k.add(direction > 0 ? 'ArrowRight' : 'ArrowLeft');
    if (hb) keys.k.add('Space');
    if (boost) keys.k.add('ShiftLeft');
    const controls = keys.poll(DT, []);
    car.step(assisted ? arcade.controls(car, controls) : controls);
    assert(Number.isFinite(car.u + car.r + car.d + car.boost));
    return assisted && arcade.afterStep(car);
  }
  return { car, arcade, tick, held: keys.k };
}

// From a standing start, lift off, brake and reapply power. The gearbox
// should shift in both directions without another control or a second tap.
const pedals = drive();
function hold(key, seconds) {
  pedals.held.clear();
  if (key) pedals.held.add(key);
  for (let i = 0; i < seconds / DT; i++) {
    assert(!pedals.tick(0));
    assert.equal(pedals.car.throttle, Number(key === 'KeyW'));
    assert.equal(pedals.car.brake, Number(key === 'KeyS'));
  }
  return { kmh: pedals.car.u * 3.6, gear: pedals.car.gear };
}
const cruise = hold('KeyW', 6), coast = hold(null, 1);
const braking = hold('KeyS', 1.5), accelerating = hold('KeyW', 2);
assert(cruise.kmh > 115 && cruise.gear >= 4);
assert(coast.kmh < cruise.kmh && coast.kmh > cruise.kmh - 12);
assert(braking.kmh < coast.kmh - 25 && braking.gear < cruise.gear);
assert(accelerating.kmh > braking.kmh + 20 && accelerating.gear > braking.gear);

// Keep accelerating for a full two seconds, including after releasing the
// steering key. A press should change line without continuing into the trees.
function press(speed, duration, dir = 1, assisted = true) {
  const { car, tick } = drive(40, 0, speed);
  let maxD = 0;
  for (let i = 0; i < 2 / DT; i++) {
    assert(!tick(i * DT < duration ? dir : 0, { assisted }));
    maxD = Math.max(maxD, Math.abs(car.d));
  }
  return { maxD, d: car.d };
}

const turns = [9, 18, 28, 36].map(speed => {
  const straight = press(speed, 0);
  for (const side of [-1, 1]) {
    const tap = press(speed, 0.1, side);
    const nudge = press(speed, 0.25, side);
    const hold = press(speed, 0.8, side);
    assert((tap.d - straight.d) * side > 0.04);
    assert((nudge.d - tap.d) * side > 0.3);
    assert((hold.d - nudge.d) * side > 0.6 && hold.maxD < ROAD);
  }
  const raw = press(speed, 0.5, 1, false), aided = press(speed, 0.5);
  assert(aided.maxD < raw.maxD / 2);
  return { 'entry m/s': speed, 'raw peak m': raw.maxD.toFixed(2), 'arcade peak m': aided.maxD.toFixed(2) };
});
console.log('Peak offset after a 500 ms steering press');
console.table(turns);

// Starting on either shoulder, a short turn back toward the road should
// work before the rescue timer expires, even from rest.
for (const side of [-1, 1]) {
  for (const speed of [0, 8, 16]) {
    const { car, tick } = drive(40, side * 4.2, speed);
    for (let i = 0; i < 2 / DT; i++) assert(!tick(i * DT < 0.6 ? -side : 0));
    assert(Math.abs(car.d) < ROAD - 1);
  }
  assert(drive(40, side * 6).tick(0), 'Immediate rescue before the ditch');
}

// Holding Space through a corner should slide, catch and bank the boost.
const drift = drive(240, 0, 22);
let peak = 0;
for (let i = 0; i < 2 / DT; i++) {
  assert(!drift.tick(i * DT < 0.6 ? 1 : 0, { hb: i * DT >= 0.2 }));
  peak = Math.max(peak, Math.abs(drift.car.slip));
}
assert(peak > 0.1 && peak < 0.3 && Math.abs(drift.car.slip) < 0.05);
assert(drift.car.boost > 0.4 && drift.car.hb === 0);
const boost = drive(40, 0, 28), base = drive(40, 0, 28);
for (let i = 0; i < 0.5 / DT; i++) {
  assert(!boost.tick(0, { boost: true }));
  assert(!base.tick(0));
}
assert(boost.car.boost < base.car.boost && boost.car.u > base.car.u + 0.5);

// Only choose which arrow to hold at the indicated rate. Aim for a point
// about 750 ms up the road. Never pass a target pose or speed to the car.
function lap(hz) {
  const { car, tick, held } = drive();
  held.delete('ArrowUp');
  held.add('KeyW');
  let dir = 0, maxD = 0, i = 0;
  let low = Infinity, high = 0;
  for (; car.odo < LEN && i < 120 / DT; i++) {
    if (i % Math.round(1 / (hz * DT)) === 0) {
      const p = at(car.s + Math.max(11, car.u * 0.75));
      const offset = (p.z - car.z) * Math.cos(car.h) - (p.x - car.x) * Math.sin(car.h);
      dir = Math.abs(offset) > 1.5 ? Math.sign(offset) : 0;
    }
    assert(!tick(dir), 'A clean lap should not need recovery');
    assert.equal(car.throttle, 1, 'Held W must keep the accelerator down');
    assert.equal(car.brake, 0, 'The steering aid must never brake');
    if (i * DT >= 6) {
      low = Math.min(low, car.u * 3.6);
      high = Math.max(high, car.u * 3.6);
    }
    maxD = Math.max(maxD, Math.abs(car.d));
  }
  assert(car.odo >= LEN && maxD < ROAD);
  assert(low >= 115 && high <= 122 && high - low < 5, 'Held W lost cruising speed');
  return { 'decisions/s': hz, 'lap s': (i * DT).toFixed(2), 'peak offset m': maxD.toFixed(2),
    'cruise km/h': low.toFixed(1) + '–' + high.toFixed(1) };
}
console.table([2, 4, 6].map(lap));

// Rescues can keep the car moving, but gas alone should never earn a medal.
const miss = drive();
let distance = 0, elapsed = 0, rescues = 0;
while (distance < LEN && elapsed < 240) {
  const before = miss.car.odo;
  const rescue = miss.tick(0);
  elapsed += DT;
  distance += miss.car.odo - before;
  if (rescue) {
    rescues++;
    elapsed += PENALTY;
    miss.arcade.reset();
    miss.car.reset(miss.car.s, 0, 9);
  }
}
assert(distance >= LEN && rescues > 0 && elapsed > MEDALS.at(-1)[1]);
console.log('Throttle only, rescues and elapsed s', rescues, elapsed.toFixed(2));
console.log('Arcade steering, recovery, drift and lap checks passed.');
