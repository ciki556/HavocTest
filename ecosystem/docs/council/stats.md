# Council verdict: Initiative 3, the HAVOC Stat Builder

Chairman's verdict, 2026-12-14. Inputs: `stats-0-proposal.md`, five advisors, one peer review,
`BRIEF.md`, `findings/app.md`, `findings/stat-check.md`. Facts checked in the repo by the Chairman
are marked (checked).

## Initial proposal (short)

Ten stats on a 10-axis radar: five body (Strength, Endurance, Mobility, Agility, Recovery) and
five life (Discipline, Grit, Logic, Charisma with Communication folded in, Creativity with Visual
eye folded in). Tech, Business sense and Learning leave. 50 screens: 44 scored items (17 at-home
tests, 14 counted facts, 8 situations, 5 self-ratings) and 6 check screens (1 push-up prediction,
2 invented-move foils, 3 reversed repeats). A pure scoring engine with band tables, ceilings by
answer kind, weights, a small prior, a claim-gap pull-down, contradiction flags, calibration and
per-stat confidence. Grades S to D, class from the top two stats, a "Body / Life" build line.
Built as a HAVOC app screen. Output `havoc.stat-assessment/1`. One "official" run per 28 days.

## Where the council agrees

- Ten stats, five body and five life, on one radar. Andrija asked for half fitness, half whole
  person, and ten axes keep the old radar.
- Discipline, Grit, Logic, Charisma and Creativity stay. Communication folds into Charisma and
  Visual eye into Creativity. Tech and Business sense leave: they track age, school, country and
  income, so they cannot be fair worldwide. The money paths leave with them.
- At-home trials and auto-marked puzzles are the strongest signal and get the most weight.
- Ceilings by answer kind, a small prior, the claim-gap pull-down, flags that only matter from two
  up, and "?" for too few answers. They are cheap and they defend the score.
- The engine is a pure function, separate from the bank, the config, the copy and the UI.
  `assessmentId` and `completedAt` are passed in, so the same answers always give the same JSON.
- The result is self-reported. It never feeds Ranked, Duels, boards, XP, RP, levels or loot.
- No progress bar, counter, percent or "how many left". A review gate at the end.
- The check screens count toward the 50. Nobody may "fix" the total to 56.

## Where the council clashes (both sides)

1. **Learning.** Contrarian: keep it; it is the most trainable life stat and the brief says keep
   old categories. Proposal, First Principles: its items measured study habit (Discipline) or
   "faster than friends" (pure flattery). **Ruling: Learning leaves.** A phone quiz cannot measure
   learning without either repeating Discipline or turning into Logic puzzles, and a stat with no
   honest item is decoration. Its old quests move to Logic and Discipline.
2. **Recovery.** Contrarian and Outsider: fold it into Endurance or Discipline; "sleeping well
   makes me a Warden" sounds passive. Proposal: recovery is on the brief's own list.
   **Ruling: Recovery stays as a body stat.** The brief names recovery outright, and sleep and rest
   are real training inputs Progression can grow from the sleep task. The class is renamed
   **Phoenix** ("bounces back"), which is active.
3. **Trust in typed trial numbers.** Contrarian: a typed number is a guess; only count a trial as a
   trial when the in-app timer ran. Executor and peer review: tapping start and stop proves nothing;
   make the timer optional and never let the score depend on it. **Ruling: Executor.** One kind,
   "trial", weight 1.2 (below puzzles, above facts). The timer only fills the number in.
4. **How many trials.** Proposal: 9 plus two typed lists. Executor: cap at 5. **Ruling: 8.** Three
   of them (toe reach, shoulder reach, squat hold) take under 30 seconds each and tire nothing. The
   tiring ones are only push-ups, chair stands and plank, done last in a fixed order with a rest.
   Total trial time is about 8 minutes.
5. **Spread out or one block.** Proposal: never two in a row. First Principles and Outsider: one
   "Trials" block, now or at the end. **Ruling: one block, fixed order, user picks "first" or "at
   the end" on the Start screen.** A fixed order makes tiredness the same for everyone, and nobody
   gets sent to the floor ten times.
6. **Check screens.** Proposal: 6. First Principles: 3. Contrarian: 2. Outsider: two of the eight
   contradiction pairs catch honest people. **Ruling: 2 check screens, both "nobody is perfect"
   items.** Foils go (they test gym vocabulary, unfair to beginners and non-native speakers).
   Reversed repeats go (the brief bans near-duplicates). The push-up prediction goes (a liar types
   the same number twice). Consistency comes from 4 contradiction pairs between different real
   questions, each one truly impossible.
7. **Idea lists.** Executor: cut both; typing is the worst part and easy to pad. First Principles:
   keep one at 90 s. Outsider: say ideas out loud, tap +1. **Ruling: one idea burst, 60 s, say it out
   loud and tap once per idea, scored up to 15.** No typing. The push-up-variations list goes: it put
   a fitness task in a life stat (Contrarian).
8. **The 28-day official run.** Proposal: keep. Executor: YAGNI, beaten by clearing storage.
   First Principles: Progression reads the first run only, so farming gains nothing.
   **Ruling: First Principles. No official-run rule.** The first finished run that is not "low" is
   the starting profile. Later runs go to History and the ghost radar only.
9. **Class names.** Expansionist: name all 45 pairs. Peer review: with 4-5 items per stat the top
   pair is often noise. **Ruling: two class names joined, each with a one-line meaning; a "Vanguard"
   class when the profile is flat; only stats with enough answers can be in the class.** 45 names
   are postponed until real data shows the pairs are stable.
10. **Overall.** Proposal: a headline score. Expansionist: it reads like an IQ number.
    **Ruling: no overall in the headline.** The headline is the class plus "BODY 54 · LIFE 47".
    Overall stays in the JSON and the breakdown.
