# Moving the Stat Builder into the app

This is the short version. The full guide, with the SQL sketch, the adapter code, caching and
a test list, is `INTEGRATION.md`.

The core is already written the way the app is written: plain scripts, no build step.
Each file sets one frozen object on `window`. Moving it is mostly copying files.

## 1. Copy the files

| From `ecosystem/stat-builder/` | To the app |
|---|---|
| `bank.js` | `js/stat-bank.js` |
| `scoring-config.js` | `js/stat-config.js` |
| `engine.js` | `js/stat-engine.js` |
| `results-copy.js` | `js/stat-copy.js` |
| `results.js` | `js/stat-results.js` |
| `run.js` | `js/stat-run.js` |
| `adapter.js` | `js/stat-adapter.js` (rewritten, see step 2) |

Load them in this order: bank, config, engine, copy, results, run, adapter.
Nothing inside them needs to change. They read nothing from the page.

Then the screens: copy `app/*.js` to `js/stat-builder/` and `app/stat-builder.css` to
`css/stat-builder.css`. Do not copy `app/kit/`: point the page at the app's own `/css/havoc.css`,
`/css/havoc-motion.css`, `/js/havoc-icons.js`, `/js/scenes.js`, `/js/havoc-motion.js`,
`/js/motion/crack-geometry.js`, `/js/motion/crack.js` and `/js/havoc-ui.js`.
Change `assets/havoc-logo.png` to `/photos/havoc-logo.png?v=1` in `app/screens.js`, `app/app.js`
and `app/share.js` (the one constant `LOGO` in each). Load the dock as on any other page;
the page already keeps its space free. Hide the dock while a run is open (`data-screen` is
`question`, `trials`, `gate` or `reveal` on `<body>`).

## 2. Rewrite only the adapter

The adapter is the only part that touches storage. In the app, write a new adapter
with the same functions. `HavocStatAdapter.checkShape(yourAdapter)` lists any you missed.

| Function | Standalone (now) | In the app |
|---|---|---|
| `getContext()` / `setContext()` | localStorage | the same, it stays on the phone |
| `saveRun(result)` | localStorage history | call the Edge Function `stat-assessment-save` with the raw answers; the server scores again with the same `engine.js` and stores its own copy |
| `listRuns()` | localStorage, newest first, 24 max | `my_stat_assessments()` |
| `clearRuns()` | removes the history | the screen asks first, then deletes only the user's own rows |
| `startingProfile()` | first saved run whose answer check is not `low` | `my_starting_profile()` |
| `saveProgress` / `loadProgress` / `clearProgress` | localStorage, keyed by bank version | the same |
| `newAssessmentId()` | made on the phone | the same, or from the server |
| `on('assessment.completed', fn)` | fires after a save | the same |

`assessment.completed` sends `{ event, result, startingProfile }`.
The result follows `ecosystem/contracts/assessment-result.schema.json`.
The starting profile follows `ecosystem/contracts/character-seed.schema.json`.

## 3. The table (later)

`assessment_results`: user, assessment id, bank version, scoring version, raw answers,
result JSON, completed at. A user writes only their own row, once per run.
The stored result is the server's, worked out from the raw answers.

## 4. What it must never do in the app

- Give XP, RP, levels, ranks, loot, cards, titles or guild rewards.
- Write to any board or any other engine's table.
- Read activity, progression or ecosystem data.

Progression reads only `startingProfile()`. It freezes it once as the baseline and
never writes back. The Ecosystem engine never reads the Stat Builder at all.

## 5. What grows each stat later (Progression's job, not this one)

- STR from logged sets (records).
- END from cardio and session length.
- MOB from mobility sessions or tasks.
- AGI from sport sessions and balance tasks.
- REC from the sleep task and kept rest days.
- DIS from the streak and planned days done.
- GRT from duels finished and comebacks after a broken streak.
- LOG, CHA and CRE from self-reported quests only, marked self-reported in Progression too.

## 6. When you change something

- Change a question's words, options or points: bump `bank.version`.
  Saved paused runs from the old version are dropped, not moved over.
- Change any number in `scoring-config.js`: bump `config.version`.
- Then run `node ecosystem/stat-builder/tools/make-fixtures.mjs`, read the changes,
  and run the tests.
