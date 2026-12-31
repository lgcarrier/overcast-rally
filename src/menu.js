import { T, LEN, ROAD } from './stage.js';
import { clock, MEDALS, SECTORS, PENALTY } from './trial.js';

const $ = id => document.getElementById(id);
const icon = id => '<svg aria-hidden="true"><use href="#' + id + '"/></svg>';
const field = (name, value) => '<div class="field"><span>' + name + '</span><b>' + value + '</b></div>';
const targets = MEDALS.map(([name, time]) =>
  '<span class="' + name + '">' + icon('cup') + name + ' ' + clock(time, false) + '</span>').join('');
const controls = [
  ['Hold to accelerate', 'W / ↑ / Z'], ['Brake · hold to reverse', 'S / ↓'], ['Steer', 'A D / ← → / Q D'],
  ['Handbrake', 'Space'], ['Boost', 'Shift'], ['Recover to road', 'R'], ['Camera', 'C'],
  ['Sound', 'M'], ['Pause / resume', 'Esc / P'], ['Autopilot · free drive', 'Enter'],
];
const touchControls = [
  ['Hold to accelerate', 'Gas'], ['Brake · hold to reverse', 'Brake'], ['Steer', 'Drag the left pad'],
  ['Handbrake', 'HB'], ['Boost', 'Boost'], ['Pause', 'Top right'], ['Camera and sound', 'Settings'],
];
const touch = () => document.body.classList.contains('touch');
const percent = value => Math.round(value * 100) + '%';

export function loading(progress, label) {
  $('load-step').textContent = label;
  $('load-value').textContent = progress + '%';
  document.querySelector('.load-meter i').style.width = progress + '%';
}

// Track shape and pace arrows use the very same one-metre samples as the car.
function drawRoute() {
  const route = $('route');
  let d = '';
  for (let s = 0; s < LEN; s += 6) d += (s ? 'L' : 'M') + Math.round(T.x[s]) + ' ' + Math.round(T.z[s]);
  route.querySelector('path').setAttribute('d', d + 'Z');
  route.setAttribute('viewBox', [Math.min(...T.x)-36, Math.min(...T.z)-36,
    Math.max(...T.x)-Math.min(...T.x)+72, Math.max(...T.z)-Math.min(...T.z)+72].join(' '));
}

const text = (id, value) => {
  if ($(id).textContent !== value) $(id).textContent = value;
};
const setIcon = (id, glyph, label, shortcut) => {
  $(id).querySelector('use').setAttribute('href', '#' + glyph);
  $(id).setAttribute('aria-label', label);
  $(id).title = label + ' (' + shortcut + ')';
};

export class RaceUI {
  constructor(trial, handlers) {
    this.trial = trial;
    this.actions = handlers;
    this.screen = 'loading';
    this.pace = true;
    this.padHeld = '';
    this.until = 0;
    drawRoute();
    $('targets').innerHTML = targets;
    $('pause-button').onclick = handlers.pause;
    $('mute').onclick = handlers.sound;
    $('fullscreen').onclick = () => this.fullscreen();
    $('fullscreen').hidden = !document.fullscreenEnabled;
    document.addEventListener('fullscreenchange', () => {
      const full = document.fullscreenElement;
      setIcon('fullscreen', full ? 'shrink' : 'expand', full ? 'Exit full screen' : 'Full screen', 'F');
    });
  }

  async fullscreen() {
    if (!document.fullscreenEnabled) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { /* An embedding document can restrict full screen. */ }
  }

  preferences(muted, camera) {
    setIcon('mute', muted ? 'silent' : 'sound', muted ? 'Unmute' : 'Mute', 'M');
    if (this.screen !== 'settings') return;
    text('setting-camera', camera);
    text('setting-sound', muted ? 'Off' : 'On');
    text('setting-pace', this.pace ? 'On' : 'Off');
  }

  get active() { return ['countdown', 'racing', 'free', 'capture'].includes(this.screen); }

  // One active list for pointer, keyboard, and gamepad. Keep ordinary Tab
  // traversal available for the footer link and the auxiliary buttons.
  select(index, focus = false) {
    const rows = this.rows;
    if (focus) this.actions.click();
    this.index = (index + rows.length) % rows.length;
    rows.forEach((button, i) => button.classList.toggle('selected', i === this.index));
    if (focus) rows[this.index].focus();
  }

