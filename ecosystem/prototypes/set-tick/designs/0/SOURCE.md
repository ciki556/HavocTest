# Where design 0 comes from

`set-tick.js` is an exact copy of the app's file. It is not edited.

| Copy here | From the app | Last app commit | SHA-256 (first 12) |
|---|---|---|---|
| `set-tick.js` | `js/motion/set-tick.js` | 22f78d2 | 7aba15306bc7 |

`set-tick.css` is the set-tick section of `css/havoc-motion.css` (lines 999 to 1038 at 22f78d2),
unchanged. (Its `.set-row.m-set-tick-row` rule never matches in the app either: the rows are `.wo-set`.)

`hm-shim.js` stands in for the app's `window.HM` (only `register`, `get`, `play`, `enabled`).
`index.js` maps the stage's contract onto `HM.play('set-tick', row, { bar, left, total })`, the
same call `js/workout.js` makes:

- `tick(row, ctx)` makes the app's call (with `ctx.bar` and `ctx.rest`, or no bar for the last set).
- `restStart` does nothing more: the app's call already starts the bar and its ring.
- `restTick` re-syncs the ring only when the numbers jumped (+15 s, slow-mo switched).
- `restEnd` buzzes 200 ms where the phone allows it, as `js/workout.js` does. No moment on screen.

Check the copy is still the same, from the repo folder:

```
shasum -a 256 js/motion/set-tick.js ecosystem/prototypes/set-tick/designs/0/set-tick.js
```
