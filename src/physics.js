// OVERCAST — 120 Hz chassis simulation. +u forward, +w right, +r right turn.
// Fictional wet-stage tune inspired by a 2 L turbo boxer rally car.
import { at, locate, heightAt, puddle, ROAD, SHOULDER, WALL, LEN, wrap, onBridge, vnoise, smoothstep } from './stage.js';

export const DT = 1 / 120;
const M = 1300, IZ = 1940, A = 1.15, B = 1.45, L = A + B, TRACK = 1.55, HCG = 0.49, G = 9.81;
const WEIGHT = M * G, FRONT = B / L;
export const GEARS = [-3.35, 3.16, 2.32, 1.85, 1.55, 1.30, 1.09]; // index 0 = reverse
const FD = 5.1, RW = 0.326, IDLE = 1050, REDLINE = 7800;
const RPM = 60 * FD / (2 * Math.PI * RW); // rpm per m/s before gear ratio
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const saturate = (x) => clamp(x, 0, 1);

// Full manifold pressure, before the drift bonus. 542 Nm in the midrange,
// tapered to a restrictor-like ~246 kW plateau. The engine can fall off boost.
const TORQUE = [[1000,160], [2000,268], [3000,465], [3700,542], [4270,542],
  [4800,488], [5400,434], [6000,390], [6700,349], [7400,311], [7800,264]];
function torque(rpm, turbo) {
  let i = 1;
  while (i < TORQUE.length - 1 && rpm > TORQUE[i][0]) i++;
  const [x0,t0] = TORQUE[i-1], [x1,t1] = TORQUE[i];
  const full = t0 + (t1-t0) * saturate((rpm-x0)/(x1-x0));
  const offBoost = Math.min(full, 215 - 0.000004 * (rpm - 4250) ** 2);
  return offBoost + turbo * (Math.min(full, 246000 * 60 / (2 * Math.PI * rpm)) - offBoost);
}

// Extra rack travel is for opposite lock. At parking speeds the centre of
// mass moves sideways in a tight turn even with both axles rolling cleanly.
function steeringLock(speed, slip, demand) {
  const counter = slip * demand > 0 ? Math.min(0.34, Math.abs(slip)) : 0;
  return 0.054 + 0.505 / (1 + (speed/8.15)**2) + counter * smoothstep(7, 14, speed);
}

// Two contact patches per axle. Rubber loses grip per unit of vertical load
// as it is compressed, so weighting the outside tyre costs net cornering force.
function grip(load, mu) {
  return mu * load * (1.135 - 0.135 * load / (WEIGHT * 0.25));
}
function reserve(y) {
  return Math.sqrt(Math.max(0, 1 - y*y));
}

// One state per contact patch. x and y are the forward and right offsets
// from the centre of mass. Forces are in the tyre frame until resolved.
function tyre(x, y) {
  return { x, y, alpha: 0, load: 0, limit: 0, fx: 0, fy: 0 };
}

function contact(car, wheel, frame, load) {
  const { cosH, sinH, k } = frame;
  const { x, y } = wheel;
  const along = x * cosH - y * sinH;
  const d = car.d + x * sinH + y * cosH - 0.5 * k * along**2;
  const surface = car.surface(d, wrap(car.s + along));
  wheel.surface = surface;
  wheel.load = load;
  wheel.limit = grip(load, surface.mu);

  // Partial Ackermann geometry. The inside front turns more tightly, and
  // each wheel sees its own forward speed as the chassis rotates.
  const { sinD, cosD } = frame;
  const angle = x > 0 ? Math.atan2(sinD, cosD - 0.75 * y * sinD / L) : 0;
  wheel.sin = Math.sin(angle);
  wheel.cos = Math.cos(angle);
  const u = car.u - y * car.r, w = car.w + x * car.r;
  const longitudinal = u * wheel.cos + w * wheel.sin;
  const lateral = w * wheel.cos - u * wheel.sin;
  const speed = Math.abs(longitudinal);
  const alpha = Math.atan2(lateral, Math.max(speed, 1.65));

  // Tread deflection takes distance to build up. Use the instantaneous
  // velocity near rest so there is no stored side force at a standstill.
  const length = 0.38 + 0.16 * surface.loose;
  const memory = smoothstep(3, 9, speed) * Math.exp(-speed * DT / length);
  wheel.alpha = alpha + (wheel.alpha - alpha) * memory;
  const stiffness = (x > 0 ? 9.6 : 12.5) * (1 - 0.25 * surface.loose);
  wheel.side = -Math.sin(1.44 * Math.atan(stiffness * wheel.alpha));
  wheel.dir = clamp(longitudinal / 0.28, -1, 1);
}

