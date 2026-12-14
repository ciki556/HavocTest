# HAVOC v2: one ecosystem, one economy

Written 2026-12-14 for `docs/BRIEF-2.md` Phase 3. This is a plan. Nothing here is built for the app.
The base is `docs/ARCHITECTURE.md` and the council verdicts in `docs/council/`.
Inputs: `docs/v2/gap.md`, `docs/v2/research-running.md`, `docs/v2/research-pose.md`.
When this doc changes a council rule, it says so and says why (section 8 lists them all).
Every contract change in section 6 is a **proposal only**. No schema file was changed.

## 0. The short version

- Three engines stay. Data still flows one way: **Assessment → Progression → Ecosystem**.
- Running and camera reps are new **activity** (like sets). They are not a new engine.
- Bosses and events live in **Ecosystem**. Running missions (personal quests) live in **Progression**.
- Bought cosmetics come from a small **Store** part that only Ecosystem's loadout reads.
- **A person has two progress numbers: RP (competition) and Level (growth).** That is the hard limit.
- **There is no spendable currency.** No coins, gems, shards, tokens or premium soft currency.
  Real money buys a named cosmetic at a shown price, once.
- Two new evidence kinds: `sensor` (phone step and GPS estimate) and `camera` (camera-counted reps).
  Neither pays RP. Camera reps never pay growth.

---

## 1. The journey: Stat Builder to global identity

One made-up person, **Mila**, walks the ten steps of BRIEF-2 Phase 3.
All numbers come from the current rules files unless marked "proposal".
Screens marked "exists" are in `ecosystem/` today. Screens marked "to build" are new mocks.

### Step 1. Stat Builder

- Screen (exists): `stat-builder/index.html`, question screens (`app/question.js`).
- Mila answers 50 screens (48 scored, 2 honesty checks). No progress bar.
- Trials first (toe reach, push-ups, chair stands), then facts, situations, puzzles, self-ratings.
- Any "Not possible for me" answer is left out. It never counts as zero.
- She locks in. The reveal plays. The character sheet opens (`app/sheet.js`, `app/radar.js`).

### Step 2. Starting stats

- Result (the sample seed in `contracts/examples/character-seed.example.json`):
  STR 53, END 63, MOB 41, AGI 56, REC 58, DIS 70, GRT 59, LOG 52, CHA 55, CRE 52.
- Class: top two stats, DIS then END: **Machine / Ranger**. "Shows up. Does what was planned."
- Weak spot: MOB 41, with a mobility quest suggested.
- The seed (`havoc.starting-profile/1`) goes to Progression once. It is frozen as her **baseline**.
- She starts at **Level 1**. RP is 0. Ranked opens 7 days after sign-up.
- A low start is never a lasting loss: Level counts raw growth, and growth is bigger when a
  stat is low (gain × 1 ÷ (1 + value ÷ 50)). MOB 41 grows about 1.4 times faster than DIS 70.

### Step 3. Train and improve

- Screens: the app's Workout and finish screens (today), RPG Character `#/character` and
  Quests `#/quests` (exist in `prototypes/rpg/`).
- Mila logs 3 workouts a week of 3+ sets. That is a **kept week** (2+ qualifying workouts).
- RP (unchanged Ranked rules): 8 RP a workout day = 24, plus 20 for the kept week = **44 RP a week**.
  After 3 workouts she is placed by big-lift strength (Platinum at most). Say Silver (400).
  Gold (900) is about 11 kept weeks later.
- Growth in one good week (caps in `progression-rules.js`): STR +1.0 (6+ big-lift sets),
  DIS +1.5 (80% of plan days), quests about +1.2. About 3 to 5 raw growth a week.
- Level: Level n to n+1 costs 2 + 0.1 × n. Level 10 needs 22.5 raw growth in total:
  about 5 to 8 weeks for Mila. Level 100 needs 693 (about 5 years).
- Each training day with 6+ sets on 2+ exercises gives a Training drop (max 3 a week).
  The first drop ever is a Rare print. Screen: Vault and reveal (`prototypes/drops/`, exist).

### Step 4. Running missions

- Screens (to build): **Run** session screen (big Start, steps, time, cadence, "phone estimate"
  tag, pocket lock), **Run summary**, and run quests on the Quests screen.
