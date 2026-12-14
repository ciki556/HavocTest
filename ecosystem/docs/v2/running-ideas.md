# Running: 10 ideas built around the step counter

Written 2026-12-14 for Feature 5 in `BRIEF-2.md`.
Andrija's ask (answer 4): "10 ideas for things we could use the step counter to promote running
and to make running fun."

Inputs: `docs/v2/research-running.md` (what Safari can and cannot do), `docs/v2/gap.md`
(what exists and what the councils already decided), `docs/ARCHITECTURE.md` (the three engines),
`prototypes/rpg/js/progression/config/progression-rules.js` and `prototypes/drops/js/rules.js`
(the numbers today).

Nothing here is built. These are ideas, scored and ranked. Calls I made are listed at the end as
open decisions.

---

## 0. The shared base (all 10 ideas use it)

Every idea sits on the same small base. It is described once here so each idea stays short.

### 0.1 The session step counter

- Safari can count steps only while the page is open and the screen is on
  (`devicemotion` + Screen Wake Lock). It cannot count all day. So every idea is built around a
  **session**: tap Start, move, tap Stop.
- Steps come from peak detection on the motion sensor. Expect about 90 to 97% in a steady walk
  or run. We call them **"phone steps"** or a "phone estimate". Never "measured" or "verified".
- GPS (`watchPosition`) is optional. It is used only where it adds a lot (ideas 9 and, as an
  extra, 2 and 6). GPS is always opt-in, and the route stays on the phone by default.
- A **pocket lock** overlay (hold to unlock) stops stray taps while the screen is on in a pocket.
- Later, a native app reads all-day steps from Core Motion (`CMPedometer`) or HealthKit, and runs
  in the background. The ideas below are written so they still work when that day comes.

### 0.2 One effort unit: the active minute

Steps alone favour tall, fast runners. Pace favours fit runners. So the shared unit is:

- **Active minute**: a minute of a session with a steady rhythm (at least 60 phone steps in
  that minute, after the 6-to-10-step warm-up the research suggests). A brisk walk counts.
  A run counts the same. This keeps slow and new runners equal.
- **Run minute**: an active minute where your cadence is clearly above *your own* walking
  cadence (we learn it in your first sessions). Used only for fun goals, never for rankings
  between people.
- **Your usual**: your own average over the last 4 weeks. Every contest between people compares
  "you vs your usual", the same idea as Duels and Guild wars today ("averages, not totals").

### 0.3 Caps (training more must never earn more)

- At most **60 active minutes a day** count toward any reward. You can move more; it pays nothing
  more. (MOCK CHOICE, tune after tests.)
- Rewards are checked per local day and per local Monday-to-Sunday week, like the rest of HAVOC.
  Shared things settle Monday 12:00 UTC and show local time.

### 0.4 Rewards come only from what exists (no new currency)

| Reward | How running can reach it | Rule it respects |
|---|---|---|
| Growth (stat value) and Level | A session of 20+ active minutes counts as the `cardio20` habit for that day, with better evidence than a tick. It stays inside the END weekly cap (2.0). Other stats only where an idea says so, always inside their caps | rpg rules 17-19; Level comes from raw growth only |
| Drops | A day with a 20+ active-minute session is a drop day. It shares the **Training drop** limit (3 a week) and the 7-a-week cap. No extra drops | drops rules 13-18 |
| Earned cards | New card faces in a **Run set** (see ideas 6 and 8). Effort picks the card, chance only the print | drops rules 23-37 |
| Titles, frames, banners, nameplates | From sets, paths and events, all cosmetic | drops rules 42-48 |
| Guild weeks kept, war score | A kept run week can count toward "keeps their week" if the Council agrees (open decision 3) | rpg rules 39-53 |
| Boss damage | Active minutes hit a running boss (idea 1) | Feature 6 |
| RP | **None by default.** Phone steps do not pay RP. Later, with native data and server checks, a run day could count as a ticked workout day under the existing `workout_tick` rule (1 RP). That is an existing rule, not a new one, but it still needs Andrija's yes | rpg rule 1, gap.md section 4 item 4 |

### 0.5 Evidence and anti-cheat tiers