11. **App scripts.** Executor: copy 40 lines into `ui/kit.js`, loading `js/` may pull in `gate.js`
    and Supabase. **Ruling: load the app's own kit files read-only.** Checked: `js/havoc-ui.js`,
    `js/havoc-motion.js`, `js/scenes.js`, `js/havoc-icons.js` need no Supabase or gate;
    `HavocUI.t` only uses `BroteinI18n` when it is present (checked). Copies would drift from the app,
    and the brief wants it built as an app screen.

## Blind spots caught

- **Fairness across sexes and ages** (peer review). One adult scale ranks most women low on
  Strength. Fix: an optional scale on the Setup screen using the numbers HAVOC Duels already uses
  (checked in `duel_rules()`: women 0.62, age decline 0.008 a year from 40, floor 0.5). Default is
  no scale.
- **Permanent disability** (peer review). "Can't do one yet" scores 0, which reads missing ability
  as weakness. Fix: every body item has "Not possible for me" (N/A, never lowers the score).
- **Skip beats honesty** (Outsider). Fix: N/A is not counted, but it lowers confidence, and grades
  A and S need enough confidence. Skipping your weak items cannot buy a top grade.
- **Privacy of raw answers** (peer review). Fix: share card and Copy stats hold scores and grades
  only. Raw answers stay on the phone.
- **Units** (peer review). Fix: no kilograms or pounds anywhere. Lifts are asked as a multiple of
  bodyweight; distances show km and miles.
- **Invented thresholds** (peer review). Fix: every threshold is in `scoring-config.js`, marked
  `calibrated: false`; a pilot with real users is required before launch (Postponed).
- **Tests nobody can score alone** (Outsider). Broad jump in foot lengths goes. Eyes-closed balance
  gets a beeping timer. The shoulder reach is felt, not seen. Plank: phone on the floor, tap
  anywhere big to stop.
- **Jargon** (Outsider). No "Calibration", "Confidence Medium", "official run" in the copy.
- **10 labels at 430 px** (Outsider). The radar uses 3-letter keys; full names are in the rows.
- **Stats that can never grow** (First Principles). Each stat now has a named growth source for
  Progression (decision 23).
- **Maths check by the Chairman.** With the proposal's prior (35 at weight 1) and a fact ceiling
  of 90, Recovery could top out at 77 and Discipline at 79: S was impossible on half the sheet.
  Fixed: fact ceiling 100, prior weight 0.5. Every stat now tops out between 87 and 96.

## Recommended solution

Ten stats, 48 scored items and 2 check items, exactly 50 screens. A fixed interleaved order with
one Trials block placed first or last. Five answer kinds with weights and ceilings, a small prior,
age and sex scale only where the app already uses one, a claim-gap pull-down, 4 impossible-pair
checks plus 2 "nobody is perfect" checks, confidence per stat that gates grades. Built on the
app's own kit in `ecosystem/stat-builder/`. The sheet is a character sheet led by class and build,
with a blue ghost of your last run. Its output is a starting point only, read once by Progression.

## FINAL DECISIONS

### A. Folder, files, architecture

1. **Folder.** Everything in `ecosystem/stat-builder/`:
   - `index.html` (one page, all screens)
   - `stat-builder.css` (only what `css/havoc.css` lacks)
   - `bank.js` (the 50 items, order, trials order; data only)
   - `scoring-config.js` (every number in this spec; data only)
   - `engine.js` (pure scoring)
   - `results-copy.js` (class lines, anchors, quests, observations, plain-words labels; data only)
   - `adapter.js` (simulated app interface and storage)
   - `ui/app.js` (screen flow), `ui/screens.js` (question, trial, gate renderers),
     `ui/radar.js` (SVG radar), `ui/share.js` (share card canvas), `ui/timer.js` (timer, counter)
   - `tests/engine.test.js` and `tests/fixtures/*.json` (run with `node --test`, built into Node)
   - `samples/sample-output.json`
   - `README.md` (how to open it, plain English) and `PORTING.md` (how to move it into the app)
2. **Script style.** Classic scripts, like the app: each file is an IIFE that sets one frozen
   object on `globalThis` (`HavocStatBank`, `HavocStatConfig`, `HavocStatEngine`,
   `HavocStatCopy`, `HavocStatAdapter`) and also sets `module.exports` when `module` exists, so
   `node --test` can load them. No ES modules, no build step, no npm, no CDN except Google Fonts.
3. **App kit.** `index.html` loads, read-only, through one `ASSET_BASE` setting (default
   `../../`, set in one `<script>` at the top): `css/havoc.css`, `css/havoc-motion.css`,
   `js/havoc-icons.js`, `js/scenes.js`, `js/havoc-motion.js`, `js/havoc-ui.js`,
   `js/motion/crack-geometry.js`, `js/motion/crack.js`, and `photos/havoc-logo.png`. It never loads
   `gate.js`, `supabase-client.js`, supabase-js, `i18n.js` or the dock. Nothing in the app is edited.
4. **Engine contract.** `HavocStatEngine.score(bank, config, answers, context, meta) -> result`.
   Pure: no `Date`, no `Math.random`, no storage, no DOM. `meta = { assessmentId, completedAt }`.
   `context = { ageBand, bodyScale }`. Also `HavocStatEngine.validate(bank, answers)` returning the
   list of item ids with no answer and no exit. The engine refuses (throws) if
   `answers.bankVersion !== bank.version`.
5. **Versions.** `bank.version = "1.0.0"`, `config.version = "1.0.0"`, `config.calibrated = false`.
   Any change to an item's wording, options or points bumps the bank version. Any change to a
   number in the config bumps the config version.
6. **Three engines stay apart.** The Stat Builder awards no XP, RP, levels, ranks, loot, guild
   rewards or achievements, and writes nothing to any board. The result carries
   `selfReported: true`. Progression reads it through `adapter.startingProfile()` and never writes
   back. The Ecosystem engine never reads it.

### B. The ten stats