  list(nav, items, focusIndex) {
    nav.replaceChildren();
    this.rows = items.map(([key, glyph, label, setting], i) => {
      const button = document.createElement('button');
      button.dataset.action = key;
      button.innerHTML = icon(glyph) + '<span>' + label + '</span>' +
        (setting ? '<small id="setting-' + key + '"></small>' : icon('next'));
      button.onpointermove = e => {
        if (e.pointerType === 'mouse' && this.index !== i) {
          document.activeElement.blur();
          this.select(i);
        }
      };
      button.onfocus = () => this.select(i);
      button.onclick = () => {
        this.actions[key]();
        if (key !== 'start') this.actions.click();
      };
      nav.append(button);
      return button;
    });
    this.select(focusIndex);
  }

  show(screen, focusIndex = 0) {
    const t = this.trial, a = this.actions;
    this.screen = document.body.dataset.screen = screen;
    document.activeElement.blur();
    const home = screen === 'menu';
    $('title').hidden = !home && this.parent !== 'menu';
    $('loading').hidden = true;
    $('home-screen').hidden = !home;
    $('overlay').hidden = home || this.active;
    $('hud').hidden = !this.active || screen === 'capture';
    this.rows = null;
    if (this.active) return;

    const help = ['controls', 'keys', 'Controls'], settings = ['settings', 'settings', 'Settings'];
    const back = ['back', 'back', 'Back'], main = ['home', 'home', 'Main menu'];
    if (home) {
      $('record').hidden = !t.best;
      if (t.best) text('record', 'Personal best  ' + clock(t.best.at(-1)));
      this.list($('main-menu'), [
        ['start', 'flag', 'Start stage'], ['free', 'wheel', 'Free drive'], help, settings
      ], focusIndex);
      return;
    }

    const panel = (title, caption, details, items) => {
      text('heading', title);
      $('eyebrow').innerHTML = '<i class="stripes"></i>' + caption;
      $('details').innerHTML = details;
      this.list($('actions'), items, focusIndex);
      $('overlay').scrollTop = 0;
    };
    if (screen === 'paused') {
      const free = this.resumeScreen === 'free';
      panel('Paused', 'Pine Ridge · ' + (free ? 'Free drive' : 'Time trial'),
        free ? '' : field('Stage time', clock(t.elapsed)) + field('Distance', Math.max(0, Math.floor(t.distance)) + ' / ' + LEN + ' m'),
        [['resume', 'play', 'Resume'], [free ? 'free' : 'start', 'restart', 'Restart'], help, settings, main]);
    } else if (screen === 'controls') {
      panel('Controls', 'Driving guide',
        '<div class="bindings">' + (touch() ? touchControls : controls).map(pair => field(...pair)).join('') + '</div>' +
        '<p>Hold ' + (touch() ? 'GAS' : 'W or ↑') + ' to build and maintain speed. Release to coast. Gears shift automatically.</p>' +
        '<p>' + (touch() ? 'Slide to steer.' : 'Tap to steer.') +
        ' Release to straighten. Clean slides earn boost. Recovery adds ' + PENALTY + ' seconds in a time trial.</p>', [back]);
    } else if (screen === 'settings') {
      panel('Settings', 'Preferences', '', [
        ['camera', 'wheel', 'Camera', true], ['sound', 'sound', 'Sound', true],
        ['pace', 'turn', 'Turn arrows', true], back,
      ]);
      a.refresh();
    } else if (screen === 'finished') {
      const result = t.medal ? t.medal + ' medal' : 'Stage clear';
      const best = t.previous?.at(-1);
      const delta = best ? (t.elapsed - best) : null;
      const sectors = t.splits.map((end, i) => '<div><span>Sector ' + (i+1) + '</span>' +
        clock(end - (t.splits[i-1] || 0)) + '</div>').join('');
      panel(result, 'Pine Ridge · Stage complete',
        '<div class="total">' + clock(t.elapsed) + '</div><div class="medals">' + targets + '</div>' +
        '<div class="sectors">' + sectors + '</div>' +
        field(t.record ? 'New personal best' : 'Personal best', clock(t.best.at(-1))) +
        (best ? field('Against previous best', (delta > 0 ? '+' : '') + delta.toFixed(3) + ' s') : '') +
        field('Recoveries · ' + t.recoveries, '+' + t.recoveries * PENALTY + ' s'),
        [['start', 'restart', 'Retry'], main]);
    }
  }

  menuKey(code) {
    if (!this.rows) return;
    if (['ArrowUp','KeyW','KeyZ'].includes(code)) this.select(this.index - 1, true);
    else if (['ArrowDown','KeyS'].includes(code)) this.select(this.index + 1, true);
    else if (['Space','Enter','NumpadEnter'].includes(code)) this.rows[this.index].click();
    else if (code === 'Escape') this.actions.back();
    else if (this.screen === 'settings' && ['ArrowLeft','ArrowRight'].includes(code) &&
      this.rows[this.index].querySelector('small')) this.rows[this.index].click();
  }

