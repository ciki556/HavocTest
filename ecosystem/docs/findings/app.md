# Findings: the HAVOC app as it is today (2026-12-14)

Read from branch `havoc-ecosystem` (built on `havoc-floodlight`, commits 22f78d2..427d0c5).
Sources: `zz-havoc-build/PLAN.md`, `zz-havoc-build/HANDOFF.md`, and the code itself.
Nothing here was changed. File paths are relative to the repo root.

## 1. Architecture

- **Vanilla PWA.** Plain HTML pages, classic `<script>` files (IIFEs that put one object on
  `window`), plain CSS. No framework, no bundler, no npm. `tools/build-site.js` only copies and
  flattens files into `dist/` for Cloudflare Pages; it already skips `ecosystem/`
  (`SKIP` set, line 14).
- **Backend: Supabase** (Postgres + Auth + Storage + Realtime + Edge Functions).
  Client: supabase-js 2.117.2 from jsDelivr, set up in `js/supabase-client.js`
  (`window.broteinSupabase`, publishable anon key, `window.BroteinPremium` with prices
  7.99 / 59.99). One big idempotent `supabase/schema.sql` (9,421 lines) plus per-feature
  `*-migration.sql` files. Edge functions: `checkout`, `stripe-webhook`, `send-reminders`,
  `expire-progress-stories` (`supabase/functions/`).
- **Hosting:** Cloudflare Pages behind `security-headers-worker.js` (`wrangler.toml`).
- **Pages:** `index.html` (the intro: code, plan questions, 7-day trial, save account),
  `404.html`, and 32 pages in `html/`: home, workout, plan, my-plans, workout-builder,
  exercises, calendar, ranked, duels, achievements, dashboard (own profile), profile
  (someone else's), social (chats), friends, food-plan, gym-finder, calculators, toolbox,
  shop, payment, upgrade, pricing, referrals, settings, login, admin, offline, contact,
  collaborations, credits, privacy, tos. `html/zz-violet-*.html` are fake-data harness copies.
- **How a page loads** (PLAN.md 1.1, and `html/home.html` head): `appearance.js`,
  `page-transition.js`, `i18n.js` (en/es/fr/de, 8,643 lines), `gate.js` (who may see what,
  redirects before paint), then the HAVOC kit: `havoc-motion.js`, `startup.js`,
  `havoc-icons.js`, `scenes.js`, `havoc-ui.js`, `havoc-dock.js`, `avatars.js`, `icons.js`,
  then supabase-js, `supabase-client.js`, and the page's own scripts. The shared head block
  is stamped into every page by `tools/stamp-shared.py`.
- **Design tokens** (`css/havoc.css`, v5): black ground `--hv-bg #000`, surfaces `#16171B` /
  `#202127`, text `#F3F1EC`, muted `#B4B6BC`; **you = amber** `--you #FFB547` (+ soft, hot,
  ink, deep variants); **rival = blue** `--them #6E8BFF` (+ variants); `--danger #FF4D5E`,
  `--success #3DDC97`; `--display` Anton, `--body` Hanken Grotesk (from Google Fonts);
  spacing `--s1..--s6` (4 to 64px), `--pad 20px`, `--frame 430px` phone column.
  Dark only; light mode and accents show "coming soon". Page CSS: `css/havoc-*.css`.
  Older layers still loaded: `css/brotein.css`, `css/violet.css` (dead styles, harmless).
  Reference look: `zz-havoc/concept-11/` (Floodlight II: `style.css`, `floodlight2.css`,
  `scenes.js`, `icons.js`, `startup/`, `motion/`, `pages/`).
- **Motion API** (`js/havoc-motion.js`, `css/havoc-motion.css`): frozen `window.HM` with
  `enabled, set, onChange, countUp, stagger, spring, onVisible, register, play, replay,
  list, get`. `HM.play('micro', document, {kind:'wire'})` wires press, switch, chip, toast,
  sheet (drag to dismiss) and skeleton beams. Modules in `js/motion/`: `crack.js`,
  `crack-geometry.js`, `rank-up.js`, `rp-countup.js`, `set-tick.js`, `streak-ignite.js`,
  `duel-bars.js`, `achievement-unlock.js`. `window.HavocCrack = {play, load}` (line 1362)
  is the crack used on PBs, rank ups and duel wins. Reduced motion is respected.
- **UI kit** `window.HavocUI` (`js/havoc-ui.js`): `$, $$, t, esc, fmt, date, icon, avatar,
  rank, scene, paintScenes, weekRow, filmstrip, toast, openSheet, closeSheet, confirm,
  once, reduced`. Also `window.HK` alias for the motion modules.
- **Scenes** `window.FL_SCENE(opts)` (`js/scenes.js`): SVG floodlight "photography"
  (lamp, haze, floor pool, gym props) plus drifting dust.
- **Icons:** `window.FL_ICON(name, cls)` returns inline 24x24 filled SVG
  (`js/havoc-icons.js`, `FL_ICON_NAMES`). Phosphor web font (jsDelivr) remains for old markup;
  `js/icons.js` is the older two-tone set.
- **Dock:** `window.HavocDock` (`js/havoc-dock.js`), floating pill that fans places up.
  `js/rail.js` (`BroteinNav`) still decides links like Premium, Admin, Log out.
- **Startup:** `window.HavocStartup` (`js/startup.js`): long reveal on first launch
  (`brotein_startup_seen`), short flash later, tap to skip.
- **Brand assets:** `photos/havoc-logo.png`, `havoc-icon-*.png`, `havoc-share.png`,
  rank badges `photos/ranks/<rank>.png` + `-sm`, streak flames `photos/streak-*.png`
  (ember, flame, blaze, inferno, eternal). Internal names stay `brotein_*` (keys, tables, domain).

## 2. Features that exist today

- **Home B** (`html/home.html`, `js/home.js`, `js/tasks.js`): top bar with rank pill, RP,
  bell and face; today's lit hero (session name at poster size, goal from last time, one amber
  Start, exercise list; rest day and done states); streak reel (10-day chain); duel card;
  Events section; friends who trained.
