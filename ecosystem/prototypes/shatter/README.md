# Shatter: test stage

A test page for the new break effects for the three big moments (a new personal best, a rank up,
a duel won). Design 0 is the app's current crack. Designs 1 to 5 are the new ones. Each is one
folder, and each plugs into the same stage.

## Open it

From the repo folder:

```
python3 -m http.server 8123 --bind 127.0.0.1
```

Then open http://127.0.0.1:8123/ecosystem/prototypes/shatter/

- `?d=N` picks a design (0 to 5). `?seed=N` fixes the seed.
- `?kind=pb|rank|duel&auto=1` plays at once. Add `&close=1` to press Done when it has settled.
- Every page load gets fresh design files. A hard reload also refreshes files a design imports itself.

## The five designs

All key frames side by side: `docs/sheet.png` (a new personal best, seed 7, 390 x 844; one row a
design, frames for build-up, hit, break and the settled card).

| n | Name | In one line | Settles |
|---|---|---|---|
| 1 | Obsidian punch | The screen turns to black glass at the hit, molten light bleeds through a web of cracks, then the shards burst at you. | 1.86 to 1.90 s |
| 2 | Lightning split | A blue bolt strikes the moment, the screen splits in two along one long fault, sparks spray, the card rises out of the amber gap. | 2.09 to 2.10 s |
| 3 | Forge burst | Lava cracks spread under heat haze, it bursts in slow motion into molten pieces and embers, and the card lands red-hot and cools. | 2.16 to 2.18 s |
| 4 | Floodlight glass | Glass under a stadium light bursts into spinning 3D shards lit amber and blue, light blasts through the hole, the card lands in the beam. | 1.59 to 1.64 s |
| 5 | Implosion | The screen is pulled into one point of light, a beat of stillness, then a shockwave blasts it back out and the card bounces in. | 1.91 to 1.94 s |
| 0 | Current | The app today: a fan of cracks, the screen splits into shards, the card slams in. | 2.09 to 2.14 s |

## How to compare

- **Picker** (Now, 1 to 5) at the bottom on a phone, beside the screen on a wide screen. Pick one,
  then press one of the three moments. Replay keeps the same seed, so you can flick between
  designs and see the same moment.
- **`?d=N`** opens one design straight away, for example
  `.../shatter/?d=3&kind=duel&seed=21&auto=1` plays design 3's duel at once.
- **Slow-mo x4** (Test tools) slows everything a design draws, to look at the hit frame by frame.
  The meter keeps real time, so slow-mo shows about 4 times as long.
