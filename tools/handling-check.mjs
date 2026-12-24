// Run from the project root with node tools/handling-check.mjs.
// All distances are metres and times are seconds. No renderer or audio required.
import assert from 'node:assert/strict';
import { Autopilot, Car, DT } from '../src/physics.js';
import { Input } from '../src/input.js';
import { LEN, ROAD, T } from '../src/stage.js';

const hz = Math.round(1 / DT);
const neutral = { steer: 0, throttle: 0, brake: 0, hb: false, boost: false };
const gas = { ...neutral, throttle: 1 };
const brake = { ...neutral, brake: 1 };
const start = (speed, s = 40, d = 0) => {
  const c = new Car();
  c.reset(s, d, speed);
  return c;
};
function keyboard() {
  // Exercise Input.poll's actual keyboard ramp without DOM listeners.
  return Object.assign(Object.create(Input.prototype), {
    k: new Set(), steerK: 0, touch: { steer: 0, gas: 0, brake: 0, hb: 0, boost: 0 },
  });
}
function measure() {
  // Start on the same rolling, nearly straight section with normal stage puddles.
  const car = start(0);
  let launch = 0, maxD = 0;
  while (car.u * 3.6 < 100 && launch < 8) {
    car.step(gas);
    maxD = Math.max(maxD, Math.abs(car.d));
    launch += DT;
  }
  const stop = start(100/3.6);
  let distance = 0;
  for (let i = 0; i < 6 * hz && stop.u > 0.1; i++) {
    const u = stop.u;
    stop.step(brake);
    distance += (u + stop.u) * 0.5 * DT;
  }
  const coast = start(25);
  for (let i = 0; i < 2 * hz; i++) coast.step(neutral);

  // A 100 ms key tap at 108 km/h, measured against a straight run after 1 s.
  const input = keyboard(), tap = start(30), straight = start(30);
  input.k.add('ArrowRight');
  for (let i = 0; i < hz; i++) {
    if (i === 12) input.k.clear();
    tap.step(input.poll(DT));
    straight.step(neutral);
  }
  const ap = new Autopilot(), demo = start(0);
  let lap = 0, peakD = 0, peakSlip = 0, seconds = 0, wall = 0;
  const gears = new Set();
  while (demo.odo < 2*LEN && seconds < 200) {
    demo.step(ap.drive(demo));
    gears.add(demo.gear);
    for (const key of ['turbo', 'scrub', 'throttle', 'brake', 'frontSplit', 'drift', 'gravel', 'liftOff', 'splash',
      'brakePressure', 'throttlePlate', 'wheelspin', 'slideCharge', 'boost']) {
      assert(demo[key] >= 0 && demo[key] <= 1, 'invalid ' + key);
    }
    let weight = 0;
    for (const tyre of demo.tyres) {
      assert(tyre.load >= 0 && Math.hypot(tyre.fx, tyre.fy) <= tyre.limit + 1e-6);
      weight += tyre.load;
    }
    assert(Math.abs(weight - 1300 * 9.81) < 1e-6, 'Load transfer must preserve total weight');
    assert(Number.isFinite(demo.rpm + demo.roll + demo.pitch + demo.bumpV));
    seconds += DT;
    if (!lap && demo.odo >= LEN) lap = seconds;
    peakD = Math.max(peakD, Math.abs(demo.d));
    peakSlip = Math.max(peakSlip, Math.abs(demo.slip));
    wall = Math.max(wall, demo.wallHit);
  }
  assert.equal(gears.size, 6);
  assert(demo.odo >= 2 * LEN && wall === 0);
  assert(maxD < ROAD && stop.u >= 0 && stop.u < 0.1);
  return { launch, distance, coastLoss: (25-coast.u)*3.6,
    tapOffset: tap.d - straight.d, lap, seconds, peakD, peakSlip };
}

// Captured on the previous 1230 kg tune with these same start states, pedals,
// keyboard poll rate and 2-lap demo. Baseline demo used its original controller.
const baseline = {
  launch: 5.383, distance: 43.446, coastLoss: 3.418, tapOffset: 0.912,
  lap: 85.183, seconds: 166.742, peakD: 3.316, peakSlip: 0.567,
};
// Same inputs with the axle-based 1300 kg model at e9215d6.
const rally = {
  launch: 3.73, distance: 39.40, coastLoss: 10.38, tapOffset: 0.229,
  lap: 83.37, seconds: 163.99, peakD: 2.67, peakSlip: 0.211,
};
const observed = measure();
console.table([['original', baseline], ['rally', rally], ['four tyres', observed]].map(([tune, row]) => ({
  tune, '0–100 s': row.launch.toFixed(2), '100–0 m': row.distance.toFixed(2),
  '2s coast Δ km/h': row.coastLoss.toFixed(2), '100ms tap m': row.tapOffset.toFixed(3),
  'lap 1 s': row.lap.toFixed(2), '2 laps s': row.seconds.toFixed(2),
  'peak offset m': row.peakD.toFixed(2), 'peak slip rad': row.peakSlip.toFixed(3),
})));
assert(observed.launch > 3 && observed.launch < baseline.launch);
assert(observed.distance > 34 && observed.distance < baseline.distance);
assert(observed.coastLoss > baseline.coastLoss && observed.coastLoss < 15);
assert(observed.tapOffset > 0.12 && observed.tapOffset < baseline.tapOffset / 2);
assert(observed.peakD < baseline.peakD && observed.peakSlip < baseline.peakSlip);
assert(observed.lap > 75 && observed.seconds < 175);