  pollMenuPad(pads) {
    let key = '';
    for (const pad of pads) {
      if (!pad) continue;
      const down = i => pad.buttons[i]?.pressed;
      if (down(9)) key = 'start';
      else if (down(0)) key = 'Enter';
      else if (down(1)) key = 'Escape';
      else if (down(12) || pad.axes[1] < -0.6) key = 'ArrowUp';
      else if (down(13) || pad.axes[1] > 0.6) key = 'ArrowDown';
      if (key) break;
    }
    if (key && key !== this.padHeld) {
      if (key === 'start' && this.active) this.actions.pause();
      else this.menuKey(key === 'start' ? 'Enter' : key);
    }
    this.padHeld = key;
  }

  notify(message, now, duration = 1.6) {
    this.until = now + duration;
    text('notice', message);
  }

  update(car, now, remaining, auto, launchGas) {
    const t = this.trial, free = this.screen === 'free', starting = remaining > 0;
    const gas = !free && t.elapsed === 0 ? launchGas : car.throttle;
    $('launch').hidden = !starting;
    if (starting) {
      const count = Math.ceil(remaining);
      $('launch').querySelector('strong').textContent = count;
      text('gas-guide', 'Hold ' + (touch() ? 'GAS' : 'W or ↑') + ' to accelerate and maintain speed');
    }
    $('progress').hidden = free;
    if (free) {
      text('clock-label', 'Pine Ridge');
      text('time', auto ? 'Autopilot' : 'Free drive');
      text('target', auto ? (touch() ? 'Hold GAS to take over' : 'Hold W to take over') : touch() ? 'Wet asphalt' : 'Enter · Autopilot');
    } else {
      text('clock-label', 'Sector 0' + (t.splits.length+1) + ' / 0' + SECTORS);
      text('time', clock(t.elapsed));
      const target = MEDALS.find(([,seconds]) => seconds >= t.elapsed);
      text('target', t.best ? 'Best  ' + clock(t.best.at(-1)) : target ? target[0] + '  ' + clock(target[1],false) : 'Finish the stage');
      const fraction = Math.max(0, t.distance / LEN);
      $('progress').querySelector('i').style.transform = 'scaleX(' + fraction + ')';
      $('progress').querySelector('span').textContent = Math.floor(fraction * LEN) + ' / ' + LEN + ' m';
    }
    text('speed', String(Math.round(Math.hypot(car.u, car.w) * 3.6)));
    text('gear', String(car.gear || 'R'));
    const braking = car.brake > 0 || car.hb > 0;
    text('pedal', car.hb ? 'Handbrake' : car.brake ? 'Brake ' + percent(car.brake) :
      gas ? (car.gear ? 'Gas ' + percent(gas) : 'Reverse') :
      starting ? 'Ready' : Math.abs(car.u) > 0.25 ? 'Coast' : 'Idle');
    $('pedal').classList.toggle('gas', !braking && gas > 0);
    $('pedal').classList.toggle('braking', braking);
    $('gas-key').classList.toggle('pressed', !auto && (car.gear ? gas : car.brake) > 0);
    $('brake-key').classList.toggle('pressed', !auto && (car.gear ? car.brake : gas) > 0);
    $('speedo').classList.toggle('boosting', car.boosting);
    $('speedo').querySelector('i').style.transform = 'scaleX(' + car.boost + ')';
    if (now >= this.until) {
      const warn = car.u < -1 ? 'Reverse' : Math.abs(car.d) > ROAD ? 'Off road' :
        car.boosting ? 'Boost' : car.drift > 0.45 ? 'Drift' :
        !free && t.distance < 1 && !starting ? (touch() ? 'Hold GAS' : 'Hold ↑ or W') : '';
      text('notice', warn);
    }
    // The far sample warns of an upcoming bend. Ignore mild direction changes.
    const ahead = Math.round(car.s + Math.max(12, car.u * 1.45)) % LEN;
    const k = T.k[ahead];
    const pace = $('pace');
    pace.hidden = starting || !this.pace || Math.abs(k) < 0.008 || car.u < 4;
    if (!pace.hidden) {
      pace.classList.toggle('left', k < 0);
      pace.querySelector('span').textContent = Math.abs(k) > 0.02 ? 'Tight' : 'Bend';
    }
  }
}
