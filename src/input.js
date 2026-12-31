// OVERCAST — keyboard (QWERTY/AZERTY via physical key codes + arrows), gamepad and touch controls.
const gasKeys = ['KeyW', 'ArrowUp', 'KeyZ'];
export class Input {
  constructor() {
    this.k = new Set(); this.steerK = 0; this.touch = { steer: 0, gas: 0, brake: 0, hb: 0, boost: 0 };
    this.padActive = this.padStart = false;
    this.onDrive = () => {}; this.onAuto = () => {}; this.onCam = () => {}; this.onMute = () => {}; this.onReset = () => {}; this.onAny = () => {};
    const DRIVE = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyZ', 'KeyQ']);
    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      this.onAny();
      if (this.onKey?.(e)) return;
      if (e.repeat) { if (DRIVE.has(e.code)) e.preventDefault(); return; }
      if (DRIVE.has(e.code)) { e.preventDefault(); this.k.add(e.code); this.onDrive(); }
      else if (e.code === 'Enter') this.onAuto();
      else if (e.code === 'KeyC') this.onCam();
      else if (e.code === 'KeyM' || e.key === 'm' || e.key === 'M') this.onMute();
      else if (e.code === 'KeyR') this.onReset();
    });
    addEventListener('keyup', (e) => this.k.delete(e.code));
    addEventListener('blur', () => this.reset());
    addEventListener('pointerdown', () => this.onAny());
    // Touch devices can defer Web Audio permission until the finger lifts.
    addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') this.onAny(); });
    this.bindTouch();
  }
  reset(keepGas = false) {
    // Keyup still runs in the pause menu. Blur always clears every key.
    for (const code of this.k) if (!keepGas || !gasKeys.includes(code)) this.k.delete(code);
    this.steerK = 0;
    this.padActive = this.padStart = false;
    this.releaseTouch?.();
  }
  bindTouch() {
    const pad = document.getElementById('steerpad'); if (!pad) return;
    let id = null, x0 = 0;
    const knob = pad.querySelector('.knob');
    pad.addEventListener('pointerdown', (e) => { id = e.pointerId; x0 = e.clientX; pad.setPointerCapture(id); this.onDrive(); });
    pad.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; const v = Math.max(-1, Math.min(1, (e.clientX - x0) / (pad.clientWidth * 0.32))); this.touch.steer = v; if (knob) knob.style.transform = 'translateX(' + (v * 34) + 'px)'; });
    const release = () => { id = null; this.touch.steer = 0; if (knob) knob.style.transform = ''; };
    const up = (e) => { if (e.pointerId === id) release(); };
    pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up); pad.addEventListener('lostpointercapture', up);
    const buttons = document.querySelectorAll('[data-t]');
    this.releaseTouch = () => {
      release();
      for (const b of buttons) { b.classList.remove('on'); this.touch[b.dataset.t] = 0; }
    };
    for (const b of buttons) {
      const key = b.dataset.t;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); this.touch[key] = 1; b.classList.add('on'); this.onDrive(); });
      const off = () => { this.touch[key] = 0; b.classList.remove('on'); };
      b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
    }
  }
  poll(dt, gamepads = globalThis.navigator?.getGamepads?.() || []) {
    const k = this.k, has = (...c) => c.some((x) => k.has(x));
    const left = has('KeyA', 'ArrowLeft', 'KeyQ') ? 1 : 0, right = has('KeyD', 'ArrowRight') ? 1 : 0;
    const want = right - left;
    // Progressive first third for tapping out a line, fast unwind through
    // centre and a slightly quicker response when catching a slide.
    const rate = !want ? 6.8 : want * this.steerK < 0 ? 10 : 3.45;
    this.steerK += Math.max(-rate * dt, Math.min(rate * dt, want - this.steerK));
    let steer = this.steerK * (0.69 + 0.31 * Math.abs(this.steerK));
    let gas = has(...gasKeys) ? 1 : 0, brake = has('KeyS', 'ArrowDown') ? 1 : 0;
    let hb = has('Space'), boost = has('ShiftLeft', 'ShiftRight');
    // gamepad
    let padActive = false, padStart = false;
    for (const g of gamepads) {
      if (!g) continue;
      // Remap the dead zones continuously so small corrections stay small.
      const x = g.axes[0] || 0;
      const mag = Math.max(0, (Math.abs(x) - 0.1) / 0.9);
      const ax = Math.sign(x) * mag * (0.7 + 0.3 * mag);
      const rt = Math.max(0, ((g.buttons[7]?.value || 0) - 0.04) / 0.96);
      const lt = Math.max(0, ((g.buttons[6]?.value || 0) - 0.04) / 0.96);
      const a = g.buttons[0] && g.buttons[0].pressed, b = g.buttons[1] && g.buttons[1].pressed || (g.buttons[5] && g.buttons[5].pressed);
      const st = g.buttons[9] && g.buttons[9].pressed;
      if (ax || rt || lt || a || b) padActive = true;
      if (st) padStart = true;
      if (ax) steer = ax; gas = Math.max(gas, rt); brake = Math.max(brake, lt); hb = hb || a; boost = boost || b;
    }
    if ((padActive && !this.padActive) || (padStart && !this.padStart)) this.onAny();
    if (padActive) this.onDrive();
    if (padStart && !this.padStart && !this.padMenu) this.onAuto();
    this.padActive = padActive;
    this.padStart = padStart;
    const t = this.touch;
    if (t.steer) steer = t.steer; gas = Math.max(gas, t.gas); brake = Math.max(brake, t.brake); hb = hb || !!t.hb; boost = boost || !!t.boost;
    return { steer, throttle: gas, brake, hb, boost };
  }
}
