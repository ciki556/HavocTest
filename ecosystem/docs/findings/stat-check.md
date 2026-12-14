# Findings: the existing Stat Check

Source: claude.ai artifact `9b22a645-5462-499c-befd-da78d66474f3`, version `1795577307-4f16`.
Saved copy, verbatim: `ecosystem/docs/ref/stat-check-original.html` (227 lines, one file).

## In short

- One HTML file. Plain JS. No build step. Fonts from Google Fonts (Chakra Petch + Figtree).
- 10 life-skill stats. 32 questions. Each answer scores 10, 40, 70 or 100.
- Each stat is the plain average of its answers. Level is the average of the 10 stats.
- Grades D to S. Class comes from the top two stats. Quests are shown for the three weakest.
- It also ranks 11 "money paths" by how well they fit your stats.
- It is built for Andrija himself: euros, school, creators, thumbnails, earning money.

## The 10 stats

Order matters: it is the radar order and the question order.

| Key | Name | Radar label | Class | Quests (shown when the stat is in the bottom three) |
|---|---|---|---|---|
| cre | Creativity | Create | Idea Smith | Make one small thing every day for 14 days: a Short, a sketch, or a list of 10 ideas. / Take a format that works in your niche and change one element. Post it. |
| com | Communication | Talk | Storyteller | Record a 60-second explanation of something you know. Rewatch it and redo it 3 times. / Write one post or message a day where every sentence has to earn its place. |
| cha | Charisma | Charm | Closer | Start 3 conversations with strangers this week (gym, class, shop). / Sell one small thing to someone who isn't a friend: an old item or a small service. |
| log | Logic | Logic | Strategist | 15 minutes a day of chess, puzzles or math problems. / Before any decision, write the options and the numbers down first. |
| tec | Tech | Tech | Builder | Learn one tool deeply: CapCut or Premiere, spreadsheets, or basic Python. / Build one tiny thing that does a real job: a site, an automation, a tracker. |
| vis | Visual eye | Eye | Designer | Recreate 5 top thumbnails or designs in your niche as exactly as you can. / One short tutorial a day for a week on contrast, spacing and colour. |
| dis | Discipline | Discipline | Machine | Pick one daily action under 20 minutes. Rule: never miss two days in a row. / Plan tomorrow the night before. Three tasks, no more. |
| lrn | Learning | Learn | Fast Learner | After each lesson or video, explain it out loud as if teaching someone. / Block 3 hours a week of self-study in your calendar and protect it. |
| grt | Grit | Grit | Tank | Post something you expect to flop, then post the next one anyway. / Ask 3 people for honest criticism of your work and write down what repeats. |
| biz | Business sense | Business | Merchant | Make your first €50 on your own: sell, flip, or offer a small service. / Break down exactly how 3 creators or apps you like make their money. |

On narrow screens (radar under 440 px wide) the radar shows the key in capitals (CRE, COM...) instead of the label.

## All 32 questions

Options are listed in scoring order: 1st = 10, 2nd = 40, 3rd = 70, 4th = 100.
Logic items are puzzles: the correct option (marked **bold**) scores 100, any other 10.

### Creativity (cre), 3 questions
1. When you need an idea (a video, a gift, a fix), what usually happens?
   I copy what I've seen others do / I get one okay idea after a while / I come up with a few options fairly fast / Ideas come fast; my problem is picking one
2. Things you made from scratch in the last 3 months (videos, drawings, songs, projects, recipes)?
   None / 1–2 / 3–9 / 10 or more
3. Has anyone said "how did you think of that?" about something you made or said?
   Never / Once or twice / Sometimes / Often

### Communication (com), 3 questions
4. You have 60 seconds to explain something you know well to a stranger.
   I'd freeze or ramble / They'd get the rough idea / It'd be clear / Clear, and they'd enjoy listening
5. How often do people misunderstand your messages?
   Often / Sometimes / Rarely / Almost never, people even ask me to write things for them
6. Talking on camera or in front of a group:
   I avoid it / I can, but it's painful / Fine after a few tries / Comfortable, I barely need retakes

### Charisma (cha), 3 questions
7. When you suggest a plan to a group of friends…
   It usually gets ignored / Sometimes they go with it / They often go with it / They usually end up doing what I said
8. Have you sold something (an item, a service, an idea) to someone outside your family?
   Never / Once / A few times / Regularly
9. Starting a conversation with a stranger:
   Very uncomfortable, I avoid it / Only if I have to / Easy enough / I enjoy it and do it often

### Logic (log), 5 puzzles
10. Next number: 2, 6, 12, 20, 30, ?
    36 / 40 / **42** / 44
11. A bat and a ball cost €1.10 together. The bat costs €1.00 more than the ball. What does the ball cost?
    10 cents / **5 cents** / 1 cent / 15 cents
