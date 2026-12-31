# Reproduce Overcast Rally — Pine Ridge

Build and deliver a complete, playable reproduction of my browser game **Overcast Rally**. Work as the gameplay programmer, technical artist, sound designer and QA engineer. Implement it in the working directory, run it, inspect rendered frames from both cameras, drive a full timed lap and fix any defects you find. Keep the familiar experience of looking through a rain-covered rally windscreen at 119 km/h while the co-driver reads a spiral notebook.

## Reference and deliverables

Use my supplied game files, artwork, sound bank and screenshots as the reference. The authoritative gameplay revision is [1c57aaf9f8f68a428ea901040b7d3260ccc84479](https://github.com/lgcarrier/overcast-rally/tree/1c57aaf9f8f68a428ea901040b7d3260ccc84479). The [playable game](https://overcast-rally.aidaredevils.chatgpt.site/) may evolve. The pinned files take precedence for exact values and behavior. If supplied with a companion kit, look in `game/` for that revision and `references/` for browser captures. Treat screenshots as visual targets. Build the driving scene with real geometry, animation, physics and shaders.

For an exact copy, use the supplied revision unchanged in a clean directory. If you need the files, run these commands from an empty parent folder with Git and Python 3 available.

```sh
git clone https://github.com/lgcarrier/overcast-rally.git overcast-rally
cd overcast-rally
git switch --detach 1c57aaf9f8f68a428ea901040b7d3260ccc84479
python3 tools/serve.py 8777
```

Open `http://127.0.0.1:8777/`. If rebuilding the code independently, use the specification below, reuse the supplied assets and compare against the reference in a separate directory. Preserve the supplied noncommercial license, author credit and third-party notices. Work locally unless I request publication.

Deliver the game source, instructions, a static web ZIP, reproducible tests, a short driving capture and screenshots of the menu, both cameras, the bridge, a gear change, a slide, the co-driver and the finish. Report what you actually tested, including device limitations and any fidelity differences.

## Platform and structure

- Use browser-native ES modules, WebGL 2, Three.js r169 and Web Audio. Map `three` to `./vendor/three.module.min.js` using an import map. Keep runtime files local and paths relative. The game must run on static HTTP hosting, including a nested URL, without a bundler, API, external font service, account or runtime package installation.
- Use a full-viewport WebGL canvas with HTML, SVG and CSS for accessible menus and HUD. Support landscape and portrait, resize, high-DPI rendering and simultaneous touch pointers. Show a clear reload action for missing WebGL 2 or failed startup. Handle context loss. Warm up the scene before dismissing loading.
- Keep the route and car simulation independent of Three.js. Organize `src/` by responsibility. Use `stage.js`, `physics.js`, `arcade.js`, `trial.js`, `session.js`, `input.js` and `shift.js` for play. Use `world.js`, `landscape.js`, `event-props.js`, `rain.js` and `shaders.js` for the stage. Build the cabin in `cockpit.js`, `cockpit_geo.js`, `instruments.js`, `driver.js` and `codriver.js`. Connect `menu.js`, `audio.js` and the render loop through `main.js`.
- Tick the chassis, controls, shifting and trial clock at 120 Hz using a fixed accumulator. Limit a frame's catch-up to 100 ms. Simulate windshield water at 60 Hz. Render at the browser refresh rate. Pausing freezes all simulation, rain, controls, animation and timing together.

## Opening screen and race flow

Fill the screen with the supplied `assets/pine-ridge.webp`. If it needs recreating, make a wide cinematic sports photograph from road level. Keep the left 42% quiet and dark. At center-right show the entire front three-quarter view of an unbranded late-1990s two-door rally car sliding toward the lower left. Pearl ivory body, vermilion and graphite diagonals, black door number 07, hood scoop, boxy wing, visible cage, gold wheels, flared arches, mud and four bright round auxiliary lamps. Give it tire spray, reflected warm lights on wet asphalt, dark windswept firs and layered misty crags. Keep lettering and UI separate.

Use the supplied white italic OVERCAST wordmark with widely spaced orange RALLY and rules. Overlay drifting rain, dark gradients on the left and bottom, an actual loading percentage and step name. Use Barlow 600 for text and Barlow Semi Condensed 800 italic for race displays. Use near-black petrol #080e10, warm white #fffef8, hot orange #ff5424 and turquoise #8ae8df. Preserve keyboard focus, legibility and touch targets across small viewports.

1. Place **Start stage**, **Free drive**, **Controls** and **Settings** in a vertical menu under the wordmark. Give the selected row an orange slanted background and a white icon. Put sound and fullscreen at top right. Bottom right shows the actual sampled route outline, start marker, Stage 01, Pine Ridge, 2.048 km, Wet asphalt and any personal best. Include navigation hints, Louis-Guillaume Carrier-Bédard's 2026 credit and the GitHub link in the footer.
2. **Start stage** puts the player at rest at the gantry in driver's-eye view. Show the three-second countdown, held gas and target times. Accept throttle before GO. Keep the car stationary until GO, then start the clock. Race one loop. Place intermediate gates at 512, 1024 and 1536 m. The fourth sector ends at 2048 m.
3. Use signed odometer increments across the route seam, independent of recovery teleports. Backtracking must never duplicate gates. Time equals simulation ticks divided by 120 plus two seconds per recovery. Show cumulative split deltas against the previous best. Award gold at or below 65 seconds, silver at 75 and bronze at 90. Otherwise show Stage clear. Display total to milliseconds, four individual sector times, medal targets, recoveries, penalties, best, prior-best delta, Retry and Main menu.
4. Store the fastest completed run's four increasing cumulative values in `localStorage` under `overcast.pine-ridge.v1`. Validate the array and tolerate blocked storage. A slower attempt must preserve the previous record.
5. **Free drive** begins at 70 m and 21 m/s with the showcase driver in control. Use the real chassis and an anticipatory line-following controller. Any driving input takes over. Enter toggles autopilot in free drive. Blend steering over 80 ms to the player and 250 ms back to autopilot. Keep this untimed.
6. Offer Resume, Restart, Controls, Settings and Main menu on pause. Settings toggles camera, sound and turn arrows. Blur or a hidden tab must clear input and pause. Keep held throttle across a manual pause only while the key stays down.

## Controls and driving display

Support QWERTY, AZERTY, arrows, standard gamepads, mouse menus and multitouch. Use arrows or W/Z/S to navigate menus, Enter or Space to select and Escape to go back. Support D-pad and A/B. F toggles fullscreen when available.

| Action | Keyboard | Pad or touch |
| --- | --- | --- |
| Accelerate and hold speed | W, Z or Up | RT or GAS |
| Brake, then reverse | S or Down | LT or BRAKE |
| Steer | A/D, Q/D or Left/Right | Left stick or steering slider |
| Handbrake | Space | A/Cross or HB |
| Boost | Shift | B/Circle, RB or BOOST |
| Pause | Escape or P | Start or pause button |
| Recover | R | Automatic off-road recovery also applies |
| Camera and sound | C and M | Settings and speaker control |

Use bottom-left touch steering and right-side pedals. Accept steering and gas together. Clear released or cancelled pointers. Give the stick a 10% dead zone and triggers 4%. Ramp keyboard steering at 3.45 units/s, unwind at 6.8 and reverse direction at 10.

Keep the horizon and apex visible. Put the race clock, target and course progress across the top with the pause control. At lower right use a big angled white integer speed and KM/H, an orange skewed AUTO gear tile, GAS 100%, COAST or BRAKE and a horizontal turquoise boost meter. Use compact keycaps for the lower driving hints. Preview the upcoming bend from curvature at a distance of max(12 m, 1.45 × forward m/s). Show a turn indicator at absolute curvature 0.008 or above and mark tight turns above 0.02. Hide below 4 m/s or when disabled.

## Rebuild Pine Ridge exactly

Use metres and a right-handed world with Y up. Route distance is s. Signed lateral offset d is positive to the right. Build a closed uniform Catmull–Rom spline with the 0.5 coefficient, 400 subdivisions per span and these ordered [X, Z, elevation] control points.

```json
[
  [0,0,0], [120,8,2.5], [228,-12,6], [318,28,9], [360,108,10.5],
  [334,178,8.5], [262,204,5], [226,252,3], [266,312,4.5], [342,330,7.5],
  [384,398,10.5], [352,458,12.5], [282,466,11.5], [208,410,9],
  [134,424,6], [62,474,4], [-22,452,2.5], [-84,384,4.5], [-62,302,8],
  [-122,238,10], [-172,168,9], [-136,98,6], [-84,36,3]
]
```

Measure horizontal arc length including the closing span. Scale X and Z equally to 2048 m, preserve elevation, resample by distance every metre and interpolate for fractional positions. Take tangents from the adjacent samples. Compute signed curvature k from the wrapped heading difference over ±2 m divided by four. Smooth with triangular weights of radius 6 m. Bank by clamp(3.2 × k, −0.07, 0.07). Use a nearby-point search with a global spatial fallback for recovery. Physics, terrain, navigation arrows, the map and the visual road must agree.

- The dark unmarked asphalt is 7.4 m wide. Height is center elevation + bank × d − 0.012 × min(abs(d), 3.7)² × (1 − 10 × abs(bank)). Use a 6% shoulder fall to |d| = 5.3 m, drainage dips 0.65 m deep at 7.6 m and a soft barrier at 9.6 m. Break up the forest floor with cuts, banks, stones and fallen wood. Construct a continuous road ribbon in 128 m chunks.
- Put a 36 m timber bridge from s = 1676 through 1712 m. Show damp transverse boards at about 3.2 per metre, paired posts every 2 m, rails at 0.65 and 1.2 m, beams, sills and a creek about 6.9 m below. Provide distinct grip, impacts and audio. The approach at 1671 m should open onto a mountain vista.
- At zero, build the checkered FINISH arch, orange, ink and cream event flags and course tape. Mark split gates with paired numbered flags. Place white and orange delineators every 25 m starting at 5 m, offset ±5.7 m off-center, skipping the bridge. Mark sharp curvature peaks of at least 1/75 per metre with five yellow-on-black chevrons along the outside, spaced 8 m apart.
- For the AI line, smooth clamp(190 × k, −2.3, 2.3) with a 22 m triangular radius. Cap the corner speed at min(41, 1.12 × sqrt(0.9 × 9.81 / max(0.0001, abs(k)))) m/s. Run backward braking passes with deceleration 6.5 m/s². Have the AI look ahead, brake and steer through the same drivetrain.

## Vehicle feel and tuning

Use a fictional 2 L turbo flat-four with all-wheel drive. Mass 1300 kg, yaw inertia 1940 kg·m², front and rear axle distances from the center of mass 1.15 and 1.45 m, track 1.55 m, center of mass height 0.49 m, tire radius 0.326 m. Integrate forward, lateral and yaw motion, load transfer, gravity, engine braking, drag, bumps, pitch, roll and heave. Preserve world momentum during yaw.

- Idle 1050 rpm, redline 7800. Reverse −3.35, six forward ratios 3.16, 2.32, 1.85, 1.55, 1.30, 1.09 and final drive 5.1. Interpolate full-pressure torque in Nm from these [rpm, Nm] pairs and limit power near 246 kW.
  `[[1000,160],[2000,268],[3000,465],[3700,542],[4270,542],[4800,488],[5400,434],[6000,390],[6700,349],[7400,311],[7800,264]]`.
- Turbo spool follows engine speed and pedal load. Select gears using road speed. Upshift above 6960 + 520 × throttle rpm with brakes released. Downshift below 3950 + 800 × max(throttle, brake) rpm if the next ratio stays below redline. Use 130 ms and 105 ms cuts respectively, a 320 ms lockout and a downshift blip. Permit wheelspin flare up to 16%. Brake at less than 0.22 m/s for over 250 ms to engage reverse. Gas returns to forward as the car comes to rest.
- Simulate four contact patches with partial Ackermann, per-wheel load, friction circle, tire relaxation, ABS and limited-slip torque distribution. Start with 41% front torque and vary it with available grip. Preserve split-grip yaw under braking. Each wheel samples its own location. Use grip coefficients of 0.81 on timber, 0.72 − 0.15 × puddle on gravel, 0.49 in mud and 1.01 − (0.095 + 0.22 × smoothstep(8,36,abs(speed))) × puddle on asphalt.
- Holding gas should sustain roughly 118–120 km/h on asphalt, normally in fifth. Releasing coasts. In manual play let the player own both pedals. Project lateral offset 0.45 seconds forward, reduce outward steering up to 80% near the verge and allow decisive correction inward. Anticipate the next 0.44 seconds of curvature and supply extra lateral help above 4.75 m/s² of cornering demand by rotating chassis and velocity together. Keep small taps useful. Apply a consistent soft speed ceiling of 33.3 m/s throughout the loop.
- At speed, one handbrake press pulls for at most 0.29 seconds with a one-second cooldown. Allow a hold below 5 m/s. Build pending boost during a balanced slide. Bank it when absolute slip falls below 0.055 radians, doubling clean earnings in assisted play. Discard the pending reward on an impact, a slide over 0.52 radians or speed below 9 m/s. Start at 35%. Boost drains 22 percentage points per second, raises torque by a factor of 1.48 and adds 5 m/s of speed headroom. Require forward gear, gas, available charge and released brakes. Keep drift reward separate from turbo pressure.
- R resets the car to the road at the current route position at rest. Automatically recover to a rolling 9 m/s if |d| exceeds 5.8 m or stays over 4.15 m for more than 1.35 seconds. Keep progress and banked boost. Penalize either recovery once per event in a timed run.

## Wet forest, mountains and road

Give the stage a cool, muted photographic look. Contrast the wet charcoal road and near-black cabin with pale sky, yellow chevrons, rust-colored fronds, silver puddle highlights and orange reflectors. Use large-to-small detail, consistent world scale and daylight through real gaps in the canopy.

- Use locally baked albedo and normal maps for asphalt, bark, pine needles, Alcantara, Nomex and carbon, plus asphalt roughness and the RGBA foliage atlas. Keep sRGB color data separate from linear normals and roughness. If rebaking, use the supplied source plates and `tools/bake_v2.py` with NumPy, Pillow and SciPy. Preserve alpha bleed around fine leaf shapes.
- Build a terrain strip about 70 m either side of the road. Interpolate the triangles beneath plants. Use deterministic Mulberry32 streams for terrain dressing. For mature spruce, use seed 20261224, two placement attempts per side each metre, offset 7.7 + 49 × random^1.5 m, initial height 11 + 22 × random^0.8 m, modulated by stand noise and openings. Check nearest-road distance around hairpins. Thin near the bridge. Use tapered trunks, bowed branch sprays, folded atlas crowns and individual overhanging branches. Mix alders, young fir, sedge, ferns, moss, downed timber and stone.
- Separate seeds for overhangs, sedge, fern, young fir, alder and rocks/logs are 486372, 432, 762, 158, 332 and 46384. Batch by tile and material. Fade large trees out near 185 m, saplings near 120 m and small ground cover near 65 m. Avoid abrupt changes at tile edges.
- Thin the canopy using these [route metre, side, half-length] triples. Positive side is right. Soften transitions across the outer 52% of each gap.
  `[[179,1,124],[385,-1,82],[822,-1,74],[1038,-1,97],[1310,-1,75],[1743,-1,93],[1940,-1,97]]`.
- Center three eroded mountain ridges on world X,Z = 110,240. Use [radius, base elevation, relief] in metres of [710,4,47], [1510,47,179], [3060,245,439]. Scatter spruce silhouettes over the two nearer ridges. Maintain real parallax between both cameras, reflections and mirror. Use a luminous overcast sky, blue-grey distance haze, warm headlights, soft forest shadows and dappled cabin light. Smooth exposure as the road opens.
- Sample road texture at 6.4 m and micrograin at 2.1 m. Add tar repairs, interrupted tire wear around ±0.92 m, damp grit and irregular edges. Blend into gravel over |d| = 3.39–3.91 m and moss over 3.95–4.75 m. Keep pronounced mirror reflections in standing water and grain in less wet patches.

Use the same puddle function for physics and the shader. Here `smoothstep` takes the two edges followed by the value.

```text
a = abs(d)
p = 0.5 + 0.5 * sin(0.21*s + 1.7*sin(0.047*s)) * cos(0.9*d + 0.033*s + 1.3*sin(0.013*s))
p += 0.16*smoothstep(1.8,3.4,a) + 0.1*exp(-((a-1)/0.4)^2)
puddle = smoothstep(0.8,0.9,p) * (1-smoothstep(4.2,4.8,a))
```

Break up the visual edges with grain. Vary asphalt roughness from about 0.25–0.67 toward 0.095 in puddles. Use Fresnel F0 near 0.027, a softened planar reflection and two scales of rain ripples fading from 12 to 39 m. Keep wood distinct.

## Cameras and render passes

Use car-local metres, +X toward the passenger, +Y up, −Z ahead. Angles below are radians except vertical FOV in degrees.

- Driver's eye at [−0.32, 1.17, 0.49], pitch −0.120, yaw −0.045, vertical FOV 52°. Show the steering arms, co-driver, seats and rearview mirror. Frame the road ahead above the dash. In a wide crop the wheel sits left of center and the pace notes enter on the right.
- Shoulder camera at [0.096, 1.17, 0.819], pitch −0.123, yaw +0.136, FOV 43° on wide displays rising to 56° near square. Show the driver's helmet, head restraint, harness, shoulders and steering rig. Hide the passenger, seats and mirror in this view. Start free drive here at aspect ratio ≥1.45. Default to driver otherwise. Respect C and `?camera=driver` or `?camera=shoulder` for the session.
- In portrait pitch down to −0.225, add 42° × max(0, 1 − aspect) to vertical FOV and move the driver's eye back by up to 112 mm. Keep the shift grip visible. Apply damped head inertia up to 24 mm laterally and 20 mm longitudinally, road vibration, 8% of slip in yaw, counter 20% of body roll and 30% of body pitch. Ease boost into a 3° FOV increase and 30 mm setback.
- Match the world and cabin camera poses. Use near/far distances 0.3–4000 m outside and 0.02–8 m inside. Work in linear HDR half-float buffers. Render the reflected world with an oblique clip plane following the road grade and bank sampled around the vehicle. Exclude the car and reflecting road. Render a 320 × 72 live rear view at 16° FOV when visible, then the outside scene with hood and moving wiper. Update windshield water, composite the cabin and curved glass over the exterior with a separate depth buffer, then apply one final filmic pass.
- Add depth-based contact shading and local motion blur on the shifting hand at High quality. Direct exterior peripheral motion blur along the projected travel vector, starting around 14 m/s and reaching full strength around 44 m/s. Preserve crisp controls. Finish with cool shadows, warm highlights, about 87% saturation, restrained vignette and fine grain.

| Quality | Maximum DPR | Planar reflection scale | MSAA | Terrain spacing |
| --- | --- | --- | --- | --- |
| High | 1.5 | 0.5 | 4× | 1.6 m |
| Mid | 1.25 | 0.4 | 2× | 2.0 m |
| Low | 0.85 | 0.3 | off | 2.5 m |

Start desktop at High and narrow or coarse-pointer devices at Mid. Adapt resolution for sustained slow frames below about 28 fps. Support `?q=high`, `?q=mid`, `?q=low` and `?q=high&contacts=off`. Use instancing, static batches, reusable vectors and selective updates. Keep physics resolution constant.

## Rain on real glass

Use a curved 1.4 × 0.9 m windshield. Start with 420 drops and allow up to 1400. Add about 110 + 11 × forward speed in m/s per second, with initial radii 1.3–5.5 mm. Vary rainfall between runs while keeping the course fixed. Simulate gravity, speed-squared airflow, lateral forces, trails and speed-dependent splash bursts. Use 12 mm bins for neighborhood tests and merge volumes by radius cubed, capped at a 6.5 mm radius.

Drive one modeled blade and the corresponding cleared arc from the same clock. Pivot at [−0.043, −0.024] in glass space, radial extent 0.072–0.723 m, park angle 0.045 rad and sweep amplitude 2.565 rad. Ease out over 0.6 seconds, return over 0.6 and park for 0.44. Clear every crossed angle even on a slow frame. Leave a water ridge, film and fresh beads according to local time since passage. Use dynamic drop normals, rim highlights and refraction of the outside scene only. Use water buffers of 1536 × 984, 1024 × 656 and 768 × 492 across quality levels. Keep rain off the interior and HUD.

## Cockpit, crew and the corrected co-driver

Make the close foreground as detailed as the forest. Model the padded black roll cage, sealed tube bases, flocked dash, stitched edges, woven carbon, side vents, recessed intercom, wiring, machined fasteners and red harnesses. Include a master cutoff, starter, toggles and legible functional instrument markings. Use rounded edges, material-specific highlights, fabric weave and contact shadows.

1. Mount a 350 mm diameter dark suede wheel at [−0.36, 0.851, −0.24] with a −0.42 rad X rotation. Add real cutouts in the spokes, hub bolts, red and blue buttons, a yellow center stripe and pale zigzag stitches. Rotate only the rim and attached controls. The column display stays level with large gear, digital km/h, charge and progressive shift lights. Drive every reading from the simulated engine and car.
2. Place the grips just above nine and three o'clock. Solve the arms with 0.37 m upper arms and 0.34 m forearms. Build both crew members' gloves from continuous, closed, articulated surfaces with five distinct fingers, curved thumbs, padded knuckles, grippy palms, ivory suede, dark stretch joints, seams, red and charcoal cuff bands and a small mountain emblem. Fold and taper dark navy fireproof sleeves around bent elbows. Keep grip contact stable through steering and wrist flex.
3. Model a dogleg sequential stick based at [−0.07, 0.601, −0.36] and a separate hydraulic handbrake. Keep the left hand on the moving wheel. Every six physics ticks, preview 32 ticks on cloned car and AI states. If a shift is imminent, let the right shoulder advance, open the fingers, reach over 211 ms and close around the stick. Use a 142 ms catch for surprise changes. Move the lever only after both an actual change and grip contact. Pull for up, push for down, spring back with a small overshoot, then return to the moving rim in 246 ms. Cancel predictions cleanly if the player lifts. Couple helmet nod to the torque change.
4. Put the co-driver on the right, leaning slightly forward into the belts with a visible collar, head restraint, webbing, piping, stitched suit and naturally bent arms. Give them a 214 × 154 × 12 mm spiral-bound notebook at [0.335, 0.84, −0.37], YXZ rotation with X −0.72, Y −0.055, Z +0.06. Use a dark red cover, paper stack, ruled cream page, metallic rings and slightly irregular blue handwriting with red warnings. Lock the thumbs onto the page with four fingers behind each edge. Keep hands, notes and forearms connected during bumps. Use these page markings.

```text
SS1  "PINE RIDGE"
12   R4 / 60 / L3 CREST
     !! DONT CUT  > 100
     L5+ TIGHTENS R2
     OVER BRIDGE  KR
     150  R6 LONG / JUMP
     MUD ON EXIT  CAUTION
```

5. Give the co-driver a distinct, anatomically rounded helmet, a short rolled chin and a rising nape. The helmet must clear the harness. Shape the balaclava to fit the collar. Use a white shell with a flowing blue crown stripe and red side band, fine dark pinstripes, readable white OVERCAST lettering on both sides and rear number 7. Use a dark reflective visor, rubber seals, intake slots, tear-off studs, circular metal pivots and an anchored restraint tether. Seat the intercom socket inside the cheek shell and connect the coiled cable to the dash. Make the cable and strap follow their actual moving anchors.
6. At rest the helmet center is [0.353, 1.104, −0.042] m. Use YXZ rotation with X −0.345, Y 0.16, Z 0.015. Dampen lateral, braking and heave responses separately from the torso. Interpolate these [half-width, height, fore/aft radius] sections in mm with uniform Catmull–Rom. Close the crown with a triangle fan.
   `[[91,-103,109],[104,-98,127],[113,-77,137],[120,-45,139],[124,-14,138],[125,17,137],[119,53,128],[105,85,111],[81,111,86],[45,128,48],[0,135,0]]`.
   Vary the section center as 7 − 30 × (1−t)⁴ + 6 × smoothstep(0.55,1,t) mm and lift the rear edge by 20 × (1−cos(angle)) × (1−t)⁴ mm. Sculpt cheek recesses, brow and chin. The visor's lower and upper seals run at t = 0.326 and 0.560 at the center, tapering to 0.416 and 0.490 at the temples.
7. Counteract wide-angle stretching at the passenger edge. Rebuild the rest pose each frame. In car coordinates let r be the normalized vector from the moving helmet center to the camera, f the camera's unit backward axis and c their dot product. For 0 < c < 0.999999, set v = f − c r and b = −v/(1+c) − 0.5 r. For a rotated offset p relative to the helmet center, use p + b × dot(v,p). Apply this to the entire rigid helmet assembly around its center. Use the resulting matrix to locate the tether and cable endpoints. Leave the driving camera, horizon and driver's own helmet unchanged. Test a centered view and a wide off-axis view. A small eye-facing circle at the helmet center should stay within 3% of round and a camera reset must restore the original pose.

## Sound

Use the supplied local 32 kHz mono PCM bank `assets/audio/rally.wav` and sample-offset manifest `assets/audio/rally.json`. Fetch asynchronously, decode once and unlock Web Audio on a user gesture. Preserve all 26 named cues. Keep the mix focused on the car, the wet road and the cabin.

- Crossfade and pitch idle, pipe, block, race and intake loops around 1080, 3840, 4570, 5590 and 7260 rpm. Filter with load. Layer gearbox whine, turbo spool, wind, roof rain, tire wash, skid and gravel.
- Trigger shiftUp, shiftDown, vent, pop, crackle, lever, strike, rattle, stone, water, thud and board from real events. Synchronize blade and park to the single wiper and pan the blade with its position. Tie board thumps to distance across the bridge.
- Use stereo cabin reflections near 7.2 and 12.8 ms filtered at 2.4 kHz, a limiter and a cap of 14 simultaneous one-shots. Include subtle menu clicks, countdown, GO, split and finish signals. Fade the driving mix through mute and pause and restore it cleanly. Leave music and spoken pace calls out.

## Verify and deliver

Expose `window.OVERCAST` with `hideTitle()`, `setS(s, {speed, d, auto})`, `setDrift(options)`, `freeze()`, `setWiper(phase)`, `stats()`, `car` and `T`. Keep capture mode untimed with assists and HUD disabled. Confirm the ordinary scored path separately through actual controls.

Run the following from the game root, with the server running on port 8777 in another terminal. The checks use a recent Node.js with module hooks (22.15+ on the Node 22 line), Chrome and Playwright Core. If the browser test dependency is missing, run `npm install --no-save --no-package-lock playwright-core@1.66.1`. There are no npm runtime dependencies.

```sh
node tools/arcade-check.mjs
node tools/handling-check.mjs
node tools/driver-check.mjs
node tools/glove-check.mjs
node tools/shift-check.mjs
node tools/stage-check.mjs output/playwright/stage
node tools/audio-check.mjs output/playwright/sound
OVC_URL='http://127.0.0.1:8777/?camera=driver' W=1920 H=960 node tools/visual-review.mjs output/playwright/views shots high
node tools/visual-review.mjs output/playwright/drift drift low
```

Check that the following hold before handing over the game.

- With gas held, the 4 Hz scripted keyboard driver should complete the 2048 m course in about 64 seconds with all four sectors and no recovery. The reference ran 1:04.083. Holding throttle alone should still require recoveries. Confirm the best survives reload. Exercise reverse over the seam, both recoveries, a pause mid-countdown, blur, restart, keyboard takeover, brake, camera switches and resumed autopilot.
- Inspect the driver's view at 70 m, a bend at 300 m, the approach to the bridge at 1671 m and the ridge at 1838 m. Check shoulder view at 70 m and during a slide. Inspect the crew at 3186 × 1425 and an ultrawide view at 3750 × 1140. Inspect a 390 × 844 touch viewport and short landscape. Keep steering, pedals, gear and speed usable. Check the passenger profile, visor, hand contact, moving lever, cable and headset in several poses.
- Check that rain repopulates behind the wiper and the blade sound stays in sync. Listen for clipping, lost audio, bad loops and mute or pause leakage. Verify the same steering input across 20, 60 and 120 Hz rendering clocks. Report actual frame times, viewport and hardware. Check browser console, failed HTTP requests and WebGL shader errors.
- Test the final static package under a nested URL. Put `index.html`, `style.css`, `LICENSE`, `src/`, `assets/` and `vendor/` at its root. Preserve the Three.js and Barlow notices. Exclude development dependencies, Git metadata and test output. Supply a concise report, the runnable files and the capture paths. Identify any remaining differences between the rebuild and the pinned game.
