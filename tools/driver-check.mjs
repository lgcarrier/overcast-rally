// Run with node tools/driver-check.mjs. Fixed open-loop inputs on the wet stage.
import assert from 'node:assert/strict';
import { Car, DT } from '../src/physics.js';
import { Input } from '../src/input.js';

const ticks = ms => Math.round(ms / (1000 * DT));
const degrees = rad => +(rad * 180 / Math.PI).toFixed(1);
const observe = ticks(1200);
const time = seconds => Number.isFinite(seconds) ? seconds.toFixed(2) : 'unsettled';

// Turn and brake together, then release both. The slide tests also pull the
// handbrake at the end of the turn and allow a single 300 ms correction.
function run({ s, speed, steer, brake = 0, hold = 550, hb = 0, counter = 0, delay = 0 }) {
  const c = new Car();
  c.reset(s, 0, speed);
  const heading = c.h, startBoost = c.boost;
  let peak = 0, lastUnsettled = 0, loss, turn;
  for (let i = -ticks(hold); i < observe; i++) {
    const correcting = i >= ticks(delay) && i < ticks(delay + 300);
    c.step({
      steer: i < 0 ? steer : correcting ? counter : 0,
      throttle: hb ? (i < 0 ? 0.2 : 0.55) : 0,
      brake: i < 0 ? brake : 0,
      hb: i < 0 && i >= -ticks(hb),
      boost: false,
    });
    assert(Number.isFinite(c.u + c.r + c.slip + c.d + c.boost));
    assert.equal(c.wallHit, 0, 'A barrier collision would invalidate recovery measurements');
    if (i === -1) {
      turn = (c.h - heading) * Math.sign(steer);
      loss = speed - c.u;
    }
    peak = Math.max(peak, Math.abs(c.slip));
    // Count late snap-back as instability too. Require a final 100 ms of calm.
    if (i >= 0 && (Math.abs(c.slip) > 0.05 || Math.abs(c.r) > 0.15)) lastUnsettled = i + 1;
  }
  const settled = lastUnsettled <= observe - ticks(100) ? lastUnsettled * DT : Infinity;
  return { turn, loss, peak, settled, exit: c.u, gain: c.boost - startBoost };
}

console.log('Recovery over 1.2 s after release. Settled requires |slip| ≤ 0.05 rad and |yaw rate| ≤ 0.15 rad/s for the final 100 ms.');
const slides = [];
for (const hb of [200, 250, 300, 350]) {
  const entry = { s: 872, speed: 22, steer: 0.65, hold: 250 + hb, hb };
  const free = run(entry);
  const caught = run({ ...entry, counter: -0.5 });
  const late = run({ ...entry, counter: -0.5, delay: 150 });
  for (const [action, row] of [['release', free], ['counter', caught], ['150 ms late', late]]) {
    assert(row.settled < 1.1 && row.peak < 0.45, `${hb} ms / ${action} failed to recover`);
    assert(row.gain > 0 && row.gain < 0.2, 'Bank a short slide only after catching it');
    slides.push({ 'HB ms': hb, action, 'peak slip °': degrees(row.peak),
      'settled s': time(row.settled), 'exit km/h': (row.exit * 3.6).toFixed(1),
      'boost gained %': (100 * row.gain).toFixed(1) });
  }
  assert(caught.peak < free.peak && caught.peak > 0.08, 'A catch should tame the slide without erasing it');
  assert(caught.exit > free.exit && caught.settled < free.settled, 'An early catch should carry more speed');
  if (hb >= 250) assert(caught.gain > free.gain, 'Reward balancing the longer slides');
}
console.table(slides);

// Take both hands and feet off after a short pull. This used to keep
// rotating past 53 degrees and award a third of the boost meter.
const coast = new Car();
coast.reset(240, 0, 22);
let peak = 0;
for (let i = 0; i < ticks(1500); i++) {
  const turn = i < ticks(400);
  coast.step({ steer: turn ? 0.8 : 0, throttle: turn ? 0.25 : 0, brake: 0, hb: turn && i >= ticks(200) });
  if (Math.abs(coast.slip) > 0.08) assert.equal(coast.boost, 0.35);
  peak = Math.max(peak, Math.abs(coast.slip));
}
assert(peak > 0.12 && peak < 0.27 && Math.abs(coast.slip) < 0.03 && Math.abs(coast.r) < 0.08);
assert(coast.boost > 0.35 && coast.boost < 0.45 && coast.u > 16);
console.log('Coasting after a 200 ms pull, peak slip (°)', degrees(peak));

