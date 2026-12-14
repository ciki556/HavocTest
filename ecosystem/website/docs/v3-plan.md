# Website v3 plan: what goes on the page

Judged 2026-12-14 from three scout reports. Andrija asked for: no intro spin (the phone slides
in from the right instead), more on the site, a deeper showcase of the features below the hero,
a HAVOC conveyor belt between the top and the bottom (5 designs), and 3 designs for each new thing.

## Fixed, not up for a design vote

- **Entrance.** The spin is removed. The lamp and floor pool fade up first (two short flickers,
  about 500 ms). Then the phone slides in from the right edge and settles with a small overshoot
  into the ±3 degree sway. Then the headline lines rise, then the callout. About 1.4 s in all, once
  per load, transform and opacity only. Reduced motion: everything is just there.
- **Hero stays one viewport on desktop** (1440x900 and 1280x720). The page now scrolls.
- **The HAVOC conveyor** sits right under the hero (5 designs, a separate task). Rule for all 5:
  its top 18 to 32 px peeks above the fold on desktop, so it is the "there is more" sign. On the
  phone it must not push Download below the fold at 375x812 or 320 wide. It loops with
  translateX, pauses off screen and stands still for reduced motion.
- **Strip label fix.** The chapter plain line is cut off at 1440 ("one sea..."). Let it wrap. This
  is a bug fix, not a new thing.

## The new things (8)

Order on the page. Each gets 3 designs that differ in layout, interaction and motion, not colour.

### Hero

**1. `rule-facts`: three rule facts under Download (desktop and tablet only)**
- Shows: `+8 RP / every workout day`, `9 ranks / Bronze to Universal`, `1v1 / one week, one friend`.
- Source: `ranked_rules` in `supabase/schema.sql` (line ~7169), `js/ranks.js`, duel rules in
  `docs/findings/app.md`. These are rules, never user stats. Hidden on phones.
- Why: fills the empty left column (about y 640 to 860 at 1440x900) with how the app works.
- Note: the council said "no other marketing text in the hero". These are rule facts, and
  Andrija asked for more on the page, but Andrija should OK this one.
- Designs:
  - A. Spec row: three Anton numbers with Hanken labels, hairline dividers, count up once after the entrance.
  - B. Stacked ledger: three lines like a receipt, each sign (+, 9, 1v1) ticking in one after another with a short underline draw.
  - C. Linked facts: the fact that matches the current chapter lights amber while the reel runs (Ranked lights "+8 RP", Duels lights "1v1"); the rest sit at 50% opacity.

**2. `chapter-badge`: a real app object beside the callout (desktop only)**
- Shows: the real rank badge or flame next to the right-hand callout, per chapter. Ranked: Gold
  badge (`photos/ranks/gold.png`, Alex is Gold). Profile: Blaze flame (`photos/streak-blaze.png`,
  32 days is Blaze, `js/streak.js`). Duels: none or a split amber/blue mark. Others: none.
- Copy the PNGs into `ecosystem/website/assets/ranks/` and `assets/flames/`; never link the app.
- Why: fills the empty lower right with a real object, not a tile.
- Designs:
  - A. Badge sits left of the callout text and scales 0.9 to 1 with the callout.
  - B. Large badge low on the right, half cut by the viewport edge, crossfading per chapter like a stamp.
  - C. Badge hangs on a thin line from the callout, like a spec label tag, and swings in once (rotate, then still).

### Lower part (under the conveyor)

The lower blocks follow the app's loop: log, earn, climb, duel, keep the streak, then the rest.
Each block numbers itself (01 to 05). Phones in the lower part are flat images (no more WebGL).
Screens load with `loading="lazy"`. One shared IntersectionObserver in `motion.js` adds `.is-in`
once and pauses any loop off screen. Wherever Alex Mora's numbers show outside a phone, label
him "test member".

**3. `log-and-break`: workout logging and the personal-best crack (01)**
- Shows: `workout-logging.webp` (Barbell bench press, 75 kg x 7 from last time, set 1 of 2),
  `workout.webp` (Push, day 1 of 4, 6 exercises, about 36 min, +8 RP), a record from
  `profile-tall.webp` (back squat 100 kg x 4). Facts: every set saved as you tick it; last time
  pre-filled; swap an exercise; Finish adds RP.
