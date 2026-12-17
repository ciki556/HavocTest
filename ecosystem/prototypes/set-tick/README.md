# Set tick: test stage

A test page for the moments in the workout logger: ticking a set, the rest that starts after it,
and the end of the rest (time to lift again). Modelled on `../shatter/`: same picker, `?d=N`,
Slow-mo x4, Reduced motion and a frame meter. Design 0 is the app's current set-tick. New designs
plug in as `designs/<n>/`; five are built (1 to 5), see below.

## The designs

Pictures of every design (tick, rest, last seconds, rest end): `docs/sheet.png`. More frames per
design: `docs/frames-<n>-*.png`.

- **0 Current**: the app today. Check pop, ripple, the row settles, the rest bar rises, the ring drains. No rest-end moment on screen.
- **1 Forge strike**: the check stamps in white-hot with sparks and heat runs along the row; the rest bar is an ingot that cools; the end flashes white-hot with a spark ring and LIFT. (Ties to Forge, the duels moment.)
- **2 Charge**: a blue-white arc snaps along the row edge; the rest ring recharges with small crackles; the end is a full-charge pulse with a bolt across the bar. (Ties to Lightning split, rank ups.)
- **3 Glass stamp**: the check lands like a stamp on glass, micro-cracks race out and seal, a glint sweeps the row; the rest is a narrowing beam of light; the end flares with a soft shock ring. (Ties to Floodlight glass.)
- **4 Pulse**: the row thumps and a heartbeat line runs into the check; the rest ring breathes slowly ("breathe in"), the beat quickens in the last 3 s ("get ready") and the ring snaps full.
- **5 Combo meter**: each set adds to a combo (x1, x2, x3 FULL COMBO) with a number pop and a meter across the card; the rest is a cooldown ring that charges up; the end flashes READY.
- **6 Forge combo**: 1 with the combo of 5: the combo number (x1, x2, x3) is stamped beside the check like hot metal and glows hotter, with more sparks, as the combo grows; a heated bar across the card fills one part per set; all sets done adds FULL COMBO, a ring of sparks and a heat sweep over the card; the rest is 1's ingot (it lands as hot as the combo), the end is 1's LIFT. Frames: `docs/frames-6-*.png` (`designs/6/test/frames.py`), sheet row: `docs/sheet-6.png` (`designs/6/test/sheet.py`).

### How to compare

Open the stage, tap the numbers in the strip (`Now`, 1 to 5) and tick a few sets with **Rest 10 s**.
Then try **Slow-mo x4** for the tick itself, **Rest done now** for the end moment, and the
**Auto: tick 10 sets** run to feel it 10 times in a row (the real test: is it still nice by set 20?).
`?d=N&rest=10` opens one design straight away; **Reduced motion** shows the still version.

### What variations would change

- Colour: every design uses amber `--you`; a blue `--them` or rank-colour version is a token swap.
- Strength: spark/crack/particle counts and the glow size are named constants at the top of each
  design's tick file; fewer for a calmer feel, more for the last set of an exercise.
- Rest end: the end word (LIFT, READY) and the haptic can be switched off on their own, keeping the
  rest quiet and only the tick loud.
- Mixing: the tick of one design and the rest/end of another can be combined (the hooks are separate).

### Cost

All designs: tick 400 to 630 ms, rest end 690 to 800 ms, 60 fps, worst frame 16.8 ms, 0 long
frames over the 10-set run, nothing left after (headless Chrome on a Mac, no GPU). DOM parts move
with transform and opacity only; canvases (1 sparks, 2 arcs, 4 heartbeat line) are small, DPR
capped at 2 and released after each moment. During the rest only the clock text and one ring or
bar change, a few times a second, so the rest costs about the same as today.

| Design | Tick ms | Rest end ms |
|---|---|---|
| 0 Current | 605 to 632 | none |
| 1 Forge strike | about 603 | about 782 |
| 2 Charge | 542 to 550 | 684 to 700 |
| 3 Glass stamp | 407 to 432 | 784 to 799 |
| 4 Pulse | about 602 | about 762 |
| 5 Combo meter | 626 to 633 | 783 to 799 |
| 6 Forge combo | 602 to 608 | 781 to 784 |

## Open it

From the repo folder:

```
python3 -m http.server 8123 --bind 127.0.0.1
```

Then open http://127.0.0.1:8123/ecosystem/prototypes/set-tick/

