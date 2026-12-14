# Council verdict: the HAVOC v2 ecosystem (seven features, one economy)

Date: 2026-12-14. Plans and mocks only. Nothing goes into the app. No SQL is run. Nothing was
pushed. Chair's verdict after seven advisors and three anonymous peer reviews.

Inputs: `BRIEF-2.md` (Andrija's answers override the brief), `v2/gap.md`,
`v2/research-running.md`, `v2/research-pose.md`, `v2/running-ideas.md`, `v2/bosses.md`,
`v2/cosmetics.md`, `v2/ecosystem.md`, the earlier verdicts in this folder (`website.md`,
`stats.md`, `drops.md`, `rpg.md`) and the built work in `ecosystem/`.

## 1. The question

Andrija's second brief asks for seven features, joined in one economy:

1. a showcase website
2. loot, drops and collectibles
3. the Stat Builder
4. a global RPG: guilds, guild wars, boards and anti-cheat
5. running, built on the step counter (10 ideas, top 3)
6. world bosses, with reps counted by the phone camera
7. profile skins and cosmetics

The app is a test build. It has no billing, no real crowd yet, and the Ranked and Duels SQL has
never been run. It is about to become HAVOC. For each feature the Council was asked for
strengths, weaknesses, risks, exploits, long-term value, improvements and a priority. It was
asked to challenge, not approve.

## 2. The advisors, in short

- **Product strategist.** HAVOC's only edge is "you against your own usual, real effort, nothing
  that wins is sold". Seven features spread that edge thin. Build the solo loops first. Cut the
  crowd loops until a crowd exists. Running as designed does not "matter in the RPG": decide O2.
  A boss free-rider can earn "Titanbreaker" with two rest taps and one typed "20".
- **Game designer (Contrarian).** The design is safe and fair but has almost no game in it.
  Everything is capped down to "show up on the calendar". Status measures how long you have had
  the account, not skill, and players almost never make a choice. The 70% guild objective is a
  cliff that pushes leaders to kick quiet members. Typed logs make camera trust pointless.
- **UX/UI designer (Outsider).** The problem is vocabulary: more than 25 nouns. A new user should
  meet at most 7 nouns in their first week. Camera setup has 5 steps before the first rep. Show
  one ring, "Your part today", never the curve. Cosmetics: 5 slots in v1, not 12.
- **Technical architect (Executor).** Two sound rules: data flows one way, and no spendable
  currency. The weak spot is that the v2 docs disagree on numbers and names. One config file
  must map each evidence kind to what it may feed. Safari steps stop when the screen locks. The
  live app blocks the camera today. Poll the boss bar; do not start with Realtime.
- **Security and anti-cheat lead.** In a Safari web app, everything the phone works out is
  self-report: steps, camera summaries, liveness ticks. A script can pass every server check.
  The real defence is a low payoff. Ranking evidence kinds by trust is mostly theatre. Holes:
  free alt accounts, time zone hopping, the logged-set bypass of the typed-rep cap, false flags
  on couples, war sabotage by planted members.
- **Monetisation lead.** HAVOC earns from one thing: Premium. None of the seven features earns
  directly; their job is to keep people long enough to subscribe. Three paid surfaces is one too
  many. The saved week protecting RP is money protecting a ranked place. Trial users wearing
  Premium looks that vanish later is loss-aversion pressure.
- **Community lead (Expansionist).** Will people in Texas, Germany and Serbia meet and come
  back? The rules together make the game socially quiet. Wants system-written guild feeds,
  cheers, exact numbers inside a guild, a guild MVP, and Sun Relay as the top running idea.
  Guilds come before bosses.

## 3. Where the Council agrees

- **Two progress numbers (RP and Level) and zero currencies.** All seven advisors keep it. It is
  the clearest part of the plan and the smallest attack surface.
- **The docs contradict each other, and that must be fixed before any more mocks.** Six of seven
  advisors named it. The daily boss cap (90 hits against 300 a day), typed reps (full curve with
  a 40 cap against half weight), the name of the step evidence kind (`sensed`, `sensor`,
  `phone-estimate`), boss health (160 against 125 per fighter), tier days (3 against 1/2/4) and
  shop prices all differ between `bosses.md`, `ecosystem.md`, `running-ideas.md` and
  `cosmetics.md`.
- **Low payoff is the main defence.** Caps keep a cheater's best boss total near 470 hits
  (0.19% of THE TITAN). No RP from phone steps. No trading. Cosmetic rewards only.
- **"Counted", never "verified".** Everyone keeps this wording for camera reps.
- **The camera must never be a gate.** Five of seven say it outright (Contrarian, UX, Executor,
  Security, Community). People with no camera, a slow phone or a dark room must not lose out.
- **Cut Claim.** All seven. Unfair by place, GPS privacy, stalking risk.
- **Cut or park Run Hour.** All seven. An empty live hour hurts more than no hour.
- **Ghost Run and First Run are in every solo-minded top 3.** Six of seven list both.
- **The Stat Builder is the front door and comes now.** It is built and tested. It needs a pilot.
- **The website is done. Freeze it.** No chapters for features that do not exist.
- **No paid shop before billing, legal review and a real audience.**
- **Running needs native for the real thing.** Web mocks are for testing whether the ideas are
  fun, not for judging the final feel.

## 4. Where the Council clashes

**1. Guilds now, or later?**
- Community lead: guilds are the multiplayer and the core. Build them before bosses and running.
- Product, UX, Security, Monetisation: there is no crowd. A guild of 2 and an empty board feel
  dead. Alts cost nothing.
- **Chair: later for wars and boards; next for guilds as social Crews only.** The cold start is
  real and the RPG council already named it. The Community lead is right that the game is too
  quiet, so the cheap social parts (a system-written feed, preset cheers) come with Crews.

**2. How much social is too much?**
- Community lead: system feed, unlimited cheers, exact numbers inside your guild, a weekly
  "guild MVP for showing up", a live "fighting now" count, gifting looks.
- Peer review: every one of these pays one person running five accounts. Gifting is a
  stolen-card path to an alt. More exposure raises harassment risk, and minors may be present.
- **Chair: split it.** Yes to a feed written only by the system ("Mila kept her week") and to
  preset cheers, capped at one cheer per person per member per day. No to unlimited cheers, a
  guild MVP, exact numbers inside a guild (kept or not kept, as `rpg.md` already says), a live
  count, and gifting.

**3. Should running count for the kept week? (O2)**
- Product strategist: yes. Otherwise running does not "matter in the RPG", which the brief asks.
- `ecosystem.md` O2 and Security: no, phone steps are forgeable and it changes Ranked.
- **Chair overrules the cautious side.** A logged workout is already typed self-report, and it
  is cheaper to fake than a 20-minute step session. Refusing runs protects nothing and leaves
  runners out. Decision 9 below sets the limits. This touches Ranked, so the app version still
  needs Andrija's yes.

**4. Is the camera a trust tier or a fun mode?**
- `bosses.md`: camera gets 80 hits a day, typed reps 40, and camera opens the event board.
- Contrarian, Executor, Security: liveness is checked on the phone, so the server can never
  confirm it. Logged sets are typed and get 80 anyway. Camera trust is theatre.
- **Chair: fun mode.** One daily cap for every evidence kind. The camera gives a
  "camera-counted" mark and its own earned look, never more hits and never a gate.

**5. Who earns the boss titles?**
- `bosses.md`: "Shoulder to Shoulder" (3 days shown up, rest taps count) unlocks the shared
  reward tier.
- Product strategist and Contrarian: two rest taps plus one typed "20" earns a Legendary print
  and "Titanbreaker". The crowd carries free riders.
- Peer review: but people who cannot do the exercise need an equal path.
- **Chair: both are right.** Rest days still count for the card print. Titles and backgrounds
  need 3 days with a real counted move. Any move counts, including adapted moves typed in.

**6. The running top 3.**
- Most advisors: First Run, Ghost Run, Expedition, in some order.
- Contrarian: Ghost Run, Beat Run, The Strider (only ideas with skill or a fight in them).
- Community lead: Sun Relay, Expedition, The Strider.
- **Chair: keep the three, change the order** (section 7). Beat Run's skill depends on 50 ms
  step timing in a pocket, which Safari cannot give. Sun Relay needs spread-out guilds that do
  not exist and depends on step counting that stops when the screen locks.

**7. Level measures tenure.**
- Contrarian: Level 100 takes about 5 years at the weekly cap. Add a season focus stat, a
  "this season" Level, and choices.
- UX: every new number breaks the 7-noun rule.
- **Chair: postpone.** The Contrarian has a real point, but it needs a crowd and a year of data
  to matter. Revisit with the Stat Builder v2.

**8. What the Stat Builder looks like.**
- UX: 50 screens with no progress cue loses people. Give a first sheet after about 12 answers,
  then "Deepen your sheet". Use chapter breaks.
- `stats.md` rule 30 and Andrija's brief: about 50 questions, no bar, counter or chapter.
- **Chair: keep the built version for the pilot.** The pilot measures where people stop. If many
  stop early, a short first pass becomes an open decision. Chapter breaks stay out (Andrija's
  brief).

**9. Website: freeze, or add a price line?**
- Monetisation: add one honest Free / Premium line with real prices.
- Product, UX, Contrarian: freeze it. The Download button goes nowhere.
- **Chair: freeze.** Prices for something nobody can buy yet is a promise. Add the line when
  billing and a store link exist. Only performance and safety fixes now.

**10. Is the First Run programme Premium?**
- Monetisation: yes, the first two weeks free. Plans are what Premium sells.
- Product, Security: First Run is the way in for non-runners. Keep it fair and open.
- **Chair: open decision for Andrija.** The mock is fully free. Recommendation: free, because the
  brief asks to promote running, and Premium can add a personal plan built from the sheet.

## 5. Blind spots caught in peer review

1. **People who cannot do the activity.** Wheelchair users, injured people, people with no camera
   or a weak phone. The Stat Builder has "Not possible for me", but bosses, running and guild
   objectives have no match. Every reward needs an equal path that does not depend on ability.
2. **Incentives that push overtraining.** Day chains, Rally hits and streak protection can push
   people to train while sick or injured. Nobody proposed an injury or rest pause that keeps
   guild averages and boss tiers fair.
3. **Health data law.** Pose landmarks, saved step curves (Ghost Run) and cadence checks are
   likely special-category health data under GDPR Article 9. Andrija is in Germany. That needs
   explicit consent, a privacy notice, retention limits and deletion before any of it reaches a
   server. Minors in guilds need their own rules.
4. **Collusion.** Friends can trade wins in Step Duels. A group can hold back to trigger the boss
   health cut (`bosses.md` 7.4).
5. **Measure before building defences.** Count real cheating in the test build before building
   trust ladders. Define success and kill numbers (return after day 1 and day 7, kept weeks,
   trial conversion) so the feature order is not a guess.
6. **Unit economics.** On a $1.49 item, card fees take about a fifth. One chargeback fee wipes
   out many sales. Add Apple's 15-30% and EU VAT and small items may lose money.
7. **No free / Premium line for the seven features.** If the whole game is free, the rebrand adds
   cost (art, servers, model hosting, review time) and no new reason to pay.
8. **Who can legally take money.** The company, the merchant of record and Andrija's permit limits
   are unresolved (see the business-location research). The shop and the saved week depend on
   this, not only on Stripe.
9. **Trademark.** Nobody checked "HAVOC" before spending on art and a store listing.
10. **Web Push.** Home-screen web apps can get push on iOS 16.4+. It is the only way to bring
    people back today. Nobody planned it, or a limit on how many pushes a person gets.
11. **iOS Shortcuts as a bridge.** A Shortcuts automation can read Apple Health steps and send
    them to the app, with no native build. Still self-report, so same caps.
12. **Model download size.** MediaPipe WASM plus model is several MB. It needs versioned, lazy
    caching and a check against Safari's storage limits.
13. **Monday 12:00 UTC settlement** is fair only if every time zone has finished Sunday; check
    the far Pacific.
14. A peer reviewer corrected the Monetisation lead: Apple In-App Purchase applies to the native
    app only. A Safari home-screen app may use Stripe directly.

## 6. Per feature

### 6.1 Showcase website
- **Verdict: done. Freeze it.**
- Strengths: built, tested, one screen, real app screens, pinned three.js 0.170.0, honest rules
  (no fake social proof).
- Weaknesses: Download goes nowhere. No price story. Heavy first load for one screen.
- Risks: WebGL heat and battery on older iPhones. three.js from a CDN is a supply-chain risk.
- Exploits: none now. Spam, if Contact ever becomes a form.
- Long-term value: low until a store link exists.
- Improvements: load the 3D phone after first paint; a still image on reduced motion or low
  power; self-host three.js, or add an integrity hash. No new chapters until a feature ships.
- Priority: **now, polish only.**

### 6.2 Loot, drops and collectibles
- **Verdict: keep the design. Simplify the screens and merge the inventory.**
- Strengths: effort picks the card, chance picks only the print. No money near chance. Moment
  cards are the shareable part. The reveal is the most fun moment in the build.
- Weaknesses: 79 rules and about 12 screens for one feature. The card style is not picked. The
  Habit drop needs tasks the app does not have. Cards, titles, frames and backgrounds risk
  becoming two inventories.
- Risks: worthless until activity events and Progression run on the server.
- Exploits: the prototype rolls odds on the phone (`rules.js`); retry to re-roll; time zone
  hopping for extra days; alts farming prints; phone shaking for Habit drops from sensor runs.
- Long-term value: medium to high, as the glue between features.
- Improvements: one inventory for cards and cosmetics; drop the word "equipment" (it promises
  stats); merge Collection, Vault and History into one screen; odds behind an "i" button; a
  server seed and the (user, source, ref) key in the handoff.
- Priority: **next.**

### 6.3 Stat Builder
- **Verdict: built and sound. Run the pilot. Link the result to something.**
- Strengths: the most different thing here (half fitness, half life). Feels like making a
  character. "Not possible for me" is kind. The low-stat catch-up keeps a weak start from
  lasting. 72 tests.
- Weaknesses: all self-report, no pilot (`calibrated: false`). The result is a dead end today.
  About 50 screens with no progress cue.
- Risks: drop-off. A result that looks important but feeds nothing. People comparing stats and
  feeling judged. The folder is 23 MB, mostly docs; keep that out of any app copy.
- Exploits: inflated or sandbagged answers. Low harm, because the baseline never pays RP.
- Long-term value: high, as the way in and a growth loop.
- Improvements: the pilot first; a weak END result opens the First Run path; an archetype-only
  share picture with no numbers; later, one optional camera push-up test as the first measured
  item (an assessment input, so the engine rule holds).
- Priority: **now.**

### 6.4 Global RPG: guilds, wars, boards, anti-cheat
- **Verdict: right maths, wrong time. Crews first, wars and region boards later.**
- Strengths: averages, not totals. Rosters freeze for the week. Flags are visible and can be
  appealed. No RP from wars.
- Weaknesses: cold start. No defence against free alt accounts. The 70% weekly objective is a
  cliff. Wars pay nothing that lasts. The game is socially quiet.
- Risks: empty boards. Review load: a 7-day answer for Tier 3 and appeals is hard for a solo team.
- Exploits: alt-account guilds; roster pruning; sandbagging; time zone and region hopping; rival
  members planted to get a war voided; rule 63 flagging couples who train together.
- Long-term value: highest of the seven, and the most attacked.
- Improvements: decisions 5, 6, 7, 16, 17 and 18 below.
- Priority: **Crews next (after the Ranked and Duels SQL). Wars, Global and Region boards later.**

### 6.5 Running
- **Verdict: the biggest product gap. Mock now, native for the real thing.**
- Strengths: one session counter for all ideas. The active minute treats walkers and runners the
  same. The 60-minute daily cap. No RP from phone steps. Honest "phone estimate" label.
- Weaknesses: as designed, running pays only `cardio20` inside the END cap plus looks, so it does
  not matter in the RPG. The active minute is a time meter. Safari stops counting when the
  screen locks; motion permission is asked each visit; motion events do not reach iframes.
- Risks: battery; the silent switch muting sound cues; pocket taps; a broken run screen loses
  trust; step curves are health data.
- Exploits: phone shakers, drills and washing machines (rhythm check and caps limit it); coasting
  to lower "your usual" before a duel.
- Long-term value: high once native (HealthKit, CMPedometer).
- Improvements: decisions 9 to 12 below.
- Priority: **now, as mocks only.**

### 6.6 World bosses and camera reps
- **Verdict: the best "wow" feature. Prototype now, ship later.**
- Strengths: one shared health bar, understood in seconds. Daily curve, rewards by days, escape
  and return, health sized from real participation. Server works out hits. "Counted", never
  "verified". No video leaves the phone.
- Weaknesses: it needs a crowd. Push-ups are the worst case for pose detection (phone on the
  floor, side-on). Five steps before the first rep. The curve is invisible maths.
- Risks: the live app blocks the camera (`camera=()`, no `'wasm-unsafe-eval'` in the CSP). iOS
  GPU-process crashes need a CPU fallback. Several MB to download. MediaPipe must stay at
  0.10.35 (1.x sends usage data to Google). One hot `boss_state` row.
- Exploits: forged "camera" summaries; the logged-set bypass of the typed cap; free riders on the
  shared tier; a group holding back to trigger the health cut.
- Long-term value: high. The camera counter is worth even more as a solo home rep counter and a
  Stat Builder test.
- Improvements: decisions 13 to 15 below. Start the counter with squats; push-ups need a
  side-view setup screen. One ring, "Your part today".
- Priority: **camera mock now (local only). Live boss later.**

### 6.7 Profile skins and cosmetics
- **Verdict: ethically right, commercially early. Earned looks next, shop later.**
- Strengths: no gems, buy once, no season pass, no countdowns, the Archive, year stamps, an
  Earned mark that money cannot fake.
- Weaknesses: 12 slots turn a new profile into a settings page. Three paid surfaces for an app
  with no payers. Docs clash on badge slots and the rank effect. Art cost for a solo team is the
  real limit. Two ownership models (bought forever, Premium only while subscribed) confuse.
- Risks: small items may lose money after fees. Apple IAP later means a second fulfilment path
  and Restore. The age gate is a typed number.
- Exploits: buy, wear, refund; chargebacks; accounts sold for earned titles.
- Long-term value: medium, and it depends on people seeing profiles.
- Improvements: decisions 19 to 23 below.
- Priority: **earned looks next. Paid shop later. Shop mock only to test interest.**

### 6.8 The joined economy
- **Verdict: right shape, sloppy contracts. Lock it now.**
- Strengths: two progress numbers, zero currencies, one-way data flow.
- Weaknesses: hits, prints, Rally and weeks kept act like hidden currencies. Seven evidence kinds,
  each with its own ceiling table. 160+ council rules; the rulebook is growing faster than the
  product. Nothing to spend means few real choices.
- Risks: enforcement drift between engines.
- Exploits: anything that a gap between two docs allows.
- Improvements: decisions 1 to 4 below.
- Priority: **now, as contract work, before any new mock.**

## 7. The running top 3

`running-ideas.md` ranked First Run (22), Expedition (21), Ghost Run (21).

**Confirmed: the same three ideas. Changed: the order and one rule in Expedition.**

1. **Ghost Run** (was 3rd). Five of seven advisors put it first or second. It is fun on the first
   run, one bar ("ahead" or "behind") read in two seconds, all on the phone, and it builds the
   parts every other idea needs: the session counter, saved step curves, the pocket lock and
   sound cues. Building it first makes the other two cheaper. Own ghosts only at first.
2. **First Run** (was 1st). It does the job Andrija asked for best: it gets people who do not run
   to start. Nothing to cheat. Its payoff is slow, which is why it is second, not first. Interval
   apps are common, so the cards and the Stat Builder link must carry the difference.
3. **Expedition** (stays 3rd), **changed**: the map moves per session, not per raw minute (the
   Contrarian's point), and the first landmark comes within the first session (the UX point:
   100+ minutes is too late). Social parts ("Mila passed this landmark") are simulated until a
   backend exists. Guild travel waits for linked accounts.

Then:
- **The Strider** folds into the boss engine as a boss type. It is not its own idea.
- **Step Duels** follows once the Duels SQL is live and "your usual" has the 80% floor.
- **Havoc Hunt** waits for native (screen must stay on, headphones needed, content cost).
- **Sun Relay** is postponed, not cut. The Community lead is right that it is the only idea that
  turns time zones into a strength. It needs spread-out guilds and native background steps.
- **Beat Run** is postponed as a personal toy, with own beats only (no licensed music).
- **Claim** and **Run Hour** are rejected.

## 8. Decisions

**Contracts and the economy**

1. **One rules file is the single source of truth.** All conflicting numbers and names move into
   one config file under `ecosystem/contracts/` (for example `economy-rules.js`), read by every
   engine and every mock. `ecosystem.md` section 6 points to it. No mock copies a number.
2. **One evidence vocabulary:** `logged`, `ticked` (habits only), `sensor` (phone steps; replaces
   `sensed` and `phone-estimate`), `camera`, `self-entered`, `simulated`, and later
   `health-native`.
3. **One trust level for everything the phone sends.** `logged`, `sensor`, `camera` and
   `self-entered` share the same caps. Labels stay for honesty. No kind gets extra hits, extra
   rewards or board access. No hidden trust score or trust multiplier.
4. **Two progress numbers, zero currencies, stays locked.** Any new number must pass the 7-noun
   check (decision 24).

**Fairness, accounts and time**

5. **Only linked accounts compete.** Guild averages, bands, duels and boss boards count only
   accounts linked to an email and 7+ days old. Anonymous accounts can play and collect.
6. **The server owns the time zone.** One change per 30 days. Region: one change per season.
7. **Sandbagging floor everywhere.** "Your usual" in running and Step Duels never drops below 80%
   of the season best, the same as the `rpg.md` floor.
8. **An "Unwell or injured" pause.** A person can set it for 1 to 14 days. They are excused: out of
   guild averages and the 70% objective, and paused days do not count against boss tiers or the
   streak chain. It sits next to the existing holiday rule. Plain copy, no medical claims.

**Running**

9. **A run session can count for the kept week (mock decision; the app needs Andrija's yes).** A
   session of 20+ active minutes counts as one workout. At most 2 run sessions count in a week.
   No RP beyond what a workout day already pays. Marked `sensor`.
10. **Running mocks are personal only.** Nothing in them competes with others until native data.
11. **Active minute stays the one running unit.** Bosses use it too: 1 active minute = 1 hit
    (replaces "250 steps = 1 hit"). The 60 steps-a-minute threshold is tested with slow walkers.
12. **Steps stay on the phone in the mock.** Step curves are saved only in the phone's storage,
    with a delete button.

**Bosses**

13. **Boss numbers come from `bosses.md`, with these changes:** health 160 × fighters × D; the daily
    curve of `bosses.md` 4.1 (40 full, then 80 at half: at most 80 volume hits); one daily cap of 90 hits including the Rally hit for every evidence
    kind (this closes the logged-set bypass); no half weight for typed reps.
14. **Reward split.** Rest-day Rally taps count for showing up and for the shared card print.
    Titles, frames and backgrounds need 3 days with at least one counted move. Any move counts,
    including an adapted move ("a move I can do") typed in, so ability is never a gate.
15. **Boss tech in the mock:** self-host MediaPipe 0.10.35, CPU fallback, squats first, a side-view
    setup screen for push-ups, below 12 fps a self-entered fallback with no shame. The health bar
    is polled (every 10 s), contributions are insert-only, a timer job adds them up. The event
    board ranks days shown up, never hits. Flagged reps show "Counted for you. Waiting to join
    the world bar." New accounts see "First week: your part is smaller while we get to know
    you." The health cut in 7.4 reads the number of fighters who joined, not hits.

**Guilds**

16. **Crews first.** A guild starts as a Crew of friends with one shared goal. A system-written
    feed and preset cheers (one per person per member per day). No free text.
17. **The 70% cliff becomes steps.** Banner pieces at 50%, 70% and 90% of the counted roster
    keeping their week, so one quiet member cannot block everyone.
18. **Flags.** Rule 63 (matching workouts) and "sudden jump" stay soft, need 4+ weeks of history,
    and never hide a person alone. A war is voided only on flags that existed before the war week.

**Money and cosmetics**

19. **Premium is the only paid thing for now.** The shop is a mock to test interest. No real
    payment calls until billing, a lawyer and the business question are settled.
20. **The saved week protects the streak only, never RP** (answers O7). Money must not protect a
    ranked place.
21. **Five cosmetic slots in v1:** background, frame, title, name style, one effect.
22. **Trial users may preview Premium looks but not wear them on their public profile.** Nothing
    vanishes when a trial ends.
23. **Shop rules for later:** grants only from the payment webhook (signature checked, keyed on the
    event id); the server sets the price; one no-questions refund per 90 days; a chargeback
    revokes the item and pauses purchases; gifting stays cut; the Earned mark is server-only.

**UX and process**

24. **The 7-noun rule.** A new user meets at most 7 nouns in their first week. Everything else
    unlocks later. Every new feature is checked against it before it ships.
25. **Health data rule.** No step, pose or cadence data reaches a server until there is explicit
    consent wording, a privacy notice, retention limits and deletion. Mocks store locally only.
26. **No board, reward or match may ever read the Stat Builder baseline.**
27. **Freeze the website**, except the performance and supply-chain fixes in 6.1.
28. **Drops screens:** one inventory for cards and looks; Collection, Vault and History merged;
    the word "equipment" removed.

## 9. Postponed

1. **Guild wars, Global and Region boards.** After linked accounts, server time zones and the
   Ranked and Duels SQL. Revisit when 12+ Crews keep weeks for 4 weeks.
2. **Live bosses in the app.** After the camera mock is tested and the app camera policy is an
   app decision.
3. **The paid shop.** After billing, legal review, the business question and real profile views.
4. **A short first pass of the Stat Builder** (about 12 answers, then "Deepen your sheet"). Only if
   the pilot shows early drop-off.
5. **Season focus stat, a "this season" Level, a yearly re-check.** With the Stat Builder v2.
6. **Sun Relay, The Strider as a live boss, Step Duels, Havoc Hunt, Beat Run (own beats only),
   friend ghosts.**
7. **Guild collections, show-a-card-to-a-friend, guild crests as earned group looks.**
8. **Web Push**, with a weekly push budget per person. App work.
9. **An iOS Shortcuts step bridge.** Research it as the no-build path to background steps.
10. **A native shell (HealthKit, CMPedometer).** Conflicts with the no-build rule; Andrija decides.
11. **A free "Free / Premium" line on the website.** When billing and a store link exist.
12. **Camera reps feeding stat growth** (O3). Not until tests show the counter is fair.
13. **Success and kill numbers.** Placeholders to agree: return on day 7, share of kept weeks,
    trial-to-paid. Needs a way to count that sends nothing outside the project.

## 10. Rejected

1. **Claim.** Unfair by place, GPS spoofing, stalking and privacy risk.
2. **Run Hour.** An empty live hour hurts; in a small app "who is moving now, from where" points
   to real people.
3. **The camera as a trust tier or a gate** for hits, rewards or boards.
4. **Hidden trust scores and trust multipliers.** Standing rules stay shown to the user.
5. **Different daily caps per evidence kind.** Replaced by one cap.
6. **Typed reps at half weight.** It punishes people with no camera and stops nobody.
7. **A guild MVP for showing up.** It pays alt networks and pressures people.
8. **Unlimited cheers and exact numbers inside a guild.**
9. **A live "fighting now" count.** Empty in a small app.
10. **Gifting looks.** A stolen-card path to an alt.
11. **Duplicates donated to a guild.** It turns alts into a farm.
12. **A season pass** (O6).
13. **The saved week protecting RP.**
14. **Licensed music in Beat Run.**
15. **New currencies of any kind**, including hidden ones (hits, prints and Rally stay inside
    their own screens and are never spent).
16. **Concept chapters for unbuilt features on the website.**

## 11. Recommendation

Build the solo loops, fix the contracts, and keep the crowd features as mocks until there is a
crowd. In order:

1. **Now:** the one rules file (decisions 1 to 3, 13). The Stat Builder pilot. Mocks of Ghost Run
   and First Run on the same session counter. The local camera rep counter (squats first) with
   THE TITAN screens on the fixed numbers.
2. **Next:** run the Ranked and Duels SQL (Andrija's step). Drops with one inventory. Crews with
   the feed and cheers. Earned looks in 5 slots. Expedition.
3. **Later:** wars and boards, live bosses, the paid shop, Step Duels, native running.

The Chair overrules the majority twice: running counts for the kept week (decision 9), and the
saved week stops protecting RP (decision 20, a minority view from Monetisation that the Chair
finds stronger). Both serve the one edge every advisor named: real effort, nothing that wins is
sold.

## 12. The one thing to do first

**Write the one rules file.** Settle every conflicting number and evidence name in
`ecosystem/contracts/` (decisions 1 to 3, 11, 13), and make `bosses.md`, `ecosystem.md`,
`running-ideas.md` and `cosmetics.md` point to it. It is a small job, every mock Andrija wants
to test needs it, and without it each engine will enforce a different game.

## Open decisions for Andrija

1. Running counts for the kept week in the app (decision 9). It touches Ranked.
2. First Run free or Premium (Chair recommends free).
3. A native shell versus the no-build rule.
4. Shop prices: no single item under about $2.99, bundles preferred, because of fees.
5. Whether the web shop is 18+, and how age is checked.
6. Who takes the money (company, merchant of record, permit limits).
7. A trademark check on "HAVOC" before art and the store listing.
8. Whether the app camera policy (`camera=()`, CSP) changes for live bosses.
9. The success and kill numbers for the test build.
