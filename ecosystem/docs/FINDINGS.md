# Phase 1 findings (short version)

Written 2026-12-14. The long notes are `findings/app.md` and `findings/stat-check.md`.
The council verdicts are in `council/`.

## 1. The app today

- **How it is built.** Plain HTML pages, classic scripts that each put one object on `window`,
  plain CSS. No framework, no build step, no npm. `tools/build-site.js` only copies files into
  `dist/`. It now skips `ecosystem/`.
- **Backend.** Supabase: Postgres with row level security on every table, Auth, Storage, Edge
  Functions. Points, ranks and streaks are always worked out on the server.
- **Look.** `css/havoc.css`: black ground, amber for you (`--you`), blue for the rival
  (`--them`), Anton for headings, Hanken Grotesk for text, a 430 px phone column.
  Floodlight II (`zz-havoc/concept-11/`) is the reference.
- **Kit you can reuse.** `HavocUI`, `HM` (motion), `HavocCrack`, `FL_SCENE`, `FL_ICON`. They load
  on a plain page and need no Supabase.
- **What already counts as progression.** Ranked (RP and ranks, worked out by `ranked_walk()`
  from the logs), duels, the streak, badges with no points, and a legacy XP number nobody should
  build on.
- **Anti-cheat already there.** Sets and workouts only on the day, at most 300 sets a day,
  weigh-ins 20 to 400 kg, unique award keys so a replay pays once, and award functions the
  browser cannot call.
- **Limits that shape everything.**
  - The CSP allows only scripts that carry the page nonce. No inline `onclick`.
  - `sw.js` caches files by `?v=`. A changed file needs a new `?v=` and new cache names.
  - Fonts come from Google Fonts.
  - SQL for duels, Ranked parts 1 to 3 and the saved week has not been run on the live project.

## 2. The old Stat Check

- One HTML file, 10 life-skill stats, 32 questions, every answer worth 10, 40, 70 or 100.
- **Keep:** the radar web, grades D to S, a class from the top two stats, quests for the weak
  stats, "+N since last time", the logic puzzles, "Copy my stats".
- **Fix:** it was written for one person (euros, school, creators, money paths). The
  best-sounding answer was always the top score. Only 3 questions per stat. No "not for me"
  answer. It showed progress. It had nothing about the body.

## 3. Product direction

- HAVOC becomes a self-improvement RPG, half body and half life, built on the gym app that exists.
- **Three engines, data one way only:** Assessment → Progression → Ecosystem. Real activity feeds
  Progression and Ecosystem. Nothing flows back. See `ARCHITECTURE.md`.
- **The ten stats** (council decision, `council/stats.md` section B):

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

  Kept from the Stat Check: Discipline, Grit, Logic, Charisma, Creativity.
  Merged: Communication into Charisma, Visual eye into Creativity.
  Removed: Tech, Business sense, Learning. There is no honest phone question for them.
  A "Career" pack may come later.
- **Money.** Nothing that wins is sold. No paid drops, no second currency. Premium stays
  cosmetic or about your own history.

## 4. Dependencies (what must happen first)

1. Run the Ranked and Duels SQL on the live project. Wars and Progression read from them.
2. Decide what happens to legacy XP. It is its own app decision.
3. Pilot the Stat Builder with real people before launch (`calibrated: false` until then).
4. Store links before the website's Download turns on (`website/js/config.js`).
5. Real legal pages before the website is hosted on its own.
6. Drops and guilds wait for Progression, because they read its snapshot.
