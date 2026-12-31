// Driver aids for manual driving. Sample alongside Car.step at 120 Hz.
import { at, ROAD, SHOULDER, smoothstep } from './stage.js';
import { DT } from './physics.js';

const clamp = (x, low, high) => Math.max(low, Math.min(high, x));

// Leave up to 4.75 m/s² of cornering demand to the driver and tyres.
// Supply the rest through lateral grip, without touching either pedal.
const lateralHelp = (k, speed) => {
  const budget = 4.75 / Math.max(1, speed * speed);
  return k - clamp(k, -budget, budget);
};

export class Arcade {
  constructor() { this.reset(); }
  reset() {
    this.looseTime = 0;
    this.sincePull = 1;
    this.held = false;
    this.previousBoost = 0;
  }

  controls(car, user) {
    this.previousBoost = car.boost;
    // The yaw correction would amplify a turn while reversing.
    if (car.gear === 0) return { ...user, steer: user.steer * 0.32 };
    const speed = Math.max(0, car.u);
    const road = at(car.s);
    const across = speed * (Math.sin(car.h) * road.tx - Math.cos(car.h) * road.tz);
    const projected = car.d + 0.45 * (across + car.w);
    const edge = smoothstep(1.5, ROAD + 0.5, Math.abs(projected));
    const side = Math.sign(projected);
    // Make short taps count. Ease outward steering near the gravel, but
    // always let the player steer back across the road at full strength.
    const stick = user.steer * (1.65 - Math.abs(user.steer) * 0.65);
    const steer = stick * (side * stick > 0 ? 1 - edge * 0.8 : 1);
    const aim = 3.8 * steer - edge * side * 3.5;

    // Hold an arrow to change line, release to unwind the wheel. Give the
    // most help when the player is actually steering into the next bend.
    const ahead = at(car.s + 0.44 * speed);
    const turnIn = Math.max(0, Math.sign(ahead.k) * stick);
    const bend = clamp((ahead.k - lateralHelp(ahead.k, speed)) * speed ** 2 * 0.035, -0.5, 0.5) * (0.4 + 0.6 * turnIn);
    const support = speed * lateralHelp(road.k, speed);
    const dampYaw = 0.65 * (speed * road.k - support - car.r);
    const assist = bend + (aim - across - 0.5 * car.w) * 0.15 + dampYaw;
    // One forward speed range (m/s) for the whole stage, including bends.
    const controls = {
      ...user, steer: clamp(assist, -1, 1), cornerRate: support, topSpeed: 33.3,
    };

    // A long Space press gives a single flick instead of locking up the
    // rear and spinning out. Keep handbrake launches at parking speed.
    this.sincePull += DT;
    if (user.hb && !this.held && this.sincePull >= 1 && Math.abs(car.slip) < 0.12) this.sincePull = 0;
    this.held = user.hb;
    controls.hb = user.hb && (speed < 5 || this.sincePull < 0.29);
    return controls;
  }

  afterStep(car) {
    // Double the boost banked by a successful slide, never a failed one.
    const earned = car.boost - this.previousBoost;
    if (earned > 0) car.boost = Math.min(1, car.boost + earned);
    const offset = Math.abs(car.d);
    this.looseTime = offset > ROAD + 0.45 ? this.looseTime + DT : 0;
    return offset > SHOULDER + 0.5 || this.looseTime > 1.35;
  }
}
