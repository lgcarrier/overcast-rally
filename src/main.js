// OVERCAST — main loop: quality tiers, 4-pass render (planar reflection -> outside world -> drop map ->
// cockpit + refracting glass), folded filmic post, autopilot showcase, input hand-over, debug hooks.
import * as THREE from 'three';
import { T, at, heightAt, locate, LEN } from './stage.js';
import { Car, DT } from './physics.js';
import { U, toLin, blitMaterial, postMaterial } from './shaders.js';
import { buildWorld } from './world.js';
import { Cockpit } from './cockpit.js';
import { ShiftMotion } from './shift.js';
import { Rain } from './rain.js';
import { CockpitAudio } from './audio.js';
import { Session } from './session.js';
import { loading } from './menu.js';
import { Input } from './input.js';

const boot = performance.now();
const paint = () => new Promise(resolve => setTimeout(resolve, 24));
loading(5, 'Starting engine');
await paint();
const qs = new URLSearchParams(location.search);
const coarse = matchMedia('(pointer: coarse)').matches || innerWidth < 760;
const TIERS = {
  high: { name: 'high', dpr: Math.min(devicePixelRatio || 1, 1.5), refl: 0.5, msaa: 4, treeDensity: 1.25, tiers: 11, fernDensity: 0.9, terrainStep: 1.6 },
  mid: { name: 'mid', dpr: Math.min(devicePixelRatio || 1, 1.25), refl: 0.4, msaa: 2, treeDensity: 1.0, tiers: 9, fernDensity: 0.6, terrainStep: 2.0 },
  low: { name: 'low', dpr: Math.min(devicePixelRatio || 1, 0.85), refl: 0.3, msaa: 0, treeDensity: 0.7, tiers: 7, fernDensity: 0.35, terrainStep: 2.5 },
};
const forced = Object.hasOwn(TIERS,qs.get('q'));
let tier = forced ? TIERS[qs.get('q')] : (coarse ? TIERS.mid : TIERS.high);
if (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0) document.body.classList.add('touch');

const canvas = document.getElementById('c');
let renderer, running = true;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false });
} catch (e) { fail('WebGL 2 is required to drive this stage.'); throw e; }
if (!renderer.capabilities.isWebGL2) fail('WebGL 2 is required to drive this stage.');
renderer.autoClear = false; renderer.setPixelRatio(1); renderer.info.autoReset = false;
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
function fail(msg) { const f = document.getElementById('fallback'); f.hidden = false; f.querySelector('p').textContent = msg; }
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); running = false; fail('Graphics context lost — restoring…'); }, false);
canvas.addEventListener('webglcontextrestored', () => location.reload(), false);

// ---------- assets ----------
const manager = new THREE.LoadingManager();
manager.onProgress = (_, count, total) => loading(10 + Math.round(48 * count / total), 'Loading textures');
const loader = new THREE.TextureLoader(manager);
const load = (n, srgb) => new Promise((res, rej) => loader.load('./assets/' + n, (t) => res(toLin(t, srgb)), undefined, rej));
const [asphaltA, asphaltN, asphaltR, barkA, barkN, alcA, alcN, foliage, needA, needN, nomA, nomN, carA, carN] = await Promise.all([
  load('asphalt_albedo.jpg', true), load('asphalt_normal.jpg'), load('asphalt_rough.jpg'), load('bark_albedo.jpg', true), load('bark_normal.jpg'),
  load('alcantara_albedo.jpg', true), load('alcantara_normal.jpg'), load('foliage_pine.png', true),
  load('needles_albedo.jpg', true), load('needles_normal.jpg'), load('nomex_albedo.jpg', true), load('nomex_normal.jpg'), load('carbon_albedo.jpg', true), load('carbon_normal.jpg')]);
foliage.wrapS = foliage.wrapT = THREE.ClampToEdgeWrapping;
const tex = { asphaltA, asphaltN, asphaltR, barkA, barkN, alcA, alcN, foliage, needA, needN, nomA, nomN, carA, carN };

