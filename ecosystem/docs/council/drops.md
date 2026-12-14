# Drops: Council verdict

Initiative 2, the HAVOC Drop System. Interactive mockups only. Nothing goes into the app, no SQL is run.
Chairman's verdict after five advisors and an anonymous peer review. Proposal: `drops-0-proposal.md`.

## Initial proposal (short)

- You train and live well, the app hands you sealed Crates of 3 cards. All cosmetic.
- Six tiers (Common 62% to Legendary 0.4%, Mythic earned). Pity at 15 and 50 crates.
- Up to 8 crates a week: 5 training, 2 habit, 1 weekly, plus milestones.
- Duplicates melt into Shards. Shards craft cards at 4x.
- Friends-only 1-for-1 trading with age and account gates.
- No paid crates ever. Server-only `drop_award()` with a unique key and a fixed roll.
- Three card styles: Floodlight, Spec Sheet, Two-Ink Print. Eleven mockup screens.

## Where the council agrees

- **No money near chance.** No paid drops, rerolls or currency. Everyone keeps this.
- **The server decides everything.** Unique key per award, a fixed roll that cannot be redone, odds shown on screen.
- **Stat Builder results never decide loot.** Drops only listen to logged activity.
- **Moment cards are the best idea in the proposal.** A dated card for a real personal best is the thing people share.
- **The training caps still pay you to train more.** 5 training crates against 2 habit crates is an overtraining nudge. Four of five advisors said so. Training drops must be capped at 3 a week.
- **Mythic from "every set in a season" punishes illness.** Cut it.
- **Trading should not be live in the first version.** Four of five say cut it or park it. The fifth wants a safer swap.
- **Fewer moving parts.** Six tiers, Shards, crafting and pity is too much next to RP, streak, ranks and duels.

## Where the council clashes

1. **What decides the card.**
   - Proposal: chance picks the card and its rarity.
   - First Principles: what you did picks the card; chance only picks the print (how rare that copy looks).
   - Chairman: First Principles wins. Fake habit ticks can then never give a lift card. Duplicates become variants, not junk.
2. **Trading.**
   - Expansionist: a server-paired swap of duplicates has nothing to scam, so no gates are needed.
   - Contrarian: anything scarce that can move grows an off-app cash market, whoever pairs it. Age is a typed number.
   - Chairman: Contrarian wins. Swap is built as a mockup screen, marked parked, off in v1.
3. **How rare is Legendary.**
   - Expansionist: 0.4% is too stingy, use 1% and pity at 30.
   - Contrarian and Outsider: drop the slot-machine look; one simple guarantee bar.
   - Chairman: 1% on day drops, 4% on the weekly drop, one visible bar ("every 10th drop is Rare or better"), and a quiet Legendary guarantee printed only in the odds sheet.
4. **Shards and crafting.**
   - Executor: keep crafting at 3x with a weekly Shard cap.
   - First Principles and Outsider: Shards turn it into a currency game. Drop them.
   - Chairman: no Shards. Three copies of the same print fuse into the next print up. Same pull, no currency.
5. **Card style.**
   - Contrarian and First Principles: Spec Sheet strongest.
   - Outsider: Two-Ink strongest; Floodlight copies the app.
   - Expansionist: Spec Sheet only for Moment cards; add a Negative style.
   - Chairman: each style gets a job. Floodlight for rolled cards, Spec Sheet for earned number cards, Two-Ink for event prints. All three render from one card function with a switch, so Andrija picks by looking.
6. **Scope of the mockups.**
   - Executor: 3 screens first. Outsider: 5.
   - Brief 2.4 names 10 things that must be clickable.
   - Chairman: the brief wins on what exists. Executor wins on order and on one shared data module.

## Blind spots caught

