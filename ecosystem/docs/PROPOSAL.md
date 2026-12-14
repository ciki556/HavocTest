# HAVOC: the proposal (second brief, phase 7)

Written 2026-12-14 for `docs/BRIEF-2.md`. This is the final deliverable of the second brief.
It sums up everything in `ecosystem/`. Nothing here is in the app. No SQL was run. Nothing was
pushed. Nothing goes into the app until Andrija approves the designs, the roadmap and the open
decisions in part J.

Where to read more:

- The brief and Andrija's answers: `docs/BRIEF-2.md` (the answers override the brief).
- What existed before this run: `docs/v2/gap.md`.
- Research: `docs/v2/research-running.md`, `docs/v2/research-pose.md`.
- Designs: `docs/v2/running-ideas.md`, `docs/v2/bosses.md`, `docs/v2/cosmetics.md`,
  `docs/v2/ecosystem.md`.
- The engines: `docs/ARCHITECTURE.md`.
- Council verdicts: `docs/council/v2-ecosystem.md` (this brief), and the first-run verdicts
  `website.md`, `stats.md`, `stats-review.md`, `drops.md`, `rpg.md`.

**When two documents disagree, the Council verdict `docs/council/v2-ecosystem.md` wins.**
The prototypes follow the verdict, not the older design docs.

---

## Contents

- A. Product vision
- B. Feature proposals (the seven features)
- C. Running: the 10 ideas, scored and ranked
- D. Council report
- E. Visual concepts: the 14 mockups
- F. Technical architecture
- G. Economy design
- H. Anti-cheat
- I. Roadmap
- J. Open decisions for Andrija

---

## A. Product vision

**HAVOC is a self-improvement game. The real world is the gameplay. Fitness is the progression.
The community is the multiplayer.**

- **One edge, kept everywhere:** you play against your own usual, with real effort.
  Nothing that wins is sold. Every advisor in every Council named this as the reason HAVOC is
  different.
- **Half fitness, half life.** The ten stats are five body stats (Strength, Endurance, Mobility,
  Agility, Recovery) and five life stats (Discipline, Grit, Logic, Charisma, Creativity).
- **Fair to every starting point.** A weak start never stays a weak start: low stats catch up
  faster. Contests compare you with your own usual, so a beginner and an athlete can both win.
- **Showing up beats grinding.** Rewards come from days shown up, not from the most hours.
  Daily and weekly caps make "more" pay nothing after a healthy amount. A rest day is never a
  lost day.
- **Two progress numbers, zero currencies.** RP (this season, for competing) and Level
  (lifetime, from real growth). Nothing to spend, so nothing to sell that wins.
- **Honest words.** Phone steps are a "phone estimate". Camera reps are "counted", never
  "verified". Self-report is shown as self-report. No medical claims.
- **The journey** (from `docs/v2/ecosystem.md` section 1): Stat Builder → starting stats →
  train and improve → running missions → join a Crew → the Crew fights a world boss → reps
  counted by the camera → a rare card → a profile look → a global identity people recognise.

---

## B. Feature proposals (the best version of each of the seven)

Each feature below gives the best version, what was built, and its priority.
"Now", "Next" and "Later" are the Council's priorities (`docs/council/v2-ecosystem.md` sections 6
and 11).

### B1. Showcase website. Priority: now, polish only

- **Best version:** one screen on a computer. A realistic 3D phone under one lamp, cycling real
  app screens, Ranked first. A central Download button that stays off until there are store
  links. A plain Contact placeholder. No fake social proof, no prices yet.
- **Built:** `ecosystem/website/` (first run). 10 tests.
- **Council:** done. Freeze it. Only fixes: load the 3D phone after first paint, a still image on
  reduced motion or low power, self-host three.js or add an integrity hash. No chapters for
  features that do not exist. Add a Free / Premium line only when billing and a store link exist.
- **Prototype:** http://127.0.0.1:8123/ecosystem/website/

### B2. Loot, drops and collectibles. Priority: next

- **Best version:** effort picks the card, chance picks only the print. At most one drop a day
  plus one for a good week (max 7 a week). Three of a kind fuse into a better print. Earned cards
  (Moments, Ranks, Rivals, Mythics, Event cards) are never random. Nothing is for sale, nothing
  is traded, nothing changes RP, rank, streak or duels.
- **Changes from the v2 Council:** one inventory for cards and looks; Collection, Vault and
  History merged into one screen; the word "equipment" removed (it promises stats); odds behind
  an "i" button; the server rolls the print with its own seed.
- **Built:** `ecosystem/prototypes/drops/` (first run). 41 tests. The card style (Floodlight,
  Spec Sheet or Two-Ink) is still open: `prototypes/drops/styles.html`.
- **Prototype:** http://127.0.0.1:8123/ecosystem/prototypes/drops/

### B3. Stat Builder. Priority: now

- **Best version:** about 50 questions (48 scored, 2 honesty checks), no progress bar, the feel
  of making a character. Short at-home trials weigh more than self-ratings. Every question has a
  way out ("Not possible for me"), which is left out, never scored as zero. The result is a
  character sheet: ten stats, a class, strengths, weak spots with quests. It never pays XP, RP,
  levels or loot. A weak start catches up faster later.
- **Changes from the v2 Council:** run a pilot first (20 to 50 real people). Link the result to
  something: a weak Endurance opens the First Run path. An archetype-only share picture with no
  numbers. Later, one camera push-up test as the first measured item. Keep the 50 screens for
  the pilot; a short first pass only if the pilot shows early drop-off.
- **Built:** `ecosystem/stat-builder/` (first run), designed as an app screen in the app's kit.
  72 tests. Moving it into the app: `stat-builder/INTEGRATION.md`.
- **Prototype:** http://127.0.0.1:8123/ecosystem/stat-builder/

### B4. Global RPG: guilds, wars, boards, social. Priority: Crews next, wars later