function axle(car, left, right, frame, load, transfer, reserveSide) {
  const loadL = clamp(load * 0.5 + transfer, 0, load);
  contact(car, left, frame, loadL);
  contact(car, right, frame, load - loadL);
  const l = left.surface, r = right.surface;
  left.capacity = left.limit * reserve(reserveSide * left.side);
  right.capacity = right.limit * reserve(reserveSide * right.side);
  return {
    left, right, capacity: left.capacity + right.capacity,
    kind: l.mu < r.mu ? l.kind : r.kind,
    wet: Math.max(l.pud, r.pud), loose: (l.loose + r.loose) * 0.5,
    rough: (l.rough + r.rough) * 0.5,
  };
}

// Limit each wheel independently under ABS. Leave some lateral grip even
// at full pedal travel, then spend only what remains in the friction circle.
function resolve(wheel, drive, brake, absSide, hb) {
  const { limit, side, dir } = wheel;
  const engineBraking = Math.max(0, -dir * drive);
  const service = Math.min(brake, Math.max(0, 0.99 * limit * reserve(absSide * side) - engineBraking));
  const braking = (1 - hb) * service + hb * 0.94 * limit;
  wheel.fx = clamp(drive - dir * braking, -limit, limit);
  wheel.fy = limit > 0 ? limit * side * reserve(wheel.fx / limit) * (1 - 0.7 * hb) : 0;
  const fx = wheel.fx * wheel.cos - wheel.fy * wheel.sin;
  const fy = wheel.fy * wheel.cos + wheel.fx * wheel.sin;
  const trail = 0.07 * dir;
  wheel.bodyX = fx;
  wheel.bodyY = fy;
  wheel.moment = wheel.x * fy - wheel.y * fx - trail * wheel.fy;
}

function driveAxle(pair, drive, brake, absSide, hb = 0) {
  const { left, right } = pair;
  // The limited-slip differential starts with equal torque, then transfers
  // the excess when an inside tyre unloads or one side crosses water.
  const demand = Math.abs(drive);
  const share = clamp(demand * 0.5, demand - right.capacity, left.capacity);
  resolve(left, Math.sign(drive) * share, brake * 0.5, absSide, hb);
  resolve(right, Math.sign(drive) * (demand - share), brake * 0.5, absSide, hb);
}

export class Car {
  constructor() { this.reset(40); }
  reset(s, d = 0, speed = 0) {
    const p = at(s);
    this.x = p.x - p.tz * d; this.z = p.z + p.tx * d; this.h = Math.atan2(p.tz, p.tx);
    this.u = speed; this.w = 0; this.r = 0; this.steer = 0;
    this.gear = speed < 0 ? 0 : 1;
    while (this.gear < 6 && speed * RPM * GEARS[this.gear] > 6700) this.gear++;
    this.rpm = clamp(speed * RPM * GEARS[this.gear], IDLE, REDLINE);
    this.ax = 0; this.ay = 0; this.s = s; this.d = d; this.y = heightAt(s, d);
    this.pitch = 0; this.roll = 0; this.pv = 0; this.rv = 0; this.bump = 0; this.bumpV = 0;
    this.boost = 0.35; this.boosting = false; this.drift = 0; this.slip = 0; this.hb = 0;
    this.surfF = 'tar'; this.surfR = 'tar'; this.splash = 0; this.gravel = 0; this.shiftT = 0; this.lastShift = 0;
    this.throttle = 0; this.brake = 0; this.wallHit = 0; this.odo = 0; this.lap = 0; this.yawN = { pitch: 0, roll: 0 };
    this.pop = 0; this.liftOff = 0; this.turbo = 0; this.scrub = 0; this.frontSplit = 0.41;
    this.reverseT = 0; this.shiftLock = 0;
    this.tyres = [tyre(A, -TRACK/2), tyre(A, TRACK/2), tyre(-B, -TRACK/2), tyre(-B, TRACK/2)];
    this.brakePressure = 0; this.throttlePlate = 0; this.wheelspin = 0;
    this.slideCharge = 0; this.slideBlocked = false;
  }