// ---------- scenes ----------
loading(64, 'Building Pine Ridge');
await paint();
const world = new THREE.Scene(), cabin = new THREE.Scene();
const W = buildWorld(world, tex, tier);
loading(79, 'Preparing cockpit');
await paint();
const cockpit = new Cockpit(tex);
world.add(cockpit.exterior); cabin.add(cockpit.interior);
const rain = new Rain(renderer, tier.name === 'high' ? [1536, 984] : tier.name === 'mid' ? [1024, 656] : [768, 492]);
cockpit.glassMat.uniforms.tDrops.value = rain.rt.texture;

const worldFar = 4000; // includes the outer peaks from both sides of the loop
const rearCam = new THREE.PerspectiveCamera(16, 4.54, 0.4, worldFar);
const camOut = new THREE.PerspectiveCamera(58, 1, 0.3, worldFar);
const camIn = new THREE.PerspectiveCamera(58, 1, 0.02, 8);
const mirrorCam = new THREE.PerspectiveCamera();
const RT = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, ...o });
const rtRear = RT(320, 72);
cockpit.M.mirror.uniforms.rear.value = rtRear.texture;
const rtRefl = RT(4, 4), rtOut = RT(4, 4, { samples: tier.msaa }), rtScene = RT(4, 4, { samples: tier.msaa });
const contacts = tier.name === 'high' && qs.get('contacts') !== 'off';
if (contacts) rtScene.depthTexture = new THREE.DepthTexture(4,4,THREE.UnsignedIntType);
const fs = (m) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; const s = new THREE.Scene(); s.add(q); return s; };
const blit = blitMaterial(), post = postMaterial(contacts);
if (contacts) post.uniforms.tDepth.value = rtScene.depthTexture;
const blitScene = fs(blit), postScene = fs(post), orth = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
blit.uniforms.t.value = rtOut.texture;
U.tCabinView.value = rtOut.texture;
cockpit.glassMat.uniforms.tOutside.value = rtOut.texture; cockpit.sideMat.uniforms.tOutside.value = rtOut.texture;

// Car axes in metres: +X to the passenger, +Y up, -Z ahead. The shoulder
// camera occupies the passenger's space. Use the driver's eye for a clear
// view of both road edges in the trial, and the wider showcase in free drive.
const shoulderView = () => camMode === 'shoulder';
let resized = false, vw = 1, vh = 1, camMode = qs.get('camera');
let zoom = 0, showcase = false, cameraSelected = ['driver','shoulder'].includes(camMode);
function chooseCamera(free) {
  showcase = free;
  if (!cameraSelected) camMode = showcase && vw / vh >= 1.45 ? 'shoulder' : 'driver';
}
function viewFov() {
  const aspect = vw / vh;
  const base = shoulderView() ? 43 + 13 * (1 - THREE.MathUtils.smoothstep(aspect, 1, 1.56)) : 52;
  return base + Math.max(0, 1 - aspect) * 42 + zoom;
}
function resize() {
  resized = true; vw = innerWidth; vh = innerHeight;
  chooseCamera(showcase);

  const w = Math.max(2, Math.floor(vw * tier.dpr)), h = Math.max(2, Math.floor(vh * tier.dpr));
  renderer.setSize(w, h, false); canvas.style.width = vw + 'px'; canvas.style.height = vh + 'px';
  rtOut.setSize(w, h); rtScene.setSize(w, h); rtRefl.setSize(Math.max(1,Math.floor(w * tier.refl)), Math.max(1,Math.floor(h * tier.refl)));
  U.uReflPx.value.set(1 / rtRefl.width, 1 / rtRefl.height);
  cockpit.glassMat.uniforms.uRes.value.set(w, h); cockpit.sideMat.uniforms.uRes.value.set(w, h);
  const asp = vw / vh;
  const fov = viewFov();
  for (const c of [camOut, camIn]) { c.aspect = asp; c.fov = fov; c.updateProjectionMatrix(); }
  post.uniforms.uAspect.value = asp;
}
addEventListener('resize', resize); resize();

