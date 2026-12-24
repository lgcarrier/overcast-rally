import { T, LEN, locate, heightAt } from '../src/stage.js';
let minSep = 1e9, at = 0;
for (let i = 0; i < LEN; i += 2) for (let j = 0; j < LEN; j += 2) { let ds = Math.abs(i - j); ds = Math.min(ds, LEN - ds); if (ds < 150) continue; const d = Math.hypot(T.x[i]-T.x[j], T.z[i]-T.z[j]); if (d < minSep) { minSep = d; at = [i, j]; } }
let kmax = 0, ks = 0; for (let s = 0; s < LEN; s++) if (Math.abs(T.k[s]) > kmax) { kmax = Math.abs(T.k[s]); ks = s; }
const xs = [...T.x], zs = [...T.z];
console.log('minSep', minSep.toFixed(1), at, 'minR', (1/kmax).toFixed(1), 'at', ks, 'bridge', T.bridge, 'vmin', Math.min(...T.vmax).toFixed(1));
console.log('bbox', Math.min(...xs).toFixed(0), Math.max(...xs).toFixed(0), Math.min(...zs).toFixed(0), Math.max(...zs).toFixed(0), 'y', Math.min(...T.y).toFixed(1), Math.max(...T.y).toFixed(1));
const corners = []; for (let s = 0; s < LEN; s++) { const k = Math.abs(T.k[s]); if (k > 1/80 && k >= Math.abs(T.k[(s+1)%LEN]) && k >= Math.abs(T.k[(s-1+LEN)%LEN])) corners.push(s + ':R' + (1/k).toFixed(0) + (T.k[s]>0?'R':'L')); }
console.log('corners', corners.join(' '));
const l = locate(T.x[500] + 3, T.z[500], -1); console.log('locate', l, heightAt(500, 2));
let t0 = performance.now(); for (let i = 0; i < 100000; i++) locate(T.x[i % LEN] + 5, T.z[i % LEN] - 4, -1); console.log('locate ms/100k', (performance.now() - t0).toFixed(0));