  surface(d, s) {
    const ad = Math.abs(d);
    if (onBridge(s) && ad < 4.5) return { mu: 0.81, kind: 'wood', pud: 0, rough: 0.8, loose: 0 };
    const pud = puddle(s,d);
    if (ad < ROAD) {
      const loss = 0.095 + 0.22 * smoothstep(8, 36, Math.abs(this.u));
      return { mu: 1.01 - loss * pud, kind: pud > 0.4 ? 'puddle' : 'tar', pud, rough: 0.26, loose: 0 };
    }
    if (ad < SHOULDER) return { mu: 0.72 - 0.15 * pud, kind: 'gravel', pud, rough: 1, loose: 1 };
    return { mu: 0.49, kind: 'mud', pud: 0.3, rough: 1.55, loose: 1 };
  }

  engine(inp, groundSpeed) {
    const speed = Math.abs(this.u);
    // Stop before engaging reverse. A short brake tap at a hairpin mustn't
    // catch reverse, even when almost all the velocity is sideways.
    const stopped = groundSpeed < 0.22;
    this.reverseT = inp.brake > 0.5 && inp.throttle < 0.1 && stopped && !inp.hb ? this.reverseT + DT : 0;
    if (this.gear > 0 && (this.reverseT > 0.25 || (inp.shiftDown && this.gear === 1 && stopped))) this.gear = 0;
    if (this.gear === 0 && (inp.throttle > 0.1 || inp.shiftUp) && this.u > -0.22) this.gear = 1;
    const reverse = this.gear === 0;
    const throttle = reverse ? inp.brake : inp.throttle;
    this.brake = reverse ? inp.throttle : inp.brake;
    if (this.throttle >= 0.4 && throttle < 0.4) this.liftOff = this.turbo;
    this.throttle = throttle;
    // A short pedal stroke lets digital inputs meter power with a tap.
    this.throttlePlate += clamp(throttle - this.throttlePlate, -18 * DT, 9 * DT);
    this.boosting = !!inp.boost && this.boost > 0.01 && !reverse && throttle > 0.1 && this.brake < 0.1 && !inp.hb;
    if (this.boosting) this.boost = Math.max(0, this.boost - DT * 0.22);

    this.shiftT = Math.max(0, this.shiftT - DT);
    this.shiftLock = Math.max(0, this.shiftLock - DT);
    // The clutch opens if a spin sends the car rolling against the gear.
    const wheelRPM = Math.max(0, reverse ? -this.u : this.u) * RPM;
    const revs = wheelRPM * Math.abs(GEARS[this.gear]);
    if (!reverse && !this.shiftLock) {
      const up = !inp.manual && !this.brake && revs > 6960 + 520 * throttle;
      const down = !inp.manual && revs < 3950 + 800 * Math.max(throttle, this.brake);
      const next = this.gear + ((inp.shiftUp || up) ? 1 : (inp.shiftDown || down) ? -1 : 0);
      if (next !== this.gear && next >= 1 && next <= 6 && wheelRPM * GEARS[next] < REDLINE) {
        this.lastShift = next - this.gear;
        this.gear = next;
        this.shiftT = this.lastShift > 0 ? 0.13 : 0.105;
        this.shiftLock = 0.32;
        if (this.lastShift < 0) this.pop = 1;
      }
    }
    const ratio = GEARS[this.gear];
    const coupled = wheelRPM * Math.abs(ratio);
    const launch = this.gear <= 1 ? throttle * (reverse ? 1600 : 3250) : 0;
    const blip = this.lastShift < 0 ? 380 * this.shiftT / 0.105 : 0;
    // The traction controller allows up to 16% wheel overspeed. Base the
    // automatic shift on road speed so a wet patch can't force an upshift.
    const flare = this.wheelspin * 0.16 * Math.max(coupled, launch);
    const target = clamp(Math.max(coupled + blip, IDLE + launch) + flare, IDLE, REDLINE + 80);
    this.rpm += (target - this.rpm) * DT * (this.shiftT ? 31 : 20);
    const spool = smoothstep(1550, 3650, this.rpm) * Math.sqrt(throttle);
    this.turbo += (spool - this.turbo) * DT * (spool > this.turbo ? 3.2 + this.rpm / 1800 : 8);
    const engage = 1 - smoothstep(0, 0.09, this.shiftT);
    const limiter = 1 - (reverse ? smoothstep(8, 10, speed) : smoothstep(REDLINE-150, REDLINE, coupled));
    // Allow the turbo to spool against the brakes, but open the clutch
    // when staging a launch. Full service brake always beats the engine.
    const clutch = (1 - smoothstep(0.05, 0.85, this.brake)) * (inp.hb ? smoothstep(1, 5, speed) : 1);
    // Ease torque down at arcade top speed. Boost adds 18 km/h of headroom.
    const ceiling = (inp.topSpeed || 0) + (this.boosting ? 5 : 0);
    const pull = inp.topSpeed && !reverse ? 1 - smoothstep(ceiling - 3, ceiling + 0.5, speed) : 1;
    const drive = torque(this.rpm, this.turbo) * this.throttlePlate * clutch * (this.boosting ? 1.48 : 1) * pull;
    const overrun = (20 + this.rpm * 0.006) * smoothstep(IDLE, 2400, coupled) * (1 - this.throttlePlate)**2;
    return (drive * limiter - overrun) * ratio * FD * 0.89 / RW * engage;
  }

