// All scoring is in simulation time. Car.odo is signed and continuous through
// the seam, but resets on recovery. Read its increment on either side of step.
import { DT } from './physics.js';
import { LEN } from './stage.js';

export const MEDALS = [['Gold', 65], ['Silver', 75], ['Bronze', 90]];
export const PENALTY = 2;
export const SECTORS = 4;

export function clock(seconds, precise = true) {
  const ms = Math.round(seconds * 1000);
  const time = Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0');
  return precise ? time + '.' + String(ms % 1000).padStart(3, '0') : time;
}

export class Trial {
  constructor() {
    this.best = null;
    try {
      const times = JSON.parse(localStorage.getItem('overcast.pine-ridge.v1'));
      if (Array.isArray(times) && times.length === SECTORS &&
          times.every((s,i) => Number.isFinite(s) && s > (times[i-1] ?? 0))) this.best = times;
    } catch { /* Storage can be unavailable in a private browser. */ }
    this.reset();
  }

  reset() {
    this.ticks = this.distance = this.recoveries = 0;
    this.splits = [];
    this.previous = this.best;
    this.record = false;
  }

  get elapsed() { return this.ticks * DT + PENALTY * this.recoveries; }
  get medal() { return MEDALS.find(([,s]) => this.elapsed <= s)?.[0]; }

  // True only on a new split. Backtracking cannot award the same gate twice.
  step(metres) {
    this.ticks++;
    this.distance += metres;
    const gate = this.splits.length + 1;
    if (this.distance < gate * LEN / SECTORS) return false;
    this.splits.push(this.elapsed);
    if (gate === SECTORS && (!this.best || this.elapsed < this.best.at(-1))) {
      this.best = this.splits.slice();
      this.record = true;
      try { localStorage.setItem('overcast.pine-ridge.v1', JSON.stringify(this.best)); }
      catch { /* Keep a session record if persistence is blocked. */ }
    }
    return true;
  }
}
