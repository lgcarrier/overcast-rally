# Overcast Rally visual review

December 24, 2026 • Local working tree compared with `b7ec5b3` • Static WebGL 2 game

The four supplied cockpit frames guided the shot. The target was a dark shoulder silhouette, a readable wheel and digital cluster on the lower left, a single wiper, and a wet road carrying the eye into a misty forest. The game uses live geometry and the existing texture sources. No reference frame is used as scenery.

## Reproduce

Serve the repository root with `python3 -m http.server 8777 --bind 127.0.0.1`. For the optional checks install Chrome and `npm install --no-save --no-package-lock playwright-core`. Use a second terminal at the root.

```sh
node tools/visual-review.mjs output/playwright/after shots
node tools/visual-review.mjs output/playwright/after bench
OVC_URL='http://127.0.0.1:8777/?camera=driver' node tools/visual-review.mjs output/playwright/driver bench
W=1920 H=1000 node tools/visual-review.mjs output/playwright/adaptive bench auto
W=1920 H=1000 DPR=2 AUDIO=1 node tools/visual-review.mjs output/playwright/retina bench auto
LAP=1 node tools/visual-review.mjs output/playwright/drive controls
W=390 H=844 node tools/visual-review.mjs output/playwright/phone controls auto
W=1280 H=720 ONLY=ridge node tools/visual-review.mjs output/playwright/low shots low
W=1920 H=1000 node tools/visual-review.mjs output/playwright/motion motion
node tools/sim.mjs
node tools/stage_check.mjs
```

For the original, serve a clean copy of `b7ec5b3` on port 8776. Set `OVC_URL=http://127.0.0.1:8776/` and use the current review tool with `output/playwright/before` for shots and bench. Generated frames and JSON live under the ignored `output/playwright/` directory. Set `CHROME_PATH` for a nonstandard Chrome installation.

## Frame comparison

The shot sequence fixes the vehicle with the game's inspection hooks. It seeds JavaScript randomness with 7837 and advances the renderer by 50 ms per frame. Rain and exposure evolve between frames. Random draw order changes between builds, and audio scheduling after camera input can also change the drops. Compare the same stage positions and settings. Camera placement, light and exposure are part of the changes. These captures cannot establish actual speed, steering response or frame timing.

| Frame | Location | State |
| --- | --- | --- |
| 14 | 70 m | Approach at 21 m/s |
| 28 | 1,838 m | Ridge at 26 m/s |
| 42 | 1,671 m | Bridge approach at 19 m/s |
| 56 | 300 m | Bend at 15 m/s |
| 100 | 70 m | Alternate camera after pressing C |
| 114 | 1,593 m | Forced countersteer at 19 m/s |

The first four captures use each build's opening camera. On the 1536 × 800 viewport the original opens at the driver's eye at 58° vertical FOV and switches to a 66° wide view. The update opens over the shoulder at 43° and switches to 52° at the driver's eye. The alternate frame retains the filename `wide.png` for both builds. Camera poses in metres are defined in `poseCamera` in `src/main.js`.

An independent visual reviewer compared the intermediate frames in `ambient/` with the supplied screenshots. I repeated the sequence in `after/` following these adjustments.

| Observation | Adjustment and result | Remaining gap |
| --- | --- | --- |
| A dense field of bright droplets obscured trunks just behind the wiper | Delayed new beads and reduced refraction in the swept area. The center of the approach stays clearer. | Water optics use the rendered exterior image. |
| White patches spread across the road and the nearest trees looked gray | Introduced broken longitudinal glints, a repaired split and darker tyre paths. Reduced near fog and shaded the closer foliage. Checked the bend, ridge and bridge. | Repeated bough silhouettes still show against the sky. |
| Wheel and header crowded the sightline | Lifted the apparent wheel center and opened the upper edge through camera changes. Replaced an intersecting visor peak with a fitted brow. | Camera framing varies with aspect ratio. |
| Straight thumbs and smooth wrists weakened the grip | Curled the fingers, reshaped the cuff and checked its overlap in both views. | A spoke can briefly obscure the gear at large steering angles. |

## Runtime checks

- Chrome loaded the local static game and rendered the two views. The checked runs logged no page, shader or HTTP errors. No release packaging or deployment was attempted.
- Browser input exercised throttle, steering, braking, reset, camera switching and return to autopilot. From reset the built-in autopilot covered 2,048.55 m and crossed the lap line once. No teleport or freeze commands ran during this test. It was an automated showcase lap, with no human lap time measured.
- The standalone physics simulation ran 4,096 m with zero wall-hit frames. The stage check located the tightest bend at 1,599 m and the bridge between 1,676 and 1,712 m. The continuous stage has no dedicated pause, failure or finish screen.
- Chrome touch emulation at 390 × 844 used Mid and the driver's eye. Gas took control. The additional keyboard checks also passed. The Low preset was checked at 1280 × 720 with a 1088 × 612 internal buffer. Physical phones and gamepads remain untested.
- The run with audio enabled created a Web Audio context. Chrome output was muted. No listening or mix analysis was performed.

## Frame delivery

Headless Chrome 159.0.8154.113, Metal via ANGLE on Apple M1 Max. Each real-time run used the autopilot from startup with a 4 s warmup and 20 s of browser animation-frame samples, roughly 188–703 m. The interval statistics exclude the partial first sample. The first four runs left the audio context off. No capture readbacks ran during timing.

| View | Mode | Internal pixels | Samples | FPS | p50 / p95 / p99 in ms | Above 33.33 ms |
| --- | --- | --- | ---: | ---: | --- | ---: |
| Original driver | Fixed High | 1536 × 800 | 1,200 | 60.0 | 16.7 / 17.4 / 17.8 | 0 |
| Shoulder | Fixed High | 1536 × 800 | 1,199 | 60.0 | 16.7 / 17.6 / 19.1 | 0 |
| Driver, live mirror | Fixed High | 1536 × 800 | 1,200 | 60.0 | 16.7 / 17.9 / 19.3 | 0 |
| Shoulder | Adaptive High | 1920 × 1000 | 1,200 | 60.0 | 16.7 / 17.8 / 18.4 | 0 |
| Shoulder, audio running | Adaptive High | 2880 × 1500 | 1,199 | 60.0 | 16.7 / 19.7 / 20.5 | 0 |

The last run emulated DPR 2 at 1920 × 1000, capped by the High render scale of 1.5. Other runs used DPR 1. Neither adaptive run reduced the starting resolution. The original and revised views reached the same approximate 60 Hz ceiling, with a slightly longer tail of slow frames in the revised views. These intervals measure browser frame delivery. They do not isolate GPU time, memory usage, or the cost of any one feature.

The eight-second clip is a separate, silent gameplay capture of the autopilot from 70 to 312 m, with one readback per 1/30 s of simulated time. Inspection of sampled frames shows the wiper clearing and returning, gear changes, the hands following steering input and the reflections moving through two bends. To encode the local capture with FFmpeg, run the following command.

```sh
ffmpeg -framerate 30 -i output/playwright/motion/%04d.jpg -an -c:v libx264 -preset medium -pix_fmt yuv420p -crf 16 -movflags +faststart output/playwright/overcast-rally.mp4
```