  steering(inp, sp, catchSlide) {
    const lock = steeringLock(sp, this.slip, inp.steer);
    // Caster helps the wheel follow a sliding front end. Give the driver
    // priority on opposite lock and unwind the help as the yaw comes back.
    // No road heading, centreline or target speed enters this correction.
    const yawIntoSlide = -this.r * Math.sign(this.slip);
    const caster = clamp(1.12 * this.slip, -0.42, 0.42) * catchSlide
      * saturate((0.25 + yawIntoSlide) / (0.25 + G / Math.max(5, sp)))
      * (1 - this.hb) * (1 - 0.75 * Math.abs(inp.steer)) * (1 - this.brakePressure);
    const target = clamp(inp.steer * lock + caster + (inp.steerAdd || 0), -0.56, 0.56);
    const correcting = inp.steer * this.slip > 0 ? Math.abs(inp.steer) : 0;
    const unwind = target * this.steer < 0 ? 3.6 : 1.25 + 1.95 / (1 + sp/10);
    const rate = (unwind + catchSlide * (1 + 3.5 * correcting)) * DT;
    this.steer += clamp(target - this.steer, -rate, rate);
    return correcting;
  }

  distributeForces(f, r, drive, catchSlide) {
    // The centre coupling responds to available grip and rear breakaway.
    // Allocate excess drive to the other axle, leaving room for steering
    // forces. Pulling the handbrake opens the centre and locks the rears.
    const capF = 0.97 * f.capacity;
    const capR = 0.99 * r.capacity * (1 - this.hb);
    const demand = Math.abs(drive) * (1 - 0.64 * this.hb);
    const share = clamp(0.41 + (capF / (capF + capR) - 0.5) * 0.46 + catchSlide * 0.17, 0.31, 0.68);
    const front = Math.min(capF, Math.max(share * demand, demand - capR));
    const rear = Math.min(capR, demand - front);
    this.frontSplit = front + rear > 1 ? front / (front + rear) : share;
    // Torque that neither axle can put down spins the tyres past peak grip.
    // A single bounded slip estimate represents the coupled AWD driveline.
    const excess = drive * GEARS[this.gear] > 0 ? Math.max(0, demand - front - rear) : 0;
    const spin = saturate(excess / (WEIGHT * 0.65)) * (1 - this.hb);
    this.wheelspin += (spin - this.wheelspin) * DT * (spin > this.wheelspin ? 10 : 20);
    const driveScale = Math.sign(drive) * (1 - 0.07 * this.wheelspin);
    // ABS progressively gives up brake force when trail braking. Preserve
    // more side force on the rear axle as the load moves towards the nose.
    const brake = this.brakePressure * WEIGHT * 1.16;
    const bias = 0.69 + 0.17 * catchSlide;
    driveAxle(f, front * driveScale, brake * bias, 0.75 - 0.2 * catchSlide);
    driveAxle(r, rear * driveScale, brake * (1 - bias), 0.96, this.hb);
  }