- **Random seed** shows how much a design changes from one play to the next.
- **Reduced motion**: no break, the card fades in (the same as the phone's own setting).
- Design 4 only: `?gl=0` shows its no-WebGL path (Canvas 2D).

## The next round: variations

Once one design is picked, a few variations keep it from getting stale. What each one can change:

| n | Seed (every play) | Colours (per kind) | Crack pattern | Timing |
|---|---|---|---|---|
| 1 | where the web's rings and spokes fall, which cells branch, the dust | `LOOKS` in `designs/1/index.js`: molten tint, flash, glint; duel adds cold blue rims, rank makes embers rise | `designs/1/geometry.js`: ring spacing (`RING1_*`, `GROW_*`), `MAX_ARC` (outer cells branch), `SAG`, `MERGE_P` | `T` in `index.js`: charge, hit-stop, burst at 600, card at 900 |
| 2 | the bolt's path, the fault line, the shake, the sparks | `fx.js` passes (bolt blue, fault amber); duel has more blue sparks | `designs/2/geometry.js`: `FAULT_STEP`, `BOLT_ROUGH`; one fault today, a variation can fork it | `T` in `index.js`: strike 230, split 300, card 860 |
| 3 | the crack web, the pieces, the ember draft | ember heat ramp (white, amber, dark red); duel has 20% blue embers | `forge-geometry.js`: `TURN`, `JAG_*`, `HOT_SPOTS`, `MAX_SEGS`; rank is 1.25x bigger | `T` in `index.js`: crawl then rush, hit 660, card 1140 |
| 4 | the shards, the dust, the ray pattern | `looks()` in `index.js`: key amber, fill blue (duel is a full amber and blue split) | `designs/4/geometry.js` `LEVELS`: how many triangles | `T` in `index.js`: hit 130, floodlight 430, card 640 |
| 5 | spin direction, twist, spiral arms, jets (`makeLook` in `look.js`) | `PALETTES` in `look.js` (duel: their blue falls in, your amber comes out) | `geometry.js`: cell size and `MAX_SHARDS` | `T` in `look.js`: pull in, stillness, blast at 960 |

A cheap way to rotate: keep the timing, which makes it feel like one product, and change the
pattern and colours per play or per week (for example a season colour, or a rarer "gold" play
for a rank up).

## Cost on an iPhone

Measured in headless Chrome on a Mac (software drawing, no GPU), so these numbers only rank the
designs. None has been tried on a real iPhone yet. Each phone size played every kind with 3 seeds.

| n | Phone (375 to 390, scale 2) | Desktop 1440 | What costs |
|---|---|---|---|
| 1 | 54 to 55 fps, 6 to 10 frames over 20 ms (single drops, 260 to 790 ms) | 59 fps | one full-screen 2D canvas capped at 1.4 M pixels, many crack strokes with glow, 3D-looking shards |
| 2 | 60 fps, 0 to 1 long frames | 60 fps | two screen halves as DOM (transform only), one spark canvas, 140 to 300 sparks |
| 3 | 55 to 56 fps, 7 to 10 long frames (single drops at the burst, 580 to 860 ms) | 59 fps | glow on lava cracks, haze, up to 900 crack segments and many embers; the heaviest 2D |
| 4 | 2D path: 59 to 60 fps, 0 to 1 long frames. WebGL path: one 230 to 300 ms pause before anything moves (shader and texture set-up in software), then 1 to 3 drops | 60 fps | WebGL: three small shaders, one texture up to 2048 px, a few hundred triangles; the GPU does the work, so it should be the cheapest on a real phone |
| 5 | 59 fps, 1 to 2 long frames | 59 fps | one 2D canvas, a shard atlas (at most 4096 px a side), 150 dust, 160 sparks, 140 fragments |
| 0 | 60 fps | 52 to 53 fps | DOM shards |

At 320 x 568 every design is at 58 to 60 fps. On a real iPhone, Canvas 2D runs on the GPU, so 1
and 3 should do better than here, but they are the two to test first. Each design already has a
lighter mode for slow devices (`isSlowDevice()`: fewer sparks, embers or dust).

## The page

- **Now, 1 to 5**: the design. "Now" is the current crack.
- **New personal best / Rank up: Silver to Gold / Duel won 384 v 311**: plays that moment. The
  impact is the live part it belongs to (the set row, the rank chip, the duel score).
- **Test tools**: Replay (same kind, same seed), Random seed, Tap-to-skip test (taps 700 ms in;
  the card must settle within 400 ms of the tap), Slow-mo x4, Reduced motion (acts like the
  system setting: the card fades in, nothing breaks).
- **Meter** (top, after each run): average fps, worst frame, frames over 20 ms, ms until settled
  (red over 2500), the skip result, and after Done whether every node, canvas and bag was released.
  Real time, so slow-mo shows about 4 times as long.

The screen that breaks is `#screen`: a real capture (`assets/workout-logging.webp`) with live
DOM parts on top, so a design can break real DOM, or draw it with `snapshot()`.

## The play() contract

Each design is `designs/<n>/index.js`, an ES module:

```js
export const meta = { n: 1, name: 'Short name', idea: 'One plain sentence.' };
export function play(target, opts) { /* ... */ return promise; }
```

- `target`: the element to break (here `#screen`; in the app it will be the page).
- `opts`: `{ kind, kicker, title, value, line, impact: { x, y }, seed, reduced, onClose }`
  - `kind`: `'pb' | 'rank' | 'duel'`
  - `kicker, title, value, line`: the card's words (missing ones take the defaults below)
  - `impact`: viewport px where it starts (default: the centre of the target)
  - `seed`: a number; the same seed and impact must give the same break
  - `reduced`: true means no break, only the card fading in
  - `onClose()`: called after Done or Escape
- Returns a promise that resolves (with the overlay element) once the card is settled, under 2.5 s
  after the call. It never rejects for a normal run.
- After Done: every node, canvas (set to 0 x 0), listener, timer and animation is gone, and the
  target was never changed.

Default words (`WORDS` in `stage/core.js`):

| kind | kicker | title | value | line |
|---|---|---|---|---|
| pb | New personal best | Bench press | 75 kg x 8 | Up from 75 kg x 7 |
| rank | Rank up | Gold | 900 RP | Silver to Gold |
| duel | Duel won | vs Sam | 384 v 311 | You beat your own average by more. |

The app's `HavocCrack.play({ kind, kicker, title, value, line, impact, seed, screen, onClose })`
maps onto this as `play(screen || document.body, opts)`, so a design can drop in later.

## Building a design

Import the helpers from `../../stage/lib.js`. The short way:

```js
import { createRun, cardIn, snapshot, ease, progress } from '../../stage/lib.js';

export const meta = { n: 1, name: '...', idea: '...' };

export async function play(target, opts = {}) {
  const run = createRun(target, opts, meta);     // overlay + card, not on screen yet
  if (run.reduced) return run.still();           // card fades in, nothing breaks
  const shot = await snapshot(target);           // the screen as a canvas (or domCopy(target))
  run.bag.add(() => { shot.canvas.width = 0; shot.canvas.height = 0; });
  /* build layers into run.fx (behind the card) or run.top (in front) */
  run.begin();                                   // on screen; start animating in this same task
  run.bag.anim(run.bg, [{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 500 });
  run.bag.loop((t) => { /* draw frame t (ms) */ return t < 1400; });
  const end = cardIn(run, 1100);                 // the default slam; or animate run.card yourself
  run.bag.timeout(() => run.settle(), end + 100);
  return run.done;
}
```

What a run gives you: `run.rect` (target box), `run.vw / run.vh`, `run.impact`, `run.seed`,
`run.rnd()` (seeded), `run.dpr` (capped at 2), `run.reduced`, `run.info` (the words),
`run.root / bg / fx / pool / top`, `run.card` (`card, stamp, kicker, title, value, line, actions,
share, done, status`), `run.bag` (released at settle), `run.onSkip(fn)` (your own tap-to-skip;
it must call `run.settle()`), `run.settle()`, `run.close()`.

Rules: transform and opacity only for DOM parts, 60 fps on an iPhone 12-class phone, under 2.5 s,
no layout shift, a no-WebGL fallback (`supportsWebGL()`), use WAAPI or `run.bag.loop` (not CSS
transitions; slow-mo cannot slow those). `run.bg` is black at rest: animate it from 0 or the screen
is hidden from the first frame. Anything you make goes through `run.bag` so it is released.
three.js only if truly needed, from `https://cdn.jsdelivr.net/npm/three@0.170.0`.

## Files

- `index.html`: the stage page. `stage/stage.js` runs it, `stage/stage.css` styles it.
- `stage/lib.js`: the one import for designs (re-exports `core.js`, `run.js`, `snapshot.js`).
- `stage/core.js`: seeded rng, easing, `bezier`, words, `createBag`, `copyText`, `useCss`, checks.
- `stage/run.js`: `createRun` (overlay, card, skip, Share, Done) and `cardIn`.
- `stage/snapshot.js`: `snapshot(target)` and `domCopy(target)`.
- `stage/card.css`: the overlay and card styles (`.sh-*`) and the app's colour and font tokens.
- `stage/registry.js`, `stage/meter.js`, `stage/stats.js`, `stage/slowmo.js`: the stage's own parts.
- `designs/0/`: the current crack, copied unchanged (see `designs/0/SOURCE.md`).
- `designs/1` to `5`: the five new designs (each has its own header comment with its timeline).
- `assets/`: the logo (exact copy of `photos/havoc-logo.png`) and the screen capture.
- `docs/sheet.png`: the contact sheet; `docs/frames-*.png`: frame strips from the reviews.
- `tools/make_sheet.py`: makes the sheet (`capture DIR`, then `sheet DIR docs/sheet.png`).

## Tests

```
node --test ecosystem/prototypes/shatter/tests/
python3 ecosystem/prototypes/shatter/tests/check_stage.py --design 0
python3 ecosystem/prototypes/shatter/tests/sweep.py [--designs 1,2] [--gl] [--out FILE.json]
node --test ecosystem/prototypes/shatter/designs/*/*.test.mjs
```

The first is the unit tests for the helpers (rng, easing, words, bags, meter numbers). The second
needs the server above running. At 390x844 and 1440x900 it checks: 0 console errors, all three
kinds play, each settles under 2.5 s, Done releases everything, reduced motion, tap-to-skip,
and slow-mo. `sweep.py` is the full pass: 375x812, 390x844, 320x568 and 1440x900, every design x
kind x seeds 3, 7, 21, plus live event listeners before and after, sideways overflow, the system
reduced-motion setting and tap-to-skip (about 25 min). Headless Chrome has no GPU, so add `--gl`
for software WebGL to test design 4's WebGL path.