Steps are a new evidence kind. I propose the `verification` value `sensed` (phone steps) next to
`logged`, `ticked` and `simulated`. Native data later would be `device`.

| Tier (rpg rules 62-67) | What running needs |
|---|---|
| Casual (personal quests, paths, ghosts, journeys) | `sensed` is enough. Phone checks only |
| Competitive (duels, boss boards, guild relays) | 7+ day account, server checks on each session (cadence range, rhythm not too even, session sent within minutes of its end, daily cap), flags shown as "Under review" with "Ask for a review" |
| Valuable (Mythic cards, season titles) | Native `device` data, 30+ day account, human check |

Common checks on every session (from the research):
- Cadence outside 60 to 220 steps a minute is not counted.
- Rhythm too even for too long (a drill, a washing machine) lowers trust. Real steps vary.
- With GPS on: a stride over about 2.5 m or a speed over about 7 m/s is not a run (car, bike).
- Treadmill runs are real: steps count, distance and route do not.
- We never block on one weak signal. We stop counting the session and say why.
- We never collect device fingerprints, and we never use GPS for anti-cheat or region (rule 19).
  Region is picked in settings.

---

## 1. The Strider (a running world boss)

**1. Core concept.** A world boss that is beaten only by moving. Everyone's active minutes chip
away at one giant health bar for 7 days. It is the running version of THE TITAN.

**2. How it works.**
- The Strider has a health bar in active minutes (for example 2,000,000 for the whole world).
- Each active minute in a session is one hit. A run minute is a "strong hit" with a bigger
  animation, but it does **not** do more damage. Same damage for walkers and runners.
- Phases: at 75%, 50% and 25% the boss changes look and opens a daily objective
  ("Do one session of 15 active minutes today").
- Weakness rotates by local day: on its "weak day" in your region, the community bar fills a
  shared bonus meter that only changes the look of the finale, never anyone's rewards.
- If the world does not finish it, it escapes. Progress carries into the next appearance, and
  everyone who joined still gets their tier.

**3. How users take part.** Open the event on Home, tap "Run against it", start a session.
A small live bar shows your hits. At the end you see your hits added to the world bar.
Guilds see a guild line: "Your guild: 82% of members joined".

**4. How rewards are earned.** By participation, not volume.
- Tiers by **days you joined** (1, 3, 5 of the 7 days), not by total minutes.
- Tier rewards: a Strider card (print by chance), a title, a frame for the 5-day tier.
- The 60-minute daily cap applies, so 3 hours of running gives the same as one hour.
- The guild board ranks guilds by **share of members who joined**, never by total minutes.

**5. Link to RPG stats and progression.** END growth through the `cardio20` link (inside the
END cap). GRT: joining on 5 of 7 days could count as a GRT step (needs a Council check, it is a
new GRT source). Level only through that growth. Drops: each session day is a drop day under the
Training drop limit. No RP.

**6. Technical difficulty.**
- Safari now: **Medium.** The session counter is easy. A shared health bar needs a backend.
  For the mock, the world bar is simulated in localStorage with made-up players.
- Native later: **Medium.** All-day steps could count too, but the boss should still count only
  sessions, so it stays a choice to go out and move.

**7. Problems and exploits.**
- Phone shaker or drill to farm hits: rhythm check, cadence range, 60-minute daily cap, and
  rewards by days joined, so farming gives almost nothing.
- Many accounts to push a guild's share: guild share counts only 7+ day accounts with a kept
  week in the last 4 weeks.
- People who cannot run: walking counts the same. Rest and holidays are excused; a saved week
  keeps your tier days frozen.
- Pressure to overdo it: no extra damage for long sessions, no "every day" goal (5 of 7 is the top).

---

## 2. Ghost Run (race your own past self)

**1. Core concept.** Each session can race a "ghost": you from an earlier session. Later, a
friend's ghost, scaled to their usual. Every run becomes a small race you can win.

**2. How it works.**
- The app saves the step curve of each session (active minutes over time, on the phone).
- You pick a ghost: "Last Tuesday", "Your best 20 minutes", "Your first run".
- During the run a simple bar shows "ahead" or "behind" in active minutes, not in pace.
- Friend ghosts (later): you race a friend's session, but both sides are scored as
  "% of your own usual". A slow runner who beats their usual beats a fast friend who does not.