7. **The list, in radar order.**

   | # | Key | Stat | Side | Class | Source | Scene prop |
   |---|---|---|---|---|---|---|
   | 1 | STR | Strength | Body | Juggernaut | new | floorbar |
   | 2 | END | Endurance (muscle, heart and lungs) | Body | Ranger | new | kettlebells |
   | 3 | MOB | Mobility (joints and flexibility) | Body | Monk | new | mat |
   | 4 | AGI | Agility (balance, coordination, quickness) | Body | Striker | new | pullup |
   | 5 | REC | Recovery (sleep and rest) | Body | Phoenix | new | bench |
   | 6 | DIS | Discipline | Life | Machine | kept | rack |
   | 7 | GRT | Grit | Life | Tank | kept | plates |
   | 8 | LOG | Logic | Life | Strategist | kept | dumbbells |
   | 9 | CHA | Charisma (absorbs Communication) | Life | Captain | kept, merged | benchpress |
   | 10 | CRE | Creativity (absorbs Visual eye) | Life | Idea Smith | kept, merged | curls |

   Removed: Tech, Business sense, Learning (reasons in Clashes 1 and Agreement). "Closer" becomes
   "Captain": leading stays, selling goes. Training consistency is scored in Discipline: that is the
   bridge between the two halves.
8. **Class lines** (shown under the class name, in `results-copy.js`):
   - Juggernaut: "Moves heavy things. Strength leads."
   - Ranger: "Goes long. Keeps going when others stop."
   - Monk: "Moves freely. Joints go where you ask."
   - Striker: "Quick and steady on your feet."
   - Phoenix: "Bounces back. Rests well, returns ready."
   - Machine: "Shows up. Does what was planned."
   - Tank: "Takes the hit and keeps going."
   - Strategist: "Thinks it through. Patterns come easily."
   - Captain: "People listen, and people follow."
   - Idea Smith: "Makes things. Ideas come fast."
   - Vanguard: "Even build. No weak side, no single lead yet."
   - Unwritten: "Not enough answers to name a class yet."
