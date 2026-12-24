import { T, locate } from '../src/stage.js';
const h = s => Math.atan2(T.tz[s], T.tx[s]);
let sk = 0; for (let s = 250; s < 290; s++) sk += T.k[s];
console.log('dh', (h(290)-h(250)).toFixed(3), 'sumk', sk.toFixed(3));
// point to right of s=270
const s=270, rx=-T.tz[s], rz=T.tx[s]; console.log(locate(T.x[s]+rx*3, T.z[s]+rz*3, 268), locate(T.x[s]+rx*3, T.z[s]+rz*3, -1));
// check what r car needs: integrate a kinematic car with r = u*k
