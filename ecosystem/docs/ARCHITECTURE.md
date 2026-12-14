# HAVOC: the three engines

This is the plan every builder follows. It says what each engine does, what it must never do,
how data moves between them, and where each would live in the app later.

Sources: `docs/BRIEF.md`, `docs/council/stats.md`, `docs/council/rpg.md`,
`docs/council/drops.md`, `docs/findings/app.md`. The data contracts are in `ecosystem/contracts/`.

## 1. The short version

- There are three engines. Each one has its own data and its own rules.
- Data moves one way only: **Assessment → Profile → Progression → Ecosystem.**
- Real activity (sets, workouts, ticked tasks) feeds Progression. Ecosystem may also read it.
- Nothing ever flows back. No engine changes another engine's data.
- Each engine talks to the next one through a fixed contract, a JSON file with a schema.
- Anything that counts against other people is worked out on the server.

## 2. The engines

### System 1: Stat Assessment Engine (the Stat Builder)

**What it does**
- Holds the 50-question bank (`bank.js`, version `1.1.0`).
- Holds every scoring number (`scoring-config.js`, version `1.1.0`).
- Scores answers into ten stats, a class, strengths, weak spots and notes (`engine.js`, pure).
- Keeps your past runs (history) and shows the character sheet.
- Builds the **starting profile**: the frozen stats Progression begins from.

**The ten stats** (radar order, fixed keys):
`STR` Strength, `END` Endurance, `MOB` Mobility, `AGI` Agility, `REC` Recovery (body);
`DIS` Discipline, `GRT` Grit, `LOG` Logic, `CHA` Charisma, `CRE` Creativity (life).

**It must never**
- Award or change XP, RP, Level, rank, growth, loot, cards, titles or guild rewards.
- Write to any board or any other engine's table.
- Read activity, progression or ecosystem data.
- Claim a medical, fitness or IQ verdict, or say "tested", "verified" or "accurate".

**Its output:** `havoc.stat-assessment/1` (the result) and `havoc.starting-profile/1`
(the seed). Every result says `selfReported: true` and `calibrated: false` for now.

### System 2: RPG Progression Engine

**What it does**
- Takes the starting profile once and freezes it as your **baseline**.
- Grows each stat from verified activity: baseline + growth, capped at 100, never down.
- Works out **Level** (1 to 100, lifetime) from raw growth.
- Runs personal **quests** (daily pick, weekly three, season path) and titles from them.
- Owns **Ranked**: RP and ranks, exactly as they work today.
- Works out the anti-cheat tiers (casual, competitive, valuable, under review).
- Publishes a **character snapshot** for Ecosystem.

**It must never**
- Change or re-score an assessment result. It only reads the seed.
- Read raw assessment answers.
- Trust a "done" button. Growth comes only from logged or ticked data.
- Read anything Ecosystem owns (guilds, wars, drops, cards, loadout).
- Pay RP for anything new. RP rules stay as Ranked has them.

**Its output:** `havoc.character-snapshot/1` (file `progression-snapshot.schema.json`).

### System 3: RPG Ecosystem Engine

**What it does**
- Guilds, roles, joining, the weekly objective, Guild weeks kept, banner pieces.
- Guild wars: weekly score, pairing, Shadow wars, roster freeze, nudges, war record.
- Boards: Friends, Guild, Region, Global, Guilds.
- Drops and cards: Vault, prints, Fuse, sets, Moment, Rank, Rival and Mythic cards.
- Cosmetics and the **loadout**: equipped title, frame, banner, nameplate, shelf.
- Inspecting another member.

**It must never**
- Write to activity logs, stats, growth, Level, RP, rank, streak, duels or the assessment.
- Read assessment results or answers. Not even for cards.
- Give anything that changes a score. Every reward is cosmetic, with no effects.
- Sell drops, prints, fuses or anything random.
- Show the pace bar, bodyweight, age or sex of anyone.

**Its output:** `havoc.ecosystem-reward/1`. Only Ecosystem screens read it.

### The activity layer (not an engine)