- Mila taps Start. Safari asks for motion access. Wake lock keeps the screen on.
  She runs 24 minutes, about 3,900 steps, cadence about 162. GPS mode adds 3.4 km.
- The run passes the plain checks (proposal, from `research-running.md`): 10+ minutes,
  cadence 60 to 220 a minute, stride 2.5 m or less, speed 7 m/s or less.
- It becomes a `run_done` event with `verification: "sensor"` (section 6).
- What it gives:
  - A run of 20+ minutes counts as that day's **cardio20** habit tick, automatically.
    4 such days in a week is a kept habit week: END +1.0 raw (her END 63 gets +0.44 after the cut).
    This reuses the existing END habit and its cap. No new growth rule.
  - Running quests (proposal): daily "Run 15 minutes" (+0.2), weekly "3 runs of 15+ minutes" (+0.5).
    They sit inside the existing quest cap of +2.0 a week.
  - A run counts as the "one more task" for a **Habit drop** (sleep + water + one more).
    This also fixes the blocker in `gap.md`: the app has only sleep and water today.
    The card subject is **Steps** (already in the drops sample catalogue).
- What it never gives: RP, a ranked place, a board place outside Friends and Guild.

### Step 5. Guild

- Screens (exist): `#/guild/find`, `#/guild/new`, `#/guild/<id>` in `prototypes/rpg/`.
- Mila is 16+, so she can join an Open guild. She joins "Lantern" (14 members).
  Creating a guild would need a 14+ day account placed in Ranked.
- Guild weekly objective: 70% of the counted roster keeps their week. Met weeks add to
  **Guild weeks kept**, the guild's one number. Banner pieces at 1, 4, 12, 26, 52.
- Guild war (`#/war`, exists): half for showing up, half for beating your own usual. No RP.

### Step 6. The guild joins a world boss

