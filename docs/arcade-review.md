# Pine Ridge arcade review

Local changes tested against the baseline at `fe6e81d`. The game remains a static WebGL 2 application. Run `python3 tools/serve.py` from the project root. This server raises the connection backlog because the default Python 3.9 server intermittently reset parallel requests for modules on a cold load.

## Player loop

The loader tracks texture completion and scene preparation, renders a warmup frame and then opens the menu. The title art and rain sit above the parked renderer. Start stage gives the player a three-second countdown and a single timed loop. Free drive retains the automatic showcase and keyboard takeover.

The trial clock and drivetrain share a 120 Hz tick. Three split gates sit 512 m apart. The fourth sector ends at the start gantry. Progress uses signed odometer increments so driving backward through the finish or returning to the road cannot award extra distance. Manual and automatic recovery both add two seconds and preserve the boost balance. The best run's cumulative times are stored in this browser. An unavailable storage API leaves the best in memory for the session.

Hold W through the countdown and the race to accelerate and maintain speed. Release it to coast, then use S to brake. Automatic shifts and pedal demand appear beside the speedometer. The first arcade tune applied an automatic corner speed limit that took throttle away for 39.81 seconds in an 89.59-second lap with W held. The current assist supplies extra lateral grip in bends and reduces outward steering at the edge. The engine eases off near the same top speed on every stretch of road. Only the player operates the pedals during manual driving.

While paused, vehicle, steering, shift motion, rain and scoring stop. Driving sound fades out. Menu clicks remain available. A held accelerator stays engaged across a manual pause only if the driver keeps the key held. Blur and hidden tabs clear all input and pause the game.

## Checks

| Test | Observation |
| --- | --- |
| `node tools/arcade-check.mjs` | At 28 m/s, holding right for 500 ms and releasing while accelerating gave 1.45 m peak displacement over two seconds, down from 7.98 m on the raw chassis. Scripted laps at 2, 4 and 6 steering decisions per second finished in 64.17, 64.08 and 64.02 seconds. After the first 6 seconds, speed stayed between 117.5 and 120.1 km/h with full pedal and zero braking. Throttle alone needed 9 rescues and missed bronze at 95.63 seconds. |
| `node tools/stage-check.mjs` | Chrome, 960 × 540, Low, 50 ms stepped frame clock. A keyboard driver holding W and choosing steering keys at 4 Hz finished in 1:04.083 with no resets and 1.98 m maximum sampled offset. All four sectors registered. The personal best survived reload. The extracted web archive passed the same test at a nested URL. |
| Interruptions | Paused during countdown and driving, opened settings, changed camera, resumed with W held and released, tested manual and automatic recovery, blur, restart, reversing across the seam and returning to the menu. An intentional missed turn returned the car at 36 km/h in the next sample. |
| Presentation | Reviewed desktop, tablet, portrait phone and short landscape frames. Centered the road for the time trial, kept the shoulder view available with C, added countdown control hints, prevented a two-line menu label at 960 × 540 and moved the tablet artwork clear of the selected button. The phone check used touch emulation at 390 × 844. |
| Motion | Recorded the first 432 m at 1440 × 810 using real-time browser input with automated steering. Held W, coasted, braked with S and accelerated back to 118 km/h. The full timed lap used a separate stepped clock. |
| `node tools/audio-check.mjs` | Captured and listened to the driving mix and a separate countdown recording. A 48 kHz rerun measured −7.12 dBFS peak during nine seconds of free drive. No clipping or missing blocks. Mute and pause both reached silence, then restored sound. An earlier capture showed a 256-sample clock jump after the first block. The rerun passed with one isolated timestamp correction and distinct audio blocks. |
| Regression | The original handling, driver, glove and shift checks passed. The unassisted capture-mode drift trace matched at 20, 60 and 120 Hz. |

The medal targets of 1:05, 1:15 and 1:30 reflect the faster runs with continuous throttle. Existing best times remain stored. Human difficulty on this tune, physical phones and physical gamepads remain untested.

## Matched graphics sample

Chrome 159, Apple M1 Max, 1536 × 800 drawing buffer, DPR 1, High, 4× MSAA, seed 7837. The automatic driver followed the same opening route with no HUD or audio. Each run collected 1,200 browser callback intervals after a four-second warmup.

| Build | Average fps | Median | p95 | p99 | Above 33.33 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Baseline | 60.04 | 16.7 ms | 17.4 ms | 17.7 ms | 0 |
| With timing gates | 60.00 | 16.7 ms | 17.5 ms | 17.9 ms | 0 |

Reproduce with `node tools/visual-review.mjs output/playwright/bench bench high`. This sample measures browser frame delivery on one machine. It does not measure GPU time or guarantee a frame rate on other devices.

## Static web package

The archive includes the game, its local assets, the [Overcast Rally noncommercial license](../LICENSE), the Three.js license and the Barlow font license. Serve the extracted directory over HTTP or HTTPS. From the project root run

```sh
mkdir -p output/playwright/release
zip -q -X -r output/playwright/release/Overcast-Rally.zip index.html style.css LICENSE src assets vendor -x '*.DS_Store'
unzip -tq output/playwright/release/Overcast-Rally.zip
```

## Title artwork

The built-in image generation tool created the background, encoded locally as `assets/pine-ridge.webp` at quality 94. The wordmark is a separate vector drawing. The route inset comes directly from the stage samples. Barlow and Barlow Semi Condensed come from Fontsource 6.0.2 under the bundled SIL Open Font License.

### Image prompt

> Use case: photorealistic-natural. Create a wide 16:9, 2048x1152 edge-to-edge cinematic sports photograph for the title screen of an original premium forest rally racing game. Only the scene, absolutely NO typography or UI overlaid. Extremely atmospheric, visceral, photoreal motion, the iconic establishing photograph of the race.
> Composition is essential: the ENTIRE racing car sits in the RIGHT HALF, centered about x=72%, y=55%, occupying about 48% of the frame width. Leave left 42% dark quiet negative space of distant rain-shadowed black-green fir trees and dark tarmac. View from close to the road surface in front of the car. Dramatic front three-quarter view of one fast aggressive and beautifully detailed late-1990s wide-bodied 2-door rally car with a hood scoop, large boxy rear wing, gold racing wheels, lowered wide stance, chunky flared arches, black mesh grille, roll cage, low warm golden headlights and a pod of four bright round rally lamps. The car is racing towards us sliding from the right towards lower left, with its front facing slightly towards the left edge, side visible on right. Its striking race livery is pearl ivory with bold diagonal vermilion-orange and graphite racing stripes, racing number "07" in black on the door. Authentic light mud splatter, intricate mechanical details, water beading and wet reflections on bodywork. No automaker badges, no readable brands, no other cars, no spectators.
> It hurtles around a bend in a wet unmarked asphalt mountain road through a dense evergreen forest in the rain. Rooster tail of silver mist and splashing spray lifts off the wheels and fills the far right edge. In the background above it are luminous misty layered alpine crags with low clouds drifting among pine treetops under a cold pale silver overcast sky. Road in foreground has rich wet black texture and long dramatic golden headlight reflections in puddles. Fine streaks of rain catching backlight. Panning shot, gentle directional motion blur in trees and wheels but car body and headlights in exquisite sharp focus. Cool desaturated deep petrol, silver and dark evergreen cinematic film grade, punchy whites with intense pops of hot orange, strong chiaroscuro. No border, no vignette frame, no lettering outside the car, no watermarks.