- **Workouts** (`js/workout.js`, 2,050 lines): weight x reps per set, pre-filled from last time,
  each tick saved to `set_logs`; Finish marks the day in `calendar_logs` and shows RP.
- **Plans:** questionnaire (`js/plan-questions.js`, `questionnaire.js`) into
  `js/plan-engine.js` (79 exercises, weekly plan from answers); stored in `workout_plans`
  (one per user). **Builder** (`js/workout-builder.js`, 1,246 lines) saves custom days in
  `answers.custom` through the same `planToRow`. `my-plans.html`, `plan.html`, swaps
  (`exercise_swaps` column), plan copy from a friend (`friend_workout_plan`).
- **Exercise library** (`js/exercise-library.js`, `exercises.js`; data
  `data/exercise-index.json`, `exercise-steps-*.json`): search, form sheet with start/end
  photos and steps, picker.
- **Calendar** (`calendar.html`): done days, weigh-ins (20 to 400 kg), moving a missed session
  (`calendar_reschedules`, last 2 weeks to next month), training layout history
  (`training_layouts`, `training_day_changes` with a monthly limit).
- **Streak + savers** (`js/streak.js`): all counting is `streak_for()` on the server. Five flame
  stages. Savers: free ones every ten sessions plus older bought ones. Holidays
  (7/10/30 days). Grid on profiles, chain on Home.
- **Ranked** (`html/ranked.html`, `js/ranked.js`, `js/ranks.js`): yearly ISO seasons
  (Preseason first), RP, ladder Bronze, Silver, Gold, Platinum, Emerald, Diamond, Master,
  Grandmaster, Universal, plus Olympian (a place: best 100 Universals) and Unranked/locked.
  Top 100 board. Placement after 3 workouts in a season, by strength of big lifts over
  8 weeks, Bronze to Platinum at most. Ranked opens 7 days after account creation.
- **Duels** (`html/duels.html`, `js/duels.js`): one Monday-to-Sunday week vs one friend;
  points for beating your own recent average (window 4 weeks, jump cap 10%, typo over 100%),
  scaled by a pace bar from strength, age, sex and bodyweight. Challenge, respond, cancel,
  finish, push reminders. RP only if both sides finish (2+ workouts).
- **Events** (`js/events.js`): renderer exists with kinds, dates, links and pictures, but
  `load()` returns nothing yet ("nothing is on yet").
- **Achievements** (`js/xp-system.js` catalogue, `achievements.html`): badges only, pay no
  points since 10/11/2026. Stored in `profiles.achievements` (jsonb), granted by
  `award_achievement` / `claim_achievements` RPCs.
- **XP (legacy):** `profiles.xp`, `level`, `xp_spent`; `xp_day_awards`, `xp_week_awards`,
  `xp_goals_built`; `apply_xp`, `xp_level_for`. RP replaced XP for ranks; XP still backs
  referrals and the old shop rows.