  locateOnStage(vx, vz, cos, sin) {
    // Track frame and soft barrier at the tree line.
    const prevS = this.s;
    const lo = locate(this.x, this.z, this.s); this.s = lo.s; this.d = lo.d;
    let ds = this.s - prevS;
    if (ds < -LEN / 2) { ds += LEN; this.lap++; }
    if (ds > LEN / 2) ds -= LEN;
    this.odo += ds;
    if (Math.abs(this.d) > WALL) {
      const p = at(this.s), nx = -p.tz * Math.sign(this.d), nz = p.tx * Math.sign(this.d);
      const pen = Math.abs(this.d) - WALL;
      this.x -= nx * pen * 0.5; this.z -= nz * pen * 0.5;
      const vn = vx * nx + vz * nz;
      if (vn > 0) {
        const nvx = vx - nx * vn * 1.3, nvz = vz - nz * vn * 1.3;
        this.u = (nvx * cos + nvz * sin) * 0.985; this.w = (-nvx * sin + nvz * cos) * 0.9; this.r *= 0.9;
        this.wallHit = Math.min(1, vn / 8);
      }
    }
    this.y = heightAt(this.s, this.d, this.x, this.z);
  }

  updateDrift(correcting) {
    this.slip = Math.atan2(this.w, Math.max(2, Math.abs(this.u)));
    // Bank a controlled slide on exit. A spin, barrier hit or stall loses
    // the pending charge. Repeatedly dragging locked wheels earns nothing.
    const angle = Math.abs(this.slip);
    const balance = smoothstep(0.08, 0.16, angle) * (1 - smoothstep(0.3, 0.52, angle));
    const drifting = balance * smoothstep(9, 16, this.u);
    this.drift += (drifting - this.drift) * 0.08;
    if (angle > 0.52 || this.wallHit > 0.01 || this.u < 9) {
      this.slideBlocked = true;
      this.slideCharge = 0;
    } else if (angle < 0.055) {
      this.slideBlocked = false;
      this.boost = Math.min(1, this.boost + this.slideCharge);
      this.slideCharge = 0;
    } else if (!this.slideBlocked && !this.boosting && this.w * this.r < 0) {
      const control = 0.16 + 0.12 * this.throttle + 0.65 * correcting;
      this.slideCharge = Math.min(0.32, this.slideCharge + DT * drifting * (1 - this.hb) * control);
    }
  }

