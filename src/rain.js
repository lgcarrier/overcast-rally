// OVERCAST — windshield rain: 60 Hz drop simulation (births, airflow/gravity sliding, trails, merging,
// puddle spray bursts, wiper clearing) rendered into a drop normal map that the glass shader refracts through.
import * as THREE from 'three';
import { GLASS, dropMaterial } from './shaders.js';

const MAX = 1400;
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
    this.geom = g;
    this.mesh = new THREE.Mesh(g, dropMaterial()); this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.mesh);
    this.cam = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
    this.acc = 0; this.wt = 0; this.wPrev = [0, 0]; this.wAng = [0, 0]; this.frozen = false; this.intensity = 1;
    for (let i = 0; i < 420; i++) this.spawn((Math.random() - 0.5) * GLASS.W, Math.random() * GLASS.H, 0.0013 + Math.random() ** 2.2 * 0.004);
  }
  angleAt(t) { // wiper angle over one cycle: up-sweep, down-sweep, park pause
    const { TU, TD, A } = GLASS;
    if (t < TU) return A * ease(t / TU);
    if (t < TU + TD) return A * (1 - ease((t - TU) / TD));
    return 0;
  }
  setPhase(p) { this.wt = p * GLASS.T; this.frozen = true; this.wAng[0] = this.wAng[1] = this.wPrev[0] = this.wPrev[1] = this.angleAt(this.wt); }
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
    // wipers
    if (!this.frozen) this.wt = (this.wt + h) % GLASS.T;
    this.wPrev[0] = this.wAng[0]; this.wPrev[1] = this.wAng[1];
    this.wAng[0] = this.angleAt(this.wt); this.wAng[1] = this.angleAt(this.wt);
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
    const air = sp * sp * 0.00011, grav = 0.05;
    for (let i = 0; i < this.n; i++) {
      const r = this.r[i];
      const m = (r / 0.003) ** 2;
      let fy = -grav * m + air * (r / 0.003) * (0.5 + this.y[i] / H);
      let fx = air * 0.35 * this.x[i] * (r / 0.003);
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
    // merging (spatial hash, 8 mm cells)
    const cell = 0.008, grid = new Map();
    for (let i = 0; i < this.n; i++) {
      const key = Math.floor(this.x[i] / cell) * 4096 + Math.floor(this.y[i] / cell);
      let l = grid.get(key); if (!l) grid.set(key, l = []); l.push(i);
    }
    const dead = new Uint8Array(this.n);
    for (let i = 0; i < this.n; i++) {
      if (dead[i]) continue;
      const cx = Math.floor(this.x[i] / cell), cy = Math.floor(this.y[i] / cell);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const l = grid.get((cx + a) * 4096 + cy + b); if (!l) continue;
        for (const j of l) {
          if (j <= i || dead[j]) continue;
          const dx = this.x[j] - this.x[i], dy = this.y[j] - this.y[i], rr = (this.r[i] + this.r[j]) * 0.9;
          if (dx * dx + dy * dy < rr * rr) {
            const v1 = this.r[i] ** 3, v2 = this.r[j] ** 3, v = v1 + v2;
            this.x[i] = (this.x[i] * v1 + this.x[j] * v2) / v; this.y[i] = (this.y[i] * v1 + this.y[j] * v2) / v;
            this.r[i] = Math.min(0.0065, Math.cbrt(v)); dead[j] = 1;
          }
        }
      }
    }
    // wiper sweep clears the arcs it crosses
    const P = [GLASS.P1, GLASS.P2], LL = [GLASS.L1, GLASS.L2];
    for (let i = this.n - 1; i >= 0; i--) {
      if (dead[i]) { this.kill(i); continue; }
      const x = this.x[i], y = this.y[i];
      if (y < -0.01 || y > H + 0.01 || x < -W / 2 - 0.01 || x > W / 2 + 0.01) { this.kill(i); continue; }
      for (let w = 0; w < 2; w++) {
        const qx = x - P[w][0], qy = y - P[w][1], rr = Math.hypot(qx, qy);
        if (rr < 0.09 || rr > LL[w]) continue;
        const phi = Math.atan2(qy, qx), a0 = Math.min(this.wPrev[w], this.wAng[w]) - 0.012, a1 = Math.max(this.wPrev[w], this.wAng[w]) + 0.012;
        if (a1 - a0 > 0.03 && phi >= a0 && phi <= a1) { this.kill(i); break; }
      }
    }
  }
  render(renderer) {
    const a = this.attr.array, W = GLASS.W, H = GLASS.H;
    for (let i = 0; i < this.n; i++) {
      const sp = Math.min(2.2, Math.abs(this.vy[i]) * 25);
      a[i * 4] = this.x[i] / W + 0.5; a[i * 4 + 1] = this.y[i] / H;
      a[i * 4 + 2] = this.r[i] / W * 2.0 / (1 + sp * 0.25); a[i * 4 + 3] = this.r[i] / H * 2.0 * (1 + sp);
    }
    this.attr.needsUpdate = true; this.geom.instanceCount = this.n;
    renderer.setRenderTarget(this.rt); renderer.setClearColor(0x808000, 0); renderer.clear(true, false, false);
    renderer.render(this.scene, this.cam);
  }
}
