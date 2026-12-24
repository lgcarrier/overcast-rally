# OVERCAST — forest rally in the rain

Drive a 2.048 km loop of wet asphalt and timber through dense conifers. The car starts on autopilot. Steer, brake or accelerate to take the wheel. The game uses WebGL 2 and Three.js r169.

The v2 textures start from AI-generated photographic source plates (`tools/src_tex/`) that `tools/bake_v2.py` makes seamless and bakes into albedo, normal and roughness maps plus an RGBA foliage atlas. The local sound bank in `assets/audio/` adds 2.6 MB of PCM audio and a cue index.

## Run locally

No build step. Static ES modules with Three.js vendored in `vendor/`.

```bash
cd overcast-rally
python3 -m http.server 8777 --bind 127.0.0.1
# open http://127.0.0.1:8777/
```

Wide displays open over the driver's shoulder. Narrow displays open at the driver's eye. Press **C** to switch, or start with `?camera=driver` or `?camera=shoulder`.

The default quality adapts the render resolution to frame rate. Pin the quality with `?q=high`, `?q=mid` or `?q=low`. On High, `?q=high&contacts=off` disables cabin contact shadows and the shifting hand's motion blur for comparison.

## Controls

| Action | Keyboard (QWERTY / AZERTY) | Gamepad | Touch |
|---|---|---|---|
| Throttle | W / Z, ↑ | RT | GAS |
| Brake / reverse | S, ↓ | LT | BRAKE |
| Steer | A D / Q D, ← → | Left stick | Steer pad |
| Handbrake (drift) | Space | A / Cross | HB |
| Boost (earned on drift exit) | Shift | B / Circle, RB | BOOST |
| Autopilot on/off | Enter | Start / Menu | — |
| Reset to road | R | — | — |
| Camera (driver’s eye / shoulder) | C | — | — |
| Mute | M | — | — |

Any driving input during the showcase hands the car over to you. Press Enter to give it back to the autopilot. Click or tap the screen to unlock sound without taking over. Press M to mute or resume. If a gamepad alone leaves audio suspended, click once in the page.

The transmission shifts automatically. Hold the brake briefly after stopping to reverse.

### Driving the wet stage

- **Launch.** Take control and press R for a standing start. Hold the handbrake and throttle together to build turbo pressure, then release the handbrake.
- **Carry speed.** Brake in a straight line, ease off as you turn, then feed in power as you unwind the wheel. Each tyre shares its grip between braking, acceleration and turning. If the car runs wide, lift a little before adding steering.
- **Rotate the car.** Try a quarter-second handbrake tap as you turn into a tight bend. Release it, briefly steer into the slide and get back on the throttle. The steering helps catch a loose rear end. An early correction lets you exit faster.
- **Earn boost.** Straighten out to collect the charge from a controlled slide. Spinning, hitting a barrier or slowing to a crawl forfeits the pending charge. Save Shift for the exit straight.

## On stage

- The 120 Hz simulation models a turbocharged flat-four with six short ratios, all-wheel drive and a centre coupling that shifts torque with grip. Each tyre responds to its own load, steering angle, speed and surface. Putting one side on gravel can tug the car under braking. The turbo builds pressure with the accelerator. Drift boost is a separate gameplay bonus.
- The shoulder camera follows the driver's helmet, harness and steering rig. The driver's-eye camera reveals the co-driver's pace notes and a live rearview mirror. Both views share the same animated hands, shifter, hydraulic handbrake, shift lights and digital instruments.
- A 60 Hz simulation moves and merges drops on the windshield. One blade clears the curved glass over a 1.64 second cycle. Each part of the sweep collects new droplets according to the time since the last pass.
- The road shader combines aggregate, tyre wear, repaired cracks, gravel edges, puddles and clipped planar reflections. The reflection plane follows the slope and banking. The timber bridge has its own surface response.
- The mixed forest uses instanced conifers, alders, overhanging branches, ferns and grasses. The roadside trees fade out before their groups leave the visible range. Local canopy cover affects cabin lighting and exposure.
- Seven breaks in the canopy reveal three mountain ridges. The two nearer slopes share spruce silhouettes with the roadside trees. The ridges stay fixed in world space across both cameras, the rearview mirror and reflections. Look for the widest view approaching the bridge at 1,671 m.
- High uses multisampled exterior and cabin buffers and depth-based contact shadows. The final pass applies a filmic curve and directs peripheral motion blur along the car's travel.
- The driver opens the right glove, grips the sequential lever, pulls to shift up or pushes to shift down, then catches the moving rim. The left hand keeps steering. Watch the first two shifts on the opening straight and press **C** to switch views.
- Web Audio mixes 26 cues generated with Sound, edited and looped locally. Engine pitch follows RPM, the turbo responds to load and the wiper follows the visible blade. Wheel slip, road surface, impacts and vehicle speed drive the rest of the cabin mix.

## Debug and visual checks

`window.OVERCAST` exposes `hideTitle()`, `setS(s, {speed, d, auto})`, `setDrift({...})`, `setWiper(phase)`, `freeze()`, `stats()`, `car` and `T`. Use `stats()` to check the active view, FOV, internal resolution, quality, render counts and audio context.

Run `node tools/handling-check.mjs` for acceleration, braking, tyre forces and full laps. Run `node tools/driver-check.mjs` for slide recovery, split grip, launches and spinouts. With the local server running, `node tools/visual-review.mjs output/playwright/drift drift low` compares the same keyboard manoeuvre at simulated 20, 60 and 120 Hz.

Run `node tools/glove-check.mjs` for finger articulation and grip, then `node tools/shift-check.mjs` for gear changes, cancelled reaches and resets. The [cockpit review](docs/cockpit-review.md) covers the animation, camera checks and frame times.

See the [visual review](docs/visual-review.md) for the original rendering pass and the [rally review](docs/rally-review.md) for the subsequent hands, handling and sound checks. Browser review tools require Playwright Core and Chrome. The game itself has no installation step.
