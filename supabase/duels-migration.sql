-- ==========================================================================
-- Duels: one week, Monday to Sunday, against one friend
-- ==========================================================================
-- Run once in the Supabase SQL editor, after schema.sql and the migrations it
-- builds on (streaks, profile, notifications, push). Safe to run again.
-- Also in schema.sql (the Duels section at the end).
--
-- A duel is a challenge a friend accepted, always for the next Monday-to-
-- Sunday week, one a week each. Each side scores on its own logs: the 3 lifts
-- that beat their 4-week average by the most, each gain divided by the side's
-- bar (the gain worth 100 points: smaller for members who are stronger for
-- their size). duel_rules() holds every number.
--
-- Nothing is scored in the browser. The bar is fixed from what was logged
-- before Monday 00:00 UTC. Every set dated Monday to Sunday counts. The week
-- locks when the set_logs trigger stops taking Sunday-dated sets (log_date >=
-- today - 1, so Tuesday 00:00 UTC); the result is worked out once, on the
-- first read after that, and award_duel_result() pays it once. A set can be
-- removed on the day only, so nothing a duel reads can change after the lock.
-- "The day" is the server's UTC date, whatever time zone a request asks for.
-- award_duel_result() pays rank points through ranked_duel_award()
-- (ranked-migration.sql, run in the same sitting, before any duel settles).
-- ==========================================================================

-- ---- 1. The rules -----------------------------------------------------------
-- Besides the scoring numbers: typo, a newcomer's gain over this % is a typo
-- (an extra digit, pounds in the kg box) and scores 0 instead of counting as
-- the jump %; kg_min, a weight under 1 g counts as no weight (so every weight
-- read fits a float8); cron_seconds, how long one due_duel_pushes() call may
-- spend fixing bars and settling.
create or replace function public.duel_rules()
returns jsonb
language sql
immutable
set search_path = ''
as $$
    select '{
        "window_weeks": 4, "jump": 10, "typo": 100, "counted": 3, "min_workouts": 2,
        "bar_top": 4.5, "bar_power": 1.4, "level_cap": 2, "strength_weeks": 8,
        "level_max": 2.6, "time_weeks": 26, "women": 0.62, "bar_step": 0.1,
        "age_from": 40, "age_decline": 0.008, "ref_bw": 75, "allometric": 0.67,
        "bw_default_men": 100, "bw_default_women": 85, "lb": 2.20462,
        "bw_min": 30, "bw_max": 300, "age_max": 120, "kg_min": 0.001,
        "lock_days": 8,
        "challenges_a_day": 10, "cron_seconds": 10
    }'::jsonb;
$$;

-- What a logged exercise is for duels:
--   loaded    kg x (1 + reps / 30)
--   reps      bodyweight moves: (bodyweight + added kg) x (1 + reps / 30)
--   assisted  assisted machines: (bodyweight - counterweight) x (1 + reps / 30)
--   off       never scores: isolation lifts, core work, timed holds, hangs,
--             carries and walks, cardio, jumps and stretches
--   auto      a name the app does not know: loaded when a weight is logged, else reps
-- The plan engine's 79 exercises (js/plan-engine.js) by name, then words from
-- the names in the exercise library (swaps): holds and cardio, then isolation
-- and core words (before "assisted": an assisted knee raise is still a raise).
create or replace function public.duel_kind(p_exercise text)
returns text
language sql
immutable
set search_path = ''
as $$
    with n as (select lower(btrim(coalesce(p_exercise, ''))) as v)
    select case
        when v in ('back squat', 'front squat', 'goblet squat', 'hack squat', 'leg press', 'romanian deadlift',
                   'dumbbell romanian deadlift', 'hip thrust', 'dumbbell hip thrust', 'cable pull-through', 'walking lunge',
                   'bulgarian split squat', 'step-up', 'barbell bench press', 'dumbbell bench press', 'incline dumbbell press',
                   'incline barbell press', 'machine chest press', 'dumbbell floor press', 'standing overhead press',
                   'seated dumbbell shoulder press', 'machine shoulder press', 'landmine press', 'lat pulldown', 'barbell row',
                   'one-arm dumbbell row', 'chest-supported row', 'seated cable row', 'close-grip bench press',
                   'deadlift', 'barbell deadlift', 'squat', 'barbell squat', 'barbell back squat', 'barbell front squat',
                   'barbell romanian deadlift', 'bench press', 'overhead press', 'barbell overhead press', 'military press',
                   'bent over row', 'barbell bent over row')
            then 'loaded'
        when v in ('box squat', 'bodyweight squat', 'glute bridge', 'back extension', 'reverse lunge', 'push-up',
                   'band chest press', 'pike push-up', 'band overhead press', 'pull-up', 'band lat pulldown', 'inverted row',
                   'band row', 'chin-up', 'bench dip', 'pull up', 'pullup', 'push up', 'pushup', 'chin up', 'chinup', 'dip', 'dips',
                   'chest dip')
            then 'reps'
        when v in ('assisted pull-up', 'assisted chin-up', 'assisted dip')
            then 'assisted'
        when v in ('leg extension', 'sissy squat', 'lying leg curl', 'nordic curl', 'band leg curl', 'cable lateral raise',
                   'dumbbell lateral raise', 'band lateral raise', 'face pull', 'rear-delt dumbbell fly', 'band pull-apart',
                   'cable fly', 'dumbbell fly', 'band fly', 'barbell curl', 'dumbbell curl', 'hammer curl', 'cable curl',
                   'incline dumbbell curl', 'band curl', 'band hammer curl', 'rope triceps pressdown',
                   'overhead dumbbell extension', 'dumbbell skull crusher', 'band pressdown', 'band triceps kickback',
                   'standing calf raise', 'dumbbell calf raise', 'bodyweight calf raise', 'plank', 'dead bug',
                   'hanging knee raise', 'cable crunch', 'farmer carry')
            then 'off'
        -- holds, hangs, carries, walks, cardio, jumps and stretches (every name the
        -- plan engine times in seconds: its reps are seconds, never reps)
        when v ~ '(plank|\mholds?\M|bar hang|carries|\mwalks?\M|isometric|carry|farmer|wall sit|dead hang|l-sit|hollow|bird dog|dead bug|stretch|\mpose\M|toe touch|pelvic tilt|inchworm|\mcircles?\M|balance board|treadmill|\mbike\M|cycling|elliptical|cross trainer|rowing|ergometer|\mrun|jog|sprint|\mjump|\mhops?\M|skater|mountain climber|high knee|burpee|battling rope|\mcrawl\M|boxing|skierg|stair|stepmill)'
            then 'off'
        -- assisted pull-ups, chin-ups and dips; other pull-ups, chin-ups, dips, push-ups,
        -- muscle-ups and inverted rows are bodyweight moves (a vest or a belt adds kilos)
        when v ~ '\massisted\M' and v ~ '(pull-? ?ups?\M|chin-? ?ups?\M|\mdips?\M)'
            then 'assisted'
        when v ~ '(pull-? ?ups?\M|chin-? ?ups?\M|\mdips?\M|push-? ?ups?\M|muscle-? ?ups?\M|inverted row)'
            then 'reps'
        -- rows, pulldowns and back extensions, whatever else the name says
        when v ~ '(\mrow\M|pulldown|back extension|hyper ?extension)'
            then 'auto'
        -- isolation and core work
        when v ~ '(curl|raise|\mfly\M|\mflyes?\M|cross-?overs?\M|pec deck|extension|press-?down|push-?down|kickback|skull|french press|tate press|shrug|crunch|calf|calves|wrist|gripper|hand squeeze|pronation|supination|rotations?\M|pullover|pull-apart|face pull|sit[- ]?ups?\M|toes[- ]to[- ]bar|twist|side bend|side bent|roll-?out|rollerout|v-up|v-sit|pallof|windmill|heel touch|elbow[- ]to[- ]knee|flutter kick|planche|maltese|\mflag\M|hanging pike|adduct|abduct)'
            then 'off'
        when v ~ '\massisted\M'
            then 'assisted'
        else 'auto'
    end
    from n;
$$;

-- The 8 big lifts the strength level reads, by name: the lift's key, or null.
create or replace function public.duel_big(p_exercise text)
returns text
language sql
immutable
set search_path = ''
as $$
    select case lower(btrim(coalesce(p_exercise, '')))
        when 'back squat' then 'back squat' when 'squat' then 'back squat' when 'barbell squat' then 'back squat'
        when 'barbell back squat' then 'back squat'
        when 'front squat' then 'front squat' when 'barbell front squat' then 'front squat'
        when 'deadlift' then 'deadlift' when 'barbell deadlift' then 'deadlift'
        when 'romanian deadlift' then 'romanian deadlift' when 'barbell romanian deadlift' then 'romanian deadlift'
        when 'barbell bench press' then 'bench press' when 'bench press' then 'bench press'
        when 'standing overhead press' then 'overhead press' when 'overhead press' then 'overhead press'
        when 'barbell overhead press' then 'overhead press' when 'military press' then 'overhead press'
        when 'barbell row' then 'barbell row' when 'bent over row' then 'barbell row' when 'barbell bent over row' then 'barbell row'
        when 'pull-up' then 'pull-up' when 'pull up' then 'pull-up' when 'pullup' then 'pull-up'
    end;
$$;

