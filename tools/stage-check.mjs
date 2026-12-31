// Run python3 tools/serve.py, then node tools/stage-check.mjs [output directory].
// This is a keyboard path through the game. Only the frame clock is controlled.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const out = process.argv[2] || 'output/playwright/stage-check';
const url = new URL(process.env.OVC_URL || 'http://127.0.0.1:8777/');
if (!url.searchParams.has('q')) url.searchParams.set('q', 'low');
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  channel: process.env.CHROME_PATH ? undefined : 'chrome', executablePath: process.env.CHROME_PATH,
  headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'],
});
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });

async function boot() {
  await page.goto(url.href, { timeout: 90000 });
  await page.waitForFunction(() => window.OVERCAST?.stats().screen === 'menu' || !document.getElementById('fallback').hidden,
    null, { timeout: 60000 });
  assert.ok(await page.locator('#fallback').isHidden(), await page.locator('#fallback p').textContent());
  // Keep real startup timings. Let the last native frame enqueue its callback
  // on the stepped clock before we press a key.
  await page.evaluate(() => new Promise(resolve => {
    const nativeFrame = window.requestAnimationFrame.bind(window);
    let now = performance.now(), queue = [];
    performance.now = () => now;
    window.requestAnimationFrame = cb => queue.push(cb);
    window.advance = frames => {
      for (let i = 0; i < frames; i++) {
        now += 50;
        const callbacks = queue;
        queue = [];
        for (const cb of callbacks) cb(now);
      }
    };
    nativeFrame(() => resolve());
  }));
}

const press = async (...keys) => {
  for (const key of keys) await page.keyboard.press(key);
};
const capture = name => page.screenshot({ path: join(out, name + '.png'), animations: 'disabled' });
const pedal = async label => assert.equal(await page.locator('#pedal').textContent(), label);
async function check(screen, frames = 1) {
  const state = await page.evaluate(n => {
    advance(n);
    return OVERCAST.stats();
  }, frames);
  assert.equal(state.screen, screen, 'Expected ' + screen + ', got ' + JSON.stringify(state));
  return state;
}

// Look three quarters of a second up the road and pick left, right, or neither.
// Send real key transitions at 4 Hz. No autopilot, teleports or state writes.
async function driveLap() {
  let held = '', peakOffset = 0, minKmh = Infinity, maxKmh = 0;
  const sectors = new Set();
  await page.keyboard.down('w');
  await check('countdown', 10);
  await pedal('Gas 100%');
  await check('racing', 65);
  assert.ok(await page.locator('#gas-key.pressed').isVisible());
  for (let i = 0; i < 500; i++) {
    const { state, d, right, sector, throttle, brake, label } = await page.evaluate(() => {
      advance(5);
      const { car: c, T } = OVERCAST;
      const j = Math.round(c.s + Math.max(11, c.u * 0.75)) % T.x.length;
      const right = (T.z[j] - c.z) * Math.cos(c.h) - (T.x[j] - c.x) * Math.sin(c.h);
      return { state: OVERCAST.stats(), d: c.d, right, sector: document.getElementById('clock-label').textContent,
        throttle: c.throttle, brake: c.brake, label: document.getElementById('pedal').textContent };
    });
    assert.equal(state.auto, false);
    assert.equal(state.recoveries, 0);
    assert.equal(throttle, 1);
    assert.equal(brake, 0);
    assert.equal(label, 'Gas 100%');
    if (state.elapsed >= 6) {
      minKmh = Math.min(minKmh, state.kmh);
      maxKmh = Math.max(maxKmh, state.kmh);
    }
    peakOffset = Math.max(peakOffset, Math.abs(d));
    if (state.screen === 'finished') {
      await page.keyboard.up('w');
      if (held) await page.keyboard.up(held);
      assert.ok(state.distance >= 2048 && state.elapsed > 40);
      assert.ok(Math.abs(state.best - state.elapsed) < 0.01);
      assert.equal(sectors.size, 4);
      assert.equal(state.splits.length, 4);
      assert.ok(state.splits.every((t, i) => t > (state.splits[i - 1] || 0)));
      assert.ok(minKmh >= 115 && maxKmh <= 122);
      return { state, peakOffset, minKmh, maxKmh, sectors: [...sectors] };
    }
    assert.equal(state.screen, 'racing');
    sectors.add(sector);
    const next = right > 1.5 ? 'ArrowRight' : right < -1.5 ? 'ArrowLeft' : '';
    if (held !== next) {
      if (held) await page.keyboard.up(held);
      if (next) await page.keyboard.down(next);
      held = next;
    }
    if (i === 26) await capture('driving');
  }
  assert.fail('Stage did not finish within 125 simulated seconds');
}

