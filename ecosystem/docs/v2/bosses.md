# World bosses and community events

Written 2026-12-14 for Feature 6 in `docs/BRIEF-2.md`.
Inputs: `docs/v2/gap.md`, `docs/v2/research-pose.md`, `docs/v2/research-running.md`,
`docs/ARCHITECTURE.md`, `docs/council/rpg.md`, `docs/council/drops.md`.
This is a design. Nothing is built in the app. No SQL was written or run.
Every number lives in one place: a future `boss_rules()` JSON (a `rules.js` in the mock).
All numbers here are starting values, to be tuned with the test group.

---

## 0. The short version

- A world boss is a shared enemy. Real reps, holds and steps lower its health.
- **Effort is capped per person per day.** After your part for the day, more reps still go in
  your own log, but they do not hurt the boss. The screen says "You've done your part today."
- **Showing up counts as much as volume.** Every day you do a small objective, or keep a planned
  rest day, adds a Rally hit. A rest day is never a lost day.
- **Health is sized from real numbers:** how many people are likely to fight. A test group of
  40 can beat a 5,800 Titan. 1,750 fighters are needed for the full 250,000 Titan.
- **Three reward tiers** (Repelled 40%, Wounded 70%, Defeated 100%). Nobody leaves with nothing.
  A boss that is not defeated escapes and comes back weaker.
- **Rewards are cosmetic only:** an earned event card, an event set, titles, frames, a banner
  piece. **No RP. No growth. No currency.** (Reasons in section 9.)
- **Evidence kinds:** camera-counted, logged, self-entered, phone-estimate steps. All of them
  hurt the boss inside caps. Only camera-counted and logged reps count on event boards.
- Copy rule: camera reps are "counted", never "verified".

---

## 1. The unit: hits

Every boss counts damage in **hits**. A hit is not a currency. It is never spent, never saved,
and never carried to another boss. It only exists inside one event.

| Movement | Hits | Notes |
|---|---|---|
| 1 push-up (full or knee) | 1 | Knee push-ups count the same. Nobody is shut out. |
| 1 squat | 1 | |
| Plank hold | 1 per 5 s | Only time in good form (body line 160°-195°). |
| Steps (session counter) | 1 per 250 steps | 5,000 steps = 20 hits. Phone estimate. |
| A logged set in the HAVOC workout log | its reps (push-up, squat) or its seconds / 5 (plank) | Matches the exercise in the exercise library. |
| Rally (showed up today) | 10 | Once a day. Rest days count. See section 4. |

Why push-ups and squats are worth the same: it keeps the maths simple and fair to read.
A weakness (section 3) is the tool that moves people between exercises.

---

## 2. THE TITAN, in full

### 2.1 The story

THE TITAN is a giant made of stone and old iron. It wakes once a season and walks toward the
city. It cannot be beaten by one hero. It falls only when many people each do a little.
Each push-up is a strike on its stone skin.

