# The data contracts

A contract is the fixed shape of data one engine hands to another.
Each one is a JSON Schema file (draft 2020-12) with an example in `examples/`.
The full plan is in `../docs/ARCHITECTURE.md`. How the Stat Builder plugs into the app:
`../stat-builder/INTEGRATION.md`.

Data moves one way: Assessment → Progression → Ecosystem. Nothing goes back.

| Contract | Schema id | Made by | Read by |
|---|---|---|---|
| `assessment-result.schema.json` | `havoc.stat-assessment/1` | Stat Builder (System 1) | Stat Builder screens. Progression only through the seed. |
| `character-seed.schema.json` | `havoc.starting-profile/1` | Stat Builder, `startingProfile()` | Progression (System 2), once |
| `activity-event.schema.json` | `havoc.activity-event/1` | The app's logs, on the server | Progression and Ecosystem |
| `progression-snapshot.schema.json` | `havoc.character-snapshot/1` | Progression | Ecosystem (System 3) |
| `ecosystem-reward.schema.json` | `havoc.ecosystem-reward/1` | Ecosystem | Ecosystem screens only |

Who uses which contract today, in the prototypes:

| Contract | Written by | Read by | Checked by |
|---|---|---|---|
| Assessment result | `stat-builder/engine.js` | `stat-builder/results.js` and screens; `prototypes/rpg/js/seed/` (the example) | `stat-builder/tests/engine.test.js`, `rpg/tests/contracts.test.js` |
| Character seed | `stat-builder/adapter.js` `startingProfile()`; the RPG stand-in in `rpg/js/seed/` | `prototypes/rpg/js/progression/` | `stat-builder/tests/adapter.test.js`, `rpg/tests/contracts.test.js` |
| Activity event | the mock backends (`source.system: "mock"`) | `rpg/js/progression/`, `drops/js/engine/contract.js` | `rpg/tests/contracts.test.js`, `drops/tests/contract.test.mjs` |
| Character snapshot | `rpg/js/progression/character.js` | `rpg/js/ecosystem/`, `drops/js/engine/contract.js` (milestones only) | `rpg/tests/contracts.test.js`, `drops/tests/contract.test.mjs` |
| Ecosystem reward | `rpg/js/ecosystem/`, `drops/js/engine/contract.js` | their own screens | `rpg/tests/contracts.test.js`, `drops/tests/contract.test.mjs` |

Each folder keeps its own copy of what it needs. No folder imports another folder's code.

## Assessment result

What the Stat Builder gives back after the 50 questions.
- Ten stats by key: `STR END MOB AGI REC` (body) and `DIS GRT LOG CHA CRE` (life).
- Each stat has a score 0 to 100 (or `null` when unrated), a grade S to D (or `?`),
  a confidence word and number, and the items that made it.
- Also: Body, Life, Overall, the class, strengths, weak spots, quest ids, notes,
  the answer check, and the versions of the questions and the scoring.
- It always says `selfReported: true`. It holds no XP, Level, RP or rewards.

## Character seed

The small part of one result that Progression may keep: each stat's score and confidence.
- It comes from the first saved run whose answer check is not `low`.
- Progression freezes it as the baseline. An unrated stat starts at 35 and shows `?`.
- The schema blocks extra fields, so XP or a Level cannot slip in.

## Activity event

One fact about what someone did, worked out on the server from the app's logs.
- Types: `workout_done`, `habit_done`, `rest_day`, `streak_day`, `saver_used`, `holiday_day`,
  `lift_best`, `duel_finished`, `week_closed`, `withdrawn`.
- `verification` says how much to trust it: `logged` (from guarded logs), `ticked`
  (a task ticked on the day, self-ticked), `simulated` (prototypes only, real engines refuse it).
- Events are never edited. A mistake gets a `withdrawn` event.

## Character snapshot

What Ecosystem may see about a person's character at one moment.
- Level, each stat's baseline and value, "+N this month", where growth came from,
  rank, RP, season facts, titles, milestones (rank reached, season ended) and the
  anti-cheat tiers.
- No pace bar, bodyweight, age, sex or assessment answers. No equipped items
  (the loadout belongs to Ecosystem).

## Ecosystem reward

One cosmetic thing Ecosystem gives: a drop, card, title, frame, banner, nameplate colour,
banner piece, trophy piece or honour.
- `cosmetic` is always `true`. `effects` is always empty. `transferable` is always `false`.
- Each reward has a unique key from who got it and why, so it pays once.

## Checking a file

From the repo root, with Node only (nothing to install):

```
node ecosystem/contracts/tools/validate.mjs
node ecosystem/contracts/tools/validate.mjs ecosystem/contracts/assessment-result.schema.json my-output.json
```

The first line checks every example. The second checks one file of your own.

## Changing a contract

- Adding a field: fine, keep `/1`.
- Removing or renaming a field: make a `/2` and keep reading `/1` for a while.