- **Best version:** guilds of 3 to 30. A guild starts as a **Crew** of friends with one shared
  goal. Guild scores are averages, not totals, so a small guild can beat a big one. Weekly wars
  always have an opponent (another guild in your size band, or your own Shadow). Wars pay
  honours and banner pieces, never RP. Rosters freeze for the week. Boards rank by showing up,
  in size bands, with Friends, Guild, Region and Global tabs.
- **Changes from the v2 Council:** Crews first, with a feed written only by the system ("Mila
  kept her week") and preset cheers (one per person per member per day, no free text). The 70%
  weekly objective becomes three banner pieces at 50%, 70% and 90%, so one quiet member cannot
  block everyone. Only linked accounts 7+ days old compete. The server owns the time zone.
  An "Unwell or injured" pause. Wars, Region and Global boards wait for a real crowd (12+ Crews
  keeping weeks for 4 weeks).
- **Built:** `ecosystem/prototypes/rpg/` (first run): character, quests, guilds, guild wars,
  boards, rewards, standing and appeals. 64 tests.
- **Prototype:** http://127.0.0.1:8123/ecosystem/prototypes/rpg/

### B5. Running. Priority: now, as mocks only

- **Best version:** running built on the phone step counter, with one shared base:
  - a **session** (tap Start, move, tap Stop), because Safari counts only while the page is open
    and the screen is on;
  - one effort unit, the **active minute** (a minute with 60+ phone steps), so a brisk walk
    counts the same as a run, and slow runners are equal to fast ones;
  - a cap of **60 active minutes a day** toward any reward;
  - **no RP from phone steps.** A 20+ active-minute session is a cardio day (inside the END cap),
    a drop day (inside the Training drop limit) and, in the mock, one workout for the kept week
    (at most 2 a week; the app needs Andrija's yes, J1).
- **The top 3**, built in one prototype: **Ghost Run** (race your own past session),
  **First Run** (9 stages from walking to 30 minutes of easy running), **Expedition** (each
  session moves you one leg on a long route with landmarks and cards). Full list in part C.
- **Built:** `ecosystem/prototypes/running/` (this run). Real step counting with the phone's
  motion sensor, optional GPS, a pocket lock, sound cues, a Sensor check screen, and a Simulate
  mode for computers. Steps stay in the browser only. 47 tests.
- **Prototype:** http://127.0.0.1:8123/ecosystem/prototypes/running/

### B6. World bosses and camera reps. Priority: camera mock now, live bosses later

- **Best version:** THE TITAN. One shared health bar for 7 days, lowered by real push-ups,
  squats, planks and steps. Health is sized from how many people will really fight
  (160 × fighters × 0.9: a test group of 40 faces a 5,800 Titan; 1,750 fighters are needed for
  the full 250,000). Each person has a daily part: 40 hits at full, then 80 at half, and one daily
  cap of 90 hits including the Rally hit, the same for every kind of evidence. Showing up counts:
  a rest day is a Rally tap. Four phases with weaknesses (×1.5), daily objectives, personal
  milestones, abilities unlocked by activity, community milestones. Three reward tiers (Repelled
  40%, Wounded 70%, Defeated 100%); nobody leaves with nothing; a boss that escapes comes back
  weaker. Rewards are cosmetic only: an event card, titles, frames, a banner piece. No RP, no
  growth, no currency.
- **Fairness rules from the Council:** rest-day taps count for the shared card print. Titles and
  looks need 3 days with a counted move. **"A move I can do"** (an adapted move, typed in) counts
  as a move, so ability never blocks a reward. The camera is a fun mode, never a gate: it gives a
  "camera-counted" mark and its own look, never more hits. The event board ranks days shown up,
  never hits.
- **Camera rep counter:** MediaPipe Pose Landmarker 0.10.35 (pinned; 1.x sends usage data to
  Google), lite model, runs on the phone. No video and no points leave the page. It counts
  squats, push-ups and plank holds with joint angles and two lines (down and up), checks form,
  speed, visibility, a second person and low light, and asks a random "raise your left/right
  hand" check before sending. Below 12 detections a second it offers typing the reps in, with
  no shame. Squats first; push-ups need the phone on the floor, side-on.
- **Built:** `ecosystem/prototypes/bosses/` (this run). Event home, boss, you, fight, camera,
  rewards, board, plus demo controls (event day, phase, account standing, end result). Simulate
  mode for computers. 67 tests. Not yet tested with a real person on a real iPhone.
- **Prototype:** http://127.0.0.1:8123/ecosystem/prototypes/bosses/

### B7. Profile skins and cosmetics. Priority: earned looks next, shop later

- **Best version:** one loadout with **five slots in v1**: background, frame, title, name style,
  one effect. Badges are app achievements, pinned (3 at most), never a slot and never sold.
  Earned first: rank nameplates, Mythic banners, boss and event items, guild pieces. Only earned
  items carry the **Earned mark**, set only by the server. Paid looks: buy once, own forever,
  shown in full before paying, never random, never stats. No season pass. No countdowns, no
  "only X left". After a year an item moves to the **Archive** and stays on sale at the same
  price. Trial users may try Premium looks, but others never see them, so nothing vanishes when
  a trial ends.
- **Money rules for later:** grants only from the payment webhook (signature checked, one grant
  per event id); the server sets the price; no single item under about $2.99 (fees); one
  no-questions refund per 90 days; a chargeback revokes the item and pauses purchases; no
  gifting. Premium stays the only paid thing until billing, legal review and the business
  question are settled.
- **Built:** `ecosystem/prototypes/cosmetics/` (this run). Customise with live preview,
  inventory (looks and cards together), full-screen preview, shop mockup with the Archive, a fake
  purchase with an 18+ switch, the earned unlock (THE TITAN), five profile looks side by side,
  purchases with refund and chargeback. No payment code at all. 55 tests.
- **Prototype:** http://127.0.0.1:8123/ecosystem/prototypes/cosmetics/

---

## C. Running: the 10 ideas, scored and ranked

Andrija's ask: "10 ideas for things we could use the step counter to promote running and to make
running fun." Full write-up of each idea (how it works, how people take part, rewards, RPG link,
difficulty, problems): `docs/v2/running-ideas.md`. All ten use the shared base in B5.

### C1. The ideas in short

| # | Idea | Core concept | How you take part | Rewards and RPG link | Difficulty in Safari | Main problem or exploit |
|---|---|---|---|---|---|---|
| 1 | The Strider | A running world boss: everyone's active minutes lower one health bar for 7 days | Start a session during the event | Boss hits (1 active minute = 1 hit), event cards and titles by days joined | Medium (needs a shared backend) | Phone shakers; alts for a guild share |
| 2 | Ghost Run | Race your own earlier session; later a friend's ghost, scaled to their usual | Pick a ghost, run, see "ahead" or "behind" | Weekly quest: beat a ghost twice, +0.5 END inside the cap | Low (all on the phone) | Picking a weak ghost (no reward for one win) |
| 3 | Sun Relay | A guild passes a baton around the clock; each member runs one leg in their own day | Claim a time band, run your leg | Guild banner pieces, relay cards | Medium to high (backend, time bands) | Night bands for small guilds; one member farming legs |
| 4 | Beat Run | A beat plays, you step on it, combos build | Run with sound on | Personal combo records, cosmetic only | Medium (50 ms step timing) | A machine with an even rhythm wins; clashes with the shaker check |
| 5 | Havoc Hunt | A story chase in text and sound; some moments ask for a burst | Start a chapter and follow the cues | Story cards, season titles | Medium (content cost, screen must stay on) | Content runs out; chases must stay inside caps |
| 6 | Expedition | Active minutes move you along a long route; landmarks give cards; others travel the same road | Each session of 10+ active minutes moves one leg (max 2 a day) | Landmark cards in a Run set, a season background | Low to medium (SVG map, social part needs backend) | Shakers to move faster (caps, rhythm check) |
| 7 | Step Duels | HAVOC Duels, counted in active minutes against your own usual | Challenge a friend for a week | Duel result, no RP until decided | Medium (needs the Duels SQL) | Sandbagging your usual; collusion between friends |
| 8 | First Run | A free path from walking to 30 minutes of easy running, at your own speed | Follow the stage plan; sound says when to run and walk | First Run cards, END growth via cardio days | Low (all local) | Almost none; copy must never give medical advice |
| 9 | Claim | Run loops to claim map tiles for your guild (GPS) | Run outside with GPS on | Guild territory | High (GPS, maps, backend, privacy zones) | Unfair by place, GPS spoofing, stalking risk |
| 10 | Run Hour | A live hour where everyone runs at once and a world counter grows | Join at the set hour | Event cards | High (real-time backend, a real crowd) | An empty hour feels sad; it points to real people |

### C2. Scores (1 to 5, 5 is best)

Scored on Fun, Fairness, Cheat-resistance, Build cost in Safari (5 = cheap now) and Ecosystem
fit (`docs/v2/running-ideas.md` section 11).

| Rank | Idea | Fun | Fair | Cheat | Build | Eco | Total /25 |
|---|---|---|---|---|---|---|---|
| 1 | First Run | 3 | 5 | 5 | 5 | 4 | **22** |
| 2 | Expedition | 4 | 5 | 3 | 4 | 5 | **21** |
| 3 | Ghost Run | 4 | 5 | 4 | 5 | 3 | **21** |
| 4 | The Strider | 5 | 4 | 3 | 3 | 5 | **20** |
| 5 | Step Duels | 4 | 4 | 3 | 3 | 5 | **19** |
| 6 | Sun Relay | 4 | 4 | 3 | 2 | 5 | **18** |
| 7 | Havoc Hunt | 5 | 4 | 4 | 2 | 3 | **18** |
| 8 | Beat Run | 4 | 5 | 2 | 4 | 2 | **17** |
| 9 | Run Hour | 4 | 3 | 3 | 1 | 3 | **14** |
| 10 | Claim | 5 | 2 | 2 | 1 | 3 | **13** |

### C3. The top 3 (Council order)

The Council kept the same three ideas but changed the order (`docs/council/v2-ecosystem.md`
section 7):

1. **Ghost Run.** Fun on the very first run. One bar, read in two seconds. All on the phone. It
   builds the parts the other ideas need (session counter, saved step curves, pocket lock,
   sound cues), so it makes them cheaper. Own ghosts only at first.
2. **First Run.** It does Andrija's main job best: it gets people who do not run to start.
   Nothing to cheat, because nothing is won against others. Its payoff is slow, so it is second.
3. **Expedition.** The long goal for the season, and the best tie to cards. Changed: the map
   moves per session, not per raw minute, and the first landmark comes in the first session.
   The social part ("Mila passed this landmark") is simulated until a backend exists.

Together they make one ladder: First Run teaches you to run, Ghost Run makes each run a game,
Expedition gives the season a goal. All three are built in `prototypes/running/`.

**After the top 3:** The Strider becomes a boss type in the boss engine. Step Duels follows the
Duels SQL. Havoc Hunt and Beat Run (own beats only, no licensed music) wait for native. Sun Relay
is postponed, not cut: it is the only idea that turns time zones into a strength, but it needs
spread-out guilds and background steps. **Claim and Run Hour are rejected.**

**Honest limit:** Safari stops counting steps when the screen locks, and asks for motion access
on each visit. The web mock tests whether the ideas are fun. The real feel needs native
(Core Motion, HealthKit) later.

---

## D. Council report

The v2 Council used the existing Council workflow: seven advisors, three anonymous peer reviews,
and a Chair. Full verdict: `docs/council/v2-ecosystem.md`. First-run verdicts:
`docs/council/website.md`, `stats.md` (plus the review `stats-review.md`), `drops.md`, `rpg.md`.

### D1. The advisors in one line each

- **Product strategist:** seven features spread the one edge thin. Solo loops first, crowd loops
  when a crowd exists.
- **Game designer (Contrarian):** fair and safe, but almost no game in it. Players rarely make a
  choice, and Level measures how long you have had the account.
- **UX/UI designer:** more than 25 nouns. A new user should meet at most 7 in the first week.
  Camera setup has too many steps.
- **Technical architect:** the data flow and "no currency" are sound. The docs disagree on
  numbers; one rules file must hold them all. Poll the boss bar, do not start with Realtime.
- **Security lead:** in a Safari web app, everything the phone works out is self-report. The
  real defence is a low payoff.
- **Monetisation lead:** HAVOC earns from Premium only. Three paid surfaces is one too many.
  The saved week must not protect RP.
- **Community lead:** the rules make the game socially quiet. Wants a guild feed, cheers, and
  guilds before bosses.

### D2. Where they agree

- Two progress numbers (RP and Level), zero currencies.
- The design docs contradicted each other on numbers and names. Fix that first (one rules file).
- Low payoff is the main anti-cheat defence.
- Camera reps are "counted", never "verified". The camera is never a gate.
- Cut Claim. Cut or park Run Hour.
- The Stat Builder is the front door and comes now, with a pilot.
- Freeze the website.
- No paid shop before billing, legal review and a real audience.
- Running needs native for the real thing.

### D3. Where they clash, and the Chair's ruling

| # | Question | Sides | Ruling |
|---|---|---|---|
| 1 | Guilds now or later? | Community: now. Product, UX, Security, Monetisation: no crowd yet | Crews next (social only); wars and boards later |
| 2 | How much social? | Community: feed, unlimited cheers, MVP, live count, gifting. Peer review: each one pays alt networks | System feed and capped preset cheers yes; the rest no |
| 3 | Do runs count for the kept week? | Product: yes. Security: no, steps can be faked | Yes, with limits (20+ active minutes, max 2 a week, no extra RP). The app needs Andrija's yes |
| 4 | Camera: trust tier or fun mode? | `bosses.md`: more hits for camera. Contrarian, Architect, Security: theatre | Fun mode. One cap for all evidence |
| 5 | Who earns boss titles? | Product, Contrarian: free riders. Peer review: people who cannot do the move | Rest taps count for the card print; titles need 3 days with a counted move; adapted moves count |
| 6 | Running top 3 | Most: First Run, Ghost Run, Expedition. Contrarian: Ghost, Beat, Strider. Community: Sun Relay first | Same three, new order: Ghost Run, First Run, Expedition |
| 7 | Level measures tenure | Contrarian: add a season Level and choices. UX: more nouns | Postponed to Stat Builder v2 |
| 8 | Stat Builder length | UX: first sheet after 12 answers. Brief: about 50, no progress cue | Keep 50 for the pilot; decide after the drop-off data |
| 9 | Price line on the website | Monetisation: yes. Others: freeze | Freeze until billing and a store link exist |
| 10 | First Run free or Premium? | Monetisation: Premium. Product, Security: free | Open decision; recommended free (J2) |

The Chair overruled the majority twice: runs count for the kept week, and the saved week stops
protecting RP.

### D4. Blind spots the peer reviews found

People who cannot do an activity; incentives that push overtraining (now an "Unwell or injured"
pause); health data law (GDPR Article 9: step curves and pose data need consent, a privacy
notice, retention limits and deletion before any server sees them); collusion in duels and boss
health; measuring real cheating before building defences; card fees on small items; no Free /
Premium line for the new features; who can legally take money; a trademark check on "HAVOC";
Web Push as the only way to bring people back today; iOS Shortcuts as a no-build step bridge;
model download size; the Monday 12:00 UTC settlement for far Pacific time zones.

### D5. Final recommendation

Build the solo loops, fix the contracts, keep the crowd features as mocks until there is a crowd.

- **Now:** the one rules file. The Stat Builder pilot. Ghost Run and First Run on one session
  counter. The local camera rep counter (squats first) with THE TITAN screens.
- **Next:** the Ranked and Duels SQL (Andrija's step). Drops with one inventory. Crews with the
  feed and cheers. Earned looks in 5 slots. Expedition.
- **Later:** wars and boards, live bosses, the paid shop, Step Duels, native running.

**The one thing to do first:** write the one rules file in `ecosystem/contracts/`. It is not
written yet (see "Known gaps" at the end).

---

## E. Visual concepts: the 14 mockups

How to open any of them:

1. Open Terminal in the BroteinSite folder.
2. Start the local server: `python3 -m http.server 8123 --bind 127.0.0.1`
3. Open the address in the table in a browser on the same computer.

The camera, motion and GPS need a secure page on a phone. See "Testing on your phone" in
`ecosystem/README.md`. On a computer, use Simulate.

| # | Mockup | Path | How to open it | Built |
|---|---|---|---|---|
| 1 | Website | `ecosystem/website/` | http://127.0.0.1:8123/ecosystem/website/ | First run |
| 2 | Loot / drops (open and reveal) | `ecosystem/prototypes/drops/` | http://127.0.0.1:8123/ecosystem/prototypes/drops/ then **Try it** (simulate a day), then open the sealed drop in the Vault. **Screens** jumps to any screen | First run |
| 3 | Inventory | `ecosystem/prototypes/cosmetics/` (looks and cards in one place); cards also in drops Vault and Collection | http://127.0.0.1:8123/ecosystem/prototypes/cosmetics/#/inventory | This run |
| 4 | Stat Builder questions | `ecosystem/stat-builder/` | http://127.0.0.1:8123/ecosystem/stat-builder/ and start | First run |
| 5 | Character results | `ecosystem/stat-builder/` (character sheet); `ecosystem/prototypes/rpg/` (character) | Finish the Stat Builder, or http://127.0.0.1:8123/ecosystem/prototypes/rpg/#/character | First run |
| 6 | Guild | `ecosystem/prototypes/rpg/` | http://127.0.0.1:8123/ecosystem/prototypes/rpg/#/guild/g_lantern (also `#/guild/find`, `#/guild/new`) | First run |
| 7 | Guild wars | `ecosystem/prototypes/rpg/` | http://127.0.0.1:8123/ecosystem/prototypes/rpg/#/war | First run |
| 8 | Global leaderboard | `ecosystem/prototypes/rpg/` | http://127.0.0.1:8123/ecosystem/prototypes/rpg/#/boards/region (also `/friends`, `/guilds`) | First run |
| 9 | Running missions | `ecosystem/prototypes/running/` | http://127.0.0.1:8123/ecosystem/prototypes/running/ (`#/ghosts`, `#/firstrun`, `#/expedition`). Start a run, pick **Simulate** | This run |
| 10 | World boss | `ecosystem/prototypes/bosses/` | http://127.0.0.1:8123/ecosystem/prototypes/bosses/ (event home) and `#/boss` | This run |
| 11 | Exercise recognition | `ecosystem/prototypes/bosses/` | http://127.0.0.1:8123/ecosystem/prototypes/bosses/#/camera/squat, then **Simulate (no camera)**, or allow the camera | This run |
| 12 | Boss rewards | `ecosystem/prototypes/bosses/` | http://127.0.0.1:8123/ecosystem/prototypes/bosses/#/rewards (demo controls end the event defeated or escaped) | This run |
| 13 | Profile customisation | `ecosystem/prototypes/cosmetics/` | http://127.0.0.1:8123/ecosystem/prototypes/cosmetics/#/customise and `#/looks` (five looks side by side) | This run |
| 14 | Cosmetic shop | `ecosystem/prototypes/cosmetics/` | http://127.0.0.1:8123/ecosystem/prototypes/cosmetics/#/shop, a fake purchase at `#/buy/col-night-shift`, earned unlock at `#/unlock` | This run |

Also in the prototypes: the event leaderboard (`bosses/#/board`), personal contribution
(`bosses/#/me`), skin preview (`cosmetics/#/item/fx-ember`), purchase records with refund and
chargeback (`cosmetics/#/purchases`), card styles (`drops/styles.html`), the Sensor check for
running (`running/#/check`).

Contact sheets (pictures of the main screens):

| Sheet | What it shows |
|---|---|
| `docs/sheets/overview-v2.png` | This run: running, bosses (with the camera screen in Simulate) and cosmetics |
| `docs/sheets/running.png`, `bosses.png`, `cosmetics.png` | Each new prototype in more detail |
| `docs/sheets/overview.png` | The first run: website, Stat Builder, drops, RPG |
| `docs/sheets/website.png`, `stat-builder.png`, `drops.png`, `rpg.png` | Each first-run project |

All app features use the app's own look: the kit copied from the app (see
`stat-builder/app/kit/SOURCE.md` and each prototype's `kit/SOURCE.md`) and the tokens of
`css/havoc.css`, copied, never linked. The HAVOC logo is the app's own file, unchanged. Only the
website has its own look.

---

## F. Technical architecture

### F1. Three engines, one direction

From `docs/ARCHITECTURE.md` and `docs/v2/ecosystem.md`:

- **Assessment** (the Stat Builder) makes the starting profile.
- **Progression** owns stats, growth, Level, quests and running missions.
- **Ecosystem** owns drops, cards, looks, guilds, wars, boards, events and bosses.
- **Data moves one way only: Assessment → Progression → Ecosystem.** No engine changes
  another engine's data.
- Running sessions and camera reps are **activity**, like sets. They are not a new engine.
- Bought looks come from a small **Store** part that only the Ecosystem loadout reads.
- The engines talk through fixed contracts in `ecosystem/contracts/` (JSON schemas with
  examples, checked by `contracts/tools/validate.mjs`). Proposed additions: the evidence kinds
  `sensor` and `camera`, a `run_session` event, and a `havoc.cosmetic-entitlement/1` contract
  (`docs/v2/ecosystem.md` section 6). No schema was changed yet.
- **Anything that counts against other people is worked out on the server.** The phone sends
  movements, never hits, prices or rewards.

### F2. What works where

| Part | Works now in iPhone Safari | Needs a backend | Needs native iOS later |
|---|---|---|---|
| Website, 3D phone | Yes (built) | — | — |
| Stat Builder | Yes (built) | Save the result to the account | — |
| Drops, cards, Fuse | Screens and rules (mock) | Server rolls the print, one grant per (user, source, ref) | — |
| Progression (growth, Level, quests) | Rules (mock) | Yes, on the server | — |
| Guilds, wars, boards | Screens (mock) | Tables, settlement job, flags, appeals | Push reminders |
| Step counting | Yes, while the page is open and the screen is on (`devicemotion` + Wake Lock); motion access asked each visit | Session checks, caps | All-day and background steps (Core Motion, HealthKit) |
| GPS distance | Yes, screen on, opt-in (`watchPosition`) | Speed and stride checks | Background GPS, routes |
| Camera rep counter | Yes (MediaPipe 0.10.35, on device, about 17 MB once) | Rep summary checks, caps | Apple Vision (faster, no download) |
| Boss health bar | Fake crowd (mock) | Insert-only contributions, a timer job adds them up, the bar polled every 10 s. Realtime only later | Live Activities |
| Cosmetic shop | Mockup only (no payment code) | Stripe Checkout + webhook (the saved-week path), entitlements table | StoreKit In-App Purchase + server notifications, Restore |
| Web Push | iOS 16.4+ for home-screen apps | Push sender, a weekly budget per person | Native push |
| Apple Health steps without a native build | iOS Shortcuts automation (research only) | Same caps as phone steps | — |

### F3. Two blockers in the live app (found, not changed)

- `security-headers-worker.js` sends `Permissions-Policy: camera=()`, which turns the camera off
  on every page of the live site. A camera page would need `camera=(self)`.
- The CSP `script-src` has no `'wasm-unsafe-eval'`, so MediaPipe cannot run on the live site.
  `connect-src 'self' https:` is also wide.

Both change only when Andrija approves live bosses for the app (J8). The model files should be
self-hosted then, with a `sw.js` version bump.

### F4. Stack and dependencies

- No build step, no npm installs. Plain ES modules, like the app.
- Pinned CDN versions only where needed: three.js 0.170.0 (website), MediaPipe Tasks Vision
  0.10.35 (bosses). Fonts from Google Fonts, like the app.
- Backend: the app's existing Supabase (tables, database functions, pg_cron) and the existing
  Stripe Checkout path, when approved. Nothing was run or called.
- Native later: Swift, or a thin wrapper (such as Capacitor) with a HealthKit plugin. This
  conflicts with the no-build rule, so it is Andrija's call (J3).

---

## G. Economy design

Full table: `docs/v2/ecosystem.md` section 3, with the Council changes in
`docs/council/v2-ecosystem.md` section 8.

### G1. The hard limit on currencies

1. **Per person: two progress numbers.** RP (competition, yearly season) and Level (growth,
   lifetime).
2. **Per guild: one number:** guild weeks kept.
3. **Per event: one shared number** (boss health) and one personal count (days fought). Both end
   with the event and are never stored as a balance.
4. **Spendable currencies: zero.** No coins, gems, shards, tokens, drop tokens or premium soft
   currency.
5. Any new number must replace an existing one, or live inside one event and end with it.
   A new wallet of any kind needs a Council and must replace something.
6. **The 7-noun rule:** a new user meets at most 7 nouns in the first week. Every new feature is
   checked against it.

Hits, prints, Rally and weeks kept stay inside their own screens and are never spent. Fuse spends
cards for a card; it is not a currency. Old XP is dead: no new engine reads or writes it.

### G2. Every number and reward

| Number or reward | Kind | Comes from | Spent on | Resets |
|---|---|---|---|---|
| RP | progress (competition) | logged workout days, kept weeks, finished duels | nothing | each Ranked season |
| Rank / Olympian | label from RP | RP lines, top 100 | nothing | each season |
| Level | progress (growth) | real growth only | nothing | never |
| Stat values (10) | the character | Stat Builder baseline + growth | nothing | never |
| Growth | step inside Level | logged sets, habit ticks, run sessions (END via cardio days) | nothing | never (weekly caps) |
| Streak and flames | day counter | plan days kept | nothing | on a break |
| Streak saver | earned shield (1 per 10 sessions, hold 2) | the streak | used on a missed day | — |
| Saved week | paid service ($3.99, 1 a month) | money | pauses the **streak only** (Council: never RP) | — |
| Guild weeks kept | guild progress | weekly objective (pieces at 50 / 70 / 90%) | nothing | never |
| War score (0 to 100) | weekly result | showing up, beating your usual | nothing | each week |
| Drops and prints | items | effort (day and weekly drops, max 7 a week) | Fuse (3 into 1) | never |
| Earned cards | items | Moments, Ranks, Rivals, Mythics, events, landmarks | nothing | never |
| Boss health | shared, event only | everyone's counted moves | nothing | ends with the event |
| Days fought | personal, event only | days with a counted move | nothing | ends with the event |
| Titles, frames, backgrounds, effects | looks | sets, season path, bosses, ranks; some sold in the shop | nothing | never |
| Banner pieces | guild looks | weeks kept, war wins, boss guild share | nothing | never |
| Badges | achievements | Progression milestones | nothing | never (never sold) |
| Premium | subscription ($7.99 a month or $59.99 a year, 7-day trial that auto-renews when billing is built) | money | 6 banner shapes, 4 frames, growth chart; never drops | — |

### G3. What money can never buy

RP, rank, placement, Level, growth, stats, streak days, savers, drops, prints, Fuse, rerolls,
odds, event days, boss hits, guild weeks, war score, board places, or any random item. Money can
never buy an earned-only look (rank nameplates, Rank and Mythic cards, boss frames and
backgrounds, set titles, guild pieces, Olympian effects). A bought item never has an earned twin.

### G4. Healthy limits (training more never earns more)

- One workout a day counts. One run session a day counts for growth. 60 active minutes a day.
- Weekly growth caps stay (1.0 to 2.5 a stat, +2.0 from quests).
- Drops: at most 7 a week.
- Bosses: one daily cap of 90 hits for every kind of evidence. Top reward tier needs days, never
  all 7. Reps over the cap still show in your own log.
- "Unwell or injured" pause (1 to 14 days): out of guild averages and objectives; paused days do
  not count against boss tiers or the streak chain.

---

## H. Anti-cheat

One plan for workouts, runs, camera reps, guilds, bosses and purchases. Sources:
`docs/council/rpg.md` rules 62 to 67, `docs/v2/ecosystem.md` section 5, `docs/v2/bosses.md`
section 5, `docs/v2/research-pose.md` section 3, `docs/v2/research-running.md` section 4, and
the v2 Council decisions 2 to 7, 13 to 18 and 23.

### H1. The main idea: low payoff, honest labels

- In a Safari web app, everything the phone works out is self-report. A script can pass every
  server check. So the real defence is that **cheating pays almost nothing**: caps everywhere,
  no RP from phone steps, no trading, rewards by days shown up, boards by averages and bands.
  A cheater's best boss total is about 470 hits, 0.19% of the full TITAN.
- **One trust level for everything the phone sends.** `logged`, `sensor`, `camera` and
  `self-entered` share the same caps. The labels stay for honesty. No kind gets extra hits,
  extra rewards or board access. **No hidden trust score, no trust multiplier.**
- Evidence words (one list): `logged`, `ticked` (habits only), `sensor` (phone steps and GPS),
  `camera`, `self-entered`, `simulated` (mocks only; a real engine refuses it), and later
  `health-native`.

### H2. Trust tiers (by what is at stake, not by who you are)

| Tier | Covers | What is needed |
|---|---|---|
| 1. Casual | Character sheet, quests, habits, personal running, ghosts, Expedition, the weekly objective | Today's guards only |
| 2. Competitive | Boards, wars, duels, boss boards, guild averages | An account linked to an email, 7+ days old, placed in Ranked; server checks on each session |
| 3. Valuable | Season top 100, Olympian, any future real prize | 30+ days, no flag in 28 days, a human check |

New accounts (under 7 days) play and collect. In bosses their daily part is smaller, and the
screen says so kindly: "First week: your part is smaller while we get to know you."

### H3. Checks per area

| Area | Server checks | Soft flags (review only) |
|---|---|---|
| Workouts and sets | Today's guards, one counted workout a day, weekly caps | A sudden jump far above your own history (needs 4+ weeks of data) |
| Runs | Cadence 60 to 220, stride over 2.5 m or speed over 7 m/s is not a run, steps with no movement in GPS mode, a rhythm too even (a machine), sent within 1 hour, 60 active minutes a day | 3 rejected runs in 7 days |
| Camera reps | One submission per 20 s, at most 10 minutes and 200 reps, minimum rep time (push-ups 0.6 s, squats 0.8 s), the daily cap, one key per session so a retry pays once | Rep times with almost no spread; failed hand checks with high counts |
| Guilds and wars | One guild at a time, 7-day wait, roster freeze, kick limit, averages not totals | Matching workouts (rule 63) only with 4+ weeks of history, and never hiding a person alone. A war is voided only on flags that existed before the war week |
| Bosses | Hits worked out on the server from movements; health cut reads the number of fighters, not hits | Same as runs and camera |
| Purchases | Grants only from the signed payment webhook, one per event id; the server sets the price; the Earned mark is server-only | A chargeback revokes the item and pauses purchases; one no-questions refund per 90 days |
| Accounts and time | Only linked accounts compete; the server owns the time zone (one change per 30 days); region one change per season; "your usual" never below 80% of the season best | — |

### H4. Never punish on weak signals

- A failed check **rejects that one run or set** and says why. It does not flag the person.
- A flag shows to the person as **"Under review"**, with **"Ask for a review"**. It is never
  called a ban. It clears after 28 clean days.
- A flagged person's moves still count for their own log and milestones: "Counted for you.
  Waiting to join the world bar." Boards hide them until the review clears.
- A look earned only with flagged days arrives **held**: you can wear it, others do not see it.
  One clean day makes it active.
- Never collected: device fingerprints, ID documents, video, GPS for anti-cheat or region.
- Audit: every grant, flag, appeal and refund is written to an insert-only log.
- **Measure first:** count real cheating in the test build before building heavier defences.
  A solo team cannot answer many appeals fast, so keep the review queue small by design.

---

## I. Roadmap

Sizes are rough: **S** = a few days, **M** = one to two weeks, **L** = three or more weeks,
for one person. Nothing starts in the app before Andrija says yes to part J.

### I1. Phase 0: decide and prepare (no app code)

| Step | What | Depends on | Size | Milestone |
|---|---|---|---|---|
| 0.1 | Andrija reviews the mockups and answers part J | — | S | Approved list of features and rules |
| 0.2 | Write the one rules file in `ecosystem/contracts/` (every number and evidence word) and point the four design docs and the mocks to it | — | S | No two docs disagree |
| 0.3 | Test the three new mocks on a real iPhone over HTTPS (steps vs counted steps, camera squats, battery) | An HTTPS test address (see README) | S | Real numbers for thresholds |
| 0.4 | Stat Builder pilot with 20 to 50 people | — | M | Drop-off point and score check |
| 0.5 | Business, legal and trademark checks: who takes money, privacy notice for health data, "HAVOC" trademark | — | M (outside work) | Green light for any money or health data |

### I2. Phase 1: now (foundations in the app)

| Step | What | Depends on | Size | Milestone |
|---|---|---|---|---|
| 1.1 | Run the Ranked and Duels SQL (Andrija's step) | 0.1 | S | Ranked and Duels live |
| 1.2 | Activity event emitter with the contract additions | 0.2 | M | Every workout and run is one event |
| 1.3 | Stat Builder in the app (`stat-builder/INTEGRATION.md`) | 0.4 | M | New users get a character sheet |
| 1.4 | Progression on the server (growth, Level, quests) | 1.1, 1.2, 1.3 | L | Stats grow from real logs |

### I3. Phase 2: next (solo loops and the first social layer)

| Step | What | Depends on | Size | Milestone |
|---|---|---|---|---|
| 2.1 | Run sessions in the app: Ghost Run and First Run on one counter | 1.2, 1.4, health data consent (0.5) | M | Running counts in the RPG |
| 2.2 | Drops with one inventory | 1.4 | M | Cards from real effort |
| 2.3 | Earned looks in 5 slots | 2.2 | M | Profiles look different |
| 2.4 | Crews: system feed and preset cheers | 1.1, 1.4 | M | Friends play together |
| 2.5 | Expedition | 2.1, 2.2 | M | A season goal for runners |
| 2.6 | Web Push with a weekly budget | 0.1 | S | A way to bring people back |

### I4. Phase 3: later (when there is a crowd)

| Step | What | Depends on | Size | Milestone |
|---|---|---|---|---|
| 3.1 | Guild wars, Region and Global boards | 2.4, 12+ Crews keeping weeks for 4 weeks | L | Real multiplayer |
| 3.2 | Live bosses, first with logged sets and runs only | 2.3, 2.4 | L | THE TITAN with real people |
| 3.3 | Camera counter in the app (camera policy and CSP change, self-hosted model) | 3.2, J8 | M | Camera-counted reps |
| 3.4 | Paid shop (Stripe live, webhook, entitlements) | 2.3, 0.5, billing | M | First paid looks |
| 3.5 | Step Duels | 1.1, 2.1 | S | Running duels |
| 3.6 | Native app: HealthKit, background runs, Apple Vision, In-App Purchase | J3 | L | Real all-day running |

Order in one line: **decide → rules file → pilot and phone tests → SQL → events → Stat Builder →
Progression → running, drops, looks, Crews → wars, bosses, camera, shop → native.**

---

## J. Open decisions for Andrija

These need Andrija's answer before any app work. Each has a recommended answer.

1. **Do run sessions count for the kept week in the app?** It touches Ranked.
   *Recommended: yes, as in the mock: a 20+ active-minute session counts as one workout, at most
   2 a week, no RP beyond what a workout day already pays.*
2. **Is First Run free or Premium?** *Recommended: free. The brief asks to promote running.
   Premium can later add a personal plan built from the character sheet.*
3. **A native app shell (HealthKit, background steps) versus the no-build rule.**
   *Recommended: stay web-only until the web mocks prove the ideas are fun; then a thin native
   shell for running and In-App Purchase. Research the iOS Shortcuts bridge first.*
4. **RP from running.** *Recommended: none from phone steps. Revisit only with native health
   data and server checks.*
5. **Shop prices.** *Recommended: no single item under about $2.99, bundles preferred, a full
   collection under one Premium month ($7.99). No shop before billing and legal review.*
6. **Is the web shop 18+, and how is age checked?** *Recommended: 18+ for any purchase, with a
   typed confirmation in the mock; get legal advice before it goes live.*
7. **Who takes the money** (company, merchant of record, permit limits). *Recommended: settle this
   with a lawyer before any paid feature beyond Premium. The shop stays a mock until then.*
8. **Trademark check on "HAVOC"** before more art and a store listing. *Recommended: yes, now.*
9. **Change the app camera policy** (`camera=()`, CSP without `'wasm-unsafe-eval'`) for live
   bosses. *Recommended: not yet. Only for one camera page, after the phone tests, with the model
   self-hosted.*
10. **Self-host MediaPipe in the mock** (about 11 MB WASM + 5.8 MB model in the repo).
    *Recommended: no for the mock (keep the pinned CDN files and the strict CSP); yes for the app.*
11. **The saved week ($3.99) protects the streak only, never RP.** *Recommended: yes, as the
    Council ruled. Money must not protect a ranked place.*
12. **Season pass.** *Recommended: no.*
13. **Five cosmetic slots in v1** (background, frame, title, name style, one effect).
    *Recommended: yes.*
14. **Trial users try Premium looks but others never see them.** *Recommended: yes.*
15. **Crews first; wars and Region and Global boards wait for 12+ Crews keeping weeks for 4
    weeks.** *Recommended: yes.*
16. **Boss numbers:** health 160 × fighters × 0.9, 40 full + 80 half, one cap of 90 a day with
    Rally, tiers at 40 / 70 / 100%, titles need 3 days with a counted move. *Recommended: yes for
    the first live test, then tune.*
17. **An escaped boss returns once a season at 75%.** *Recommended: yes, with the same look and a
    new year stamp.*
18. **Running thresholds:** 60 steps for an active minute, 60 active minutes a day.
    *Recommended: keep them as test values and tune after slow-walker tests on real phones.*
19. **GPS:** opt-in only, never for anti-cheat or region; raw points kept at most 30 days, then
    only the summary; a privacy zone around home. *Recommended: yes, after a legal check.
    The mock keeps no coordinates at all.*
20. **Health data:** no step, pose or cadence data reaches a server before consent wording, a
    privacy notice, retention limits and deletion exist. *Recommended: yes, a hard rule.*
21. **Strava:** only "show my own runs", never in contests. *Recommended: yes, unless Strava
    agrees in writing.*
22. **The Stat Builder length:** keep about 50 screens for the pilot. *Recommended: yes; add a
    short first pass only if the pilot shows many people stop early.*
23. **The drops card style** (Floodlight, Spec Sheet or Two-Ink). *Recommended: Floodlight, to
    match the app and the website.*
24. **Success and kill numbers for the test build** (return on day 7, share of kept weeks,
    trial to paid). *Recommended: agree three numbers before Phase 2, counted without sending
    data outside the project.*
25. **A temporary HTTPS address for phone tests** (for example the HavocTest Cloudflare Pages
    test site, if `ecosystem/` is deployed there). *Recommended: yes, a private test deploy of
    `ecosystem/` only, never the app build. Nothing was deployed.*

---

## Known gaps in this deliverable

- **The one rules file is not written.** The Council's first task. The numbers still live in
  each prototype's own `rules.js` or engine files. They follow the Council verdict, but they are
  copies.
- **No real-phone test yet.** The step counter, the camera counter and the GPS filter were tested
  with synthetic data, headless Chrome and a fake camera only.
- **The design docs still disagree in places** (`bosses.md`, `ecosystem.md`, `running-ideas.md`,
  `cosmetics.md`). The Council verdict wins; the docs were not rewritten.
- **Contracts not changed.** `sensor`, `camera`, `run_session` and the cosmetic entitlement are
  proposals only.
- **MediaPipe loads from jsDelivr and Google Storage** in the boss mock (pinned 0.10.35, strict
  CSP), not self-hosted.
- **Some Council decisions are not in the mocks:** the "Unwell or injured" pause, the 80% floor
  for "your usual", the Crew feed and cheers, and the drops screen merge.

## Checks at hand-off

From the BroteinSite folder (Node 20 or newer, nothing to install): 356 tests, all pass.

| Folder | Tests |
|---|---|
| `ecosystem/stat-builder/tests/` | 72 |
| `ecosystem/website/tests/` | 10 |
| `ecosystem/prototypes/drops/tests/` | 41 |
| `ecosystem/prototypes/rpg/tests/` | 64 |
| `ecosystem/prototypes/running/tests/` | 47 |
| `ecosystem/prototypes/bosses/tests/` | 67 |
| `ecosystem/prototypes/cosmetics/tests/` | 55 |

`node ecosystem/contracts/tools/validate.mjs` passes for all five contract examples.