- **Undefined case:** a crate earned last season, opened after its cards retire. Fixed: the card is rolled when it is earned, not when it is opened.
- **One fake set earns a full drop.** Fixed: a real session needs 6 sets across 2 exercises.
- **Moment cards push max testing.** Fixed: only sets of 3 to 10 reps count, using the duel e1RM formula, with the 10% jump cap. You never need to test a 1-rep max.
- **Catalogue maths:** 24 cards a week fills a 30-card catalogue in a week. Fixed: 1 card per drop, at most 7 a week.
- **Reward pile-up after a workout.** No fourth pop-up. The finish screen keeps the RP count-up and adds one quiet line.
- **First week empty state.** Defined below.
- **Accessibility of the reveal.** Rarity is always a printed word and a notch count, never colour alone. Reduced motion has its own reveal.
- **Something goes wrong.** Withdrawal and report rules defined below.
- **"Kindness" and "Focus" cards** had no task behind them. Cut.
- **Age exists** (`profiles.age`) but is typed in and unverified. It cannot carry a trading gate alone.
- **Nobody asked the test group** if they want cards. Do this before any SQL.

## Recommended solution

Effort picks the card. Chance picks the print. You earn at most one drop a day, plus one for a good week. Rest days and habit days count the same as training. A drop holds one card. Three of a kind fuse into a better print. Earned cards (Moments, Ranks, Rivals, Mythics) are never random. Nothing is for sale, nothing moves between accounts, nothing changes RP, rank, streak or duels.

## FINAL DECISIONS

**A. Names (the only words the user sees)**

1. **Drop**: a sealed thing you open. One drop holds one card.
2. **Card**: a subject (for example "Squat") in one **print**.
3. **Print**: the rarity of a copy. Rolled prints: Common, Rare, Epic, Legendary. Earned only: Mythic.
4. **Vault**: where drops wait and cards live.
5. **Set**: a group of subjects. A meter shows "9 of 12".
6. **Fuse**: turn 3 copies of the same card and print into 1 copy of the next print.
7. **Shelf**: 3 cards shown on your profile.
No Crates, Shards, crafting, pity or Uncommon.

**B. Where it lives (engine separation)**