12. All bloops are razzies. Some razzies are lazzies. What must be true?
    All bloops are lazzies / Some bloops are lazzies / No bloops are lazzies / **None of these must be true**
13. A €50 shirt is cut by 20%, then the new price is raised by 20%. Final price?
    €50 / **€48** / €52 / €45
14. 5 machines make 5 parts in 5 minutes. How long do 100 machines take to make 100 parts?
    100 minutes / 20 minutes / **5 minutes** / 1 minute

Puzzle screens carry a lime "Logic puzzle" tag and the note "No calculator, no searching. First instinct counts."

### Tech (tec), 3 questions
15. An app or your computer does something weird. You…
    Ask someone else / Restart and hope / Search it and usually fix it / Usually know why it happened
16. The most technical thing you've actually done:
    Nothing beyond using apps / Edited video or photos in a proper editor / Built a website, automation or formula-heavy spreadsheet / Written code that worked
17. How fast do you get comfortable with new software?
    Weeks, and I need help / A few days / An afternoon / Under an hour, I just explore

### Visual eye (vis), 3 questions
18. Can you tell why one thumbnail, poster or outfit looks better than another?
    Not really / I feel it but can't say why / Usually, I can name it (colour, spacing, contrast) / Yes, and I could fix the worse one
19. Do people ask you to pick photos, edit, design or judge how things look?
    Never / Rarely / Sometimes / Often
20. Your own visual work (edits, thumbnails, designs, photos):
    I don't make any / Looks amateur / Looks decent / Looks professional

### Discipline (dis), 3 questions
21. In the last 30 days, how often did you do what you planned for the day?
    Rarely / About half the days / Most days / Almost every day
22. Your longest-running habit (gym, posting, studying) has lasted:
    Under 2 weeks / A month or two / Several months / A year or more
23. A task is boring but important. You…
    Put it off until it's urgent / Do it late and rushed / Do it, with a bit of procrastination / Just do it

### Learning (lrn), 3 questions
24. The last time you picked up a new skill or game, compared to friends you got decent…
    Slower / About the same / Faster / Much faster
25. How do you usually learn something new?
    I wait to be taught / I watch videos and hope it sticks / I watch, then practise / I start doing it right away and look things up as I go
26. Hours a week you spend learning something on your own (outside school)?
    0 / 1–2 / 3–6 / 7 or more

### Grit (grt), 3 questions
27. Something you made flopped (no views, bad grade, rejected). You…
    Quit that thing / Took a long break / Felt bad, then tried again / Worked out why and went again quickly
28. Criticism of your work:
    Ruins my day / Hurts, so I ignore it / I take what's useful / I go looking for it
29. The longest you've kept working on something with no reward yet:
    Days / Weeks / Months / Over a year

### Business sense (biz), 3 questions
30. Money you've made on your own (not from a job someone gave you):
    None / Under €100 total / €100–1,000 / More than €1,000
31. When a product or channel is doing well, do you think about how it makes money?
    Never / Sometimes / Usually / Always, and I can usually break it down
32. If you offered a service tomorrow, would you know what to charge?
    No idea / I'd guess / I'd check what others charge / I'd price on the value I deliver and test it

### Order shown to the user
The numbering above is by stat. The app shows them round-robin: question 1 of every stat (10 questions), then question 2 of every stat, then question 3, then the two extra logic puzzles. So the last two screens (31 and 32) are always logic puzzles. The order of the four options is shuffled on every question, once per run.

## Scoring, exactly

```js
const SC = [10, 40, 70, 100];                                  // points per option, by original position
score(q, a) = q.c !== undefined ? (a === q.c ? 100 : 10) : SC[a];   // puzzle: right 100, wrong 10
stat[k]   = round(mean of score() over answered questions of stat k)  // null if none answered
Lv        = round(sum of the 10 stats / 10)                    // unanswered stat counts as 0
grade(v)  = v >= 85 ? 'S' : v >= 70 ? 'A' : v >= 50 ? 'B' : v >= 30 ? 'C' : 'D'
ranked    = stats sorted high to low (ties keep the table order)
class     = ranked[0].cls + ' / ' + ranked[1].cls             // e.g. "Strategist / Machine"
weakest   = last three of ranked                               // get coral bars and quests
```

- The lowest possible stat is 10, not 0. So the lowest Level is 10 and nobody can score below grade D's floor of 10.
- All questions in a stat count the same. Logic has 5 items, every other stat 3.
- Random guessing on a puzzle averages 32.5 (25% x 100 + 75% x 10).

### Money-path fit

`fit = round( sum(weight x stat) / sum(weight x 100) x 100 )`, a weighted average of the stats, as a percent.
The top 4 paths are shown (the copy-text uses the top 3). "Holding it back" = the lowest stat among that path's weight-2-or-3 stats.

