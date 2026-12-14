# Council verdict: Initiative 4, the HAVOC RPG Ecosystem

Date: 2026-12-14. Mockups only. Nothing goes into the app. Nothing was pushed.
Inputs: `BRIEF.md`, `findings/app.md`, `findings/stat-check.md`, `council/rpg-0-proposal.md`,
five advisors and one anonymous peer review.

## 1. Initial proposal (short)

Guilds, weekly guild wars, quests and boards that pay for showing up, not for size or strength.
Two numbers: RP (season) and a new lifetime Character XP and Level. No coins. A character sheet
with 10 stats: a frozen baseline from the Stat Builder plus a trained layer that grows from
evidence in three classes (logs, ticks, a weekly check-in). Wars scored 50 for participation and
50 for improvement, using the Duels maths. Matchmaking bands, 12-week campaigns, war RP through
`ranked_award`. Three anti-cheat tiers. One-way data between the three engines.

## 2. Where the council agrees

- Wars must score averages, never totals. Half for showing up, half for beating your own usual.
  That is the strongest idea and it reuses real server logic (`duel_week_score()`).
- No spendable currency here. No paid boosts, ever.
- The **kept week** (2+ real workouts) is the heart of the design. Every feature should make a
  kept week more likely.
- Cold start is the main problem, not a side risk. There are no crowds yet, and the Ranked and
  Duels SQL has never been run. Wars must work with zero opponents.
- 12-week campaigns with divisions of 8 are too early.
- Device fingerprinting is out. It goes against the privacy rule.
- Too many numbers. One headline number per screen.
- Settle on Monday after every time zone has finished Sunday. Show local times only.
- The stat list must live in one config file, because the Stat Builder verdict may change it.
- The lift video is too much for a test build.

## 3. Where the council clashes

**War RP.**
- For: the Executor. `ranked_award` with source `guild_war` reuses a safe server path.
- Against: the Contrarian and First Principles. It lets the Ecosystem change Ranked, which breaks
  the engine rule. It lets guild members outrun solo players on the personal board. It is a
  farm for alt-account guilds.
- **Decided: no RP from wars.** Ranked stays a measure of the individual.

**A second XP number.**
- For: the proposal. A lifetime Character XP gives a level that never resets.
- Against: the Expansionist, the Outsider and the peer review. Users will mix up two XPs, and the
  app already has a legacy `profiles.xp` and `level`.
- **Decided: no Character XP.** Character Level comes from lifetime stat growth. The word "XP"
  is not used anywhere in the new engines.

**The weekly check-in (Class C evidence).**
- For: the Expansionist. Life stats need some input, and the check-in is the easiest.
- Against: the Executor and the Contrarian. It is a pure self-claim, which the brief rules out.
- **Decided: dropped.** Life stats grow from habit tracks ticked on the day, counted only as
  kept habit weeks. A single claim never counts. A pattern over a week does.

**Life stats at all.**
- For keeping them: Andrija's answer ("half fitness half full person").
- Against: First Principles and the Outsider. "Build a custom day" is app use, not Creativity.
- **Decided: keep them, but grow them only from real-life habits, not from using app features.**
  They are labelled "self-ticked habit" and never feed anything competitive.

**A live war versus a quiet week.**
- For: the Expansionist. Live progress and nudges are the retention engine.
- Against: the peer review. Pressure on people who are sick, injured or on holiday.
- **Decided: live progress, yes. Nudges, one preset tap only, never to someone excused, and
  each person can mute them.**

**Who owns quests.**
- The proposal puts quests in the Ecosystem, which then pays stat growth. The Contrarian calls
  that a leak.
- **Decided (council overrules the proposal):** personal quests belong to Progression. The brief
  lists "quests, daily and weekly missions" under individual progression (4.3). The Ecosystem
  owns shared guild objectives only. This keeps the flow strictly one-way.

**Country weeks.**
- For: the Expansionist (a story worth sharing).
- Against: the Outsider and the Contrarian (needs crowds, easy to game).
- **Decided: postponed.** A Region board ships. Country versus country waits for numbers.

