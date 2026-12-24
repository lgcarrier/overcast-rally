// Exercise real automatic shifts, including prediction, cancellation and reset.
// No renderer or simulated keyboard events are required.
import assert from 'node:assert/strict';
import { Car, Autopilot, DT } from '../src/physics.js';
import { ShiftMotion } from '../src/shift.js';
import { LEN } from '../src/stage.js';

const car = new Car(), pilot = new Autopilot();
const motion = new ShiftMotion(car.gear);
const brake = { steer: 0, throttle: 0, brake: 1, hb: false, boost: false };
const gas = { ...brake, throttle: 1, brake: 0 };
const idle = { ...gas, throttle: 0 };
function reset(speed = 0) {
  car.reset(70, 0, speed);
  pilot.reset();
  motion.reset(car.gear);
  assert.equal(motion.reach, 0);
  assert.equal(motion.pull, 0);
  assert.equal(motion.impulse, 0);
}
function tick(input) {
  const last = car.gear;
  car.step(input || pilot.drive(car));
  motion.step(car, input ? null : pilot, input);
  assert(motion.reach >= 0 && motion.reach <= 1 && Math.abs(motion.pull) <= 1);
  if (motion.pull) assert.equal(motion.reach, 1, 'Lever moved without a grip');
  return Math.sign(car.gear - last);
}

// Side by side with an unanimated car. The look-ahead must not change tyres,
// pilot timers or other simulation state, even when there are successive shifts.
reset(21);
const reference = new Car(), control = new Autopilot();
reference.reset(70, 0, 21);
let up = 0, down = 0, stroke = 0, elapsed = 0;
while (car.odo < LEN && elapsed < 120) {
  reference.step(control.drive(reference));
  const changed = tick();
  elapsed += DT;
  if (changed) {
    assert.equal(motion.reach, 1, 'Late grip on predicted shift');
    assert.equal(stroke, 0, 'Previous lever stroke missing');
    stroke = changed;
    if (changed > 0) up++; else down++;
  }
  if (Math.abs(motion.pull) > 0.95 && stroke) {
    assert.equal(Math.sign(motion.pull), stroke);
    stroke = 0;
  }
}
assert(car.odo >= LEN && up && down && !stroke);
assert.deepEqual(car, reference);
assert.deepEqual(pilot, control);

// Lift off a predicted launch. The hand can prepare, but no phantom shift.
reset();
for (let i = 0; i < 4 / DT && motion.reach === 0; i++) tick(gas);
assert(motion.reach > 0);
for (let i = 0; i < 1 / DT; i++) {
  assert.equal(tick(idle), 0);
  assert.equal(motion.pull, 0);
}
assert.equal(motion.reach, 0);

// Brake to reverse and immediately take first. Unpredictable pedal changes
// can beat the forecast, but the hand must catch the lever before it moves.
reset();
let reversed = false;
for (let i = 0; i < 1 / DT && motion.pull > -0.9; i++) {
  if (tick(brake) < 0) reversed = true;
}
assert(reversed && motion.pull < -0.9);
let first = false;
for (let i = 0; i < 2 / DT && motion.pull < 0.9; i++) {
  if (tick(gas) > 0) first = true;
}
assert(first && motion.pull > 0.9);
reset();
for (let i = 0; i < 1 / DT; i++) tick(idle);
assert.equal(motion.reach, 0);
console.log(`Shift checks passed: ${up} upshifts, ${down} downshifts on stage, cancelled reach, reverse and reset.`);
