# Stat Builder: initial proposal for the Council (second pass)

## 1. Ten stats: five body, five life

The 10-axis radar stays. Five old stats stay, two of them absorb a neighbour, three leave.

| Side | Key | Stat | Class | Source |
|---|---|---|---|---|
| Body | STR | Strength | Juggernaut | new |
| Body | END | Endurance (muscle + heart and lungs) | Ranger | new |
| Body | MOB | Mobility (joints + flexibility) | Monk | new |
| Body | AGI | Agility (balance, power, coordination) | Striker | new |
| Body | REC | Recovery (sleep, rest, how you handle tiredness) | Warden | new |
| Life | DIS | Discipline | Machine | kept |
| Life | GRT | Grit | Tank | kept |
| Life | LOG | Logic | Strategist | kept |
| Life | CHA | Charisma (absorbs Communication) | Captain | kept, merged |
| Life | CRE | Creativity (absorbs Visual eye) | Idea Smith | kept, merged |

Why:
- **Communication into Charisma.** Both mean "people follow and understand you". With 4 items each they cannot be told apart.
- **Visual eye into Creativity.** Both are "making things". Visual eye was thumbnail work, personal to the old owner.
- **Tech and Business sense leave.** They track age, school, country and income, not the person. They cannot be fair worldwide. Money paths leave with them. Both can return later as an optional "Career" module with its own bank.
- **Learning leaves.** Its items measured study habit (Discipline) or speed of picking things up (Logic). Its signal moves there.
- "Closer" becomes "Captain": leading stays, selling goes.
- Training consistency is scored in Discipline. That is the bridge between the halves.

## 2. Exactly 50 screens: 44 scored, 6 checks

| Stat | Objective test | Fact (counted, recent) | Situation | Self-rating |
|---|---|---|---|---|
| STR (5) | push-ups to failure (knee version allowed); 30-second chair stands; one-leg chair rise, weaker leg | heaviest lift as a multiple of bodyweight (N/A if none) | | carrying heavy things |
| END (5) | plank hold; wall sit hold | longest nonstop walk, jog, ride or swim in 30 days; days with 20+ minutes of continuous movement per week | | three floors of stairs |
| MOB (4) | standing toe reach (knee/shin/ankle/floor/palms); deep squat, heels down, 30 s; hands meeting behind back | | | stiffness after sitting |
| AGI (4) | one-leg balance, eyes closed; standing broad jump in your own foot lengths | sessions of a sport with quick direction changes per month | | catching a dropped object |
| REC (4) | | nights of 7+ hours in the last 7; full rest days per week | sore and tired before training: what you do | energy on waking |
| DIS (5) | | days you did what you planned (last 14); training sessions (last 28 days); longest habit | boring but important task; your plan breaks at noon | |
| GRT (4) | | longest effort with no reward yet; last hard thing you finished that you could have quit | after a failure; after criticism | |
| LOG (5) | 5 new puzzles: sequence, logic syllogism, rate, percentage, spatial. No currency, no famous ones | | | |
| CHA (4) | | strangers you started a conversation with (14 days); times you organised a group (3 months) | group ignores your plan; explain something in 60 s | |
| CRE (4) | 60 s: uses for a brick; 60 s: ways to change a basic push-up | things made from scratch (3 months) | stuck on a problem: what you do | |

Totals: 17 objective, 14 facts, 8 situations, 5 self-ratings. Body 22, life 22. No self-ratings on the life side, where flattery is easiest.

**6 check screens (not scored into stats):**
- 1 prediction: "How many push-ups can you do?" right before the test. Over-predicting by 2+ bands is a flag. Under-predicting is fine.
- 2 overclaim foils: "Which of these have you done?" with real moves and one invented move.
- 3 reversed repeats: earlier facts asked the other way round ("weeks with no training at all", "nights under 6 hours").

**Formats used:** single choice, banded numbers, frequency, experience level, situation, timed hold (in-app timer), timed count (tap counter), 60-second list (one idea per line), multi-select (foils).

**Every item offers two exits:** "I can't do this yet" scores 0. "Skip / not for me" is N/A and not counted. Body tests carry "stop if anything hurts". Ordered scales are never shuffled; puzzle and situation options are. Body tests are spread out, never two in a row.

## 3. Scoring engine

Pure function `score(bank, config, answers) -> result`. Every number sits in `scoring-config.js` with a version.

