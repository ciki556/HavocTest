# Andrija's brief (2026-12-14), verbatim, plus answers

## Answers given after the brief
- **Stat set:** "I want this to be half fitness half full person since this is supposed to be like you as an rpg character so leveling up other stats in your life should be another focus of the app. Its going to be a whole self improvement app not just fitness. Let the council decide which skills should be there with this in mind."
  - The existing "Stat Check" artifact (claude.ai artifact slug 9b22a645-5462-499c-befd-da78d66474f3, saved copy: ecosystem/docs/ref/stat-check-original.html) scores 10 life-skill stats: Creativity, Communication, Charisma, Logic, Tech, Visual eye, Discipline, Learning, Grit, Business sense; 32 questions; 0-100 scores, grades D-S, class from top two stats, quests for the 3 weakest, money paths, radar web.
- **Location:** everything lives in `ecosystem/` in the BroteinSite repo on local branch `havoc-ecosystem` (ecosystem/ is excluded from the app build in tools/build-site.js). Never push.
- **Contact on the website:** no email; a clearly marked placeholder.
- The phone reference image is ecosystem/docs/ref/phone-reference.webp ("payr" landing page: centred phone, floating UI cards around it, headline above, one CTA).

---

# HAVOC — Website, Stat Builder & RPG Ecosystem Expansion

You are working on **Havoc**, an existing fitness application that is evolving into a competitive, RPG-inspired fitness ecosystem.

I want you to work on four major initiatives. This is not a request for a simple redesign or a brainstorming document. I expect substantial research, product thinking, design work, interactive prototypes, and actual implementation where specified.

Your job is to approach this as a combination of: senior product designer, senior frontend engineer, game systems designer, UX researcher, backend/security architect, product strategist.

Use the existing project, its design language, available artifacts, and the Council workflow.

# GLOBAL INSTRUCTIONS

## 1. Inspect before doing anything
- Thoroughly inspect the existing Havoc codebase: framework, architecture, component structure, styling system, dependencies, conventions.
- Inspect existing screens and functionality.
- Inspect the existing Stat Check artifact.
- Understand how the app currently handles user statistics, profiles, progression, workouts, habits and other relevant systems.
- Identify existing reusable components and utilities, and technical limitations.
Do not assume how something works. Inspect the actual implementation.
**Important:** Do not unnecessarily modify the existing app. The standalone website and Stat Builder should be developed independently of the existing app.

## 2. Use Council
Run all four initiatives through Council. Council should evaluate from: product strategy, UI/UX design, game design, technical feasibility, user engagement and retention, monetization potential, security and anti-cheat, long-term scalability. Council should challenge weak ideas rather than automatically approving everything.
For every initiative, document: initial proposal, Council feedback, disagreements, recommended solution, final decisions, features to postpone or reject.
For the Stat Builder specifically, Council must review the existing stat categories, question design, scoring methodology and suitability for an RPG progression system. Do not let Council unnecessarily change existing stat categories. Preserve the existing system unless there is a compelling, well-explained reason to change it. (See answers above: half fitness, half whole person; Council decides.)

## 3. Design quality
Exceptionally high. Avoid: generic SaaS templates, repetitive cards everywhere, excessive gradients and glow, generic AI dashboard aesthetics, placeholder content presented as finished functionality, inconsistent typography and spacing. Every interface intentionally designed. Use the existing Havoc brand identity and logo; do not redesign or replace the logo. The website should complement the app, not duplicate its interface.

# CRITICAL ARCHITECTURE REQUIREMENT — KEEP SYSTEMS SEPARATE
Three systems, independently designed, developed and maintained; connected, never one combined system.
- **System 1: Stat Assessment Engine** — the 50-question assessment, question bank, answer processing, scoring methodology, stat calculations, initial profile, results and history, assessment versioning. Determines the initial profile. Must not directly control ongoing XP, character progression or guild rewards.
- **System 2: RPG Progression Engine** — XP, character levels, character attributes, rank progression, achievements, milestones, progression rules, character development. Consumes activity and assessment output through defined interfaces. Must not modify the original assessment results.
- **System 3: RPG Ecosystem Engine** — guilds, guild wars, quests, collectibles, trading cards, loot and drops, accessories, rewards, global competitions, social systems, competitive leaderboards. Consumes progression and activity data without modifying either engine.
Integration rules: never combine core calculation logic; own data models and business logic each; clearly defined interfaces and stable data contracts; assessment produces an initial character profile; progression consumes verified activity without modifying assessment results; ecosystem consumes progression and activity without modifying either; changes to one should not require rewriting the others; each independently testable; no circular dependencies; document interfaces, dependencies and data flow. Even though the Stat Builder starts standalone, its architecture must anticipate this integration.

