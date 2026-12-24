// The sequential box is automatic. Run a short prediction on private copies so
// the driver can let go BEFORE the torque cut, without delaying steering or
// advancing the real transmission. Only an observed gear change moves the lever.
import { Car, Autopilot, DT } from './physics.js';
import { smoothstep } from './stage.js';

const LOOKAHEAD = 32; // physics ticks, just over a quarter of a second
const SAMPLE = 6;

export class ShiftMotion {
  constructor(gear) {
    this.preview = new Car();
    this.pilot = new Autopilot();
    this.reset(gear);
  }

  reset(gear) {
    this.gear = gear;
    this.returning = this.scan = this.hold = this.travel = this.reach = this.pull = this.impulse = 0;
    this.stroke = this.cut = 1;
    this.direction = 0;
  }

  anticipate(car, pilot, input) {
    const next = Object.assign(this.preview, structuredClone(car));
    if (pilot) Object.assign(this.pilot, structuredClone(pilot));
    for (let i = 0; i < LOOKAHEAD; i++) {
      next.step(pilot ? this.pilot.drive(next) : input);
      if (next.gear !== car.gear) return true;
    }
    return false;
  }

  // Called once per physics step. Freezing the car also freezes the shift.
  step(car, pilot, input) {
    this.hold = Math.max(0, this.hold - DT);
    if (--this.scan <= 0) {
      this.scan = SAMPLE;
      if (car.shiftLock < LOOKAHEAD * DT && this.anticipate(car, pilot, input)) {
        // If the player lifts early the driver simply lets go again.
        this.hold = 0.31;
      }
    }
    if (car.gear !== this.gear) {
      this.direction = Math.sign(car.gear - this.gear);
      this.gear = car.gear;
      this.stroke = this.cut = 0;
      this.hold = 0.24;
    }

    // A sudden pedal reversal can beat the prediction. Make a quicker catch
    // in that case, and always wait for finger contact before the lever moves.
    const catching = this.stroke === 0;
    if (catching) this.hold = 0.24;
    const speed = this.hold > 0 ? 1 / (catching ? 0.142 : 0.211) : -1 / 0.246;
    this.returning += ((this.hold > 0 ? 0 : 1) - this.returning) * 0.28;
    this.travel = Math.max(0, Math.min(1, this.travel + DT * speed));
    this.reach = smoothstep(0, 1, this.travel);

    if (this.travel === 1) this.stroke += DT;
    this.cut += DT;
    const t = this.stroke;
    this.pull = this.direction * (smoothstep(0, 0.064, t) - smoothstep(0.098, 0.196, t)
      - 0.055 * (smoothstep(0.175, 0.195, t) - smoothstep(0.195, 0.228, t)));
    this.impulse = this.direction * (smoothstep(0, 0.04, this.cut) - smoothstep(0.04, 0.14, this.cut));
  }
}
