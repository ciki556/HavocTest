# Moving the Stat Builder into HAVOC: the full guide

This is the detailed version of `PORTING.md`. Nothing here has been done to the app yet.
No SQL in this file has been run. Every SQL and code block is a sketch to adapt, not a
finished migration.

Contracts: `../contracts/assessment-result.schema.json` (the result) and
`../contracts/character-seed.schema.json` (the starting profile).
Architecture: `../docs/ARCHITECTURE.md` sections 2, 7 and 8.

## 0. The rule that never changes

The Stat Builder (System 1) only stores a person's own results and hands out one starting
profile. It never gives XP, RP, Level, rank, loot, cards, titles or guild rewards, never writes
to a board, and never reads activity, progression or ecosystem data.

## 1. Files to copy

| From `ecosystem/stat-builder/` | To the app | Global it sets | Notes |
|---|---|---|---|
| `bank.js` | `js/stat-bank.js` | `HavocStatBank` | Data only |
| `scoring-config.js` | `js/stat-config.js` | `HavocStatConfig` | Data only |
| `engine.js` | `js/stat-engine.js` | `HavocStatEngine` | Pure. Also copied to the Edge Function (step 4) |
| `results-copy.js` | `js/stat-copy.js` | `HavocStatCopy` | Sheet words |
| `results.js` | `js/stat-results.js` | `HavocStatResults` | Pure |
| `run.js` | `js/stat-run.js` | `HavocStatRun` | Uses `HavocStatEngine` from `window` in the browser |
| `adapter.js` | `js/stat-adapter.js` | `HavocStatAdapter` | Rewritten for Supabase (step 3) |
| `app/*.js` | `js/stat-builder/*.js` | `HavocSB*` | Screens. Change only the `LOGO` constant |
| `app/stat-builder.css` | `css/stat-builder.css` | | |

Do **not** copy `app/kit/`. Point the page at the app's own kit (listed in step 2).
Change the `LOGO` constant in `app/screens.js`, `app/app.js` and `app/share.js` to
`/photos/havoc-logo.png?v=1`.

## 2. Load them as classic scripts (not modules)

The app has no modules and no build step. Every Stat Builder file is already a classic script,
an IIFE that sets one frozen object on `window`. Keep it that way.

New page `html/stat-builder.html`. Copy the head of `html/ranked.html` (the shared block stamped
by `tools/stamp-shared.py`), then add, in this order, after the kit:

```html
<link rel="stylesheet" href="/css/stat-builder.css?v=1">
...
<script src="/js/motion/crack-geometry.js?v=1"></script>
<script src="/js/motion/crack.js?v=1"></script>
<script src="/js/stat-bank.js?v=1"></script>
<script src="/js/stat-config.js?v=1"></script>
<script src="/js/stat-engine.js?v=1"></script>
<script src="/js/stat-copy.js?v=1"></script>
<script src="/js/stat-results.js?v=1"></script>
<script src="/js/stat-run.js?v=1"></script>
<script src="/js/stat-adapter.js?v=1"></script>   <!-- after supabase-client.js -->
<script src="/js/stat-builder/dom.js?v=1"></script>
<script src="/js/stat-builder/radar.js?v=1"></script>
<script src="/js/stat-builder/timer.js?v=1"></script>
<script src="/js/stat-builder/question.js?v=1"></script>
<script src="/js/stat-builder/screens.js?v=1"></script>
<script src="/js/stat-builder/sheet.js?v=1"></script>
<script src="/js/stat-builder/share.js?v=1"></script>
<script src="/js/stat-builder/app.js?v=1"></script>
```

The kit the page needs (already in the app): `/css/havoc.css`, `/css/havoc-motion.css`,
`/js/havoc-icons.js`, `/js/scenes.js`, `/js/havoc-motion.js`, `/js/havoc-ui.js`.

**CSP.** The security worker puts the nonce on every `<script>` tag, so plain `<script src>`
tags pass. The Stat Builder has no inline `on…=` handlers and no inline scripts (checked), so
`script-src-attr 'none'` is fine. The share card is drawn on a canvas and saved as a `blob:`
download, which `img-src blob:` allows. Nothing is uploaded.

**Who may open it.** It is a member page, so do not add it to `PUBLIC` in `js/gate.js`.
If guests should take it later (for example from the intro), that is a gate decision.