| Path | Weights |
|---|---|
| Content creator | cre 3, com 3, dis 3, grt 2, vis 1 |
| Freelance video editor | vis 3, tec 3, dis 2, cre 2 |
| Thumbnail & graphic designer | vis 3, cre 3, tec 1, biz 1 |
| Online coach | com 3, cha 3, biz 2, dis 2 |
| Sales or appointment setter | cha 3, grt 3, com 2, dis 1 |
| Copywriter or ghostwriter | com 3, cre 2, log 2, dis 1 |
| App or web developer | tec 3, log 3, lrn 2, dis 2 |
| Tutor | com 3, log 2, lrn 2, cha 1 |
| Reselling & e-commerce | biz 3, log 2, grt 2, dis 2 |
| Founder (app, brand, startup) | biz 3, grt 3, cha 2, lrn 2, tec 1 |
| Social media manager | com 2, cre 2, biz 2, dis 2, vis 1 |

Each path also has a one-line description and a "First step" task (see the saved HTML).

## Result screen

- Left card: a 10-axis radar web (rings at 25/50/75/100). It fills in live as you answer. A dot turns lime at 85 or more. Below it: "Lv. N", the class, the date of the last check and "was Lv. N before".
- During the test: a progress bar, "Question N of 32", a percent, a stat tag on every question, Back and Pause.
- Results: 10 bars with value, grade chip (S lime, A cobalt) and the change since the last run (+N / ±0 / -N). Bottom three in coral.
- "Strongest: X and Y" heading. Quests for the weakest three, "run it for 30 days, then retake".
- Money paths: top 4 cards with fit %, description, first step and "Holding it back".
- "Copy my stats" puts a text summary on the clipboard (falls back to showing it on screen). "Retake" starts again.
- Start screen tip: retake every month or two; ask a friend to answer about you.

## Storage

Browser `localStorage`, JSON:
- `statcheck.res` = `{ v: {cre..biz}, date: <ms>, prev: <previous v or null> }`. Only one past run is kept.
- `statcheck.run` = `{ view: 'start'|'q'|'res', i, ans: [option index per question], ord: [shuffled order per question] }`. Lets you pause and continue.
- It also hooks `window.claude.hot` (artifact hot reload). Not needed outside claude.ai.

## Critical analysis

### What is personal to Andrija
- Money in euros (bat and ball, shirt, €50 quest, €100–1,000 bands).
- A creator focus: Shorts, posting, views, niche, thumbnails, CapCut/Premiere, "on camera, retakes", "how creators make their money".
- Assumes a student: "outside school", "bad grade", "class".
- The whole money-path block is career advice for a young person who wants to earn online. It does not belong in a general fitness RPG.
- Zero fitness: "gym" appears only as an example. None of the 10 stats measures the body.

### Flaws
- **Desirable-answer inflation.** On every self-report item the best-sounding option is also the top score. Anyone can reach S by picking the most flattering answer. Nothing checks this.
- **Only 3 questions per stat** (Logic 5). One answer moves a stat by 30 points. Too noisy to trust.
- **Random option order.** The four options are an ordered scale (never to often), but shuffling breaks the scale, so people have to re-read every list. It does not stop gaming, because the "best" answer is obvious anyway.
- **No N/A or "I don't know".** Every question forces an answer. Someone who never made anything visual is pushed to the bottom with no way to say "not applicable".
- **No weighting.** A hard fact ("written code that worked") counts the same as a feeling ("people ask me to design").
- **No consistency checks.** No paired or reversed items, no check that answers agree (for example, "make money regularly" with "no idea what to charge").
- **Floor of 10.** A wrong puzzle and the lowest answer still give 10, so scores never start at 0.
- **Mixed item kinds per stat.** Logic is purely objective puzzles; every other stat is purely self-report. The stats are not comparable with each other.
- **Progress is shown** (bar, counter, percent). The new brief forbids all of that.
- **Back is shallow.** Back steps one screen; answers are kept, which is fine, but there is no validation step and no review before finishing.
- **Only one previous run** is stored; no history.
- **Unanswered stat counts as 0** in the Level average, but as "?" on the radar.

### What to keep
- The **radar web** that fills in live (but with progress hidden, the live fill should wait until the end, or reveal per stat at the end).
- **Grades D to S** with the same cut-offs. Easy to read, very RPG.
- **Class from the top two stats** ("Strategist / Machine"). Memorable and shareable.
- **Quests for the three weakest stats.** Turns the result into action.
- **Retake deltas** (+N since last time). This is the hook for coming back.
- **Logic puzzles as objective items.** The only part that cannot be faked. The idea should spread to other stats where possible (simple at-home tests for the body side).
- **Copy my stats** text, and the idea of a "friend answers about you" reality check.
- Plain JS, one engine, data tables separate from the UI code: easy to port.
