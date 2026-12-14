# HAVOC — second brief (2026-12-14): RPG fitness ecosystem expansion

Andrija's second brief, kept close to his words. The first brief and its build are in `BRIEF.md`
and the rest of `ecosystem/`. Read both.

## Andrija's answers (these override the brief where they differ)

1. **Order:** finish the first build (done: commit a976e27), then do the new things.
2. **Running and bosses:** "right now just make functional mocks that I can test, after that we
   will be making it fully for the app." So: working, testable prototypes on his phone, not the app.
3. **Camera rep counter:** yes, build a local prototype. Pose detection runs on the device
   (MediaPipe or similar). No video leaves the phone.
4. **"10":** "It was supposed to be 10 ideas for things we could use the step counter to promote
   running and to make running fun." So the 10 are RUNNING ideas built around the step counter
   (plus GPS where useful). There is NO requirement for 10 design directions per screen.
5. **Stat Check / Stat Builder** will live inside the app later, so it is designed as an app
   screen. Same for everything here: these are app features, so they use the app's own look
   (the kit copied in `stat-builder/app/kit/`), not a separate website look. Only the showcase
   website is a separate surface.

## The brief

Havoc is an existing fitness app becoming a competitive, social, RPG-based fitness ecosystem.
Approach this as product designer, game designer, systems architect, UX researcher and product
strategist. First understand the product, brainstorm, challenge weak ideas, make visual concepts
and show how everything works together. The real world is the gameplay, fitness is the
progression system, community is the multiplayer.

### Phase 1 — understand the existing product
Inspect the codebase, structure, navigation, components, design system; reuse what exists;
understand progression, ranking, points, stats, rewards; the Stat Check; the existing Council
workflow; useful skills and tools. Do not recreate existing functionality.
Brand is Havoc. Keep the logo exactly. Consistent with the app's identity (external surfaces may
contrast). Safari web app today, native later. Mobile first, iPhone Safari. No needless
complexity in the existing app.

