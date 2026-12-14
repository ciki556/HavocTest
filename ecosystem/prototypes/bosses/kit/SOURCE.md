# Where the kit files come from

These are exact copies of the HAVOC app's own kit. They are not edited.
They are copied so the boss prototype runs on its own. Nothing links into the app folders.

Copied on 2026-12-14 from branch `havoc-ecosystem` (same files as `stat-builder/app/kit/`).

| Copy here | From the app | SHA-256 (first 12) |
|---|---|---|
| `havoc.css` | `css/havoc.css` | 10c32f652d5a |
| `havoc-icons.js` | `js/havoc-icons.js` | e6ab40248653 |
| `havoc-ui.js` | `js/havoc-ui.js` | 3ea253ba3394 |

The logo in `../assets/havoc-logo.png` is `photos/havoc-logo.png`, unchanged (53e38d764b60).

To check a copy is still the same, run from the repo folder:

```
shasum -a 256 css/havoc.css ecosystem/prototypes/bosses/kit/havoc.css
```