- Screens (to build): **Event home** (boss art, shared health bar, days left as a plain date,
  today's weakness), **Boss detail** (phases, rewards by tier), **My part** (days fought, tier).
- The event: **THE TITAN**. 7 days. Push-ups, squats, plank, running.
- Shared health: the prototype uses the brief's 250,000. The real rule (proposal):
  health = 125 × expected fighters, fixed when the event starts, never changed during it.
  250,000 fits about 2,000 fighters. A small test group gets a small Titan.
- Lantern sees its own line on the event: "9 of 14 have fought on 2+ days".

### Step 7. Camera-counted reps

- Screens (to build): **Pick exercise**, **Camera note** ("The camera runs only on your phone.
  No video is saved or sent."), **Setup** (where to put the phone, body outline,
  "Whole body found"), **Liveness prompt** ("Raise your left hand"), **Counting**
  (big rep number, thin skeleton, depth bar, hints), **Set summary**.
- Mila does 32 push-ups. 29 are counted, 3 are shown as "half reps". No penalty, only a hint.
- She taps "Send to the boss". The Titan loses 29. Her reps show as "pending" until the next
  shared update (every 3 to 5 seconds on the server, per `research-pose.md` section 5.2).
- The wording is always **"camera-counted"**. Never "verified" (gap rule 29).
- No camera, or she prefers not to: she can type her reps (manual). Manual reps hit the boss
  at half weight and never count for boards.

### Step 8. Rare collectible

- Screen: the existing reveal (`prototypes/drops/js/screens/reveal.js`) with an Event card style
  (Two-Ink, as the drops verdict postponed for events).
- Mila fights on 4 of the 7 days. She reaches the **Champion** tier.
- She earns the **Titan** event card, Epic print, serial "#0412". Earned, never random:
  the tier sets the print (like Rank cards). The Titan fell, so the card carries a "Defeated" stamp.

### Step 9. Profile skin

- Screens: Customise (`prototypes/drops/js/screens/customise.js`, exists) with two new slots,
  **Background** and **Effect** (to build).
- From the Titan she earned the **Titan frame** (Fighter tier) and the **Titan's Fall**
  background (Champion tier). Both carry an "Earned" mark and the event and year.
- She equips frame, background, the "Titan Fighter" title and the Titan card on her shelf.
- The **Shop** (to build) also shows bought skins, each marked "Bought" and previewed on her
  own profile before paying. A bought skin can never look like a boss or rank skin.

### Step 10. Global identity

- Screens: own profile and Inspect (`prototypes/rpg/js/ui/screens/inspect.js`, exists).
- What a stranger sees: face, name, **rank** (from RP), **Level**, title, frame, background,
  nameplate colour (from her Rank card), shelf of 3 cards, guild banner with a Titan piece.
- Guildmates also see kept weeks and the radar. Life stats carry "self-ticked habit".
- Never shown: pace bar, bodyweight, age, sex, raw GPS routes.
- Boards: Friends (RP), Guild, Region, Global top 100, Guilds; plus new Running and Event tabs
  (section 2.12).
- **One identity, two numbers:** rank says how she competes this season. Level says how far she
  has grown in total. Everything else on the profile is a story she earned, not a balance.

---

## 2. Map of systems: what each reads and writes

"Reads" and "writes" name contracts and tables. Section 6 has the new fields.

| # | System | Owner | Reads | Writes | Never |
|---|---|---|---|---|---|
| 2.1 | **Stats** | System 2 Progression | seed (once), activity events | `character_growth`, snapshot `stats` | reads answers; reads Ecosystem; goes down |
| 2.2 | **Level** (the brief's "XP") | Progression | growth rows (raw) | snapshot `level`, `level_up` milestone | buys anything; ranks anyone |
| 2.3 | **RP and ranks** | Progression (Ranked, unchanged) | `set_logs`, plan days, `duel_finished` | `ranked_awards`, snapshot `rank`, `rp`, `rank_reached` | pays for runs, camera reps, wars, bosses, purchases |
| 2.4 | **Currency** | none | — | — | exists |
| 2.5 | **Loot (drops and cards)** | System 3 Ecosystem | activity events, snapshot milestones | `ecosystem_rewards` (drop, card) | sold; read stats; give effects |
| 2.6 | **Cosmetics and loadout** | Ecosystem | its own rewards, Store entitlements, snapshot titles | `loadouts` | change a score; read assessment |
| 2.7 | **Store** (new, small) | the app's payments (`checkout`, `stripe-webhook`) | Stripe and later Apple notices | `cosmetic_entitlements` | sell anything earned, random or scored |
| 2.8 | **Guilds and wars** | Ecosystem | snapshot eligibility, `week_closed` | guild tables, rewards (banner, trophy, honour) | pay RP or growth |
| 2.9 | **Events** | Ecosystem (home: `js/events.js`) | event definitions (admin) | event rows | push countdowns |
| 2.10 | **Bosses** | Ecosystem (a kind of event) | `reps_counted`, `run_done`, `workout_done` events, snapshot eligibility | `boss_contributions`, `boss_state`, rewards | pay RP or growth; rank by raw totals |
| 2.11 | **Running** | activity layer (sessions) + Progression (quests, END) + Ecosystem (run drops, run bosses) | phone sensors (session only) | `run_sessions` → `run_done` event | pay RP; keep GPS for other uses |
| 2.12 | **Leaderboards** | Ecosystem (Ranked top 100 stays in Progression) | snapshot, `week_closed`, boss state | board views | rank by Level; show raw volume totals |
| 2.13 | **Achievements** | Progression | activity events | snapshot milestone `achievement` | pay points |
| 2.14 | **Anti-cheat** | every layer, rules in Progression | guarded logs, session checks | snapshot `eligibility`, admin review queue | fingerprint; hide flags; ban on weak signals |
| 2.15 | **Rewards** | Ecosystem (cosmetic); Progression (growth, titles) | as above | `ecosystem_rewards`; growth rows | carry effects; be moved between accounts |

### Notes per system

**2.1 Stats.** No change to the maths. New inputs only reach END (runs as cardio20 days) and,
through quests, any stat a run quest names (END or GRT). Camera reps feed no stat (open decision O3).

**2.2 Level.** The brief says "XP". In HAVOC v2, "XP" means raw growth, and the word XP is not
shown (rpg rejected a second XP number). Legacy `profiles.xp` stays untouched.

**2.3 RP.** Unchanged. The `ranked_awards` slot `(user, source, ref)` could carry run RP later,
but only after its own council and only for native health-sourced runs (open decision O1).

**2.5 Loot.** Existing drops rules stand. Additions:
- A run of 20+ minutes is a valid "one more task" for a Habit drop (Steps card).
- Event cards: a new `event` set, earned by tier, print fixed by tier. Never random.
- "Drop tokens" are read as drops. A drop already is the token.
- "Equipment" is cosmetic gear only (frame, background, effect). No stats.

**2.6 Cosmetics.** Loadout slots: title, frame, banner, nameplate, shelf (3 cards), plus two new:
**background** and **effect** (one animated effect; reduced motion shows a still version).
"Username effect" is folded into the nameplate. "Rank effect" is not an item: the current rank
badge and nameplate colour already show it. "Avatar look" means frame, background and effect
around the existing custom picture. No 3D avatar in v1.
The `badge` slot in the RPG mockup is dropped. "Badge" means only the app's achievement badges,
shown from Progression milestones (fixes the clash in `gap.md` section 5).

**2.7 Store.** Reuses the saved-week payment path (`research-pose.md` section 6.1).
Client sends an item id only. Server looks up the price. Webhook grants. Refund or lost dispute
sets the entitlement to `revoked`. Native later: Apple In-App Purchase into the same table.

**2.8 Guilds.** Unchanged. A boss adds one guild line, shown as a share, never a total.

**2.10 Bosses.** Full rules in section 4.

**2.11 Running.** The step counter runs only while the page is open and the screen is on
(`research-running.md` section 1). Web runs are "phone estimate". All-day steps need native.

**2.12 Boards.** Two new tabs, both by "showing up", not by volume:
- **Running:** run weeks this season (weeks with 2+ accepted runs). Friends and Guild only.
  No Region or Global running board while steps are web estimates.
- **Event:** guilds by share of counted roster at Fighter tier, inside their war band; friends by
  days fought. No global raw-total board (it would reward whoever has most time).

**2.13 Achievements.** Today's badges become Progression milestones (`achievement`). Still no points.
Guild "achievements" are Ecosystem honours (the existing `honour` kind).

**2.14 Anti-cheat.** The three tiers stay. New flags in section 5.

---

## 3. The economy

### 3.1 The hard limit

1. **Per person: two progress numbers.** RP (competition, yearly season) and Level (growth, lifetime).
2. **Per guild: one number.** Guild weeks kept.
3. **Per event: one shared number** (boss health) and one personal count (days fought).
   Both end with the event. They are never stored as a balance.
4. **Spendable currencies: zero.** Nothing is earned to be spent.
5. Any new number must either replace an existing one, or live inside one event and end with it.
   A new wallet of any kind needs a council and must replace something.

The ten stat values are the character itself, not a currency. The streak is a counter of days,
not a currency. They stay.

### 3.2 Every number

| Number | Kind | Earned from | Spent on | Resets | Status |
|---|---|---|---|---|---|
| RP | progress (competition) | logged workout days, kept weeks, finished duels | nothing | each Ranked season | exists |
| Rank / Olympian | label from RP | RP lines, top 100 | nothing | each season | exists |
| Level | progress (growth) | raw growth | nothing | never | Progression |
| Growth (+1.5 Discipline) | step inside Level and stats | logged, ticked, sensor (END only) | nothing | never | Progression |
| Stat values (10) | the character | baseline + growth | nothing | never | Progression |
| Streak and flames | counter | plan days kept | nothing | on a break | exists |
| Streak saver | earned shield (1 per 10 sessions, hold 2) | streak | used up on a missed day | — | exists, not a currency (it cannot be bought now or traded) |
| Saved week | paid service ($3.99, 1 a month) | money | pauses streak and rank for a week | — | exists, off until Stripe; see 3.6 |
| Guild weeks kept | guild progress | weekly objective | nothing | never | Ecosystem |
| War score (0-100) | weekly result | showing up, beating your usual | nothing | each week | Ecosystem |
| Drops and prints | items | effort (day and weekly drops) | Fuse (3 into 1) | never | Ecosystem |
| Boss health | shared, event only | everyone's counted reps | nothing | ends with event | new |
| Days fought | personal, event only | days with a counted session | nothing | ends with event | new |
| Run weeks | counter for the Running board | weeks with 2+ accepted runs | nothing | each season | new |
| Legacy XP | dead | nothing pays it | nothing | — | never read or written by new engines |

Fuse is the only "spend" in the system, and it spends cards for a card. It is not a currency.

### 3.3 No premium soft currency

The brief asks to argue it. The answer is no:
- It hides the real price. The drops verdict says paid items must be shown in full before paying.
- Bundles leave leftovers ("you have 120 gems, the skin costs 150"). That is a nudge to buy more.
- Apple says bought credits may not expire, which locks in a liability forever.
- It invites the next step: selling drops for gems. That is a loot box.
- It is one more number. The hard limit says no.

Instead: each cosmetic has one price in real money, shown on the item, bought once, kept forever.

### 3.4 Where each reward comes from

| Reward | Sources | Earned or bought |
|---|---|---|
| Growth, Level | logged sets, ticked habits, sensor runs (as cardio20), quests | earned |
| RP, rank | logged workouts, kept weeks, duels (unchanged) | earned |
| Titles | season path (Progression), sets complete, bosses, honours (Ecosystem) | earned |
| Cards | Training, Habit, Weekly drops (print by chance); Moment, Rank, Rival, Mythic, Event (earned, fixed) | earned |
| Frames | sets complete, boss Fighter tier; Premium (4 frames, rpg rule 73); Shop | earned or bought, never the same item |
| Banners and banner pieces | Mythics, guild weeks kept, war wins, boss guild share; Premium (6 shapes) | earned (pieces), bought (shapes) |
| Nameplate colours | Rank cards | earned only |
| Backgrounds (new) | boss Champion tier, Season set, run missions (one per season, proposal); Shop | earned or bought |
| Effects (new) | Mythic cards, Olympian; Shop | earned or bought |
| Achievement badges | Progression milestones | earned only |

### 3.5 What money can never buy

Money can never buy: RP, rank, placement, Level, growth, stats, streak days, savers, drops,
prints, Fuse, rerolls, odds, the bar, catch-up packs, event days, boss damage, guild weeks,
war score, board places, or any random item.
Money can never buy an **earned-only** look: rank nameplates, Rank and Mythic cards,
boss frames and backgrounds, set titles, guild pieces, Olympian effects.
A bought item never has an earned twin, so nobody can mistake one for the other.

### 3.6 Paid cosmetics, FOMO and the season pass

- **Direct purchase only.** One item, one price, preview on your own profile, "Bought" mark.
- **Premium** ($7.99 a month or $59.99 a year, 7-day trial that auto-renews when billing is built):
  the rpg rule 73 set (6 banner shapes, 4 frames, growth chart). Premium never gives drops.
- **Price points** for the shop (placeholder, not decided): three fixed tiers, for example
  $1.99 / $3.99 / $6.99. Andrija decides.
- **No time pressure on paid items.** A paid item is never "only 24 hours". A "2027 collection"
  is on sale all season and stays on sale after (with its year stamp).
- **Earned event items are tied to the event**, because the event is the story. Softened:
  a boss may return later in the season; the return gives the same look with a new stamp.
  End dates are shown as plain dates (DD/MM/YYYY). No ticking countdowns, no "last chance" pushes.
- **Season pass: not in v1.** It is a timer plus a grind track, and it mixes paid and earned on
  one ladder. The season path (Progression, free, 8 steps) already does the job. If ever wanted,
  it needs its own council (open decision O6).
- **Saved week** (exists): it pauses streak and rank loss for money. It never adds RP, but it does
  protect RP from skip costs. It is capped (1 a month). This doc does not change it; a council
  should confirm it stays outside "nothing that wins" (open decision O7).

### 3.7 Grind limits (healthy by design)

- One workout a day counts. One run a day counts for growth. One session a day counts as a boss day.
- Weekly growth caps stay (1.0 to 2.5 a stat, +2.0 quests).
- Drops: max 7 a week.
- Boss: daily damage cap 300 push-up equivalents per person (from `research-pose.md`).
  Reps over the cap still show in your own log. Top tier needs 4 of 7 days, never 7.
- Nothing rewards training more than the plan asks.

---

## 4. Bosses and events, made concrete

All numbers are proposals for the prototype. They live in one `boss_rules()` JSON later
(mirrored in a `rules.js` in the mock).

### 4.1 Damage

| Movement | Damage | Source |
|---|---|---|
| Push-up | 1 per counted rep | camera (or manual at 0.5) |
| Squat | 1 per counted rep | camera (or manual at 0.5) |
| Plank | 1 per 2 seconds held, max 120 s a hold | camera |
| Running | 1 per 100 steps in an accepted run | sensor |
| Logged sets (optional per boss) | 2 per qualifying set of a matching family | logged |

Daily cap: 300 damage per person. One submission: at most 10 minutes and 200 reps.
Rep speed limit: push-ups 0.6 s, squats 0.8 s on average per submission (server side).

### 4.2 Phases and weaknesses (THE TITAN)

- Phase 1, 100% to 60%: everything counts the same.
- Phase 2 "Armour", 60% to 30%: squats ×1.5. This asks for variety, not more volume.
- Phase 3 "Enraged", 30% to 0%: plank and running ×1.5.
- Daily objective: one line, "Today the Titan is weak to squats". Same cap applies.
- Personal milestones (display only): 50, 150, 300 damage. No extra rewards for totals.

### 4.3 Rewards by days, not totals

| Tier | Need | Rewards |
|---|---|---|
| Took part | 1 day with a counted session | title "Titan Fighter", Titan card, Rare print |
| Fighter | 2 days | + Titan frame; card is Epic instead |
| Champion | 4 days | + "Titan's Fall" background |

- Excused days (holiday or saver) lower the Champion need by 1 each, never below 2.
- One card per person (the highest tier). Serial counted per event.
- **Guild:** if 70% of the counted roster reaches Fighter, the guild gets a Titan banner piece.
  Same 70% idea as the weekly objective. Averages, never totals.

### 4.4 Failure and comebacks

- If the Titan is not down after 7 days, it **escapes**. Every tier reward is still given.
  The card stamp says "Escaped at 37%" instead of "Defeated".
- An escaped boss may return once in the same season, starting at 75% health.
  Beating it gives a new "Rematch" honour. Rewards already given are never changed.
- No one loses anything because the crowd fell short.

### 4.5 Other boss kinds (same engine, other settings)

- Push-up, squat, plank boss: one movement only.
- Running boss: steps only (for example a "Colossus" of steps).
- Mixed boss: the Titan.
- Guild boss: health set per guild (125 × counted roster), guild-only screen.
- Regional boss: fighters from one country (country picked in settings, never GPS).
- Seasonal boss: one big event per season, the story beat of the season.

---

## 5. Anti-cheat for the new evidence

The tiers stay as the RPG council set them. Each new evidence kind gets a ceiling:

| Evidence | Trust | May feed | May not feed |
|---|---|---|---|
| `logged` (sets, workouts) | high | growth, RP, drops, wars, boards, bosses | — |
| `ticked` (habits, manual boss reps) | low, self-ticked | life and habit growth, Habit drops, boss days, boss damage at 0.5 | RP, boards, wars |
| `sensor` (web steps and GPS) | medium, phone estimate | END via cardio20, run quests, Habit drops, run bosses, Running board (Friends, Guild) | RP, Region and Global boards, wars |
| `camera` (camera-counted reps) | medium | boss damage, boss days, Event board | RP, growth, wars (until a council says so) |

New flags (competitive tier only, from data, shown as "Under review" with "Ask for a review"):
- Runs: cadence outside 60 to 220, stride over 2.5 m, speed over 7 m/s, steps with no movement
  in GPS mode, a rhythm with almost no spread. A failed check rejects that run; it does not flag
  the person. Three rejected runs in 7 days raise a flag for review.
- Camera: rep times with almost no spread, repeated failed liveness prompts with high counts,
  a sudden jump far above your own history. Soft flags for review only.
- Never: a hidden trust score (the RPG council chose visible flags), device fingerprints, ID,
  video upload. A flag is never called a ban. It clears after 28 clean days.
- Valuable rewards (any future real prize) stay Tier 3: 30+ day account and a human check.
- Event boards hide flagged people, as other boards do.

---

## 6. How running, bosses and cosmetics plug into the contracts (proposal)

All changes are **additions**, allowed inside `/1` (ARCHITECTURE section 8), except where marked.
Real engines must still refuse `simulated`.

### 6.1 `activity-event.schema.json` (`havoc.activity-event/1`)

- `type` adds: **`run_done`**, **`reps_counted`**.
- `verification` adds: **`sensor`**, **`camera`**. (A later native `health` value for HealthKit
  and Health Connect automatic data is noted, not proposed now.)
- `source.table` adds: **`run_sessions`**, **`rep_sessions`**.
- `run_done.data` (proposal):
  `sessionId`, `mode` (`outdoor` | `indoor`), `durationS` (60 to 14,400), `steps` (0 to 60,000),
  `distanceM` (number or null for indoor), `cadenceAvg`, `gps` (boolean),
  `checks` { `cadenceOk`, `strideOk`, `speedOk` }, `accepted` (boolean).
  Verification: `sensor` or `simulated`.
- `reps_counted.data` (proposal):
  `sessionId`, `exercise` (`push_up` | `squat` | `plank`), `reps`, `holdS`, `notCounted`,
  `method` (`camera` | `manual`), `livenessPassed` (boolean), `fpsMedian`, `eventId` (or null).
  Verification: `camera` when method is camera; `ticked` when manual.
  No video, no pictures, no point stream. Ever.
- `weekClosed` adds: `runDays`, `runSteps` (for run quests and the Running board).
- `withdrawn.reason` adds: `run_rejected_on_review`.

### 6.2 `progression-snapshot.schema.json` (`havoc.character-snapshot/1`)

- `milestones[].type` adds: **`achievement`** (today's badges).
- `stats.*.source` adds: **`phone estimate`** (END growth from runs), or `mixed` when combined.
- Nothing else. The snapshot still carries no loadout, no boss data, no GPS.

### 6.3 `ecosystem-reward.schema.json` (`havoc.ecosystem-reward/1`)

- `kind` adds: **`background`**, **`effect`**.
- `source.type` adds: **`event_tier`**, **`event_guild`**, **`event_return`**, **`run_mission`**.
- `card.set` adds: **`event`**. `card.style` already has `two_ink`.
- `card.facts` for event cards: `event`, `tier`, `outcome` (`defeated` | `escaped`), `year`.
- `drop.dropType` stays. A run as Habit drop needs no change (it is still a `habit_drop`).
- `cosmetic: true`, `effects: []`, `transferable: false` stay. The description "nothing buys it" stays true.

### 6.4 New contract: `havoc.cosmetic-entitlement/1` (proposal)

Bought items do not go in `ecosystem-reward`, so that contract keeps its promise.
- Producer: the Store (webhook only). Reader: Ecosystem loadout and Shop screens.
- Fields: `schema`, `entitlementId`, `userId`, `itemId`, `source` (`stripe` | `apple` | `premium` | `admin`),
  `sourceRef` (unique: Checkout Session or Apple transaction id), `status` (`active` | `revoked` | `refunded`),
  `grantedAt`, `revokedAt`, `cosmetic: true`, `effects: []`, `transferable: false`.
- The catalogue lists each item with `channel` (`earned` | `shop` | `premium`). One item, one channel.

### 6.5 New tables (plan only, no SQL)

- Activity layer: `run_sessions`, `rep_sessions` (summaries only, guarded like `set_logs`: today only,
  server clock, rate limits).
- Ecosystem: `events` (definitions), `boss_state` (health, phase), `boss_contributions`
  (unique `user, event, session`), and rewards through `ecosystem_award()`.
- Store: `cosmetic_entitlements`.
- Live updates: one Realtime Broadcast every 3 to 5 seconds from a timer job
  (`research-pose.md` section 5.2). Clients never send to the channel.

---

## 7. Dependency graph and build order

```mermaid
flowchart TD
  SQL[0. Run Ranked + Duels SQL] --> PROG
  EVT[1. Activity events emitter + contract additions] --> PROG
  SB[2. Stat Builder in the app] --> PROG
  PROG[3. Progression: baseline, growth, Level, quests, eligibility, snapshot]
  RUN[4. Run sessions: web counter, run_done] --> PROG
  EVT --> RUN
  PROG --> DROPS[5. Drops and cards]
  DROPS --> LOAD[6. Loadout + earned catalogue]
  PROG --> GUILD[7. Guilds, wars, boards]
  SQL --> GUILD
  LOAD --> BOSS[8. Events and bosses]
  GUILD --> BOSS
  CAM[9. Camera rep counter in app: camera policy + CSP change] --> BOSS
  LOAD --> SHOP[10. Store + Shop: Stripe live]
  BOSS --> NAT[11. Native: HealthKit, background runs, Apple Vision, IAP]
  SHOP --> NAT
```

Build order for the **app** (after Andrija approves designs and roadmap):

1. Run the Ranked and Duels SQL (blocker for 3 and 7).
2. Activity event emitter, with the contract additions in section 6.
3. Stat Builder in the app (`stat-builder/INTEGRATION.md`), after a pilot.
4. Progression on the server.
5. Run sessions (web, phone estimate), feeding END and run quests.
6. Drops, then the loadout and earned cosmetics.
7. Guilds, wars, boards (Running board here).
8. Events and bosses, first with logged sets and runs only.
9. Camera counter (needs `camera=(self)` and `'wasm-unsafe-eval'` on that page, self-hosted model).
10. Store and Shop (needs Stripe set up; reuses the saved-week path).
11. Native: HealthKit runs, background GPS, Apple Vision reps, In-App Purchase.

What can be built **now, as phone mocks** in `ecosystem/` (Andrija's answer 2), in parallel:
run session mock, boss event + camera counter mock (MediaPipe 0.10.35 pinned), cosmetics and shop mock
(no payment call). They need none of the steps above, because they use fake data.

---

## 8. Where this doc changes a council rule (and why)

| Council rule | Change | Why |
|---|---|---|
| rpg rule 17: "two evidence kinds only" | adds `sensor` and `camera` | Runs and camera reps are neither guarded logs nor ticks. Calling them either would lie about trust. Each gets a ceiling (section 5). |
| rpg rule 67: "never collect GPS" | GPS only for a run the person starts, opt-in | The rule is about anti-cheat and region. Run distance needs GPS. Proposal: GPS is never used for region or for other features; raw points kept at most 30 days for re-check, then only the summary; a privacy zone around home. Needs council. |
| drops rule 21: "no timers" | events have an end date | An event is time-boxed by nature. Kept: no countdown, no pushes, plain dates, a boss may return. |
| rpg rule 58: board tabs | adds Running and Event tabs | Brief asks for per-activity boards. Both rank by showing up, not volume. |
| drops rule 47: accessories only from sets, Mythics, ranks | adds bosses and run missions as sources | Brief Feature 6 and 7. Still earned only, never from random drops. |
| RPG mockup `badge` slot | removed | Badges already mean app achievements. |

Nothing here changes RP, the three-engine flow, the no-currency ruling or "nothing that wins is sold".

---

## 9. Open decisions for Andrija

- **O1.** Running RP: none in the web phase. Later, native health runs through `ranked_awards`? Needs a council.
- **O2.** Should a run count as a workout for the kept week? That changes Ranked (kept-week RP), so not now.
- **O3.** Camera reps feeding growth (for example STR or END): no until real tests show the counter is fair.
- **O4.** Boss numbers: health 125 per expected fighter, cap 300 a day, tiers 1 / 2 / 4 days, manual at 0.5.
- **O5.** GPS storage: 30 days raw then summary only, privacy zone size. Needs council and legal check.
- **O6.** Season pass: recommended no for v1.
- **O7.** Saved week ($3.99): confirm it stays allowed under "nothing that wins".
- **O8.** Shop price tiers (placeholders $1.99 / $3.99 / $6.99) and what Premium includes beyond rule 73.
- **O9.** Event board: no global raw-total board. Confirm.
- **O10.** Escaped boss returns once a season at 75%. Confirm or drop.
- **O11.** Legacy XP: still not read. Retiring it is an app decision.
- **O12.** Strava data in contests: not allowed without written permission (`research-running.md` section 3).