- The crack: the site may not import app code (tests check it). Capture frames from
  `html/zz-violet-workout.html` (or `zz-violet-duels.html?duel=won`) with `zz-part3-tools/chrome.py`,
  or draw the site's own SVG crack to match a captured still. Only the real kinds: PB, rank up, duel win.
- Designs:
  - A. Set row zoom: one huge set row, the tick lands, the "+8 RP" floats up, then the row cracks open to show the 100 kg x 4 record.
  - B. Phone pinned on one side (sticky on desktop) while three short lines scroll past it; the screen swaps logging, then the crack plays on the record screen.
  - C. Glass pane: the whole block is a dark pane over the workout screen; at 60% in view the pane cracks from the set row outward, shards slide away (transform only). Reduced motion: a fade.

**4. `ranked-climb`: the ladder and how RP comes and goes (02)**
- Shows: the 9 badges with thresholds Bronze 0, Silver 400, Gold 900, Platinum 1,800, Emerald 2,450,
  Diamond 3,000, Master 3,350, Grandmaster 3,750, Universal 4,000. Olympian above, marked
  "the best 100 Universals, a place, not a rank". Test member marker: Gold, 1,258 RP.
  RP card: +8 workout day with sets (+1 if only ticked), +20 kept week of 2 training days,
  -8 skipped day (-16 from Diamond up), a week with no training counts as 3 skips. Placed after
  3 workouts (Platinum at most). Ranked opens 7 days after you join. Seasons last a year.
  One fair line: "RP is worked out on the server from your logs. Sets count only on the day."
  (schema.sql: 300 sets a day cap at line ~5664; never say "cheat-proof").
- Source: `ranked_rules` in schema.sql, `js/ranks.js`, `ranked.webp`, `ranked-tall.webp` (This week:
  Duel +18, Skipped day -8). Never show "#1,187 of 4,210" (fake seed board size, reads as a user count).
- Designs:
  - A. Vertical tower: badges stacked bottom to top, a light rises to Gold as the block enters, the RP card rows tick in with +/- colours.
  - B. Horizontal track: the 9 ranks as a long line like a season pass, dragged or swiped sideways (keyboard reachable), the marker sits on Gold.
  - C. Orbit: one big Gold badge in the middle, the other 8 small around it at their thresholds, the RP card as a "rules" sheet beside it; badges fade in by order.

**5. `duel-week`: you v them (03)**
- Shows: `duels.webp`, 311 v 384, 3 days left, the duel request card from `home-tall.webp`. Facts: one
  week, Monday to Sunday, one friend; you score by beating your own 4-week average; the pace bar
  is set from strength, age, sex and bodyweight (schema.sql around line 5811); RP only if both
  finish 2+ workouts. Never the word "handicap". No win rates.
- Designs:
  - A. Split stage: amber left, blue right, the two bars grow from the centre seam to 311 and 384, the phone sits on the seam.
  - B. Week board: Mon to Sun columns fill in day by day for both sides, ending at the 311 v 384 totals, with "3 days left" on the empty columns.
  - C. VS card: two tall frames face each other and slide in from both edges, the real screen between them, the three rules underneath as numbered lines.

**6. `streak-flames`: keep the fire (04)**
- Shows: the five flame pictures (`photos/streak-*.png`, copied into the site): Ember 1, Flame 7,
  Blaze 30, Inferno 100, Eternal 365 days (`js/streak.js`). Test member: 32-day streak on Blaze,
  1 saver, 28 days to 60. A free saver comes every ten sessions. No holidays: they can no longer be booked (the shop changed 10/11/2026); use the no-plan rule (train at least every third day) instead.
  No shop, no XP or dollar prices, no saved week.
- Source: `profile.webp`, `profile-tall.webp`, `home-tall.webp` (10-day chain).
- Designs:
  - A. Evolution row: five flames in a line, they light one by one up to Blaze, the next two stay dark with their day counts.
  - B. Day slider: a 0 to 365 slider (keyboard reachable, a real input) swaps the flame live; it starts at 32.
  - C. Film strip: the 10-day chain runs across the page as a slow ticker, one missed day shows a saver covering it.