-- Untrained e1RM per kg of 75 x (bodyweight / 75) ^ 0.67, men.
create or replace function public.duel_standard(p_big text)
returns numeric
language sql
immutable
set search_path = ''
as $$
    select case p_big
        when 'back squat' then 0.85 when 'front squat' then 0.70 when 'deadlift' then 1.05
        when 'romanian deadlift' then 0.85 when 'bench press' then 0.70 when 'overhead press' then 0.45
        when 'barbell row' then 0.60 when 'pull-up' then 1.00
    end;
$$;

-- The duel value of one set, or null when it does not count, as 30 x e1RM:
-- kg x (30 + reps) needs no division, so two sets compare exactly (a gain of
-- exactly 10 % is not over 10 %). Only ratios of values are used for points.
create or replace function public.duel_set_value(p_kind text, p_weight numeric, p_reps integer, p_bw numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
    select case
        when p_reps is null or p_reps < 1 then null
        when p_kind = 'loaded' then case when p_weight > 0 then p_weight * (30 + p_reps) end
        when p_kind = 'reps' then (p_bw + coalesce(p_weight, 0)) * (30 + p_reps)
        when p_kind = 'assisted' then greatest(p_bw / 10, p_bw - coalesce(p_weight, 0)) * (30 + p_reps)
        when p_kind = 'auto' then (case when p_weight > 0 then p_weight else p_bw end) * (30 + p_reps)
    end;
$$;

revoke execute on function public.duel_rules() from public, anon;
revoke execute on function public.duel_kind(text) from public, anon;
revoke execute on function public.duel_big(text) from public, anon;
revoke execute on function public.duel_standard(text) from public, anon;
revoke execute on function public.duel_set_value(text, numeric, integer, numeric) from public, anon;


-- ---- 2. Sets: no rewriting old days --------------------------------------------
-- A set can be removed on the day only (the page only ever removes today's),
-- so nobody can lower the average a duel compares against by deleting old sets.
-- Same window as guard_set_log: the server's date, give or take a day.
-- The date is UTC whatever time zone the request sets (PostgREST takes one
-- from a "Prefer: timezone" header), so the week's lock at Tuesday 00:00 UTC
-- cannot be moved by asking for a time zone 12 hours behind.
create or replace function public.guard_set_log_delete()
returns trigger
language plpgsql
set search_path = ''
set timezone = 'UTC'
as $$
begin
    if current_user in ('authenticated', 'anon')
       and (old.log_date < current_date - 1 or old.log_date > current_date + 1) then
        raise exception 'Sets can only be removed on the day';
    end if;
    return old;
end;
$$;

drop trigger if exists guard_set_log_delete on public.set_logs;
create trigger guard_set_log_delete
    before delete on public.set_logs
    for each row execute function public.guard_set_log_delete();

-- guard_set_log (streaks-migration.sql) checks inserts and updates against
-- current_date the same way: pin it to UTC too. streaks-migration.sql and
-- schema.sql now make it pinned; this covers a database they made before.
alter function public.guard_set_log() set timezone = 'UTC';

-- At most 300 sets a day for each member: a long session is under 60. Every
-- duel read goes over a member's sets of nine weeks, so without a cap one
-- player's flood of rows would slow every read of the other player's duel.
-- Ticking a set again (the page saves with an upsert, which arrives here as
-- an insert) is not a new set.
create or replace function public.guard_set_log_count()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
    sets_a_day constant integer := 300;
begin
    if current_user in ('authenticated', 'anon')
       and (select count(*)
              from (select 1 from public.set_logs s
                     where s.user_id = new.user_id and s.log_date = new.log_date
                       and (s.exercise, s.set_number) is distinct from (new.exercise, new.set_number)
                     limit sets_a_day) x) >= sets_a_day then
        raise exception 'Too many sets for one day';
    end if;
    return new;
end;
$$;

drop trigger if exists guard_set_log_count on public.set_logs;
create trigger guard_set_log_count
    before insert on public.set_logs
    for each row execute function public.guard_set_log_count();


-- ---- 3. Tables ---------------------------------------------------------------
-- A challenge, and the duel once it is accepted.
--   pending    sent, not answered          declined   "Not now"
--   accepted   on (next week, live, or     cancelled  the sender took it back
--              waiting for the lock)       expired    not answered before its week
--   settled    result stored and paid      closed     one of the two took another
--                                                     duel that week, or they are
--                                                     no longer friends
create table if not exists public.duels (
    id uuid primary key default gen_random_uuid(),
    challenger_id uuid not null references auth.users (id) on delete cascade,
    opponent_id uuid not null references auth.users (id) on delete cascade,
    week_start date not null check (extract(isodow from week_start) = 1),
    status text not null default 'pending'
        check (status in ('pending', 'accepted', 'declined', 'cancelled', 'expired', 'closed', 'settled')),
    outcome text check (outcome in ('challenger', 'opponent', 'draw', 'none')),
    created_at timestamptz not null default now(),
    responded_at timestamptz,
    settled_at timestamptz,
    check (challenger_id <> opponent_id),
    check ((status = 'settled') = (outcome is not null))
);
create index if not exists duels_challenger_idx on public.duels (challenger_id, week_start desc);
create index if not exists duels_opponent_idx on public.duels (opponent_id, week_start desc);
create index if not exists duels_open_idx on public.duels (week_start) where status in ('pending', 'accepted');
-- The push cron's "answered" and "settled in the last two days".
create index if not exists duels_responded_idx on public.duels (responded_at) where status in ('accepted', 'settled');
create index if not exists duels_settled_idx on public.duels (settled_at) where status = 'settled';
-- One open challenge a week from each member.
create unique index if not exists duels_one_ask_idx on public.duels (challenger_id, week_start) where status = 'pending';

-- One duel a week each: a row per side of every accepted duel.
create table if not exists public.duel_slots (
    user_id uuid not null references auth.users (id) on delete cascade,
    week_start date not null,
    duel_id uuid not null references public.duels (id) on delete cascade,
    primary key (user_id, week_start)
);
create index if not exists duel_slots_duel_idx on public.duel_slots (duel_id);

-- Each side's numbers: the bar fixed when the week starts, the score once settled.
create table if not exists public.duel_sides (
    duel_id uuid not null references public.duels (id) on delete cascade,
    user_id uuid not null references auth.users (id) on delete cascade,
    bar numeric(4, 1),
    bodyweight numeric(6, 2),
    bar_source text check (bar_source in ('strength', 'time')),
    bar_fixed_at timestamptz,
    score integer,
    workouts integer,
    qualified boolean,
    lifts jsonb,
    result_seen_at timestamptz,
    primary key (duel_id, user_id)
);
create index if not exists duel_sides_user_idx on public.duel_sides (user_id);
-- The push cron's "bars not fixed yet": few rows (next week's duels), never a scan of them all.
create index if not exists duel_sides_no_bar_idx on public.duel_sides (duel_id) where bar is null;

-- What a settled duel paid, once per side (award_duel_result()).
create table if not exists public.duel_awards (
    duel_id uuid not null references public.duels (id) on delete cascade,
    user_id uuid not null references auth.users (id) on delete cascade,
    result text not null check (result in ('won', 'lost', 'draw', 'none')),
    xp integer not null default 0 check (xp >= 0),
    created_at timestamptz not null default now(),
    primary key (duel_id, user_id)
);
-- A side that was paid nothing because Ranked was not open for it on the
-- duel week's Sunday (set by ranked_duel_award(), Ranked section).
alter table public.duel_awards add column if not exists ranked_locked boolean not null default false;
create index if not exists duel_awards_user_idx on public.duel_awards (user_id);

-- Gender and age as they were at a member's first duel. A later change can
-- make the bar bigger, never smaller (duel_profile()).
create table if not exists public.duel_players (
    user_id uuid primary key references auth.users (id) on delete cascade,
    gender text check (gender in ('male', 'female')),
    age integer,
    age_on date not null default current_date,
    created_at timestamptz not null default now()
);

-- Pushes already sent: one per duel, member and kind.
create table if not exists public.duel_pushes (
    duel_id uuid not null references public.duels (id) on delete cascade,
    user_id uuid not null references auth.users (id) on delete cascade,
    kind text not null check (kind in ('challenge', 'accepted', 'result')),
    pushed_at timestamptz not null default now(),
    primary key (duel_id, user_id, kind)
);
create index if not exists duel_pushes_user_idx on public.duel_pushes (user_id);

-- Everything goes through the functions below.
alter table public.duels enable row level security;
alter table public.duel_slots enable row level security;
alter table public.duel_sides enable row level security;
alter table public.duel_awards enable row level security;
alter table public.duel_players enable row level security;
alter table public.duel_pushes enable row level security;
revoke all privileges on table public.duels, public.duel_slots, public.duel_sides, public.duel_awards,
    public.duel_players, public.duel_pushes from public, anon, authenticated;


-- ---- 4. The bar ----------------------------------------------------------------
-- A plan's created_at is the server's time when a member saves it, so the
-- rules below can trust it (a plan saved in the 8 weeks before a duel week;
-- its age, aged since) and a date like 'infinity' never reaches them. A plan
-- cannot be edited, only deleted and saved again, which stamps it again.
create or replace function public.guard_workout_plan()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if current_user in ('authenticated', 'anon') then
        new.created_at := now();
    end if;
    return new;
end;
$$;

drop trigger if exists guard_workout_plan on public.workout_plans;
create trigger guard_workout_plan
    before insert on public.workout_plans
    for each row execute function public.guard_workout_plan();

-- {gender, age, bodyweight} for a duel week: the profile, never more generous
-- than the workout plan or the first duel (a woman's standards only when every
-- source says female; the youngest age; the highest of the profile weight, the
-- latest weigh-in in the 8 weeks before and the plan's weight when the plan was
-- saved in those 8 weeks; 100 kg or 85 kg when there is none). A weight
-- outside 30 to 300 kg or an age outside 0 to 120 is a typo and counts as
-- missing, so a mistyped profile can neither pay nor break the other side's
-- duel (a weight of 0.001 would divide by zero, 99999 overflow the stored
-- bodyweight). A plan saved at no real time (an 'infinity' stored before
-- guard_workout_plan() stamped plans) counts as no plan date.
create or replace function public.duel_profile(p_user uuid, p_week date)
returns jsonb
language plpgsql
stable
security definer set search_path = ''
as $$
declare
    r jsonb := public.duel_rules();
    lo numeric := (r ->> 'bw_min')::numeric;
    hi numeric := (r ->> 'bw_max')::numeric;
    oldest integer := (r ->> 'age_max')::integer;
    p record;
    plan record;
    plan_day date;
    frozen record;
    female boolean;
    age integer;
    kg numeric;
    weighed numeric;
begin
    select pr.gender, pr.age, pr.weight, pr.weight_unit into p from public.profiles pr where pr.id = p_user;
    select w.gender, w.age, w.weight_kg, w.created_at into plan from public.workout_plans w where w.user_id = p_user;
    select d.gender, d.age, d.age_on into frozen from public.duel_players d where d.user_id = p_user;
    -- The UTC day the plan was saved, whatever time zone the request asks for.
    plan_day := case when isfinite(plan.created_at) then (plan.created_at at time zone 'UTC')::date end;
    female := p.gender = 'female' and coalesce(plan.gender, 'female') = 'female' and coalesce(frozen.gender, 'female') = 'female';
    age := least(case when p.age between 0 and oldest then p.age end,
                 case when plan.age between 0 and oldest and plan_day is not null
                      then plan.age + floor((p_week - plan_day) / 365.25)::integer end,
                 case when frozen.age between 0 and oldest
                      then frozen.age + floor((p_week - frozen.age_on) / 365.25)::integer end);
    kg := case when p.weight > 0 then (case when p.weight_unit = 'lbs' then p.weight * 0.45359237 else p.weight end) end;
    if kg < lo or kg > hi then
        kg := null;
    end if;
    select c.weight_kg into weighed
      from public.calendar_logs c
     where c.user_id = p_user and c.weight_kg between lo and hi
       and c.log_date between p_week - 7 * (r ->> 'strength_weeks')::integer and p_week - 1
     order by c.log_date desc
     limit 1;
    kg := greatest(kg, weighed,
                   case when plan_day between p_week - 7 * (r ->> 'strength_weeks')::integer and p_week - 1
                         and plan.weight_kg between lo and hi
                        then plan.weight_kg end);
    if kg is null then
        kg := case when coalesce(female, false) then (r ->> 'bw_default_women')::numeric else (r ->> 'bw_default_men')::numeric end;
    end if;
    return jsonb_build_object('gender', case when coalesce(female, false) then 'female' else 'male' end,
                              'age', age, 'bodyweight', round(kg, 2));
end;
$$;

-- The kilograms a standard of 1.0 means for a profile (duel_profile()'s
-- answer): the reference weight scaled by body weight, by gender and by age,
-- every number from duel_rules().
create or replace function public.duel_scale(p_profile jsonb)
returns numeric
language sql
immutable
set search_path = ''
as $$
    select (r.v ->> 'ref_bw')::numeric
           * power((p_profile ->> 'bodyweight')::numeric / (r.v ->> 'ref_bw')::numeric, (r.v ->> 'allometric')::numeric)
           * case when p_profile ->> 'gender' = 'female' then (r.v ->> 'women')::numeric else 1 end
           * greatest(0.5, 1 - (r.v ->> 'age_decline')::numeric
                      * greatest(0, coalesce((p_profile ->> 'age')::integer, 0) - (r.v ->> 'age_from')::integer))
      from (select public.duel_rules() as v) r;
$$;

-- A member's big lifts from p_from to p_to (sets stamped before p_as_of), one
-- row per lift with a set that counts. The one reader of strength: duel_bar()
-- and the rank placement (ranked_strength(), Ranked section) both use it.
--   sets      how many of its sets count
--   level_kg  its second-best set (its only set when there is one) over its
--             standard, read as kilograms
--   level     the same as Duels reads it: divided by lb when the barbell
--             lifts only make sense in pounds
--   pounds    whether that reading was made (never for the pull-up)
create or replace function public.duel_lift_levels(p_user uuid, p_from date, p_to date, p_as_of timestamptz,
                                                   p_bw numeric, p_scale numeric)
returns table (big text, sets integer, level_kg numeric, level numeric, pounds boolean)
language sql
stable
security definer set search_path = ''
as $$
    with r as (
        select (x.v ->> 'level_max')::numeric as lv_max, (x.v ->> 'lb')::numeric as lb, (x.v ->> 'kg_min')::numeric as kg_min
          from (select public.duel_rules() as v) x
    ), named as materialized (   -- duel_big() once per set; a weight under 1 g is none
        select public.duel_big(s.exercise) as big,
               case when s.weight_kg < r.kg_min then 0 else s.weight_kg end as weight_kg, s.reps
          from public.set_logs s cross join r
         where s.user_id = p_user
           and s.log_date between p_from and p_to
           and s.created_at < p_as_of
    ), sets as (
        select n.big,
               public.duel_set_value(case when n.big = 'pull-up' then 'reps' else 'loaded' end, n.weight_kg, n.reps, p_bw) as value
          from named n
         where n.big is not null
    ), ranked as (
        select x.big, x.value, row_number() over (partition by x.big order by x.value desc) as rn,
               count(*) over (partition by x.big) as n
          from sets x
         where x.value > 0
    ), levels as (
        select k.big, k.n, k.big <> 'pull-up' as loaded, k.value / (30 * public.duel_standard(k.big) * p_scale) as level
          from ranked k
         where k.rn = least(2, k.n)
    ), gm as (   -- big barbell lifts that only make sense in pounds are read in pounds
        select exp(avg(ln(l.level))) as g from levels l where l.loaded
    )
    select l.big, l.n::integer, l.level,
           case when l.loaded and g.g > r.lv_max and g.g / r.lb <= r.lv_max then l.level / r.lb else l.level end,
           coalesce(l.loaded and g.g > r.lv_max and g.g / r.lb <= r.lv_max, false)
      from levels l cross join gm g cross join r;
$$;

-- {bar, level, source, bodyweight, pounds} for a member's duel week: the gain
-- % worth 100 points, from the sets logged before Monday 00:00 UTC (before
-- p_as_of when that is earlier, for a preview). With no big lift, the level
-- comes from the weeks of logging alone: the plan's experience answer cannot
-- be checked, and "advanced" could only ever make the bar smaller.
create or replace function public.duel_bar(p_user uuid, p_week date, p_as_of timestamptz default null)
returns jsonb
language plpgsql
stable
security definer set search_path = ''
as $$
declare
    r jsonb := public.duel_rules();
    as_of timestamptz := least(coalesce(p_as_of, now()), p_week::timestamp at time zone 'UTC');
    prof jsonb := public.duel_profile(p_user, p_week);
    bw numeric := (prof ->> 'bodyweight')::numeric;
    lv_max numeric := (r ->> 'level_max')::numeric;
    scale numeric;
    level_ln numeric;
    pounds boolean;
    source text := 'strength';
    weeks integer;
    fraction numeric;
    bar numeric;
begin
    scale := public.duel_scale(prof);

    -- Each big lift's second-best set in the 8 weeks before (its only set when
    -- there is one), as a multiple of its standard.
    select avg(ln(x.level)) filter (where x.level <= lv_max), coalesce(bool_or(x.pounds), false)
      into level_ln, pounds
      from public.duel_lift_levels(p_user, p_week - 7 * (r ->> 'strength_weeks')::integer, p_week - 1, as_of, bw, scale) x;

    if level_ln is null then
        source := 'time';
        select count(distinct s.log_date - (extract(isodow from s.log_date)::integer - 1))::integer into weeks
          from public.set_logs s
         where s.user_id = p_user and s.log_date < p_week and s.created_at < as_of;
        fraction := least(1, 0.5 + weeks::numeric / (2 * (r ->> 'time_weeks')::numeric));
        level_ln := fraction * ln((r ->> 'level_cap')::numeric);
    end if;
    level_ln := least(ln((r ->> 'level_cap')::numeric), greatest(0, level_ln));
    bar := round((r ->> 'bar_top')::numeric * exp(-(r ->> 'bar_power')::numeric * level_ln)
                 / (r ->> 'bar_step')::numeric) * (r ->> 'bar_step')::numeric;
    return jsonb_build_object('bar', round(bar, 1), 'level', round(exp(level_ln), 3), 'source', source,
                              'bodyweight', bw, 'pounds', pounds);
