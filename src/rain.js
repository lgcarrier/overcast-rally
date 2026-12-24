// OVERCAST — windshield rain: 60 Hz drop simulation (births, airflow/gravity sliding, trails, merging,
// puddle spray bursts, wiper clearing) rendered into a drop normal map that the glass shader refracts through.
import * as THREE from 'three';
import { GLASS, dropMaterial } from './shaders.js';

const MAX = 1400;
const FLAT_NORMAL = new THREE.Color(0.5, 0.5, 0);
const CELL = 0.012, STRIDE = Math.ceil(GLASS.W / CELL) + 4;
const GRID = STRIDE * (Math.ceil(GLASS.H / CELL) + 4);
const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * x);

export class Rain {
  constructor(renderer, size = [1024, 640]) {
    this.rt = new THREE.WebGLRenderTarget(size[0], size[1], { depthBuffer: false });
    this.rt.texture.generateMipmaps = false;
    this.x = new Float32Array(MAX); this.y = new Float32Array(MAX); this.r = new Float32Array(MAX);
    this.vx = new Float32Array(MAX); this.vy = new Float32Array(MAX); this.trail = new Float32Array(MAX); this.n = 0;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    this.attr = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.attr.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iDrop', this.attr); g.instanceCount = 0;
    this.flow = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iFlow', this.flow);
    this.cells = new Int16Array(GRID); this.next = new Int16Array(MAX);
    this.bucket = new Int16Array(MAX); this.dead = new Uint8Array(MAX);
    this.geom = g;
    this.mesh = new THREE.Mesh(g, dropMaterial()); this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.mesh);
    this.cam = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
    this.acc = 0; this.wt = 0; this.cycle = 0; this.wAng = [0]; this.frozen = false; this.intensity = 1;
    for (let i = 0; i < 420; i++) this.spawn((Math.random() - 0.5) * GLASS.W, Math.random() * GLASS.H, 0.0013 + Math.random() ** 2.2 * 0.004);
  }
  angleAt(t) { // wiper angle over one cycle: up-sweep, down-sweep, park pause
    const { TU, TD, A } = GLASS;
    if (t < TU) return A * ease(t / TU);
    if (t < TU + TD) return A * (1 - ease((t - TU) / TD));
    return 0;
  }
  setPhase(p) { this.wt = p * GLASS.T; this.frozen = true; this.wAng[0] = this.angleAt(this.wt); }
  get bladeAngle() { return GLASS.PARK + GLASS.SWEEP * this.wAng[0] / GLASS.A; }
  spawn(x, y, r) {
    if (this.n >= MAX) { // recycle the smallest of a few random picks
      let k = Math.floor(Math.random() * this.n); for (let q = 0; q < 4; q++) { const j = Math.floor(Math.random() * this.n); if (this.r[j] < this.r[k]) k = j; }
      this.kill(k);
    }
    const i = this.n++; this.x[i] = x; this.y[i] = y; this.r[i] = r; this.vx[i] = 0; this.vy[i] = 0; this.trail[i] = 0;
  }
  kill(i) { const j = --this.n; this.x[i] = this.x[j]; this.y[i] = this.y[j]; this.r[i] = this.r[j]; this.vx[i] = this.vx[j]; this.vy[i] = this.vy[j]; this.trail[i] = this.trail[j]; }
  update(dt, car) { this.acc += Math.min(dt, 0.1); while (this.acc >= 1 / 60) { this.acc -= 1 / 60; this.tick(1 / 60, car); } }
  tick(h, car) {
    const W = GLASS.W, H = GLASS.H, sp = Math.max(0, car ? car.u : 0);
    const prev = this.bladeAngle;
    if (!this.frozen) {
      this.wt += h;
      if (this.wt >= GLASS.T) { this.wt -= GLASS.T; this.cycle++; }
    }
    this.wAng[0] = this.angleAt(this.wt);
    // births: rain rate rises with speed (more drops intercepted)
    const rate = this.intensity * (110 + sp * 11) * h;
    let nb = Math.floor(rate) + (Math.random() < rate % 1 ? 1 : 0);
    for (let k = 0; k < nb; k++) this.spawn((Math.random() - 0.5) * W, Math.random() * H, 0.0013 + Math.random() ** 2.2 * 0.0042);
    // puddle spray bursts from the front wheels / car ahead spray
    if (car && car.splash > 0.35 && sp > 8 && Math.random() < car.splash * 0.5) {
      const m = 10 + Math.floor(Math.random() * 25 * car.splash);
      const cx = (Math.random() - 0.5) * W;
      for (let k = 0; k < m; k++) this.spawn(cx + (Math.random() - 0.5) * 0.6, Math.random() ** 2 * H * 0.5, 0.001 + Math.random() ** 2 * 0.004);
    }
    // motion: gravity slides big drops down, airflow pushes them up & outwards at speed
    const air = sp * sp * 0.000152, grav = 0.05;
    for (let i = 0; i < this.n; i++) {
      const r = this.r[i];
      const m = (r / 0.003) ** 2;
      let fy = -grav * m + air * (r / 0.003) * (0.5 + this.y[i] / H);
      let fx = (air * 1.08 * this.x[i] - (car?.ay || 0) * 0.0018) * (r / 0.003);
      const thr = 0.018; // static friction threshold
      if (Math.hypot(fx, fy) < thr) { fx = fy = 0; }
      this.vx[i] += (fx - this.vx[i]) * 0.25; this.vy[i] += (fy - this.vy[i]) * 0.25;
      const dx = this.vx[i] * h, dy = this.vy[i] * h;
      this.x[i] += dx + (Math.random() - 0.5) * Math.abs(dy) * 0.6; this.y[i] += dy;
      this.trail[i] += Math.hypot(dx, dy);
      if (this.trail[i] > 0.006 && r > 0.0016) { // leave a beaded trail, lose volume
        this.trail[i] = 0; this.r[i] = r * 0.985;
        if (this.n < MAX) { const j = this.n++; this.x[j] = this.x[i] - dx * 2; this.y[j] = this.y[i] - dy * 2; this.r[j] = r * 0.32; this.vx[j] = this.vy[j] = this.trail[j] = 0; }
      }
    }
    // Linked spatial bins, reused every tick. A one-cell border allows the
    // neighbourhood search to cover drops against the seal without wrapping.
    const { cells, next, bucket, dead } = this;
    cells.fill(-1); dead.fill(0, 0, this.n);
    for (let i = 0; i < this.n; i++) {
      const x = this.x[i] + W / 2, y = this.y[i];
      if (x < 0 || x > W || y < 0 || y > H) { dead[i] = 1; continue; }
      const key = Math.floor(x / CELL) + 1 + (Math.floor(y / CELL) + 1) * STRIDE;
      bucket[i] = key; next[i] = cells[key]; cells[key] = i;
    }
    for (let i = 0; i < this.n; i++) {
      if (dead[i]) continue;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        for (let j = cells[bucket[i] + a + b * STRIDE]; j > i; j = next[j]) {
          if (dead[j]) continue;
          const dx = this.x[j] - this.x[i], dy = this.y[j] - this.y[i], rr = (this.r[i] + this.r[j]) * 0.9;
          if (dx * dx + dy * dy < rr * rr) {
            const v1 = this.r[i] ** 3, v2 = this.r[j] ** 3, v = v1 + v2;
            this.x[i] += dx * v2 / v; this.y[i] += dy * v2 / v;
            this.r[i] = Math.min(0.0065, Math.cbrt(v)); dead[j] = 1;
          }
        }
      }
    }
    const a0 = Math.min(prev, this.bladeAngle), a1 = Math.max(prev, this.bladeAngle);
    for (let i = this.n - 1; i >= 0; i--) {
      if (dead[i]) { this.kill(i); continue; }
      const dx = this.x[i] - GLASS.pivot[0], dy = this.y[i] - GLASS.pivot[1];
      const r = Math.sqrt(dx * dx + dy * dy);
      if (r < GLASS.root || r > GLASS.tip) continue;
      const phi = Math.atan2(dy, dx), halfWidth = 0.0045 / r;
      if (phi >= a0 - halfWidth && phi <= a1 + halfWidth) this.kill(i);
    }
  }
  render(renderer) {
    const a = this.attr.array, flow = this.flow.array, W = GLASS.W, H = GLASS.H;
    for (let i = 0; i < this.n; i++) {
      const vx = this.vx[i], vy = this.vy[i], speed = Math.min(1, Math.sqrt(vx * vx + vy * vy) * 6.5);
      a[i * 4] = this.x[i] / W + 0.5; a[i * 4 + 1] = this.y[i] / H;
      a[i * 4 + 2] = this.r[i] / W * 1.80 / (1 + speed * 0.16);
      a[i * 4 + 3] = this.r[i] / H * 1.76;
      // A short section of runoff follows the droplet. Scale the drag by
      // the droplet diameter so the smallest beads remain close to circular.
      flow[i * 2] = Math.max(-4.5, Math.min(4.5, vx * 20));
      flow[i * 2 + 1] = Math.max(-4.5, Math.min(4.5, vy * 20));
    }
    this.attr.needsUpdate = this.flow.needsUpdate = true; this.geom.instanceCount = this.n;
    renderer.setRenderTarget(this.rt); renderer.setClearColor(FLAT_NORMAL, 0); renderer.clear(true, false, false);
    renderer.render(this.scene, this.cam);
  }
}