# INITIATIVE 1 — HAVOC OFFICIAL WEBSITE (fully design and implement)
A separate, standalone public website that introduces the product and encourages people to download the app.
1.1 Design direction: visually complement the app but NOT look like an enlarged app. Retain identity, complementary typography, different background treatments, more dramatic compositions, premium product-presentation techniques, a distinct brand experience. Think premium technology product landing pages, not traditional fitness sites.
1.2 Main layout: visitors understand the product without scrolling a long landing page. Main desktop experience fits within one viewport. Navigation: Havoc logo, Contact, Download button. Hero: strong headline, short description, prominent download button, a central visually dominant 3D iPhone showcasing the app.
3D iPhone showcase (most important visual): realistic 3D iPhone model displaying the actual Havoc app; realistic proportions and materials; convincing lighting and shadows; positioned prominently in the centre; subtle idle movement or rotation; continuously cycles through app features; smooth transitions; enough functionality shown. Cycle through: Home, Workouts, Profile and statistics, Stat Check, Progression, RPG elements, other important existing features. Use actual screenshots or faithfully recreated screens; do not invent interfaces that misrepresent the product. Reference image provided. Explore Three.js, React Three Fiber, CSS 3D or other; choose best quality without compromising performance.
Download button: visual button and states, download disabled, easy to connect App Store and other links later.
Contact: a contact destination or compact contact interaction; do not invent email addresses.
1.3 Extra ideas: floating UI elements around the phone, animated statistics, small feature callouts, subtle background animations, interactive feature highlights, scroll-free navigation between feature showcases, social-proof placeholders clearly marked as placeholders. Only what improves the experience; don't overcrowd.
1.4 Responsive: desktop prioritises the full-screen composition. Mobile: reorganise intelligently, preserve the 3D phone where performance allows, keep main message and download visible, no horizontal overflow.
1.5 Deliverable: a complete, working, independent website runnable and testable separately from the app.

# INITIATIVE 2 — HAVOC DROP SYSTEM (brainstorm, design, interactive mockups only)
Collectibles inspired by trading cards, accessories and RPG loot, making progression more rewarding: things to collect, trade or show off. Do not implement in production.
2.1 Categories to explore (starting points, come up with original ideas): trading cards (character, athlete, legendary, limited, seasonal, achievement cards); accessories (character accessories, profile decorations, frames, titles, badges, cosmetic effects, guild cosmetics); loot (random drops, workout completion, weekly, achievement, seasonal, event drops).
2.2 Rarity and progression: e.g. Common, Uncommon, Rare, Epic, Legendary, Mythic — evaluate or propose better. Consider drop probabilities, collection completion, duplicate protection and conversion, limited editions, seasonal exclusivity, trading, cosmetic vs functional. Avoid pay-to-win; performance and consistency matter more than spending.
2.3 Drop mechanics: workouts, streaks, challenges, milestones, guild activities, events, weekly objectives; random vs milestone vs combination. Economy must not encourage unhealthy overtraining or excessive exercise.
2.4 High-fidelity interactive mockups (click around, working interactions with sample data, not screenshots): collectible inventory, card collection, card details, opening a reward, rarity reveal animations, duplicate handling, accessory customisation, trading interface, drop history, collection completion. Realistic sample data. Several visual styles for the most important collectible elements.

# INITIATIVE 3 — HAVOC STAT BUILDER (fully functional standalone application)
One of the most important features: turn the Stat Check into a comprehensive personality-independent assessment generating the user's RPG character stats; a core selling feature.
3.1 Inspect the existing Stat Check (categories, questions, formulas, result presentation, UI, calculation and validation). Preserve categories unless Council justifies change (see answers: half fitness, half whole person). Current questions are too personalised; make a completely general assessment for people worldwide regardless of experience, gender, age or fitness background. Do not use personal information from previous conversations.
3.2 Exactly 50 questions covering strength, muscular endurance, cardiovascular endurance, mobility, flexibility, athletic performance, training experience, consistency, recovery, training habits, physical capabilities, and other dimensions supported by the stat system (and, per the answers, the whole-person side). Do not create a separate stat per category; map questions intelligently. Questions: general-purpose, understandable, specific, meaningful, balanced, suitable for beginners and experts; no near-duplicates; varied formats (multiple choice, numerical ranges, frequency, experience levels, self-assessments, situational); prefer objective measures; no gym equipment needed; for numerical performance account for body weight, experience etc. where appropriate; include an option for people who can't perform an exercise or lack experience; never present as a medical diagnosis or claim self-reports are verified.
3.3 Experience: polished standalone app; exactly 50 questions; NO progress indicator, NO visible counter, NO percentage, NO indication of how many remain; sequential; smooth transitions; clear selection; back and change answers; validation before proceeding; handle unanswered / not-applicable appropriately; progress hidden until finished; feels like an RPG character assessment; builds anticipation.
3.4 Results: stat scores, visual stat representations, overall character profile, strengths, weaknesses, interesting observations, suggested improvements, a clear breakdown of how results were calculated; feels like receiving an RPG character sheet; memorable and shareable; no unsupported health or capability conclusions.
3.5 Scoring: transparent, consistent; question weighting; answer types; normalisation; missing / N/A answers; beginner vs advanced; avoid inflated scores; avoid contradictions; prevent high scores just by picking desirable answers; defensible; Council reviews and challenges it. A separate reusable scoring engine, not embedded in UI. Keep question bank, scoring configuration and result generation separate.
3.6 Portability (extremely important): developed independently but portable into Havoc with minimal effort: question data separate from UI; scoring separate from UI; reusable components; engine framework-compatible with the existing app (vanilla JS, no build step); no unnecessary deps; no hardcoded paths; stable output structure; documented integration. Output object: individual stat scores, overall profile, assessment metadata, question bank and scoring versions. The standalone version simulates the integration interface so the full assessment can be tested without the app. Provide a sample JSON output. Genuinely functional, not a clickable mockup.
3.7 Separation: Stat Assessment → Fitness Profile → RPG Progression Engine. The assessment must not award XP, change levels, assign guild rewards, determine loot, or modify rankings.