### Feature 1 — separate Havoc showcase website
Contact, a central Download button (non-functional for now), main experience fits one screen,
impressive, RPG fitness concept at once. Realistic 3D iPhone showing the actual app, cycling
screens (profile, workouts, stats, ranks, rewards, guilds…), smooth transitions, subtle 3D
movement. Brainstorm extras (live community stats, global player stats, current events, featured
rewards, animated rank progression, how Havoc works, leaderboard preview) without overcrowding.
(Already built in the first run: `website/`. Evaluate, don't rebuild.)

### Feature 2 — loot, drops and collectibles
Trading cards, equipment, accessories, limited editions, mystery drops, seasons, rarity tiers,
sets, event rewards, random rewards for challenges. Questions: how drops are obtained; random vs
earned; complete sets; event exclusives; trading; purpose of duplicates; no pay-to-win; exciting
without unhealthy grinding. Connect to XP, RP, rank requirements, drop tokens, premium cosmetics,
event rewards. No needless currencies. Mockups: inventory, loot opening, cards, item details,
rarity, collection completion. (First run built `prototypes/drops/`. Evaluate and fill gaps.)

### Feature 3 — Stat Builder
About 50 general questions, no progress indicators, RPG character creation feel, same stats and
maths as Stat Check unless the Council justifies changes, objective measures where possible,
self-report kept distinct from measured, results: profile, stats, archetype, strengths,
weaknesses, progression areas; starting ability never a permanent disadvantage. Council on
fairness, length, balance, meaning, evolution over time. (Built in the first run:
`stat-builder/`. Evaluate, don't rebuild.)

### Feature 4 — global RPG system
Guilds (create/join, profiles, levels, achievements, leaderboards, roles, exclusive rewards),
guild wars (weekly/seasonal, challenges, collective goals, win/lose rewards, history), global
leaderboards (individual, guild, regional, seasonal, per activity), social progression (friend
challenges, shared goals, feeds, achievements, events, co-op missions). Connect people across
countries, schedules and training styles. Do not reward only whoever spends most time in the gym.
Anti-cheat (very important): fake workouts, edited records, inflated stats, fake reps, reward
exploits, multi-accounts, automated submissions. Server validation, anomaly detection, rate
limits, verification for competitive events, trust/reputation, audit logs, human review and
appeals. Do not punish real users on weak signals. (First run built `prototypes/rpg/`.)

### Feature 5 — running
Not just a tracker; running must matter in the RPG. **10 ideas** (per answer 4: built around the
step counter, to promote running and make it fun). For each: core concept, how it works, how
users take part, how rewards are earned, link to RPG stats and progression, technical
difficulty, problems and exploits. Research: GPS tracking, health data, Apple Health, Strava,
browser GPS limits, future native support; current Safari limits; not every integration works
in a browser. Recommend the 3 strongest and why. (Per answer 2: functional, testable mocks.)

### Feature 6 — community events and bosses
World bosses defeated together by real activity. Example: THE TITAN, 250,000 push-ups in 7
days, each verified push-up lowers its health, rewards by participation. Develop it much
further. Research exercise recognition: computer vision, pose estimation, landmarks, rep
counting, movement validation, on-device processing, browser camera, open-source options,
third-party APIs, MediaPipe Pose and alternatives. Prototype: open event → pick exercise →
camera with permission → position in frame → body detected → valid reps counted → submitted →
boss health drops. Consider camera position, bad form, partial reps, several people in frame,
poor light, body proportions, device speed, prerecorded video cheating. Never claim pose
estimation verifies perfectly. Boss mechanics: push-up, squat, plank, running, mixed, guild,
regional, seasonal bosses; phases, weaknesses, daily objectives, personal milestones, guild
contribution competition, abilities unlocked by activity, community milestones. Rewards tie to
the RPG (equipment, cosmetics, skins, titles, cards, XP, currency, accessories, badges) without
forcing excessive exercise. Failure: partial rewards, boss escapes, progress carrying over,
reward tiers, comebacks. Mockups: event home, boss character, health bar, personal contribution,
exercise detection screen, rewards, event leaderboard.

### Feature 7 — profile skins and cosmetics
Backgrounds, frames, animated effects, avatar looks, rank effects, username effects, badges,
seasonal themes, event cosmetics, guild cosmetics. Free (challenges, rank ups, bosses,
collections, events, guild achievements) and premium (direct purchase, premium collections,
maybe a seasonal pass, limited editions). Paid never gives competitive advantage, no excessive
monetisation, free ones desirable too, paid clearly different from earned, think about FOMO.
Mockups: customisation, inventory, skin preview, shop, purchase confirmation, earned unlock,
different profile looks.

### Phase 3 — connect everything
One journey: Stat Builder → starting stats → train and improve → running missions → guild →
guild in a world boss → verified reps → rare collectible → profile skin → global identity.
Unified architecture: stats, XP and levels, ranks, currency, loot, cosmetics, guilds, events,
bosses, running, achievements, leaderboards, anti-cheat, rewards. Dependencies, what comes first.
Economic balance: NOT seven currencies.

### Phase 4 — Council
Use the existing Council workflow. Perspectives: product strategy, game design, UX/UI, technical
architecture, security, monetisation, community. Challenge, don't approve. Per feature:
strengths, weaknesses, technical risks, exploits, long-term value, improvements, priority. Focus
on Stat Builder fairness, loot economy, guild progression, event verification, anti-cheat,
cosmetic monetisation. Show disagreements. Final recommendation.

### Phase 5 — design and mockups
High quality, interactive where practical, different compositions and interactions, Havoc
branding and logo kept, premium gaming plus modern fitness. Minimum: website, loot/drops,
inventory, Stat Builder questions, character results, guild, guild wars, global leaderboard,
running missions, world boss, exercise recognition, boss rewards, profile customisation,
cosmetic shop. Do not start a redesign or real implementation; wait for approval.

### Phase 6 — technical research
3D phone, screen transitions, pose estimation, rep recognition, GPS running, health
integrations, real-time multiplayer events, guilds, leaderboards, server validation, anti-cheat,
cosmetic inventory, secure purchases. Prefer the current stack. Split into: works now in Safari /
needs a backend / needs native iOS later. No needless dependencies. Complexity, risks,
alternatives.

### Phase 7 — final deliverable
A. Product vision. B. Feature proposals (best version of each of the seven). C. Running: all 10
ideas evaluated and ranked. D. Council report with disagreements. E. Visual concepts and
prototypes. F. Technical architecture. G. Economy design. H. Anti-cheat. I. Roadmap with order,
dependencies, milestones. J. Open decisions needing approval.

### Execution rules
Don't code the whole system; don't break existing functionality; don't change the logo; inspect
before assuming; don't duplicate; no new currency without evaluating the economy; challenge bad
ideas; no needless complexity; polish over quantity; mobile Safari performance; realistic
designs; real Council critique; research unfamiliar tech; all seven features in one progression
ecosystem; no implementation in the app until Andrija approves designs and roadmap.