9. **Plain-words anchors** (shown in each stat's row when opened, and used to explain grades):

   | Key | 30 | 50 | 70 | 85 |
   |---|---|---|---|---|
   | STR | Everyday lifting is sometimes hard. | Handles daily loads. A few push-ups. | Trains strength. 20+ push-ups or a lift near bodyweight. | Very strong for your scale. |
   | END | Short efforts tire you fast. | Moves most days. A 30-second plank. | Regular cardio. 40+ minutes nonstop. | Goes long and hard, an hour or more. |
   | MOB | Stiff. Reaching your shins is a stretch. | Reaches your ankles. Squats with heels up. | Touches the floor. Deep squat, heels down. | Palms on the floor. Moves freely. |
   | AGI | Balance wobbles. Getting up from the floor needs help. | Steady on one leg for a few seconds, eyes closed. | Up from the floor with little help. Plays quick sports. | Clean floor rise. 30 seconds balance, eyes closed. |
   | REC | Short sleep and little rest. | Sleep is fine on some nights. | Most nights 7+ hours. Rest days kept. | Sleep and rest are a routine. |
   | DIS | Plans often slip. | Plans hold about half the days. | Most days go to plan. Habits last months. | Almost every day goes to plan. Habits last a year. |
   | GRT | Setbacks often end things. | Comes back after a break. | Keeps going for months with no reward. | Finishes hard things again and again. |
   | LOG | One or two puzzles right. | About half right. | Most right. | Nearly all right. |
   | CHA | Keeps to yourself. Groups go their own way. | Talks to new people now and then. | Starts conversations and gets groups moving. | People follow your lead often. |
   | CRE | Ideas come slowly. You make little. | Makes something now and then. | Makes things often. Ideas come fast. | Makes things constantly. People ask your eye. |

### C. The 50 screens

10. **Answer kinds, weights, ceilings** (in `scoring-config.js`):

    | Kind | Meaning | Weight | Ceiling |
    |---|---|---|---|
    | `puzzle` | auto-marked, one right answer | 1.5 | 100 |
    | `trial` | you do it now (or enter a recent try) | 1.2 | 100 |
    | `fact` | a count of what you did, recent | 1.0 | 100 |
    | `situation` | what you do in a given moment | 0.8 | 85 |
    | `self` | how something feels | 0.5 | 70 |
    | `check` | not scored, feeds the honesty flags | 0 | none |

11. **Split.** 48 scored + 2 checks = 50. Body 24, Life 24.

    | Stat | Items | Trial | Puzzle | Fact | Situation | Self |
    |---|---|---|---|---|---|---|
    | STR | 5 | 2 | | 2 | | 1 |
    | END | 5 | 1 | | 3 | | 1 |
    | MOB | 5 | 3 | | 1 | | 1 |
    | AGI | 4 | 2 | | 1 | | 1 |
    | REC | 5 | | | 3 | 1 | 1 |
    | DIS | 5 | | | 3 | 2 | |
    | GRT | 5 | | | 3 | 2 | |
    | LOG | 5 | | 5 | | | |
    | CHA | 5 | | | 3 | 2 | |
    | CRE | 4 | 1 | | 2 | 1 | |
    | Total | 48 | 9 | 5 | 21 | 8 | 5 |

    No self-ratings on the life side, where flattery is easiest.
12. **Formats used:** single choice (ordered scale), banded numbers, frequency, duration/experience,
    situation, puzzle with "I don't know", number with − / + and optional timer (holds), number with
    optional 30-second countdown (chair stands), tap counter with 60-second countdown (idea burst),
    variant toggle (push-ups: full / knees), count of helps (floor rise).
13. **Exits.** Never a bare "Skip".
    - Every body item (trials and body facts/self-ratings) has **"Not possible for me"** = N/A
      (injury, disability, pain, no safe space). Not counted.
    - Trials with a number also have **"Can't do one yet"** = value 0, counted.
    - Facts that may not apply have one named N/A (listed per item below).
    - Puzzles have **"I don't know"** = 0 points, counted as answered.
    - Situations and life facts have no N/A: every option is answerable by anyone.
    - Next stays disabled until an option or exit is chosen, or a valid number is entered.
14. **Item bank** (ids are stable forever; points in brackets; ✓ = right answer; options of
    ordered scales are never shuffled; puzzle and situation options are shuffled once per run, the
    answer is stored by option id).

    **Trials (one block, this fixed order)**
    - T1 `mob.toe` trial: "Stand with your feet together and legs straight. Reach down slowly. How
      far do you get?" Knees or above (10) / Shins (35) / Ankles (60) / Fingertips touch the floor
      (85) / Palms flat on the floor (100). N/A.
    - T2 `mob.shoulder` trial: "Reach one hand over your shoulder and the other up your back. Try
      to touch fingers. Feel it, don't look. Do both sides; pick your harder side." Gap bigger than
      a hand (15) / Gap smaller than a hand (45) / Fingertips touch (75) / Fingers overlap (100). N/A.
    - T3 `agi.balance` trial, number 0-30 s, scale `age`: "Stand near a wall. One leg, arms crossed,
      eyes closed. Stop when your foot touches down or your eyes open. Harder leg counts." Optional
      timer beeps every 5 s and twice at 30 s, then stops. Anchors (s:points) 0:0, 3:15, 5:30,
      10:55, 20:80, 30:100. Can't do one yet, N/A.
    - T4 `mob.squat` trial: "Squat as low as you can, feet flat, and hold for 30 seconds." Can't get
      low (10) / Low, but heels lift (30) / Heels down, holding on to something (55) / Heels down,
      no help, under 30 s (75) / Heels down, no help, the full 30 s (100). N/A.
    - T5 `agi.floor` trial: "Sit down on the floor cross-legged, then stand back up. Try not to use
      your hands, knees or arms. How many times did something help?" Couldn't do it (0) / 4 or more
      (30) / 2-3 (55) / 1 (75) / None, with a wobble (90) / None, clean (100). N/A.
    - T6 `str.chair` trial, number 0-60, scale `age`: "Sit on a chair, arms crossed. Stand up fully
      and sit back down as many times as you can in 30 seconds." Optional 30 s countdown. Anchors
      0:0, 8:20, 12:45, 15:60, 18:75, 22:90, 26:100. Can't do one yet, N/A.
    - T7 `str.pushups` trial, number 0-200, toggle Full / Knees, scale `strength`: "As many push-ups
      as you can with good form. Knees on the floor is fine; say which." Knee reps count 0.5 each.
      Anchors 0:0, 1:15, 5:30, 10:45, 20:65, 30:80, 40:90, 50:100. Can't do one yet, N/A.
    - T8 `end.plank` trial, number 0-900 s, scale `age`: "Rest a minute first. Then hold a forearm
      plank, body straight, as long as you can." A skippable 60 s rest count sits at the top of the
      screen. Optional timer: put the phone on the floor, tap anywhere on the big number to stop.
      Anchors 0:0, 15:15, 30:35, 60:60, 90:75, 120:85, 180:95, 240:100. Can't do one yet, N/A.

    Before T1, one interstitial (not a question): "TRIALS. A chair and 2 metres of floor. Stop if
    anything hurts. This is not a medical test." It never says how many trials there are. Every
    trial screen repeats "Stop if anything hurts" in small type.

    **The other 42, in this fixed order**
    1. `dis.planned` fact: "In the last 14 days, on how many days did you do what you planned for
       that day?" 0-2 (10) / 3-5 (30) / 6-8 (55) / 9-11 (75) / 12-14 (100).
    2. `end.days` fact: "In a normal week, on how many days do you move for 20 minutes or more
       without stopping? Walking counts." 0 (5) / 1 (25) / 2 (45) / 3-4 (70) / 5-6 (90) / 7 (100). N/A.
    3. `cha.new` fact: "In the last 14 days, how many conversations did you start with someone new?"
       0 (10) / 1 (35) / 2-3 (60) / 4-6 (80) / 7+ (100).
    4. `log.seq` puzzle: "What comes next? 3, 5, 9, 17, 33, ..." 49 / 57 / 65 ✓ / 66.
    5. `rec.sleep` fact: "In the last 7 nights, on how many did you sleep 7 hours or more?" 0-1 (10)
       / 2-3 (35) / 4-5 (60) / 6 (85) / 7 (100).
    6. `cre.made` fact: "In the last 3 months, how many things did you make from scratch? Anything
       counts: a drawing, a song, a recipe, a video, code, a build, an outfit." 0 (10) / 1-2 (40) /
       3-5 (65) / 6-9 (85) / 10+ (100).
    7. `str.pullups` fact, scale `strength`: "The most pull-ups or chin-ups you can do in a row right
       now?" 0 (value 0) / 1 (1) / 2-4 (3) / 5-8 (6) / 9-12 (10) / 13+ (15). Anchors 0:5, 1:40, 3:60,
       6:78, 10:90, 15:100. N/A "Haven't tried, or nothing to hang from".
    8. `grt.noreward` fact: "The longest you kept working on something before it paid off in any
       way:" A few days (15) / A few weeks (35) / 1-6 months (60) / 6-12 months (80) / Over a year (100).
    9. `mob.stretch` fact: "In a normal week, on how many days do you stretch or do mobility work
       for 10 minutes or more?" 0 (10) / 1 (35) / 2-3 (60) / 4-5 (85) / 6-7 (100). N/A.
    10. `dis.boring` situation: "A boring but important task is due in two weeks. What do you
        actually do?" Wait until it's urgent (15) / Start it, then let it slide (35) / Do it in one
        big push near the end (55) / Split it up and do the first piece this week (85).
    11. `agi.sport` fact: "In the last month, how many times did you play a sport or game with
        sprinting, jumping or quick changes of direction?" 0 (10) / 1-2 (35) / 3-5 (60) / 6-11 (85)
        / 12+ (100). N/A.
    12. `log.syll` puzzle: "No one in the running club is lazy. Some swimmers are lazy. What must be
        true?" Some swimmers are not in the running club ✓ / No swimmers are in the running club /
        Some runners are swimmers / Everyone who is lazy swims.
    13. `cha.plan` situation: "You suggest a plan to a group and nobody picks it up. You:" Drop it
        and go with theirs (30) / Say it again, louder (25) / Ask what each person wants and change
        the plan to fit (85) / Do your plan alone (40).
    14. `rec.sore` situation: "You're sore and tired, and a hard session is planned for today. You:"
        Do it at full effort anyway (30) / Skip it and feel bad (35) / Skip it and rest (65) / Do an
        easy version, or move it a day (85).
    15. `check.skip` check: "Have you ever skipped a workout or exercise you meant to do, just
        because you didn't feel like it?" Never (flag) / Once or twice / Many times / I've never
        planned workouts (no flag).
    16. `end.hard` fact: "In the last 30 days, the longest you kept going while breathing too hard to
        sing (running, cycling, swimming, dancing, a sport):" Not at all (5) / Under 10 minutes (25) /
        10-19 minutes (45) / 20-39 minutes (65) / 40-59 minutes (85) / 60 minutes or more (100). N/A.
    17. `grt.fail` situation: "Something you worked on failed: rejected, lost, a bad result. You
        usually:" Quit that thing (15) / Take a long break from it (35) / Feel bad, then try again
        (65) / Work out why, then go again soon (85).
    18. `cre.burst` trial: "Uses for an empty plastic bottle. Say each one out loud and tap once per
        idea. 60 seconds." Tap counter with a 60 s countdown; the number can also be set by hand
        (0-40). Anchors 0:0, 3:25, 6:50, 9:70, 12:85, 15:100. N/A "Can't do this now".
    19. `str.lift` fact, scale `strength`: "Your best squat or deadlift in the last 3 months, one
        clean rep, compared with your bodyweight:" Under half (value 0.4) / Half to bodyweight (0.75)
        / 1 to 1.5 times (1.25) / 1.5 to 2 times (1.75) / 2 times or more (2.1). Anchors 0.4:30,
        0.75:50, 1.25:70, 1.75:88, 2.1:100. N/A "I don't lift weights".
    20. `dis.sessions` fact: "In the last 28 days, how many workouts did you do on purpose? 20
        minutes or more, any kind." 0 (5) / 1-3 (25) / 4-7 (50) / 8-11 (70) / 12-15 (85) / 16+ (100).
    21. `rec.rest` fact: "If you train hard, how many full rest or easy days do you take in a normal
        week?" 0 (20) / 1 (60) / 2-3 (100) / 4 or more (80). N/A "I don't train hard yet".
    22. `log.rate` puzzle: "One tap fills a tank in 6 hours. A second tap fills it in 3 hours. With
        both open, how long does it take?" 2 hours ✓ / 4.5 hours / 3 hours / 1.5 hours.
    23. `cha.groups` fact: "In the last 3 months, how many times did you organise something for a
        group (a game, a trip, a training session, an event) that people came to?" 0 (10) / 1 (45) /
        2-3 (70) / 4+ (100).
    24. `end.run` fact: "The farthest you ran or jogged without stopping in the last 3 months:" I
        haven't run (10) / Under 1 km, 0.6 mi (25) / 1-3 km, 0.6-2 mi (45) / 3-5 km, 2-3 mi (65) /
        5-10 km, 3-6 mi (85) / Over 10 km, 6 mi (100). N/A "Running isn't possible for me".
    25. `grt.finished` fact: "In the last 12 months, how many times did you finish something hard
        that you could easily have quit?" Never (15) / Once (50) / 2-3 times (75) / 4 or more (100).
    26. `mob.stiff` self: "After sitting for an hour, how do your hips and back feel when you stand
        up?" Very stiff (15) / A bit stiff (35) / Mostly fine (55) / Loose (70). N/A.
    27. `cre.stuck` situation: "You're stuck on a problem and your usual way isn't working. You:"
        Keep trying the same way (20) / Ask someone for the answer (40) / Leave it and hope (15) / Try
        it from a new angle: backwards, simpler, or mixed with another idea (85).
    28. `dis.habit` fact: "Your longest-running habit ever (training, study, practice, any daily
        routine) lasted:" Under 2 weeks (10) / 2-8 weeks (35) / 2-6 months (60) / 6-12 months (80) /
        Over a year (100).
    29. `rec.bedtime` fact: "In the last 7 days, on how many days did you go to bed within the same
        hour?" 0-2 (15) / 3-4 (45) / 5-6 (75) / 7 (100).
    30. `log.pct` puzzle: "A plank goes from 40 seconds to 50 seconds. By what percent did it grow?"
        10% / 20% / 25% ✓ / 50%.
    31. `str.carry` self: "Carrying a heavy bag of shopping up a flight of stairs is:" Very hard (15)
        / Hard (35) / Fine (55) / Easy (70). N/A.
    32. `cha.explain` fact: "In the last 3 months, how many times did you teach someone something (a
        game, a recipe, an exercise, a skill) and they could then do it?" 0 (10) / 1-2 (45) / 3-5
        (75) / 6+ (100).
    33. `check.putoff` check: "In the last month, did you put off something you knew you should do?"
        Never (flag) / Once or twice / Often.
    34. `grt.hard` fact: "In the last 3 months, how many times did you do something hard on purpose
        that nobody asked you to (a long run, a cold shower, a tough talk, a new class)?" 0 (10) /
        1-2 (40) / 3-5 (65) / 6-10 (85) / 11+ (100).
    35. `end.stairs` self: "Walking up three floors of stairs at a normal pace, your breathing:" I
        have to stop on the way (10) / Out of breath at the top (30) / A bit harder, but fine (55) /
        I barely notice (70). N/A.
    36. `agi.trip` self: "When you trip on a step or a kerb, you usually:" Fall (10) / Stumble a lot
        before I catch myself (30) / Catch myself quickly (55) / Barely break stride (70). N/A.
    37. `dis.noon` situation: "Your plan for the day falls apart at noon. You:" Write off the day
        (15) / Promise to do double tomorrow (35) / Do the rest tonight, even if late (60) / Do a
        short version of the most important part today (85).
    38. `cre.eye` fact: "In the last 3 months, how often did someone ask you to pick, fix or judge how
        something looks (a photo, an outfit, a room, a design)?" Never (15) / Once (40) / A few
        times (70) / Often (100).
    39. `rec.wake` self: "30 minutes after waking up, you usually feel:" Exhausted (10) / Groggy (30)
        / Okay (55) / Fresh (70).
    40. `log.cube` puzzle: "A cube is painted on every side, then cut into 27 equal small cubes. How
        many small cubes have paint on exactly one side?" 6 ✓ / 8 / 9 / 12.
    41. `cha.upset` situation: "A friend is upset by something you said. You:" Wait for it to blow
        over (30) / Explain why you were right (20) / Ask what hurt and say sorry for that part (85)
        / Apologise for everything to end it (45).
    42. `grt.critic` situation: "Someone criticises your work. You:" It ruins my day (15) / I ignore
        it (30) / I take what's useful (70) / I take what's useful, then ask for more (85).

    Puzzle screens carry the line "No calculator, no searching. First instinct counts." Puzzles
    score right 100, wrong -33, "I don't know" 0 (a random guesser averages 0).