- **Daily tasks** (`daily_tasks`, `daily_task_awards`, `daily_task_list`, `set_daily_task`):
  sleep, water and similar; earn nothing for rank.
- **Social:** feed (`js/social-feed.js`, `posts`, likes, replies, reports), progress stories
  (24h, `progress_stories`, views, likes), chats (`messages`, reactions, replies, presence,
  `chat_reports`), friends (`friendships`, requests, search), notifications
  (`my_notifications`), web push (`push-migration.sql`, `send-reminders`). Giphy in chat.
- **Food plan** (`js/food-plan-engine.js` 1,895 lines, `food-plan-builder.js`,
  `food-plan-menu.js`, `food-cook.js`, `food-questions.js`): questionnaire (allergies, diet,
  cook time), deterministic week of meals, cook mode; recipes in `data/recipe-*.json`;
  stored in `food_plans`; meals ticked in `calendar_logs.meals_done`.
- **Gym finder** (`js/gym-finder*.js`): Nominatim search, Leaflet 1.9.4 (cdnjs) with OSM
  tiles and a drawn-map fallback; favourites, ratings, reviews, review likes and replies.
- **Calculators** (`calculators.html`): eating for a goal, BMI, your numbers. Client only.
- **Shop + saved week** (`js/shop.js`): sells one thing now, a saved week ($3.99, one per
  calendar month) via Stripe Checkout (`checkout` edge function, `payments`,
  `stripe_events`, `saved_week_*` RPCs). Switched off until Stripe is set up. Older XP shop
  (`shop_prices`: saver 50 XP, holidays 100/130/300) remains in SQL.
- **Referrals** (`js/referrals.js`): one code per member, 30-friend Premium reward
  (`referral_codes`, `referral_redemptions`, `referral_premium_rewards`), gated on being placed
  in Ranked (`ranked_is_placed`).
- **Own profile / dashboard** (`js/dashboard.js`): face, name, rank, streak card, training
  calendar, three trends vs your plan, nearest achievement, rows (edit, shop, invite).
  **Public profile** (`js/profile-page.js`): one `public_profile()` call, cut by friendship
  (records only if `show_records`). Custom avatars with reporting and admin moderation.
- **Settings** (`js/settings.js`): save an intro account, details, body stats, subscription
  and trial, language, delete account. **Admin** console (`admin.html`) with audit log.
- **Premium:** subscription shown at $7.99/month or $59.99/year, 7-day trial
  (`start_premium_trial`); no live billing. `has_premium()` checks expiry server side.

## 3. How stats, progression and habits are stored

Every table has RLS on. The browser writes only its own rows and only allowed columns;
points, ranks and streaks are worked out on the server.

- **Profile stats:** `profiles` columns `weight, weight_unit, height, age, gender, username,
  bio, avatar_url, favorite_gym_id, show_records, utc_offset_minutes, xp, level,
  achievements, xp_spent, package, premium_expires_at, trial_started_at` (schema.sql 5-3852).
- **Training log:** `calendar_logs` (a day: workout_done, weight, meals_done, xp_awarded),
  `set_logs` (each set: exercise, kg, reps, date), `workout_plans`, `training_layouts`.
- **Records:** `records_for()`, `my_records()` derive best lifts from `set_logs`.
- **Streak:** `streak_for(user, today)` (schema.sql 3893) recomputes from logs, layouts,
  moves, savers and holidays every time; `my_streak()` also stores the UTC offset;
  `friend_streaks()`. Nothing about the streak is stored as a counter.
- **Ranked** (schema.sql 7085-8470, `ranked-migration.sql`, `ranked-part2-migration.sql`):
  `ranked_rules()` holds every number in one JSON (ladder lines 0/400/900/1800/2450/3000/
  3350/3750/4000; skip cost 8, or 16 from Diamond; 8 RP a workout day with sets, 1 when only
  ticked; 20 RP a kept week of 2 training days; idle week counts as 3 skips; lock 7 days;
  placement 3 workouts; top 100). `ranked_walk()` replays the season from logs so the same
  logs always give the same RP. Tables: `ranked_config`, `ranked_members` (cached answer for
  the board), `ranked_awards` (unique `user_id, source, ref`, RP capped at 1000 each, for
  duels and later runs/events), `ranked_hidden`, `ranked_starts`, `ranked_placements`.
  Read through `my_rank()`, `ranked_leaderboard()`, `rank_badges()`, `ranked_season_info()`.
  `ranked_award()` is revoked from browsers: only server functions call it.