This is the app as it is today: `set_logs`, `calendar_logs`, `daily_task_awards`,
`training_layouts`, the streak, savers, holidays and duel scoring. Its guard triggers already
stop back-dated logs and more than 300 sets a day. It turns rows into
`havoc.activity-event/1` events. Both Progression and Ecosystem read these events.
No engine writes them.

## 3. Data flow

```mermaid
flowchart LR
  subgraph S1["System 1: Assessment"]
    BANK[bank.js + scoring-config.js] --> ENG[engine.js score]
    ENG --> RES[(assessment result<br/>havoc.stat-assessment/1)]
    RES --> SEED[startingProfile<br/>havoc.starting-profile/1]
  end
  subgraph ACT["Activity layer (today's app)"]
    LOGS[(set_logs, calendar_logs,<br/>daily_task_awards, streak, duels)] --> EVT[activity events<br/>havoc.activity-event/1]
  end
  subgraph S2["System 2: Progression"]
    BASE[(baseline, frozen)] --> GROW[growth, Level, quests]
    RANKED[Ranked RP + ranks]
    GROW --> SNAP[(character snapshot<br/>havoc.character-snapshot/1)]
    RANKED --> SNAP
  end
  subgraph S3["System 3: Ecosystem"]
    GUILD[guilds + wars] --> REW[(rewards<br/>havoc.ecosystem-reward/1)]
    DROPS[drops + cards] --> REW
    BOARDS[boards + inspect]
  end
  SEED --> BASE
  EVT --> GROW
  EVT --> RANKED
  SNAP --> GUILD
  SNAP --> DROPS
  SNAP --> BOARDS
  EVT --> GUILD
  EVT --> DROPS
```

The same in plain text:

```
  Assessment ──seed──▶ Progression ──snapshot──▶ Ecosystem
                           ▲                        ▲
                           │ activity events        │ activity events
                           └──── activity layer ────┘
  No arrow ever points back to the left.
```

## 4. Rules that stop circles

1. An engine only imports its own files and the contract it reads. No shared calculation code.
2. Each contract has one producer. Only that engine writes it.
3. Contracts are read-only for consumers. A consumer keeps its own copy if it needs one.
4. Events are never edited. A mistake is fixed by a new `withdrawn` event that points to the old one.
5. Every award has a unique key (user, source, ref), so a replay pays once.
6. Ecosystem stores what it needs from a snapshot (for example "rank card for Silver given").
   It never asks Progression to change.

## 5. Rulings where the councils disagreed

The architect settles these. Builders follow this section.

| Clash | Ruling |
|---|---|
| RPG council: baseline is "the first official run, one per 28 days". Stats council rejected the 28-day official run. | No 28-day rule. The baseline is the run `startingProfile()` returns: the first saved run whose answer check is not `low`. Later runs are a blue ghost outline only. A later non-`low` run may fill a `?` stat once, never a rated one. |
| RPG council: "the only currency is Shards from Initiative 2". Drops council rejected Shards. | No currency anywhere. Fuse replaces crafting. |
| Brief lists quests under Ecosystem. RPG council put personal quests in Progression. | Personal quests are Progression (they pay growth). Guild objectives and war honours are Ecosystem. |
| RPG council put `equippedTitle` in the snapshot, and the loadout in Ecosystem. | Ecosystem owns the loadout, so the snapshot does not carry `equippedTitle`. Progression lists the titles it earned; Ecosystem lists its own; the equip screen shows both. |
| Duels pay RP today (`ranked_duel_award`), so a social feature writes into Progression. | The duel **score** is worked out from `set_logs` by `duel_week_score()`. That is activity. It becomes a `duel_finished` event. Progression pays RP and Grit from the event. The duel **wrapper** (challenge, pairing, push) is Ecosystem. No Ecosystem table is read by Progression. |
| Drops needs `rank_reached` and `season_ended`, which come from Progression. | They are `milestones` inside the snapshot, each with a unique id. |
| Task outline asked for `stats` as a list and `flags {consistency, inflation}`. Stats council decision 41 has `stats` as an object by key and `calibration`. | Decision 41 stands. The contract adds `key`, `name`, `domain`, `confidenceValue` (0 to 1) on each stat, plus `locale`, `profile {strengths, weaknesses, suggestions}`, `flags {consistency, inflation}` and `disclaimer` at the top. These are additions, allowed in `/1`. `overall` is a number, never called a Level. |
| Stats decision 42 lists four fields for the starting profile. | The seed also carries `bankVersion`, `scoringVersion`, `calibrated` and `selfReported`, so Progression knows which scoring made the baseline. |

