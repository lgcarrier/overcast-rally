# Rally handling, hands and sound

Follow-up to the [visual review](visual-review.md). The four rain-stage reference frames guided the silhouette, wrist angle and grip in both cameras.

## Driving model

The [Vermont SportsCar WRX STI VT22r](https://vtcar.com/cars/vt21r/) informed the turbo flat-four, 330 hp and 400 lb-ft targets, six sequential ratios and variable centre coupling. This game tune uses a 1,300 kg chassis, a nominal 41% front torque share and a 246 kW cap at full turbo pressure. Gearing, inertia, tyre curves, boost response and steering assistance were set for this wet stage. There is no vehicle telemetry calibration. The original drift bonus can temporarily exceed the engine target.

The 120 Hz solver samples four tyre positions and combines the forces at each axle. Grip falls in standing water and on loose shoulders. The handbrake relieves rear drive, so short pulls can turn the car into a bend. A brief steering handover preserves the current line while the player takes immediate control of the pedals.

| Same stage and start state | Previous | Rally tune |
| --- | ---: | ---: |
| 0 to 100 km/h from 40 m on stage, no bonus | 5.38 s | 3.73 s |
| Brake from 100 km/h to below 0.1 m/s | 43.45 m | 39.40 m |
| Speed lost in two seconds coasting from 90 km/h | 3.42 km/h | 10.38 km/h |
| Extra lateral travel after one second, 100 ms right-arrow tap at 108 km/h | 0.912 m | 0.229 m |
| Two full automatic laps, including standing start | 166.74 s | 163.99 s |
| Largest absolute displacement from centreline on those laps | 3.32 m | 2.67 m |

The baseline was rerun with a local copy of the previous input and physics modules. Each automatic run uses its matching controller. The new automatic run used all six forward gears with zero wall contacts. A separate key simulation made binary decisions at 10 Hz and completed a lap in 97.38 seconds. In a matched corner entry, a 200 ms handbrake pull increased peak sideslip from 0.048 to 0.194 radians, then the car recovered to less than 0.03 radians. No human lap time was measured.

## Hands and cameras

Each driver's glove has a continuous palm, four bent fingers and a thumb that wraps around the inner rim. The wrist deforms toward the solved elbow. The mesh test checks paired edges, triangle orientation and fixed contact vertices in three poses.

Reviewing both normal and forced poses exposed a difference between hand and wheel rotation near full lock. The gloves now turn with the rim. Visible travel eases past 0.5 radians and approaches 0.8 radians per side. This choice preserves arm reach and instrument visibility without limiting the steering angle of the tyres. Speed and gear remained readable in the checked views. At full left lock, the glove and spoke can cover a few shift lamps and the end of the boost bar in the shoulder view.

## Sound

Fourteen original Sound generations supplied the 26 edited cues. They evoke a rally cabin and were not recorded in the reference car. The local mono bank uses 16-bit PCM at 32 kHz. Web Audio decodes it once at the device rate, crossfades engine layers by RPM and load, and places tyre, glass, impact and rain sources in stereo. Valve release, gear cuts and road transitions follow the car. The wiper pan follows the timing shared with the windshield shader.

- Listened to the previous mix, each source, the integrated driving mix and the exported gameplay clip. Reduced the prominence of wiper strokes, standing water and gear engagement after the first pass.
- A nine-second stereo tap at 48 kHz on the automatic start measured −6.08 dBFS peak and −22.06 dBFS RMS, with zero clipped samples. M faded to silence and restored the mix. This measurement covers the tested passage.
- One diagnostic run showed an isolated repeated AudioWorklet timestamp. Successive PCM blocks were distinct and the clock realigned on the next block. The test now records a separate sequence number for every block and reports clock anomalies independently.
- Scripted starts on specific surfaces exercised all 26 cues, including braking, the hydraulic lever, skidding, turbo release, gravel, a barrier impact and the timber bridge. With either bank file forced to return HTTP 404, the car still accelerated and the sound state reported unavailable.

## Runtime and reproduction

Chrome 159, Apple M1 Max, High at 1536 × 800, shoulder view and active sound. After four seconds of warmup, 20 seconds of animation callbacks averaged 60.0 fps. Median, p95 and p99 intervals were 16.7, 17.1 and 17.6 ms. This measures browser callback timing on this machine. It does not establish a target for other devices.

A full 2,048 m browser lap followed keyboard takeover, braking, reset, camera changes and return to autopilot. A separate 390 × 844 emulation used touch input to take over. The gamepad test used synthetic axes and buttons. Physical phones and controllers were not tested. The 16.5-second preview starts at 1,430 m using the inspection hook, then uses the automatic driver and switches cameras before the bridge. It is separate from the lap and frame-time runs.

Use Node 22.15+ or a current Node 24+ for the glove check. Use [the local server and Chrome setup](visual-review.md#reproduce) for browser checks. Output files live under the ignored output/playwright directory.

```sh
node tools/glove-check.mjs
node tools/handling-check.mjs
node tools/sim.mjs
node tools/stage_check.mjs
node tools/visual-review.mjs output/playwright/gloves-final shots
LAP=1 node tools/visual-review.mjs output/playwright/rally controls
W=390 H=844 node tools/visual-review.mjs output/playwright/rally-touch controls auto
AUDIO=1 node tools/visual-review.mjs output/playwright/rally bench high
node tools/audio-check.mjs output/playwright/mix-final
```
