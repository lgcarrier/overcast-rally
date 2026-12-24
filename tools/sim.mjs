import { Car, Autopilot } from '../src/physics.js';
const car = new Car(), ap = new Autopilot(JSON.parse(process.argv[2] || '{}'));
let t = 0, maxD = 0, wall = 0, maxSlip = 0, slipT = 0, minV = 99, lapT = null; const log = [];
const s0 = car.odo;
while (t < 200) {
  const inp = ap.drive(car); car.step(inp); t += 1/120;
  maxD = Math.max(maxD, Math.abs(car.d)); if (car.wallHit > 0.5) wall++; maxSlip = Math.max(maxSlip, Math.abs(car.slip)); if (Math.abs(car.slip) > 0.1) slipT += 1/120;
  if (Math.round(t*120) % 240 === 0) log.push(Math.round(car.s)+':'+(car.u*3.6).toFixed(0)+'kmh g'+car.gear+' d'+car.d.toFixed(1)+' b'+car.slip.toFixed(2));
  if (car.odo > 2048 && lapT === null) lapT = t;
  if (lapT && car.odo > 4096) break;
}
console.log('lap1', lapT && lapT.toFixed(1), 's; t', t.toFixed(1), 'maxD', maxD.toFixed(2), 'wallFrames', wall, 'maxSlip', maxSlip.toFixed(2), 'slipTime', slipT.toFixed(1), 'boost', car.boost.toFixed(2), 'odo', car.odo.toFixed(0));
if (process.argv[3]) console.log(log.join(' | '));