Look: a tall dark figure drawn in the `--them` blue family (the app's "other side" colour),
with cracks that glow amber (`--you`) where the community has hit it. The app's crack motion
(`crack.js`, `crack-geometry.js` in the kit) draws the cracks. More damage = more cracks.
No gore, no blood, no scary close-ups.

### 2.2 The numbers

- **Length:** 7 days, Monday 00:00 local to Sunday 23:59 local for each person.
  The event closes for everyone on Monday 12:00 UTC (same as guild wars, `rpg.md` rule 42).
- **Health at launch scale:** 250,000 hits. This needs about 1,750 fighters (section 7).
- **Health now (test group):** worked out by the formula in section 7. With 40 fighters it is
  about 5,800.
- **Core move:** push-ups. Other moves join through the phases.

### 2.3 The four phases

Phases change when health crosses a line, not on a clock. The server decides the change.
A phase change is a big moment on the event home (a crack burst, once, with a reduced-motion
version).

| Phase | Health | Name | What happens | Weak to |
|---|---|---|---|---|
| 1 | 100% to 70% | **Stone Skin** | The Titan walks. Every push-up cracks its chest. | Push-ups ×1.5 |
| 2 | 70% to 40% | **Rooted** | It plants its feet. Its legs turn to roots of stone. Only the ground shakes it. | Squats ×1.5 |
| 3 | 40% to 15% | **Iron Guard** | It raises its arms and holds still. Stillness beats stillness. | Plank holds ×1.5 |
| 4 | 15% to 0% | **Last Stand** | It falls to one knee. Every move counts the same, and Rally hits count ×2. | Everything ×1, Rally ×2 |

**How a weakness works, and why it is safe:** the multiplier is applied before the daily cap.
So in a squat phase, 40 squats give 60 hits. You reach your daily part with **fewer** reps,
not more. A weakness makes the day kinder, never harder.
It also spreads the load over different muscles across the week.

Phase 4 doubles Rally on purpose. At the end, the boss falls to the number of people who show up,
not to the few who do the most.

### 2.4 Daily objectives

Each day the event home shows **three small objectives**. Doing **any one** means you showed up
today, which gives the Rally hit. You can do more, but one is enough.

Examples for THE TITAN (they follow the phase):

| Phase | Objective A | Objective B | Objective C |
|---|---|---|---|
| 1 | 20 push-ups (knees fine) | Log a workout with any push-up set | Rest day: tap "Resting today" |
| 2 | 25 squats | A 30 s plank and 10 squats | Rest day: tap "Resting today" |
| 3 | 3 planks of 20 s | Log a workout with a plank | Rest day: tap "Resting today" |
| 4 | Any 15 reps | A 2,000-step walk | Rest day: tap "Resting today" |

"Resting today" is always one of the three. It counts only on a day your plan marks as rest,
or on up to **2 days per event** if you have no plan. Holidays and saved weeks count as shown up,
like guild wars (`rpg.md` rule 45).

There is **one community objective** each day too, for example "800 fighters show up today".
Meeting it unlocks an ability (section 2.6). It counts people, not reps.

### 2.5 Personal milestones

Milestones end at a level most people reach with moderate effort. The top one never needs the
daily cap. There is no milestone for "most hits".

| Milestone | Needs | Reward |
|---|---|---|
| First Strike | 1 counted hit | Event card "Titan: First Strike" |
| Shoulder to Shoulder | Showed up on 3 days | Qualifies you for the tier rewards (section 6) |
| Fair Share | 160 hits in the event | Title "Stood Against the Titan" |
| All Three | Hit with push-ups, squats and a plank | Event card "Titan: Three Moves" |
| The Long Week | Showed up on 5 days (rest days count) | Nameplate effect "Stone Dust" |

That is the whole list. Five steps, all reachable in about 20 minutes of movement a day on
four days, plus rest days.

### 2.6 Abilities unlocked by activity

Abilities are **community** powers. They are unlocked by how many people take part, not by how
many reps one person does. Once unlocked, an ability stays on for the rest of the event.
There are no timed windows and no "only for the next hour" (drops rule 21: no timers).

| Ability | Unlocked when | Effect |
|---|---|---|
| **Shatter** | The day's community objective is met for the first time | The current phase weakness goes from ×1.5 to ×2 until the phase ends |
| **Shield Wall** | 60% of fighters showed up on the same day | Rally hits are 15 instead of 10 for the rest of the event |
| **Many Hands** | Fighters from 10 different countries hit the boss in one day | The Titan's next phase starts with a free crack: 2% health off |
| **Rally Cry** (guild) | 70% of a guild's counted roster showed up that day | That guild may send one preset push: "The Titan is falling. One move today?" Once per event. Uses the nudge rules (`rpg.md` rule 56) |

Personal "abilities" are cosmetic only: a strike animation on your hit (fist, stamp, spark)
picked from the ones your milestones unlocked. They change no number.

### 2.7 Community milestones

Shown as notches on the health bar. Each one is a shared moment on the event home.

| Health lost | Name | What everyone gets |
|---|---|---|
| 10% | First Crack | The event home background shows the first crack |
| 25% | Shaken | A short story line about the Titan |
| 40% | Repelled | Tier 1 rewards are secured (section 6) |
| 70% | Wounded | Tier 2 rewards are secured |
| 100% | Defeated | Tier 3 rewards, and the event card print upgrades |

"Secured" means it cannot be lost later in the event. Rewards only go up.

---

## 3. Boss types

| Type | Example | Unit | Length | Who | Weak to | Health sized by |
|---|---|---|---|---|---|---|
| Push-up | THE TITAN | push-ups | 7 days | everyone | phases (2.3) | world fighters |
| Squat | THE QUAKE (a giant that walks on fault lines) | squats | 7 days | everyone | Phase 2: plank ×1.5, phase 3: steps ×1.5 | world fighters |
| Plank | THE STILLNESS (a statue that moves only when nobody holds still) | plank seconds / 5 | 5 days | everyone | Phase 2: squats ×1.5 | world fighters |
| Running / steps | THE WANDERER (a figure that walks away; you catch it by walking) | steps / 250 | 7 days | everyone | Outdoor sessions with GPS on ×1.2 (opt-in only) | world fighters |
| Mixed | THE HYDRA (three heads: push-up, squat, plank; each head has its own health) | all | 7 days | everyone | Each head is weak only to its own move; a head that falls removes its daily objective | world fighters, split by head |
| Guild-only | THE WARDEN (a guard at the guild hall) | any of the four | 7 days | one guild | Picked by the leader at start | the guild's counted roster |
| Regional | THE STORM (one per country or region) | any | 7 days | players who picked that region in settings | Regional choice | regional fighters |
| Seasonal | THE FROST WYRM (winter) | all, in four acts | 4 weeks, one act a week | everyone | Each act is a different move | world fighters × 4 |

Notes on each:

- **Running / steps:** steps come only from the in-app session counter (screen on, app open),
  labelled "phone estimate" (`research-running.md` section 1). GPS is opt-in and only adds
  the ×1.2. GPS is never used for region or anti-cheat (`gap.md` point 19). A treadmill
  session counts steps, no GPS bonus.
- **Mixed (Hydra):** good for people who dislike one move. The event home shows three small
  bars, not one big one. The boss falls when all heads fall. Tiers use the sum.
- **Guild-only:** a leader starts it, at most once a month per guild. Health is sized to the
  counted roster (section 7.3), so a guild of 3 can win. It has no world board; it shows only
  inside the guild. It does not overlap with a war: a guild boss week does not count as a war
  week (the guild sits the war out, like `rpg.md` rule 54).
- **Regional:** regions are co-op, not against each other. A region "wins" its own boss.
  There is a regional board for fun, using averages (section 8). Small regions get a smaller
  boss from their own numbers, never a fixed one.
- **Seasonal:** four weeks, but each week is its own act with its own tiers. Missing a week
  only misses that act. No "every day of the season" goals (`rpg.md` rule 45).

**Calendar:** at most **one world boss at a time**, and at most **one a month**.
Guild and regional bosses may run in the same month but not the same week as a world boss.
Two bosses at once would double the push to train.

---

## 4. Keeping effort safe (caps)

This is the most important part. A boss must never become a reason to overdo it.

### 4.1 The daily curve (per person, per day, local day)

| Hits today (after weakness) | Counts for the boss |
|---|---|
| 1 to 40 | Full (×1) |
| 41 to 120 | Half (×0.5) |
| over 120 | Nothing. Still saved in your own log. |

So the most volume damage one person can do in a day is **80**. Plus the Rally hit (10).
**Max 90 a day.**

### 4.2 The weekly limit

- Volume hits count on **at most 5 days** of a 7-day event. On the other days you can still
  show up (Rally hit), and rest days count as shown up.
- So the most one person can ever do to THE TITAN is 5 × 80 + 7 × 10 = **470 hits**.
  That is 0.19% of the 250,000 Titan. Nobody carries the boss alone, and nobody needs to.

### 4.3 What the screen says

- At 40 hits: "Full part done for today. More still helps a bit."
- At 120 hits: "You've done your part today. Rest counts too." The camera screen keeps counting
  for your own log, but the boss bar stops moving for you.
- On a 6th volume day: "Your boss days are full this week. Showing up still counts."
- Never: streak loss, "you're falling behind", red warnings, or a push to come back.
- Pushes: only two, both opt-in. "The Titan woke up" at the start, and the result at the end.

### 4.4 Plain safety copy (no medical claims)

- On the exercise picker: "Stop if something hurts. Knee push-ups count the same."
- No calorie counts, no health promises, no "burn" language.

### 4.5 Why caps instead of rewards for the most

The councils already ruled that training more must never earn more (`drops.md` rules 13-20,
`rpg.md` rules 19, 27). A boss with "top contributor wins a prize" would reward the person who
does 1,000 push-ups in a day. That is the exact thing to avoid. With caps, the best you can do
is what a steady person does.

---

## 5. Verification levels

Two things decide how a hit counts: the **evidence kind** and the **account standing**.

### 5.1 Evidence kinds

| Kind (contract word) | What it is | Hurts the boss | Personal milestones | Event boards and guild race | Shown as |
|---|---|---|---|---|---|
| `camera` | Reps counted on the phone by pose detection (MediaPipe, on device, no video leaves the phone). Liveness prompt at the start. Per-rep summary sent: start time, length, lowest angle, visibility. | Yes, full curve | Yes | Yes | "Camera-counted" |
| `logged` | Sets in the HAVOC workout log for a push-up, squat or plank exercise. Same server guards as today. | Yes, full curve | Yes | Yes | "Logged" |
| `self-entered` | A number typed on the boss screen ("I did 20"). For people with no camera, a bad room, or a phone that is too slow. | Yes, but only the full part: **max 40 hits a day** | Yes | Showing-up half only (section 8) | "Self-entered" |
| `phone-estimate` | Steps from the in-app session counter. | Yes, full curve, steps bosses and step objectives only | Yes | Yes, for steps bosses | "Phone estimate" |
| `health-native` (later) | Steps or workouts from Apple Health / Health Connect in a native app. | Yes, full curve | Yes | Yes | "From Apple Health" |
| `simulated` | Mock data in the prototype. | Prototype only. A real engine refuses it. | — | — | "Simulated" |

Why `self-entered` still counts: the boss is co-op. A person with no camera must still be able
to take part (`research-pose.md` 3.1, body proportions and wheelchair users). The 40-a-day limit
keeps typed numbers from being worth a lot. One person typing 9999 adds at most 40.

Why camera reps are not "better" than logs: pose detection makes errors of about one rep a set
in good light and much more in bad light (`research-pose.md` 2.4). It is good enough for a
shared game. It is not proof. So camera and logged count the same.

### 5.2 Account standing (uses the three tiers in `rpg.md` rules 62-66)

| Standing | Who | What their hits do |
|---|---|---|
| New | Account under 7 days | Hits count like `self-entered` (max 40 a day). No boards. |
| Counted | 7+ days, not flagged | Full rules above. Boards. (Tier 2) |
| Trusted | 30+ days, placed in Ranked, no flag in the last 28 days | Same hits. Needed for any reward that is valuable (Tier 3). In v1 no boss reward is Tier 3, on purpose. |
| Flagged ("Under review") | Flagged by the existing rules | Hits count for their own log and milestones. They do not move the shared bar or boards until the review clears. "Ask for a review" as today. Never called a ban. |

"Trusted logs" in the brief means logged sets from a Trusted account. They count the same.
Trust only opens doors to rare rewards. It never multiplies damage.

### 5.3 Server checks (from `research-pose.md` 3.2 and 5.2)

- One function, `submit_boss_hits(event, session, kind, items[])`, unique on `session`, so a
  retry pays once (`drops.md` rules 52-54 style key `user, source, ref`).
- Max one submission per 20 s per person. One submission covers at most 10 minutes and 200 reps.
- Rep speed: push-ups no faster than 0.6 s on average, squats 0.8 s. Too-even rep timing is a
  soft flag.
- Steps: cadence 60 to 220 per minute, sessions sent within 1 hour of ending.
- A sudden jump far above a person's own history: soft flag for review only.
- The daily curve and weekly limit are applied on the server. The client never sends hits,
  only movements.

### 5.4 Why cheating a boss is low value

A cheater can add at most 470 hits to a 250,000 boss. The worst they do is make a shared win
come a little sooner for everyone. They cannot win a better reward than an honest person,
because no reward depends on being top. Boards use bands and averages (section 8).

---

## 6. Success and failure

### 6.1 Tiers

| Tier | Health lost by the end | Name |
|---|---|---|
| 0 | under 40% | **Held** (the boss walked on) |
| 1 | 40% | **Repelled** |
| 2 | 70% | **Wounded** |
| 3 | 100% | **Defeated** |

If the boss is defeated early (say on Friday), the event stays open for its full length.
Showing up still counts for "Shoulder to Shoulder". Hits after the defeat go to a short
"Victory lap" counter for fun. Nothing more can be won by extra volume.

### 6.2 What you get (you need "Shoulder to Shoulder": showed up on 3 days)

| Tier | Event card print | Cosmetic | Title |
|---|---|---|---|
| Held | Common | — | — |
| Repelled | Rare | Frame "Titan's Shadow" | — |
| Wounded | Epic | Frame + profile background "Cracked Stone" | — |
| Defeated | Legendary | Frame + background + banner piece "Titan's Fall" | "Titanbreaker" |

- The **event card** is an earned card, like a Rank card (`drops.md` rules 33-37): never random,
  never fused, never moved between accounts. Its **print is set by the tier the community
  reached**, the same for everyone who qualified. Effort qualifies you. The community picks
  the print. Chance plays no part.
- People who showed up on 1 or 2 days get the event card in Common print and their milestone
  rewards. Nobody who took part leaves with nothing.

### 6.3 The boss escapes and comes back weaker

If the boss is not defeated, it **escapes**. The result screen says "The Titan escaped,
badly hurt. It will be back." Never "You failed".

- It returns as a **Rematch** event, 4 to 8 weeks later (not the next week).
- Its health at the Rematch = new health from the formula (section 7) × (1 − share of health
  lost last time), but at least 30%. Example: last time it lost 62%. The new formula says
  20,000. The Rematch starts at 20,000 × 0.38 = 7,600.
- The Rematch shows the old cracks on the boss, and a "Scars" line: "Wounded by 1,212 fighters
  on 14/12/2026."
- Rewards already earned are kept. Rewards only go up.
- People who missed the first fight can earn the event card and the "First Strike" milestone in
  the Rematch. That softens the "missed it forever" feeling (FOMO).
- A Rematch win gives the title "Titanbreaker" and the card's Legendary print, plus one extra
  for people who fought both times: title suffix "(Rematch)" next to it, the comeback badge.
- A boss escapes at most twice. On the third fight it is always beatable at Repelled
  (health is capped at what the expected fighters can do at fair effort × 0.6).

### 6.4 Carry-over

- Carries over: personal milestones you already earned, rewards, the boss's scars (as above).
- Does not carry over: hits, daily cap, weekly days. Each event starts clean, so nobody can
  "bank" effort and nobody feels behind.

---

## 7. Sizing health to real participation

The brief's 250,000 push-ups is a good launch story. But the app is a test build with a small
test group. A fixed 250,000 boss would be impossible today. A boss that cannot be beaten teaches
people to stop trying. So health comes from a formula.

### 7.1 The formula (world and regional bosses)

```
health = round_nice( F × S × D )

F = expected fighters
  = active players × join rate
  active players = accounts with 2+ workouts or 3+ shown-up days in the last 28 days
                   (in the region, for a regional boss)
  join rate      = 0.35 for the first event, then the real rate from the last 3 events

S = fair share per fighter for this boss
  = 160 hits for a 7-day boss  (about 4 days × 30 reps + 4 Rally hits)
  = 110 hits for a 5-day boss

D = difficulty: 0.9 for normal, 1.0 for seasonal acts, 0.7 for a first event ever

round_nice = round to 2 significant figures (6,048 becomes 6,000)
```

`D` below 1 means a fair effort from the expected crowd wins with a little to spare.

### 7.2 Examples (THE TITAN, 7 days, D = 0.9)

| Expected fighters | Health | What it is |
|---|---|---|
| 15 | 2,200 | A very small group |
| 40 | 5,800 | A test group (assumed 115 active × 0.35; the real count is not known) |
| 400 | 58,000 | A small live app |
| 1,000 | 140,000 | |
| 1,750 | 250,000 | **The brief's THE TITAN** |
| 10,000 | 1,400,000 | A big app |

The name, the art and the story stay the same at every size. Only the number changes.

### 7.3 Guild bosses

```
health = round_nice( counted roster × 160 × 0.8 )
```

A guild of 3 fights a 380 Warden. A guild of 30 fights a 3,800 Warden. Counted roster uses the
same rule as wars (`rpg.md` rules 43-46): frozen at start, new and flagged members not counted,
excused members taken out.

### 7.4 One honest fix if the forecast was wrong

Health is set when the event opens and is **never raised**. If after the end of day 2 the real
fighters are under 75% of `F`, the boss **stumbles**: health is cut once to match the real
number. The screen tells it as story ("The Titan stumbled. Scouts found a weak spot.") and,
in the event details, plainly: "Health was lowered because fewer people joined than we
expected." It never goes the other way. A crowd bigger than expected just wins sooner.

### 7.5 Muster (before the event)

Three days before a world boss, the event home shows "The Titan is waking" and a "Join"
button. Joining is not needed to fight, but the muster count helps check the forecast. No
countdown clock: it shows the start date (DD/MM/YYYY) only.

---

## 8. Guild contribution race and event boards

### 8.1 Guild race (averages, not totals, like wars)

Each guild gets a score out of 100 for the event:

- **50 for showing up:** the share of counted members who showed up on 3+ days.
- **50 for the part:** the average, over counted members, of `min(their hits, 160) / 160`.
  Self-entered and new-account hits count here only up to their own limits.

Bands by counted roster: 3-9, 10-19, 20-30 (`rpg.md` rule 50). Top 3 in each band get a
banner piece "Titan Vanguard". **Every** guild with 70% showing up gets the banner piece
"Stood at the Titan". A big guild does not win by size, and a guild of 3 can top its band.

### 8.2 Event leaderboard

Personal places would reward the most volume, so the personal board is **banded**:

| Band | Needs |
|---|---|
| Front line | Fair Share (160) and The Long Week (5 days) |
| In the fight | Showed up on 3+ days |
| Joined | Any hit |

Inside a band, names are in alphabetical order. No numbers for strangers.
The **Friends** tab shows exact hits and days for friends only (like the existing Friends
board). Tabs: Friends, Guilds (the race above), Regions (average hits per fighter, for fun),
Bands. Only `camera`, `logged` and `phone-estimate` count for bands; `self-entered` counts
for showing up.

---

## 9. Rewards and the existing economy

### 9.1 What a boss gives

| Reward | Where it lives | Rule it follows |
|---|---|---|
| Event card (one per boss), print by community tier | Drops, as an earned card | `drops.md` 33-37, 48, 50 |
| Event set: "First Strike", "Three Moves", the event card, and the Rematch card if any | Drops, a new set kind "Event set" | Completing it gives a title and a frame (`drops.md` rule 43) |
| Frames, profile backgrounds, nameplate effects | Ecosystem loadout | Cosmetic only (`drops.md` rule 48) |
| Titles ("Stood Against the Titan", "Titanbreaker") | Ecosystem titles list | `ARCHITECTURE.md` section 5 (Ecosystem lists its own titles) |
| Guild banner pieces | Guild banner | `rpg.md` rules 40, 57 |
| Strike animations | Loadout | Cosmetic, no number changes |

**No extra random drops.** A boss does not add drops on top of the weekly cap of 7
(`drops.md` rule 18). Workouts you log during the event earn your normal drops anyway.

**Badges:** the app's achievements are already badges. The comeback marker is shown as a title
suffix, not a new badge, until the cosmetics work picks one meaning for "badge" (`gap.md`
section 5).

### 9.2 Why no RP

1. RP rules stay exactly as Ranked has them. Nothing new pays RP without its own decision
   (`gap.md` point 4).
2. A boss is co-op. RP is personal and competitive. Mixing them turns a shared fight into a
   grind for rank.
3. Camera, self-entered and phone-estimate counts are not strong enough for rank.
4. A workout you log for the boss **already pays its normal RP** (8 RP a workout day) through
   Ranked. The boss adds nothing on top, so nobody is pushed to do a second workout for RP.

### 9.3 Why no growth (stat value) and no XP

- Logged sets already give growth through the Progression engine. Camera and typed reps do not
  feed growth (`gap.md` open decision 1). A boss is an Ecosystem feature: it reads activity and
  pays cosmetics. It never writes into Progression (`ARCHITECTURE.md` section 4).
- No XP, no tokens, no Shards, no "boss coins". Hits exist only inside one event.

### 9.4 Premium

Nothing about bosses is sold. No paid hits, no paid cap raise, no paid Rematch entry, no paid
event card. Premium may later sell cosmetic boss themes shown in full before paying
(`drops.md` rule 51), never the earned ones. Earned and bought cosmetics must look different.

---

## 10. How it plugs into the engines

- **Activity layer** emits a new event `boss_hit` (kind, movement, raw count, session id,
  event id). Camera summaries and step sessions are new `source.table` values.
- **Ecosystem** owns `boss_events`, `boss_state` (health, phase), `boss_contributions`
  (user, event, day, kind, raw, credited, reason), `boss_rewards` through the existing
  `ecosystem_rewards` (unique `user, source_type, source_ref`).
- **Progression** is not touched. It never reads boss tables.
- Health goes to clients by **one Supabase Realtime Broadcast** every 3 to 5 s from a timer
  job, never one message per rep (`research-pose.md` 5.2). The client animates between
  updates and shows its own new hits as "pending" until the next update.
- Contract changes needed (proposed, not made here): `verification` enum adds `camera`,
  `self-entered`, `phone-estimate`, later `health-native`; `ecosystem-reward` adds source
  `boss`; activity event type `boss_hit`. All are additions, fine inside `/1`.
- App blockers before shipping: `camera=()` and the missing `'wasm-unsafe-eval'` in
  `security-headers-worker.js` (`research-pose.md` section 7). Not changed here.
- Where it would live in the app: the existing Events section on Home (`js/events.js`, kind
  `event`) is the door. No new dock place (`gap.md` point 31).

---

## 11. Screens for the mock

Where: `ecosystem/prototypes/boss/` (or where the boss build lands). App look: the kit in
`stat-builder/app/kit/` and copied `css/havoc.css` tokens. 430 px column, black ground, Anton
headings, Hanken Grotesk body. **Amber (`--you`) is you. Blue (`--them`) is the boss.**
Every screen carries a "Simulated" tag, made-up first names, local times, dates DD/MM/YYYY.
One headline number per screen (`rpg.md` rule 5). Bans: no glass blur, no coloured left-border
cards, no emoji headings, no excess glow.

| # | Screen | What it shows | States to mock |
|---|---|---|---|
| 1 | **Event home** | Boss name and art (small), the health bar, phase name and its weakness ("Rooted: weak to squats ×1.5"), today's three objectives with a tick on the one you did, the community objective with a people count, a big "Fight" button, ends on DD/MM/YYYY (no countdown). | Muster ("The Titan is waking", Join), live, phase change moment, defeated early, ended |
| 2 | **Boss character** | Full-height boss art in blues, amber cracks that grow with damage (crack motion), the story in 3 short lines, the four phases as a strip with the current one lit, scars on a Rematch, unlocked abilities as plain chips. | Phase 1 to 4, Rematch with scars, reduced motion |
| 3 | **Health bar** (a part used on 1, 2, 5, 7) | Blue bar, health left as the one number ("3,912 left of 5,800"), notches at 10/25/40/70/100% with names, your pending hits as a thin amber edge, "Updated a few seconds ago". | Normal, pending hits, notch reached, stumble notice (7.4) |
| 4 | **Exercise picker** | Push-up, squat, plank, steps (on steps bosses), with the weakness marked, "Stop if something hurts. Knee push-ups count the same." Ways to add: Camera, Log a workout, Type it in, each with its plain label. Your day so far: "34 of 40 full, 80 max". | Normal, part done today, boss days full this week |
| 5 | **Exercise camera** (from `research-pose.md` 8) | Note before the prompt ("The camera runs only on your phone. No video is saved or sent."), setup drawing of where to put the phone, body outline, "Looking for you…" → "Whole body found", one liveness prompt, 3-2-1, big rep number, thin skeleton in amber, depth bar, hints ("Go a bit lower", "One person in the frame, please", "Find more light"), plank hold timer that pauses with a reason, small fps / GPU chip. | No permission (manual entry offered), body not found, two people, low light, slow phone, cap reached ("Still counting for your log") |
| 6 | **Set summary and send** | Reps counted, reps not counted with reasons ("3 half reps"), hits after weakness and the daily curve shown as one line ("27 reps → 40 hits, 0 over your part"), "Send to the boss", then the bar drops with a hit animation. | Normal, partly over the curve, flagged account ("Counts for you; the shared bar waits for the review") |
| 7 | **Personal contribution** | Your hits this event (the one number), days shown up as 7 dots (rest days filled the same), the five milestones with ticks, your share of the guild part, what each evidence kind added ("Camera-counted 140, Logged 60, Self-entered 20"). | Day 1, mid-week, Front line reached |
| 8 | **Rewards** | Tier ladder (Held, Repelled, Wounded, Defeated) with secured tiers marked, the event card with its current print, frames and backgrounds as previews, titles, the event set progress. Clear line: "Rewards only go up." | Live, ended Defeated (reveal), ended escaped (Rematch promise) |
| 9 | **Event leaderboard** | Tabs Friends (exact numbers), Guilds (race, score out of 100, by band), Regions (average per fighter), Bands (Front line / In the fight / Joined, alphabetical). Your row in amber. | Your guild top of band, small band with a Shadow note if fewer than 4 guilds |
| 10 | **Result** | Defeated: big moment, card reveal (reuse the drops reveal), title earned. Escaped: "The Titan escaped, badly hurt. It will be back." with the share lost and the Rematch window (4 to 8 weeks). | Defeated, escaped, Rematch win with the comeback marker |

The mock uses a fake backend (`fake-boss.js`) with made-up fighters so the bar moves, and the
real on-device camera counter so Andrija can try reps on the phone. Hits from the camera go
only into localStorage. Nothing is sent anywhere.

---

## 12. Open decisions (calls made here, for Andrija)

1. **Daily curve and caps:** 40 full + 80 half, max 90 a day with Rally, volume on 5 days.
   Lower than the 300 suggested in `research-pose.md`, on purpose. Tune with the test group.
2. **Hit values:** push-up = squat = 1, plank 5 s = 1, 250 steps = 1. Simple, not exact effort.
3. **Self-entered reps count** for the boss (max 40 a day), so nobody without a camera is shut
   out. Alternative: count them only for personal milestones.
4. **No RP and no growth from bosses.** Logged sets keep their normal RP and growth.
5. **Event card print set by the community tier**, the same for everyone who qualified.
6. **Health from the formula,** never raised, cut once if joins are under 75% of the forecast.
   The 250,000 TITAN is the launch-scale size.
7. **Escape and Rematch** 4 to 8 weeks later, at most two escapes.
8. **Personal board is banded,** no public personal ranking by hits.
9. **One world boss at a time, at most one a month.**
10. **Knee push-ups count the same.** The camera counter must support them before the mock
    goes to the test group.
11. **Badge meaning:** the comeback marker is a title suffix until the cosmetics work decides
    what a "badge" is.
12. **Guild boss weeks** sit out the war. Alternative: let both run.
13. **Strava data** is not used for bosses (`research-running.md` section 3).
14. A new **Council** should check: the caps, self-entered weight, the camera as evidence, and
    the event card print rule, before any SQL.