- `?d=N` picks a design. `?rest=10|90` sets the rest. `?seed=N` fixes the seed.
- `?reduced=1` and `?slowmo=1` start with those on. `?auto=1` runs the 10-set test at once.
- Every page load gets fresh design files.

## The page

The screen is a copy of the workout logging screen (`html/workout.html` + `js/workout.js`,
logging view, styles copied into `stage/workout.css`): the day header with its segments, the
Bench press card (the scene folds to a strip after the first tick, as in the app), 3 set rows
(kg, reps, the tick), and the workout bar: the next set with Tick, the rest (next-set steppers,
the clock, +15 s, Skip, the drain line), then Finish workout once all 3 are ticked.

- Tap a row's tick, or Tick in the bar: the row ticks and the rest starts. Set 3 ticks with no rest.
  Tap a ticked row to untick it. Finish workout starts the card again.
- **+15 s** is new on this page (the app has only Skip today).
- The strip at the top: the design picker and the meter's last line (how long the moment took,
  average fps, the worst frame, frames over 20 ms; green or red against the budget).
- **Tools** (beside the column on a wide screen):
  - **Rest 10 s / 90 s**: the length of the next rest.
  - **Auto: tick 10 sets**: ticks 10 sets for real with 2 s rests that run out, a fresh card after
    every third set. Reports each tick's ms, the first 3 against the last 3 (it must not get slower),
    every rest-done ms, fps, the worst frame and what was left after (bags, running animations,
    canvases, nodes). PASS needs every tick within 700 ms, every rest-done within 900 ms, no
    errors and nothing left.
  - **Rest done now**: the rest runs out in 0.3 s, to see the end moment without waiting.
  - **Replay last tick**: plays the last tick's moment again on the same row.
  - **Next-tap test**: ticks set 1, and 100 ms later checks that set 2's tick and Skip are the
    top element under the finger, then ticks set 2.
  - **Reset**: a fresh card, and the design's `destroy()`.
  - **Slow-mo x4**: slows everything a design draws (rAF, `performance.now()`, `setTimeout`,
    Web Animations) and the rest clock with it. The meter keeps real time. CSS transitions are
    not slowed, so designs move things with WAAPI or a frame loop.
  - **Reduced motion**: acts like the system setting (also sets `html[data-motion="off"]`).

## The contract

Each design is `designs/<n>/index.js`, an ES module:

```js
export const meta = { n: 1, name: 'Short name', idea: 'One plain sentence.' };
export default {
  tick(row, ctx) { return promise; },
  restStart(bar, info) {},
  restTick(bar, info) {},
  restEnd(bar, info) { return promise; },
  destroy() {}
};
```

Add its number to `DESIGN_NUMBERS` in `stage/registry.js`. The registry checks all five are
functions and names what is missing.

The stage always draws the END state first and only then calls the design (the order
`js/workout.js` uses with `HM.play('set-tick', ...)`). A design adds motion on top; it never
changes the state, and the stage never waits for it, so the next tap is always free.

- `tick(row, ctx) -> Promise`: a set was ticked.
  - `row`: the `.wo-set` row, already `.is-done`; its button is `ctx.tick` (`.tick.wo-tick`).
  - `ctx`: `{ index, set, of, last, tick, bar, rest, seed, reduced }`
    - `index`: ticks since the page loaded (1, 2, 3 ...), for a variation that rotates.
    - `set`, `of`: set 2 of 3. `last`: true for the last set (no rest follows).
    - `bar`: the rest bar `.wo-bar.is-rest`, already painted, or `null` for the last set.
    - `rest`: `{ total, left }` in seconds, or `null`.
    - `seed`: a 32-bit number from the page seed and `index` (same seed, same tick).
    - `reduced`: true means no movement at all.
  - Resolves once the moment is over: within 700 ms (`TICK_BUDGET_MS`). It may be called again
    on another row before the last one has finished.
- `restStart(bar, info)`: called right after `tick` when a rest starts. `info: { total, left, hold, reduced }`.
  - The pause (as `js/workout.js`): the rest clock does not start at the tap. It starts 500 ms after
    the tick's moment (600 ms), so about 1.1 s after the tap (500 ms with reduced motion). Until then
    `left` stays at `total` and the clock shows the full rest standing still; `hold` is the seconds
    still to wait (0 once counting). The rest is shifted, not shortened. When the hold ends the stage
    sends one `restTick` with `jump: true`. Designs 0 and 6 wait for `hold` themselves; 1 to 5 drain
    from the tap and re-sync at that jump. `+15 s`, Skip, an untick or the next tick during the hold
    act as usual; Rest done now ends the hold at once.