  // inp: {steer -1..1, throttle 0..1, brake 0..1, hb bool, boost bool, shiftUp, shiftDown}
  step(inp) {
    const sp = Math.hypot(this.u, this.w);
    const catchSlide = smoothstep(0.055, 0.185, Math.abs(this.slip)) * smoothstep(6, 13, this.u);
    const correcting = this.steering(inp, sp, catchSlide);
    // Release promptly for a standing launch. A locked rear axle needs
    // longer to resume rolling at speed.
    const release = 8 + 20 * (1 - smoothstep(0, 5, sp));
    this.hb = clamp(this.hb + (inp.hb ? 10 : -release) * DT, 0, 1);
    const drive = this.engine(inp, sp);
    this.brakePressure += clamp(this.brake - this.brakePressure, -10 * DT, 15 * DT);

    const fx = Math.cos(this.h), fz = Math.sin(this.h);
    const track = at(this.s), cosH = fx*track.tx + fz*track.tz, sinH = fz*track.tx - fx*track.tz;
    const frontLoad = clamp(WEIGHT * FRONT - M * this.ax * HCG / L, 0.25 * WEIGHT, 0.82 * WEIGHT);
    const transfer = M * this.ay * HCG / TRACK;
    const frame = { cosH, sinH, k: track.k, sinD: Math.sin(this.steer), cosD: Math.cos(this.steer) };
    const [fl, fr, rl, rr] = this.tyres;
    const f = axle(this, fl, fr, frame, frontLoad, transfer * 0.59, 0.86);
    const r = axle(this, rl, rr, frame, WEIGHT - frontLoad, transfer * 0.41, 0.69 + 0.25 * catchSlide);
    this.surfF = f.kind; this.surfR = r.kind;

    this.distributeForces(f, r, drive, catchSlide);

    const grade = (at(this.s+2).y - at(this.s-2).y) * 0.25;
    const camber = (heightAt(this.s, this.d + TRACK/2) - heightAt(this.s, this.d - TRACK/2)) / TRACK;
    const crossfall = clamp(camber, -0.12, 0.12);
    const dir = clamp(this.u / 0.28, -1, 1);
    const resistance = 0.47 * this.u * Math.abs(this.u) + dir * (155 + 320 * (f.loose+r.loose) + 1.9 * sp * (f.wet+r.wet));
    const Fx = fl.bodyX + fr.bodyX + rl.bodyX + rr.bodyX - resistance;
    const Fy = fl.bodyY + fr.bodyY + rl.bodyY + rr.bodyY;
    const Mz = fl.moment + fr.moment + rl.moment + rr.moment;
    this.ax += (Fx / M - this.ax) * 12 * DT;
    this.ay += (Fy / M - this.ay) * 12 * DT;
    // Integrate momentum in world space. A yaw change alone cannot redirect
    // the car or change its kinetic energy. Gravity follows both road slopes.
    const gravity = G * smoothstep(0, 2, sp);
    const u = this.u + (Fx / M - gravity * (grade*cosH + crossfall*sinH)) * DT;
    const w = this.w + (Fy / M - gravity * (crossfall*cosH - grade*sinH)) * DT;
    // Rotate both momentum and chassis for the arcade corner assist.
    // This contributes no forward or braking impulse and preserves sideslip.
    const turn = (inp.cornerRate || 0) * DT;
    const tx = turn ? Math.cos(this.h + turn) : fx, tz = turn ? Math.sin(this.h + turn) : fz;
    const vx = u * tx - w * tz, vz = u * tz + w * tx;
    this.x += vx * DT; this.z += vz * DT;
    this.r += Mz / IZ * DT;
    this.h += this.r * DT + turn;
    const cos = Math.cos(this.h), sin = Math.sin(this.h);
    this.u = vx * cos + vz * sin; this.w = -vx * sin + vz * cos;

    this.locateOnStage(vx, vz, cos, sin);

    // Scrub responds to front understeer too, regardless of drift eligibility.
    const slipMax = Math.max(Math.abs(fl.alpha), Math.abs(fr.alpha), Math.abs(rl.alpha), Math.abs(rr.alpha));
    const skid = Math.max(smoothstep(0.04, 0.2, slipMax), this.hb, this.wheelspin * 0.85);
    this.scrub += (skid * smoothstep(1, 12, sp) - this.scrub) * DT * 21;
    this.updateDrift(correcting);

    // Damped pitch, roll and heave, with the rear axle following the front
    // over the same features rather than exciting both axles at once.
    this.pv += ((-this.ax * 0.006 - this.pitch) * 129 - this.pv * 15) * DT;
    this.pitch += this.pv * DT;
    this.rv += ((this.ay * 0.008 - this.roll) * 108 - this.rv * 13) * DT;
    this.roll += this.rv * DT;
    const road = (s, axle) => ((vnoise(s * 0.52, 3.1) - 0.5) * 0.045 + (vnoise(s * 2.4, 7.7) - 0.5) * 0.019) * axle.rough;
    const exc = (road(this.s + A*cosH, f) + road(this.s - B*cosH, r)) * 0.5;
    this.bumpV += ((exc * Math.min(1, sp / 12) - this.bump) * 328 - this.bumpV * 20) * DT;
    this.bump += this.bumpV * DT;
    this.splash = Math.max(this.splash * 0.9, Math.max(f.wet,r.wet) * Math.min(1, sp / 14));
    this.gravel = Math.max(this.gravel * 0.9, Math.max(f.loose,r.loose) * Math.min(1, sp / 12));
    this.wallHit *= 0.92; this.pop *= 0.9; this.liftOff *= 0.93;
  }
}