**Starter guilds run by the system.**
- For: the proposal (somewhere to land).
- Against: the Expansionist. One friend invite brings two or three people; a system guild
  brings none and has no leader.
- **Decided: rejected.** Small guilds of 3 (crews) plus shadow wars solve the cold start.

## 4. Blind spots caught

- **Legacy XP already exists.** `profiles.xp`, `level`, `xp_spent`, the old XP shop and referral
  XP. The new engines never read or write them. Retiring them is a separate app decision.
- **Holidays and savers.** A member on a holiday or using a saver must be excused, not counted as
  a miss. Otherwise guilds push people to train while ill.
- **Roster purges.** Leaders could kick quiet members to raise the score. The roster now freezes
  for the whole week.
- **Two 1-set logs.** A workout counts only with 3+ logged sets.
- **Silent flags.** You cannot appeal what you cannot see. Flags show "Under review" to the
  person, with an appeal button.
- **Sandbagging.** Coasting for a month to spike later. The baseline now has a floor at 80% of
  your best stretch this season.
- **Strangers and minors.** Open guilds mix strangers of any age. Age rule and reporting added.
  No guild chat in v1.
- **Privacy of inspection.** The pace bar is built from age, sex and bodyweight. Pace is never
  shown. Lifts show only if `show_records` is on.
- **Engine loop.** War results feeding progression made a data loop. With quests in Progression
  and no war RP, data flows one way only.
- **Stat set.** This council does not choose the 10 stats. The Stat Builder verdict does. The
  RPG reads whatever keys the assessment sends. The mockup uses the stats-0 list for now.

## 5. Recommended solution

One unit, the kept week. Two numbers a person sees: **RP** (this season, unchanged) and
**Level** (lifetime, from stat growth). A character sheet whose stats grow only from logs and
on-the-day habit ticks, with honest labels. Guilds from 3 to 30 people, so a crew of friends is
just a small guild. A weekly war that always has an opponent: another guild in your band, or your
own shadow. Wars pay honours, never RP. Three anti-cheat tiers that grow stricter as the reward
grows, with no fingerprinting, no ID and no location. Assessment, Progression and Ecosystem
stay separate with strictly one-way data.

## 6. FINAL DECISIONS

### A. Names and numbers a person sees

1. **RP** stays exactly as Ranked has it today. Yearly season, sets your rank. Nothing in this
   initiative pays RP.
2. **Level** (Character Level, 1 to 100) is new and lifetime. It never resets and never buys
   anything. Code name `character_level`. The word "XP" is not used in the new engines.
3. **Growth** is the unit stats grow in, shown with one decimal ("+1.5 Discipline").
4. **No spendable currency.** The only currency in the whole ecosystem is Shards from Initiative
   2 (cosmetic only, never sold).
5. **One headline number per screen:** Character = Level. Quests = this week's quests done.
   Guild = Guild weeks kept. War = this week's score. Boards = RP.
6. Legacy `profiles.xp`, `level`, `xp_spent` are never read or written by the new engines.

### B. Core unit

7. A **qualifying workout** is a training day with 3 or more logged sets.
8. A **kept week** is 2 or more qualifying workouts in your own local Monday to Sunday.
9. Only one workout a day counts toward anything. Nothing rewards a second session on the same day.

### C. Character sheet (Progression engine)

10. The stat list comes from one file, `ecosystem/rpg/config/stat-keys.js`. The mockup uses the
    stats-0 list: Strength, Endurance, Mobility, Agility, Recovery (body); Discipline, Grit,
    Logic, Charisma, Creativity (life). If the Stat Builder verdict changes the list, only this
    file and the matching rules in `progression-rules.js` change.
11. **Baseline** = the first official Stat Builder run (one official run per 28 days). It is
    frozen. It shows as a thin outline on the radar.
12. A stat the assessment marked Unrated starts at 35 and shows "?" until it has 4 weeks of
    evidence. A later official run may fill a "?" stat once. It never changes a rated baseline.
