# Cockpit and gear changes

The sequential stick makes the driver's full movement visible from both cameras. The right shoulder comes forward, the fingers clear the wheel, then the glove closes around the grip. The shifter springs back before the driver reaches for the moving wheel. Helmet pitch follows the torque change. Press **C** to compare the shoulder and driver's-eye views.

## Timing and contact

Every six physics ticks the animation can look 32 ticks ahead on private copies of the car and automatic driver. For player input it assumes steady pedals and steering. A prediction starts the reach. A confirmed gear change and a closed grip start the lever stroke. Lifting early can cancel a reach. A sudden change of pedal can put the gear display briefly ahead of the hand.

In `OVERCAST.stats()`, `reach` runs from 0 at the wheel to 1 at the lever. Positive `lever` values indicate a pull and negative values indicate a push, with a small rebound at the end of each stroke.

The stage test observed seven upshifts and four downshifts. Each stroke had a closed grip, and both the car and automatic driver finished in the same state as an independent run without animation. Separate cases covered a cancelled reach, reverse, first gear and reset. The glove test checks mesh integrity as the fingers open, wrist flex at the rim and an exact return to the starting grip.

## Camera and performance checks

The browser completed a 2,048 m automatic lap after keyboard takeover, braking, reset and camera switches. A 390 × 844 touch emulation exposed a cropped shifting hand. The driver's-eye camera now sits farther back on narrow screens. The lever can obscure a few console switches from that angle. Speed and gear remained legible in the sampled shifts. No physical phone was tested.

High, 1536 × 800, 4× MSAA, shoulder view, sound off, Chrome 159 on Apple M1 Max. Each run used four seconds of warmup and 20 seconds of automatic driving. Times measure browser animation callbacks. Other work on the driving model was in progress during these runs, so small timing differences cannot be attributed to the cockpit alone.

| Run | Average fps | Median | p95 | p99 |
| --- | ---: | ---: | ---: | ---: |
| Before | 60.0 | 16.7 ms | 18.1 ms | 20.0 ms |
| Updated cabin | 60.0 | 16.7 ms | 17.9 ms | 19.1 ms |

At the same 70 m starting pose, the full scene went from 288 to 262 draw calls and from 1,284,180 to 1,376,172 triangles. Static cabin parts sharing a material are batched together.

## Reproduce

Use the [local server and browser setup](visual-review.md#reproduce) for the browser checks.

```sh
node tools/glove-check.mjs
node tools/shift-check.mjs
node tools/visual-review.mjs output/playwright/cabin shots high
node tools/visual-review.mjs output/playwright/cabin bench high
LAP=1 node tools/visual-review.mjs output/playwright/cabin-lap controls high
W=390 H=844 node tools/visual-review.mjs output/playwright/cabin-touch controls auto
```