// Showcase driver. Steering, accelerator, brakes and bonus use the player model.
export class Autopilot {
  constructor(o = {}) {
    this.o = Object.assign({ vk: 0.99, hb: true, cs: 1.0, la: 1.0, hbt: 0.2, hk: 48 }, o);
    this.reset();
  }
  reset() { this.hbT = 0; this.cool = 0; }
  drive(car) {
    const sp = Math.max(0, car.u);
    const pa = at(car.s + 1.5 + sp * this.o.la * 0.3);
    const pl = at(car.s + 1.2);
    let eh = Math.atan2(pa.tz, pa.tx) - car.h; while (eh > Math.PI) eh -= 2 * Math.PI; while (eh < -Math.PI) eh += 2 * Math.PI;
    const ed = pl.line * 0.58 - car.d;
    const steer = eh + Math.atan2(this.o.cs * 2.0 * ed, sp + 4) + L * pa.k;
    const lock = steeringLock(Math.hypot(car.u, car.w), car.slip, steer);
    let vt = 99; for (let q = 0; q < 70; q += 5) vt = Math.min(vt, at(car.s + q).vmax * this.o.vk + q * 0.04);
    let thr = saturate(0.26 + (vt - sp) * 0.4);
    const brk = saturate((sp - vt - 0.7) * 0.28);
    this.cool -= DT; this.hbT -= DT;
    const kAhead = at(car.s + 10 + sp * 0.3).k;
    if (this.o.hb && this.cool <= 0 && Math.abs(kAhead) > 1 / this.o.hk && sp > 15 && Math.abs(car.slip) < 0.1) { this.hbT = this.o.hbt; this.cool = 2.6; }
    const hb = this.hbT > 0;
    if (hb) thr = 0.2;
    const sn = Math.min(1, Math.abs(steer / lock));
    thr = Math.min(thr, Math.max(0.26, 1 - sn * 0.85));
    if (Math.abs(car.slip) > 0.18) thr = Math.max(thr, 0.5);
    if (Math.abs(car.d) > 4.5) thr = Math.min(thr, 0.5);
    return { steer: clamp(steer / lock, -1, 1), throttle: thr, brake: brk, hb, boost: sp > 18 && Math.abs(car.slip) < 0.05 && car.boost > 0.6 && Math.abs(kAhead) < 1 / 200 };
  }
}