13. Later official runs show as a blue ghost outline, for comparison only.
14. **Stat value** = baseline + growth earned, capped at 100. It never goes down.
15. **Diminishing returns:** each raw gain is multiplied by 1 ÷ (1 + current value ÷ 50). At 0 a
    gain counts in full, at 50 it counts half, at 100 a third.
16. **Level counts raw growth** (before the cut in rule 15), so a strong starter is not punished.
    Getting from Level n to Level n+1 costs 2 + 0.1 × n raw growth. Level 100 needs 693 raw
    growth in total: about 5 years at a steady 2.5 a week.
17. Two evidence kinds only:
    - **Logged:** sets, workouts, duels, streak, plan days, savers and holidays. Worked out on
      the server from guarded logs.
    - **Ticked:** daily tasks and habit tracks, ticked on the day only (the existing
      `daily_tasks` guard: today, trusted to within one day).
18. **Habit tracks.** You may run at most 3 at once, picked from a fixed list. No free text.
    A **kept habit week** is the habit ticked on 4 or more days of the 7. Single ticks pay nothing.
    The list for the mockup:
    - Sleep 7+ hours (Recovery, the existing sleep task)
    - 10 minutes of mobility (Mobility)
    - 10 minutes of balance or skill work (Agility)
    - 20 minutes of cardio (Endurance)
    - 15 minutes of puzzles, chess or maths (Logic)
    - Talk to someone new, or call a friend (Charisma)
    - Make or sketch something for 15 minutes (Creativity)
19. **Weekly raw gains, per stat, with a weekly cap** (all in `progression-rules.js`):
    - Strength: +1.0 for a kept week with 6+ sets of big lifts. Plus +0.5 for each 1% your best
      big-lift e1RM beats your 8-week best (Duels jump cap of 10% and typo rule apply). Cap 2.5.
    - Endurance: +1.0 for 30+ logged sets across 2+ days. +1.0 for a kept cardio habit week.
      Cap 2.0.
    - Mobility: +1.5 for a kept mobility habit week. Cap 1.5.
    - Agility: +1.5 for a kept balance or skill habit week. Cap 1.5.
    - Recovery: +1.0 for a kept sleep habit week. +0.5 for a week with at least 1 full rest
      day and no more training days than your plan. Cap 1.5.
    - Discipline: +1.5 if you trained 80%+ of your plan days. +0.75 if 50 to 79%. Cap 1.5.
    - Grit: +2.0 for a kept week right after a missed week. +1.0 for a kept week in which you
      used a saver. +1.0 each time your run of kept weeks reaches 4, 8, 12 and so on. Cap 2.0.
    - Logic, Charisma, Creativity: +1.0 for a kept habit week on that stat's habit. Cap 1.0.
20. Life-stat growth from habits is labelled **"self-ticked habit"** on the sheet. It never
    feeds RP, boards, wars or anything public that is ranked.
21. Every gain shows one plain line: "+1.5 Discipline: you trained 4 of your 4 planned days."
22. Each stat shows "+N this month". There is no form ring. A quiet month just shows +0.

### D. Quests (Progression engine)

23. Quests are personal and live in Progression. They are checked only from logged and ticked
    data, never from a "done" button.
24. **Daily:** pick 1 of 3 each day. On a plan rest day one option is always a rest quest (for
    example "Tick sleep and water"). Rest quests only appear on your plan's rest days. Pays
    +0.2 raw growth to the quest's stat.
25. **Weekly:** 3 quests, set on Monday. Pays +0.5 each. None asks for more training days than
    your plan.
26. **Season path:** 8 steps across the year. A new step opens every 6 weeks. Pays +1.0 a step.
    Step 8 pays a title.
27. Quest growth has its own cap: +2.0 a week in total, on top of rule 19.
28. "Claim" plays the reward moment once. Missing a claim loses nothing; it is paid at the
    end of the week anyway.

### E. Guilds (Ecosystem engine)

