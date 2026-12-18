# Computational Curiosity

A one-screen site: the title is a WebGL2 particle swarm that plays with the pointer.

## Use it

Open `index.html` in a browser (a double-click works), or upload the folder to any static
host (GitHub Pages, Netlify, your own server). Only these files are needed online:

```
index.html
styles.css
js/site.js
```

Needs a browser with WebGL2 (every current one). Without it, or with "reduce motion"
switched on, the page simply shows the title. The font loads from Google Fonts.

## Project layout

```
index.html        the page
styles.css        colours, title, terminal look
src/
  game.ts         the game: hover timings, shy skips, terminal, glitch ending, restart
  swarm.ts        the particle engine (reusable on other pages)
  shaders.ts      the GLSL shaders the engine runs on the GPU
js/site.js        built from src/ — the one script the page loads
```

## Change it

Edit the files in `src/`, then rebuild (needs Node.js):

```
npm install
npm run build      # type-checks, then bundles src/ into js/site.js
npm run watch      # rebuilds on every save while you work
```

The game's settings are at the top of `src/game.ts`:

| Setting | Default | What it does |
|---|---|---|
| `HOVER_WAIT` | `[10000, 5000, 5000, 2000]` | Hover needed before each of the 4 flights (ms) |
| `TAPS` | `[2, 4, 7]` | On touch screens: taps on the title before each of the 3 flights |
| `SHY_TAPS` | `8` | On touch screens: the tap that makes the first skip |
| `TAP_GAP` | `1500` | Taps further apart than this (ms) start counting again |
| `FIRST_FLIGHT` | `10000` | Length of the first flight (ms) |
| `laterFlight()` | 5–20 s | Length of later flights |
| `SKIPS` / `SKIPS_TOUCH` | `4` / `8` | Skips away before the terminal (mouse / touch screen) |
| `QUESTION` | `do you miss to play with me?` | What the terminal types |
| `BEFORE_BOOM` | `5000` | Pause after typing before the ending (ms) |
| `BREAK_MS` | `2000` | Empty screen after the explosion before the title returns (ms) |
| `GLITCH_MS` | `1400` | Length of the cyan/pink chroma glitch on the title (ms); the look is `.zz` in `styles.css` |
| `CYAN`, `PINK` | `#00e5ff`, `#ff2bd6` | Vortex colours |

Page colours are CSS variables at the top of `styles.css` (`--bg`, `--ink`, `--cyan`, `--pink`).

## Using the swarm on another page

```ts
import { createSwarm } from './swarm';

const swarm = createSwarm({
  targets: 'h1',            // selector, element or array
  trigger: 'click',         // 'click' fly/land on empty-space clicks, 'land' only lands, 'none'
  intro: true,              // gather out of scattered particles on load
  tint: ['#00e5ff', '#ff2bd6'],
  tintStrength: 0,          // 0 = black flights; swarm.tint(1) for colour + implode/explode
});

swarm?.fly();  swarm?.land();  swarm?.tint(1);  swarm?.stop();  swarm?.destroy();
```

Put `class="swarm-hidden"` on the target in your HTML so the text does not flash before
the intro (the engine removes it if it cannot run).
