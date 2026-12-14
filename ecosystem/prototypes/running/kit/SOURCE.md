# Where the kit files come from

These are exact copies of the HAVOC app's own kit. They are not edited.
They are copied so the running prototype runs on its own, without the app around it.

Copied on 2026-12-14 from branch `havoc-ecosystem`.

| Copy here | From the app | Last app commit | SHA-256 (first 12) |
|---|---|---|---|
| `havoc.css` | `css/havoc.css` | 427d0c5 | 10c32f652d5a |
| `havoc-icons.js` | `js/havoc-icons.js` | 22f78d2 | e6ab40248653 |
| `havoc-ui.js` | `js/havoc-ui.js` | 8e32b2c | 3ea253ba3394 |

The logo in `../assets/havoc-logo.png` is `photos/havoc-logo.png`, unchanged.

To check a copy is still the same, run from the repo folder:

```
shasum -a 256 css/havoc.css ecosystem/prototypes/running/kit/havoc.css
```