**Dock.** Load the dock as on other pages. Hide it while a run is open: `<body data-screen>`
is `question`, `trials`, `gate` or `reveal` then.

**Caching (`sw.js`).**
- Every new file carries `?v=1`. Every later change bumps its own `?v=`.
- Bump `ASSETS` (`brotein-assets-v13` → `v14`) and `PAGES` (`brotein-pages-v11` → `v12`)
  in the same commit, or phones keep old files.
- Add `/html/stat-builder.html` to `SHELLS` if it should open offline. Saving needs the network;
  the paused run is kept on the phone, so nothing is lost offline.
- **Engine and bank must ship together.** If `stat-bank.js` changes, bump the `?v=` of the bank,
  the config, the engine and the copy together. A phone with a new bank and an old engine would
  score wrongly. The engine refuses answers whose `bankVersion` does not match, so the worst
  case is an error, not a wrong score.

## 3. The HAVOC adapter (browser)

Only the adapter changes. It must pass `HavocStatAdapter.checkShape(adapter)` (an empty list
means every function is there). Sketch, using `window.broteinSupabase`:

```js
/* js/stat-adapter.js: the HAVOC adapter. Same functions as the standalone one. */
(function (root) {
  'use strict';
  const db = root.broteinSupabase;
  const local = root.HavocStatAdapter.createStandalone({ storage: root.localStorage });
  const listeners = [];

  async function saveRun(result) {
    // Send only the raw answers. The server scores again and keeps its own copy.
    const { data, error } = await db.functions.invoke('stat-assessment-save', {
      body: { answers: result.answers && { bankVersion: result.bankVersion, items: result.answers },
              context: { ageBand: result.context.ageBand, bodyScale: result.context.bodyScale },
              assessmentId: result.assessmentId, locale: result.locale }
    });
    if (error) throw new Error('Could not save your sheet. Check your connection and try again.');
    listeners.forEach((fn) => fn({ event: 'assessment.completed', result: data.result,
                                   startingProfile: data.startingProfile }));
    return data.result;              // show the server's result, not the browser's
  }

  const adapter = Object.freeze({
    kind: 'havoc',
    getContext: local.getContext, setContext: local.setContext,        // stays on the phone
    saveProgress: local.saveProgress, loadProgress: local.loadProgress,
    clearProgress: local.clearProgress, newAssessmentId: local.newAssessmentId,
    saveRun,
    listRuns: async () => (await db.rpc('my_stat_assessments')).data || [],
    clearRuns: async () => { await db.rpc('clear_my_stat_assessments'); },
    startingProfile: async () => (await db.rpc('my_starting_profile')).data || null,
    on: (event, fn) => { if (event === 'assessment.completed') listeners.push(fn);
                         return () => listeners.splice(listeners.indexOf(fn), 1); }
  });
  root.HavocStatAdapter = Object.freeze(Object.assign({}, root.HavocStatAdapter, { app: adapter }));
})(globalThis);
```

**Two real changes in the screens:** first, `app/app.js` line 52 builds the adapter with
`Adapter.createStandalone(...)`; change it to use `Adapter.app` when it exists. Second, the standalone adapter is synchronous. The Supabase calls
return promises, so `app/app.js` must `await` `saveRun`, `listRuns`, `clearRuns` and
`startingProfile`, and show "Saving…" and a plain error with "Try again" if saving fails.
Keep the paused run until the save succeeds.

## 4. Server side (Supabase)

### 4.1 Table

```sql
-- SKETCH. Not run. Follows the app's patterns (RLS on, revoke all, security definer RPCs).
create table if not exists public.assessment_results (
    id bigint generated always as identity primary key,
    user_id uuid not null references auth.users (id) on delete cascade,
    assessment_id text not null check (char_length(assessment_id) between 8 and 64),
    bank_version text not null,
    scoring_version text not null,
    answers jsonb not null,            -- raw answers, as sent
    result jsonb not null,             -- havoc.stat-assessment/1, scored on the server
    calibration_level text not null check (calibration_level in ('ok', 'mixed', 'low')),
    completed_at timestamptz not null default now(),
    unique (user_id, assessment_id)    -- a replayed save stores once
);
create index if not exists assessment_results_user_idx on public.assessment_results (user_id, completed_at);
alter table public.assessment_results enable row level security;
revoke all privileges on table public.assessment_results from public, anon, authenticated;
-- No insert/update policy for browsers. Reads go through the RPCs below.
```