15. **Run order.** Start screen choice "Trials first" puts T1-T8 before item 1; "Trials at the end"
    (default) puts them after item 42. Inside each block the order never changes, so tiredness is
    the same for everyone and runs can be compared. Among the other 42, no two neighbours share a stat.

### D. Scoring (every number lives in `scoring-config.js`)

16. **Item points.** Choice items: the option's points. Items with anchors (trials with a number,
    `str.pullups`, `str.lift`): `points = interpolate(anchors, value / factor)`, straight lines
    between anchors, flat past the last one (this is the diminishing return). Then clamp to the
    kind's ceiling.
17. **Scale factors** (optional, chosen on Setup, default off; numbers copied from the app's
    `duel_rules()`):
    - `age` factor = `max(0.5, 1 - 0.008 x (ageMid - 40))` for ageMid over 40, else 1. Age bands
      and their mids: 16-29 (25), 30-39 (35), 40-49 (45), 50-59 (55), 60-69 (65), 70+ (75),
      "Don't scale" (factor 1).
    - `strength` factor = age factor x (0.62 if bodyScale is "women", else 1). Body scale options:
      "Women", "Men", "Don't scale" (default, factor 1).
    - Used only by items marked `scale`. The sheet says either "One adult scale" or, for example,
      "Scaled for age 50-59, women's scale".