**7. `more-in-app`: everything else, one compact block (05)**
- Shows tiles, each a crop of a real screen:
  - Exercise forms: "1,328 exercises" (read off `exercises.webp`, "ALL EXERCISES 1,328"), search, start and end photos, steps.
  - Plans: answer a few questions, get your week, build your own days, swap any exercise (`toolbox.webp`, `workout.webp`; a new capture of `zz-violet-workout-builder.html` if it passes the eye check).
  - Food plan: test member's day, 3,140 kcal and 165 g protein; Day / Week / Shopping list; cook mode (`food-plan.webp`).
  - Calendar: weigh-ins, move a missed session (`calendar.webp`).
  - Achievements: 22 badges, badges only, no points (`achievements.webp`).
- No health or result claims. Exercise photos are public domain (free-exercise-db) and names/steps
  MIT (`data/exercise-licence.txt`); recipe data is CC BY-SA (`data/recipe-licence.txt`), so the
  footer gets a Credits link.
- Designs:
  - A. Bento grid: tiles of mixed size, each a cropped screen with one line, staggered rise; 2 degree hover tilt on desktop.
  - B. Tabs: one flat phone and five tabs (Forms, Plans, Food, Calendar, Achievements) that crossfade the screen; auto-advance pauses on touch.
  - C. Shelf: a sideways row of small phones (scroll-snap, swipe on phone, arrow buttons on desktop), each with a label under it.

**8. `final-call`: last call to download, then the footer**
- Shows: the HAVOC logo (`assets/havoc-logo.png`, unchanged) under the lamp, "LEVEL UP FOR REAL."
  again, the same Download button from `ui.js` and `config.js` (still "Soon" until links exist),
  Contact (placeholder). Footer: Privacy, Terms, Credits (exercise and recipe licences), © 2026 HAVOC.
- Designs:
  - A. Lamp poster: the lamp switches on as the block enters (mirrors the entrance), logo and button centred in the cone.
  - B. Belt stop: a second, reversed conveyor runs in and slows to a stop with HAVOC centred, the button under it.
  - C. Split end: headline left, a slowly turning Gold badge right (rotateY, paused off screen), the footer as one thin line.

## Rejected and why

- Kicker line over the headline: the council fixed the hero copy; it adds marketing text.
- Mini rank ladder in the hero: the council rejected the ladder in the hero (reads as the visitor's own progress). It lives in `ranked-climb` instead.
- Lamp colour per chapter (beyond the duel split): small gain, risks the 0.18 lamp cap and a "different product" feel for the Stat Builder.
- Chapter strip icons and XP fill: decor only; the strip fix above is enough.
- Second callout per chapter: crowds the right side next to `chapter-badge`.
- How it works (3 steps): the lower blocks now run in loop order (log, earn, climb, duel, streak), numbered 01 to 05, so a separate block repeats them.
- FAQ: "When can I get it" and "Is it free" have no true answer yet (no store links, no billing); the rule answers repeat the blocks. Add later.
- Fair by design as its own block: one line in `ranked-climb` instead; a whole block invites "cheat-proof" claims.
- Stat Builder in the lower part: it stays in the hero reel with its NEW / separate test stamp; mixing it into the app features risks reading as "in the app".
- Gym finder: no capture, OSM tiles need attribution and may load outside hosts, weakest fit.
- Friends and chats row: fake seed people, and it can read as a crowd.
- "#1,187 of 4,210", top 100 boards with handles, user counts, reviews, ratings, "live" stats.
- Events (empty in the app), running, world bosses, cosmetics, drops, RPG, guilds, quests.
- Prices, trial, Premium, the saved week, the XP shop, "home-screen app" chip (test build behind an access code).

## Build notes

- Copy, never link: `photos/ranks/*.png`, `photos/streak-*.png` into `ecosystem/website/assets/`.
- New captures go into `assets/screens/` with `notes.json` and `manifest.json` entries and an eye check (black ground, Anton, amber).
- CSP: no inline scripts or handlers, no new hosts. No build step.
- Motion: transform and opacity only, one IntersectionObserver, loops paused off screen, every block has a reduced-motion path.
- Check at 390x844, 375x812, 320 wide, 1280x720 and 1440x900.
