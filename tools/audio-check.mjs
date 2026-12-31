// node tools/audio-check.mjs output/playwright/sound
// Serve the game on port 8777. Uses playwright-core and local Chrome, like visual-review.mjs.
import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const out = process.argv[2] || 'output/playwright/sound';
const url = process.env.OVC_URL || 'http://127.0.0.1:8777/?q=low';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  channel: process.env.CHROME_PATH ? undefined : 'chrome', executablePath: process.env.CHROME_PATH,
  headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'],
});

// Copy only the page's final Web Audio mix. The analyzer has no outputs.
function installTap() {
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dest, ...args) {
    const result = connect.call(this, dest, ...args);
    if (dest === this.context.destination) {
      window.mixTap ??= this.context.createGain();
      connect.call(this, window.mixTap, ...args);
    }
    return result;
  };
}

function levels(pcm) {
  let peak = 0, energy = 0, clipped = 0;
  for (const sample of pcm) {
    if (!Number.isFinite(sample)) throw new Error('Invalid PCM sample');
    peak = Math.max(peak, Math.abs(sample));
    energy += sample * sample;
    if (Math.abs(sample) >= 1) clipped++;
  }
  const db = x => x ? +(20 * Math.log10(x)).toFixed(2) : null;
  return { peak, peakDbFS: db(peak), rmsDbFS: db(Math.sqrt(energy / pcm.length)), clipped };
}

function wav(pcm, rate) {
  const data = Buffer.alloc(44 + pcm.length * 2);
  data.write('RIFF', 0);
  data.writeUInt32LE(data.length - 8, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(2, 22);
  data.writeUInt32LE(rate, 24);
  data.writeUInt32LE(rate * 4, 28);
  data.writeUInt16LE(4, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(data.length - 44, 40);
  pcm.forEach((s, i) => data.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(s * 32768))), 44 + 2 * i));
  return data;
}