29. Size **3 to 30** members. A guild of 3 or 4 friends is a crew. Same rules, nothing separate.
30. Roles: **Leader**, **Officer**, **Member**. Joining: Open, Request, or Invite only.
31. One guild at a time. After leaving, you wait **7 days** before joining another.
32. Creating a guild needs an account **14+ days old** that is placed in Ranked.
33. **Age:** you must be **16 or older** to create or join Open and Request guilds. Under 16, or
    no age set: Invite-only guilds, and only through someone already on your friends list.
34. **Branding:** name 3 to 24 characters, motto up to 80 characters, banner from **12 preset
    shapes** in amber or blue. No uploads.
35. **No guild chat in v1.** Guild members talk through the app's existing chats.
36. **Reporting:** report a guild (name, motto) or a member through the existing report flow
    into the admin console with its audit log. The leader never sees who reported. Admins can
    reset a name or motto.
37. **Kicks:** at most 3 a week per guild. A kicked member cannot rejoin that guild for 7 days.
38. **Leadership:** if the Leader is idle 14 days, it passes to the longest-serving Officer, then
    the longest-serving Member.
39. **Weekly objective:** "70% of the counted roster keeps their week". When met, the guild
    gets one **Guild week kept**. Missing it costs nothing.
40. **Guild weeks kept** is the guild's one number. No guild level. Banner pieces unlock at 1,
    4, 12, 26 and 52 Guild weeks kept. Unlocks are cosmetic only.

### F. Guild wars (Ecosystem engine)

41. A war is one week. Each member's week is their own local Monday to Sunday.
42. **Settle:** Monday 12:00 UTC, when every time zone has finished Sunday. The screen shows
    this in the person's local time only.
43. **Roster freeze:** the counted roster is fixed at settle for the coming week. People who
    join count from the next week. People who leave or are kicked still count for that week.
44. **Not counted:** members whose account is under 7 days old, and flagged members (rule 62).
45. **Excused:** a member on a holiday, or who used a streak saver that week, is taken out of the
    count. Not a miss.
46. If fewer than **3** members are counted, the guild sits the week out. No result.
47. **Score out of 100:**
    - **Showing up, 50:** 50 × (members who kept their week ÷ counted members).
    - **Beating your usual, 50:** the average over members who kept their week. Each member's
      ratio = this week's big-lift index (`duel_week_score()` inputs: e1RM = kg × (1 + reps ÷ 30),
      second-best set, 10% jump cap, typo rule) ÷ their baseline. Baseline = the higher of their
      last 4 weeks' average and 80% of their best 4-week stretch this season. A ratio of 0.95
      or lower scores 0, 1.00 scores 25, 1.05 or higher scores 50, in a straight line between.
    - A member with fewer than 3 weeks of lift history, or no weighted sets that week, scores 25.
48. Members see it as one line: "Half for showing up, half for beating your own usual."
49. **Tiebreak:** higher "beating your usual" half, then the smaller counted roster. Then a draw.
50. **Bands** by counted roster: **3-9**, **10-19**, **20-30**. A guild may opt up one band,
    never down.
51. **Pairing:** at settle, inside a band, guilds pair by closest average war score over their
    last 4 weeks. No rematch within 4 weeks while another opponent exists.
52. **Shadow war:** if no opponent is free, the guild plays its **Shadow**: its own average score
    over its last 4 settled weeks (50 in its first week). Beat it by 1 or more to win, within 1
    is a draw.
53. Real pairing turns on in a band only when **4 or more** guilds in it had 3+ counted members
    last week. Until then every guild in that band plays its Shadow.
54. A guild can switch wars off. It keeps its weekly objective.
55. **Live all week:** "4 of 9 have kept their week", both sides' showing-up bars, and the
    score so far.
56. **Nudge:** one preset tap, "Your guild is counting on you this week". At most one per sender
    per person per week. Never to excused members or anyone who has kept their week. Anyone can
    mute nudges.
