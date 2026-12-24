// OVERCAST — 120 Hz rally car physics: axle tyre model with friction ellipse, load transfer,
// 6-speed box, handbrake drifts, boost, plus the autopilot showcase driver.
import { at, locate, heightAt, puddle, ROAD, SHOULDER, WALL, LEN, wrap, onBridge, vnoise } from './stage.js';

export const DT = 1 / 120;
const M = 1230, IZ = 1750, A = 1.12, B = 1.38, L = A + B, HCG = 0.5, G = 9.81, RW = 0.32;
export const GEARS = [-3.2, 3.15, 2.18, 1.66, 1.32, 1.08, 0.9]; // index 0 = reverse
const FD = 4.4, IDLE = 950, REDLINE = 7800;

function torque(rpm) { // turbo flat-four: torque plateau 3500-6000 rpm
  const x = rpm / 1000;
  return 190 + 230 * Math.min(1, Math.max(0, (x - 2.0) / 1.6)) - 120 * Math.max(0, (x - 6.0) / 2.0) ** 1.4;
}
function tyre(alpha, Fz, mu, Bk) { // simplified Pacejka-like lateral curve
  const D = mu * Fz; return -D * Math.sin(1.35 * Math.atan(Bk * alpha));
}

export class Car {
  constructor() { this.reset(40); }
  reset(s, d = 0, speed = 0) {
    const p = at(s);
    this.x = p.x + -p.tz * d; this.z = p.z + p.tx * d; this.h = Math.atan2(p.tz, p.tx);
    this.u = speed; this.w = 0; this.r = 0; this.steer = 0; this.gear = speed > 0 ? Math.max(1, Math.min(6, Math.floor(speed / 8) + 1)) : 1;
    this.rpm = IDLE; this.ax = 0; this.ay = 0; this.s = s; this.d = d; this.y = heightAt(s, d);
    this.pitch = 0; this.roll = 0; this.pv = 0; this.rv = 0; this.bump = 0; this.bumpV = 0;
    this.boost = 0.35; this.boosting = false; this.drift = 0; this.slip = 0; this.hb = 0;
    this.surfF = 'tar'; this.surfR = 'tar'; this.splash = 0; this.gravel = 0; this.shiftT = 0; this.lastShift = 0;
    this.throttle = 0; this.brake = 0; this.wallHit = 0; this.odo = 0; this.lap = 0; this.yawN = { pitch: 0, roll: 0 };
    this.pop = 0; this.liftOff = 0;
  }
  surface(d, s) {
    const ad = Math.abs(d);
    if (onBridge(s) && ad < 4.5) return { mu: 0.8, kind: 'wood', pud: 0 };
    const pud = puddle(s, d);
    if (ad < ROAD + 0.1) return { mu: 0.92 - 0.3 * pud, kind: pud > 0.4 ? 'puddle' : 'tar', pud };
    if (ad < SHOULDER) return { mu: 0.66 - 0.2 * pud, kind: 'gravel', pud };
    return { mu: 0.5, kind: 'mud', pud: 0.3 };
  }
  // inp: {steer -1..1, throttle 0..1, brake 0..1, hb bool, boost bool, shiftUp, shiftDown}
  step(inp) {
    const sp = Math.hypot(this.u, this.w);
    // steering: speed-sensitive lock and rate
    const lock = 0.56 - 0.26 * Math.min(1, sp / 38);
    const target = inp.steer * lock + (inp.steerAdd || 0);
    const rate = 3.2 * DT;
    this.steer += Math.max(-rate, Math.min(rate, target - this.steer));
    const delta = this.steer;

    // gearbox (auto)
    const ratio = GEARS[this.gear] * FD;
    const wheelW = this.u / RW;
    let rpm = Math.abs(wheelW * ratio) * 60 / (2 * Math.PI);
    const clutch = rpm < IDLE * 1.6 && this.gear !== 0;
    if (clutch) rpm = Math.max(rpm, IDLE + inp.throttle * 3200);
    rpm = Math.max(IDLE, Math.min(REDLINE + 150, rpm));
    this.rpm += (rpm - this.rpm) * 0.35;
    this.shiftT = Math.max(0, this.shiftT - DT);
    if (!inp.manual) {
      if (this.gear > 0 && this.gear < 6 && this.rpm > 7250 && this.shiftT <= 0) { this.gear++; this.shiftT = 0.18; this.lastShift = 1; }
      else if (this.gear > 1 && this.rpm < 3500 && this.shiftT <= 0) { this.gear--; this.shiftT = 0.15; this.lastShift = -1; this.pop = 1; }
    }
    if (inp.shiftUp && this.gear < 6 && this.shiftT <= 0) { this.gear++; this.shiftT = 0.18; this.lastShift = 1; }
    if (inp.shiftDown && this.gear > 0 && this.shiftT <= 0) { this.gear--; this.shiftT = 0.15; this.lastShift = -1; this.pop = 1; }
    // reverse: hold brake when stopped
    if (this.gear >= 1 && this.u < 0.6 && inp.brake > 0.5 && inp.throttle < 0.1) { this.gear = 0; }
    if (this.gear === 0 && inp.throttle > 0.1 && this.u > -0.6) this.gear = 1;

    let thr = inp.throttle, brk = inp.brake;
    if (this.gear === 0) { thr = inp.brake; brk = inp.throttle; }
    this.throttle = thr; this.brake = brk;
    if (thr < 0.2 && this.liftT > 0.4) this.liftOff = 1; this.liftT = thr > 0.6 ? (this.liftT || 0) + DT : 0;

    const boosting = inp.boost && this.boost > 0.01 && this.gear > 0;
    this.boosting = boosting;
    if (boosting) this.boost = Math.max(0, this.boost - DT * 0.22);
    let Te = torque(this.rpm) * thr * (this.shiftT > 0.08 ? 0.1 : 1) * (boosting ? 1.65 : 1);
    if (this.rpm > REDLINE) Te *= 0.1;
    const Fdrive = Te * ratio * 0.88 / RW;

    // surfaces at each axle
    const fwd = { x: Math.cos(this.h), z: Math.sin(this.h) };
    const sF = this.surface(this.d + 0 * A, wrap(this.s + A)), sR = this.surface(this.d, wrap(this.s - B));
    this.surfF = sF.kind; this.surfR = sR.kind;
    const rain = 1;
    // load transfer
    const FzF = M * G * B / L - M * this.ax * HCG / L, FzR = M * G * A / L + M * this.ax * HCG / L;
    const muF = sF.mu, muR = sR.mu;

    // longitudinal forces (40:60 AWD split)
    const dir = Math.sign(this.u) || 1;
    let FxF = Fdrive * 0.38, FxR = Fdrive * 0.62;
    // traction limit (rally diff + driver modulation): keep lateral reserve unless the handbrake is up
    FxF = Math.min(FxF, muF * FzF * 0.55); FxR = Math.min(FxR, muR * FzR * 0.72);
    const brakeF = brk * 1.05 * M * G;
    FxF -= dir * brakeF * 0.6 * Math.min(1, Math.abs(this.u) * 2); FxR -= dir * brakeF * 0.4 * Math.min(1, Math.abs(this.u) * 2);
    this.hb = inp.hb ? Math.min(1, this.hb + DT * 8) : Math.max(0, this.hb - DT * 6);
    if (this.hb > 0) FxR = FxR * (1 - this.hb) - dir * muR * FzR * 0.85 * this.hb * Math.min(1, Math.abs(this.u));

    // lateral (slip angles in wheel frame)
    const vfl = this.w + A * this.r, ufl = this.u;
    const vlatF = -ufl * Math.sin(delta) + vfl * Math.cos(delta), vlonF = ufl * Math.cos(delta) + vfl * Math.sin(delta);
    const aF = Math.atan2(vlatF, Math.max(Math.abs(vlonF), 1.5));
    const aR = Math.atan2(this.w - B * this.r, Math.max(Math.abs(this.u), 1.5));
    let FyF = tyre(aF, FzF, muF, 7.5), FyR = tyre(aR, FzR, muR * 1.08 * (1 - 0.3 * this.hb), 13 * (1 - 0.5 * this.hb));
    // friction ellipse per axle
    const ell = (fx, fy, mu, fz) => { const m = Math.hypot(fx, fy), lim = mu * fz; return m > lim ? lim / m : 1; };
    let k = ell(FxF, FyF, muF, FzF); FxF *= k; FyF *= k;
    k = ell(FxR, FyR, muR, FzR); FxR *= k; FyR *= k;

    const drag = 0.4 * this.u * Math.abs(this.u) + 14 * this.u;
    const sinD = Math.sin(delta), cosD = Math.cos(delta);
    const Fx = FxF * cosD - FyF * sinD + FxR - drag;
    const Fy = FyF * cosD + FxF * sinD + FyR;
    const Mz = A * (FyF * cosD + FxF * sinD) - B * FyR;
    const du = Fx / M + this.w * this.r, dw = Fy / M - this.u * this.r;
    this.u += du * DT; this.w += dw * DT; this.r += Mz / IZ * DT;
    if (sp < 1.0) { this.w *= 0.9; this.r *= 0.9; }
    this.ax += ((Fx / M) - this.ax) * 0.2; this.ay += ((Fy / M) - this.ay) * 0.2;
    this.h += this.r * DT;
    const vx = this.u * fwd.x - this.w * fwd.z, vz = this.u * fwd.z + this.w * fwd.x;
    this.x += vx * DT; this.z += vz * DT;

    // track frame + soft barrier (tree line)
    const prevS = this.s;
    const lo = locate(this.x, this.z, this.s); this.s = lo.s; this.d = lo.d;
    let ds = this.s - prevS; if (ds < -LEN / 2) { ds += LEN; this.lap++; } if (ds > LEN / 2) ds -= LEN; this.odo += ds;
    if (Math.abs(this.d) > WALL) {
      const p = at(this.s), nx = -p.tz * Math.sign(this.d), nz = p.tx * Math.sign(this.d);
      const pen = Math.abs(this.d) - WALL;
      this.x -= nx * pen * 0.5; this.z -= nz * pen * 0.5;
      const vn = vx * nx + vz * nz;
      if (vn > 0) { // kill outward velocity, scrub speed
        const nvx = vx - nx * vn * 1.3, nvz = vz - nz * vn * 1.3;
        this.u = (nvx * fwd.x + nvz * fwd.z) * 0.985; this.w = (-nvx * fwd.z + nvz * fwd.x) * 0.9; this.r *= 0.9;
        this.wallHit = Math.min(1, vn / 8);
      }
    }
    this.y = heightAt(this.s, this.d, this.x, this.z);

    // drift detection & boost charging (slide angle into the corner)
    const beta = Math.atan2(this.w, Math.max(2, Math.abs(this.u)));
    this.slip = beta;
    const into = this.w * this.r < 0 ? 1 : 0.25;
    const drifting = Math.abs(beta) > 0.1 && this.u > 12;
    this.drift += ((drifting ? Math.min(1, Math.abs(beta) * 3) : 0) - this.drift) * 0.08;
    if (drifting) this.boost = Math.min(1, this.boost + DT * Math.abs(beta) * 0.9 * into);

    // suspension: pitch/roll from load transfer + bump springs from road texture
    const kp = 60, cp = 9;
    this.pv += (-this.ax * 0.009 - this.pitch) * kp * DT - this.pv * cp * DT; this.pitch += this.pv * DT;
    this.rv += (this.ay * 0.011 - this.roll) * kp * DT - this.rv * cp * DT; this.roll += this.rv * DT;
    const rough = sF.kind === 'gravel' ? 1 : sF.kind === 'mud' ? 1.6 : sF.kind === 'wood' ? 0.8 : 0.35;
    const exc = (vnoise(this.odo * 1.7, 3.1) - 0.5) * 0.04 * rough + (vnoise(this.odo * 6.3, 7.7) - 0.5) * 0.012 * rough;
    this.bumpV += (exc * Math.min(1, sp / 15) - this.bump) * 220 * DT - this.bumpV * 14 * DT; this.bump += this.bumpV * DT;
    this.splash = Math.max(this.splash * 0.9, sF.pud * Math.min(1, sp / 14));
    this.gravel = Math.max(this.gravel * 0.9, (sF.kind === 'gravel' || sF.kind === 'mud') ? Math.min(1, sp / 12) : 0);
    this.wallHit *= 0.92; this.pop *= 0.9; this.liftOff *= 0.9;
  }
}