- **Duels** (schema.sql 5477-7057, `duels-migration.sql`): `duel_rules()` JSON;
  `duels, duel_slots, duel_sides, duel_awards, duel_players, duel_pushes`;
  `duel_week_score()` (e1RM = kg x (1 + reps/30), second-best set, jump and typo caps),
  `duel_bar()` pace bar, `duel_settle()`, `ranked_duel_award()`; limit 10 challenges a day.
- **Anti-cheat already in place** (triggers in schema.sql around 4368-4520, 5628-5793):
  `guard_calendar_log`: a workout can only be ticked or unticked on the day (+-1 day);
  the client cannot set `xp_awarded`; a logged day cannot move date; weigh-in 20 to 400 kg;
  meals only on the day (-2 for time zones). `guard_set_log`: sets only on the day, cannot
  move date; `guard_set_log_delete` (sets removed only on the day) and `guard_set_log_count`
  (at most 300 sets a day).
  `guard_calendar_reschedule`: last 2 weeks to 1 month ahead. `guard_workout_plan`,
  `guard_food_plan` check plan rows. Duels drop "typo" jumps and cap newcomer jumps.
  Dates use the server's UTC clock plus `caller_today()` / `member_today()`.
  Awards use unique keys so a replay pays once. Never-skip rules: daily tasks,
  full weeks and achievements never count for rank.

## 4. Reusable pieces for the ecosystem

- Tokens and kit: `css/havoc.css` (+ `havoc-motion.css`), `HavocUI`, `FL_ICON`, `FL_SCENE`,
  `HM` + `js/motion/*` (count-up, crack, rank-up, streak ignite, duel bars) can be loaded by a
  plain page with `<script src>`; they need no Supabase.
- Rank names and badges: `js/ranks.js` (`BroteinRanks.KEYS, name, badgeUrl, badgeHtml`) and
  `photos/ranks/`. Streak flames: `photos/streak-*.png`.
- The Floodlight II mockup pages in `zz-havoc/concept-11/pages/` and the fake-data harness
  `html/zz-violet-*.html` (e.g. `?duel=won`) for screenshots of real screens.
- Server patterns worth copying for new stats: a `*_rules()` JSON of every number, a
  replay function that derives the answer from raw logs, a revoked `*_award()` with a unique
  source+ref key, and guard triggers on log tables.
- `js/events.js` is a ready, validated renderer waiting for a data source (good home for
  quests or season events).
- `js/i18n.js` for en/es/fr/de strings; `js/toast.js`, `js/screen-lock.js`.

## 5. Technical limits

- **CSP** (`security-headers-worker.js`): `default-src 'self'`; scripts need the per-request
  nonce (`'nonce-…' 'strict-dynamic' 'self' https:`), `script-src-attr 'none'` (no inline
  `onclick`), `object-src 'none'`, styles `'self' 'unsafe-inline' https:`, images
  `'self' data: blob: https:`, fonts `'self' data: https:`, connect `'self' https: wss:`,
  frames only `challenges.cloudflare.com` (Turnstile), workers `'self' blob:`.
  X-Frame-Options DENY. Geolocation self only; camera and mic off. The worker also hides
  `supabase/`, `tools/`, `.sql/.py/.sh` files and serves `/models/` from an R2 bucket.
  The worker's HTMLRewriter puts the nonce on every `<script>` tag, so an inline import map
  and a three.js module from jsDelivr would pass (`https:` + nonce + `'strict-dynamic'`).
  Inline event handlers would not.
- **No build step:** classic scripts on `window`, no modules in the app today; `dist/` is a copy.
- **Service worker** (`sw.js`): caches `brotein-assets-v13` and `brotein-pages-v11`, offline
  page `/html/offline`, shells for main pages, CDN hosts cached (Google Fonts, jsDelivr,
  cdnjs). Any changed file must get a new `?v=` and the cache names must be bumped, or phones
  keep old files. `?v=` files get a one-year immutable cache header from the worker.
- **Fonts** load from Google Fonts; the privacy page does not mention it yet (HANDOFF.md).
- **Not done** (HANDOFF.md): rival light and "challenge to a duel" on profiles, Home duel
  ticker, legal body text and some admin lines still English in es/fr/de,
  `workout-builder.js` could be split, workout head never sticks.
- **SQL not run yet** for duels, ranked parts 1-3, saved week (memory notes). The live
  database may not match `schema.sql`.
- The client file holds a publishable Supabase key and a Giphy key (both meant for browsers).
- `js/shop.js` already names a support address (`SUPPORT`); new docs must not invent another.
