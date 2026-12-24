import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
page.on('pageerror', (e) => console.log('PAGEERR', e.message, e.stack?.split('\n').slice(0, 4).join(' | ')));
page.on('console', (m) => { if (m.type() !== 'log' && m.type() !== 'debug') console.log('CONSOLE', m.type(), m.text().slice(0, 1500)); });
await page.goto('http://127.0.0.1:8777/?q=low');
await page.waitForTimeout(Number(process.argv[2] || 60000));
console.log('frames', await page.evaluate(() => window.OVERCAST ? OVERCAST.frames : -1));
await browser.close();