1. **Item points 0-100** from band tables that bend at the top (diminishing returns). Push-ups 0 / 1-5 / 6-15 / 16-30 / 31-50 / 51+ give 0 / 20 / 45 / 70 / 88 / 100. Knee push-ups x0.6.
2. **Ceiling by kind:** self-rating 70, fact 90, situation 90, objective 100. Picking the nicest words cannot reach the top.
3. **Weights:** objective 1.5, fact 1.0, situation 0.8, self-rating 0.5.
4. **Stat** = (sum of weight x points + 1 x 35) / (sum of weights + 1). The extra "1 x 35" is a small prior. Sparse stats cannot spike to S.
5. **Claim gap:** where a stat has both kinds, if the self-report mean beats the objective mean by 30+, the self-report part is pulled halfway down.
6. **Bodyweight-relative:** tests use your own body and foot length. The one loaded-lift item uses ratio bands (0.5x, 1x, 1.5x, 2x). No age or sex norms in v1. We have no table we can defend. The sheet says "one adult scale". Raw answers are stored so v2 can add age bands and re-score.
7. **Puzzles:** LOG = max(0, right - wrong/3) / 5 x 100. "I don't know" counts 0 but is not punished. A guesser lands near 0.
8. **60-second lists:** distinct non-empty lines after trimming and lower-casing, capped at 15, and banded.
9. **Contradictions:** 8 fixed pairs. Examples: 50+ push-ups but plank under 30 s; 5+ sessions a week but longest habit under 2 weeks; reversed repeat off by 2+ bands. Each is one flag, as is each foil and the prediction miss.
10. **Calibration:** 0-1 flags: none. 2-3: self-report and fact weights x0.75, sheet shows "Calibration: low". 4+: also "Retake when you can answer straight". It never accuses.
11. **Confidence per stat** = answered weight / possible weight. High 75%+, Medium 50-74%, Low under 50%. Fewer than 2 answered items: Unrated ("?").
12. **Overall** = mean of rated stats, low-confidence ones at half weight. It is a score, not a Level. Levels belong to Progression.

## 4. Grades, class, results

- **Grades** kept: S 85+, A 70+, B 50+, C 30+, D below, "?" Unrated. S also needs confidence High and calibration not low.
- **Class** = top two rated stats ("Juggernaut / Strategist"). Ties go to higher confidence, then table order.
- **Build line:** "Body 54 / Life 47".

## 5. The screens (built as a HAVOC app screen)

Uses `css/havoc.css` tokens, the 430 px frame, Anton for questions at poster size, Hanken Grotesk for options, amber for your selection, `FL_SCENE` backdrops that change prop by stat (bar for STR, track for END), `HM.countUp`, `HavocUI.openSheet` for "how this was worked out". The dock hides during the run.

- **Start:** one lit scene, "Build your character", one amber Start. About 15 minutes, pause any time.
- **Question:** no counter, bar, percent or chapter. Next stays off until an answer or Skip. Back always works. Pause saves to localStorage.
- **Timer and counter:** big Anton number, tap to start, tap to stop, enter or tap the count.
- **Review gate:** after the last screen, "Lock in your character?" with Back. Only now does the user learn it is the end.
- **Reveal:** radar draws axis by axis, grades count up, class lands with the crack.
- **Sheet:** overall, class, build line, radar (last run as a blue ghost), 10 bars with grade and confidence dot.
- **Below:** top 2 strengths, bottom 3 weak spots with 2 no-equipment quests each, rule-based observations ("Strength leads Mobility by 30: common and quick to close"), the full breakdown, share card marked "self-reported", Copy stats, Retake, History with +N.

## 6. Separation and JSON

Files: `bank.js`, `scoring-config.js`, `engine.js`, `results-copy.js`, `adapter.js` (simulated app interface), `ui/`. Plain JS, no build step.

Output `havoc.stat-assessment/1`: `assessmentId`, `bankVersion`, `scoringVersion`, `completedAt`, `stats{key:{score, grade, confidence, rated, items}}`, `overall`, `class`, `build`, `calibration{flags, level, reasons}`, `answers` (raw).

It gives a starting profile only. No XP, RP, levels, loot, guild rewards or rankings. Self-reported, so it never feeds Ranked, duels or boards. Progression reads `stats` + `confidence` through one adapter and never writes back. Retakes are free, but only one run per 28 days counts as "official", so retake-farming gains nothing.

## 7. Never claim

No medical or fitness-for-exercise verdicts. No IQ, personality type or job advice. No "stronger than X% of people". No "verified". Never "handicap".

## 8. Risks

- 50 screens is long. Pause/resume, fast taps, varied scenes.
- Body tests cause drop-off. Skip always works; scores still compute.
- Foils can catch honest misreaders, so one flag does nothing.
- No age norms may feel harsh to older users. Council should push on this.
- 60-second lists can be padded with junk. The cap of 15, de-duplication and the bending bands limit the damage.
