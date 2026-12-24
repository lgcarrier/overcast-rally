import { Car, Autopilot } from '../src/physics.js';
import { at } from '../src/stage.js';
const car = new Car(); const ap = new Autopilot({hb:false, vk:0.8});
// open-loop: steer constant right at 15 m/s
car.reset(40, 0, 15);
for (let i = 0; i < 240; i++) { car.step({ steer: 0.3, throttle: 0.3, brake: 0, hb: false }); }
console.log('open loop steer+0.3: r', car.r.toFixed(3), 'u', car.u.toFixed(1), 'w', car.w.toFixed(2), 'h', car.h.toFixed(2));
car.reset(40, 0, 0); let out = [];
for (let i = 0; i < 120*14; i++) { const inp = ap.drive(car); car.step(inp); if (i % 30 === 0) out.push((i/120).toFixed(2)+' s'+car.s.toFixed(0)+' k'+(at(car.s).k*1000).toFixed(1)+' d'+car.d.toFixed(2)+' st'+inp.steer.toFixed(2)+' u'+car.u.toFixed(1)+' b'+car.slip.toFixed(2)+' r'+car.r.toFixed(2)); }
console.log(out.join('\n'));
