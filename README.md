# Overcast Rally

Race the 2.048 km Pine Ridge loop on wet asphalt and timber. The game uses WebGL 2 and Three.js r169. Choose **Start stage** to race the clock or **Free drive** to watch the showcase driver and take the wheel at any time.

[Play Overcast Rally](https://overcast-rally.aidaredevils.chatgpt.site/) · [Full reproduction prompt and reference build](docs/reproduction-prompt.md)

**Noncommercial use only.** Commercial use of the game, code or assets requires prior written permission from Louis-Guillaume Carrier-Bédard. See the [license in French and English](LICENSE) for the full terms and third-party exclusions.

The v2 textures start from AI-generated photographic source plates (`tools/src_tex/`) that `tools/bake_v2.py` makes seamless and bakes into albedo, normal and roughness maps plus an RGBA foliage atlas. The local sound bank in `assets/audio/` adds 2.6 MB of PCM audio and a cue index.

## Run locally

No build step. Static ES modules with Three.js vendored in `vendor/`.

```bash
cd overcast-rally
python3 tools/serve.py
# open http://127.0.0.1:8777/
```

For static hosting, serve `index.html`, `style.css`, `LICENSE`, `assets/`, `src/` and `vendor/` together over HTTP or HTTPS. The game loads all fonts, textures, audio and scripts locally.

Time trials open at the driver's eye. Free drive starts over the driver's shoulder on wide displays. Press **C** to switch, or start with `?camera=driver` or `?camera=shoulder`. Your selection overrides the defaults for this session.

The default quality adapts the render resolution to frame rate. Pin the quality with `?q=high`, `?q=mid` or `?q=low`. On High, `?q=high&contacts=off` disables cabin contact shadows and the shifting hand's motion blur for comparison.

## Controls

Use **↑ / ↓** and **Enter** in menus, or click or tap an option. **Esc** goes back. Press **F** for full screen where available. With a gamepad use the D-pad, A to select and B to go back.

| Action | Keyboard (QWERTY / AZERTY) | Gamepad | Touch |
|---|---|---|---|
| Accelerate and maintain speed (hold) | W / Z, ↑ | RT | GAS |
| Brake / reverse | S, ↓ | LT | BRAKE |
| Steer | A D / Q D, ← → | Left stick | Steer pad |
| Handbrake (drift) | Space | A / Cross | HB |
| Boost (earned on drift exit) | Shift | B / Circle, RB | BOOST |
| Pause / resume | Esc or P | Start / Menu | Pause icon, then Resume |
| Autopilot on/off in free drive | Enter | — | — |
| Reset to road | R | — | — |
| Camera (driver’s eye / shoulder) | C | Settings | Settings |
| Mute | M | Settings | Speaker or Settings |

Any driving input during free drive hands the car over to you. Enter gives it back to the autopilot. If a gamepad alone leaves audio suspended, click once in the page. Leaving the window automatically pauses the game.

**Keep W or ↑ held** to accelerate and maintain about 118 km/h on asphalt. Steer while holding the accelerator, including through bends. Release it to coast. Use **S or ↓** to brake and keep holding after stopping to reverse. Press W again to return to forward drive.

The indicator above the speedometer shows **GAS 100%** at full pedal, **COAST** when you lift off and **BRAKE** when you slow the car with the brake. **AUTO** marks the current gear. The transmission shifts on its own and normally stays in fifth at cruising speed.

### Time trial

- **Launch.** Hold W or ↑ from the three-second countdown through the race. The clock starts at GO. Aim for gold in 1:05, silver in 1:15 or bronze in 1:30.
- **Steer.** Tap a direction to adjust your line and release it to settle the car. Hold for longer bends. Steering assistance reduces outward input near gravel and adds lateral grip in tight turns. You control both pedals. The turn arrows preview bends and can be disabled in Settings.
- **Recover.** Press R to reset at your current position on the route. If you run far off the road or stay on the verge too long, the car returns automatically at a rolling start. Both cost two seconds in a time trial.
- **Compare splits.** Pass the three numbered gates and cross the finish line. Four sector times and recovery penalties appear in the results. Future splits show the difference against your best run, saved locally in this browser when storage is available.
- **Rotate the car.** Tap the handbrake on turn-in. At speed the car releases the handbrake after one short pull even if you hold Space.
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

`window.OVERCAST` exposes `hideTitle()`, `setS(s, {speed, d, auto})`, `setDrift({...})`, `setWiper(phase)`, `freeze()`, `stats()`, `car` and `T`. The positioning hooks and `hideTitle()` enter an unscored capture mode without the HUD or arcade assists. Use `stats()` to check the active screen, timer, splits, camera, resolution, quality and audio.

Run `node tools/arcade-check.mjs` for throttle continuity, coasting, braking, shifts, steering, recovery and simulated lap times. With the local server running, `node tools/stage-check.mjs` tests the menus, pedal indicators, pause, manual and automatic recovery, reverse, a full timed keyboard lap and best-time persistence. See the [arcade review](docs/arcade-review.md) for measurements, artwork and packaging.

Run `node tools/handling-check.mjs` for acceleration, braking, tyre forces and full laps. Run `node tools/driver-check.mjs` for slide recovery, split grip, launches and spinouts. With the local server running, `node tools/visual-review.mjs output/playwright/drift drift low` compares the same keyboard manoeuvre at simulated 20, 60 and 120 Hz.

Run `node tools/glove-check.mjs` for finger articulation and grip, then `node tools/shift-check.mjs` for gear changes, cancelled reaches and resets. The [cockpit review](docs/cockpit-review.md) covers the animation, camera checks and frame times.

See the [visual review](docs/visual-review.md) for the original rendering pass and the [rally review](docs/rally-review.md) for the subsequent hands, handling and sound checks. Browser review tools require Playwright Core and Chrome. The game itself has no installation step.
