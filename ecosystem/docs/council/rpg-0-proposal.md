# Initiative 4, initial proposal: the HAVOC RPG Ecosystem

Status: for the Council. Mockups only. Nothing goes into the app.

## 1. The idea

Guilds, wars, quests and boards that pay for showing up every week, not for being big or strong. Built on Ranked RP, the Duels pace bar and score, the streak, Events and badges.

## 2. Two numbers, no coins

- **RP** stays the season number. Yearly reset, sets your rank. Unchanged.
- **Character XP** is new and lifetime. It sets Character Level (1 to 100). It never resets and never buys anything.
- **No spendable currency** in this initiative. The only one allowed anywhere is Shards from Initiative 2 (duplicate cards, cosmetics only, never sold).

## 3. Character and stats (Progression engine)

The sheet uses the Stat Builder's 10 stats: Strength, Endurance, Mobility, Agility, Recovery, Discipline, Grit, Logic, Charisma, Creativity.

- **Baseline:** the assessment result is frozen. It shows as a faint outline on the radar. Low-confidence stats start as "?".
- **Trained layer:** a solid layer on top that grows from evidence only. It never shrinks. A separate 4-week "form" ring shows a break honestly.
- **Evidence classes:**
  - A, server-checked logs (sets, workouts, duels): full weight.
  - B, ticks guarded on the day (sleep, water, meals, daily tasks, quest steps): half weight.
  - C, a weekly 5-question check-in: quarter weight, at most +1 a stat a week.
- **What feeds each stat:**
  - Strength: e1RM trend, scaled by the pace bar.
  - Endurance: weekly sets and cardio sessions.
  - Mobility and Agility: logged mobility and skill quests.
  - Recovery: sleep ticks, rest days kept, no doubled sessions.
  - Discipline: planned days kept.
  - Grit: weeks kept after a missed one, and streak savers used and recovered.
  - Logic, Charisma, Creativity: life quests only (e.g. "plan your week Sunday night", "train with a friend", "build a custom day in the builder").
- **Diminishing returns:** each 10 points costs 25% more evidence than the last. Life stats cap at +2 a week, so they move slowly and honestly.
- **Quests:** 1 daily (pick 1 of 3, a rest-day option always offered), 3 weekly, 1 seasonal chain of 8 steps. No quest asks for more days than your plan. None pays for a second session on the same day. Quests pay Character XP and stat evidence, never RP.

## 4. Guilds (Ecosystem engine)

- 5 to 30 members. Roles: Leader, Officer, Member. Join: open, request, or invite.
- One guild at a time. 7-day wait after leaving.
- Branding: name, 80-character motto, a banner from preset shapes in amber or blue. No uploads at launch, so moderation stays small.
- **Guild level** comes from "kept member-weeks" (a member with 2+ workouts that week). Levels unlock banner pieces and war history length. Never power.
- **Weekly objective:** "70% of the roster keeps their week". The reward is a banner piece. No penalty for missing it.

## 5. Guild wars

- Monday to Sunday, guild vs guild. Settled Monday 12:00 UTC, so every time zone has finished its Sunday.
- **Roster lock** at Monday 00:00 UTC. Joiners count next week.
- **Score out of 100:**
  - 50 for participation: share of the locked roster with 2+ workouts.
  - 50 for improvement: the mean Duel-style points of members who took part, using the same 4-week window, 10% jump cap and typo rule.
- Both halves are averages, so 6 can beat 30. Raw totals are never used.
- **Matchmaking bands:** size (5-9, 10-19, 20-30), then roster average pace. No rematch within 4 weeks. A small guild may opt up a band, never down.
- **Campaigns:** 12-week leagues inside the year season. Divisions of 8; top 2 go up, bottom 2 go down.
- **Rewards:** a banner trophy for the guild. Members who trained get RP through the existing server-only `ranked_award` (source `guild_war`, one per member per week): 12 win, 6 draw, 4 loss.

## 6. Boards and global play

- Tabs: Friends, Guild, Region (a country you pick, no GPS), Global (the existing top 100), Guilds.
- Personal boards filter by rank tier and pace band.
- **Community milestones** via `events.js`: 4+ workouts that month earns the badge.
- **Country weeks:** participation rate per country, the same fairness rule as wars.

## 7. Anti-cheat, three tiers

- **Casual** (quests, guild objective, stats): today's guards only. Logs on the day, 300 sets a day, no date moves, server clock.
- **Ranked and boards:** account 7+ days, placed, 3 weeks of history. Hidden flags for e1RM jumps past the cap, sets bunched into impossible times, one plan pasted across many accounts, and devices shared by board accounts. A flag hides you from boards and drops your numbers from guild averages. It is not a ban. Appeals go to the admin console with its audit log.
- **Valuable rewards** (season top 100, Olympian, any real prize): manual review, a 30-day-old account, and one short lift video for the top 10 only. No ID, no location.
- **Collusion:** roster lock, one guild at a time, war RP capped at 12 a week, repeat-pairing block. A guild where most members are flagged loses that week's result.

## 8. Three engines, one-way data

- **Assessment** writes `assessment_profile`, versioned and read-only.
- **Progression** reads it once to set the baseline. It reads verified activity, writes its own tables, and exposes `character_snapshot` (level, stats, rank, title).
- **Ecosystem** reads `character_snapshot` and weekly activity totals. It writes only guilds, wars, quests and boards. It emits `war_result` and `quest_done` events; Progression decides any payout.
- Progression never reads Ecosystem tables. No loops.

## 9. Mockup

`ecosystem/rpg/`, phone first, ES modules:
- `mock-data.js` (40 users, 12 guilds) and `mock-backend.js` (fake calls, a "Simulated" tag), apart from the UI.
- **Screens:** Character, Guild find/profile/create/members, War overview and scoreboard and history, Quests with claim, Boards, Rewards.
- **Working actions:** join and leave a guild, switch boards, inspect a member, open a past war, claim a quest, equip a title or banner.

## 10. Money

No paid boosts, ever. Guilds are free. Premium may add banner styles, full war history and one guild-made weekly quest.

## 11. Risks

- **Toxic leaders.** Kick cooldown, report path, leadership passes on after 14 days idle.
- **Cold start.** A starter open guild per region, run by the system.
- **SQL debt.** Ranked and Duels SQL is not run yet. Wars depend on it.
- **Life stats feel fake.** Keep the weekly cap and label them "from habits".
- **Overtraining pressure.** Participation needs only 2 workouts. Rest-day quests exist.
