// Headless capture + console-error check: node tools/shoot.mjs <outdir> [only]
import { chromium } from 'playwright-core';
const [outDir = '/workspace/overcast-rally-shots', only = ''] = process.argv.slice(2);
const URL = process.env.OVC_URL || 'http://127.0.0.1:8777/';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const errs = [];
async function shot(name, w, h, q, setup, settle = 6, mobile = false) {
  if (only && !only.split(',').includes(name)) return;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: mobile, isMobile: mobile });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(name + ': ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(name + ' [' + m.type() + ']: ' + m.text()); });
  const t0 = Date.now();
  await page.goto(URL + q);
  await page.waitForFunction(() => window.OVERCAST, null, { timeout: 240000 });
  await page.evaluate(setup);
  const f0 = await page.evaluate(() => OVERCAST.frames);
  await page.waitForFunction((f) => OVERCAST.frames > f, f0 + settle, { timeout: 240000 });
  await page.screenshot({ path: outDir + '/' + name + '.png' });
  const st = await page.evaluate(() => OVERCAST.stats());
  console.log(name, ((Date.now() - t0) / 1000).toFixed(1) + 's', JSON.stringify(st));
  await ctx.close();
}
await shot('v2_cockpit', 1280, 720, '?q=high', () => { OVERCAST.hideTitle(); OVERCAST.setS(1838, { speed: 27, auto: true }); }, 8);
await shot('v2_rain_wiper', 1280, 720, '?q=high', () => { OVERCAST.hideTitle(); OVERCAST.setS(1700, { speed: 20, auto: true }); OVERCAST.freeze(true); OVERCAST.setWiper(0.27); }, 10);
await shot('v2_drift', 1280, 720, '?q=high', () => { OVERCAST.hideTitle(); OVERCAST.setDrift({}); }, 6);
await shot('v2_mobile', 390, 844, '?q=mid', () => { OVERCAST.hideTitle(); OVERCAST.setS(300, { speed: 22, auto: true }); }, 6, true);
if (!only || only.includes('controls')) {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } }); const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push('controls: ' + e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push('controls: ' + m.text()); });
  await page.goto(URL + '?q=low');
  await page.locator('#main-menu [data-action=free]').click();
  await page.waitForFunction(() => window.OVERCAST && OVERCAST.frames > 3, null, { timeout: 240000 });
  const a0 = await page.evaluate(() => OVERCAST.stats().auto);
  await page.keyboard.down('KeyW'); await page.waitForTimeout(1500); const a1 = await page.evaluate(() => OVERCAST.stats()); await page.keyboard.up('KeyW');
  await page.keyboard.press('Enter'); await page.waitForTimeout(300); const a2 = await page.evaluate(() => OVERCAST.stats().auto);
  await page.keyboard.press('KeyR'); await page.keyboard.press('KeyM'); await page.keyboard.press('KeyC');
  const f0 = await page.evaluate(() => OVERCAST.frames); await page.waitForFunction((f) => OVERCAST.frames > f + 3, f0, { timeout: 120000 });
  console.log('controls: autopilot in free drive', a0, '| after W', a1.auto, a1.kmh + 'km/h', '| after Enter', a2);
  await ctx.close();
}
console.log('ERRORS', errs.length); for (const e of errs.slice(0, 20)) console.log('  ', e);
await browser.close();
