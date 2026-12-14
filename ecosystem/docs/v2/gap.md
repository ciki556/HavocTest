# v2 gap map (2026-12-14)

What exists, what the second brief (`docs/BRIEF-2.md`) adds, and what is missing.
Paths starting with `ecosystem/` are in this folder. Other paths are the app (read-only).
Andrija's answers in BRIEF-2 override the brief. They are:
- Running and bosses: working mocks to test on the phone, not the app.
- Camera rep counter: a local prototype, pose detection on the phone, no video leaves it.
- "10" means 10 running ideas built around the step counter. Not 10 designs per screen.
- Stat Builder and every feature here are app screens in the app's own look.
  Only the website is a separate surface.

## 1. The seven features

### Feature 1: showcase website

**Exists**
- `ecosystem/website/` is a working site. `index.html`, `css/site.css`, `js/phone3d.js`
  (three.js 0.170.0, phone built in code), `js/reel.js`, `js/chapters.js`, `js/config.js`
  (store links, all `null`), `js/ui.js` (Download off, Contact sheet marked PLACEHOLDER).
- Six chapters: Ranked, Workout, Duels, Profile, Home, Stat Builder (stamped NEW).
  Screens in `ecosystem/website/assets/screens/` (18 WebP files, `manifest.json`).
- Studies in `ecosystem/website/explore/` (3 directions, `DECISION.md`). Tests:
  `ecosystem/website/tests/site.test.mjs`. Verdict: `docs/council/website.md`.

**BRIEF-2 adds**
- Evaluate, do not rebuild.
- Screens that cycle should include stats, rewards and guilds, not only today's app.
- Extras to consider: live community stats, global player stats, current events, featured
  rewards, animated rank progression, "how HAVOC works", leaderboard preview.

**Missing**
- No chapter for rewards, guilds, bosses or running. The website council (decision 5 and
  "Postponed") only allows real app screens; Events and Drops chapters wait until they are in
  the app. A prototype screen would need a clear "Concept" stamp, like the Stat Builder chapter.
- Live or global stats: there are no real numbers to show. The council bans placeholder social
  proof. Any "live" panel must wait for real data.
- 3D speed never checked on a real phone or laptop (README "Known limits").
- No real Contact or legal pages. Store links are `null`.

### Feature 2: loot, drops and collectibles

**Exists**
- `ecosystem/prototypes/drops/`: a click-through mockup. Screens in `js/screens/`:
  `vault.js`, `reveal.js`, `collection.js`, `detail.js` (flip, Fuse, Share preview),
  `customise.js` + `profile-preview.js`, `history.js`, `swap.js` (parked), `odds.js`,
  `profile.js`, `tryit.js`. Three card styles in `styles.html`. Rules in `js/rules.js`,
  engine in `js/engine/`. 41 tests in `tests/`.
- Verdict: `docs/council/drops.md` (79 decisions).
- In the app: nothing. Achievements are badges with no points (`js/xp-system.js`,
  `profiles.achievements`).

**BRIEF-2 adds**
- Equipment, accessories, limited editions, mystery drops, event rewards, random rewards for
  challenges.
- Links to XP, RP, rank requirements, "drop tokens", premium cosmetics, event rewards.
- Mockups: inventory, loot opening, cards, item details, rarity, collection completion.

