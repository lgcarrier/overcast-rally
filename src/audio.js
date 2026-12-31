// Cockpit recordings from the bundled Sound bank, plus a race timing buzzer.
// The graph follows the car. No audio callback modifies simulation state.
import { GLASS } from './shaders.js';

const motor = new Set(['idle','block','pipe','intake','race']);
const cues = [...motor,'gearbox','spool','wind','rubber','roof','skid','gravel',
  'shiftUp','shiftDown','rattle','strike','lever','stone','blade','park','water',
  'vent','pop','crackle','thud','board'];

const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
function fade(lo, hi, x) {
  const u = clamp((x - lo) / (hi - lo));
  return u * u * (3 - 2 * u);
}

async function read(name) {
  const response = await fetch(new URL('../assets/audio/rally.' + name, import.meta.url));
  if (!response.ok) throw new Error('Missing rally sound bank (' + response.status + ')');
  return name === 'json' ? response.json() : response.arrayBuffer();
}

// Keep the network fetch off the startup path. Only unlock Web Audio in response
// to a player gesture. Decode once, accounting for device sample-rate conversion.
async function unpack(ctx, [manifest, bytes]) {
  const bank = await ctx.decodeAudioData(bytes);
  const ratio = bank.sampleRate / manifest.sampleRate;
  const clips = {};
  for (const name of cues) {
    const [offset, length] = manifest.cues[name] || [];
    const a = Math.round(offset * ratio), b = Math.round((offset + length) * ratio);
    if (!(a >= 0 && b > a && b <= bank.length)) throw new Error('Invalid sound cue ' + name);
    const clip = ctx.createBuffer(1, b-a, bank.sampleRate);
    clip.copyToChannel(bank.getChannelData(0).subarray(a,b),0);
    clips[name] = clip;
  }
  return clips;
}