end;
$$;

revoke execute on function public.duel_profile(uuid, date) from public, anon, authenticated;
revoke execute on function public.duel_scale(jsonb) from public, anon;
revoke execute on function public.duel_lift_levels(uuid, date, date, timestamptz, numeric, numeric) from public, anon, authenticated;
revoke execute on function public.duel_bar(uuid, date, timestamptz) from public, anon, authenticated;


-- ---- 5. A week's score ---------------------------------------------------------
-- {score, workouts, qualified, newcomer, bar, lifts} for a member's duel week,
-- with the side's bar and bodyweight. p_until: count the week's sets up to
-- that day (the finish screen's "before today").
-- A lift is listed when it has a week value (its second-best set) and an
-- average: [{lift, exercise, kind, kg, reps, day, gain, points, flag, capped,
-- counted}], the counted ones first. Scores use exact values (v, 30 x e1RM).
-- Sets worth exactly the same are put in order the way rules_final.py does
-- (f, its floating-point e1RM, then the later set first), so the set shown
-- and the old week the climb guard measures from are the same as there; lifts
-- with equal points count in name order (code points, as Python sorts).
-- A newcomer's gain over the jump % counts as the jump % (capped), unless it
-- is over the typo % (more than double the average): then it is a typo and
-- scores 0 (flag jump), like anyone's jump. A weight under 1 g counts as none,
-- so a weight like 1e-400 (which no float8 can hold) never breaks a read.
create or replace function public.duel_week_score(p_user uuid, p_week date, p_bar numeric, p_bw numeric,
                                                  p_until date default null)
returns jsonb
language plpgsql
stable
security definer set search_path = ''
as $$
declare
    r jsonb := public.duel_rules();
    win integer := (r ->> 'window_weeks')::integer;
    jump numeric := (r ->> 'jump')::numeric;
    typo numeric := (r ->> 'typo')::numeric;
    kg_min numeric := (r ->> 'kg_min')::numeric;
    counted integer := (r ->> 'counted')::integer;
    upto date := least(coalesce(p_until, p_week + 6), p_week + 6);
    first_day date;
    newcomer boolean;
    workouts integer;
    lifts jsonb;
    score integer;
begin
    select min(s.log_date) into first_day from public.set_logs s where s.user_id = p_user and s.log_date <= upto;
    newcomer := first_day is null or p_week - first_day < 7 * win;

    select count(distinct s.log_date)::integer into workouts
      from public.set_logs s
     where s.user_id = p_user and s.log_date between p_week and upto;

    with base as materialized (   -- duel_kind() once per set; a weight under 1 g is none
        select lower(btrim(s.exercise)) as lift, s.exercise, s.log_date, s.created_at, s.set_number,
               case when s.weight_kg < kg_min then 0 else s.weight_kg end as weight_kg, s.reps,
               floor((s.log_date - p_week)::numeric / 7)::integer as wk,
               public.duel_kind(s.exercise) as kind,
               (1.0::float8 + s.reps::float8 / 30.0::float8) as factor
          from public.set_logs s
         where s.user_id = p_user
           and s.log_date between p_week - 14 * win and upto
    ), sets as (
        select b.*, public.duel_set_value(b.kind, b.weight_kg, b.reps, p_bw) as v,
               case b.kind
                   when 'loaded' then b.weight_kg::float8 * b.factor
                   when 'reps' then (p_bw::float8 + coalesce(b.weight_kg, 0)::float8) * b.factor
                   when 'assisted' then greatest(0.1::float8 * p_bw::float8, p_bw::float8 - coalesce(b.weight_kg, 0)::float8) * b.factor
                   else (case when b.weight_kg > 0 then b.weight_kg else p_bw end)::float8 * b.factor
               end as f
          from base b
    ), ranked as (
        select x.*, row_number() over (partition by x.lift, x.wk
                                       order by x.f desc, x.v desc, x.log_date desc, x.created_at desc, x.set_number desc) as rn
          from sets x
         where x.v is not null
    ), weekly as (   -- each lift's second-best set of each week
        select * from ranked where rn = 2
    ), recent as (
        select w.lift, count(*) as n, sum(w.v) as total from weekly w where w.wk between -win and -1 group by w.lift
    ), older as (   -- the best of the 5 to 8 weeks before; a tie takes the older week
        select distinct on (w.lift) w.lift, w.v as best_old, -w.wk as weeks_ago
          from weekly w
         where w.wk between -2 * win and -win - 1
         order by w.lift, w.f desc, w.v desc, w.wk
    ), judged as (
        select n.lift, n.exercise, n.kind, n.weight_kg, n.reps, n.log_date,
               (n.v * rc.n - rc.total) * 100 / rc.total as gain,
               n.v * rc.n - rc.total as gain_num, rc.total as gain_den,
               n.v * rc.n * 100 > rc.total * (100 + jump) as over_jump,
               n.v * rc.n * 100 > rc.total * (100 + typo) as over_typo,
               o.best_old is not null and n.v * 100 > o.best_old * (100 + o.weeks_ago * p_bar) as over_climb
          from weekly n
          join recent rc on rc.lift = n.lift
          left join older o on o.lift = n.lift
         where n.wk = 0
    ), pointed as (
        select j.*,
               case when j.over_jump and (not newcomer or j.over_typo) then 'jump' when j.over_climb then 'climb' end as flag,
               j.over_jump and newcomer and not j.over_typo as clipped
          from judged j
    ), scored as (
        select p.*,
               case when p.flag is not null or p.gain_num <= 0 then 0
                    when p.clipped then floor(100 * jump / p_bar + 0.5)::integer
                    else floor(10000 * p.gain_num / (p.gain_den * p_bar) + 0.5)::integer end as points
          from pointed p
    ), placed as (
        select s.*, case when s.points > 0
                         then row_number() over (order by s.points desc, s.exercise collate "C", s.lift collate "C") end as place
          from scored s
    )
    select coalesce(jsonb_agg(jsonb_build_object(
               'lift', l.lift, 'exercise', l.exercise, 'kind', l.kind, 'kg', l.weight_kg, 'reps', l.reps,
               'day', l.log_date, 'gain', round(l.gain, 2), 'points', l.points, 'flag', l.flag,
               'capped', l.clipped and l.points > 0, 'counted', coalesce(l.place <= counted, false))
             order by l.place nulls last, l.gain desc, l.lift collate "C"), '[]'::jsonb),
           coalesce(sum(l.points) filter (where l.place <= counted), 0)::integer
      into lifts, score
      from placed l;

    if workouts < (r ->> 'min_workouts')::integer then
        score := 0;
        lifts := (select coalesce(jsonb_agg(e || jsonb_build_object('counted', false) order by o), '[]'::jsonb)
                    from jsonb_array_elements(lifts) with ordinality as a (e, o));
    end if;
    return jsonb_build_object('score', score, 'workouts', workouts,
                              'qualified', workouts >= (r ->> 'min_workouts')::integer,
                              'newcomer', newcomer, 'bar', p_bar, 'lifts', lifts);
end;
$$;

revoke execute on function public.duel_week_score(uuid, date, numeric, numeric, date) from public, anon, authenticated;


-- ---- 6. Weeks and the clock ------------------------------------------------------
-- The Monday of a date's week.
create or replace function public.duel_monday(p_day date)
returns date
language sql
immutable
set search_path = ''
as $$
    select p_day - (extract(isodow from p_day)::integer - 1);
$$;

-- A week starts (its challenges close, its bars are fixed) on its Monday 00:00 UTC.
create or replace function public.duel_starts_at(p_week date)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
    select p_week::timestamp at time zone 'UTC';
$$;

-- A week's result is stored on the first read from the Tuesday after it, 00:00 UTC.
create or replace function public.duel_lock_at(p_week date)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
    select (p_week + (public.duel_rules() ->> 'lock_days')::integer)::timestamp at time zone 'UTC';
$$;

-- The week a challenge sent today is for: the Monday after today, or the
-- one after that when that Monday has already begun in UTC.
create or replace function public.duel_next_week(p_today date)
returns date
language plpgsql
stable
set search_path = ''
as $$
declare
    w date := public.duel_monday(p_today) + 7;
begin
    if now() >= public.duel_starts_at(w) then
        w := w + 7;
    end if;
    return w;
end;
$$;

-- {username, name, avatar_url} of a member, for the pages.
create or replace function public.duel_person(p_user uuid)
returns jsonb
language sql
stable
security definer set search_path = ''
as $$
    select jsonb_build_object('username', p.username, 'name', p.name, 'avatar_url', p.avatar_url)
      from public.profiles p
     where p.id = p_user;
$$;

-- Challenging and accepting take turns for each member's week: a lock per
-- member and week, held to the end of the transaction and always taken in
-- the same order. Two answers at once (two challenges to the same member, or
-- a member accepting one while theirs is being accepted) then run one after
-- the other instead of deadlocking, and a challenge can never be left open to
-- someone who took another duel that week at the same moment.
create or replace function public.duel_lock_week(p_a uuid, p_b uuid, p_week date)
returns void
language plpgsql
set search_path = ''
as $$
declare
    ka bigint := hashtextextended('duel:' || p_a::text || ':' || p_week::text, 0);
    kb bigint := hashtextextended('duel:' || p_b::text || ':' || p_week::text, 0);
begin
    perform pg_advisory_xact_lock(least(ka, kb));
    if ka <> kb then
        perform pg_advisory_xact_lock(greatest(ka, kb));
    end if;
end;
$$;

revoke execute on function public.duel_monday(date) from public, anon;
revoke execute on function public.duel_starts_at(date) from public, anon;
revoke execute on function public.duel_lock_at(date) from public, anon;
revoke execute on function public.duel_next_week(date) from public, anon;
revoke execute on function public.duel_person(uuid) from public, anon, authenticated;
revoke execute on function public.duel_lock_week(uuid, uuid, date) from public, anon, authenticated;


-- ---- 7. Settling: bars, results and the one reward function ---------------------
-- Fixes both bars of a duel whose week has started (once; never changed later).
create or replace function public.duel_fix_bars(p_duel uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
    d record;
    b jsonb;
    side uuid;
begin
    select x.* into d from public.duels x where x.id = p_duel and x.status in ('accepted', 'settled');
    if not found or now() < public.duel_starts_at(d.week_start) then return; end if;
    foreach side in array array[d.challenger_id, d.opponent_id] loop
        if exists (select 1 from public.duel_sides s where s.duel_id = p_duel and s.user_id = side and s.bar is not null) then
            continue;
        end if;
        b := public.duel_bar(side, d.week_start, public.duel_starts_at(d.week_start));
        insert into public.duel_sides (duel_id, user_id, bar, bodyweight, bar_source, bar_fixed_at)
        values (p_duel, side, (b ->> 'bar')::numeric, (b ->> 'bodyweight')::numeric, b ->> 'source', now())
        on conflict (duel_id, user_id) do update
            set bar = excluded.bar, bodyweight = excluded.bodyweight, bar_source = excluded.bar_source,
                bar_fixed_at = excluded.bar_fixed_at
            where public.duel_sides.bar is null;
    end loop;
end;
$$;

-- THE reward function, once per side (keyed on duel_awards). Rank points come
-- from ranked_duel_award() (Ranked section) with all 9 arguments: a duel pays
-- only when both sides finished. duel_awards.xp keeps the RP paid (the
-- column name is from the XP days). Both sides are settled afterwards, in
-- user id order; a problem there never undoes the duel's settle.
create or replace function public.award_duel_result(p_duel uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
    d record;
    me record;
    them record;
    side uuid;
    other uuid;
    result text;
    rp integer;
    paid uuid[] := '{}';
begin
    select x.* into d from public.duels x where x.id = p_duel and x.status = 'settled';
    if not found then return; end if;
    foreach side in array array[least(d.challenger_id, d.opponent_id), greatest(d.challenger_id, d.opponent_id)] loop
        other := case when side = d.challenger_id then d.opponent_id else d.challenger_id end;
        select s.* into me from public.duel_sides s where s.duel_id = p_duel and s.user_id = side;
        select s.* into them from public.duel_sides s where s.duel_id = p_duel and s.user_id = other;
        result := case when d.outcome in ('draw', 'none') then d.outcome
                       when (d.outcome = 'challenger') = (side = d.challenger_id) then 'won'
                       else 'lost' end;
        insert into public.duel_awards (duel_id, user_id, result, xp)
        values (p_duel, side, result, 0)
        on conflict (duel_id, user_id) do nothing;
        if found then
            rp := public.ranked_duel_award(side, p_duel::text, d.week_start + 6, other,
                      coalesce(me.score, 0), coalesce(them.score, 0), coalesce(me.qualified, false),
                      result = 'won', coalesce(them.qualified, false));
            if rp > 0 then
                update public.duel_awards set xp = rp where duel_id = p_duel and user_id = side;
            end if;
            paid := paid || side;
        end if;
    end loop;
    foreach side in array paid loop
        begin
            perform public.ranked_settle(side, public.member_today(side));
        exception when others then
            raise warning 'ranked_settle after duel % failed for %: %', p_duel, side, sqlerrm;
        end;
    end loop;
end;
$$;

-- Works out and stores a duel's result once its lock has passed, then pays it.
-- Returns true when this call settled it. The duel's row is locked while it
-- settles: a request that finds it locked (the push cron or the other player
-- settling it right now) skips it instead of waiting, and the next read shows
-- the result. A request that comes after finds it settled. Only a duel that
-- is due is locked, so the reads of a live week never take a row lock.
create or replace function public.duel_settle(p_duel uuid)
returns boolean
language plpgsql
security definer set search_path = ''
as $$
declare
    d record;
    s record;
    res jsonb;
    a record;
    b record;
    result text;
begin
    select x.* into d from public.duels x
     where x.id = p_duel and x.status = 'accepted' and now() >= public.duel_lock_at(x.week_start)
       for update skip locked;
    if not found then
        return false;
    end if;
    perform public.duel_fix_bars(p_duel);
    for s in select y.* from public.duel_sides y where y.duel_id = p_duel loop
        res := public.duel_week_score(s.user_id, d.week_start, s.bar, s.bodyweight);
        update public.duel_sides y
           set score = (res ->> 'score')::integer, workouts = (res ->> 'workouts')::integer,
               qualified = (res ->> 'qualified')::boolean, lifts = res -> 'lifts'
         where y.duel_id = p_duel and y.user_id = s.user_id;
    end loop;
    select y.score, case when y.qualified then y.workouts else 0 end as tie, y.qualified into a
      from public.duel_sides y where y.duel_id = p_duel and y.user_id = d.challenger_id;
    select y.score, case when y.qualified then y.workouts else 0 end as tie, y.qualified into b
      from public.duel_sides y where y.duel_id = p_duel and y.user_id = d.opponent_id;
    result := case when (a.score, a.tie) > (b.score, b.tie) then 'challenger'
                   when (a.score, a.tie) < (b.score, b.tie) then 'opponent'
                   when a.qualified and b.qualified then 'draw'
                   else 'none' end;
    update public.duels x set status = 'settled', outcome = result, settled_at = now() where x.id = p_duel;
    perform public.award_duel_result(p_duel);
    return true;
end;
$$;

-- Brings a member's duels up to date: challenges whose week has started
-- expire, started duels get their bars, locked ones are settled. Every
-- read and every change calls it for the caller first ("lazily on read").
-- A duel that cannot be brought up to date is logged (a warning in the
-- database log) and shown as it is, so it never locks a member out of Duels.
create or replace function public.duel_tidy(p_user uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
    d record;
begin
    update public.duels x set status = 'expired'
     where x.status = 'pending' and (x.challenger_id = p_user or x.opponent_id = p_user)
       and now() >= public.duel_starts_at(x.week_start);
    for d in
        select x.id from public.duels x
         where x.status = 'accepted' and (x.challenger_id = p_user or x.opponent_id = p_user)
           and now() >= public.duel_starts_at(x.week_start)
         order by x.week_start
    loop
        begin
            perform public.duel_fix_bars(d.id);
            perform public.duel_settle(d.id);
        exception when others then
            raise warning 'duel_tidy: duel % was not brought up to date: % (%)', d.id, sqlerrm, sqlstate;
        end;
    end loop;
end;
$$;

revoke execute on function public.duel_fix_bars(uuid) from public, anon, authenticated;
revoke execute on function public.award_duel_result(uuid) from public, anon, authenticated;
revoke execute on function public.duel_settle(uuid) from public, anon, authenticated;
revoke execute on function public.duel_tidy(uuid) from public, anon, authenticated;


-- ---- 8. One side of a duel, for the pages -----------------------------------------
-- {username, name, avatar_url, bar, score, workouts, qualified, lifts} for a
-- side: the stored result once settled, else worked out now (p_until: count
-- the week's sets up to that day). p_kilos false keeps only the counted lifts
-- as name, gain and points (the other side: their face and score are shown,
-- never their kilos, reps or days).
create or replace function public.duel_side(p_duel uuid, p_user uuid, p_kilos boolean, p_until date default null)
returns jsonb
language plpgsql
stable
security definer set search_path = ''
as $$
declare
    d record;
    s record;
    bar numeric;
    bw numeric;
    b jsonb;
    res jsonb;
    lifts jsonb;
begin
    select x.* into d from public.duels x where x.id = p_duel;
    select y.* into s from public.duel_sides y where y.duel_id = p_duel and y.user_id = p_user;
    bar := s.bar;
    bw := s.bodyweight;
    if bar is null then
        b := public.duel_bar(p_user, d.week_start);
        bar := (b ->> 'bar')::numeric;
        bw := (b ->> 'bodyweight')::numeric;
    end if;
    if d.status = 'settled' and p_until is null then
        res := jsonb_build_object('score', s.score, 'workouts', s.workouts, 'qualified', s.qualified, 'lifts', s.lifts);
    else
        res := public.duel_week_score(p_user, d.week_start, bar, bw, p_until);
    end if;
    lifts := case when p_kilos then coalesce(res -> 'lifts', '[]'::jsonb)
                  else (select coalesce(jsonb_agg(jsonb_build_object('exercise', e ->> 'exercise', 'gain', (e ->> 'gain')::numeric,
                                                                     'points', (e ->> 'points')::integer, 'counted', true)
                                                  order by (e ->> 'points')::integer desc, o), '[]'::jsonb)
                          from jsonb_array_elements(coalesce(res -> 'lifts', '[]'::jsonb)) with ordinality as a (e, o)
                         where (e ->> 'counted')::boolean) end;
    return public.duel_person(p_user) || jsonb_build_object(
        'bar', bar, 'score', coalesce((res ->> 'score')::integer, 0), 'workouts', coalesce((res ->> 'workouts')::integer, 0),
        'qualified', coalesce((res ->> 'qualified')::boolean, false), 'lifts', lifts);
end;
$$;

-- A duel for the pages, from one side: {id, week_start, week_end, phase,
-- days_left, lock_at, me, them, lead, result, xp, ranked_locked}.
--   phase  upcoming (next week), live (today is in the week), waiting (the
--          week is over, the result comes at lock_at), settled
--   ranked_locked  a settled duel that paid this side nothing because Ranked
--          was not open for it on the week's Sunday
create or replace function public.duel_view(p_duel uuid, p_me uuid, p_today date, p_lifts boolean)
returns jsonb
language plpgsql
stable
security definer set search_path = ''
as $$
declare
    d record;
    them uuid;
    me_side jsonb;
    them_side jsonb;
    phase text;
    award record;
begin
    select x.* into d from public.duels x where x.id = p_duel;
    them := case when d.challenger_id = p_me then d.opponent_id else d.challenger_id end;
    phase := case when d.status = 'settled' then 'settled'
                  when p_today < d.week_start then 'upcoming'
                  when p_today <= d.week_start + 6 then 'live'
                  else 'waiting' end;
    if phase = 'upcoming' then
        me_side := public.duel_person(p_me) || jsonb_build_object('bar', (public.duel_bar(p_me, d.week_start) ->> 'bar')::numeric);
        them_side := public.duel_person(them) || jsonb_build_object('bar', (public.duel_bar(them, d.week_start) ->> 'bar')::numeric);
    else
        me_side := public.duel_side(p_duel, p_me, true);
        them_side := public.duel_side(p_duel, them, false);
        if not p_lifts then
            me_side := me_side - 'lifts';
            them_side := them_side - 'lifts';
        end if;
    end if;
    select a.result, a.xp, a.ranked_locked into award from public.duel_awards a where a.duel_id = p_duel and a.user_id = p_me;
    return jsonb_build_object(
        'id', d.id, 'week_start', d.week_start, 'week_end', d.week_start + 6, 'phase', phase,
        'days_left', case when phase = 'live' then d.week_start + 6 - p_today else 0 end,
        'lock_at', public.duel_lock_at(d.week_start),
        'me', me_side, 'them', them_side,
        'lead', coalesce((me_side ->> 'score')::integer, 0) - coalesce((them_side ->> 'score')::integer, 0),
        'result', award.result, 'xp', award.xp, 'ranked_locked', coalesce(award.ranked_locked, false));
end;
$$;

revoke execute on function public.duel_side(uuid, uuid, boolean, date) from public, anon, authenticated;
revoke execute on function public.duel_view(uuid, uuid, date, boolean) from public, anon, authenticated;


-- ---- 9. The RPCs -----------------------------------------------------------------
-- Challenge a friend for next week. Returns {id, status, week_start, week_end,
-- them}. When they already asked you for that week, this accepts theirs.
create or replace function public.duel_challenge(p_username text, p_today date default null)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    them uuid;
    w date;
    theirs uuid;
    new_id uuid;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    select p.id into them from public.profiles p where lower(p.username) = lower(btrim(btrim(coalesce(p_username, '')), '@'));
    if them is null then raise exception 'No one goes by that name'; end if;
    if them = me then raise exception 'You cannot duel yourself'; end if;
    if not public.are_friends(me, them) then raise exception 'You can only duel friends'; end if;
    perform public.duel_tidy(me);
    w := public.duel_next_week(public.caller_today(me, p_today));
    perform public.duel_lock_week(me, them, w);

    select x.id into theirs from public.duels x
     where x.challenger_id = them and x.opponent_id = me and x.week_start = w and x.status = 'pending';
    if theirs is not null then
        return public.duel_respond(theirs, true);
    end if;
    if exists (select 1 from public.duel_slots s where s.user_id = me and s.week_start = w) then
        raise exception 'You already have a duel that week';
    end if;
    if exists (select 1 from public.duel_slots s where s.user_id = them and s.week_start = w) then
        raise exception 'They already have a duel that week';
    end if;
    if exists (select 1 from public.duels x where x.challenger_id = me and x.week_start = w and x.status = 'pending') then
        raise exception 'You already asked someone for that week';
    end if;
    if exists (select 1 from public.duels x where x.challenger_id = me and x.opponent_id = them and x.week_start = w
               and x.status = 'declined') then
        raise exception 'They said not this week';
    end if;
    if (select count(*) from public.duels x where x.challenger_id = me and x.created_at > now() - interval '1 day')
       >= (public.duel_rules() ->> 'challenges_a_day')::integer then
        raise exception 'Too many challenges today. Try again tomorrow.';
    end if;
    begin
        insert into public.duels (challenger_id, opponent_id, week_start) values (me, them, w) returning id into new_id;
    exception when unique_violation then
        -- two taps at once: the other one already sent it
        raise exception 'You already asked someone for that week';
    end;
    return jsonb_build_object('id', new_id, 'status', 'pending', 'week_start', w, 'week_end', w + 6,
                              'them', public.duel_person(them));
end;
$$;

-- Answer a challenge: Accept (true) or Not now (false). Returns {id, status,
-- week_start, week_end, them}; status accepted, declined, or closed (you are
-- no longer friends: the challenge closes).
create or replace function public.duel_respond(p_duel uuid, p_accept boolean)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    d record;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    perform public.duel_tidy(me);
    if coalesce(p_accept, false) then
        -- Accepting takes both members' week first (duel_lock_week), then the row.
        select x.challenger_id, x.week_start into d from public.duels x where x.id = p_duel and x.opponent_id = me;
        if found then
            perform public.duel_lock_week(me, d.challenger_id, d.week_start);
        end if;
    end if;
    select x.* into d from public.duels x where x.id = p_duel and x.opponent_id = me for update;
    if not found or d.status not in ('pending', 'expired') then raise exception 'That challenge is gone'; end if;
    if d.status = 'expired' then raise exception 'That challenge has expired'; end if;
    if not coalesce(p_accept, false) then
        update public.duels x set status = 'declined', responded_at = now() where x.id = p_duel;
        return jsonb_build_object('id', p_duel, 'status', 'declined', 'week_start', d.week_start,
                                  'week_end', d.week_start + 6, 'them', public.duel_person(d.challenger_id));
    end if;
    if not public.are_friends(me, d.challenger_id) then
        update public.duels x set status = 'closed', responded_at = now() where x.id = p_duel;
        return jsonb_build_object('id', p_duel, 'status', 'closed', 'week_start', d.week_start,
                                  'week_end', d.week_start + 6, 'them', public.duel_person(d.challenger_id));
    end if;
    begin
        insert into public.duel_slots (user_id, week_start, duel_id) values (me, d.week_start, p_duel);
    exception when unique_violation then
        raise exception 'You already have a duel that week';
    end;
    begin
        insert into public.duel_slots (user_id, week_start, duel_id) values (d.challenger_id, d.week_start, p_duel);
    exception when unique_violation then
        raise exception 'They already have a duel that week';
    end;
    update public.duels x set status = 'accepted', responded_at = now() where x.id = p_duel;
    insert into public.duel_sides (duel_id, user_id) values (p_duel, me), (p_duel, d.challenger_id)
    on conflict (duel_id, user_id) do nothing;
    -- Every other challenge that week for either of them closes.
    update public.duels x set status = 'closed', responded_at = now()
     where x.status = 'pending' and x.week_start = d.week_start and x.id <> p_duel
       and (x.challenger_id in (me, d.challenger_id) or x.opponent_id in (me, d.challenger_id));
    -- A first duel keeps gender and age as they are now (duel_profile()), dated
    -- by the server's UTC day.
    insert into public.duel_players (user_id, gender, age, age_on)
    select p.id, p.gender, p.age, (now() at time zone 'UTC')::date from public.profiles p where p.id in (me, d.challenger_id)
    on conflict (user_id) do nothing;
    return jsonb_build_object('id', p_duel, 'status', 'accepted', 'week_start', d.week_start,
                              'week_end', d.week_start + 6, 'them', public.duel_person(d.challenger_id));
end;
$$;

-- Take back a challenge that has not been answered. Returns {id, status}.
create or replace function public.duel_cancel(p_duel uuid)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
begin
    if me is null then raise exception 'You must be logged in'; end if;
    perform public.duel_tidy(me);
    update public.duels x set status = 'cancelled', responded_at = now()
     where x.id = p_duel and x.challenger_id = me and x.status = 'pending';
    if not found then raise exception 'That challenge is gone'; end if;
    return jsonb_build_object('id', p_duel, 'status', 'cancelled');
end;
$$;

-- Everything Home and the Duels page show around the live duel: live (this
-- week), waiting (last week, result not stored yet), result (the newest won,
-- lost or drawn duel you have not seen), next (next week's duel, or your
-- challenge: waiting, or turned down), incoming (friends' challenges to you),
-- past (last 10), record. An accepted duel for the week after your today is
-- next even when that week has begun in UTC (a Sunday evening in the
-- Americas), so it never drops out of sight before your Monday.
create or replace function public.duel_overview(p_today date default null)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    today date;
    this_w date;
    next_w date;
    live_id uuid;
    waiting_id uuid;
    result_id uuid;
    nxt jsonb;
    incoming jsonb;
    past jsonb;
    rec jsonb;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    perform public.duel_tidy(me);
    today := public.caller_today(me, p_today);
    this_w := public.duel_monday(today);
    next_w := public.duel_next_week(today);

    select s.duel_id into live_id from public.duel_slots s join public.duels x on x.id = s.duel_id
     where s.user_id = me and s.week_start = this_w;
    select x.id into waiting_id from public.duel_slots s join public.duels x on x.id = s.duel_id
     where s.user_id = me and s.week_start = this_w - 7 and x.status = 'accepted';
    select x.id into result_id from public.duels x join public.duel_sides y on y.duel_id = x.id and y.user_id = me
     where x.status = 'settled' and x.outcome <> 'none' and y.result_seen_at is null and x.week_start >= this_w - 28
     order by x.week_start desc limit 1;

    select jsonb_build_object('id', x.id, 'status', x.status, 'week_start', x.week_start, 'week_end', x.week_start + 6,
                              'mine', x.challenger_id = me,
                              'them', public.duel_person(case when x.challenger_id = me then x.opponent_id else x.challenger_id end))
      into nxt
      from public.duels x
     where ((x.status = 'accepted' and x.week_start in (next_w, this_w + 7) and (x.challenger_id = me or x.opponent_id = me))
            or (x.status in ('pending', 'declined') and x.week_start = next_w and x.challenger_id = me))
     order by (x.status = 'accepted') desc, x.week_start, (x.status = 'pending') desc, x.created_at desc
     limit 1;

    select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'week_start', x.week_start, 'week_end', x.week_start + 6,
                                                 'created_at', x.created_at, 'them', public.duel_person(x.challenger_id))
                              order by x.created_at desc), '[]'::jsonb)
      into incoming
      from public.duels x
     where x.opponent_id = me and x.status = 'pending' and public.are_friends(me, x.challenger_id);

    select coalesce(jsonb_agg(p order by p ->> 'week_start' desc), '[]'::jsonb) into past from (
        select jsonb_build_object('id', x.id, 'week_start', x.week_start, 'week_end', x.week_start + 6,
                                  'them', public.duel_person(case when x.challenger_id = me then x.opponent_id else x.challenger_id end),
                                  'me_score', mine.score, 'them_score', theirs.score, 'result', a.result) as p
          from public.duels x
          join public.duel_sides mine on mine.duel_id = x.id and mine.user_id = me
          join public.duel_sides theirs on theirs.duel_id = x.id and theirs.user_id <> me
          left join public.duel_awards a on a.duel_id = x.id and a.user_id = me
         where x.status = 'settled' and (x.challenger_id = me or x.opponent_id = me)
         order by x.week_start desc
         limit 10) q;

    select jsonb_build_object('won', count(*) filter (where a.result = 'won'), 'lost', count(*) filter (where a.result = 'lost'),
                              'drawn', count(*) filter (where a.result = 'draw'))
      into rec
      from public.duel_awards a where a.user_id = me;

    return jsonb_build_object(
        'today', today, 'this_week', jsonb_build_object('start', this_w, 'end', this_w + 6),
        'next_week', jsonb_build_object('start', next_w, 'end', next_w + 6),
        'live', case when live_id is null then null else public.duel_view(live_id, me, today, false) end,
        'waiting', case when waiting_id is null then null else public.duel_view(waiting_id, me, today, false) end,
        'result', case when result_id is null then null else public.duel_view(result_id, me, today, false) end,
        'next', nxt, 'incoming', incoming, 'past', past, 'record', rec);
end;
$$;

-- One duel with both sides' lifts: yours with kilos, theirs as % and points.
-- p_duel null: the newest accepted or settled duel that has started.
create or replace function public.duel_detail(p_duel uuid default null, p_today date default null)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    today date;
    v_id uuid := p_duel;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    perform public.duel_tidy(me);
    today := public.caller_today(me, p_today);
    if v_id is null then
        select x.id into v_id from public.duels x
         where x.status in ('accepted', 'settled') and (x.challenger_id = me or x.opponent_id = me)
           and x.week_start <= today
         order by x.week_start desc limit 1;
    end if;
    if v_id is null then return null; end if;
    if not exists (select 1 from public.duels x where x.id = v_id and (x.challenger_id = me or x.opponent_id = me)
                   and x.status in ('accepted', 'settled')) then
        raise exception 'That duel is gone';
    end if;
    return public.duel_view(v_id, me, today, true);
end;
$$;

-- After a workout: what today's sets did to this week's duel. Returns null
-- without a live duel, else {id, points_today, before, after, them_score,
-- lead, workouts, qualified, them}.
create or replace function public.duel_finish(p_today date default null)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    today date;
    v_id uuid;
    d record;
    them uuid;
    before jsonb;
    after jsonb;
    theirs jsonb;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    perform public.duel_tidy(me);
    today := public.caller_today(me, p_today);
    select s.duel_id into v_id from public.duel_slots s where s.user_id = me and s.week_start = public.duel_monday(today);
    if v_id is null then return null; end if;
    select x.* into d from public.duels x where x.id = v_id;
    if d.status <> 'accepted' then return null; end if;
    them := case when d.challenger_id = me then d.opponent_id else d.challenger_id end;
    before := public.duel_side(v_id, me, false, today - 1);
    after := public.duel_side(v_id, me, false);
    theirs := public.duel_side(v_id, them, false);
    return jsonb_build_object(
        'id', v_id, 'points_today', (after ->> 'score')::integer - (before ->> 'score')::integer,
        'before', (before ->> 'score')::integer, 'after', (after ->> 'score')::integer,
        'them_score', (theirs ->> 'score')::integer,
        'lead', (after ->> 'score')::integer - (theirs ->> 'score')::integer,
        'workouts', (after ->> 'workouts')::integer, 'qualified', (after ->> 'qualified')::boolean,
        'them', public.duel_person(them));
end;
$$;

-- Friends to challenge for next week, with the bar each would have.
-- {week_start, week_end, my_bar, busy, friends: [{username, name,
-- avatar_url, bar, label, status}]}; status free, busy (has a duel that
-- week), asked (your challenge is waiting), asking_you (theirs is),
-- declined (they said not this week to yours).
-- label: About your level (within 20 % of your bar), Years of training
-- (bar 2.0 % or less), New to the barbell (3.5 % or more), else Further
-- along than you / Newer than you.
create or replace function public.duel_friends(p_today date default null)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    w date;
    my_bar numeric;
    busy boolean;
    friends jsonb;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    perform public.duel_tidy(me);
    w := public.duel_next_week(public.caller_today(me, p_today));
    my_bar := (public.duel_bar(me, w) ->> 'bar')::numeric;
    busy := exists (select 1 from public.duel_slots s where s.user_id = me and s.week_start = w)
         or exists (select 1 from public.duels x where x.challenger_id = me and x.week_start = w and x.status = 'pending');
    -- Each friend's bar is worked out once (materialized: the label reads it four times).
    with mates as (
        select distinct case when fr.requester_id = me then fr.addressee_id else fr.requester_id end as id
          from public.friendships fr
         where fr.status = 'accepted' and (fr.requester_id = me or fr.addressee_id = me)
    ), bars as materialized (
        select m.id, (public.duel_bar(m.id, w) ->> 'bar')::numeric as bar
          from mates m
          join public.profiles pr on pr.id = m.id
         where nullif(btrim(pr.username), '') is not null
    ), listed as materialized (
        select public.duel_person(b.id) || jsonb_build_object(
                   'bar', b.bar,
                   'label', case when abs(ln(b.bar / my_bar)) <= ln(1.2) then 'About your level'
                                 when b.bar <= 2.0 then 'Years of training'
                                 when b.bar >= 3.5 then 'New to the barbell'
                                 when b.bar < my_bar then 'Further along than you'
                                 else 'Newer than you' end,
                   'status', case when exists (select 1 from public.duel_slots s where s.user_id = b.id and s.week_start = w) then 'busy'
                                  when exists (select 1 from public.duels x where x.challenger_id = me and x.opponent_id = b.id
                                                and x.week_start = w and x.status = 'pending') then 'asked'
                                  when exists (select 1 from public.duels x where x.challenger_id = b.id and x.opponent_id = me
                                                and x.week_start = w and x.status = 'pending') then 'asking_you'
                                  when exists (select 1 from public.duels x where x.challenger_id = me and x.opponent_id = b.id
                                                and x.week_start = w and x.status = 'declined') then 'declined'
                                  else 'free' end) as f
          from bars b
    )
    select coalesce(jsonb_agg(l.f order by (l.f ->> 'status') <> 'free', lower(l.f ->> 'name'), l.f ->> 'username'), '[]'::jsonb)
      into friends
      from listed l;
    return jsonb_build_object('week_start', w, 'week_end', w + 6, 'my_bar', my_bar, 'busy', busy, 'friends', friends);
end;
$$;

-- The result screen was shown: Home stops offering it.
create or replace function public.duel_seen(p_duel uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
    if auth.uid() is null then raise exception 'You must be logged in'; end if;
    update public.duel_sides y set result_seen_at = now()
     where y.duel_id = p_duel and y.user_id = auth.uid() and y.result_seen_at is null;
end;
$$;

revoke execute on function public.duel_challenge(text, date) from public, anon;
revoke execute on function public.duel_respond(uuid, boolean) from public, anon;
revoke execute on function public.duel_cancel(uuid) from public, anon;
revoke execute on function public.duel_overview(date) from public, anon;
revoke execute on function public.duel_detail(uuid, date) from public, anon;
revoke execute on function public.duel_finish(date) from public, anon;
revoke execute on function public.duel_friends(date) from public, anon;
revoke execute on function public.duel_seen(uuid) from public, anon;
grant execute on function public.duel_challenge(text, date) to authenticated;
grant execute on function public.duel_respond(uuid, boolean) to authenticated;
grant execute on function public.duel_cancel(uuid) to authenticated;
grant execute on function public.duel_overview(date) to authenticated;
grant execute on function public.duel_detail(uuid, date) to authenticated;
grant execute on function public.duel_finish(date) to authenticated;
grant execute on function public.duel_friends(date) to authenticated;
grant execute on function public.duel_seen(uuid) to authenticated;


-- ---- 10. The bell and push ------------------------------------------------------
-- my_notifications() (notifications-migration.sql) with three more kinds:
-- duel_challenge (a friend's challenge waiting for you), duel_accepted (yours
-- was accepted) and duel_result (a duel you were in is settled). post_id null.
create or replace function public.my_notifications()
returns table (
    notification_type text,
    actor_username text,
    actor_name text,
    created_at timestamptz,
    post_id bigint
)
language sql
stable
security definer set search_path = ''
as $$
    with notifications as (
        select 'like'::text as notification_type, actor.username as actor_username,
               actor.name as actor_name, l.created_at, p.id as post_id
        from public.post_likes l
        join public.posts p on p.id = l.post_id
        join public.profiles actor on actor.id = l.user_id
        where p.user_id = auth.uid()
          and l.user_id <> auth.uid()
          and nullif(btrim(actor.username), '') is not null

        union all

        select 'reply'::text, actor.username, actor.name, r.created_at, p.id
        from public.post_replies r
        join public.posts p on p.id = r.post_id
        join public.profiles actor on actor.id = r.user_id
        where p.user_id = auth.uid()
          and r.user_id <> auth.uid()
          and nullif(btrim(actor.username), '') is not null

        union all

        select 'message'::text, actor.username, actor.name, m.created_at, null::bigint
        from public.messages m
        join public.profiles actor on actor.id = m.sender_id
        where m.recipient_id = auth.uid()
          and nullif(btrim(actor.username), '') is not null

        union all

        select 'friend_request'::text, actor.username, actor.name, f.created_at, null::bigint
        from public.friendships f
        join public.profiles actor on actor.id = f.requester_id
        where f.addressee_id = auth.uid()
          and f.status = 'pending'
          and nullif(btrim(actor.username), '') is not null

        union all

        select 'duel_challenge'::text, actor.username, actor.name, d.created_at, null::bigint
        from public.duels d
        join public.profiles actor on actor.id = d.challenger_id
        where d.opponent_id = auth.uid()
          and d.status = 'pending'
          and now() < public.duel_starts_at(d.week_start)
          and public.are_friends(auth.uid(), d.challenger_id)
          and nullif(btrim(actor.username), '') is not null

        union all

        select 'duel_accepted'::text, actor.username, actor.name, d.responded_at, null::bigint
        from public.duels d
        join public.profiles actor on actor.id = d.opponent_id
        where d.challenger_id = auth.uid()
          and d.status in ('accepted', 'settled')
          and d.responded_at is not null
          and nullif(btrim(actor.username), '') is not null

        union all

        select 'duel_result'::text, actor.username, actor.name, d.settled_at, null::bigint
        from public.duels d
        join public.profiles actor on actor.id = case when d.challenger_id = auth.uid() then d.opponent_id else d.challenger_id end
        where (d.challenger_id = auth.uid() or d.opponent_id = auth.uid())
          and d.status = 'settled'
          and nullif(btrim(actor.username), '') is not null
    )
    select n.notification_type, n.actor_username, n.actor_name, n.created_at, n.post_id
    from notifications n
    where auth.uid() is not null
    order by n.created_at desc, n.notification_type, n.actor_username
    limit 10;
$$;

revoke execute on function public.my_notifications() from public, anon;
grant execute on function public.my_notifications() to authenticated;

-- For the send-reminders Edge Function (service role), every 15 minutes:
-- first fixes the bars of duels whose week has started (so a profile changed
-- after Monday 00:00 UTC no longer moves them on the first read hours later),
-- then settles the duels whose lock has passed (so results go out even when
-- nobody opens the app): both newest week first, for up to cron_seconds in all
-- (at least one duel each), whatever p_limit is, and never more than half the
-- request's statement_timeout, so a long backlog cannot time the call out
-- (that would roll back every duel it settled). Then it lists up to p_limit
-- pushes not sent yet from the last two days, oldest first, to members with
-- reminders on and a push subscription. Call it again while it returns
-- p_limit rows. A duel that cannot be settled is logged (a warning in the
-- database log) and left for the next run, behind the newer ones, so it never
-- holds back everyone else's results. A friend's challenges for one week are
-- pushed once, however often they are cancelled and sent again.
create or replace function public.due_duel_pushes(p_limit integer default 200)
returns table (duel_id uuid, user_id uuid, kind text, message jsonb, subscriptions jsonb)
language plpgsql
security definer set search_path = ''
as $$
#variable_conflict use_column
declare
    d record;
    lim integer := least(greatest(coalesce(p_limit, 200), 1), 5000);
    budget interval := least(make_interval(secs => (public.duel_rules() ->> 'cron_seconds')::double precision),
                             nullif(current_setting('statement_timeout'), '0')::interval / 2);
    lock_days integer := (public.duel_rules() ->> 'lock_days')::integer;
    utc_today date := (now() at time zone 'UTC')::date;   -- a week has started when its Monday <= this
    t0 timestamptz := clock_timestamp();
begin
    for d in
        select x.id from public.duels x
         where x.status = 'accepted' and x.week_start <= utc_today
           and exists (select 1 from public.duel_sides s where s.duel_id = x.id and s.bar is null)
         order by x.week_start desc, x.id
    loop
        begin
            perform public.duel_fix_bars(d.id);
        exception when others then
            raise warning 'due_duel_pushes: duel % kept no bars: % (%)', d.id, sqlerrm, sqlstate;
        end;
        exit when clock_timestamp() - t0 > budget;
    end loop;
    for d in
        select x.id from public.duels x
         where x.status = 'accepted' and x.week_start <= utc_today - lock_days
         order by x.week_start desc, x.id
    loop
        begin
            perform public.duel_settle(d.id);
        exception when others then
            raise warning 'due_duel_pushes: duel % was not settled: % (%)', d.id, sqlerrm, sqlstate;
        end;
        exit when clock_timestamp() - t0 > budget;
    end loop;

    return query
    with due as (
        select x.id, x.opponent_id as uid, 'challenge'::text as kind, x.challenger_id as other, x.week_start,
               null::text as result, x.created_at as happened_at
          from public.duels x
         where x.status = 'pending' and x.created_at > now() - interval '2 days'
           and now() < public.duel_starts_at(x.week_start)
           and public.are_friends(x.challenger_id, x.opponent_id)
           and not exists (select 1 from public.duel_pushes pu join public.duels y on y.id = pu.duel_id
                            where pu.user_id = x.opponent_id and pu.kind = 'challenge'
                              and y.challenger_id = x.challenger_id and y.week_start = x.week_start)
        union all
        select x.id, x.challenger_id, 'accepted', x.opponent_id, x.week_start, null, x.responded_at
          from public.duels x
         where x.status in ('accepted', 'settled') and x.responded_at > now() - interval '2 days'
        union all
        select x.id, a.user_id, 'result', case when a.user_id = x.challenger_id then x.opponent_id else x.challenger_id end,
               x.week_start, a.result, x.settled_at
          from public.duels x
          join public.duel_awards a on a.duel_id = x.id
         where x.status = 'settled' and x.settled_at > now() - interval '2 days'
    ), named as (
        select due.*, coalesce(nullif(split_part(btrim(o.name), ' ', 1), ''), o.username, 'Your friend') as first_name
          from due
          join public.profiles me on me.id = due.uid and me.notifications_enabled
          join public.profiles o on o.id = due.other
         where exists (select 1 from public.push_subscriptions s where s.user_id = due.uid)
           and not exists (select 1 from public.duel_pushes pu where pu.duel_id = due.id and pu.user_id = due.uid and pu.kind = due.kind)
         order by due.happened_at, due.id, due.kind, due.uid
         limit lim
    )
    select n.id, n.uid, n.kind,
           jsonb_build_object(
               'title', case n.kind
                   when 'challenge' then n.first_name || ' wants a duel'
                   when 'accepted' then n.first_name || ' accepted your duel'
                   else case n.result when 'won' then 'You won your duel' when 'lost' then n.first_name || ' won your duel'
                                      when 'draw' then 'Your duel was a draw' else 'Your duel is over' end end,
               'body', case n.kind
                   when 'challenge' then 'Next week, ' || to_char(n.week_start, 'DD/MM') || ' to ' || to_char(n.week_start + 6, 'DD/MM') || '. Answer on Home.'
                   when 'accepted' then 'It starts Monday ' || to_char(n.week_start, 'DD/MM') || '.'
                   else 'See how the week went.' end,
               'tag', 'duel-' || n.kind || '-' || n.id::text,
               'url', case n.kind when 'challenge' then '/html/home.html' else '/html/duels.html' end),
           (select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
              from public.push_subscriptions s where s.user_id = n.uid)
      from named n
     order by n.happened_at, n.id, n.kind, n.uid;
end;
$$;

-- The pushes that went out: [{duel_id, user_id, kind}]. Items for a duel or a
-- member that no longer exists are skipped.
create or replace function public.mark_duel_pushed(p_items jsonb)
returns void
language sql
security definer set search_path = ''
as $$
    insert into public.duel_pushes (duel_id, user_id, kind)
    select i.duel_id, i.user_id, i.kind
      from (select (e ->> 'duel_id')::uuid as duel_id, (e ->> 'user_id')::uuid as user_id, e ->> 'kind' as kind
              from jsonb_array_elements(case when jsonb_typeof(p_items) = 'array' then p_items else '[]'::jsonb end) e) i
     where i.kind in ('challenge', 'accepted', 'result')
       and exists (select 1 from public.duels x where x.id = i.duel_id)
       and exists (select 1 from auth.users u where u.id = i.user_id)
    on conflict do nothing;
$$;

revoke execute on function public.due_duel_pushes(integer) from public, anon, authenticated;
revoke execute on function public.mark_duel_pushed(jsonb) from public, anon, authenticated;
grant execute on function public.due_duel_pushes(integer) to service_role;
grant execute on function public.mark_duel_pushed(jsonb) to service_role;

notify pgrst, 'reload schema';