### 4.2 Save: an Edge Function plus a revoked RPC

Postgres cannot run the JavaScript engine, so scoring happens in an Edge Function
`supabase/functions/stat-assessment-save/`. The engine files work in Deno unchanged:
they fall back to `globalThis` when `module` is missing.

```ts
// supabase/functions/stat-assessment-save/index.ts  (SKETCH)
import { createClient } from 'npm:@supabase/supabase-js@2';
import '../_shared/stat/stat-bank.js';      // same files as js/, copied by the release step
import '../_shared/stat/stat-config.js';
import '../_shared/stat/stat-engine.js';
const { HavocStatBank: BANK, HavocStatConfig: CONFIG, HavocStatEngine: ENGINE } = globalThis as any;

Deno.serve(async (req) => {
  const jwt = req.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: { user } } = await admin.auth.getUser(jwt);
  if (!user) return new Response('Sign in first.', { status: 401 });

  const body = await req.json().catch(() => null);
  const problems = body ? ENGINE.validate(BANK, body.answers) : ['No answers.'];
  if (problems.length) return Response.json({ error: problems }, { status: 400 });

  const result = ENGINE.score(BANK, CONFIG, body.answers, body.context,
    { assessmentId: String(body.assessmentId), completedAt: new Date().toISOString(), locale: body.locale });
  const { data, error } = await admin.rpc('stat_assessment_store', { p_user: user.id, p_answers: body.answers, p_result: result });
  if (error) { console.error('stat_assessment_store', error); return new Response('Could not save.', { status: 500 }); }
  return Response.json(data);   // { result, startingProfile }
});
```

Notes:
- `ENGINE.validate(bank, answers)` returns the ids of items that are still open (empty when
  every screen has an answer). `ENGINE.score` also throws if `answers.bankVersion` is not the
  bank's version; catch that and answer 409 "Update the app".
- The server's `completedAt` is used, not the phone's.
- Add a rate limit (for example 5 saves a day per user) inside `stat_assessment_store`.

```sql
-- SKETCH. Not run.
create or replace function public.stat_assessment_store(p_user uuid, p_answers jsonb, p_result jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare seed jsonb;
begin
  if (select count(*) from public.assessment_results
      where user_id = p_user and completed_at > now() - interval '1 day') >= 5 then
    raise exception 'Too many saves today. Try again tomorrow.';
  end if;
  insert into public.assessment_results (user_id, assessment_id, bank_version, scoring_version,
         answers, result, calibration_level)
  values (p_user, p_result->>'assessmentId', p_result->>'bankVersion', p_result->>'scoringVersion',
          p_answers, p_result, p_result->'calibration'->>'level')
  on conflict (user_id, assessment_id) do nothing;

  seed := public.starting_profile_for(p_user);
  -- The event. Progression reads this outbox; the Stat Builder never calls Progression.
  insert into public.engine_events (user_id, event, ref, payload)
  values (p_user, 'assessment.completed', p_result->>'assessmentId',
          jsonb_build_object('assessmentId', p_result->>'assessmentId', 'startingProfile', seed))
  on conflict (user_id, event, ref) do nothing;
  return jsonb_build_object('result', p_result, 'startingProfile', seed);
end $$;
revoke execute on function public.stat_assessment_store(uuid, jsonb, jsonb) from public, anon, authenticated;
```

`engine_events` is a small append-only outbox (`user_id, event, ref, payload, created_at`,
unique `user_id, event, ref`, revoked from browsers). It is the one place the Stat Builder
"speaks". It only says that a run was saved and which starting profile is current.

### 4.3 Read RPCs

- `my_stat_assessments()`: the signed-in user's `result` rows, newest first, at most 24.
- `clear_my_stat_assessments()`: deletes the user's own rows. The screen asks first.
  Decide with Progression what clearing means after a baseline is frozen. Suggested:
  clearing history never unfreezes the baseline.