// Distinguish turn-in with some brake left on from an emergency stop in a bend.
const braking = [];
for (const speed of [12, 22, 32, 40]) {
  for (const steer of [-0.5, 0.5]) {
    const entry = { s: steer < 0 ? 65 : 25, speed, steer };
    const trail = run({ ...entry, brake: 0.35 });
    const hard = run({ ...entry, brake: 1 });
    assert(hard.turn > 0.015 && trail.turn > hard.turn, 'Retain steering under braking');
    assert(hard.loss > trail.loss && trail.loss > 0, 'Hard braking should shed more speed');
    assert(Math.max(hard.peak, trail.peak) < 0.16 && Math.max(hard.settled, trail.settled) < 1);
    braking.push({ 'm/s': speed, steer, 'trail turn °': degrees(trail.turn),
      'hard turn °': degrees(hard.turn), 'trail Δv': trail.loss.toFixed(2), 'hard Δv': hard.loss.toFixed(2) });
  }
}
console.table(braking);

// Common mistake at the opening bend. Brake lightly with full lock then
// completely let go. Watch for a slide that keeps building after release.
for (const speed of [32, 40]) {
  const lift = run({ s: 0, speed, steer: 1, brake: 0.35 });
  assert(lift.peak < 0.2 && lift.settled < 0.9);
  console.log(`Lift at ${speed} m/s, peak slip ${degrees(lift.peak)}°, recovery (s) ${time(lift.settled)}`);
}

// A front wheel and rear wheel on gravel should pull the car toward the
// higher-grip side under braking. The pull should be correctable.
const straight = { steer: 0, throttle: 0, brake: 1 };
for (const side of [-1, 1]) {
  const c = new Car();
  c.reset(57, side * 3.1, 25);
  for (let i = 0; i < ticks(100); i++) c.step(straight);
  const [left, right] = c.tyres;
  assert.equal((side > 0 ? right : left).surface.kind, 'gravel');
  assert((left.fx - right.fx) * side < -500);
  assert(c.r * side < -0.01 && Math.abs(c.r) < 0.15);
}

// Full steering at walking speed must not pick up the opposite-lock bonus.
const slow = new Car();
slow.reset(40, 0, 2);
for (let i = 0; i < ticks(700); i++) {
  slow.step({ steer: 1, throttle: 0.1, brake: 0 });
  assert(slow.steer <= 0.56);
}
assert(slow.steer > 0.45 && slow.tyres[1].sin > slow.tyres[0].sin);

// Build boost at a standstill, launch on release, and lift to regain grip.
const gas = { steer: 0, throttle: 1, brake: 0 };
for (const hold of [{ hb: true }, { brake: 1 }]) {
  const c = new Car();
  for (let i = 0; i < ticks(1000); i++) c.step({ ...gas, ...hold, boost: true });
  assert(c.u === 0 && c.odo === 0 && c.turbo > 0.9 && c.boost === 0.35);
  for (let i = 0; i < ticks(800); i++) c.step(gas);
  assert(c.u > 5 && c.wheelspin > 0.4 && c.scrub > 0.1);
  for (let i = 0; i < ticks(300); i++) c.step({ ...gas, throttle: 0 });
  assert(c.wheelspin < 0.01);
}

// Deliberately overdo it with the keyboard. Even as forward speed passes
// through zero, the car is still sliding and must not engage reverse.
const keys = Object.assign(Object.create(Input.prototype), {
  k: new Set(['ArrowRight']), steerK: 0, touch: { steer: 0, gas: 0, brake: 0, hb: 0, boost: 0 },
});
const spin = new Car();
spin.reset(40, 0, 25);
let sideways = false;
for (let i = 0; i < ticks(5000) && spin.gear !== 0; i++) {
  if (i === ticks(300)) keys.k.add('Space');
  if (i === ticks(750)) {
    keys.k.clear();
    keys.k.add('ArrowDown');
  }
  const speed = Math.hypot(spin.u, spin.w);
  if (Math.abs(spin.u) < 0.22 && speed > 5) sideways = true;
  spin.step(keys.poll(DT));
  if (speed >= 0.22) assert.notEqual(spin.gear, 0);
  assert.equal(spin.boost, 0.35, 'Spinning should earn no boost');
}
assert(sideways && spin.gear === 0);
console.log('Split grip, low-speed steering, brake holds, wheelspin and reverse passed.');