18. **Claim gap.** For STR, END, MOB, AGI, CRE: if the weighted mean of the answered fact,
    situation and self items is 30 or more above the weighted mean of the answered trials, each of
    those non-trial items above the trial mean is pulled halfway down to it. The reason is recorded.
    It is not a flag.
19. **Honesty flags.** Each true condition is one flag (max 6):
    - `check.skip` = Never.
    - `check.putoff` = Never.
    - X1: `dis.sessions` = 16+ and `dis.habit` = Under 2 weeks.
    - X2: `end.hard` = 60 minutes or more and `end.stairs` = I have to stop on the way.
    - X3: `end.run` is 5-10 km or over 10 km and `end.hard` is Not at all or Under 10 minutes.
    - X4: `str.chair` = 0 and `agi.floor` is 1, None with a wobble, or None clean.
20. **Answer check level** (`calibration.level`): 0-1 flags `ok`; 2 flags `mixed`; 3+ flags `low`.
    At `mixed` and `low`, fact, situation and self weights are multiplied by 0.75 (trials and
    puzzles keep full weight).
21. **Stat score.** `stat = (sum of weight x points + 0.5 x 35) / (sum of weights + 0.5)`, over the
    answered items, clamped 0-100, rounded to a whole number. N/A items are left out. The prior (35
    at weight 0.5) stops a stat built on one or two answers from spiking. Checked tops with every
    best answer: STR 91, END 91, MOB 92, AGI 89, REC 88, DIS 89, GRT 89, LOG 96, CHA 89, CRE 90.
22. **Confidence per stat** = answered base weight / possible base weight (base weights, before
    the 0.75). `solid` 0.75+, `okay` 0.50-0.74, `thin` under 0.50. Fewer than 2 answered items:
    unrated, score `null`, grade `?`.
23. **Grades.** S 85+, A 70+, B 50+, C 30+, D under 30. S needs confidence `solid` and level `ok`;
    A needs confidence `okay` or better. If a rule fails, the grade drops to the highest one allowed
    (S to A, A to B). Grades never use percentiles.
24. **Body, Life, Overall.** Body = mean of rated body stats, `thin` ones at half weight; same for
    Life. A side with fewer than 3 rated stats shows `?`. Overall = mean of Body and Life (or the one
    that exists). Overall is in the JSON and the breakdown, never the headline, and is never called
    a Level.
25. **Class.** Eligible stats: rated with confidence `okay` or `solid`. Fewer than 2 eligible:
    "Unwritten". If 6+ are eligible and the highest minus the lowest is under 12: "Vanguard".
    Otherwise the top two, shown "Primary / Secondary" (for example "Juggernaut / Strategist").
    Ties: higher confidence, then radar order.
26. **What grows each stat later** (for Progression, written into `PORTING.md`; the Stat Builder
    does none of this): STR from logged sets (records), END from cardio and session length, MOB
    from mobility sessions or tasks, AGI from sport sessions and balance tasks, REC from the sleep
    task and kept rest days, DIS from the streak and planned days done, GRT from duels finished and
    comebacks after a broken streak, LOG, CHA and CRE from self-reported quests only (marked
    self-reported in Progression too).

### E. Screens (built as a HAVOC app screen)

27. **Look.** `css/havoc.css` tokens, black ground, the 430 px frame centred on desktop. Anton for
    questions at poster size (`clamp(28px, 8vw, 40px)`, uppercase), Hanken Grotesk 17 px for
    options. Options are full-width `k-row` style rows; the chosen one fills amber (`--you`) with
    amber ink. `FL_SCENE` backdrop at the top of each question, prop by stat (decision 7),
    `tone: 'amber'`. No glass blur, no coloured left borders, no emoji, no card grids, no glow
    beyond the scene lamp. No dock during the run.