## 6. How this maps onto the app today

| Today in the app | Engine | What changes later |
|---|---|---|
| Ranked: RP, ranks, placement, top 100 (`ranked_rules()`, `ranked_walk()`) | Early Progression | Nothing in the rules. It sits beside the new stats, growth and Level. |
| Legacy XP (`profiles.xp`, `level`, `xp_spent`, XP shop) | None | Never read or written by the new engines. Retiring it is a separate app decision. |
| Achievements (badges, no points) | Progression | Can become milestones. |
| Duels | Score = activity layer. Wrapper = early Ecosystem. | Settlement emits a `duel_finished` event. |
| Events (`js/events.js`, no data yet) | Early Ecosystem | Good home for season events and event drops. |
| Streak, savers, holidays (`streak_for()`) | Activity layer | Emits `streak_day`, `saver_used`, `holiday_day`. |
| Daily tasks (`daily_tasks`, `daily_task_awards`) | Activity layer (ticked) | Emits `habit_done`. Habit tracks reuse it. |
| Friends, feed, chats | Social, outside the engines | Guilds use the existing chats and report flow. |

## 7. Where each engine would live in the app

The app has no build step and no modules. Each engine ships as classic scripts, each an IIFE
that sets one frozen object on `window`, like the rest of the app.

### System 1, Assessment
- Browser: `js/stat-bank.js`, `js/stat-config.js`, `js/stat-engine.js`, `js/stat-copy.js`,
  `js/stat-adapter.js`, a page `html/stat-builder.html`.
- Tables: `assessment_results` (user, assessment id, bank version, scoring version, raw answers,
  result JSON, completed at). The user writes only their own row, once.
- Save path: an Edge Function `stat-assessment-save` re-scores the raw answers with the same pure
  engine (it loads in Node and Deno), then calls the revoked RPC `stat_assessment_store()`.
  Read RPCs: `my_stat_assessments()`, `my_starting_profile()`. Full guide:
  `ecosystem/stat-builder/INTEGRATION.md`.
- Not competitive, so the browser score is fine to show. The stored score is the server's.

### System 2, Progression
- Browser (display only): `js/character.js`, `js/quests.js`, the existing `js/ranked.js`.
- Tables: `character_baselines` (one per user, frozen), `character_growth` (one row per gain,
  unique `user, stat, source, ref`), `character_quests`, `habit_tracks` (max 3),
  `weekly_activity` (built at week end), plus the existing `ranked_*` tables.
- RPCs: `progression_rules()` JSON of every number, `character_walk(user)` that replays growth
  from events (same idea as `ranked_walk()`), revoked `progression_award()`,
  `my_character_snapshot()`, `character_snapshot(user)` for Ecosystem.
- Server-authoritative. The browser never sends a stat, a Level or an amount.

### System 3, Ecosystem
- Browser (display only): `js/guilds.js`, `js/wars.js`, `js/boards.js`, `js/vault.js`,
  `js/cards.js`.
- Tables: `guilds`, `guild_members`, `guild_wars`, `guild_war_weeks`, `guild_objectives`,
  `ecosystem_rewards` (unique `user, source_type, source_ref`), `loadouts`.
- RPCs: `ecosystem_rules()` and `drop_rules()` JSON, revoked `drop_award()` and
  `ecosystem_award()`, `drop_fuse()`, `guild_join()`, `guild_leave()`, `war_settle()`
  (Monday 12:00 UTC), board functions.