// ---------- simulation ----------
const car = new Car();
car.reset(0);
const shift = new ShiftMotion(car.gear);
const input = new Input(), audio = new CockpitAudio();
let frozen = false, acc = 0, frames = 0, fps = 60, lastT = performance.now(), simTime = 0, slowT = 0;
const session = new Session({
  car, shift, input, audio, chooseCamera,
  view: () => camMode,
  camera() { camMode = shoulderView() ? 'driver' : 'shoulder'; cameraSelected = true; nextRear = 0; },
  now: () => simTime,
  resetPose(recovering) {
    if (!recovering) { acc = 0; lastT = performance.now(); }
    headLag.set(0,0,0);
    nextRear = zoom = cockpit.spin.rotation.z = 0;
    cockpit.driver.reset();
    post.uniforms.uBoost.value = post.uniforms.uBlur.value = 0;
  },
});
const { trial, ui } = session;

// ---------- per-frame helpers ----------
const carObj = new THREE.Object3D(), tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), eul = new THREE.Euler();
const lo1 = {}, lo2 = {};
function poseCar() {
  const fx = Math.cos(car.h), fz = Math.sin(car.h), rx = -fz, rz = fx;
  const hAt = (dx, dz, o) => { locate(car.x + dx, car.z + dz, car.s, o); return heightAt(o.s, o.d, car.x + dx, car.z + dz); };
  const yF = hAt(fx * 1.25, fz * 1.25, lo1), yB = hAt(-fx * 1.25, -fz * 1.25, lo2);
  const yR = hAt(rx * 0.75, rz * 0.75, lo1), yL = hAt(-rx * 0.75, -rz * 0.75, lo2);
  const pitch = Math.atan2(yF - yB, 2.5), roll = Math.atan2(yL - yR, 1.5);
  carObj.position.set(car.x, (yF + yB + yL + yR) / 4 + 0.02 + car.bump, car.z);
  eul.set(pitch - car.pitch, -(car.h + Math.PI / 2), roll + car.roll * 0.55, 'YXZ');
  carObj.quaternion.setFromEuler(eul);
  carObj.updateMatrixWorld(true);
  for (const g of [cockpit.interior, cockpit.exterior]) { g.position.copy(carObj.position); g.quaternion.copy(carObj.quaternion); g.updateMatrixWorld(true); }
}
const headLag = new THREE.Vector3();
function poseCamera(t, dt) {
  const sp = Math.abs(car.u);
  const shoulder = shoulderView(), portrait = vw < vh;
  cockpit.setShoulderView(shoulder);
  const settle = 1 - Math.exp(-dt * 6);
  headLag.x += (THREE.MathUtils.clamp(-car.ay * 0.0018, -0.024, 0.024) - headLag.x) * settle;
  headLag.y += (THREE.MathUtils.clamp(car.ax * 0.0012, -0.02, 0.02) - headLag.y) * settle;
  const vib = (Math.sin(t * 53) + Math.sin(t * 87.3)) * 0.0005 * Math.min(1, sp / 25) * (car.surfF === 'tar' ? 0.6 : 1.4);
  zoom += ((car.boosting ? 3 : 0) - zoom) * settle;
  if (shoulder) tmpV.set(0.096, 1.17, 0.819);
  else {
    // On a phone keep both the steering grip and the gear change in frame.
    const narrow = 1 - THREE.MathUtils.smoothstep(vw / vh, 0.42, 0.71);
    tmpV.set(-0.32 + 0.007*narrow, 1.17, 0.49 + 0.112*narrow);
  }
  tmpV.x += headLag.x; tmpV.y += vib + car.bump * 0.3; tmpV.z += headLag.y + zoom * 0.01;
  const p = carObj.localToWorld(tmpV);
  const yaw = shoulder ? (portrait ? 0.155 : 0.136) : (portrait ? -0.018 : -0.045);
  eul.set((portrait ? -0.225 : shoulder ? -0.123 : -0.12) - car.pitch * 0.3, yaw + car.slip * 0.08, -car.roll * 0.2, 'YXZ');
  tmpQ.setFromEuler(eul).premultiply(carObj.quaternion);
  const fov = viewFov();
  for (const c of [camOut, camIn]) {
    c.position.copy(p); c.quaternion.copy(tmpQ); c.updateMatrixWorld(true);
    if (Math.abs(c.fov - fov) > 0.001) { c.fov = fov; c.updateProjectionMatrix(); }
  }
  // Project the direction of travel into this view for peripheral speed blur.
  tmpV.set(Math.sin(car.slip),0,-Math.cos(car.slip)).applyQuaternion(carObj.quaternion);
  tmpV.transformDirection(camOut.matrixWorldInverse).applyMatrix4(camOut.projectionMatrix);
  post.uniforms.uFocus.value.set(0.5+0.5*tmpV.x,0.5+0.5*tmpV.y).clampScalar(0.05,0.95);
}
// planar mirror camera (oblique near plane clipped to the road plane under the car)
const plane = new THREE.Plane(), nrm = new THREE.Vector3(0, 1, 0), p0 = new THREE.Vector3(), view = new THREE.Vector3(), target = new THREE.Vector3(), look = new THREE.Vector3(), rot = new THREE.Matrix4(), clip = new THREE.Vector4(), q4 = new THREE.Vector4();
const texMat = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
function updateMirror() {
  // Fit a local tangent plane to the bank and grade, so the mirror horizon
  // follows a climb instead of sliding independently through the wet road.
  const i = (Math.floor(car.s) % LEN + LEN) % LEN;
  const grade = (T.y[(i+4)%LEN] - T.y[(i+LEN-4)%LEN]) / 8;
  nrm.set(T.tz[i]*T.bank[i] - T.tx[i]*grade, 1, -T.tx[i]*T.bank[i] - T.tz[i]*grade).normalize();
  p0.set(car.x, heightAt(car.s, car.d) + 0.01, car.z);
  const cp = camOut.position;
  view.subVectors(p0, cp).reflect(nrm).negate().add(p0);
  rot.extractRotation(camOut.matrixWorld);
  look.set(0, 0, -1).applyMatrix4(rot).add(cp);
  target.subVectors(p0, look).reflect(nrm).negate().add(p0);
  mirrorCam.position.copy(view); mirrorCam.up.set(0, 1, 0).applyMatrix4(rot).reflect(nrm); mirrorCam.lookAt(target);
  mirrorCam.near = camOut.near; mirrorCam.far = camOut.far; mirrorCam.updateMatrixWorld(); mirrorCam.projectionMatrix.copy(camOut.projectionMatrix);
  U.uReflMat.value.copy(texMat).multiply(mirrorCam.projectionMatrix).multiply(mirrorCam.matrixWorldInverse);
  plane.setFromNormalAndCoplanarPoint(nrm, p0).applyMatrix4(mirrorCam.matrixWorldInverse);
  clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
  const e = mirrorCam.projectionMatrix.elements;
  q4.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
  clip.multiplyScalar(2 / clip.dot(q4));
  e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1 - 0.003; e[14] = clip.w;
  mirrorCam.projectionMatrixInverse.copy(mirrorCam.projectionMatrix).invert();
}