- `starting_profile_for(user)` (revoked) and `my_starting_profile()` (granted to
  `authenticated`): build `havoc.starting-profile/1` from the **first** saved run whose
  `calibration_level` is not `low`, the same rule as `adapter.js`. Fields: `schema`,
  `assessmentId`, `createdAt`, `bankVersion`, `scoringVersion`, `calibrated`, `selfReported`,
  and `stats { KEY: { score, confidence } }`. Nothing else (the schema blocks extra fields).

## 5. How Progression uses the starting profile

- Progression reads `assessment.completed` from `engine_events`, or calls
  `starting_profile_for(user)` itself. It never reads `assessment_results` or answers.
- The first time it sees a seed, it writes `character_baselines` once
  (`on conflict (user_id) do nothing`). That frozen baseline is where growth starts.
- A stat with `score: null` starts at 35 and shows `?` (rule in
  `prototypes/rpg/js/progression/config/progression-rules.js`, `unratedStart`).
- A later non-`low` run may fill a `?` stat once. It never changes a rated stat.
- Later runs show on the sheet as the blue outline only. They never move Level, RP or rank.
- The mockup of this is `prototypes/rpg/js/seed/starting-profile.js` and
  `prototypes/rpg/js/progression/`.

## 6. Versions and changes

- `bank.version` (now `1.1.0`): bump on any change to a question's words, options or points.
- `config.version` (now `1.1.0`): bump on any change to a scoring number.
- Every stored result keeps both versions. Old results stay readable forever and are never
  re-scored in place.
- A paused run from another bank version is dropped, not moved over. The screens already do this.
- If a later bank changes the meaning of a stat, keep the stat key and say so in the version
  notes. Removing or renaming a key, or a field in the result, needs `havoc.stat-assessment/2`,
  and readers must accept `/1` and `/2` for a while.
- After any change: run `node ecosystem/stat-builder/tools/make-fixtures.mjs`, read the diff,
  run the tests, then copy the new files to both `js/` and the Edge Function in one release.
- Deploy order: Edge Function first (it accepts the new bank), then the page files with new
  `?v=`. During the switch, the function should accept the previous bank version too, or saves
  from phones with the old page fail with "update the app".

## 7. Languages (en, es, fr, de)

- The bank text is English today (`bank.locale: 'en'`). The result records `locale`.
- Keep ids and points in `bank.js`. Put translations in `js/i18n.js` under keys built from ids:
  `stat.<itemId>.prompt`, `stat.<itemId>.help`, `stat.<itemId>.opt.<optionId>`, and
  `stat.copy.<key>` for sheet words. The screens look up the key and fall back to English.
- A translation change does not change scoring, so it does not bump `bank.version`. An English
  wording change does, as today.
- Puzzles and units need care: the run question already shows km and miles; the lift helper
  takes kg or lb. Check that translated puzzles keep one correct answer.
- Translate only after the pilot settles the English (council: postponed).

## 8. Testing checklist

Before merging the port:

- [ ] `node --test ecosystem/stat-builder/tests/` passes (72 today).
- [ ] The copied `js/stat-*.js` files are byte-identical to `ecosystem/stat-builder/` (except the
      adapter). Check with `shasum`.
- [ ] Edge Function: the ten fixtures in `tests/fixtures/` give the same `stats`, `class` and
      `profile` as `tests/fixtures/expected/` (only `completedAt` differs).
- [ ] Edge Function refuses: no sign-in (401), a wrong bank version, a missing answer, a sixth
      save in a day.
- [ ] RLS: a user cannot read another user's rows, cannot insert directly, cannot call
      `stat_assessment_store`.
- [ ] Saving the same `assessmentId` twice stores one row and one event.
- [ ] `my_starting_profile()` passes `contracts/character-seed.schema.json`
      (`node ecosystem/contracts/tools/validate.mjs`).
- [ ] The stored result passes `contracts/assessment-result.schema.json`.
- [ ] No XP, Level, RP, rank, card or reward changes after a save (compare `profiles`,
      `ranked_*` before and after).
- [ ] Page: no console or CSP errors at 390, 375, 320 and 1440 wide. Run the three check scripts
      in `tools/` against the app page (change their URL).
- [ ] No counter, bar, percentage or "left" hint anywhere, including the title and aria labels.
- [ ] Offline: a paused run survives; saving shows a plain error and keeps the answers.
- [ ] `sw.js` cache names bumped; a phone with the old version gets the new files.
- [ ] es, fr and de fall back to English with no blank strings.