28. **Start.** Lit scene, logo, "BUILD YOUR CHARACTER", "Answer straight. About 15 minutes. Pause
    any time." Two choices: "Trials first" / "Trials at the end" (default), with the line "Trials
    need a chair and 2 metres of floor." One amber "Start". Small line: "If you have an injury or a
    health condition, skip the trials or ask a doctor first."
29. **Setup** (after Start, not a question): "Scale a few trials?" Age band chips and Body scale
    chips (decision 17), both default "Don't scale". Line: "Used only to scale a few trials, the
    same way HAVOC Duels does. Stays on this phone." "Continue".
30. **Question screen.** No counter, bar, percent, chapter or stat name. Back (outline) bottom
    left, Next (amber) bottom right, exits as text buttons under the options. Next is disabled until
    an answer or exit. A number outside its range shows an inline line ("Enter 0 to 200") and keeps
    Next off. Back always works and keeps answers. Each answer saves at once.
31. **Trial screen.** Big Anton number (96 px), − and + buttons, tap the number to type, the
    Full/Knees toggle on push-ups, an optional "Start timer" / "Start 30 s" / "Start 60 s" ghost
    button. The score never depends on whether the timer ran. Timer audio is Web Audio beeps, off when
    the phone is muted.
32. **Pause and resume.** Saved in `localStorage` under `havoc.statbuilder.run.v1.0.0` (the bank
    version in the key). On reopening: "Pick up where you left off?" Continue / Start over. A saved
    run from another bank version is dropped, not migrated.
33. **Review gate.** After the last screen: "THAT'S EVERYTHING. Lock in your character?" Amber
    "Lock in", outline "Go back", and "Change an answer" (a list of all 50 short labels with your
    answer; tap to jump there, then Next returns to the gate). `validate()` must return nothing
    before "Lock in" works; otherwise it jumps to the first open item.
34. **Reveal.** About 4 seconds, tap to skip, instant with reduced motion: radar draws axis by
    axis, scores count up (`HM.countUp`), then the class lands with `HavocCrack.play` once.
35. **The sheet**, top to bottom:
    - Class in Anton, its line, then "BODY 54 · LIFE 47".
    - "Your starting point" on the first counted run; the date on later runs.
    - The radar, 3-letter keys only, amber fill; the previous run as a blue (`--them`) ghost
      outline when there is one.
    - 10 rows in two groups (BODY, LIFE): key, full name, score, grade chip (S amber fill, A amber
      outline, others muted), confidence word, change since last run (+N / ±0 / -N). Tap a row to
      open its anchors and its items.
    - Strengths: the top 2 rated stats with their anchor line.
    - Weak spots: the bottom 3 rated stats, each with its 2 quests (decision 36) and "Run it for 30
      days, then retake."
    - Notes: up to 3 observations (decision 37).
    - The answer check line, only when not `ok`: `mixed` "A few answers didn't line up, so counted
      answers were trusted a little less." `low` "Some answers didn't line up. Retake when you can
      for a sharper sheet."
    - "How this was worked out": a `HavocUI.openSheet` sheet with every item (short label, your
      answer, points, kind, weight, any pull-down), the prior, the confidence, the grade rule, the
      scale used, the flags in plain words, and "Starting scale, v1. Not yet checked against real
      users."
    - Buttons: Share card, Copy stats, Retake, History.
36. **Quests** (2 per stat, no equipment):
    - STR: "Push-up ladder: 3 days a week, as many sets of 3 as you can in 5 minutes. Knees are
      fine." / "20 slow chair stands every day."
    - END: "Walk or jog 20 minutes without stopping, 4 days a week." / "Plank every day. Add 5
      seconds each time."
    - MOB: "10 minutes of stretching after every workout or before bed." / "Sit in a deep squat for
      1 minute a day. Hold a door frame if you need to."
    - AGI: "Brush your teeth standing on one leg. Switch legs each night." / "Sit down on the floor
      and stand up 5 times a day. Use less help each week."
    - REC: "Same bedtime, within 30 minutes, 5 nights a week." / "Put one full rest day in your
      week and keep it."
    - DIS: "Pick one daily action under 20 minutes. Rule: never miss two days in a row." / "Plan
      tomorrow the night before. Three tasks, no more."
    - GRT: "Pick one hard thing you've been putting off. 10 minutes of it every day." / "Ask 3
      people for honest feedback on something you made. Write down what repeats."
    - LOG: "15 minutes a day of chess, puzzles or maths problems." / "Before any decision, write the
      options and the numbers down first."
    - CHA: "Start 3 conversations with new people this week." / "Record a 60-second explanation of
      something you know. Redo it 3 times."
    - CRE: "Make one small thing every day for 14 days: a sketch, a recipe, a photo, or a list of 10
      ideas." / "Pick something you use every day. Write 5 ways to make it better."
37. **Observations** (checked in this order, first 3 that are true are shown):
    1. Claim gap fired on X: "Your trials for {X} came in under what you described. The trials
       counted more."
    2. |Body - Life| is 15+: "Your {Body|Life} side leads by {n}. The other side is where your next
       level-ups are."
    3. STR - MOB is 25+: "Strength leads Mobility by {n}. Ten minutes of stretching a day works on
       that gap."
    4. DIS 70+ and REC 45 or less: "You show up a lot but rest little. Rest is part of training."
    5. END 70+ and STR 45 or less: "You go long but lift little. Two short strength sessions a
       week would round you out."
    6. LOG 70+ and DIS 45 or less: "You see the plan clearly. Following it is the next step."
    7. Any body stat unrated: "{X} has no score yet. Do the trials next time to rate it."
    8. Always true, used only to fill: "This is where you start. Your stats grow as you train."
