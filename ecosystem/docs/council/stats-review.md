# Council review: the finished Stat Builder (2026-12-14)

This is a hard second look at the built Stat Builder. Five voices read the bank, the scoring,
the sheet words and the screens, and tried to break them:

- **P**: a test designer (psychometrician)
- **E**: an exercise scientist
- **G**: a game designer
- **U**: a doubting user who tries to cheat
- **I**: an inclusivity reviewer (older people, disabled people, beginners, people outside the UK and US)

Everything marked "Fixed" is now in the code. The run still has exactly 50 screens: 48 scored and
2 checks. No stat was added or removed.

New versions: bank `1.1.0`, scoring `1.1.0`, sheet words `1.1.0`. Old paused runs are dropped,
as planned. Saved sheets stay readable, because the result format did not change.

## What was found and fixed

### R1. A better answer could lower a score (P, U). Fixed.
- **Problem:** the claim gap switched on all at once. Once the gap between your trials and your
  other answers reached 30, every answer above the trials was pulled halfway down. One step up on a
  fact could cost about 6 points.
- **Fix:** there is no switch now. On Strength, Endurance, Mobility, Agility and Creativity, an
  answer keeps every point up to 30 above your trial average. Past that line, only half of the extra
  counts. A better answer can never lower the stat.
- **Effect:** the cheater who claims big lifts after weak trials still drops (Strength under 50 in
  the test). An honest lifter who is bad at push-ups loses less than before.
- **Check:** across 945 one-step changes for five honest test users, no stat went down. Before, a
  few did. The test now demands zero.

### R2. The breakdown text said things that were not true (P). Fixed.
- "Each answer gives points from 0 to 100" was wrong: a wrong puzzle gives -33. The rule now says
  so, and why: guessing does not pay.
- With one honesty flag, the sheet said answers "weigh a little less". They did not: the weight
  only drops at 2 flags. Now one flag says "On its own it changes nothing."
- The claim gap rule is now listed with the other rules.

### R3. The best answer was always the longest (P, U). Fixed.
- **Problem:** in all 8 situation questions, the best option was the longest and most careful one.
  Anyone who always taps the longest answer got the top score.
- **Fix:** all 32 situation options were rewritten to similar lengths. The best one is never the
  longest. Points and option ids are unchanged. A test checks this.

### R4. The Logic line could claim the wrong count (P). Fixed.
- **Problem:** 3 right and 2 wrong scores 46. The sheet then said "One or two puzzles right".
- **Fix:** new lines: "A few puzzles right, or none", "More right than wrong", "Most puzzles
  right", "Nearly every puzzle right". A test tries all 243 ways to answer the 5 puzzles and checks
  the line never over-claims.

### R5. One honesty flag could catch honest people (P, E). Fixed.
- **Problem:** flag X3 compares your farthest run (last 3 months) with your longest hard effort
  (last 30 days). Someone who ran 5 km two months ago and was ill this month got flagged.
- **Fix:** the hard-effort question now also asks about the last 3 months.
- Also noted in the config: X2 and X3 both read the same question, so at most 5 of the 6 flags can
  fire at once.

### R6. People who cannot train lost Discipline (I). Fixed.
- **Problem:** "How many workouts did you do on purpose?" sits in Discipline and had no way out.
  An injured or disabled person scored 5 there.
- **Fix:** it now has "Training isn't possible for me right now". Like every other "not possible"
  answer, it is left out, not counted as zero.

### R7. Easy escapes and misreadings (U, P). Fixed.
- **Pull-ups:** the way out said "Haven't tried, or nothing to hang from". "Haven't tried" was an
  easy dodge for anyone who cannot do one. It now says "Nothing to hang from, or not possible for me".
  "0" is still there for an honest zero.
- **Rest days:** "If you train hard, how many rest days..." People who do not train read past the
  "if" and picked "4 or more" for 80 points. The question now starts "Do you train hard?" and says
  where the "I don't train hard yet" answer is.
- **Asked for your eye:** the options were "A few times" and "Often", which mean different things to
  different people. They are now "2-3 times" and "4 or more times".

### R8. Safety of two trials (E, I). Fixed.
- **Floor sit and rise:** someone who cannot get up from the floor could get stuck there. The help
  line now says "Only try this if you can get up from the floor on your own."
- **One-leg balance, eyes closed:** the help line now says to stand within arm's reach of a wall or
  a counter, with clear floor around you.
- Every trial still says "Stop if anything hurts". The trials note still says it is not a medical
  test.

### R9. Words that only work in some countries (I). Fixed.
- "kerb" became "a step or uneven ground".
- "a heavy bag of shopping" became "a heavy bag of groceries".
- "2 metres of floor" became "2 metres (6 feet) of clear floor", on the trials note and the start
  screen.