# INITIATIVE 4 — HAVOC RPG ECOSYSTEM (research, Council review, interactive mockups only)
4.1 Global social ecosystem: friends, global and regional rankings, groups, guilds, membership, guild progression, challenges, competitions, social achievements, shared objectives, events, competitive seasons; meaningful interaction without becoming a generic social network.
4.2 Guilds: creation (create, join, invitations, requirements, descriptions, branding, roles and permissions); progression (levels, shared XP, achievements, weekly objectives, upgrades, rewards, activity); guild wars (weekly, seasonal, points, contribution tracking, matchmaking, formats, rewards, rankings). Reward consistency and participation, not just the biggest or strongest athletes; smaller guilds must not be permanently disadvantaged.
4.3 Individual progression: levels, XP, ranks, attributes, achievements, titles, quests, daily and weekly missions, seasonal progression, milestones, cosmetics. How Stat Builder results connect (starting profile?), how stats develop with training, progression reflecting real sustained effort. Avoid multiple currencies without purpose. Progression is a separate engine from the assessment.
4.4 Global competition: worldwide and regional leaderboards, guild vs guild, global events, country challenges, seasons, community milestones; time zones, fitness levels, equipment access, fairness.
4.5 Anti-cheat (essential): threats — fake logs, manipulated weights, fake reps, inflated progression, multiple accounts, reward exploits, automated submissions, manipulated timestamps, guild collusion, leaderboard exploits, farming easy rewards. Countermeasures — server-side validation, anomaly detection, rate limits, statistical outliers, reputation, suspicious flags, verification, leaderboard eligibility rules, reward restrictions, audit trails, appeals and moderation. Distinguish casual users, competitive users in rankings, users competing for valuable rewards. Not proof of every workout; proportional, privacy-conscious, hard to exploit; no invasive surveillance or unnecessary personal data.
4.6 Extensive interactive prototype with realistic journeys: Character (profile, stats, level, rank, XP, achievements, equipped accessories); Guilds (discovery, profile, creation, members, roles, progression, activity); Guild wars (overview, opposing guilds, scoreboards, contributions, rewards, history); Quests (daily, weekly, seasonal, progress, claims); Leaderboards (global, regional, friends, guilds); Rewards (drops, unlocks, achievements, seasonal). Realistic sample users, guilds, rankings, achievements, events. Interactions that work: join a guild, switch leaderboards, inspect a character, view a guild war, browse quests, claim a simulated reward, equip an accessory. Mock data, simulated behaviour clearly separated from real backend.

# FINAL EXECUTION REQUIREMENTS
Phase 1 Research and Council: inspect app and Stat Check, run all four through Council, product direction and dependencies, concise findings document.
Phase 2 Design exploration: multiple website directions, multiple collectible concepts, Stat Builder experience, RPG progression and social systems, visual mockups of important interfaces; don't settle for the first idea.
Phase 3 Implementation: website = complete working site; drops = interactive mockups; Stat Builder = complete working standalone app; RPG = interactive mockups. Website and Stat Builder independently runnable; RPG and collectible prototypes separate from production; three-engine architecture throughout.
Phase 4 Testing: Website (desktop, mobile, responsive, animations, 3D performance, navigation). Stat Builder (all 50 questions, every answer format, back navigation, validation, scoring, edge cases, results, output JSON, different user types, scoring engine independent of UI). RPG prototypes (navigation, buttons, state changes, mock rewards, guild interactions, responsive). Fix errors, don't just document them.
Phase 5 Documentation and handoff: what was built; how to run each project; where the source is; how the Stat Builder works; how the scoring engine works; how to port the Stat Builder into Havoc (particularly detailed); how the RPG systems are structured; Council approvals and rejections; what next; limitations and outstanding work; architecture and responsibilities of the three engines; data contracts and integration points.

# IMPORTANT FINAL INSTRUCTIONS
Don't stop after brainstorming; not only a written proposal; no static mockups where interactive is requested; don't implement RPG in production; don't modify unrelated app functionality; don't replace the logo; don't remove features; don't invent functionality the app lacks when showcasing it on the website; don't sacrifice functionality for looks; don't merge the three engines; don't ask Andrija to approve every minor decision — use judgment and the Council. Quality over speed. It should feel like a serious evolution of Havoc into a premium fitness RPG platform, not unrelated experiments.