try {
  const page = await browser.newPage({ viewport: { width: 880, height: 480 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
  await page.addInitScript(installTap);
  await page.goto(url, { timeout: 90000 });
  await page.locator('#main-menu [data-action=free]').click();
  await page.waitForFunction(() => window.OVERCAST?.frames > 8);
  await page.waitForFunction(() => window.mixTap?.context.state === 'running');
  await page.waitForFunction(() => ['ready','unavailable'].includes(OVERCAST.stats().sound));
  if (await page.evaluate(() => OVERCAST.stats().sound !== 'ready')) throw new Error('Sound bank failed to load');
  const rate = await page.evaluate(async () => {
    const ctx = mixTap.context;
    const source = `
      registerProcessor('mix-reader', class extends AudioWorkletProcessor {
        constructor() { super(); this.sequence = 0; }
        process([channels]) {
          // A silent input can have no channels. Retain its render quantum
          // to keep mute and resume markers aligned with the context clock.
          const [left, right] = channels;
          const block = new Float32Array((left?.length ?? 128) * 2);
          if (left) {
            for (let i = 0; i < left.length; i++) {
              block[2*i] = left[i];
              block[2*i+1] = (right || left)[i];
            }
          }
          this.port.postMessage({ sequence: this.sequence++, frame: currentFrame, block }, [block.buffer]);
          return true;
        }
      });`;
    const module = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    await ctx.audioWorklet.addModule(module);
    URL.revokeObjectURL(module);
    const reader = new AudioWorkletNode(ctx, 'mix-reader', { numberOfOutputs: 0, channelCount: 2, channelCountMode: 'explicit' });
    const rec = window.recording = { frames: 0, first: null, chunks: [], marks: [], gaps: [], clock: [], reader };
    reader.port.onmessage = ({ data: { sequence, frame, block } }) => {
      rec.first ??= frame;
      if (sequence !== rec.chunks.length) rec.gaps.push({ expected: rec.chunks.length, sequence });
      // Chrome can report the preceding quantum's timestamp once, then
      // realign. Check message delivery independently from clock readings.
      const expected = rec.first + rec.frames;
      if (frame !== expected) rec.clock.push({ expected, frame, sequence, size: block.length / 2 });
      rec.chunks.push(block);
      rec.frames += block.length / 2;
    };
    addEventListener('keydown', e => {
      if (e.code === 'KeyM' || e.code === 'Escape') rec.marks.push(Math.round(ctx.currentTime * ctx.sampleRate) - rec.first);
    }, true);
    mixTap.connect(reader);
    return ctx.sampleRate;
  });
  const snapshot = () => page.evaluate(() => ({ ...OVERCAST.stats(), odo: OVERCAST.car.odo }));
  const start = await snapshot();
  await page.waitForFunction(rate => recording.frames >= 9 * rate, rate);
  const end = await snapshot();
  await page.keyboard.press('m');
  await page.waitForFunction(rate => recording.frames >= recording.marks[0] + 1.6 * rate, rate);
  await page.keyboard.press('m');
  await page.waitForFunction(rate => recording.frames >= recording.marks[1] + 1.5 * rate, rate);
  await page.keyboard.press('Escape');
  await page.waitForFunction(rate => recording.frames >= recording.marks[2] + 1.2 * rate, rate);
  if ((await snapshot()).screen !== 'paused') errors.push('Pause menu did not open');
  await page.keyboard.press('Escape');
  await page.waitForFunction(rate => recording.frames >= recording.marks[3] + rate, rate);
  const { encoded, marks: [mute, resume, pause, unpause], gaps, clock } = await page.evaluate(() => {
    const { chunks, marks, gaps, clock, reader } = recording;
    mixTap.disconnect(reader);
    const encoded = chunks.map(chunk => btoa(String.fromCharCode(...new Uint8Array(chunk.buffer))));
    return { encoded, marks, gaps, clock };
  });
  const raw = Buffer.concat(encoded.map(chunk => Buffer.from(chunk, 'base64')));
  const pcm = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
  const section = (a, b) => pcm.subarray(2 * a, 2 * b);
  const drive = section(0, 9 * rate);
  const check = section(mute - rate, resume + 1.5 * rate);
  const driving = levels(drive);
  const muted = levels(section(mute + 0.7 * rate, resume - 0.1 * rate));
  const resumed = levels(section(resume + 0.5 * rate, resume + 1.5 * rate));
  const paused = levels(section(pause + 0.6 * rate, unpause - 0.1 * rate));
  const unpaused = levels(section(unpause + 0.3 * rate, unpause + rate));
  if (paused.peak > 0.0001 || unpaused.peak < 0.001) errors.push('Pause or resume signal incorrect');
  if (gaps.length) errors.push('Missing audio blocks');
  for (const [i, { sequence, frame, expected, size }] of clock.entries()) {
    const repeated = encoded[sequence] === encoded[sequence-1] && /[^A=]/.test(encoded[sequence]);
    if (expected - frame !== size || sequence + 1 >= encoded.length ||
        clock[i+1]?.sequence === sequence + 1 || repeated) {
      errors.push('Audio clock discontinuity at block ' + sequence);
      break;
    }
  }
  if (levels(pcm).clipped) errors.push('Clipped samples');
  if (!end.audioEvents.blade || !end.audioEvents.shiftUp) errors.push('Missing wiper or upshift event');
  if (end.odo <= start.odo) errors.push('Car did not move');
  if (driving.peak < 0.001 || resumed.peak < 0.001) errors.push('No driving or resumed signal');
  if (muted.peak > 0.0001) errors.push('Signal still present while muted');
  const report = {
    url, browser: browser.version(), rate, channels: 2, start, end, gaps, clock, errors, blocks: encoded.length,
    driving: { seconds: drive.length / (2 * rate), ...driving },
    muteCheck: { muteAt: 1, resumeAt: 1 + (resume - mute) / rate, muted, resumed },
    pauseCheck: { paused, unpaused },
  };
  await writeFile(join(out, 'driving.wav'), wav(drive, rate));
  await writeFile(join(out, 'mute.wav'), wav(check, rate));
  await writeFile(join(out, 'audio.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(report);
  if (errors.length) process.exitCode = 1;
} finally {
  await browser.close();
}