- With GPS on (optional), the ghost can also show distance. Off by default.

**3. How users take part.** Start a session, tap "Race a ghost", pick one. A short sound or
vibration says when you pass it. At the end: "You beat your ghost by 3 active minutes."
Friends can send a ghost with one preset tap ("Beat my Sunday run").

**4. How rewards are earned.** Beating a ghost gives no reward by itself (it would invite
farming easy ghosts). It counts toward a weekly quest ("Beat a ghost twice this week", +0.5 END
growth, inside the quest cap of 2.0 a week). Beating a friend ghost 5 times in a season gives a
"Shadow" title. All cosmetic.

**5. Link to RPG stats and progression.** END (quest and `cardio20`), GRT (racing your old self
after a break: the comeback rule already pays GRT). Level through growth. Drops: drop day as in
0.4. No RP.

**6. Technical difficulty.**
- Safari now: **Low.** All on the phone: session counter, saved curves in localStorage, a bar,
  a vibration (Safari has no vibration API on iPhone, so use a short sound; TEST the silent
  switch).
- Native later: **Low.** Audio cues with the screen off and Live Activities make it better.

**7. Problems and exploits.**
- Picking a weak ghost on purpose: no direct reward for a win, only a weekly quest with a cap.
- Faking your own past: there is nothing to win against others, so the risk is low. Friend
  ghosts are casual only and never feed a board.
- Feeling bad when behind: the bar shows "behind by 2 min", never red warnings; the end screen
  always shows something you did well.

---

## 3. Sun Relay (a guild baton around the world)

**1. Core concept.** A guild passes a baton around the clock. Each member runs one leg in their
own day. The baton "follows the sun" across time zones, so a guild spread over Texas, Germany
and Serbia works better than one in a single city.

**2. How it works.**
- A relay is 24 legs, one for each hour band of the day (UTC). A leg is one session of 10+
  active minutes that starts inside that band (your local time is shown).
- The guild fills legs over one week. Each member can run at most 2 legs a day.
- Filling all 24 legs closes a "lap". Laps add pieces to the guild banner (like Guild weeks kept).
- The relay map shows the sun moving and the legs lighting up, with first names and countries.

