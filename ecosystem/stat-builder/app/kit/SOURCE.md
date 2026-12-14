# Where the kit files come from

These are exact copies of the HAVOC app's own kit. They are not edited.
They are copied so the Stat Builder runs on its own, without the app around it.

Copied on 2026-12-14 from branch `havoc-ecosystem`.

| Copy here | From the app | Last app commit | SHA-256 (first 12) |
|---|---|---|---|
| `havoc.css` | `css/havoc.css` | 427d0c5 | 10c32f652d5a |
| `havoc-motion.css` | `css/havoc-motion.css` | 22f78d2 | b60eaa75c004 |
| `havoc-icons.js` | `js/havoc-icons.js` | 22f78d2 | e6ab40248653 |
| `scenes.js` | `js/scenes.js` | 22f78d2 | 929d465cfd18 |
| `havoc-motion.js` | `js/havoc-motion.js` | 22f78d2 | b18b45035b1c |
| `havoc-ui.js` | `js/havoc-ui.js` | 8e32b2c | 3ea253ba3394 |
| `crack-geometry.js` | `js/motion/crack-geometry.js` | 22f78d2 | 02d968d33bb9 |
| `crack.js` | `js/motion/crack.js` | 22f78d2 | 767e93b872e3 |

The logo in `../../assets/havoc-logo.png` is `photos/havoc-logo.png`, unchanged.

## When moving into the app

Delete this folder and point the page at the app's own files instead
(`/css/havoc.css`, `/js/havoc-ui.js` and so on). Nothing in `app/*.js` needs to change.

## Keeping them in step

If the app's kit changes, copy the files again and update the table.
To check a copy is still the same, run from the repo folder:

```
shasum -a 256 css/havoc.css ecosystem/stat-builder/app/kit/havoc.css
```