57. **Rewards:** a trophy piece for the guild banner on a win. A **war record** (wins, draws,
    losses) on the guild screen. Personal war honours ("Kept 10 war weeks", "Kept 25", "Kept 50")
    are Ecosystem titles. **No RP. No stat growth.**

### G. Boards (Ecosystem engine, reading Progression)

58. Tabs: **Friends**, **Guild**, **Region**, **Global**, **Guilds**.
    - Friends: RP.
    - Guild: kept weeks this season (no lifts).
    - Region: RP inside your country.
    - Global: the existing top 100.
    - Guilds: Guild weeks kept this season, inside your band.
59. Personal boards can filter by rank tier. Level never ranks anyone.
60. **Country:** picked in settings, no GPS. Changes take effect next season.
61. **Inspect a member:**
    - Guildmates see face, name, rank, Level, title, kept weeks this season and the radar.
    - Strangers see face, name, rank, Level and title.
    - Lifts only if the person has `show_records` on.
    - The pace bar is never shown.
    - Life stats always carry the "self-ticked habit" label.

### H. Anti-cheat, three tiers

62. **Tier 1, Casual** (sheet, quests, habits, weekly objective): today's guards only. Logs on
    the day, 300 sets a day, no date moves, server clock, weekly caps from rules 19 and 27.
63. **Tier 2, Competitive** (boards and wars): account 7+ days and placed, as Ranked does today.
    Server flags from logs only:
    - 3 typo drops in 4 weeks.
    - The 300-set cap hit.
    - 20+ sets in a row logged under 15 seconds apart.
    - Two accounts in the same guild with the same exercises, kg and reps on 3+ days.
    A flag hides you from Region, Global and Guild boards and takes you out of both sides of
    your guild's count. You see an **"Under review"** label with **"Ask for a review"**, which
    goes to the admin console with its audit log. Answer within 7 days. A flag clears itself
    after 28 clean days. It is never called a ban.
64. If **half or more** of a guild's counted roster is flagged in a week, that war is void and
    the opponent gets the win.
65. **Tier 3, Valuable** (season top 100, Olympian, any future real prize): account 30+ days and
    a manual admin review of the log history before the reward is shown. The reward is held
    until then. No ID, no location, no video in v1.
66. **Collusion guards:** one guild at a time, 7-day wait, roster freeze, kick limit, 4-week
    rematch block, and no RP from wars, so a guild of alts gains nothing that counts.
67. Never collected: device fingerprints, GPS, ID documents.

### I. Engines and data contracts

68. **Assessment** writes `havoc.stat-assessment/1`. It never writes anything else.
69. **Progression** reads the assessment output (official runs only) and `weekly_activity`
    (per member per local week: qualifying workouts, sets, big-lift e1RM bests, plan days, rest
    days, habit ticks, saver used, on holiday). It owns stats, growth, Level, quests and titles.
    Ranked (RP and ranks) is part of Progression and is unchanged. It exposes
    `havoc.character-snapshot/1`: level, stats{key:{baseline, value, monthGain, source}}, rank,
    rp, titles, equippedTitle.
70. **Ecosystem** reads `character-snapshot` and `weekly_activity`. It owns guilds, members,
    wars, war weeks, guild objectives, boards, honours and the loadout (equipped title, frame and
    guild banner; accessories come from Initiative 2). It writes nothing that the other two read.
71. Data flows one way only: Assessment → Progression → Ecosystem. No events go back.

### J. Money

72. Guilds and wars are free. No paid boosts.
73. Premium may add: 6 extra banner shapes, 4 extra frames, and a month-by-month growth chart on
    the sheet. All cosmetic or history about yourself. Nothing that wins.

### K. The mockup (`ecosystem/rpg/`)

74. Files, plain ES modules, no build step:
    - `config/stat-keys.js`, `config/progression-rules.js`, `config/ecosystem-rules.js`: every
      number above
    - `engines/progression.js`, `engines/ecosystem.js`: pure functions, no DOM
    - `mock/mock-data.js`: 40 users with generic worldwide names, 12 guilds across all three
      bands, 8 weeks of history
    - `mock/mock-backend.js`: fake calls with a delay
    - `ui/`: screens
    - `index.html`
    - `tests.html`: runs both engines on fixed inputs and shows pass or fail
