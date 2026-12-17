# Design 5: Combo meter

Game feel for logging sets. Each ticked set adds to a combo for the exercise (x1, x2, x3), the rest
is a cooldown that charges up, and the end of the rest flashes READY like an ability coming back.

## What plays

**Tick** (about 630 ms, the last set of a card too). Never takes taps.
- The check takes a hit: it punches in and out (260 ms) and a light flash fades off it.
- 7 sparks fly out of the check (seeded angles, so every tick looks a little different; 5 on slow phones).
- A charge wash runs across the row, under its numbers.
- The combo number pops BESIDE the check (never over it, so the tick stays seen): x1, x2, x3, a
  little bigger each set. At 210 ms it zips up the tick column into the meter's label. It sits on
  its own layer above the rest's dimming veil, so it stays bright when the rest starts.
- At 390 ms the meter takes it: the label ("x2" over the tick column) pops, the fill grows to the
  new count (one part per set) with a glint on its edge. The number causes the meter to move.
- **Last set of the card**: 12 longer sparks, a wave off the check, "x3" with FULL COMBO under it,
  a light sweep over the whole card, the meter flexes and reads FULL x3. Still under 700 ms.

The meter stays on the card. An untick shrinks it at once; a fresh card or 0 sets done removes it.

**Rest**: the bar rises into place; a cooldown ring (a bolt in a ring) appears before "Rest" and
charges clockwise as the rest runs out. The big clock never moves. In the last 3 seconds the ring
gives one small pulse a second. +15 s and slow-mo re-sync the ring at once. The ring is drawn
8 times a second (a `steps()` easing), not 60: it moves under 1 px a second on a 90 s rest, and a
stroke repaint all rest long is wasted battery.

**Rest done** (about 790 ms): the bar flashes amber and fades to its dark look (the flash sits
under the bar's text and the Tick button, so they are readable from the first frame), a light runs across
the Tick button, a ring blooms off it and off the next set's check, and READY rises over the button
and goes. Buzz `[18, 50, 30]` where the phone allows. **Skip**: a short quiet amber fade (200 ms).

**Reduced motion**: the meter and label change at once, nothing moves on the row, the ring is drawn
at once and steps once a second, no rise, pulse or flash.

## Files

- `index.js`: the contract (meta, tick, restStart, restTick, restEnd, destroy).
- `tick-burst.js`: the tick. `combo-meter.js`: the meter on the card. `cooldown.js`: the rest ring, READY, Skip.
- `style.js`: the looks as one `<style>` (in on first use, out on destroy). `dom.js`: small helpers.
- `test/check.py`: every check of `tests/check_stage.py` on design 5, plus `--frames`
  (saves `docs/frames-5-*.png`). `test/registry.js`: `stage/registry.js` with 5 added; the check
  serves it in place of the real one, so it runs before 5 is in `DESIGN_NUMBERS`.

To show it in the picker, add 5 to `DESIGN_NUMBERS` in `stage/registry.js`.

## Checked (headless Chrome, Mac, no GPU)

```
python3 ecosystem/prototypes/set-tick/designs/5/test/check.py --frames
```

390x844 and 1440x900: PASS, 0 console errors. Tick 616 to 633 ms, rest done 783 to 799 ms,
60 fps, worst frame 16.8 ms, 0 long frames. Auto 10 sets: first 3 and last 3 average the same,
nothing left (bags, animations, canvases, nodes). Reduced: tick 0 ms, ring steps. Next tap free at
100 ms. Slow-mo x4: tick about 2460 ms.
