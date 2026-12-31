import { DT, Autopilot } from './physics.js';
import { Arcade } from './arcade.js';
import { RaceUI } from './menu.js';
import { Trial, PENALTY, SECTORS, clock } from './trial.js';

const countdown = Math.round(3 / DT);

// Owns the transition between menus, the fixed-step trial, and untimed play.
// The render loop supplies simulation time only while this session is active.
export class Session {
  constructor({ car, shift, input, audio, view, camera, chooseCamera, resetPose, now }) {
    Object.assign(this, { car, shift, input, audio, now, resetPose, chooseCamera });
    this.arcade = new Arcade();
    this.ap = new Autopilot();
    this.trial = new Trial();
    this.auto = false;
    this.remaining = 0;
    const refresh = () => this.ui.preferences(audio.muted, view());
    const sound = () => { audio.setMuted(!audio.muted); refresh(); };
    const switchView = () => { camera(); refresh(); };
    this.ui = new RaceUI(this.trial, {
      refresh, sound, camera: switchView, click: () => audio.click(),
      pace: () => { this.ui.pace = !this.ui.pace; refresh(); },
      home: () => this.home(), start: () => this.start(), free: () => this.start(true),
      controls: () => this.submenu('controls'), settings: () => this.submenu('settings'),
      pause: () => this.pause(), resume: () => this.resume(), back: () => this.back(),
    });
    audio.setPaused(true);
    refresh();
    input.onAny = () => audio.start();
    input.onMute = sound;
    input.onCam = switchView;
    input.onReset = () => this.recover();
    input.onDrive = () => { this.auto = false; };
    input.onAuto = () => {
      if (['free', 'capture'].includes(this.ui.screen)) {
        this.auto = !this.auto;
        this.ap.reset();
      }
    };
    input.padMenu = true;
    input.onKey = e => this.onKey(e);
    window.addEventListener('blur', () => this.pause());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { this.input.reset(); this.pause(); }
    });
  }

  onKey(e) {
    const ui = this.ui, key = e.code;
    if (key === 'Tab') return !ui.active;
    if (key === 'KeyF' && !e.repeat) { ui.fullscreen(); return true; }
    if (key === 'KeyM' || e.key.toLowerCase() === 'm') return false;
    if (key === 'Escape' || key === 'KeyP') {
      e.preventDefault();
      if (!e.repeat) ui.active ? this.pause() : this.back();
      return true;
    }
    if (ui.active) return false;
    // Leave native button and link activation to the browser when tabbing.
    if (['Enter','Space','NumpadEnter'].includes(key) && e.target.closest?.('a,.tools button')) return true;
    if (key.startsWith('Arrow') || ['Enter','Space','NumpadEnter'].includes(key)) e.preventDefault();
    if (!e.repeat) ui.menuKey(key);
    return true;
  }

  home() {
    this.stop();
    this.chooseCamera(false);
    this.auto = false;
    this.ui.parent = null;
    this.ui.show('menu');
  }

  start(free = false) {
    this.trial.reset();
    this.chooseCamera(free);
    this.ui.parent = null;
    this.ui.until = 0;
    this.auto = free;
    this.launchGas = 0;
    this.remaining = free ? 0 : countdown;
    this.resetVehicle(free ? 70 : 0, 0, free ? 21 : 0);
    this.ui.show(free ? 'free' : 'countdown');
    this.audio.start();
    this.audio.setPaused(false);
    if (!free) this.audio.signal('count');
    this.update();
  }

  stop(keepGas = false) {
    this.audio.setPaused(true);
    this.input.reset(keepGas);
  }

  pause() {
    if (!this.ui.active || this.ui.screen === 'capture') return;
    this.stop(true);
    this.ui.resumeScreen = this.ui.screen;
    this.ui.show('paused');
  }

  resume() {
    this.ui.show(this.ui.resumeScreen);
    this.audio.setPaused(false);
  }

  submenu(screen) {
    this.ui.parent = this.ui.screen;
    this.returnIndex = this.ui.index;
    this.ui.show(screen);
  }

  back() {
    if (this.ui.screen === 'paused') this.resume();
    else if (this.ui.screen === 'finished') this.home();
    else if (this.ui.parent) {
      const parent = this.ui.parent;
      this.ui.parent = null;
      this.ui.show(parent, this.returnIndex);
    }
  }

  resetVehicle(s, d, speed, recovering = false) {
    this.car.reset(s, d, speed);
    this.ap.reset();
    this.arcade.reset();
    if (recovering) this.input.steerK = 0;
    else this.input.reset();
    this.audio.reset();
    this.autoBlend = this.auto ? 1 : 0;
    this.shift.reset(this.car.gear);
    this.resetPose(recovering);
  }

  recover(automatic = false) {
    if (this.remaining || !this.ui.active) return;
    const { car, ui, trial } = this;
    const boost = car.boost;
    // Keep held pedals and progress, including any negative distance. Never
    // refill boost by hitting R. An automatic return gives a rolling start.
    this.resetVehicle(car.s, 0, automatic ? 9 : 0, true);
    car.boost = boost;
    if (ui.screen === 'racing') {
      trial.recoveries++;
      ui.notify('Recovered  +' + PENALTY + ' s', this.now());
    } else ui.notify('Back on road', this.now());
  }

  step(pads) {
    const { car, ap, arcade, ui, trial } = this;
    if (this.remaining > 0) {
      // Show the driver's pedal input before GO without moving the car.
      this.launchGas = this.input.poll(0, pads).throttle;
      this.remaining--;
      if (this.remaining % (1 / DT) === 0) this.audio.signal(this.remaining ? 'count' : 'go');
      if (!this.remaining) {
        ui.show('racing');
        ui.notify('Go!', this.now(), 0.8);
      }
      return;
    }

    const user = this.input.poll(DT, pads);
    const assisted = !this.auto && ui.screen !== 'capture';
    const controls = this.auto ? ap.drive(car) : assisted ? arcade.controls(car, user) : user;
    // Blend only the steering as the showcase driver hands over the wheel.
    this.autoBlend = this.auto ? Math.min(1, this.autoBlend + DT / 0.25) : Math.max(0, this.autoBlend - DT / 0.08);
    if (this.autoBlend > 0 && this.autoBlend < 1) {
      const pilot = this.auto ? controls : ap.drive(car);
      const steer = this.auto ? user.steer : controls.steer;
      controls.steer = steer + (pilot.steer - steer) * this.autoBlend;
    }
    const previous = car.odo;
    car.step(controls);
    this.shift.step(car, this.auto ? ap : null, controls);
    if (ui.screen === 'racing' && trial.step(car.odo - previous)) {
      const n = trial.splits.length;
      if (n === SECTORS) {
        this.stop();
        this.audio.signal('finish');
        ui.show('finished');
        return;
      }
      const diff = trial.previous && trial.elapsed - trial.previous[n-1];
      const split = diff === null ? clock(trial.elapsed) : (diff >= 0 ? '+' : '') + diff.toFixed(3) + ' s';
      ui.notify('Split ' + n + '  ·  ' + split, this.now(), 2.2);
      this.audio.signal('split');
    }
    if (assisted && arcade.afterStep(car)) this.recover(true);
  }

  update() {
    if (this.ui.active && this.ui.screen !== 'capture') {
      this.ui.update(this.car, this.now(), this.remaining * DT, this.auto, this.launchGas);
    }
  }

  // Original capture scripts use an unassisted drive with no overlays.
  capture() {
    if (this.ui.screen === 'capture') return;
    this.ui.parent = null;
    this.ui.show('capture');
    this.chooseCamera(true);
    this.auto = true;
    this.remaining = 0;
    this.resetVehicle(70, 0, 21);
    this.audio.setPaused(false);
  }
}
