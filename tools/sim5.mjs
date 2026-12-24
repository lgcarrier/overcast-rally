import { Car } from '../src/physics.js';
import * as S from '../src/stage.js';
for (const thr of [0, 0.3, 1]) { const car = new Car(); car.reset(40, 0, 29);
 // remove track: override locate-dependent stuff by keeping car on a flat infinite plane? we just read r after 1s
 const lock = 0.56 - 0.26 * Math.min(1, 29 / 38);
 for (let i = 0; i < 90; i++) car.step({ steer: 0.09/lock, throttle: thr, brake: 0, hb: false });
 console.log('thr', thr, 'r', car.r.toFixed(3), 'u', car.u.toFixed(1), 'w', car.w.toFixed(2), 'steer', car.steer.toFixed(3), 'ay', car.ay.toFixed(2), 'kin r', (car.u*car.steer/2.5).toFixed(3)); }