// Drive one full lap with simulated arrow-key holds. Use the controller only
// to choose keys at 10 Hz, never feeding analogue demand directly to the car.
const keys = keyboard(), digital = start(0), guide = new Autopilot({ vk: 0.8, hb: false });
let tick = 0, offset = 0;
for (; tick < hz * 120 && digital.odo < LEN; tick++) {
  if (tick % 12 === 0) {
    const demand = guide.drive(digital);
    keys.k.clear();
    if (demand.steer > 0.05 && demand.steer > keys.steerK - 0.02) keys.k.add('ArrowRight');
    if (demand.steer < -0.05 && demand.steer < keys.steerK + 0.02) keys.k.add('ArrowLeft');
    if (demand.throttle > 0.35) keys.k.add('ArrowUp');
    if (demand.brake > 0.15) keys.k.add('ArrowDown');
  }
  digital.step(keys.poll(DT));
  offset = Math.max(offset, Math.abs(digital.d));
}
assert(digital.odo >= LEN && offset < ROAD);
keys.reset();
assert.deepEqual(keys.poll(DT), neutral);
console.log('Simulated key lap (s), maximum offset (m)', (tick*DT).toFixed(2), offset.toFixed(2));

// Match the turn-in, release and catch, changing only a 200 ms handbrake pull.
function flick(hb) {
  const c = start(22, 240);
  let slip = 0, yaw = 0, split = 0;
  for (let i = 0; i < 170; i++) {
    c.step({ steer: i < 48 ? 0.8 : i < 84 ? -0.45 : 0,
      throttle: i < 48 ? 0.25 : 0.6, hb: hb && i >= 24 && i < 48, brake: 0 });
    if (i === 23) assert(c.scrub > 0.1 && c.drift === 0);
    assert(Math.abs(c.d) < ROAD);
    slip = Math.max(slip, Math.abs(c.slip));
    yaw = Math.max(yaw, c.r);
    if (i >= 70) split = Math.max(split, c.frontSplit);
  }
  assert(Math.abs(c.slip) < 0.03 && Math.abs(c.r) < 0.05);
  return { slip, yaw, split, charge: c.boost };
}
const clean = flick(false), slide = flick(true);
assert(slide.slip > 0.12 && slide.slip < 0.35 && slide.yaw > clean.yaw * 1.5);
assert(slide.charge > clean.charge && slide.split > clean.split + 0.1);
console.log('Peak slip without / with handbrake (rad)', clean.slip.toFixed(3), slide.slip.toFixed(3));

function run(c, controls, ticks) {
  for (let i = 0; i < ticks; i++) c.step(controls);
  return c;
}
// Real patches chosen on this stage, including one wheel off the asphalt.
const wet = run(start(25, 43), brake, 12), tar = run(start(25, 57), brake, 12);
const wood = run(start(25, T.bridge[0] + 4), brake, 12);
const edge = run(start(25, 57, 3.45), brake, 12), mud = run(start(25, 57, 6.2), brake, 12);
assert.equal(wet.surfF, 'puddle');
assert.equal(wood.surfR, 'wood');
assert.equal(edge.surfF, 'gravel');
assert.equal(mud.surfR, 'mud');
assert(wet.splash > tar.splash && tar.u < wet.u && tar.u < wood.u);
assert(edge.gravel > 0 && edge.gravel < mud.gravel && tar.u < edge.u && edge.u < mud.u);

const box = run(start(18), gas, 6);
assert(box.turbo > 0 && box.turbo < 0.5);
run(box, gas, 62);
assert(box.turbo > 0.85);
box.step(neutral);
assert(box.liftOff > 0.5);
run(box, neutral, 30);
assert(box.turbo < 0.2);
box.step({ ...gas, boost: true });
assert(box.boosting && box.boost < 0.35);

const reverse = run(start(0), brake, 24);
assert(reverse.gear === 1 && reverse.u === 0);
run(reverse, brake, 180);
assert(reverse.gear === 0 && reverse.u < -5 && reverse.u >= -10);
run(reverse, gas, 180);
assert(reverse.gear === 1 && reverse.u > 0);
reverse.reset(40);
assert.deepEqual(reverse, new Car());

// Synthetic standard gamepad. A second idle controller must not re-arm a
// held Start button. Check the analogue response separately from key taps.
const controller = keyboard();
const pad = { axes: [0.08], buttons: Array.from({ length: 10 }, () => ({ value: 0, pressed: false })) };
const pads = [pad, null, { axes: [0], buttons: [] }];
const poll = () => controller.poll(DT, pads);
let unlocks = 0, driveTicks = 0, toggles = 0;
controller.onAny = () => unlocks++;
controller.onDrive = () => driveTicks++;
controller.onAuto = () => toggles++;
assert.deepEqual(poll(), neutral);
assert.equal(unlocks, 0);
pad.axes[0] = 0.55;
pad.buttons[7].value = 0.52;
const half = poll();
assert(Math.abs(half.steer - 0.425) < 1e-6 && Math.abs(half.throttle - 0.5) < 1e-6);
poll();
assert.equal(unlocks, 1);
assert.equal(driveTicks, 2);
pad.axes[0] = -1;
pad.buttons[7].value = 0;
pad.buttons[6].value = 1;
pad.buttons[0].pressed = pad.buttons[5].pressed = true;
assert.deepEqual(poll(), { ...neutral, steer: -1, brake: 1, hb: true, boost: true });
pad.axes[0] = pad.buttons[6].value = 0;
pad.buttons[0].pressed = pad.buttons[5].pressed = false;
pad.buttons[9].pressed = true;
for (let i = 0; i < hz; i++) poll();
assert.equal(toggles, 1);
console.log('Wet-stage handling checks passed.');