- `restTick(bar, info)`: every 250 ms of the rest, after the stage has written the clock text
  (`.wo-clock`) and the drain (`--left` on `#woBar`). `info: { total, left, reduced, jump }`;
  `jump: true` means the numbers jumped (+15 s, Rest done now, Slow-mo or Reduced motion switched):
  re-sync anything you drew for the old numbers.
- `restEnd(bar, info) -> Promise`: the rest is over. `bar` is the NEW bar, already repainted
  (the next set with Tick). `info: { reason, total, reduced }`, `reason`:
  - `'done'`: it ran out. The end moment ("time to lift"). Resolves within 900 ms (`END_BUDGET_MS`).
  - `'skip'`: Skip. Keep it small or quiet.
  - `'restart'`: a new tick started a new rest (`tick` and `restStart` follow at once).
  - `'cancel'`: an untick, Reset or a design switch. Clean up, no moment.
  Every `restStart` is closed by exactly one `restEnd`.
- `destroy()`: release everything (Reset and design switch call it). After it: no node, canvas,
  listener, timer or animation of the design is left.

Rules: transform and opacity only for DOM parts; 60 fps on an iPhone 12-class phone; canvases
through `bag.canvas()` (DPR capped at 2, set to 0 x 0 on release); everything through a bag;
never cover the rows or the bar with anything that takes taps (`pointer-events: none`);
the clock stays readable and calm during the rest; with `reduced`: no movement, the state
changes at once and a ring steps once a second.

## Helpers: `stage/lib.js`

No DOM at load, so Node tests it.

| What | For |
|---|---|
| `rng(seed)`, `hashSeed(text)`, `range`, `pick` | seeded random numbers (mulberry32) |
| `clamp`, `lerp`, `progress`, `ease.*`, `bezier`, `CSS_EASE` | timelines; `CSS_EASE.expo` etc. match the app's curves |
| `COLORS`, `MAX_DPR`, `capDpr` | the HAVOC colours, the 2x pixel cap |
| `TICK_BUDGET_MS` (700), `END_BUDGET_MS` (900) | the budgets the meter and the checks use |
| `wholeSecondsLeft`, `clockText`, `restFraction` | the rest numbers the way the app shows them |
| `createBag()`, `liveBags()`, `settled(anims)` | cleanup: `add, on, timeout, loop, anim, node, canvas, release` |
| `isReduced()`, `setReducedOverride()` | the Reduced motion switch or the system setting |
| `haptic(pattern)` | `navigator.vibrate` where it exists; nothing on iOS Safari, never an error |
| `isSlowDevice()` | fewer particles on small phones |

## Files

- `index.html`: the stage page and the copied screen. `stage/stage.js` runs it.
- `stage/logger.js`: the test workout (rows, the bar, the rest timer) and the calls to the design.
- `stage/checks.js`: the auto run, the next-tap test, the leak count.
- `stage/registry.js`: the design list and the contract check.
- `stage/meter.js`, `stage/stats.js`, `stage/slowmo.js`: copied unchanged from `../shatter/stage/`.
- `stage/workout.css`: the app's tokens and logging styles (each stage change marked `stage:`).
- `stage/stage.css`: the strip, the tools, the layout.
- `designs/0/`: the current set-tick, copied unchanged (see `designs/0/SOURCE.md`).
- `assets/havoc-logo.png`: exact copy of the shatter stage's logo.

## Tests

```
node --test ecosystem/prototypes/set-tick/tests/
python3 ecosystem/prototypes/set-tick/tests/check_stage.py [--design 0] [--shots DIR] [--all-sizes] [--rest 10]
```

The first is the unit tests for `lib.js`, the meter numbers and the contract check. The second
needs the server above. At 390x844 and 1440x900 (with `--all-sizes` also 375x812 and 320x568) it checks: 0 console errors, tick under 700 ms
and the rest starts, +15 s, Skip, Rest done, the last set with no rest, reduced motion (instant,
no animation on the row, the ring steps), the next-tap test, slow-mo, the 10-set auto run with
nothing left behind, and no sideways overflow.

Design 0 today (headless Chrome on a Mac, no GPU): tick 600 to 630 ms, 60 fps, worst frame
16.8 ms, 0 long frames over 10 sets, no drift from the first 3 to the last 3, nothing left.
It has no rest-done moment on screen (only the 200 ms buzz the app makes).