**3. How users take part.** Open the guild, see the empty legs ("13:00-14:00 UTC is open, that is
14:00 for you"), run a session. The leg lights up with your name. One preset nudge: "Can you take
the 06:00 leg?" (once a week per sender, rule 24).

**4. How rewards are earned.** The guild earns banner pieces per lap. Each runner earns a
"Relay leg" stamp; 10 legs in a season gives a frame. Rewards come from taking part, not from
the most legs (2-a-day cap).

**5. Link to RPG stats and progression.** END through `cardio20`. DIS: running a leg you claimed
ahead of time could count like a planned day (needs a Council check). CHA: weak link only;
I do not propose CHA growth from this. Drops as in 0.4. Guild weeks kept: open decision 3.

**6. Technical difficulty.**
- Safari now: **Medium to High.** Needs a backend for guild legs, claims and time bands. The mock
  can simulate a guild with made-up members in different zones.
- Native later: **Medium.** Push reminders for a claimed leg (must stay opt-in, no timers).

**7. Problems and exploits.**
- Hour bands at night: some legs are only reachable at 3 am for a small guild. Fix: a guild may
  run a "short relay" of 12 two-hour bands; and laps are never required.
- One member farming legs: 2 legs a day cap.
- Fake sessions to fill a leg: competitive tier checks (7+ day account, server checks).
- Changing phone time zone to hit a band: the band uses the server's clock at session start,
  not the phone clock.

---

## 4. Beat Run (a rhythm game for your feet)

**1. Core concept.** The app plays a beat and you step on it. Hitting the beat builds a combo.
It turns a boring easy run into a rhythm game.

**2. How it works.**
- The app learns your natural cadence in the first minutes, then plays a beat at that tempo.
- "Songs" are short beat patterns (5 to 10 minutes) that move the tempo up and down a little,
  never far from your own cadence (about plus or minus 10%).
- Steps that land near the beat build the combo. Missing a beat ends the combo, nothing worse.
- No real music (licences); simple beats made in the app with Web Audio.

**3. How users take part.** Pick a beat pack, start, run. The screen shows a big pulse and the
combo number. At the end: best combo and "on beat %".

**4. How rewards are earned.** A Beat Run session counts like any session for growth and drops.
Extra: finishing every pack in a set gives a "Metronome" title and frame. No board for combos.

**5. Link to RPG stats and progression.** AGI is the natural fit (rhythm and coordination), but
AGI grows today only from the `balance10` habit. A Beat Run of 10+ minutes on beat could count
as that habit (Council check). END through `cardio20`. Drops as in 0.4.

**6. Technical difficulty.**
- Safari now: **Medium.** Web Audio plus `devicemotion`, all local. Hard part: step timing must be
  exact to about 50 ms, and audio may be quiet with the silent switch on. TEST on a phone.
- Native later: **Low to Medium.** Better audio timing and screen-off play.

**7. Problems and exploits.**
- A machine with an even rhythm wins the game. This clashes with our main shaker check ("too
  even"). So Beat Run combos can never feed anything competitive.
- Phone in a bag lags: show "keep the phone in a pocket or armband".
- Some people find beats stressful: always optional.

---

## 5. Havoc Hunt (a story chase in bursts)

**1. Core concept.** A short story told in text and sound while you move: "The Havoc horde is
behind you." Some moments ask for a burst. It is interval training dressed as a game.

**2. How it works.**
- An episode is 15 to 30 minutes. Between story moments you move at your own pace.
- A "chase" asks you to raise your cadence above your own usual for 30 to 60 seconds.
  It is always relative to you, so a walker's chase is a brisk walk.
- If you miss a chase, the story goes on with a different line. You can never lose an episode.
- Episodes form seasons of 8, with a cliffhanger at the end of each.

**3. How users take part.** Pick an episode, put in headphones, start. The screen can stay dark
under the pocket lock. At the end: "Escaped. 4 of 5 chases made."

**4. How rewards are earned.** Each finished episode unlocks the next. Finishing a season gives a
card of the villain (an earned card, not random) and a title. Sessions count for growth and drops
as in 0.4.

**5. Link to RPG stats and progression.** END through `cardio20`. GRT: finishing a season of 8
could be a GRT step (Council check). CRE: none. Level through growth. Drops as in 0.4.

**6. Technical difficulty.**
- Safari now: **Medium.** The code is simple (session + cues). The cost is content: writing and
  recording the story. Text-to-speech in Safari is possible but sounds cheap. TEST audio with a
  locked screen: it stops, so the screen must stay on.
- Native later: **Medium.** Audio and steps with the screen off. Much better.

**7. Problems and exploits.**
- Nothing competitive, so low cheat value.
- Content runs out: plan one season per Ranked season, or let it be short and good.
- Chases might push too hard: chases are relative to your usual and never above a cap
  (about +15% cadence).

---

## 6. Expedition (walk and run across a world map)

**1. Core concept.** Your active minutes move you along a long journey on a map, for example
across ten countries. Landmarks along the way give cards. Friends and guilds travel the same
route, so you see people from other countries on the road.

**2. How it works.**
- An Expedition route is drawn as a stylised map (in the app's look, not a real street map).
- 1 active minute moves you 1 "step on the map". A route is long enough for a season
  (for example 1,500 active minutes, about 3 short sessions a week).
- Landmarks every 100 to 150 minutes. Each one is an earned card in an **Expedition set**.
- Guild mode: the guild's average progress moves a guild marker. Average, not total.
- With GPS on (optional), your real distance can unlock a "real km" badge. Off by default.

**3. How users take part.** Any session moves you. Open the map to see where you are, who is
near you on the road ("Mila from Serbia passed this landmark yesterday"), and the next landmark.

**4. How rewards are earned.**
- Landmark cards: earned by reaching them, so effort picks the card; chance picks only the print.
- Completing the route: the set gives a title and a frame (drops rules 42-45 style).
- The 60-minute daily cap means nobody can rush the whole route in a week.

**5. Link to RPG stats and progression.** END through `cardio20`. DIS: steady weeks on the road
(no new source; DIS keeps its own rules). Drops: drop days as in 0.4, plus the earned landmark
cards. Level through growth. No RP.

**6. Technical difficulty.**
- Safari now: **Low to Medium.** A map in SVG, progress in localStorage, made-up travellers for
  the mock. The social part needs a backend later.
- Native later: **Low.** All-day steps from HealthKit could also move you (open decision: should
  walking all day count, or only sessions?).

**7. Problems and exploits.**
- Shakers to move faster: daily cap plus rhythm checks; the route is long, so a cheat gains
  little time.
- Feeling far behind friends: the map shows "near you", not a ranking.
- Card farming: landmark cards are fixed, one each.

---

## 7. Step Duels (Duels, now with running)

**1. Core concept.** HAVOC already has Duels: a 1v1 week against a friend, points for beating
your own average. A Step Duel is the same, but counted in active minutes.

**2. How it works.**
- Your score for the week = this week's active minutes ÷ your usual (4-week average) × 100,
  with a cap (for example 150), so a big week cannot crush the other side.
- New runners with no history start from a fixed usual (for example 60 active minutes a week)
  for their first 4 weeks.
- The duel rules, "both must finish" (2+ sessions each), and the Rival card come from today's
  duel system.

**3. How users take part.** Challenge a friend from Duels, pick "Steps", and run during the week
in your own time zone. Settles Monday 12:00 UTC like the rest. You see "you vs your usual",
never the friend's pace or minutes in raw numbers.

**4. How rewards are earned.** Rival card if both finish (existing drops rule 36). GRT from
`duel_finished` (existing). RP: today's duel RP comes from `set_logs`. Step duels would **not**
pay RP unless Andrija and the Council say yes (open decision 1).

**5. Link to RPG stats and progression.** GRT (duel finished), END (`cardio20`), drops as in 0.4.

**6. Technical difficulty.**
- Safari now: **Medium.** Duels need the backend that exists in the app but is not run yet.
  The mock can simulate a friend.
- Native later: **Low.** HealthKit data makes the score much more trusted.

**7. Problems and exploits.**
- Sandbagging (a low usual to look good later): the usual uses the best 3 of the last 4 weeks,
  and the score has a cap.
- Shakers in a social contest: competitive tier checks; a flagged session is not counted, shown
  as "Under review".
- Never the word "handicap". The text says "beating your own usual".

---

## 8. First Run (a path from walking to running)

**1. Core concept.** A free path for people who do not run yet. It goes from walking to
walk-run intervals to 30 minutes of easy running, at the user's own speed. It is the main way
the step counter "promotes running".

**2. How it works.**
- 9 stages. Each stage is a session pattern, for example "1 min run, 2 min walk, 8 times".
- The app tells you when to run and walk (sound and screen) and checks with the step counter
  that you moved (active minutes), not how fast.
- A stage is done after 3 sessions of it. There is no time limit and no "behind schedule".
- Missing a week just pauses the path. Repeating a stage is normal and shown as normal.

**3. How users take part.** Starts from Home or from the Stat Builder result (a weak END suggests
it as a quest, like other weak spots do). One tap starts today's session.

**4. How rewards are earned.** Each stage gives one card in a **First Run set**. Finishing the
path gives a title ("Runner") and a frame. Sessions count for growth and drops as in 0.4.

**5. Link to RPG stats and progression.** END is the main one. GRT: coming back to the path after
a 14+ day break uses the existing comeback rule. DIS: finishing a stage on your plan days.
Level through growth. It fits the Season path idea (one more path, not a new system).

**6. Technical difficulty.**
- Safari now: **Low.** All local: session counter, interval cues, stage state in localStorage.
- Native later: **Low.** Screen-off cues.

**7. Problems and exploits.**
- Nothing competitive, so almost no cheat value.
- Health: the copy gives no medical advice and makes no medical claims. It says "go at an easy
  pace; walk whenever you need to". Stage 1 is walking only.
- Too easy for runners: they can skip to any stage, but the cards for skipped stages are not given.

---

## 9. Claim (take over your city, GPS)

**1. Core concept.** Run real loops to claim map tiles (hexes) for your guild. GPS is the core
here, steps are the check.

**2. How it works.**
- The map is split into hexes of about 200 m. A hex is "visited" when your GPS run passes through
  it with matching steps (steps and GPS must agree).
- Guilds colour the hexes they visited most this week. Colours reset weekly.
- Privacy: a home zone (for example 500 m) is never shown, and routes are never shown to others,
  only tile colours.

**3. How users take part.** Turn on GPS, start a run, see tiles change colour. Guild screen shows
"your colours" this week.

**4. How rewards are earned.** Cosmetic only: a guild banner piece for holding tiles, a
"Cartographer" title for visiting 100 new tiles. Sessions count for growth and drops as in 0.4.

**5. Link to RPG stats and progression.** END (`cardio20`). AGI: none. Drops as in 0.4.
It ties to guilds, but poorly to everything else.

**6. Technical difficulty.**
- Safari now: **High.** GPS only with the screen on, battery cost of about 10 to 20% an hour
  (estimate), map tiles from a third party, backend for shared tiles, privacy zones.
- Native later: **Medium to High.** Background GPS makes it work, but privacy and spoofing stay hard.

**7. Problems and exploits.**
- Unfair by place: city runners reach many tiles, rural runners few. Tile counts would need to be
  per area, which is hard to explain.
- GPS spoofing apps: the step check helps on the web; on iOS `isSimulatedBySoftware` often misses.
- Safety and privacy: showing where people run is a real risk, even without routes.
- Council rule 19: GPS must be opt-in and its own Council decision. This idea leans on GPS more
  than any other.

---

## 10. Run Hour (a live global session)

**1. Core concept.** At a set hour, everyone who joins runs at the same time and sees a live
world counter grow. The hour moves each week so every region gets a good slot.

**2. How it works.**
- Each week has 3 Run Hours spread over the day (for example 06:00, 14:00, 21:00 UTC), shown in
  local time. Joining any one counts.
- During the hour, the screen shows how many people are moving now and from which countries,
  plus your own session.
- No countdowns, no pushes. It is in the Events list on Home.

**3. How users take part.** Open the event during a Run Hour, tap Join, start a session.
20 minutes is enough.

**4. How rewards are earned.** A "Run Hour" stamp; 10 stamps in a season gives a frame.
Sessions count for growth and drops as in 0.4.

**5. Link to RPG stats and progression.** END (`cardio20`). Drops as in 0.4. Weak link otherwise.

**6. Technical difficulty.**
- Safari now: **High.** Needs a real-time backend (Supabase Realtime or similar) to make it feel
  live. The mock can fake the counter.
- Native later: **Medium.** Live Activities would make it shine.

**7. Problems and exploits.**
- Time slots favour some regions; 3 slots a week help but never fully fix it.
- An empty hour feels sad in a small app. The website council bans fake social proof, so we
  cannot fake the counter in the real app.
- Fake joins to collect stamps: competitive checks on the session, 20 active minutes minimum.

---

## 11. Scores

Each idea is scored 1 to 5 (5 is best) on:
- **Fun**: will people want to do it again?
- **Fairness**: fair to slow, new and rural runners, and across time zones.
- **Cheat-resistance**: how hard it is to cheat, and how little a cheat gains.
- **Build cost in Safari**: 5 = cheap to build now, 1 = needs a lot (backend, real-time, GPS maps).
- **Ecosystem**: how well it ties into stats, drops, cards, guilds, bosses and Duels.

| # | Idea | Fun | Fairness | Cheat-resistance | Build cost in Safari | Ecosystem | Total /25 |
|---|---|---|---|---|---|---|---|
| 8 | First Run | 3 | 5 | 5 | 5 | 4 | **22** |
| 6 | Expedition | 4 | 5 | 3 | 4 | 5 | **21** |
| 2 | Ghost Run | 4 | 5 | 4 | 5 | 3 | **21** |
| 1 | The Strider | 5 | 4 | 3 | 3 | 5 | **20** |
| 7 | Step Duels | 4 | 4 | 3 | 3 | 5 | **19** |
| 5 | Havoc Hunt | 5 | 4 | 4 | 2 | 3 | **18** |
| 3 | Sun Relay | 4 | 4 | 3 | 2 | 5 | **18** |
| 4 | Beat Run | 4 | 5 | 2 | 4 | 2 | **17** |
| 10 | Run Hour | 4 | 3 | 3 | 1 | 3 | **14** |
| 9 | Claim | 5 | 2 | 2 | 1 | 3 | **13** |

Ties are broken by Ecosystem, then by Fun.

## 12. Ranking

1. First Run (22)
2. Expedition (21)
3. Ghost Run (21)
4. The Strider (20)
5. Step Duels (19)
6. Sun Relay (18)
7. Havoc Hunt (18)
8. Beat Run (17)
9. Run Hour (14)
10. Claim (13)

## 13. The top 3 and why

### 1. First Run
- It does the first job in Andrija's ask best: it **promotes running** to people who do not run.
- It is the fairest idea. You only race your own body, so walkers and new runners are welcome.
- Almost nothing to cheat, because nothing is won against others.
- It runs fully in Safari today, so Andrija can test it on their phone now (answer 2).
- It fits what exists: a weak END in the Stat Builder already becomes a quest; this gives that
  quest a real path, and a First Run card set.

### 2. Expedition
- It is the long goal: a season-long journey that every session moves forward.
- It is the most **social across countries** of the cheap ideas: you meet people from other
  countries on the same road, and guilds travel as an average, not a total.
- It ties best to drops: landmark cards are earned cards in a set, exactly how drops work today.
- The map and progress run in Safari now. The social part can be faked in the mock and made real
  with the backend later.

### 3. Ghost Run
- It makes **each single run fun**: every session becomes a race you can win.
- Fair by design: you race your own past, and friend ghosts are scored as "% of your usual".
- Cheap: all on the phone, no backend.
- It builds the parts the bigger ideas need (session counter, saved step curves, pocket lock,
  sound cues).

Together they form one ladder: **First Run** teaches you to run, **Ghost Run** makes each run a
game, **Expedition** gives the season a goal and the cards.

### Next after the top 3
**The Strider** (4th) is the strongest social idea and links running to world bosses
(Feature 6). It was held back only by build cost: it needs a shared backend. Build it right after
the top 3, on the same session counter, together with the camera bosses.
**Step Duels** (5th) is cheap once Duels' SQL is live, and should follow.

### Not recommended now
- **Claim**: unfair by place, hard to protect privacy, heavy GPS use against rule 19's spirit.
- **Run Hour**: needs real-time and real crowds; an empty hour hurts more than it helps.

---

## 14. Open decisions (calls I made, for Andrija)

1. **RP for running.** I proposed none for phone steps. Later, native data plus server checks
   could let a run day count as a ticked workout day under the existing `workout_tick` rule
   (1 RP). Step Duels would pay no RP until decided.
2. **New evidence kind.** I proposed `verification: "sensed"` for phone steps and `"device"` for
   native data later. This changes `contracts/activity-event.schema.json` (allowed inside `/1`).
   A new event type is also needed, for example `run_session`.
3. **Kept weeks.** Should a week with 2 run sessions of 20+ active minutes count as a kept week
   (for Ranked's kept week, Guild weeks kept and the streak)? Today a kept week needs 2 workouts
   of 3+ sets. I did not assume yes.
4. **`cardio20` link.** I proposed that a 20+ active-minute session counts as the `cardio20`
   habit for that day. This keeps running inside the END cap and adds no new growth source.
5. **New stat sources** named in ideas 1, 3, 4 and 5 (GRT for boss days and Hunt seasons, DIS for
   claimed relay legs, AGI for Beat Run) each need a Council check.
6. **Daily cap.** 60 active minutes a day is a mock choice. Test it.
7. **Active minute.** "60 phone steps in a minute" is a guess. Test with slow walkers and with
   the phone in a front pocket, a jacket and an armband.
8. **All-day steps later.** When native comes, should all-day steps move the Expedition, or only
   sessions? I suggest sessions only for rewards, all-day steps for display.
9. **Strava.** Not used for any competition (terms say a user's data may be shown only to that
   user). Needs legal advice before any use beyond "show my own runs".
10. **GPS.** Always opt-in, route on the phone by default, never used for anti-cheat or region.
    Ideas 2 and 6 use it only as an extra. Claim (idea 9) would need its own Council decision.