// Autopilot: pure-pursuit on a racing line + speed envelope + scripted handbrake flicks.
export class Autopilot {
  constructor(o = {}) { this.hbT = 0; this.cool = 0; this.o = Object.assign({ vk: 0.95, hb: true, cs: 1.0, la: 1.0, hbt: 0.2, hk: 48 }, o); }
  drive(car) {
    const sp = Math.max(0, car.u);
    // Stanley-style tracking in the track frame: heading error + cross-track error + curvature feed-forward.
    // Because it steers the wheels relative to the path, a sliding car is counter-steered automatically.
    const pa = at(car.s + 1.5 + sp * this.o.la * 0.3);
    const pl = at(car.s + 1.2);
    let eh = Math.atan2(pa.tz, pa.tx) - car.h; while (eh > Math.PI) eh -= 2 * Math.PI; while (eh < -Math.PI) eh += 2 * Math.PI;
    const ed = pl.line - car.d;
    let steer = eh + Math.atan2(this.o.cs * 2.0 * ed, sp + 4) + 2.5 * pa.k;
    const lock = 0.56 - 0.26 * Math.min(1, sp / 38);
    // speed target from the braking envelope ahead (showcase pace)
    let vt = 99; for (let q = 0; q < 70; q += 5) vt = Math.min(vt, at(car.s + q).vmax * this.o.vk + q * 0.04);
    let thr = 0, brk = 0;
    if (sp < vt - 1) thr = Math.min(1, (vt - sp) * 0.35 + 0.35); else if (sp > vt + 1.5) brk = Math.min(1, (sp - vt) * 0.25);
    // handbrake flick at turn-in of tight bends
    this.cool -= 1 / 120; this.hbT -= 1 / 120;
    const kAhead = at(car.s + 10 + sp * 0.3).k;
    if (this.o.hb && this.cool <= 0 && Math.abs(kAhead) > 1 / this.o.hk && sp > 15 && Math.abs(car.slip) < 0.1) { this.hbT = this.o.hbt; this.cool = 2.6; }
    const hb = this.hbT > 0;
    if (hb) thr = 0.2;
    const sn = Math.min(1, Math.abs(steer / lock));
    thr = Math.min(thr, Math.max(0.2, 1 - sn * 1.1));
    if (Math.abs(car.slip) > 0.18) thr = Math.max(thr, 0.5);
    if (Math.abs(car.d) > 4.5) { thr = Math.min(thr, 0.5); }
    return { steer: Math.max(-1, Math.min(1, steer / lock)), throttle: thr, brake: brk, hb, boost: sp > 18 && Math.abs(car.slip) < 0.05 && car.boost > 0.6 && Math.abs(kAhead) < 1 / 200 };
  }
}