38. **Share card.** A 1080 x 1350 PNG drawn on a canvas: logo, class, class line, "BODY · LIFE",
    radar, 10 keys with grades, date, and "Self-reported starting stats. Not a fitness or medical
    test." Scores and grades only; no answers, no sleep, no lifts. Web Share when available, else
    download.
39. **Copy stats.** Plain text: class, Body/Life, then "STR 62 B" style lines, then
    "Self-reported. havoc stat builder v1". No raw answers.
40. **History.** Up to 24 runs, newest first: date, class, Body/Life, a "+N" per stat against the
    run before. Tap one to see its sheet. "Clear history" asks to confirm first. Retake is free and
    always open; a note suggests retaking every month or two.

### F. Output and integration

41. **Result JSON** (`schema: "havoc.stat-assessment/1"`):
    `schema, assessmentId, bankVersion, scoringVersion, calibrated (false), completedAt,
    selfReported (true), context {ageBand, bodyScale, ageFactor, strengthFactor},
    stats {STR..CRE: {score|null, grade, confidence, rated, answered, possible, items:[{id, kind,
    answer, value, points, weight, pulled}]}}, body, life, overall,
    class {primary, secondary, name, line}, calibration {flags, level, reasons:[ids]},
    observations:[ids], answers {itemId: {option|value|variant|exit}}`.
    Keys and field names never change within schema version 1. Adding a field is allowed; removing
    or renaming one needs `/2`.
42. **Adapter** (`HavocStatAdapter`, the simulated app interface): `getContext()`,
    `saveRun(result)`, `listRuns()`, `clearRuns()`, `startingProfile()`.
    `startingProfile()` returns `{schema: "havoc.starting-profile/1", assessmentId, createdAt,
    stats: {KEY: {score, confidence}}}` built from the first saved run whose level is not `low`, or
    `null`. Standalone it uses `localStorage` (`havoc.statbuilder.history`). In the app, the same
    five functions are rewritten to use the user's profile and their own rows. Nothing else changes.
43. **Tests.** `node --test ecosystem/stat-builder/tests/` must pass with six fixture users and
    saved expected JSON: honest beginner, strong athlete (at least one S), best-answer picker who
    skips trials (no S, level not `ok`), all "Not possible for me" on the body side (body stats
    unrated, life rated), contradiction-heavy (level `low`), older adult with age and women's scale
    (factors applied). Plus: same input gives byte-identical output; a guesser on all 5 puzzles
    averages near 0; the total item count is exactly 50.

### G. Never claim

44. The Stat Builder never says or implies: a medical, health or fitness-to-exercise verdict;
    injury or illness risk; "body age", "fitness age", lifespan or mortality (the floor rise is
    linked to that in research; never mention it); IQ; a personality type; career or job advice;
    any percentile or "stronger than X% of people"; "tested", "verified", "measured", "accurate",
    "validated" or "scientific" in user copy (the code may say `trial`); weight-loss or calorie
    claims; "handicap". It never shows an email address.

## Postponed

- **A pilot with real users** to set the anchors and option points. Required before any public
  launch; until then `calibrated: false` shows in the breakdown.
- **A "Career" module** (Tech, Business sense) as an optional extra bank with its own stats.
- **Named classes for all 45 pairs.** Only once pilot data shows the top pair is stable.
- **A friend's sheet as a rival-blue overlay.** A social feature; it belongs to the Ecosystem
  engine and reads only what a friend chose to share.
- **Short re-checks for one stat** (for example the 3 mobility trials) between full runs, marked
  unofficial, reusing the stable item ids.
- **Server-side scoring** when ported, so the stored result is re-computed from raw answers with the
  same engine (it is pure and loads in Node).
- **Research-based age and sex tables** for each trial, replacing the Duels factors.
- **Translations** (es/fr/de) through `i18n.js` once the copy settles.
- **Premium extras** such as long-term trend charts. The sheet, the share card and retakes are
  never paywalled.

## Rejected (with reasons)

- **Keeping Learning** (Contrarian). No honest item exists for it in a phone quiz; its signal is
  already in Discipline (study habit) and Logic.
- **Folding Recovery into Endurance or Discipline.** Recovery is on the brief's list and has its own
  growth source (the sleep task). Renaming the class to Phoenix fixes the "passive" problem.
- **Invented-move foils.** They test gym vocabulary and English, so they punish beginners and
  non-native speakers.
- **Reversed repeats.** The brief bans near-duplicates, and everyone notices them.
- **The push-up prediction screen.** It catches nothing: a liar types the same number twice.
- **The one "official run" per 28 days.** Nothing competitive rides on the result, clearing storage
  beats it, and the starting-profile rule (decision 42) already stops farming.
- **Trusting a trial only when the timer ran.** Tapping start and stop proves nothing, and the timer
  cannot be used during push-ups.
- **Typed 60-second lists and the push-up-variations list.** Typing measures thumbs, not ideas, and
  the variations list put fitness inside a life stat.
- **Broad jump in foot lengths, wall sit, one-leg chair rise.** Nobody can measure the jump alone;
  the wall sit and one-leg rise overlap chair stands and plank and add tiredness and knee risk.
- **A cap of 5 trials.** Three of the eight are under 30 seconds and tire nothing; cutting them
  would leave Mobility and Agility without trials.
- **Spreading trials through the run.** It sends people to the floor many times and makes
  tiredness different for everyone.
- **A soft "nearly done" signal.** The brief forbids any sign of how many remain; the review gate
  handles the ending.
- **Shuffling the order per run.** A fixed interleaved order already hides sections and keeps runs
  comparable.
- **Overall or "Level" as the headline.** It reads like an IQ score, and Levels belong to the
  Progression engine.
- **A "Straight answers" badge.** It turns the honesty checks into something to game.
- **Copying the kit into `ui/kit.js`.** The app's kit files load cleanly on their own (checked), and
  copies drift.
- **Class only with an 8-point gap** (Contrarian). Replaced by the confidence gate and the Vanguard
  rule, which handle noise without hiding the class from most people.
- **A fact ceiling of 90 and a prior at weight 1.** Together they made S impossible on half the
  stats.
