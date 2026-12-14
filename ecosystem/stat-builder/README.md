# HAVOC Stat Builder

The Stat Builder asks 50 questions and turns the answers into ten character stats.
This folder holds the core (the questions, the scoring and the result) and the screens.

## How to open it

1. In the repo folder, start the local server: `python3 -m http.server 8123 --bind 127.0.0.1`
2. Open http://127.0.0.1:8123/ecosystem/stat-builder/ on your phone size or your computer.

It looks and works like a page of the HAVOC app. Your answers and sheets stay in this browser.

## The screens (`index.html` and `app/`)

| File | What it does |
|---|---|
| `app/app.js` | The flow: start, setup, the 50 screens, the gate, the reveal, the sheet, history. |
| `app/question.js` | One question: options, numbers with − and +, the optional timers, the kg / lb helper. |
| `app/screens.js` | Start, setup, the trials note, the gate, "Change an answer", history. |
| `app/sheet.js` | The character sheet, "How this was worked out" and the simulated app panel. |
| `app/radar.js` | The stat web. |
| `app/share.js` | The share card picture (saved to your device, never uploaded). |
| `app/timer.js` | The timers and beeps. |
| `app/dom.js` | Small helpers. |
| `app/stat-builder.css` | Only the styles the app's kit does not have. |
| `app/kit/` | Exact copies of the app's own kit (see `app/kit/SOURCE.md`). |
| `assets/havoc-logo.png` | The app's logo, unchanged. |

The screens never score. They only call `run.js`, `results.js` and `adapter.js`.
No screen shows how many questions there are or how many are left.

## How to click through it automatically

With the server running, from the repo folder:

```
python3 ecosystem/stat-builder/tools/click-through.py      # 3 test users at 390 and 1440 wide
python3 ecosystem/stat-builder/tools/keyboard-check.py     # keyboard only, and reduced motion
python3 ecosystem/stat-builder/tools/edge-check.py         # bad numbers, all way-out answers, damaged saved data
```

Screenshots land in `docs/shots/`.

## The ten stats

| Key | Stat | Side | Class |
|---|---|---|---|
| STR | Strength | Body | Juggernaut |
| END | Endurance | Body | Ranger |
| MOB | Mobility | Body | Monk |
| AGI | Agility | Body | Striker |
| REC | Recovery | Body | Phoenix |
| DIS | Discipline | Life | Machine |
| GRT | Grit | Life | Tank |
| LOG | Logic | Life | Strategist |
| CHA | Charisma | Life | Captain |
| CRE | Creativity | Life | Idea Smith |

## The files

| File | What it holds |
|---|---|
| `bank.js` | The 50 questions, their answers and points. Data only. |
| `scoring-config.js` | Every scoring number. Data only. |
| `engine.js` | The scoring. It only does maths. No screen, no storage. |
| `results-copy.js` | The words on the sheet: anchors, quests, notes. Data only. |
| `results.js` | Turns a scored result into the sheet's text. |
| `run.js` | One run through the 50 screens: next, back, change an answer. |
| `adapter.js` | Saves results on this phone. In the app it will use your account instead. |
| `samples/sample-output.json` | A real result, for the "average" test user. |
| `tests/` | The checks. |

## How to run the checks

You need Node (version 20 or newer). Nothing to install.

From the repo folder, run:

```
node --test ecosystem/stat-builder/tests/
```

To rebuild the sample result:

```
node ecosystem/stat-builder/tools/make-sample.mjs
```

The test users and their saved results come from `tools/make-fixtures.mjs`.
Only run it on purpose, after changing a question or a number, and look at what changed.

## Rules it keeps

- It never gives XP, levels, ranks, loot or rewards.
- Every result says it is self-reported and not yet checked against real users.
- It never claims a medical or fitness verdict.
- Any change to a question bumps the bank version. Any change to a number bumps the config version.
- The second council review (fixes and what was rejected) is in `../docs/council/stats-review.md`.
