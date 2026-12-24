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

// Retain steering authority when catching a slide. No knowledge of the road line.
function steeringLock(speed, slip, demand) {
  const counter = slip * demand > 0 ? Math.min(0.32, Math.abs(slip)) : 0;
  return 0.054 + 0.505 / (1 + (speed/8.15)**2) + counter;
}

// Two contact patches per axle. Rubber loses grip per unit of vertical load
// as it is compressed, so weighting the outside tyre costs net cornering force.
function grip(load, mu) {
  return mu * load * (1.135 - 0.135 * load / (WEIGHT * 0.25));
}
function lateral(alpha, stiffness) {
  return -Math.sin(1.42 * Math.atan(stiffness * alpha)); // signed fraction of peak force
}
function reserve(y) {
  return Math.sqrt(Math.max(0, 1 - y*y));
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

  axle(offset, cosH, sinH, curvature, load, transfer) {
    // Project each wheel onto the local road frame, including yaw when sideways.
    const half = TRACK * 0.5;
    const d = this.d + offset * sinH - 0.5 * curvature * (offset * cosH)**2;
    const s = this.s + offset * cosH;
    const left = this.surface(d - half*cosH, wrap(s + half*sinH));
    const right = this.surface(d + half*cosH, wrap(s - half*sinH));
    const loadL = clamp(load * 0.5 + transfer, 0, load);
    return {
      limit: grip(loadL, left.mu) + grip(load-loadL, right.mu),
      kind: left.mu < right.mu ? left.kind : right.kind,
      wet: Math.max(left.pud, right.pud), loose: (left.loose + right.loose) * 0.5,
      rough: (left.rough + right.rough) * 0.5,
    };
  }

  engine(inp) {
    const speed = Math.abs(this.u);
    // Stop before engaging reverse. A short brake tap at a hairpin mustn't
    // catch reverse and a forward command first brakes a reversing car.
    this.reverseT = inp.brake > 0.5 && inp.throttle < 0.1 && speed < 0.22 && !inp.hb ? this.reverseT + DT : 0;
    if (this.gear > 0 && (this.reverseT > 0.25 || (inp.shiftDown && this.gear === 1 && speed < 0.22))) this.gear = 0;
    if (this.gear === 0 && (inp.throttle > 0.1 || inp.shiftUp) && this.u > -0.22) this.gear = 1;
    const reverse = this.gear === 0;
    const throttle = reverse ? inp.brake : inp.throttle;
    this.brake = reverse ? inp.throttle : inp.brake;
    if (this.throttle >= 0.4 && throttle < 0.4) this.liftOff = this.turbo;
    this.throttle = throttle;
    this.boosting = !!inp.boost && this.boost > 0.01 && !reverse && throttle > 0.1;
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
    const target = clamp(Math.max(coupled + blip, IDLE + launch), IDLE, REDLINE + 80);
    this.rpm += (target - this.rpm) * DT * (this.shiftT ? 31 : 20);
    const spool = smoothstep(1550, 3650, this.rpm) * Math.sqrt(throttle);
    this.turbo += (spool - this.turbo) * DT * (spool > this.turbo ? 3.2 + this.rpm / 1800 : 8);
    const engage = 1 - smoothstep(0, 0.09, this.shiftT);
    const limiter = 1 - (reverse ? smoothstep(8, 10, speed) : smoothstep(REDLINE-150, REDLINE, coupled));
    const drive = torque(this.rpm, this.turbo) * throttle * (this.boosting ? 1.48 : 1);
    const overrun = (20 + this.rpm * 0.006) * smoothstep(IDLE, 2400, coupled) * (1 - throttle)**2;
    return (drive * limiter - overrun) * ratio * FD * 0.89 / RW * engage;
  }

  // inp: {steer -1..1, throttle 0..1, brake 0..1, hb bool, boost bool, shiftUp, shiftDown}
  step(inp) {
    const sp = Math.hypot(this.u, this.w);
    const target = inp.steer * steeringLock(sp, this.slip, inp.steer) + (inp.steerAdd || 0);
    const rate = (target * this.steer < 0 ? 3.6 : 1.25 + 1.95 / (1 + sp/10)) * DT;
    this.steer += clamp(target - this.steer, -rate, rate);
    this.hb = clamp(this.hb + (inp.hb ? 10 : -6.5) * DT, 0, 1);
    const drive = this.engine(inp);

    const fx = Math.cos(this.h), fz = Math.sin(this.h);
    const track = at(this.s), cosH = fx*track.tx + fz*track.tz, sinH = fz*track.tx - fx*track.tz;
    const frontLoad = WEIGHT * FRONT - M * this.ax * HCG / L;
    const transfer = M * this.ay * HCG / TRACK;
    const f = this.axle(A, cosH, sinH, track.k, frontLoad, transfer * 0.59);
    const r = this.axle(-B, cosH, sinH, track.k, WEIGHT - frontLoad, transfer * 0.41);
    this.surfF = f.kind; this.surfR = r.kind;
    const sinD = Math.sin(this.steer), cosD = Math.cos(this.steer);
    const vF = this.w + A * this.r;
    const aF = Math.atan2(vF * cosD - this.u * sinD, Math.max(Math.abs(this.u * cosD + vF * sinD), 1.65));
    const aR = Math.atan2(this.w - B * this.r, Math.max(Math.abs(this.u), 1.65));
    const yF = lateral(aF, 9.3), yR = lateral(aR, 12.5);

    // The centre coupling responds to available grip and rear breakaway.
    // Allocate excess drive to the other axle, leaving room for steering
    // forces. Pulling the handbrake opens the centre and locks the rears.
    const catchSlide = smoothstep(0.065, 0.22, Math.abs(aR));
    const capF = 0.97 * f.limit * reserve(0.86 * yF);
    const capR = 0.99 * r.limit * reserve((0.68 + 0.25 * catchSlide) * yR) * (1 - this.hb);
    const demand = Math.abs(drive) * (1 - 0.64 * this.hb);
    const share = clamp(0.41 + (capF / (capF + capR) - 0.5) * 0.46 + catchSlide * 0.17, 0.31, 0.68);
    const front = Math.min(capF, Math.max(share * demand, demand - capR));
    const rear = Math.min(capR, demand - front);
    this.frontSplit = front + rear > 1 ? front / (front + rear) : share;
    // ABS progressively gives up brake force when trail braking. Preserve
    // more side force on the rear axle as the load moves towards the nose.
    const dir = clamp(this.u / 0.28, -1, 1);
    const brake = this.brake * WEIGHT * 1.16;
    const bias = 0.69 + 0.21 * catchSlide;
    const brakeF = Math.min(brake * bias, f.limit * 0.99 * reserve((0.75 - 0.2 * catchSlide) * yF));
    const brakeR = Math.min(brake * (1-bias), r.limit * 0.97 * reserve(0.96*yR));
    const FxF = clamp(front * Math.sign(drive) - dir * brakeF, -f.limit, f.limit);
    const FxR = clamp(rear * Math.sign(drive) - dir * (brakeR * (1-this.hb) + r.limit*0.95*this.hb), -r.limit, r.limit);
    const FyF = f.limit * yF * reserve(FxF / f.limit);
    const FyR = r.limit * yR * reserve(FxR / r.limit) * (1 - 0.74 * this.hb);

    const grade = (at(this.s+2).y - at(this.s-2).y) * 0.25;
    const resistance = 0.47 * this.u * Math.abs(this.u) + dir * (155 + 320 * (f.loose+r.loose) + 1.9 * sp * (f.wet+r.wet));
    const slope = WEIGHT * (grade*cosH + track.bank*sinH) * smoothstep(0, 2, sp);
    const Fx = FxF * cosD - FyF * sinD + FxR - resistance - slope;
    const Fy = FyF * cosD + FxF * sinD + FyR;
    // Effective pneumatic trail behind each tyre centre produces a restoring
    // moment when grip returns. Flip the contact patch ordering in reverse.
    const trail = 0.07 * dir;
    const Mz = A * (FyF * cosD + FxF * sinD) - B * FyR - trail * (FyF + FyR);
    this.u += (Fx / M + this.w * this.r) * DT;
    this.w += (Fy / M - this.u * this.r) * DT;
    this.r += Mz / IZ * DT;
    if (sp < 1.0) { this.w *= 0.9; this.r *= 0.9; }
    this.ax += (Fx / M - this.ax) * 12 * DT;
    this.ay += (Fy / M - this.ay) * 12 * DT;
    this.h += this.r * DT;
    const vx = this.u * fx - this.w * fz, vz = this.u * fz + this.w * fx;
    this.x += vx * DT; this.z += vz * DT;

    // Track frame and soft barrier at the tree line.
    const prevS = this.s;
    const lo = locate(this.x, this.z, this.s); this.s = lo.s; this.d = lo.d;
    let ds = this.s - prevS; if (ds < -LEN / 2) { ds += LEN; this.lap++; } if (ds > LEN / 2) ds -= LEN; this.odo += ds;
    if (Math.abs(this.d) > WALL) {
      const p = at(this.s), nx = -p.tz * Math.sign(this.d), nz = p.tx * Math.sign(this.d);
      const pen = Math.abs(this.d) - WALL;
      this.x -= nx * pen * 0.5; this.z -= nz * pen * 0.5;
      const vn = vx * nx + vz * nz;
      if (vn > 0) {
        const nvx = vx - nx * vn * 1.3, nvz = vz - nz * vn * 1.3;
        this.u = (nvx * fx + nvz * fz) * 0.985; this.w = (-nvx * fz + nvz * fx) * 0.9; this.r *= 0.9;
        this.wallHit = Math.min(1, vn / 8);
      }
    }
    this.y = heightAt(this.s, this.d, this.x, this.z);

    // Scrub responds to front understeer too, regardless of drift eligibility.
    const skid = Math.max(smoothstep(0.04, 0.2, Math.max(Math.abs(aF), Math.abs(aR))), this.hb);
    this.scrub += (skid * smoothstep(1, 12, sp) - this.scrub) * DT * 21;
    const beta = Math.atan2(this.w, Math.max(2, Math.abs(this.u)));
    this.slip = beta;
    const into = this.w * this.r < 0 ? 1 : 0.25;
    const drifting = Math.abs(beta) > 0.1 && this.u > 12;
    this.drift += ((drifting ? Math.min(1, Math.abs(beta) * 3) : 0) - this.drift) * 0.08;
    if (drifting) this.boost = Math.min(1, this.boost + DT * Math.abs(beta) * 0.9 * into);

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