75. Bottom bar: **Character, Quests, Guild, War, Boards**. **Rewards** opens from Character and
    after every claim.
76. **Screens:**
    - Character: Level, radar with baseline outline and trained layer, 10 stat rows with
      "+N this month" and the source label, rank and RP, titles, equipped items.
    - Quests: daily pick, weekly, season path, claim.
    - Guild: find with filters (band, join type), profile, create, members and roles, Guild
      weeks kept, banner pieces.
    - War: live overview, both sides, member contributions (kept or not, never lifts), past
      wars, Shadow war state.
    - Boards: the five tabs and a tier filter.
    - Rewards: titles, honours, banner pieces, sample accessories marked "from the Drop System".
    - Inspect member.
77. **Working actions:** join and leave a guild (with the 7-day wait), create a guild, switch
    boards, inspect a member, open a past war, pick and claim a quest, send a nudge, equip a
    title, frame or banner piece, report a guild.
78. A switch on screen flips between **"Launch week"** (3 guilds, every band in Shadow wars) and
    **"Busy"** (12 guilds, real pairing).
79. Every screen carries a **"Simulated"** tag. All times are shown in local time.
80. Look: `css/havoc.css` tokens, Anton and Hanken Grotesk, black ground, amber for you, blue
    for the rival guild, the 430 px phone column, `photos/havoc-logo.png` untouched. The design
    bans hold: no glass blur, no coloured left-border cards, no emoji headings, no generic SaaS
    cards, no excess glow.
81. Copy rules: never "handicap", no invented email, no medical claims, and life stats always
    say "self-ticked habit".

### L. Before anything goes live (for the handoff)

82. Run the Ranked and Duels SQL first. Wars depend on `duel_week_score()` and Ranked placement.
83. Decide what happens to legacy XP (`profiles.xp`, `level`, the XP shop, referral XP) as
    its own app decision.

## 7. Postponed

- **12-week campaigns, divisions, promotion and relegation.** They need dozens of active guilds
  per band. Revisit when a band has had 32+ active guilds for 4 weeks.
- **Country weeks (country versus country).** Needs crowds. The Region board ships first.
- **Guild-paid Premium** (a leader pays, members get cosmetics). Revisit once billing exists.
- **Guild-made weekly quests.** Farming route and a moderation job. Revisit with anti-cheat
  numbers from real wars.
- **Lift video for top-10 rewards.** Only if a real-world prize ever exists. Then opt-in, with
  who sees it and when it is deleted stated up front.
- **Guild chat.** Needs moderation tools first.
- **Banner uploads.** Same reason.
- **Age and sex norms in stats.** Waits on the Stat Builder v2.
- **Retiring legacy XP.** An app decision, not part of this initiative.

## 8. Rejected

- **RP from wars.** It breaks the engine rule, it gives guild members an edge over solo players
  on a personal board, and it is a farm for alt guilds.
- **A second XP number (Character XP).** It is confusing next to RP and clashes with legacy XP.
  Level comes from growth instead.
- **The weekly 5-question check-in as evidence.** A pure self-claim, which the brief rules out.
- **App-use quests feeding life stats** ("build a custom day" for Creativity). App use is not
  a trait.
- **Guild level.** One more number with no job. Guild weeks kept does it.
- **The 4-week form ring.** It adds a number and repeats "+N this month".
- **Device matching or fingerprinting.** Invasive and against the privacy rule.
- **Silent flags.** They cannot be appealed. Replaced by "Under review".
- **System-run starter guilds.** They have no leader and bring no new people. Crews and Shadow
  wars fix the cold start.
- **Premium "full war history".** Hiding your own history is petty and costs code.
- **Pace bands as a board filter, and pace on inspect.** Pace is built from age, sex and
  bodyweight. It stays private.
