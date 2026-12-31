// node tools/visual-review.mjs [directory] [shots|bench|controls|drift|motion] [quality]
// Install playwright-core locally. OVC_URL and CHROME_PATH override the local defaults.
import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const [out = 'output/playwright', mode = 'shots', quality = 'high'] = process.argv.slice(2);
const url = new URL(process.env.OVC_URL || 'http://127.0.0.1:8777/');
if (quality !== 'auto') url.searchParams.set('q', quality);
const viewport = { width: Number(process.env.W || 1536), height: Number(process.env.H || 800) };
const deviceScaleFactor = Number(process.env.DPR || 1);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  channel: process.env.CHROME_PATH ? undefined : 'chrome', executablePath: process.env.CHROME_PATH,
  headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'],
});
const errors = [];
try {
  const page = await browser.newPage({ viewport, deviceScaleFactor, hasTouch: viewport.width < 760 });
  page.on('pageerror', e => { errors.push(e.message); console.error(e); });
  page.on('console', m => { if (m.type() === 'error') { errors.push(m.text()); console.error(m.text()); } });
  page.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
  await page.addInitScript(step => {
    let seed = 7837;
    Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    if (!step) return;
    let now = 0, queue = [];
    performance.now = () => now;
    window.requestAnimationFrame = cb => queue.push(cb);
    window.advance = (frames, ms = step) => {
      for (let i = 0; i < frames; i++) {
        now += ms;
        const callbacks = queue;
        queue = [];
        for (const cb of callbacks) cb(now);
      }
    };
  }, mode === 'shots' || mode === 'drift' ? 50 : mode === 'motion' ? 1000 / 30 : 0);
  await page.goto(url.href, { timeout: 90000 });
  await page.waitForFunction(() => window.OVERCAST, null, { polling: 100, timeout: 30000 });
  const meta = await page.evaluate(() => {
    const gl = document.querySelector('canvas').getContext('webgl2');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return { gpu: ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL), resolution: [gl.drawingBufferWidth, gl.drawingBufferHeight] };
  });
  Object.assign(meta, { viewport, deviceScaleFactor, browser: browser.version(), quality, url: url.href });
  console.log(meta);
  if (mode !== 'controls') await page.evaluate(() => OVERCAST.hideTitle());
  const data = { meta };
  if (mode === 'shots') {
    const shots = [['start',70,21],['ridge',1838,26],['bridge',1671,19],['turn',300,15],['wide',70,21],['slide',0,19]];
    for (const [name,s,speed] of shots) {
      if (name === 'wide') await page.keyboard.press('c');
      const result = await page.evaluate(({ name, s, speed }) => {
        const game = OVERCAST;
        game.freeze(true);
        if (name === 'slide') game.setDrift({});
        else game.setS(s, {speed});
        advance(name === 'wide' ? 44 : 14);
        return {stats: game.stats(), frame: game.frames};
      }, {name,s,speed});
      data[name] = result;
      console.log(name, result);
      await page.screenshot({path: out + '/' + name + '.png'});
      if (errors.length || process.env.ONLY === name) break;
    }
  } else if (mode === 'motion') {
    // One continuous showcase run. Read inside the same JS task before the
    // browser discards the drawing buffer. No inference about real-time FPS.
    data.start = await page.evaluate(() => OVERCAST.stats());
    for (let i = 0; i < Number(process.env.FRAMES || 240); i++) {
      const jpg = await page.evaluate(() => {
        advance(1);
        return document.querySelector('#c').toDataURL('image/jpeg', 0.96).split(',')[1];
      });
      await writeFile(out + '/' + String(i).padStart(4, '0') + '.jpg', Buffer.from(jpg, 'base64'));
      if (errors.length) break;
    }
    data.end = await page.evaluate(() => OVERCAST.stats());
  } else if (mode === 'drift') {
    // Reproduce a keyboard catch with identical input timing on three
    // render clocks. Sample at 50 ms intervals shared by all three.
    for (const hz of [20, 60, 120]) {
      await page.evaluate(() => OVERCAST.setS(872, { speed: 22, auto: false }));
      const drive = ms => page.evaluate(({ ms, hz }) => {
        advance(ms * hz / 1000, 1000 / hz);
        const { u, d, slip, r, boost } = OVERCAST.car;
        return { u, d, slip, r, boost };
      }, { ms, hz });
      await page.keyboard.down('ArrowRight');
      await drive(250);
      await page.keyboard.down('Space');
      await drive(250);
      await page.keyboard.up('Space');
      await page.keyboard.up('ArrowRight');
      await page.keyboard.down('ArrowLeft');
      await page.keyboard.down('ArrowUp');
      const trace = [];
      for (let i = 0; i < 25; i++) {
        if (i === 5) await page.keyboard.up('ArrowLeft');
        trace.push(await drive(50));
        if (i === 4 && hz === 60) await page.screenshot({ path: out + '/catch.png' });
      }
      await page.keyboard.up('ArrowUp');
      const peak = Math.max(...trace.map(c => Math.abs(c.slip)));
      const exit = trace.at(-1);
      assert(peak > 0.14 && peak < 0.4 && Math.abs(exit.slip) < 0.035);
      assert(Math.abs(exit.r) < 0.12 && exit.boost > 0.35);
      if (hz !== 20) assert.deepEqual(trace, data[20]);
      data[hz] = trace;
      console.log({ hz, peak, exit });
    }
  } else if (mode === 'controls') {
    const sample = () => page.evaluate(() => ({
      ...OVERCAST.stats(), steer: OVERCAST.car.steer, odo: OVERCAST.car.odo, lap: OVERCAST.car.lap,
    }));
    await page.screenshot({path: out + '/intro.png'});
    await page.locator('#main-menu [data-action=free]').click();
    await page.waitForFunction(() => OVERCAST.frames > 8);
    data.intro = await sample();
    assert.equal(data.intro.auto, true);
    if (viewport.width < 760) {
      const gas = await page.locator('[data-t=gas]').boundingBox();
      const session = await page.context().newCDPSession(page);
      await session.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x:gas.x+20,y:gas.y+35}]});
      await page.waitForFunction(() => !OVERCAST.stats().auto && OVERCAST.car.throttle > 0.9);
      await session.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
      data.touch = await sample();
    }
    await page.keyboard.down('w');
    await page.waitForFunction(() => !OVERCAST.stats().auto && OVERCAST.car.throttle > 0.98);
    await page.keyboard.down('ArrowRight');
    await page.waitForFunction(() => OVERCAST.car.steer > 0.035 && !OVERCAST.stats().auto);
    data.driving = await sample();
    await page.keyboard.up('ArrowRight');
    await page.keyboard.up('w');
    await page.keyboard.down('s');
    await page.waitForFunction(() => OVERCAST.car.brake > 0.8);
    await page.keyboard.up('s');
    await page.keyboard.press('r');
    data.reset = await sample();
    assert.ok(Math.abs(data.reset.kmh) < 2);
    await page.keyboard.press('c');
    await page.waitForFunction(camera => OVERCAST.stats().camera !== camera, data.intro.camera);
    data.alternate = await sample();
    await page.keyboard.press('c');
    await page.keyboard.press('m');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => OVERCAST.stats().auto && OVERCAST.car.odo > 5);
    data.resumed = await sample();
    assert.equal(data.resumed.camera, data.intro.camera);
    if (process.env.LAP === '1') {
      await page.waitForFunction(() => OVERCAST.car.odo >= 2048, null, {timeout:200000});
      data.finish = await sample();
      assert.equal(data.finish.lap, 1);
    }
    await page.screenshot({path: out + '/running.png'});
    console.log(data.finish || data.resumed);
  } else if (mode === 'bench') {
    if (process.env.AUDIO === '1') await page.mouse.click(20,20);
    const duration = Number(process.env.SECONDS_TO_RUN || 20) * 1000;
    Object.assign(data, await page.evaluate(async duration => {
      const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
      await delay(4000);
      const start = OVERCAST.stats(), frames_ms = [];
      const t0 = performance.now();
      let prev = t0;
      await new Promise(resolve => {
        function sample() {
          const t = performance.now();
          frames_ms.push(t-prev); prev = t;
          if (t-t0 < duration) requestAnimationFrame(sample); else resolve();
        }
        requestAnimationFrame(sample);
      });
      const times = frames_ms.slice(1).sort((a,b) => a-b);
      const summary = { samples: times.length, ms: prev-t0, fps: 1000*frames_ms.length/(prev-t0),
        percentiles: [0.5,0.95,0.99].map(p => times[Math.floor(times.length*p)]),
        over16ms: times.filter(t => t > 16.67).length, over33ms: times.filter(t => t > 33.33).length };
      return { start, end: OVERCAST.stats(), summary, frames_ms };
    }, duration));
    console.log(data.start, data.end, data.summary);
  } else throw new Error('Unknown capture mode ' + mode);
  await writeFile(out + '/' + mode + '.json', JSON.stringify({ ...data, errors }, null, 2));
  if (errors.length) process.exitCode = 1;
} finally { await browser.close(); }