// The driver mirror faces out through the hatch. Its small image can be
// refreshed more slowly than the windshield. Cut to a fresh frame on view changes.
const rearRotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.046, Math.PI, 0, 'YXZ'));
let nextRear = 0;
function renderRear() {
  if (!cockpit.mirror.visible) { nextRear = 0; return; }
  if (simTime < nextRear) return;
  nextRear = simTime + (tier.name === 'high' ? 1/32 : 1/18);
  rearCam.position.set(0,1.16,1.38).applyMatrix4(carObj.matrixWorld);
  rearCam.quaternion.copy(carObj.quaternion).multiply(rearRotation);
  W.sky.position.copy(rearCam.position);
  U.uRear.value = true;
  renderer.setRenderTarget(rtRear); renderer.clear(); renderer.render(world, rearCam);
  U.uRear.value = false;
}

// A short shutter on the shifting hand. Project both cabin-space points
// through the current camera so vibration and camera cuts add no streaks.
const lastPalm = new THREE.Vector3(), palm = new THREE.Vector3();
function handMotion(dt) {
  const { uPalm, uTravel } = post.uniforms;
  const hand = cockpit.hands[1].h;
  palm.set(0.019, -0.012, 0.039).applyMatrix4(hand.matrix);
  uTravel.value.set(0,0);
  if (shift.reach > 0 && dt > 0) {
    const eye = uPalm.value.copy(palm).applyMatrix4(carObj.matrixWorld).applyMatrix4(camIn.matrixWorldInverse);
    const now = tmpV.copy(eye).applyMatrix4(camIn.projectionMatrix);
    const before = lastPalm.applyMatrix4(carObj.matrixWorld).project(camIn);
    uTravel.value.set(now.x-before.x,now.y-before.y).multiplyScalar(0.5/(200*dt)).clampLength(0,0.011);
  }
  lastPalm.copy(palm);
}