try {
  await boot();
  const start = await check('menu');
  assert.equal(start.best, null);
  assert.ok(await page.locator('footer').isVisible());
  assert.match(await page.locator('footer').textContent(), /©.*Louis-Guillaume Carrier-Bédard/);
  assert.equal(await page.locator('footer a').getAttribute('href'), 'https://github.com/lgcarrier/overcast-rally');
  await capture('menu');
  await press('Enter');
  await check('countdown', 8);
  await pedal('Ready');
  await capture('countdown');
  await press('Escape');
  await check('paused', 80);
  await press('Escape');
  await check('countdown');
  await page.keyboard.down('w');
  const moving = await check('racing', 100);
  assert.ok(moving.distance > 5 && moving.kmh > 10);
  await pedal('Gas 100%');
  await press('Enter');
  assert.equal((await check('racing', 0)).auto, false, 'Autopilot must stay disabled in the time trial');
  await press('Escape');
  await page.keyboard.up('w');
  await check('paused');
  await capture('pause');
  await press('ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter');
  const settings = await check('settings', 40);
  await capture('settings');
  for (const key of ['elapsed', 'time', 'distance', 'kmh', 'wiper', 'drops', 'reach']) {
    assert.equal(settings[key], moving[key], key);
  }
  await press('ArrowRight');
  assert.notEqual((await check('settings')).camera, moving.camera);
  await press('ArrowLeft');
  assert.equal((await check('settings')).camera, moving.camera);
  await press('Escape');
  await check('paused');
  await press('Escape');
  const resumed = await check('racing', 4);
  assert.ok(resumed.distance > moving.distance && resumed.elapsed > moving.elapsed);
  assert.ok(await page.evaluate(() => OVERCAST.car.throttle < 0.1), 'Throttle stuck after pause');
  await pedal('Coast');
  await page.keyboard.down('s');
  const braking = await check('racing', 15);
  await pedal('Brake 100%');
  assert.ok(await page.locator('#brake-key.pressed').isVisible());
  assert.ok(braking.kmh < resumed.kmh - 10);
  await capture('braking');
  await page.keyboard.up('s');
  await page.keyboard.down('w');
  const accelerating = await check('racing', 20);
  assert.ok(accelerating.kmh > braking.kmh + 10);
  await press('Escape');
  await check('paused', 20);
  await press('Escape');
  await check('racing', 4);
  await pedal('Gas 100%');
  await page.keyboard.up('w');
  await check('racing');
  await pedal('Coast');
  await press('m', 'c', 'r');
  const recovered = await check('racing');
  assert.equal(recovered.recoveries, 1);
  assert.ok(recovered.elapsed > resumed.elapsed + 1);
  assert.notEqual(recovered.camera, resumed.camera);
  assert.notEqual(recovered.muted, resumed.muted);
  await press('m', 'c');
  // Deliberately miss the first few turns. An automatic return should leave
  // the car on the road with momentum and retain the held accelerator.
  await page.keyboard.down('w');
  let rescue = recovered;
  for (let i = 0; i < 80 && rescue.recoveries === 1; i++) rescue = await check('racing', 5);
  assert.equal(rescue.recoveries, 2);
  assert.ok(rescue.kmh > 0 && rescue.distance > recovered.distance);
  assert.ok(await page.evaluate(() => Math.abs(OVERCAST.car.d) < 2));
  assert.ok((await check('racing', 10)).kmh > rescue.kmh);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await check('paused');
  await press('Escape');
  await check('racing');
  await pedal('Coast');
  await page.keyboard.up('w');
  await press('Escape');
  await press('ArrowDown', 'Enter');
  const restart = await check('countdown');
  assert.equal(restart.recoveries, 0);
  assert.equal(restart.distance, 0);
  assert.equal(restart.elapsed, 0);

  const lap = await driveLap();
  await capture('finished');
  await press('Enter');
  await check('countdown');
  // Reversing through the start/finish seam must not award a split or PB.
  await page.keyboard.down('ArrowDown');
  const reverse = await check('racing', 90);
  await pedal('Reverse');
  await page.keyboard.up('ArrowDown');
  assert.ok(reverse.distance < 0 && reverse.splits.length === 0);
  assert.equal(reverse.best, lap.state.best);
  await press('Escape', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter');
  await check('menu');
  await boot();
  const reload = await check('menu');
  assert.equal(reload.best, lap.state.best);
  assert.ok(await page.locator('#record').isVisible());
  await press('ArrowDown', 'Enter');
  assert.equal((await check('free', 12)).auto, true);
  await press('w');
  assert.equal((await check('free')).auto, false);
  await press('Enter');
  assert.equal((await check('free')).auto, true);
  await press('Escape', 'ArrowDown', 'ArrowDown', 'Enter');
  await check('controls');
  await capture('controls');
  await press('Escape');
  await check('paused');
  assert.deepEqual(errors, []);
  await writeFile(join(out, 'stage.json'), JSON.stringify({ url, browser: browser.version(),
    start, moving, settings, resumed, braking, accelerating, recovered, rescue, restart, lap, reverse, reload, errors }, null, 2));
  console.log('Keyboard stage passed', { seconds: lap.state.elapsed, peakOffset: lap.peakOffset, best: reload.best });
} catch (error) {
  await capture('failure');
  console.error(errors);
  throw error;
} finally {
  await browser.close();
}