- "a cold shower" was taken out of the "hard things on purpose" examples. It is a fad in some
  places, and it is not a safe suggestion for everyone. It is now "a long run or hike, a tough
  talk, a new class".

### R10. Notes that talked down or used the wrong words (I, G). Fixed.
- **No score yet:** "Do the trials next time to rate it" was unkind to someone who cannot do them.
  It is now "It needs at least 2 answers that count."
- **Side leads:** "is where your next level-ups are" talked about levels, which belong to the
  Progression engine, not this one. It is now "Your Life side has the most room to grow" (or Body).

### R11. The contract example did not match the engine (P). Fixed.
- **Problem:** the example result listed the weak spots as Mobility, Creativity, Logic. The engine
  breaks a tie by radar order, so it gives Mobility, Logic, Creativity.
- **Fix:** the example (`contracts/examples/assessment-result.example.json`) is now made by the
  engine itself, from its own answers, at the new versions. It passes the contract checker. The RPG
  prototype tests that read it still pass.

### R12. A false alarm in the screen test (G). Fixed in the test only.
- Headless Chrome has no sound card. When a timer beeps, Chrome can log an "audio device" message.
  That came from the browser, not the page. The click-through now ignores that one exact message.
  Every other console line still fails the run.

## Checked and found fine

- **Puzzles:** all 5 answers are right (65; "some swimmers are not in the running club"; 2 hours;
  25%; 6). A random guesser still averages about 0.
- **Stat mapping:** every item sits under a stat that makes sense. Two are borderline and were
  kept on purpose: "criticism of your work" (Grit, about taking a hit) and "sore on a hard day"
  (Recovery, about choosing rest).
- **Near-duplicates:** "longest habit" (Discipline) and "longest work before payoff" (Grit) look
  alike, but one is a routine and the other is waiting for a reward. "Days you move" (Endurance) and
  "workouts on purpose" (Discipline) overlap a little; "on purpose" keeps them apart.
- **No progress hints:** no counter, bar, percent or "left" wording on any screen, in the page
  title, the address or the console. The click-through scans every screen for these. The trials
  note shows when the trials start, which the first council accepted, and never says how many.
- **No medical claims:** the sheet, the notes and the quests make no health, injury, body-age or
  weight-loss claim. The banned-word test passes on the bank and on the sheet words.
- **No rewards:** the result still has no XP, levels, ranks or loot.

## Looked at and rejected (with reasons)

- **Stopping someone who types top numbers.** Nothing on a phone can prove 50 push-ups. The sheet
  says "self-reported" and "Not a fitness or medical test". Nothing competitive uses this score.
  Progression grows from logged activity, not from this sheet. So we did not add more checks that
  would mostly annoy honest people.
- **Counting "Not possible for me" as a low score.** That would punish disabled and injured people
  for being honest. A cheater gains a little from it: in our check, the beginner test user who
  switches push-ups from "Can't do one yet" to "Not possible" goes from 28 (D) to 38 (C), and
  confidence drops from solid to okay. More "Not possible" answers lower confidence further, and
  that caps the grade at B.
- **A new flag for "trials not possible, but top lifts claimed".** Real cases exist (a wrist injury
  stops push-ups, not deadlifts). It is also a worse cheat than just typing big numbers, so it
  would not stop anyone.
- **Hiding the puzzle answers.** People can share them. A bigger pool of puzzles is the real fix.
  It waits for the pilot with real users.
- **Life stats that are only self-described.** The Life side has no trials, so a careful liar can
  still reach the high 80s. Situations cap at 85 and the checks still apply. Real proof can only
  come later, from quests in the Progression engine.
- **A "men's scale" that is the same as no scale.** It does nothing to the numbers. It is kept
  because people expect to see it next to "women's scale", and the sheet names the scale used.
- **"About 15 minutes" on the start screen.** It is a total time, given before you begin. It does
  not say how many questions are left, so it stays.

## Checks after the fixes

- `node --test ecosystem/stat-builder/tests/`: 70 tests, all pass (65 before, plus 5 new ones for
  R1, R2, R3, R4 and R5/R8).
- The 10 test users were rebuilt with `tools/make-fixtures.mjs`. The sample output was rebuilt with
  `tools/make-sample.mjs`. All of them, and the contract example, pass the contract checker.
- RPG prototype tests: all pass.
- Screen click-through: 3 test users through all 50 screens at 390, 1440, 320 and 375 wide. 0
  failures. Keyboard and reduced-motion check: 0 failures.

## Still open

- The scores are still not checked against real people (`calibrated: false`). A pilot is needed
  before launch.
- Andrija's request "ask the questions again" is still not answered. A subagent cannot ask him
  anything. It needs the main session.