// ---------- loop ----------
let gamepads = () => navigator.getGamepads?.() || [];
function frame() {
  if (!running) return;
  requestAnimationFrame(frame);
  // Some embedded players don't have Gamepad permission. Keep keyboard
  // and touch working even if the browser throws on the first poll.
  let pads;
  try { pads = gamepads(); }
  catch { gamepads = () => []; pads = []; }
  ui.pollMenuPad(pads);
  const now = performance.now(), dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
  if (!ui.active) {
    // Park the GPU while the menu is visible. A resize clears the drawing
    // buffer, so rebuild the paused backdrop without advancing the scene.
    if (resized && document.getElementById('title').hidden) render(0);
    return;
  }
  fps += (1 / Math.max(dt, 1e-3) - fps) * 0.05;
  simTime += dt; U.uTime.value = simTime; post.uniforms.uTime.value = simTime;
  // adaptive quality: step the tier down if we can't hold ~28 fps
  if (!forced && frames > 120) { slowT = fps < 28 ? slowT + dt : 0; if (slowT > 3 && tier.dpr > 0.6) { tier = { ...tier, dpr: tier.dpr * 0.8, refl: Math.max(0.25, tier.refl * 0.85) }; slowT = 0; resize(); } }

  if (!frozen) {
    acc += dt;
    // Fractional frame timestamps can round just below a tick boundary.
    // Keep a key release on the same physics tick at 60 and 120 Hz.
    while (acc + 1e-9 >= DT) {
      acc -= DT;
      session.step(pads);
      if (!ui.active) { acc = 0; break; }
    }
  }
  session.update();
  render(dt);
}

function render(dt) {
  resized = false;
  poseCar(); poseCamera(simTime, dt);
  W.updateVisibility(camOut.position);
  const site = at(car.s);
  U.uOpen.value += (site.open - U.uOpen.value) * Math.min(1, dt * 1.5);
  U.uWorldToCar.value.copy(carObj.matrixWorld).invert();
  U.uCabinDir.value.set(0, 0.55, -0.83).applyQuaternion(carObj.quaternion);
  U.uHeadPos.value.set(0, 0.68, -2.35).applyMatrix4(carObj.matrixWorld);
  U.uHeadDir.value.set(0, -0.07, -1).normalize().applyQuaternion(carObj.quaternion);
  cockpit.glassMat.uniforms.uSpeed.value = Math.abs(car.u);
  W.sky.position.copy(camOut.position);
  rain.update(dt, car);
  cockpit.glassMat.uniforms.uWT.value = rain.wt;
  cockpit.update(dt, car, rain, simTime, shift, camIn);
  if (contacts) handMotion(dt);

  renderer.info.reset();
  // pass 1: planar reflection (no road, no car)
  updateMirror();
  for (const m of W.road) m.visible = false; cockpit.exterior.visible = false;
  W.sky.position.copy(mirrorCam.position); U.tRefl.value = null; U.uRear.value = true;
  renderer.setRenderTarget(rtRefl); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(world, mirrorCam);
  U.uRear.value = false;
  for (const m of W.road) m.visible = true;
  renderRear();
  cockpit.exterior.visible = true;
  W.sky.position.copy(camOut.position);
  U.tRefl.value = rtRefl.texture;
  // pass 2: outside world + hood + wipers
  renderer.setRenderTarget(rtOut); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(world, camOut);
  // pass 3: windshield drop map
  rain.render(renderer);
  // pass 4: cockpit + refracting glass over the outside image
  renderer.setRenderTarget(rtScene); renderer.setClearColor(0x000000, 1); renderer.clear();
  renderer.render(blitScene, orth); renderer.clearDepth(); renderer.render(cabin, camIn);
  // post
  const sp = Math.abs(car.u);
  post.uniforms.tScene.value = rtScene.texture;
  post.uniforms.uDepth.value.set(camIn.near,camIn.far,camIn.projectionMatrix.elements[5]);
  const smooth = 1 - Math.exp(-dt*6.3);
  post.uniforms.uBlur.value += (Math.min(1, Math.max(0, (sp - 14) / 30)) * 0.55 + (car.boosting ? 0.4 : 0) - post.uniforms.uBlur.value) * smooth;
  post.uniforms.uBoost.value += ((car.boosting ? 1 : 0) - post.uniforms.uBoost.value) * smooth;
  post.uniforms.uExposure.value = 1.0 + (1 - U.uOpen.value) * 0.35;
  renderer.setRenderTarget(null); renderer.clear(); renderer.render(postScene, orth);
  if (ui.active) audio.update(car, rain);
  frames++;
}
loading(91, 'Warming up graphics');
await paint();
render(0);
loading(100, 'Stage ready');
await new Promise(resolve => setTimeout(resolve, Math.max(100, 950 - (performance.now() - boot))));
session.home();
requestAnimationFrame(frame);
document.body.classList.add('ready');

