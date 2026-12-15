# Where design 0 comes from

`crack.js` and `crack-geometry.js` are exact copies of the app's files. They are not edited.

| Copy here | From the app | Last app commit | SHA-256 (first 12) |
|---|---|---|---|
| `crack-geometry.js` | `js/motion/crack-geometry.js` | 22f78d2 | 02d968d33bb9 |
| `crack.js` | `js/motion/crack.js` | 22f78d2 | 767e93b872e3 |

`crack.css` is the crack section of `css/havoc-motion.css` (lines 525 to 632 at 22f78d2), unchanged,
plus the `.k-btn` button rules from `css/havoc.css`, scoped to `.m-crack-actions`.

`hm-shim.js` stands in for the app's `window.HM` (only `register`, `get`, `play`, `enabled`).
`index.js` adapts `HM.play('crack', el, opts)` to the stage's `play(target, opts)`:
the logo is `../../assets/havoc-logo.png`, Share only copies the text, `opts.reduced` switches the
motion off, and the overlay gets `data-shatter-root="0"` like every other design's.

Check a copy is still the same, from the repo folder:

```
shasum -a 256 js/motion/crack.js ecosystem/prototypes/shatter/designs/0/crack.js
```
