// OVERCAST — procedural, spatialised cockpit foley (Web Audio). Every source is a PannerNode placed
// inside the cabin around a fixed listener at the driver's head; nothing is sampled, everything is synthesised.
export class CockpitAudio {
  constructor() { this.ctx = null; this.muted = false; this.lastWipe = [0, 0]; this.splashPrev = 0; this.gravT = 0; this.ratT = 0; }
  start() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    c.listener.positionX ? (c.listener.positionX.value = -0.3, c.listener.positionY.value = 1.2, c.listener.positionZ.value = 0.5) : c.listener.setPosition(-0.3, 1.2, 0.5);
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4; comp.connect(c.destination);
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.8; this.master.connect(comp);
    // short slap-back "cabin" echo
    const dl = c.createDelay(0.1); dl.delayTime.value = 0.011; const fb = c.createGain(); fb.gain.value = 0.18; const wet = c.createGain(); wet.gain.value = 0.25;
    this.bus = c.createGain(); this.bus.connect(this.master); this.bus.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(wet); wet.connect(this.master);
    const len = c.sampleRate * 2, nb = c.createBuffer(1, len, c.sampleRate), d = nb.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.997 * b0 + w * 0.03; b1 = 0.985 * b1 + w * 0.06; b2 = 0.95 * b2 + w * 0.15; d[i] = (b0 + b1 + b2 + w * 0.2) * 0.5; }
    this.noise = nb;
    const pan = (x, y, z) => { const p = c.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 0.6; p.rolloffFactor = 0.8;
      if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z); p.connect(this.bus); return p; };
    const loop = (filterType, freq, q, dest, gain = 0) => { const s = c.createBufferSource(); s.buffer = nb; s.loop = true; s.playbackRate.value = 0.7 + Math.random() * 0.6;
      const f = c.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; f.Q.value = q; const g = c.createGain(); g.gain.value = gain;
      s.connect(f); f.connect(g); g.connect(dest); s.start(); return { f, g }; };
    // engine: flat-four firing harmonics -> soft clip -> throttle-opened lowpass
    const ePan = pan(0, 0.5, -1.4);
    this.eng = c.createGain(); this.eng.gain.value = 0;
    const shaper = c.createWaveShaper(); const curve = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 2.2); } shaper.curve = curve;
    this.eLP = c.createBiquadFilter(); this.eLP.type = 'lowpass'; this.eLP.frequency.value = 900; this.eLP.Q.value = 3;
    this.oscs = [['sawtooth', 1, 0.35], ['square', 0.5, 0.3], ['sawtooth', 2, 0.18], ['triangle', 3, 0.1]].map(([t, m, g]) => {
      const o = c.createOscillator(); o.type = t; const gg = c.createGain(); gg.gain.value = g; o.connect(gg); gg.connect(shaper); o.start(); return { o, m };
    });
    // boxer burble: amplitude wobble at half firing rate
    this.wob = c.createOscillator(); this.wobG = c.createGain(); this.wobG.gain.value = 0.25; this.wob.connect(this.wobG);
    const am = c.createGain(); am.gain.value = 0.75; this.wobG.connect(am.gain); this.wob.start();
    shaper.connect(am); am.connect(this.eLP); this.eLP.connect(this.eng); this.eng.connect(ePan);
    this.intake = loop('bandpass', 600, 1.2, ePan);
    // turbo spool whine
    this.turbo = c.createOscillator(); this.turbo.type = 'sine'; this.turboG = c.createGain(); this.turboG.gain.value = 0; this.turbo.connect(this.turboG); this.turboG.connect(ePan); this.turbo.start();
    this.flutter = loop('bandpass', 1800, 4, ePan);
    this.fl = c.createOscillator(); this.fl.frequency.value = 26; const flg = c.createGain(); flg.gain.value = 0; this.fl.connect(flg); flg.connect(this.flutter.g.gain); this.fl.start(); this.flG = flg;
    this.exPan = pan(0.2, 0.35, 2.1);
    // rain on roof + glass, tyre hiss, wind
    this.rainRoof = loop('bandpass', 2400, 0.5, pan(0, 1.55, 0), 0.0);
    this.rainGlass = loop('highpass', 3500, 0.6, pan(0, 1.1, -0.9), 0.0);
    this.hiss = loop('highpass', 1400, 0.7, pan(0, 0.15, 0.2), 0);
    this.wind = loop('bandpass', 500, 0.6, pan(0, 1.3, -0.6), 0);
    this.road = loop('lowpass', 160, 0.8, pan(0, 0.1, 0), 0);
    this.pans = { wipL: pan(-0.45, 0.95, -1.0), wipR: pan(0.2, 0.95, -1.0), archFL: pan(-0.8, 0.35, -1.3), archFR: pan(0.8, 0.35, -1.3), archRL: pan(-0.8, 0.35, 1.2), archRR: pan(0.8, 0.35, 1.2), dash: pan(0.15, 0.85, -0.7), floor: pan(0, 0.1, -1.0) };
  }
  burst(dest, dur, type, freq, gain, q = 1) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = 0.8 + Math.random() * 0.6;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = c.createGain(); const t = c.currentTime;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }
  chirp(dest, f0, f1, dur, gain) { // wiper rubber squeak
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), bp = c.createBiquadFilter(), t = c.currentTime;
    o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f1, t + dur);
    bp.type = 'bandpass'; bp.frequency.value = (f0 + f1) / 2; bp.Q.value = 8;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + dur * 0.3); g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(bp); bp.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.02);
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05); }
  update(dt, car, rain) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime, k = 0.04, sp = Math.abs(car.u), set = (p, v, tc = k) => p.setTargetAtTime(v, t, tc);
    const f0 = car.rpm / 60 * 2;
    for (const o of this.oscs) set(o.o.frequency, f0 * o.m, 0.015);
    set(this.wob.frequency, f0 * 0.5, 0.02);
    set(this.eLP.frequency, 500 + car.throttle * 2600 + car.rpm * 0.15);
    set(this.eng.gain, 0.16 + car.throttle * 0.22 + (car.boosting ? 0.08 : 0));
    set(this.intake.f.frequency, 300 + car.rpm * 0.18); set(this.intake.g.gain, 0.02 + car.throttle * 0.05);
    set(this.turbo.frequency, 1800 + car.rpm * 0.95); set(this.turboG.gain, (car.throttle * Math.max(0, car.rpm - 3000) / 5000) * (car.boosting ? 0.05 : 0.022));
    set(this.flG.gain, car.liftOff * 0.18); set(this.flutter.g.gain, car.liftOff * 0.05);
    if (car.pop > 0.95 || (car.boosting && Math.random() < 0.08)) { this.burst(this.exPan, 0.09, 'lowpass', 700, 0.5); if (Math.random() < 0.6) this.burst(this.exPan, 0.06, 'bandpass', 1200, 0.35, 2); }
    const r = rain ? rain.intensity : 1;
    set(this.rainRoof.g.gain, 0.05 * r); set(this.rainGlass.g.gain, (0.03 + sp * 0.001) * r);
    set(this.hiss.g.gain, Math.min(0.12, sp * 0.004)); set(this.hiss.f.frequency, 900 + sp * 40);
    set(this.wind.g.gain, Math.min(0.1, sp * sp * 0.00006)); set(this.wind.f.frequency, 300 + sp * 12);
    set(this.road.g.gain, Math.min(0.25, sp * 0.008) * (car.surfF === 'tar' ? 0.6 : 1.3));
    // wiper: squeak through mid-sweep, thump at each reversal
    if (rain) {
      const a = rain.wAng[0], pa = this.lastWipe[0];
      if ((pa < 0.9 && a >= 0.9) || (pa > 0.9 && a <= 0.9)) { this.chirp(this.pans.wipL, 1700, 2300, 0.22, 0.03); this.chirp(this.pans.wipR, 1900, 2600, 0.2, 0.025); }
      if ((pa < 1.72 && a >= 1.72) || (pa > 0.05 && a <= 0.05)) { this.burst(this.pans.wipL, 0.07, 'lowpass', 220, 0.25); }
      this.lastWipe[0] = a;
    }
    // puddle splash bursts, gravel pings, rattles
    if (car.splash > 0.4 && car.splash > this.splashPrev + 0.05) { this.burst(this.pans.floor, 0.5, 'lowpass', 1400, 0.5 * car.splash); this.burst(this.pans.archFL, 0.3, 'bandpass', 2500, 0.2, 0.8); }
    this.splashPrev = car.splash;
    this.gravT -= dt;
    if (car.gravel > 0.1 && this.gravT <= 0) { this.gravT = 0.01 + Math.random() * 0.08 / car.gravel; const arch = ['archFL', 'archFR', 'archRL', 'archRR'][Math.floor(Math.random() * 4)]; this.burst(this.pans[arch], 0.025, 'highpass', 3000 + Math.random() * 3000, 0.4 * car.gravel, 2); }
    this.ratT -= dt;
    if (Math.abs(car.bumpV) > 0.25 && this.ratT <= 0) { this.ratT = 0.05 + Math.random() * 0.1; this.burst(this.pans.dash, 0.03, 'bandpass', 900 + Math.random() * 1500, 0.15, 6); }
    if (car.wallHit > 0.3) { this.burst(this.pans.floor, 0.4, 'lowpass', 300, car.wallHit); car.wallHit *= 0.5; }
  }
}