**Missing**
- **Event drops.** Postponed in the drops verdict ("Event drops through `js/events.js`, Two-Ink
  style"). No `boss_*` or `event_*` source in `contracts/ecosystem-reward.schema.json`.
- **Running drops.** No run or step event exists, so running gives no card today.
- **Equipment.** The verdict bans cards and items with stats or effects (rules 48 and
  "Rejected"). "Equipment" can only be cosmetic gear on the profile or avatar.
- **"Drop tokens".** Not built and against the verdict: a drop is the token. No currency.
- **Real habit drops are not possible yet.** A Habit drop needs sleep, water and one more task
  (rule 14). The app's `daily_task_list()` has only `sleep` and `water`
  (`supabase/daily-tasks-migration.sql`). The mockup's Steps, Meals, Stretch, Read tasks do not
  exist in the app.
- A cosmetics inventory (skins, backgrounds, effects) next to the card inventory.
- Card style not picked yet (Floodlight, Spec Sheet, Two-Ink). Test group question not asked.

### Feature 3: Stat Builder

**Exists**
- `ecosystem/stat-builder/`: a full working app. 50 screens (48 scored, 2 honesty checks),
  ten stats, class, character sheet, share card, history. `bank.js`, `scoring-config.js`,
  `engine.js`, `results-copy.js`, `results.js`, `run.js`, `adapter.js`; screens in `app/`
  (`question.js`, `sheet.js`, `radar.js`, `share.js`, `timer.js`, `screens.js`).
  App kit copied in `app/kit/` (`SOURCE.md`). 72 tests.
- Verdicts: `docs/council/stats.md`, review `docs/council/stats-review.md`.
- Porting guide: `stat-builder/INTEGRATION.md`, `stat-builder/PORTING.md`.
- In the app: nothing yet. The old Stat Check is `docs/ref/stat-check-original.html`.

**BRIEF-2 adds**
- Evaluate, do not rebuild. A Council on fairness, length, balance, meaning, evolution over time.
- Per answer 5: it is an app screen, in the app's look.

**Missing**
- No pilot with real people (`calibrated: false`).
- "Evolution over time": only history and a blue ghost outline exist. Short re-checks for one
  stat are postponed (`stats.md` "Postponed").
- The new running and camera features could become measured inputs (for example a timed run or
  counted push-ups). Today every Stat Builder answer is self-reported. Linking them would need a
  Council ruling, because Assessment must never read activity (ARCHITECTURE section 2).
- Andrija's "ask the questions again" is still open (`stats-review.md` "Still open").

### Feature 4: global RPG system (guilds, wars, boards, social, anti-cheat)

**Exists**
- `ecosystem/prototypes/rpg/`: a click-through mockup. Screens in `js/ui/screens/`:
  `character.js`, `quests.js`, `guild.js`, `war.js`, `boards.js`, `rewards.js`,
  `inspect.js`, `standing.js` (Under review, Ask for a review). Engines in `js/progression/`
  and `js/ecosystem/`, numbers in `config/`. Fake backend in `data/`. 64 tests.
- Verdict: `docs/council/rpg.md` (83 decisions).
- In the app: Ranked (`html/ranked.html`, `js/ranked.js`, top 100), Duels (`html/duels.html`,
  `js/duels.js`), friends, feed, chats, stories, reports and an admin console with an audit log.
  Server guards on logs (`supabase/schema.sql` around lines 4368-4520 and 5628-5793).

**BRIEF-2 adds**
- Guild achievements and exclusive rewards, guild war history, per-activity and seasonal boards,
  friend challenges, shared goals, co-op missions, events.
- Anti-cheat named in detail: fake reps, automated submissions, multi-accounts, trust and
  reputation, verification for competitive events, human review and appeals.

**Missing**
- **Per-activity boards** (running, boss contribution). Only Friends, Guild, Region, Global,
  Guilds exist.
- **Co-op missions and shared goals** beyond the guild weekly objective.
- **Guild role in bosses** (guild contribution, guild bosses).
- **Anti-cheat for new evidence kinds.** The three tiers (rpg.md rules 62-67) only know logs and
  ticks. There is no rule yet for GPS tracks, step counts or camera-counted reps. The contract
  `verification` enum is only `logged`, `ticked`, `simulated`.
- **Trust or reputation score.** Not in any verdict. The RPG council chose visible flags with an
  appeal, not a hidden score. A new one needs a Council ruling.
- Nothing is built for real. Ranked and Duels SQL has not been run on the live project.

### Feature 5: running

**Exists**
- Nothing for running in the app or in `ecosystem/`. No GPS run, no step count, no run event.
- Endurance grows only from 30+ logged sets and a "20 minutes of cardio" habit tick
  (`prototypes/rpg/js/progression/config/progression-rules.js`, `WEEKLY.END`).
- Stat Builder asks about cardio (`bank.js`, for example the "too hard to sing" question).
- A Steps habit card exists in the drops sample catalogue only
  (`prototypes/drops/data/catalogue.js`). There is no steps task in the app.
- The app allows geolocation for its own pages (`security-headers-worker.js`,
  `Permissions-Policy: camera=(), microphone=(), geolocation=(self)`). Only the gym finder
  uses it (`js/gym-finder.js`).
- Research notes from another task in this run: `docs/v2/research-running.md`.

**BRIEF-2 adds**
- 10 running ideas built around the step counter (plus GPS where useful). For each: concept, how
  it works, how to take part, rewards, link to stats, difficulty, exploits.
- Research on GPS, Apple Health, Strava, Safari limits, native later. Pick the strongest 3.
- Functional mocks to test on the phone.

**Missing**
- Everything: ideas, ranking, mocks, run screens, a run event type in
  `contracts/activity-event.schema.json`, growth rules for running, drop and RP rules for runs.
- A source of steps. As far as we know, Safari web apps have no step-count or Apple Health API.
  Steps would come from motion sensors while the page is open, typed in, or a native app later.
  (To be confirmed in the running research.)
- Ranked has a ready slot: `ranked_awards` is keyed `(user, source, ref)` and "later runs and
  events" are named as uses (`docs/findings/app.md` section 3). No run RP rule exists.

### Feature 6: community events and world bosses

**Exists**
- `js/events.js`: a checked renderer with kinds `event`, `challenge`, `competition`,
  `announcement`. `load()` returns nothing yet. The Home page has an Events section.
- Memory and app notes: the Home rank header / Events spec is finished; its SQL is not run.
- Nothing about bosses, camera or pose detection anywhere. The app blocks the camera
  (`camera=()` in `security-headers-worker.js`).
- `HavocCrack` and the motion kit (`js/motion/*`) can play hits and reveals.

**BRIEF-2 adds**
- World bosses (THE TITAN: 250,000 push-ups in 7 days), phases, weaknesses, daily objectives,
  milestones, guild contribution, regional and seasonal bosses, failure rules.
- Camera rep counter prototype: open event, pick exercise, allow camera, get in frame, body
  found, valid reps counted, submit, boss health drops. All on the phone.
- Mockups: event home, boss character, health bar, personal contribution, exercise detection,
  rewards, event leaderboard.

**Missing**
- Everything: boss rules, boss screens, the rep counter, a pose library choice (MediaPipe or
  other, pinned CDN), a `rep_counted` or `boss_contribution` event, boss reward sources in the
  reward contract.
- How camera reps fit the anti-cheat tiers. Camera reps are a third evidence kind: better than a
  tick, weaker than a logged set. They cannot be "verified".
- A per-person daily cap so bosses never push too much exercise (drops rule 18 style).
- The app would need its camera policy changed before any of this ships. That is a production
  file and out of scope here. The prototype runs only in `ecosystem/`.

### Feature 7: profile skins and cosmetics

**Exists**
- Drops cosmetics: titles, frames, banners, nameplate colours, a 3-card shelf, all earned from
  sets, Mythics and ranks (`drops.md` rules 42-47; `prototypes/drops/js/screens/customise.js`).
- RPG cosmetics: titles, frames, nameplates, badges, guild banner pieces, war trophy pieces
  (`prototypes/rpg/data/mock-backend.js`, `js/ui/screens/rewards.js`). A "4 Premium frames"
  line marked "Cosmetic only. Nothing that wins."
- App: custom avatars with reports and admin moderation, rank badges `photos/ranks/`, streak
  flames `photos/streak-*.png`. `html/shop.html` sells only the saved week ($3.99, off until
  Stripe is set up). Premium is shown at $7.99 a month or $59.99 a year with a 7-day trial,
  no live billing.

**BRIEF-2 adds**
- Backgrounds, animated effects, avatar looks, rank effects, username effects, seasonal, event
  and guild cosmetics.
- Paid: direct purchase, premium collections, maybe a season pass, limited editions.
- Mockups: customisation, inventory, skin preview, shop, purchase confirmation, earned unlock,
  different profile looks.

**Missing**
- Profile backgrounds, animated effects, username effects, avatar looks, rank effects.
- A cosmetic shop, a skin preview, a purchase confirmation (mock only, no payment call).
- A clear "earned" vs "bought" mark on every item.
- Rules for limited editions and FOMO (none exist; drops bans timers and expiry).
- A season pass is not decided anywhere. It sits close to rules the councils already set
  (no timers, no paid random content). It needs a Council ruling.

## 2. The 14 required mockups (BRIEF-2 Phase 5)

| # | Mockup | Status | Where (path and screen) |
|---|---|---|---|
| 1 | Website | Exists | `ecosystem/website/index.html` |
| 2 | Loot / drops | Exists | `prototypes/drops/` Open and reveal (`js/screens/reveal.js`), Vault (`vault.js`), Odds (`odds.js`) |
| 3 | Inventory | Partly | Cards: Vault + Collection (`prototypes/drops/js/screens/vault.js`, `collection.js`). Items: Rewards (`prototypes/rpg/js/ui/screens/rewards.js`). No single inventory for skins and effects |
| 4 | Stat Builder questions | Exists | `stat-builder/index.html`, question screens (`stat-builder/app/question.js`) |
| 5 | Character results | Exists | Character sheet (`stat-builder/app/sheet.js`, `radar.js`); RPG Character (`prototypes/rpg/js/ui/screens/character.js`) |
| 6 | Guild | Exists | `prototypes/rpg/` `#/guild/find`, `#/guild/new`, `#/guild/g_lantern` (`guild.js`) |
| 7 | Guild wars | Exists | `prototypes/rpg/` `#/war` (`war.js`) |
| 8 | Global leaderboard | Exists | `prototypes/rpg/` `#/boards/...` (`boards.js`); app top 100 in `html/ranked.html` |
| 9 | Running missions | Missing | none |
| 10 | World boss | Missing | none |
| 11 | Exercise recognition | Missing | none (no camera code anywhere) |
| 12 | Boss rewards | Missing | none (reward screens exist, no boss source) |
| 13 | Profile customisation | Partly | `prototypes/drops/js/screens/customise.js` + `profile-preview.js` (frame, title, banner, nameplate, shelf). No backgrounds, effects or avatar looks |
| 14 | Cosmetic shop | Missing | none (app `html/shop.html` sells only the saved week) |

Extra screens named inside the features:

| Feature | Screen | Status |
|---|---|---|
| F2 | Cards, item details, rarity, collection completion | Exist (`detail.js`, `odds.js`, `styles.html`, Set complete in `collection.js`) |
| F6 | Event home, boss character, health bar, personal contribution, exercise detection, rewards, event leaderboard | All missing |
| F7 | Skin preview, purchase confirmation, earned unlock, different profile looks | Missing. Earned unlock is close to Set complete in drops; profile looks only as frame + nameplate |

Look of the new mockups: the app kit in `stat-builder/app/kit/` and `css/havoc.css` tokens
(copied, never linked). The drops and RPG mockups load fonts from Google Fonts and copy the
tokens by value.

## 3. Every number today

| Name | How earned | What it buys or does | Where it lives |
|---|---|---|---|
| **RP** (rank points) | 8 RP a workout day with sets (`workout_sets`), 1 when only ticked (`workout_tick`); +20 for a kept week of 2 training days (`kept_rp`, `kept_days`); duels: if both finish (2+ workouts), 10 + 1 per 50 of your points, + 1 per 50 of the loser's points on a win (win bonus max 12 a season vs the same person) | Sets your rank. Buys nothing | `ranked_rules()` in `supabase/schema.sql` 7169 and `supabase/ranked-migration.sql` 90; `ranked_duel_rp()` and `ranked_duel_award()` in `ranked-migration.sql` 1319-1385; `js/ranked.js` |
| RP lost (skips) | A missed plan day costs 8 RP, 16 from Diamond up (`skip_cost`); an idle week counts as 3 skips; at most 7 skips (`skip_cap`) | Lowers RP | `ranked_rules()` |
| **Rank** | RP lines 0 / 400 / 900 / 1800 / 2450 / 3000 / 3350 / 3750 / 4000 for Bronze, Silver, Gold, Platinum, Emerald, Diamond, Master, Grandmaster, Universal. Placement after 3 workouts, by big-lift strength over 8 weeks, Platinum at most. Ranked opens 7 days after sign-up. Yearly ISO season | Status. Gate for referral codes and guild creation (rpg rule 32) | `ranked_rules()`, `js/ranks.js`, `photos/ranks/` |
| **Olympian** | A place: the best 100 Universals (`olympians: 100`) | Status. Mythic Rank card in drops | `ranked_rules()`, `js/ranked.js` |
| Ranked award cap | Any single `ranked_award()` row is capped at 1000 RP; unique `(user, source, ref)` | Safe slot for future runs and events | `ranked_awards` table, `ranked-migration.sql` ~1300 |
| **Legacy XP and level** | Nothing pays it now. `apply_xp()` has no caller; achievements, tasks and full weeks pay nothing since 10/11/2026. Level cost was 50 XP for levels 1-3, then 100 | Old XP shop rows (saver 50 XP, max 2; holidays 7/10/30 days for 100/130/300 XP), now not sold. Referral code gate: 150 old XP or placed in Ranked | `profiles.xp, level, xp_spent`; `xp_level_cost()` schema.sql 1336; `shop_prices()` schema.sql 3854; `js/referrals.js` `OLD_XP_GATE` |
| **Streak** | Days kept to your plan (rest days count). Never stored: `streak_for()` works it out each time | Flames: Ember 1, Flame 7, Blaze 30, Inferno 100, Eternal 365 days | `streak_for()` schema.sql 3893; `js/streak.js` `TIERS` |
| **Streak saver** (shield) | 1 free every 10 sessions in a row; hold at most 2. Old bought ones (XP) still count | Covers one missed training day by itself | schema.sql ~3500; `js/streak.js`; `js/shop.js` |
| **Saved week** | Bought: $3.99 (`cents: 399`), 7 days, booked up to 60 days ahead, 1 per calendar month. Off until Stripe is set up | Pauses streak and rank for a week | `saved_week_rules()` in `supabase/ranked-part2-migration.sql` 138; `js/shop.js` |
| Holidays (old) | Bought with XP before 10/11/2026 | Same as a saved week | `shop_purchases`; `js/streak.js` |
| **Duel points** | Beating your own 4-week average (e1RM = kg x (1 + reps/30), second-best set, 10% jump cap, typo over 100%), scaled by a pace bar | Win or lose the duel; RP as above | `duel_rules()` in `ranked-part2-migration.sql` ~1283 and `duels-migration.sql` 31; `duel_week_score()` |
| Achievements | Milestones (badges) | Nothing. No points | `js/xp-system.js`, `profiles.achievements` |
| Daily tasks | Sleep tick, water 0-2 L | Nothing ("xp": 0) | `daily_task_list()` in `supabase/daily-tasks-migration.sql` |
| Premium | Subscription $7.99/month or $59.99/year, 7-day trial (must auto-renew when billing is built), or 30 referrals (30 free days) | Not cosmetic today; no live billing | `js/supabase-client.js` `BroteinPremium`; `referrals-migration.sql` |
| **Stat scores** (Stat Builder) | 50 answers, 0-100 per stat, grades D-S, `?` when too few answers | Starting profile only. Never XP, RP, loot | `stat-builder/scoring-config.js`, `engine.js` |
| **Stat value** (RPG) | Baseline + growth, capped at 100, never down. Diminishing: gain x 1/(1 + value/50). Weekly caps 1.0-2.5 per stat | Character sheet. Never ranks anyone | `rpg.md` rules 14-19; `prototypes/rpg/js/progression/config/progression-rules.js` |
| **Growth** | Logged sets and on-the-day habit ticks (kept habit week = 4 of 7 days); quests +0.2 daily, +0.5 weekly, +1.0 per season step, quest cap +2.0 a week | Raises stat value and Level | same |
| **Level** (Character Level) | 1-100, lifetime, from raw growth; n to n+1 costs 2 + 0.1 x n; 693 raw growth for 100 (about 5 years) | Status. Buys nothing. Never ranks anyone | `rpg.md` rule 16; `progression-rules.js` `LEVEL` |
| Guild weeks kept | 70% of the counted roster keeps their week | Banner pieces at 1, 4, 12, 26, 52 | `rpg.md` rules 39-40; `prototypes/rpg/js/ecosystem/config/ecosystem-rules.js` |
| War score | 0-100: 50 for showing up + 50 for beating your usual | Banner trophy piece, war record, honours (10, 25, 50 war weeks). No RP, no growth | `rpg.md` rules 47 and 57 |
| **Drops** | Training drop (6+ sets, 2+ exercises, max 3 a week), Habit drop (sleep + water + 1 more task), 1 a day, max 6 day drops; Weekly drop on 4+ drop days; cap 7 a week; first drop is Rare | One card each. Not sold | `drops.md` rules 13-22; `prototypes/drops/js/rules.js` |
| Prints (rarity) | Day: Common 72, Rare 21, Epic 6, Legendary 1 (%). Weekly: Rare 78, Epic 18, Legendary 4. Every 10th drop Rare or better; Legendary by drop 100. Mythic earned only | How rare a copy looks | `drops.md` rules 27-32; `rules.js` `odds`, `bar` |
| Earned cards | Moment (new e1RM, 3-10 reps, max 10% jump, 1 per family a month), Rank, Rival (both finish), Mythic (150 drop days, Diamond+, all 12 Season cards, Olympian) | Sets, nameplates, banners | `drops.md` rules 33-37 |
| Fuse | 3 same card + print to 1 of the next print | Better print. Replaces crafting | `drops.md` rules 38-41 |
| Set rewards | Complete Lift (6), Habit (6), Season (12), Rank (9) | A title and a frame | `drops.md` rules 42-45 |

There is no currency anywhere in the ecosystem. Shards were rejected (`drops.md`) and the
architecture ruling removes them (`ARCHITECTURE.md` section 5).

## 4. What the councils already decided (the new features must respect it)

1. Data flows one way only: Assessment, then Progression, then Ecosystem. Activity feeds
   Progression and Ecosystem. Nothing flows back. (`ARCHITECTURE.md` sections 1, 3, 4)
2. The Stat Builder never awards or reads XP, RP, Level, rank, loot or guild rewards, and never
   reads activity. (`ARCHITECTURE.md` section 2; `stats.md` decision 6)
3. Ecosystem never reads assessment results. Drops never depend on Stat Builder scores.
   (`drops.md` rule 9; `ARCHITECTURE.md` section 2)
4. RP rules stay exactly as Ranked has them. Nothing new pays RP without its own decision. Wars
   pay no RP. (`rpg.md` rules 1, 57 and "Rejected"; `ARCHITECTURE.md` section 2)
5. No new currency. No Shards, no tokens, no second XP. The word "XP" is not used in the new
   engines. (`rpg.md` rules 2-6; `drops.md` "Rejected"; `ARCHITECTURE.md` section 5)
6. Legacy XP is never read or written by the new engines. Retiring it is an app decision.
   (`rpg.md` rule 6 and L.83)
7. One headline number per screen. (`rpg.md` rule 5)
8. The kept week (2+ workouts of 3+ sets) is the core unit. One workout a day counts.
   (`rpg.md` rules 7-9)
9. Training more must never earn more. Weekly caps. Rest and habit days count the same as
   training. (`drops.md` rules 13-20; `rpg.md` rules 19, 27)
10. No timers, countdowns, expiry, "drop waiting" pushes or daily login rewards.
    (`drops.md` rule 21 and "Rejected")
11. Nothing that wins is sold. No paid drops, rerolls, fuses or random content. Premium may sell
    only cosmetics shown in full before paying. (`drops.md` rules 49-51; `rpg.md` rules 72-73;
    `FINDINGS.md` section 3)
12. No item has stats or effects. Every reward is cosmetic. (`drops.md` rule 48;
    `ARCHITECTURE.md` section 2)
13. No trading or moving items between accounts in v1. (`drops.md` rule 50 and "Postponed")
14. Effort picks the card, chance only picks the print. Earned cards are never random. The card
    is decided on the server when earned (HMAC), with a unique key. (`drops.md` rules 23-37, 52-53)
15. Rarity is always a printed word plus notches, never colour alone. Reduced motion has its own
    reveal. No sound by default. (`drops.md` rules 63, 68-71)
16. Max-testing is never rewarded: Moment cards need 3-10 rep sets and a jump of 10% or less.
    (`drops.md` rule 33)
17. Excuse, do not punish: holidays and savers are excused; illness must not cost rewards.
    No "every day of the season" goals. (`rpg.md` rule 45; `drops.md` "Rejected")
18. Anti-cheat has three tiers that grow stricter as the reward grows. Flags come from logs only,
    show "Under review" with "Ask for a review", answered in 7 days, clear after 28 clean days,
    never called a ban. Valuable rewards need 30+ day accounts and a human check.
    (`rpg.md` rules 62-66)
19. Never collect device fingerprints, ID documents or GPS for anti-cheat or region. Region is
    picked in settings. No lift video in v1. (`rpg.md` rules 60, 63, 67 and "Rejected")
    A GPS run or camera feature must be opt-in and its own Council decision.
20. Pace bar, bodyweight, age and sex are never shown to others. (`rpg.md` rule 61;
    `ARCHITECTURE.md` section 2)
21. Life stats grow only from real habits ticked on the day, labelled "self-ticked habit", and
    never feed anything ranked. (`rpg.md` rules 17-20)
22. Guilds: 3 to 30, roles Leader / Officer / Member, one guild at a time, 7-day wait, age 16+
    for open guilds, no guild chat, no uploads, preset banners. (`rpg.md` rules 29-38)
23. Wars score averages, never totals: half showing up, half beating your usual. Shadow wars
    cover the cold start. Settle Monday 12:00 UTC, show local time. (`rpg.md` rules 41-53)
    World bosses and guild contribution should follow the same "averages, not totals" idea.
24. Nudges: one preset tap, once a week per sender, never to excused people, mutable.
    (`rpg.md` rule 56)
25. Every number lives in one `*_rules()` JSON (mirrored in a `rules.js` in mockups). Award
    functions are server only, keyed `(user, source, ref)`, so a replay pays once.
    (`drops.md` rules 52-54; `docs/findings/app.md` section 4)
26. Contracts: add fields freely within `/1`, removing or renaming needs `/2`. Events are never
    edited; a `withdrawn` event fixes mistakes. Real engines refuse `simulated` events.
    (`ARCHITECTURE.md` sections 4, 8, 10; `contracts/README.md`)
27. Prototype rules: every screen carries "Simulated" or "Sample data", made-up first names only,
    all times local, dates DD/MM/YYYY. (`rpg.md` rule 79; `drops.md` rules 33, 74)
28. Look: `css/havoc.css` tokens, Anton and Hanken Grotesk, black ground, amber for you, blue for
    the rival, 430 px column, logo untouched. Bans: no glass blur, no coloured left-border cards,
    no emoji headings, no generic SaaS cards, no excess glow. (`rpg.md` rule 80;
    `website.md` decision 2)
29. Copy: never "handicap", no medical claims, no invented emails, never "tested", "verified",
    "accurate" about self-reported data. (`rpg.md` rule 81; `stats.md` decision 44)
    For camera reps this means: "counted", never "verified".
30. The website shows only real app screens, no fake reviews, no prices, no placeholder social
    proof. (`website.md` decision 5 and "Rejected")
31. No new dock place for drops; the finish screen keeps the RP count-up as the only overlay.
    (`drops.md` rules 65-66) New features should find a home without crowding the dock.

## 5. Other things found

- **Two lines in `rpg.md` are out of date.** Rule 4 ("the only currency is Shards") and rule 11
  (one official run per 28 days) were overruled in `ARCHITECTURE.md` section 5. Follow the
  architecture.
- **Badges clash.** The RPG mockup has a `badge` slot (`prototypes/rpg/data/mock-backend.js`).
  The drops verdict lists no badge accessory, and app achievements are already badges.
  The cosmetics work should pick one meaning.
- **Contracts have no room for the new features.** `activity-event` types stop at
  `week_closed` and `withdrawn`; `source.table` has no run, step or camera table;
  `verification` has no kind between `logged` and `ticked`. `ecosystem-reward` has no
  skin, background, effect or event or boss source, and no "bought" flag.
- **Endurance has no real running input.** Running would be the first new logged input for it.
- **Camera is blocked in the app** (`camera=()`), geolocation is allowed for its own pages.
- **Ranked and Duels SQL, Ranked parts 1-3 and the saved week are not run** on the live project.
  Anything that reads RP or duels depends on that first.

## 6. Open decisions (calls made in this map, for Andrija)

1. Camera reps are treated as a third evidence kind ("counted"), not "logged". Proposed: they
   may hurt a boss and give cosmetics, but never RP or growth until a Council says so.
2. "Drop tokens" are read as "drops". No token currency is proposed.
3. "Equipment" is read as cosmetic gear with no effects.
4. A season pass is left open. It needs its own Council because of the no-timer and no-FOMO
   rules.
5. Running RP is left open. `ranked_awards` could carry it, but the RPG council said nothing
   new pays RP without its own decision.
6. Whether a measured run or camera count may feed the Stat Builder is left open (it breaks
   "Assessment never reads activity" unless it is a separate, opt-in trial).
7. A third daily task in the app is needed before real Habit drops can happen. That is an app
   change, out of scope here.