8. Drops are part of System 3 (Ecosystem). They read activity and progression. They never write to workouts, sets, tasks, RP, rank, streak, duels or XP.
9. Drops never read Stat Builder (System 1) answers or scores.
10. Drops never pay RP, XP, streak savers or duel points. Nothing buys drops.
11. Input events (read-only contract, documented in the mockup's `rules.js` header):
    - `training_day` {user, day, sets, exercises, families}: from `set_logs` and `calendar_logs`.
    - `habit_day` {user, day, tasks}: from `daily_task_awards`.
    - `lift_best` {user, family, exercise, e1rm, kg, reps, day}.
    - `rank_reached` {user, season, rank}.
    - `duel_finished` {pair, season, both_finished}.
    - `season_ended` {season, user_rank}.
12. Week = Monday to Sunday on the member's own day (`member_today()`), same as duels.

**C. Earning drops**

13. **Training drop**: a day with at least 6 logged sets across at least 2 exercises. At most 3 a week.
14. **Habit drop**: a day where sleep, water and one more daily task are all logged. Counts on rest days and training days alike.
15. **One drop a day.** If a day qualifies for both, it is a Training drop while the week has fewer than 3, otherwise a Habit drop.
16. **At most 6 day drops a week** (Training plus Habit).
17. **Weekly drop**: 1 extra drop when a week has 4 or more drop days. Any mix counts.
18. Hard cap: **7 drops a week.** Results:
    - 7 training days: 3 Training + 3 Habit (if habits logged) + 1 Weekly = 7.
    - 3 training days and good rest: 3 + 3 + 1 = 7.
    - Never lifts, logs habits daily: 0 + 6 + 1 = 7.
    Training more never earns more.
19. A 4th or later training day still counts for streak and the week. The finish screen says: "Counts for your week. No extra drop today. Rest days count too."
20. A second workout on the same day earns nothing more. More sets earn nothing more.
21. Unopened drops never expire. No timers, no countdowns, no "drop waiting" push notifications, no daily login reward.
22. The first drop an account ever earns is a Rare print.

**D. What card a drop gives (effort picks the card)**

23. **Training drop gives a Lift card.** Six families: Squat, Hinge, Press, Pull, Carry, Core. The card is the family with the most logged sets that day. On a tie, the family you own the fewest copies of.
24. **Habit drop gives a Habit card.** One subject per daily task. The mockup uses six sample tasks: Sleep, Water, Steps, Meals, Stretch, Read. The card is the task logged that day you own the fewest copies of. The real list follows `daily_task_list`.
25. **Weekly drop gives a Season card.** 12 per season (season = the Ranked season, one year). It picks a Season subject you own none of. Once you own all 12, the one you own the fewest copies of.
26. Season cards drop only in their season. After it ends you keep them, stamped with the season. You can still fuse them.

**E. Prints and odds (chance picks the print)**

27. Day drops (Training, Habit): Common 72%, Rare 21%, Epic 6%, Legendary 1%.
28. Weekly drop: never Common. Rare 78%, Epic 18%, Legendary 4%.
29. **The bar**: every 10th drop is Rare or better. A Vault bar shows "4 of 10". Any natural Rare or better resets it.
30. Quiet guarantee: a Legendary by the 100th drop without one. Printed in the odds sheet, not shown as a meter.
31. Odds sheet: one tap from the Vault and from every sealed drop, in plain words, including rules 27 to 30.
32. Every printed copy gets a serial: "#0042". Count per subject, print and season.

**F. Earned cards (never random)**

33. **Moment card**: minted on a new best estimated 1-rep max for an exercise.
    - e1RM = kg x (1 + reps / 30), the duel formula.
    - Only sets of 3 to 10 reps count.
    - The new best must be no more than 10% above the old best. Bigger jumps mint nothing (typo or fake guard).
    - Your first logged sets of an exercise set the baseline and mint nothing.
    - At most 1 Moment card per family per calendar month.
    - The card shows exercise, kg x reps, e1RM, date (DD/MM/YYYY) and "#1 of 1".
    - Bound to you. Never fused.
34. **Rank card**: one per rank, the first time you reach it in a season.
    - Bronze, Silver, Gold: Rare. Platinum, Emerald, Diamond: Epic. Master, Grandmaster, Universal: Legendary. Olympian: Mythic.
    - Uses `photos/ranks/<rank>.png`.
35. **Rival card**: when a duel finishes and both sides did 2+ workouts (same rule as duel RP). Both names, amber against blue, the final score. One per friend pair per season.
36. **Mythic cards**, three per season, earned only:
    - **Ever-Present**: 150 drop days in the season. Rest and habit days count.
    - **Summit**: finish the season at Diamond or higher.
    - **Full Season**: own all 12 Season cards of that season, any print.
    Plus Olympian (rule 34).
37. Earned cards never fuse. They cannot be moved between accounts.

**G. Duplicates and Fuse**

38. Same subject and same print is a duplicate. It stacks: "x3".
39. Fuse: 3 copies of one subject and print give 1 copy of the next print (Common, Rare, Epic, Legendary). Legendary cannot fuse. Mythic is never fused into.
40. Fuse is manual, from Card detail. A confirm sheet shows the 3 cards going and the 1 coming. It cannot be undone.
41. The fused card gets a new serial and the source line "Fused from 3 Rare".

**H. Sets and accessories**

42. Sets: Lift (6), Habit (6), Season (12, per season), Rank (9, Bronze to Universal). Any print counts.
43. Completing a set gives a **title** and a **frame**. Examples: Lift set gives title "Full Rack" and the Iron frame. Habit set gives "Well Kept" and the Linen frame. Season set gives "Season 2027" and that season's frame. Rank set gives "Universal" and the Summit frame.
44. Each Mythic gives a **banner**.
45. Each Rank card unlocks that rank's **nameplate colour**.
46. **Shelf**: 3 card slots on your profile.
47. Random drops give cards only. Accessories come only from sets, Mythics and ranks.
48. Nothing has stats or effects. No card changes RP, duel points, streak, rank or anything that is scored.

**I. Money and law**

49. Never sold: drops, prints, fuses, rerolls, the bar, odds boosts, catch-up packs.
50. No cash value and no way to move cards between accounts. That keeps it outside the loot box rules we know of.
    - Belgium treats paid loot boxes as gambling.
    - The Dutch regulator has acted against tradeable box contents.
    - The UK has industry rules on loot box age and spending.
    - EU consumer bodies have principles on in-game currencies.
    This is not legal advice. Ask a lawyer before trading or any paid cosmetic goes live.
51. Premium (later, not in the mockup beyond one note) may only sell cosmetics shown in full before paying. No random content.

**J. Security (written down only, no SQL)**

52. Server-only `drop_award(user, source, ref)`, revoked from browsers like `ranked_award()`. Unique key `(user, source, ref)`. A replay pays once.
53. The card is decided when the drop is earned: subject by rules 23 to 25, print by HMAC(server secret, key). Opening later shows the same card. Closing the app cannot reroll it.
54. All numbers live in one `drop_rules()` JSON, mirrored in the mockup's `rules.js`.
55. `drop_fuse(subject, print, season)` checks ownership on the server.
56. Existing guards stay the input guard: sets only on the day, 300 sets a day.
57. If the sets or tasks behind an unopened drop are removed on the same day, that drop is withdrawn. Opened cards are kept (cosmetic, day cap already limits abuse).
58. Drop history has a "Report a problem" row that uses the existing report flow. An admin hand-grant with an audit log entry is noted for later.
59. Habits are self-reported. Say so plainly: farming habits only gives Habit and Season cards, capped at 7 drops a week, with no effect on anyone else.

**K. Card styles (three, one renderer)**

60. **Floodlight**: default for Lift, Habit and Season cards.
    - A dark scene from `FL_SCENE`, the subject under one lamp, the name in Anton.
    - Print shows as lamp shape and floor pool: Common wide white, Rare amber edge, Epic tight amber, Legendary amber plus rival-blue second lamp, Mythic full two-lamp duel light.
61. **Spec Sheet**: default for Moment, Rank and Rival cards.
    - Off-white on black, like a race number. One big figure (kg x reps, rank, score).
    - Print shows as a stamped code (C, R, E, L, M) and punched notches.
62. **Two-Ink Print**: event and limited prints.
    - Amber and rival-blue halftone, flat colour.
    - Common one ink, Rare and Epic two inks, Legendary two inks plus a flat foil stamp on the name. No gradients, no glow, no shine sweep.
63. Every card, in every style, prints the print word and 1 to 5 notches (Common 1, Mythic 5). Readable at 72 px wide and without colour.
64. Mockup has a style switch, so any card can be seen in all three. Andrija picks the final defaults.

**L. Placement in the app (for the mockup's framing)**

65. No new dock place. The Vault opens from a "Vault" row on your own profile and from a small count on your face in the top bar ("2").
66. The workout finish screen keeps the RP count-up as the only overlay. Below it one line: "1 drop in your Vault".
67. Empty state for a new account: "Your first drop comes after a workout, or a day with sleep, water and one more task logged." A sealed outline shows where it will sit. No fake cards.

**M. Reveal**

68. Tap the drop to crack it with `HavocCrack`. One beat per print: Common 1, Rare 2, Epic 3, Legendary 4, Mythic 5. Each beat is about 400 ms. Tap anywhere to skip to the end.
69. The print word appears on the last beat, every time.
70. Reduced motion: no crack, no shake. A plain fade to the card with the print word.
71. No sound by default.

**N. Mockup build (what the builders make)**

72. Folder: `ecosystem/drops/`. Plain HTML, CSS and vanilla JS (ES modules). Uses `css/havoc.css` tokens and the HAVOC logo, Anton and Hanken Grotesk.
73. Files:
    - `data.js`: one sample season ("Season 2027"), the full catalogue, a sample collection and history.
    - `rules.js`: pure functions for rules 13 to 41, no DOM. Includes a seeded roll so the mockup is repeatable.
    - `cards.js`: one card renderer with the three styles.
    - `index.html` plus `app.js`: the phone mockup.
    - `styles.html`: the style compare sheet.
    - `tests.html`: plain checks of `rules.js` in the browser.
74. Every screen shows a small "Sample data" tag. Sample people have made-up first names only.
75. Screens, phone first at 375 px, desktop shows the phone centred:
    1. **Vault**: sealed drops, the 10-bar, the shelf, "Odds" link.
    2. **Open and Reveal**: rules 68 to 71.
    3. **Collection**: four sets with meters, filter by print. A full set shows a **Set complete** state with its title and frame and an "Equip" button.
    4. **Card detail**: flip to the back. The back shows where it came from (for example "Training drop, 12/01/2027, Squat had 9 sets"), serial and copies. Contains **Fuse** (rule 40). Moment cards show "Share", which opens a share picture preview (no real export).
    5. **Customise**: equip frame, title, banner, nameplate colour and 3 shelf cards, with a live profile preview.
    6. **Drop history**: a list of every drop, its source and its card, newest first, with "Report a problem".
    7. **Swap (parked)**: a clickable friend-to-friend duplicate swap. Banner on top: "Parked. Not in the first version." Rules shown: friends only, 1 duplicate for 1 duplicate, same print, Common and Rare only, both confirm on a review screen, 18+, account 30 days old, placed in Ranked, 3 a week.
    8. **Odds sheet**: rules 27 to 31 in plain words.
76. A **Try it** sheet in the mockup simulates days so the rules can be seen working: log a training day, a habit day, a rest day, a 4th training day (shows rule 19), a personal best (shows rule 33, including a rejected 15% jump), finish a duel, reach a rank, end the week.
77. Build order: `data.js` and `rules.js` with `tests.html`, then Open and Reveal, Vault, Card detail with Fuse, Collection with Set complete, Customise, Drop history, Swap, `styles.html`.
78. Tests must check: the weekly cap of 7 for all three people in rule 18; one drop a day; the 3 training cap; the 10-bar; the same key always gives the same card; Fuse needs exactly 3; the Moment jump cap and rep range; Season card retirement.

**O. Before anything goes into the app**

79. Show the mockup to the test group and ask one question: "Would you open this after a workout?" Only build SQL if most say yes.

## Postponed

- **Swap and trading going live.** Mocked only. Needs real age checks and a market-abuse plan first.
- **Guild sets and guild cosmetics.** Belong to Initiative 4 (guilds). Per-person caps when they come.
- **Event drops** through `js/events.js`, using the Two-Ink style.
- **Premium cosmetics** sold directly (rule 51), plus extra shelf slots.
- **Print sets** (one subject in every print, or a full Legendary set).
- **Negative card style.** A possible event print later.
- **Real share picture export** for Moment cards, using the existing share picture pipeline.
- **Admin hand-grant and appeals console** with audit log.
- **SQL**: `drop_award`, `drop_fuse`, `drop_rules`, tables and guards. Only after the style pick and the test group check.
- **Translations** (es, fr, de) of drop text.

## Rejected (with reasons)

- **Paid drops, paid Shards, rerolls, paid fuses.** Gambling law risk and pay-to-win. Effort must beat spending.
- **Shards and crafting.** A second currency is the economy we wanted to avoid. Fuse does the same job with no currency.
- **Six tiers including Uncommon.** The catalogue is too small to fill them. Four rolled prints plus Mythic is enough.
- **3 cards per drop and 8 drops a week.** Fills the catalogue in a week. Every later drop becomes junk.
- **5 training drops a week.** Pays people to train every day. Breaks the health rule.
- **Mythic for "every set in a season" or "200 training days".** Punishes illness and injury, rewards never resting.
- **Random "Rest Day Legendary".** A random top card tied to a self-ticked task is the easiest card to farm.
- **Kindness and Focus cards.** No task in the app proves them.
- **Open trading, gifts, "card plus extra".** Scams, real-money markets and minors. The under-18 gate rests on a typed number.
- **Pity counters shown as meters.** Copies the paid loot box look. One 10-bar is enough.
- **Moment cards from 1 or 2 rep sets.** Pushes max testing, an injury risk.
- **A drop pop-up after every workout.** Too many rewards on one screen. One quiet line instead.
- **A new dock place for the Vault.** The dock already holds the main places. The profile row is enough for now.
- **Daily login rewards and expiring drops.** Reward opening the app, not living well. Expiry creates pressure.
- **Cards with stats or effects.** Functional items would be pay-to-win and would leak into scored systems.
- **Drops based on Stat Builder results.** The brief forbids the assessment from deciding loot.