export class CockpitAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.status = 'loading';
    this.live = new Set();
    this.counts = {};
    this.loops = {};
    this.reset();
    this.bank = Promise.all([read('json'), read('wav')]).then(bank => {
      if (this.status === 'loading') this.status = 'buffered';
      return bank;
    }).catch(e => this.fail(e));
    document.addEventListener('visibilitychange', () => this.volume());
  }

  fail(error) {
    this.status = 'unavailable';
    console.warn('Rally audio unavailable', error);
    return null;
  }

  start() {
    if (this.status === 'unavailable') return;
    if (this.ctx) {
      if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') this.ctx.resume().catch(() => {});
      return;
    }
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return this.fail('Web Audio is unavailable');
    try {
      const ctx = this.ctx = new Context({latencyHint:'interactive'});
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const limiter = this.limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -10; limiter.knee.value = 6; limiter.ratio.value = 8;
      limiter.attack.value = 0.003; limiter.release.value = 0.13;
      this.master = ctx.createGain();
      this.master.gain.value = 0;
      limiter.connect(this.master).connect(ctx.destination);

      this.bus = ctx.createGain();
      this.bus.gain.value = this.paused ? 0 : 1;
      this.bus.connect(limiter);
      // Two short, filtered early reflections from the side glass.
      const cabin = ctx.createBiquadFilter();
      cabin.frequency.value = 2400;
      this.bus.connect(cabin);
      for (const [pan, time] of [[-0.76,0.0072],[0.74,0.0128]]) {
        const echo = ctx.createDelay(0.03), g = ctx.createGain(), p = ctx.createStereoPanner();
        echo.delayTime.value = time; g.gain.value = 0.105; p.pan.value = pan;
        cabin.connect(echo).connect(g).connect(p).connect(limiter);
      }
      this.engine = ctx.createBiquadFilter();
      this.engine.frequency.value = 1200; this.engine.Q.value = 0.2;
      this.engine.connect(this.bus);
      this.volume();
      this.bank.then(async bank => {
        this.bank = null;
        if (!bank) return;
        this.clips = await unpack(ctx, bank);
        this.status = 'ready';
        this.volume();
      }).catch(e => this.fail(e));
    } catch (error) { this.fail(error); }
  }

  volume() {
    if (!this.master) return;
    const t = this.ctx.currentTime;
    const gain = !this.muted && !document.hidden ? 0.78 : 0;
    this.master.gain.setTargetAtTime(gain, t, 0.016);
    this.bus.gain.setTargetAtTime(this.paused ? 0 : 1, t, 0.016);
  }

  setMuted(value) { this.muted = value; this.volume(); }
  setPaused(value) { this.paused = value; this.volume(); }

  // A short mechanical click for menu navigation. The cockpit bus stays
  // silent until play resumes, including while changing the sound setting.
  click() {
    if (!this.clips || this.muted || document.hidden) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = this.clips.lever;
    source.playbackRate.value = 2.2;
    gain.gain.setValueAtTime(0.25, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    source.connect(gain).connect(this.limiter);
    source.start(t);
    source.stop(t + 0.1);
  }

  signal(kind) {
    if (!this.limiter || this.muted || document.hidden) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const source = ctx.createOscillator(), gain = ctx.createGain();
    const end = t + (kind === 'count' ? 0.125 : kind === 'finish' ? 0.55 : 0.34);
    source.frequency.setValueAtTime(kind === 'count' ? 790 : 1240, t);
    if (kind === 'finish') source.frequency.exponentialRampToValueAtTime(1950, end);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.13, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    source.connect(gain).connect(kind === 'finish' ? this.limiter : this.bus);
    source.start(t);
    source.stop(end);
  }

  reset() {
    this.previous = null;
    this.until = {};
    for (const voice of this.live) {
      voice.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.004);
      voice.source.stop(this.ctx.currentTime + 0.023);
    }
  }

  // All sources share decoded PCM. Engine, tyres and rainfall loop seamlessly.
  // Individual short events free their graph when the last sample plays.
  voice(name, pan, gain, pitch, looping, offset = 0) {
    const c = this.ctx, source = c.createBufferSource();
    source.buffer = this.clips[name];
    source.loop = looping;
    source.playbackRate.value = pitch;
    const level = c.createGain(), panner = c.createStereoPanner();
    level.gain.value = gain; panner.pan.value = pan;
    source.connect(level).connect(panner);
    panner.connect(motor.has(name) ? this.engine : this.bus);
    const voice = {source, gain:level, panner};
    if (!looping) {
      this.live.add(voice);
      source.onended = () => {
        source.disconnect(); level.disconnect(); panner.disconnect();
        this.live.delete(voice);
      };
    }
    source.start(0, offset * source.buffer.duration);
    return voice;
  }

  bed(name, level, pitch, pan = 0, key = name, offset = 0) {
    const t = this.ctx.currentTime;
    let v = this.loops[key];
    if (!v) {
      if (level <= 0.0001) return;
      v = this.loops[key] = this.voice(name, pan, 0, pitch, true, offset);
    }
    if (v.level !== level) {
      v.gain.gain.setTargetAtTime(level, t, v.level > level ? 0.026 : 0.038);
      v.level = level;
    }
    if (v.pitch !== pitch) {
      v.source.playbackRate.setTargetAtTime(pitch, t, 0.018);
      v.pitch = pitch;
    }
    if (v.pan !== pan) { v.panner.pan.setTargetAtTime(pan, t, 0.035); v.pan = pan; }
  }

  hit(name, level, pitch, pan, cooldown = 0.1) {
    const t = this.ctx.currentTime;
    if (this.muted || document.hidden || this.live.size >= 14 || t < (this.until[name] || 0)) return;
    this.until[name] = t + cooldown;
    this.counts[name] = (this.counts[name] || 0) + 1;
    return this.voice(name, pan, level, pitch, false);
  }

  update(car, rain) {
    if (this.status !== 'ready' || this.ctx.state !== 'running') return;
    const rpm = car.rpm, speed = Math.hypot(car.u,car.w);
    const revs = clamp(rpm/7800);
    const load = car.throttle * (1 - 0.86*fade(0.015,0.09,car.shiftT));
    const pressure = car.turbo, lift = 1 - load;
    const boostGain = car.boosting ? 1.18 : 1;
    const rolling = fade(0,7,speed);
    const t = this.ctx.currentTime;
    const wood = car.surfF === 'wood' || car.surfR === 'wood';
    const side = clamp(car.d*0.24,-0.8,0.8);

    // Reference speeds follow the firing harmonics measured on the samples.
    // Keep the deeper exhaust present under the induction bark on acceleration.
    const idle = 1 - fade(1250,2550,rpm);
    const pull = fade(1950,4450,rpm);
    const high = fade(4750,7050,rpm);
    const power = (0.42 + 0.58*load) * boostGain;
    this.engine.frequency.setTargetAtTime(900 + revs*1350 + load*4400, t, 0.034);
    this.bed('idle', idle*(0.56+0.2*load), clamp(rpm/1080,0.8,2), -0.06);
    this.bed('pipe', (1-idle)*(0.74-0.36*pull)*power, clamp(rpm/3840,0.38,2.1), 0.12);
    this.bed('block', (1-idle)*(0.54+0.035*lift), clamp(rpm/4570,0.38,1.78), -0.12);
    this.bed('race', pull*(0.16+0.48*load)*boostGain, clamp(rpm/5590,0.42,1.46), -0.03);
    this.bed('intake', high*(0.04+0.28*load), clamp(rpm/7260,0.5,1.13), 0.13);
    this.bed('gearbox', rolling*(0.045+0.047*lift+0.045*car.brake), clamp(0.24+speed*0.014,0.24,1.04), 0.24);
    this.bed('spool', pressure**2*(0.036+0.024*load+(car.boosting?0.083:0)), (0.49+pressure*0.44+0.08*revs)*boostGain, -0.25);

    // The two sides use different parts of the same bed, without a fixed
    // inter-channel delay. A stationary car still has rain but no road noise.
    const wet = rain.intensity;
    this.bed('roof',wet*0.137,0.92,-0.76);
    this.bed('roof',wet*(0.109+0.0015*speed),1.103,0.7,'glass',0.38);
    this.bed('wind',clamp((speed/42)**2)*0.18,0.61+speed*0.012,-0.38);
    const road = rolling*(0.038+0.0023*speed+0.087*car.splash)*(wood?0.64:1);
    this.bed('rubber',road,0.58+speed*0.017,0.58);
    this.bed('rubber',road*0.87,0.55+speed*0.016,-0.58,'left',0.53);
    this.bed('gravel',car.gravel*0.62,0.62+speed*0.015,side);
    this.bed('skid',car.scrub**1.4*(0.18+car.hb*0.092)*(1-0.78*car.gravel),
      0.52+0.17*car.scrub+0.003*speed,clamp(-car.ay/18,-0.62,0.62));

    const prev = this.previous;
    const phase = rain.wt < GLASS.TU ? 1 : rain.wt < GLASS.TU + GLASS.TD ? -1 : 0;
    if (prev) {
      if (car.gear !== prev.gear) {
        const up = car.gear > prev.gear;
        this.hit(up?'shiftUp':'shiftDown',up?0.41:0.48,1.52+revs*0.25,0.29);
        if (up && pressure > 0.45) this.hit('vent',0.17*pressure,2.34,-0.24,0.35);
        if (car.pop > 0.1 || (up && pressure>0.8)) this.hit('pop',0.28,0.82+revs*0.18,0.13,0.29);
      }
      if (car.liftOff > 0.36 && prev.lift < 0.3) {
        this.hit('vent',0.27*car.liftOff,1.27+revs*0.39,-0.29,0.48);
        if (rpm > 4700) this.hit('crackle',0.19*car.liftOff,1.15+revs*0.23,0.14,0.75);
      }
      if ((car.hb>0.43)!==prev.hb) this.hit('lever',0.48,car.hb>0.43?0.89:1.31,0.34);
      if (phase !== prev.phase) {
        if (phase !== 0) {
          const direction = phase === 1 ? 1 : -1;
          const duration = phase === 1 ? GLASS.TU : GLASS.TD;
          const blade = this.hit('blade',(phase===1?0.07:0.057)*wet,this.clips.blade.duration/duration,direction*0.49);
          if (blade) {
            blade.panner.pan.setValueAtTime(direction*0.49, t);
            blade.panner.pan.linearRampToValueAtTime(-direction*0.49, t+duration);
          }
        }
        if (phase !== 1) this.hit('park',phase===0?0.083:0.052,phase===0?1:1.29,phase===0?0.35:-0.35);
      }
      if (car.splash>0.62 && prev.splash<=0.62) this.hit('water',0.127*rolling,1.28+speed*0.022,side,0.65);
      if (car.wallHit>0.1 && prev.impact<=0.1) {
        this.hit('thud',car.wallHit*1.13,0.9,side,0.39);
        this.hit('strike',car.wallHit*0.77,0.64,side,0.45);
      }
      if (wood && !prev.wood) this.hit('thud',0.28*rolling,1.54,0);
    }
    if (wood && speed>1) this.hit('board',0.089*rolling,1.2+0.02*speed,0,clamp(2.6/speed,0.08,0.36));
    if (Math.abs(car.bumpV)>0.047) this.hit('rattle',clamp(Math.abs(car.bumpV)*1.7,0.046,0.31),1.34,0.35,0.29);
    if (car.gravel>0.1) {
      const hash = Math.abs(Math.sin(car.odo*17.37));
      this.hit('stone',car.gravel*(0.046+hash*0.18),0.87+hash*0.43,side,0.07+hash*0.13);
    }
    this.previous = {phase, gear:car.gear, lift:car.liftOff, splash:car.splash,
      impact:car.wallHit, wood, hb:car.hb>0.43};
  }
}
