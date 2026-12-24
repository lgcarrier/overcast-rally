import { Car } from '../src/physics.js';
const car = new Car(); car.reset(40, 0, 15); const o=[];
for (let i = 0; i < 240; i++) { car.step({ steer: 0.3, throttle: 0.3, brake: 0, hb: false }); if (i%12==0) o.push(i+' u'+car.u.toFixed(2)+' w'+car.w.toFixed(2)+' r'+car.r.toFixed(3)+' st'+car.steer.toFixed(3)+' d'+car.d.toFixed(1)+' '+car.surfF+' wall'+car.wallHit.toFixed(2)); }
console.log(o.join('\n'));