// OVERCAST — keyboard (QWERTY/AZERTY via physical key codes + arrows), gamepad and touch controls.
export class Input {
  constructor() {
    this.k = new Set(); this.steerK = 0; this.touch = { steer: 0, gas: 0, brake: 0, hb: 0, boost: 0 }; this.pad = null;
    this.onDrive = () => {}; this.onAuto = () => {}; this.onCam = () => {}; this.onMute = () => {}; this.onReset = () => {}; this.onAny = () => {};
    const DRIVE = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyZ', 'KeyQ']);
    addEventListener('keydown', (e) => {
      this.onAny();
      if (e.repeat) { if (DRIVE.has(e.code)) e.preventDefault(); return; }
      if (DRIVE.has(e.code)) { e.preventDefault(); this.k.add(e.code); this.onDrive(); }
      else if (e.code === 'Enter') this.onAuto();
      else if (e.code === 'KeyC') this.onCam();
      else if (e.code === 'KeyM' || e.key === 'm' || e.key === 'M') this.onMute();
      else if (e.code === 'KeyR') this.onReset();
    });
    addEventListener('keyup', (e) => this.k.delete(e.code));
    addEventListener('blur', () => this.k.clear());
    addEventListener('pointerdown', () => this.onAny());
    this.bindTouch();
  }
  bindTouch() {
    const pad = document.getElementById('steerpad'); if (!pad) return;
    let id = null, x0 = 0;
    const knob = pad.querySelector('.knob');
    pad.addEventListener('pointerdown', (e) => { id = e.pointerId; x0 = e.clientX; pad.setPointerCapture(id); this.onDrive(); });
    pad.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; const v = Math.max(-1, Math.min(1, (e.clientX - x0) / (pad.clientWidth * 0.32))); this.touch.steer = v; if (knob) knob.style.transform = 'translateX(' + (v * 34) + 'px)'; });
    const up = (e) => { if (e.pointerId !== id) return; id = null; this.touch.steer = 0; if (knob) knob.style.transform = ''; };
    pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up);
    for (const b of document.querySelectorAll('[data-t]')) {
      const key = b.dataset.t;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); this.touch[key] = 1; b.classList.add('on'); this.onDrive(); });
      const off = () => { this.touch[key] = 0; b.classList.remove('on'); };
      b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
    }
  }
  poll(dt) {
    const k = this.k, has = (...c) => c.some((x) => k.has(x));
    const left = has('KeyA', 'ArrowLeft', 'KeyQ') ? 1 : 0, right = has('KeyD', 'ArrowRight') ? 1 : 0;
    const want = right - left;
    // keyboard steering ramps in (and recentres faster) for analogue-feeling digital input
    const rate = (want === 0 || Math.sign(want) !== Math.sign(this.steerK)) ? 6 : 3.2;
    this.steerK += Math.max(-rate * dt, Math.min(rate * dt, want - this.steerK));
    let steer = this.steerK, gas = has('KeyW', 'ArrowUp', 'KeyZ') ? 1 : 0, brake = has('KeyS', 'ArrowDown') ? 1 : 0;
    let hb = has('Space'), boost = has('ShiftLeft', 'ShiftRight');
    // gamepad
    const gps = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const g of gps) {
      if (!g) continue;
      const ax = Math.abs(g.axes[0]) > 0.12 ? g.axes[0] : 0;
      const rt = g.buttons[7] ? g.buttons[7].value : 0, lt = g.buttons[6] ? g.buttons[6].value : 0;
      const a = g.buttons[0] && g.buttons[0].pressed, b = g.buttons[1] && g.buttons[1].pressed || (g.buttons[5] && g.buttons[5].pressed);
      const st = g.buttons[9] && g.buttons[9].pressed;
      if (ax || rt > 0.05 || lt > 0.05 || a || b) this.onDrive();
      if (st && !this.padStart) this.onAuto(); this.padStart = st;
      if (ax) steer = ax; gas = Math.max(gas, rt); brake = Math.max(brake, lt); hb = hb || a; boost = boost || b;
    }
    const t = this.touch;
    if (t.steer) steer = t.steer; gas = Math.max(gas, t.gas); brake = Math.max(brake, t.brake); hb = hb || !!t.hb; boost = boost || !!t.boost;
    return { steer, throttle: gas, brake, hb, boost };
  }
}