- Server-authoritative for wars, boards and drops. Prints are decided by an HMAC on the server
  when the drop is earned.

## 8. Versioning

- Every contract has a `schema` id ending in `/1`. Adding a field is fine. Removing or renaming
  a field needs `/2`, and consumers must read both for a while.
- **Assessment:** `bankVersion` changes when any question, option or point value changes.
  `scoringVersion` changes when any number in the config changes. A saved run of another bank
  version is dropped, not migrated. Old results stay readable forever.
- **Progression:** `rulesVersion` on every snapshot. A rules change replays from events, so the
  same events always give the same answer for a given version.
- **Ecosystem:** `rulesVersion` on every reward. Rewards already given are never taken back
  because the rules changed.
- **Activity events:** `havoc.activity-event/1`. New event types may be added; consumers ignore
  types they do not know.

## 9. Testing each engine alone

- **Assessment:** `node --test ecosystem/stat-builder/tests/` (72 tests), ten fixture users,
  byte-identical output for the same input. No DOM, no clock, no random. Browser checks:
  `stat-builder/tools/click-through.py`, `keyboard-check.py`, `edge-check.py`.
- **Progression and Ecosystem (RPG mockup):** `node --test ecosystem/prototypes/rpg/tests/`
  (64 tests). `boundaries.test.js` freezes the sample assessment and fails if anything writes
  into it, or if `js/progression/` and `js/ecosystem/` import each other.
- **Drops (Ecosystem):** `node --test ecosystem/prototypes/drops/tests/` (41 tests: 34 rule
  checks, 7 contract checks). `tests.html` runs the 34 rule checks in a browser.
- **Website:** `node --test ecosystem/website/tests/` (10 tests). It imports no engine.
- **Contracts:** `node ecosystem/contracts/tools/validate.mjs` checks every example against its
  schema. Builders should run their sample outputs through it too:
  `node ecosystem/contracts/tools/validate.mjs <schema> <file>`.

## 10. In the prototypes

- The Stat Builder simulates the app through `HavocStatAdapter` (localStorage).
- The RPG and Drops mockups use `source.system: "mock"` and `verification: "simulated"`.
  A real engine must refuse both.
- Every prototype screen carries a "Simulated" or "Sample data" tag.

## 11. Where each piece was actually built

What exists in `ecosystem/` today, and how it differs from the council file lists.

| Engine | Folder | Files | Notes |
|---|---|---|---|
| System 1 | `stat-builder/` | `bank.js`, `scoring-config.js`, `engine.js`, `results-copy.js`, `results.js`, `run.js`, `adapter.js`; screens in `app/` | Classic scripts, one frozen global each (`HavocStatBank`, `HavocStatConfig`, `HavocStatEngine`, `HavocStatCopy`, `HavocStatResults`, `HavocStatRun`, `HavocStatAdapter`). Screens are in `app/`, not `ui/`. The app kit is copied into `app/kit/` (see `app/kit/SOURCE.md`). Class names and lines live in `bank.classes`, so changing one bumps the bank version. |
| System 2 | `prototypes/rpg/js/progression/` | `character.js`, `growth.js`, `quests.js`, `eligibility.js`, `config/` | ES modules (mockup only). Reads only the seed from `js/seed/starting-profile.js`, a stand-in for System 1's `startingProfile()`. |
| System 3 | `prototypes/rpg/js/ecosystem/` | `guilds.js`, `wars.js`, `boards.js`, `config/` | ES modules. Never imported by Progression (a test checks). |
| System 3 | `prototypes/drops/js/engine/` | `drops-engine.js`, `collection.js`, `roll.js`, `dates.js`, `contract.js` | `contract.js` is the only door: it reads `havoc.activity-event/1` and the snapshot milestones, and writes `havoc.ecosystem-reward/1`. It refuses `simulated` events unless called with `{ prototype: true }`. |
| none | `website/` | `index.html`, `js/`, `css/` | Loads no engine code. Its Stat Builder chapter is a screenshot only. |

No folder imports code from another folder. Shared shapes live only in `contracts/`.
