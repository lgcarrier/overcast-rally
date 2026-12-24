# OVERCAST — forest rally in the rain

A hyper-realistic, cockpit-only forest rally stage that runs in the browser on WebGL 2 (Three.js r169). You drive one closed 2 km loop of wet asphalt through dense conifers in steady rain. It starts as an autopilot showcase and hands control to you the moment you touch the controls.

All code and assets are original. The textures are baked procedurally by `tools/bake_textures.py`, and every sound is synthesized at runtime with Web Audio.

## Run locally

No build step. Static ES modules with Three.js vendored in `vendor/`.

```bash
cd overcast-rally
python3 -m http.server 8000
# open http://localhost:8000
```

Quality tiers: `?q=high`, `?q=mid`, `?q=low`. The default is picked from the device, and the pixel ratio adapts to the frame rate.

## Controls

| Action | Keyboard (QWERTY / AZERTY) | Gamepad | Touch |
|---|---|---|---|
| Throttle | W / Z, ↑ | RT | GAS |
| Brake / reverse | S, ↓ | LT | BRAKE |
| Steer | A D / Q D, ← → | Left stick | Steer pad |
| Handbrake (drift) | Space | A / Cross | HB |
| Boost (charges while drifting) | Shift | B / Circle, RB | BOOST |
| Autopilot on/off | Enter | Start / Menu | — |
| Reset to road | R | — | — |
| Camera (driver eye / wide) | C | — | — |
| Mute | M | — | — |

Any driving input during the showcase hands the car over to you. Press Enter to give it back to the autopilot.

## Tech highlights

- **Physics at a fixed 120 Hz**: a bicycle model with Pacejka-style tyre curves, a friction ellipse, longitudinal and lateral load transfer, a 38/62 AWD split, a 6-speed box, a handbrake that breaks rear grip, and a boost that charges while you hold a drift.
- **Autopilot**: a Stanley-style path controller that follows a racing line, with speed taken from a curvature/visibility envelope and handbrake flicks for the hairpins.
- **Cockpit, all in 3D (no 2D HUD)**:
  - roll cage, dash, binnacle and a canvas-textured tacho with an LED gear digit and speed readout;
  - 10 shift lights and a 12-LED boost bar;
  - an animated steering wheel with gloved hands that slide on the rim;
  - shifter, handbrake, and a co-driver holding pace notes.
- **Windshield rain**:
  - a CPU drop simulation (births, sliding, trails, merging, spray bursts) rendered into a drop map;
  - the glass shader refracts the outside view through each drop;
  - twin wipers on a ~1.6 s cycle, with the cleared arcs computed analytically per pixel. Each point fades back from clean to hazy according to the time since a blade last passed it.
- **Wet asphalt**: planar reflection from an oblique-clipped mirror camera, procedural puddles shared between the CPU and the GLSL, rain ripples, and roughness-driven reflection blur.
- **Forest**: thousands of instanced conifers with near and far LOD, chunked at 128 m for frustum culling, plus ferns, grass, mossy boulders, logs, marker posts with retro-reflectors, corner chevrons and a timber bridge over a creek. Canopy openness along the stage drives the exposure.
- **Post-processing**: HalfFloat MSAA targets, radial speed blur that masks out the cabin, a filmic tone curve, a grade, vignette and grain.
- **Spatialized procedural audio**: HRTF panners in the cabin for the engine (boxer wobble, turbo whine, wastegate flutter, exhaust pops), rain on the roof and glass, tyre hiss, wind, gravel pings, rattles, and the wiper squeak and thump.
- **Robustness**: recovers from `webglcontextlost` and degrades through the quality tiers.

## Debug hooks

`window.OVERCAST` exposes `hideTitle()`, `setS(s, {speed, d, auto})`, `setDrift({...})`, `setWiper(phase)`, `freeze()`, `stats()`, `car` and `T` (the track tables).

## Layout

```
index.html, style.css
src/   main.js · stage.js · physics.js · world.js · cockpit.js · rain.js · shaders.js · audio.js · input.js
assets/  procedurally baked textures (≈1.3 MB)
tools/   texture baker, physics sims, headless screenshot harness
vendor/  three.module.min.js (r169, MIT)
```
