---
kind: effect
engine: three.js
---

# Sierra Water

A real-time river and lake for Three.js games. Follow a clear mountain stream into a pine-lined cove, paddle across a submerged gravel bar or watch a boat wake catch the evening sun. The same water field drives the moving bed, hull motion and surface shading.

![A wooden runabout crossing Mirror Lake at sunset](shots/evening.jpg)

[Try the interactive block on Patch](https://patch.gg/rehan/sierra-water) · [How the model works](MODEL.md) · [Credits](CREDITS.md)

## Play locally

Use Node 22.12 or newer, npm and a WebGL 2 browser with hardware acceleration. The example uses Three.js r180 and Vite. Everything needed at runtime ships with the build.

```sh
npm ci
npm run dev
```

Open the local address Vite prints. Run `npm test` for the numerical and gameplay tests. Run `npm run build` then `npm run preview` to try the production build.

| Input | What happens |
| --- | --- |
| 1–5 | Switch between the mooring, river mouth, open lake, kayak and runabout |
| Drag, scroll or pinch | Look around and zoom |
| Tap or click water | Drop a stone and disturb the surface |
| WASD or arrows | Steer a moving boat or fly in the two landscape views |
| Q and E | Move down and up in a landscape view |
| T | Cycle through morning, midday and sunset |
| R | Return to the start of the current view |
| M | Toggle synthesized stereo sound |

On Patch, the page also supplies camera, lighting, wind, clarity, discharge and polarization controls. Choose **Evening run** for the last shot in the film. The demo begins at **Willow Cove**, where the boat is tethered and the waves move underneath it.

## Use the complete scene

Start with `src/`, `public/terrain/` and the notices in `LICENSE`, `CREDITS.md` and `licenses/`. Keep one copy of `three@0.180.0`. Keep the Vite worker import and serve the terrain folder beside your HTML entry point. The scene owns one full-window canvas, its camera, browser input and render passes. Create it once per page. Your game controls the animation clock.

```js
import {createSierra} from './src/sierra.js';

async function start() {
  const water = await createSierra(document.querySelector('canvas'));
  water.set({scene: 'cruise', light: 'dusk', wind: 85, flow: 60, clarity: 100});
  let previous;
  function draw(now) {
    const dt = previous === undefined ? 0 : (now - previous) / 1000;
    previous = now;
    water.frame(dt);
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
}
start();
```

Size the canvas with CSS and set `touch-action: none` for touch gestures. See [demo.js](demo.js) for pointer input, camera presets, visibility and context recovery. The Patch integration lives in that entry point and [patch.json](patch.json). For a standalone integration, call the scene API directly.

| API | Meaning |
| --- | --- |
| `createSierra(canvas, {progress, worker, canDraw})` | Returns a promise. Optional hooks report loading progress and gate warm-up draws. Pass `worker: false` to step all physics on the main thread. |
| `set({scene, light, wind, flow, clarity, polar})` | Partial update. View options are `cove`, `inlet`, `lake`, `kayak`, `cruise`. Light options are `morning`, `noon`, `dusk`. Wind is 0–150%, flow is 24–120 m³/s, clarity is 40–160%. |
| `frame(dt)` | Advance and draw once. Seconds are capped at 0.08 to bound recovery after a pause. |
| `ripple(u, v)` | Cast a ray through normalized canvas coordinates, measured from the top left. Returns whether it touched visible water. |
| `recenter()` | Restore the current camera and boat to their starting pose. |
| `ctx` | Three.js scene, renderer, camera, solver and water passes for deeper integration. |

## Use just the current and bed

Copy the JavaScript modules under `src/` and import [hydro.js](src/hydro.js) directly. The solver runs without a canvas. Positive Z runs downstream. Distances are metres. The flow multiplier below is relative to 60 m³/s. A speed of one advances the bed by one model day per real second.

```js
import {createHydro} from './src/hydro.js';
import {center} from './src/world.js';

const river = createHydro({narrows: 'table'});
const sample = {};
river.update(1 / 8, {flow: 0.75, speed: 1, sediment: 1, erosion: true});
river.sample(center(143), 143, sample);
console.log(sample.vx, sample.vz, sample.depth, sample.gravel);
```

For a custom hull, look at the surface probes in [kayak.js](src/kayak.js). A probe combines the local stage, the hydraulic wave and `ctx.water.surfaceAt` for the wind and crest displacement. Reuse the same sample object across ticks.

![Quiet water entering the lake between granite and pines](shots/inlet.jpg)

## Tune the cost

The scene switches detail at launch based on screen size, browser capabilities and Patch quality. It follows device pixel ratio and reduces render resolution under sustained frame pressure. Try `?low` for the economy tier or `?high` for the full lake spectrum and hull reflections. The 60 Hz film is a fixed-step capture. Measure frame time on your target hardware before setting a quality budget.

## Licensing

Original source is under [MIT](LICENSE). Original art and captures are [CC BY 4.0](licenses/cc-by-4.0.txt). Poly Haven maps are CC0. Retain the [third-party notices and attribution](CREDITS.md). The official Patch messaging helper is for the demo page.