// ---------- debug / capture hooks ----------
function cornerS(minR = 25, maxR = 60) {
  let best = 0, bk = 0;
  for (let s = 0; s < LEN; s++) { const k = Math.abs(T.k[s]); if (1 / k > minR && 1 / k < maxR && k > bk) { bk = k; best = s; } }
  return best;
}
window.OVERCAST = {
  get frames() { return frames; },
  hideTitle() { session.capture(); },
  setS(s, o = {}) {
    session.capture();
    if (o.auto !== undefined) session.auto = o.auto;
    session.resetVehicle(s, o.d ?? 0, o.speed ?? 0);
  },
  setDrift(o = {}) {
    const s = o.s ?? cornerS(), k = T.k[s], sg = Math.sign(k);
    session.capture();
    session.resetVehicle(s - (o.back ?? 6), sg * 0.6, o.speed ?? 19);
    car.h += sg * (o.angle ?? 0.42); car.w = -sg * 7.5; car.r = sg * 0.55; car.steer = -sg * (o.counter ?? 0.3); car.gear = 3; car.rpm = 6400;
    shift.reset(car.gear);
    car.boost = o.boost ?? 0.85; car.drift = 1; car.slip = Math.atan2(car.w, car.u); car.ay = sg * 6; car.roll = sg * 0.05;
    session.auto = false; session.autoBlend = 0; frozen = o.freeze ?? true; return s;
  },
  setWiper(p) { rain.setPhase(p); },
  freeze(f = true) { frozen = f; },
  auto(a = true) { session.capture(); session.auto = a; },
  stats() {
    const { render } = renderer.info;
    return {
      camera: shoulderView() ? 'shoulder' : 'driver', fov: +camOut.fov.toFixed(2),
      resolution: [canvas.width, canvas.height], samples: rtScene.samples, contacts,
      exposure: +post.uniforms.uExposure.value.toFixed(3), time: +simTime.toFixed(3),
      audio: audio.ctx?.state || 'off', sound: audio.status, muted: audio.muted, audioEvents: { ...audio.counts },
      turbo: +car.turbo.toFixed(2), scrub: +car.scrub.toFixed(2), frontSplit: +car.frontSplit.toFixed(2),
      s: Math.round(car.s), kmh: Math.round(car.u * 3.6), gear: car.gear, rpm: Math.round(car.rpm),
      reach: shift.reach, lever: shift.pull,
      boost: +car.boost.toFixed(2), drops: rain.n, auto: session.auto, fps: Math.round(fps),
      screen: ui.screen, elapsed: trial.elapsed, distance: trial.distance, recoveries: trial.recoveries,
      best: trial.best?.at(-1) ?? null, splits: trial.splits.slice(), wiper: rain.wt,
      calls: render.calls, tris: render.triangles, tier: tier.name,
      trees: W.stats.trees, overhangs: W.stats.overhangs, treeTris: W.stats.treeTris, terrainTris: W.stats.terrainTris,
    };
  },
  car, T,
};
