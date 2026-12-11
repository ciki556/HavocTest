-- ==========================================================================
-- Ranked: rank points (RP), yearly seasons, ranks and the top 100
-- ==========================================================================
-- The same text is ranked-migration.sql and the Ranked section of schema.sql.
-- As a migration: run it in the Supabase SQL editor after schema.sql and
-- duels-migration.sql, then ranked-part2-migration.sql. Safe to run again.
-- The placement reads Duels' strength functions and ranked_duel_award() marks
-- the duel's own award row: run duels-migration.sql first.
--
-- A season is an ISO year of Monday-to-Sunday weeks (Season 2027 runs from
-- Monday 04/01/2027 to Sunday 02/01/2028). The first season, the Preseason,
-- starts on the Monday of the week this file first ran.
--
-- Rank RP is worked out from what the database already holds, the way the
-- streak is, so the same logs always give the same answer:
--   a workout day        8 RP with sets logged, 1 RP when only ticked off
--   a kept week          20 RP when you train on 2 days of a week, with sets
--                        logged on at least one; paid on the second day
--   awards               duels (later runs and events), in ranked_awards,
--                        written by the function that settles them
--   a skipped day        with a plan: a training day (or a session moved
--                        there) that passed with no workout and no holiday;
--                        without one: every third day in a row without
--                        training. Once you have a rank each costs 8 RP
--                        below Diamond and 16 RP from Diamond up, at the
--                        rank held when it is charged. RP stops at 0 and the
--                        rank follows RP down. A week with no workout and no
--                        holiday day counts as at least three, for a week
--                        you held a rank from its Monday (the extra ones
--                        are charged on its Sunday). Days before
--                        ranked_config.skips_from are never charged.
-- Ranked opens 7 x 24 hours after the account was made (accounts from before
-- ranked_config.lock_from are never locked). Until then nothing earns RP;
-- workouts still count towards the rank. With Ranked open and 3 workouts in
-- the season you are placed once by strength, Bronze to Platinum, from the
-- big lifts of the last 8 weeks, and your RP is raised to that rank's line.
-- Olympian is a place, not a line: the best 100 Universals in the top 100.
-- Every season starts at 0 and places again.
-- Daily tasks, full weeks and achievements earn nothing and never count for
-- the rank.
-- Equal RP: whoever got there first is ahead, then who was placed first,
-- then who joined first. Members an admin hides show as Unranked to others.
--
-- ranked_members keeps each member's last answer so the top 100 can be read
-- without working everyone out; my_rank(), ranked_leaderboard() and
-- rank_badges() bring the rows they show up to date first. A season is
-- closed (final rank and place kept) from the Wednesday after it ends, by
-- the member's date and the server's alike: its last Sunday can still be
-- ticked off on the Monday, and Duels pays that week's duels on the Tuesday.
--
-- The hooks the other sections call, all internal:
--   ranked_settle(user, today)   after a workout grant and in my_streak()
--   ranked_duel_award(...)       once per side of a settled duel
--   ranked_award(...)            runs and events, later
--   ranked_is_placed(user)       the referral gate
-- Inside: ranked_unlocks_at(), ranked_first_day() and ranked_open() are the
-- lock; ranked_strength() and ranked_placement() the first rank.
-- A saved week (the shop) is a holiday row: the walk reads it like any
-- holiday. A request that pays two members (a duel) awards and settles them
-- in user id order.
-- ==========================================================================

-- When ranks started: the Monday of the week this file first ran.
create table if not exists public.ranked_config (
    id boolean primary key default true check (id),
    first_day date not null
);
alter table public.ranked_config enable row level security;
revoke all privileges on table public.ranked_config from public, anon, authenticated;
insert into public.ranked_config (id, first_day)
values (true, current_date - (extract(isodow from current_date)::integer - 1))
on conflict (id) do nothing;
-- The two "not before" dates, each set once by the first run of these rules
-- (the end of this section).
alter table public.ranked_config add column if not exists lock_from timestamptz;   -- accounts made before it are never locked
alter table public.ranked_config add column if not exists skips_from date;         -- skipped days before it cost nothing

-- Every number the rules use, in one place. lines and skip_cost follow ladder; place_scores follows its first ranks.
--   skip_free, skip_cap, safe_days   the older rules, off: a free first skipped
--                 day a week (1), at most this many charged a week (2), no
--                 drop below the rank's line while trained in the last days (14)
--   idle_skips    a week with no workout and no holiday counts as at least
--                 this many skipped days
--   lock_days     days after an account is made before Ranked opens (0: no lock)
--   placement     workouts in the season before a rank
--   place_scores  the strength score where each first rank starts; its length
--                 is the cap (four numbers: never above Platinum); one number
--                 turns placement by strength off
--   place_lifts, place_sets, place_typo, place_unsure   ranked_strength()
create or replace function public.ranked_rules()
returns jsonb
language sql
immutable
set search_path = ''
as $$
    select '{
        "ladder": ["bronze", "silver", "gold", "platinum", "emerald", "diamond", "master", "grandmaster", "universal"],
        "lines": [0, 400, 900, 1800, 2450, 3000, 3350, 3750, 4000],
        "skip_cost": [8, 8, 8, 8, 8, 16, 16, 16, 16],
        "workout_sets": 8, "workout_tick": 1,
        "kept_rp": 20, "kept_days": 2, "kept_set_days": 1,
        "skip_free": 0, "skip_cap": 7, "safe_days": 0, "idle_skips": 3,
        "lock_days": 7,
        "placement": 3, "place_each_season": true,
        "place_scores": [1, 1.35, 1.8, 2.2], "place_lifts": 3, "place_sets": 2, "place_typo": 5,
        "place_unsure": "silver",
        "olympians": 100,
        "duel_finish": 10, "duel_per": 50, "duel_bonus_wins": 12
    }'::jsonb;
$$;

-- The Monday a season starts on: the Monday of ISO week 1 of that year.
create or replace function public.ranked_season_start(p_year integer)
returns date
language sql
immutable
set search_path = ''
as $$
    select make_date(p_year, 1, 4) - (extract(isodow from make_date(p_year, 1, 4))::integer - 1);
$$;

-- The first day that counts in a season: its Monday, or the day ranks began.
create or replace function public.ranked_season_first_day(p_year integer)
returns date
language sql
stable
security definer set search_path = ''
as $$
    select greatest(public.ranked_season_start(p_year),
                    coalesce((select c.first_day from public.ranked_config c), public.ranked_season_start(p_year)));
$$;

-- {year, name, starts_on, ends_on} for the pages.
create or replace function public.ranked_season_info(p_year integer)
returns jsonb
language sql
stable
security definer set search_path = ''
as $$
    select jsonb_build_object(
        'year', p_year,
        'name', case when p_year <= 2026 then 'Preseason' else 'Season ' || p_year end,
        'starts_on', public.ranked_season_first_day(p_year),
        'ends_on', public.ranked_season_start(p_year + 1) - 1);
$$;

-- The ladder rank (bronze .. universal) an RP total sits in.
create or replace function public.ranked_rank_for(p_rp integer)
returns text
language sql
immutable
set search_path = ''
as $$
    select (public.ranked_rules() -> 'ladder') ->> (
        (select count(*) from jsonb_array_elements_text(public.ranked_rules() -> 'lines') v
          where v::integer <= greatest(coalesce(p_rp, 0), 0))::integer - 1);
$$;

revoke execute on function public.ranked_rules() from public, anon;
revoke execute on function public.ranked_season_start(integer) from public, anon;
revoke execute on function public.ranked_season_first_day(integer) from public, anon, authenticated;
revoke execute on function public.ranked_season_info(integer) from public, anon, authenticated;
revoke execute on function public.ranked_rank_for(integer) from public, anon;


-- Each member's season, as last worked out (one row per member and season).
create table if not exists public.ranked_members (
    user_id uuid not null references auth.users (id) on delete cascade,
    season integer not null,
    rp integer not null default 0 check (rp >= 0),
    rank text not null default 'unranked',
    best text not null default 'unranked',
    workouts integer not null default 0,
    placed_on date,
    rp_since date,                         -- the day RP last changed: ties go to whoever got there first
    earned integer not null default 0,     -- every RP gained this season, before skipped days and without the placement
    lost integer not null default 0,       -- RP skipped days took
    last_workout date,
    week jsonb not null default '{}'::jsonb,  -- this week, for the Ranked page
    settled_on date,                       -- the member's "today" when this was worked out
    settled_at timestamptz,
    closed boolean not null default false, -- the season is over and final_* are set
    final_rank text,
    final_position integer,
    primary key (user_id, season),
    check (rank in ('unranked', 'bronze', 'silver', 'gold', 'platinum', 'emerald', 'diamond', 'master', 'grandmaster', 'universal')),
    check (best in ('unranked', 'bronze', 'silver', 'gold', 'platinum', 'emerald', 'diamond', 'master', 'grandmaster', 'universal'))
);
create index if not exists ranked_members_board_idx on public.ranked_members (season, rp desc);
alter table public.ranked_members enable row level security;
revoke all privileges on table public.ranked_members from public, anon, authenticated;
-- rp = earned + placed_rp - lost.
alter table public.ranked_members add column if not exists placed_rp integer not null default 0;  -- RP the placement added this season

-- RP that comes from outside the training days: duels now, runs and events
-- later. Written only by ranked_award() / ranked_duel_award(), once per ref.
create table if not exists public.ranked_awards (
    id bigint generated always as identity primary key,
    user_id uuid not null references auth.users (id) on delete cascade,
    season integer not null,
    awarded_on date not null,
    source text not null check (source in ('duel', 'run', 'event')),
    ref text not null check (char_length(ref) between 1 and 120),
    rp integer not null check (rp between 0 and 1000),
    opponent uuid references auth.users (id) on delete set null,
    bonus boolean not null default false,  -- a duel paid with the win bonus
    created_at timestamptz not null default now(),
    unique (user_id, source, ref)
);
create index if not exists ranked_awards_day_idx on public.ranked_awards (user_id, season, awarded_on);
alter table public.ranked_awards enable row level security;
revoke all privileges on table public.ranked_awards from public, anon, authenticated;
revoke all privileges on sequence public.ranked_awards_id_seq from public, anon, authenticated;

-- Members an admin keeps out of the top 100 (faked logs). They keep their rank
-- for themselves; everyone else sees them as Unranked (rank_badges).
create table if not exists public.ranked_hidden (
    user_id uuid primary key references auth.users (id) on delete cascade,
    hidden_by uuid references auth.users (id) on delete set null,
    hidden_at timestamptz not null default now()
);
alter table public.ranked_hidden enable row level security;
revoke all privileges on table public.ranked_hidden from public, anon, authenticated;

-- When Ranked opened for a member who came in under the lock: written once.
create table if not exists public.ranked_starts (
    user_id uuid primary key references auth.users (id) on delete cascade,
    unlocks_at timestamptz not null,    -- auth.users.created_at + lock_days x 24 hours
    first_day date not null,            -- the member's date at that moment: the first day that counts
    created_at timestamptz not null default now()
);
alter table public.ranked_starts enable row level security;
revoke all privileges on table public.ranked_starts from public, anon, authenticated;

-- The rank a member's season starts at, from their lifts: one row per member and season, written once.
create table if not exists public.ranked_placements (
    user_id uuid not null references auth.users (id) on delete cascade,
    season integer not null,
    rank text not null check (rank in ('bronze', 'silver', 'gold', 'platinum', 'emerald', 'diamond', 'master', 'grandmaster', 'universal')),
    score numeric(5, 3) not null,                -- 1.000 (nothing to read) to 2.600, as measured
    unsure boolean not null default false,       -- kilograms or pounds could not be told: the rank was held at place_unsure
    lifts jsonb not null default '[]'::jsonb,    -- the lifts that counted, best first: [{lift, level, sets}]
    facts jsonb not null default '{}'::jsonb,    -- what was read: {from, to, bodyweight, gender, age, pounds, logged}
    placed_on date not null,                     -- the member's date when it was worked out
    created_at timestamptz not null default now(),
    primary key (user_id, season)
);
alter table public.ranked_placements enable row level security;
revoke all privileges on table public.ranked_placements from public, anon, authenticated;


-- One member's ranked rows are only ever written under this lock, so two
-- requests cannot work the same member out at once. p_wait false only tries:
-- the leaderboard and the badges use that for other members, so they never
-- wait on one another (and so cannot deadlock); they skip whoever is busy.
create or replace function public.ranked_lock(p_user uuid, p_wait boolean)
returns boolean
language plpgsql
security definer set search_path = ''
as $$
begin
    if p_user is null then return false; end if;
    if p_wait then
        perform pg_advisory_xact_lock(hashtextextended('ranked:' || p_user::text, 0));
        return true;
    end if;
    return pg_try_advisory_xact_lock(hashtextextended('ranked:' || p_user::text, 0));
end;
$$;

revoke execute on function public.ranked_lock(uuid, boolean) from public, anon, authenticated;


-- The lock: Ranked opens lock_days x 24 hours after the account was made
-- (auth.users.created_at, which no member can write), by the server's clock.
-- The moment it opens (or opened) for a member, or null when the lock never
-- applied to them: an account from before ranked_config.lock_from, or a gap
-- in the data (nobody is locked by one). Once the member's first counted day
-- is stored the stored moment answers, so a later change of lock_days never
-- locks again a member whose RP already counts. Hours, not days: a session
-- time zone can never make it 167 or 169.
create or replace function public.ranked_unlocks_at(p_user uuid)
returns timestamptz
language sql
stable
security definer set search_path = ''
as $$
    select coalesce(
        (select s.unlocks_at from public.ranked_starts s where s.user_id = p_user),
        (select u.created_at + make_interval(hours => 24 * (public.ranked_rules() ->> 'lock_days')::integer)
           from auth.users u
          where u.id = p_user
            and (public.ranked_rules() ->> 'lock_days')::integer > 0
            and u.created_at >= (select c.lock_from from public.ranked_config c)));
$$;

-- The first day that counts for a member who came in under the lock: null
-- when never locked (the season's own first day applies), 'infinity' while
-- still locked. Else the stored day, or, between the unlock and the first
-- settle, the day that settle will store: the member's own date at the
-- unlock moment (the sum member_today() makes for now).
create or replace function public.ranked_first_day(p_user uuid)
returns date
language sql
stable
security definer set search_path = ''
as $$
    select coalesce(
        (select s.first_day from public.ranked_starts s where s.user_id = p_user),
        (select case when now() < x.opens then 'infinity'::date
                     else ((x.opens at time zone 'utc') + make_interval(mins => coalesce(
                              (select p.utc_offset_minutes from public.profiles p where p.id = p_user), 0)::integer))::date end
           from (select public.ranked_unlocks_at(p_user) as opens) x
          where x.opens is not null));
$$;

-- Stores a member's first counted day once the lock is over: once, so a
-- stored time zone that moves afterwards (summer time, travel, a forged
-- offset) never changes which days counted. Called under ranked_lock().
create or replace function public.ranked_open(p_user uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
    opens timestamptz;
begin
    if exists (select 1 from public.ranked_starts s where s.user_id = p_user) then return; end if;
    opens := public.ranked_unlocks_at(p_user);
    if opens is null or now() < opens then return; end if;
    insert into public.ranked_starts (user_id, unlocks_at, first_day)
    values (p_user, opens, public.ranked_first_day(p_user))
    on conflict (user_id) do nothing;
end;
$$;

revoke execute on function public.ranked_unlocks_at(uuid) from public, anon, authenticated;
revoke execute on function public.ranked_first_day(uuid) from public, anon, authenticated;
revoke execute on function public.ranked_open(uuid) from public, anon, authenticated;


-- The placement score: {score, rank, unsure, lifts, facts} for a member on a
-- day, from the big lifts logged in the 8 weeks up to and including it, read
-- through Duels' strength model (duel_profile(), duel_scale() and
-- duel_lift_levels(): never a copy of the standards).
--   A lift counts with place_sets sets or more. Above place_typo times its
--   standard it is a slip and is left out; else it counts between 1 and
--   Duels' level_max. A profile in kilograms is read as typed; one in pounds
--   the way Duels reads it, and when that does not settle the unit of a lift
--   that counts, the start is held at place_unsure (the score stays as
--   measured).
--   score   the geometric mean of the best place_lifts lifts; a missing one
--           counts as 1, so less data never gives more
--   rank    the last of place_scores the score reaches
--   lifts   the lifts that counted, best first: [{lift, level, sets}]
--   facts   what was read: {from, to, bodyweight, gender, age, pounds, logged}
create or replace function public.ranked_strength(p_user uuid, p_day date)
returns jsonb
language plpgsql
stable
security definer set search_path = ''
as $$
declare
    rules jsonb := public.ranked_rules();
    duel jsonb := public.duel_rules();
    ladder text[] := array(select j.x from jsonb_array_elements_text(rules -> 'ladder') with ordinality j(x, n) order by j.n);
    n_lifts integer := (rules ->> 'place_lifts')::integer;
    prof jsonb := public.duel_profile(p_user, p_day + 1);
    bw numeric := (prof ->> 'bodyweight')::numeric;
    read_from date := p_day - (7 * (duel ->> 'strength_weeks')::integer - 1);
    in_lbs boolean := coalesce((select p.weight_unit = 'lbs' from public.profiles p where p.id = p_user), false);
    taken jsonb;
    v_log numeric;                     -- the sum of ln(level) over the lifts taken
    v_unsure boolean;
    v_pounds boolean;
    v_logged integer;
    v_score numeric;
    v_place integer;
begin
    with levels as materialized (
        select x.big, x.sets, x.pounds, case when in_lbs then x.level else x.level_kg end as lv
          from public.duel_lift_levels(p_user, read_from, p_day, now(), bw, public.duel_scale(prof)) x
    ), counted as (
        select l.big, l.sets,
               least((duel ->> 'level_max')::numeric, greatest(1, l.lv)) as level,
               in_lbs and l.big <> 'pull-up' and not l.pounds as unit_unknown
          from levels l
         where l.sets >= (rules ->> 'place_sets')::integer and l.lv <= (rules ->> 'place_typo')::numeric
    ), best as (
        select c.big, c.sets, c.level, c.unit_unknown, row_number() over (order by c.level desc, c.big collate "C") as place
          from counted c
    )
    select coalesce((select jsonb_agg(jsonb_build_object('lift', b.big, 'level', round(b.level, 3), 'sets', b.sets) order by b.place)
                       from best b where b.place <= n_lifts), '[]'::jsonb),
           coalesce((select sum(ln(b.level)) from best b where b.place <= n_lifts), 0),
           coalesce((select bool_or(b.unit_unknown) from best b where b.place <= n_lifts), false),
           coalesce((select bool_or(l.pounds) from levels l), false),
           (select count(*)::integer from levels l)
      into taken, v_log, v_unsure, v_pounds, v_logged;

    v_score := round(exp(v_log / n_lifts), 3);
    select greatest(1, count(*))::integer into v_place
      from jsonb_array_elements_text(rules -> 'place_scores') j(x) where j.x::numeric <= v_score;
    if v_unsure then
        v_place := least(v_place, coalesce(array_position(ladder, rules ->> 'place_unsure'), v_place));
    end if;
    return jsonb_build_object(
        'score', v_score, 'rank', ladder[v_place], 'unsure', v_unsure, 'lifts', taken,
        'facts', jsonb_build_object('from', read_from, 'to', p_day, 'bodyweight', bw, 'gender', prof ->> 'gender',
                                    'age', (prof ->> 'age')::integer, 'pounds', v_pounds, 'logged', v_logged));
end;
$$;

-- The rank a member's season starts at, or null when no placement applies to
-- that season. The stored row; else, for the season p_today is in, worked
-- out now with ranked_strength() and stored: once, so logging, deleting or
-- editing anything afterwards never changes it.
--   place_scores with one number   null: placement by strength is off
--   place_each_season false        only a member's first row ever counts,
--                                  and no second one is made
--   p_today null                   reads only (my_rank()): the walk, under
--                                  the member's lock, is what works it out
-- A placement that cannot be worked out never breaks the walk: a warning,
-- nothing stored, tried again at the next settle.
create or replace function public.ranked_placement(p_user uuid, p_season integer, p_today date)
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
    rules jsonb := public.ranked_rules();
    v_first integer;
    v_rank text;
    read jsonb;
begin
    if p_user is null or p_season is null or jsonb_array_length(rules -> 'place_scores') < 2 then return null; end if;
    if not (rules ->> 'place_each_season')::boolean then
        select min(p.season) into v_first from public.ranked_placements p where p.user_id = p_user;
        if v_first <> p_season then return null; end if;
    end if;
    select p.rank into v_rank from public.ranked_placements p where p.user_id = p_user and p.season = p_season;
    if found then return v_rank; end if;
    if p_today is null or p_season <> extract(isoyear from p_today)::integer then return null; end if;
    begin
        read := public.ranked_strength(p_user, p_today);
        insert into public.ranked_placements (user_id, season, rank, score, unsure, lifts, facts, placed_on)
        values (p_user, p_season, read ->> 'rank', (read ->> 'score')::numeric, (read ->> 'unsure')::boolean,
                read -> 'lifts', read -> 'facts', p_today)
        on conflict (user_id, season) do nothing;
    exception when others then
        raise warning 'ranked_placement: no placement for % in season %: % (%)', p_user, p_season, sqlerrm, sqlstate;
        return null;
    end;
    return (select p.rank from public.ranked_placements p where p.user_id = p_user and p.season = p_season);
end;
$$;

revoke execute on function public.ranked_strength(uuid, date) from public, anon, authenticated;
revoke execute on function public.ranked_placement(uuid, integer, date) from public, anon, authenticated;


-- One member's season, worked out from the start: the walk. p_today is the
-- member's own date; days before it are final enough to charge, today never
-- is. Writes the ranked_members row and returns it; its best (the season's
-- best rank so far) never goes down. Days before the member's first counted
-- day (the lock) earn nothing; the placement's floor is applied on the walk's
-- own placement day and kept apart in placed_rp.
-- There is no ledger of charges: every call works the whole season out from
-- the logs and writes the result over the row, under the member's lock, so a
-- refresh, a second device or a changed time zone can never charge a day
-- twice. p_today enters once, as "is this day over".
create or replace function public.ranked_walk(p_user uuid, p_season integer, p_today date)
returns public.ranked_members
language plpgsql
security definer set search_path = ''
as $$
declare
    rules jsonb := public.ranked_rules();
    ladder text[];
    lines integer[];
    costs integer[];
    w_sets integer := (rules ->> 'workout_sets')::integer;
    w_tick integer := (rules ->> 'workout_tick')::integer;
    kept_rp integer := (rules ->> 'kept_rp')::integer;
    kept_days integer := (rules ->> 'kept_days')::integer;
    kept_set_days integer := (rules ->> 'kept_set_days')::integer;
    skip_free integer := (rules ->> 'skip_free')::integer;
    skip_cap integer := (rules ->> 'skip_cap')::integer;
    safe_days integer := (rules ->> 'safe_days')::integer;
    idle_skips integer := (rules ->> 'idle_skips')::integer;
    placement integer := (rules ->> 'placement')::integer;
    s date;
    e date;
    t date;
    this_week date;
    first_on date;                     -- the member's first counted day (the lock): null never locked, 'infinity' still locked
    counts_from date;                  -- the first day that earns
    skips_from date;                   -- skipped days before it cost nothing
    lays jsonb;
    lay_n integer := 0;
    lay_at integer := 0;
    lay_now jsonb := null;
    moved_to date[];
    forgiven date[];
    holidays date[];
    r record;
    a jsonb;
    k integer;
    no_plan boolean;
    due boolean;                       -- no plan: the third day in a row without training
    near1 boolean := false;            -- a workout or a due day the day before
    near2 boolean := false;            -- and two days before
    v_rp integer := 0;
    v_earned integer := 0;
    v_lost integer := 0;
    v_lift integer := 0;               -- RP the placement added
    v_workouts integer := 0;
    v_placed date;
    v_last date;
    v_since date;
    v_rank integer := 0;
    v_best integer := 0;
    wk_days integer := 0;
    wk_sets integer := 0;
    wk_kept boolean := false;
    wk_skips integer := 0;
    wk_costed integer := 0;
    wk_holiday boolean := false;       -- a booked holiday day this week
    items jsonb := '[]'::jsonb;
    start_rank text;                   -- the rank the placement starts the season at
    start_line integer;
    planned boolean;
    missed integer;                    -- today's own costed skipped day (0 or 1)
    charges integer;                   -- costed skipped days charged today
    gain integer;
    take integer;
    cost integer;
    floor_rp integer;
    new_rank text;
    new_best text;
    new_week jsonb;
    result public.ranked_members;
begin
    if p_user is null or p_season is null or p_today is null then return null; end if;
    perform public.ranked_lock(p_user, true);

    s := public.ranked_season_first_day(p_season);
    e := public.ranked_season_start(p_season + 1) - 1;
    t := least(p_today, e);
    this_week := p_today - (extract(isodow from p_today)::integer - 1);
    first_on := public.ranked_first_day(p_user);
    counts_from := greatest(s, coalesce(first_on, s));
    skips_from := coalesce((select g.skips_from from public.ranked_config g), s);

    select array_agg(j.x order by j.n) into ladder from jsonb_array_elements_text(rules -> 'ladder') with ordinality j(x, n);
    select array_agg(j.x::integer order by j.n) into lines from jsonb_array_elements_text(rules -> 'lines') with ordinality j(x, n);
    select array_agg(j.x::integer order by j.n) into costs from jsonb_array_elements_text(rules -> 'skip_cost') with ordinality j(x, n);

    if t >= s then
        -- Every layout up to the last day walked, oldest first (as streak_for).
        select coalesce(jsonb_agg(jsonb_build_object('from', tl.effective_from, 'layout', to_jsonb(tl.layout))
                                  order by tl.effective_from), '[]'::jsonb)
          into lays
          from public.training_layouts tl
         where tl.user_id = p_user and tl.effective_from <= t;
        lay_n := jsonb_array_length(lays);

        -- Moved sessions, as streak_for() counts them: a move is live while
        -- its new date is a rest day in the plan and the session there is
        -- done, or still ahead and no more than three weeks after the
        -- original. A live move makes the new date a training day and
        -- forgives the original. Only moves that touch this season's days
        -- can matter, and one still ahead counts only inside the season, so
        -- a session moved into the next season cannot hold a day open past
        -- the close (done there, it still counts, as for the streak).
        select coalesce(array_agg(m.rescheduled_date), '{}'), coalesce(array_agg(m.original_date), '{}')
          into moved_to, forgiven
          from public.calendar_reschedules m
         where m.user_id = p_user
           and isfinite(m.original_date) and isfinite(m.rescheduled_date)
           and (m.original_date between s and t or m.rescheduled_date between s and t)
           and not coalesce((public.layout_on(p_user, m.rescheduled_date))[extract(isodow from m.rescheduled_date)::integer], false)
           and ((m.rescheduled_date <= p_today
                 and exists (select 1 from public.calendar_logs c
                              where c.user_id = p_user and c.log_date = m.rescheduled_date and c.workout_done))
                or (m.rescheduled_date >= p_today and m.rescheduled_date <= e
                    and m.rescheduled_date - m.original_date <= 21));

        -- Every booked holiday day of the days walked (cancelled ones do not count).
        select coalesce(array_agg(sp.starts_on + g.i), '{}') into holidays
          from public.shop_purchases sp
         cross join lateral generate_series(0, sp.days - 1) as g(i)
         where sp.user_id = p_user and sp.item = 'holiday' and sp.cancelled_at is null
           and sp.starts_on <= t and sp.starts_on + sp.days - 1 >= s - 16;

        -- Day by day, from 16 days before the season (for the last workout
        -- and the no-plan rule) to its last day so far. The days with sets
        -- are found one index probe per day (a loose index scan), so a
        -- member with very many sets on a day costs no more than any other.
        for r in
            select (s - 16) + g.i as d,
                   c.log_date is not null as done,
                   c.log_date is not null and c.log_date = any (sd.days) as sets,
                   aw.list as awards
              from generate_series(0, t - (s - 16)) as g(i)
              left join public.calendar_logs c
                     on c.user_id = p_user and c.log_date = (s - 16) + g.i and c.workout_done
              cross join (select array(
                  with recursive d as (
                      (select x.log_date from public.set_logs x
                        where x.user_id = p_user and x.log_date >= s
                        order by x.log_date limit 1)
                      union all
                      select (select x.log_date from public.set_logs x
                               where x.user_id = p_user and x.log_date > d.log_date
                               order by x.log_date limit 1)
                        from d
                       where d.log_date <= t)
                  select d.log_date from d where d.log_date <= t) as days) sd
              left join (select x.awarded_on,
                                jsonb_agg(jsonb_build_object('kind', x.source, 'rp', x.rp) order by x.id) as list
                           from public.ranked_awards x
                          where x.user_id = p_user and x.season = p_season and x.rp > 0
                            and x.awarded_on between s and t
                          group by x.awarded_on) aw
                     on aw.awarded_on = (s - 16) + g.i
             order by g.i
        loop
            -- Step to the layout that was in force on this day.
            while lay_at < lay_n and (lays -> lay_at ->> 'from')::date <= r.d loop
                lay_now := lays -> lay_at;
                lay_at := lay_at + 1;
            end loop;

            -- No plan: every third day in a row without training is due.
            no_plan := not coalesce(jsonb_typeof(lay_now -> 'layout') = 'array', false);
            due := no_plan and not r.done and not (r.d = any(holidays)) and not near1 and not near2;

            -- Workouts count towards the rank from the season's first day,
            -- locked days included; they earn from the first counted day.
            if r.d >= s and r.done then v_workouts := v_workouts + 1; end if;

            if r.d >= counts_from then
                if r.d = counts_from or extract(isodow from r.d) = 1 then
                    wk_days := 0; wk_sets := 0; wk_kept := false; wk_skips := 0; wk_costed := 0; wk_holiday := false;
                end if;
                if r.d = any(holidays) then wk_holiday := true; end if;

                if r.done then
                    gain := case when r.sets then w_sets else w_tick end;
                    v_rp := v_rp + gain;
                    v_earned := v_earned + gain;
                    v_since := r.d;
                    if r.d >= this_week then
                        items := items || jsonb_build_object('d', r.d, 'kind', case when r.sets then 'workout' else 'tick' end, 'rp', gain);
                    end if;
                    wk_days := wk_days + 1;
                    if r.sets then wk_sets := wk_sets + 1; end if;
                    if not wk_kept and wk_days >= kept_days and wk_sets >= kept_set_days then
                        wk_kept := true;
                        v_rp := v_rp + kept_rp;
                        v_earned := v_earned + kept_rp;
                        if r.d >= this_week then
                            items := items || jsonb_build_object('d', r.d, 'kind', 'week', 'rp', kept_rp);
                        end if;
                    end if;
                end if;

                if r.awards is not null then
                    for k in 0 .. jsonb_array_length(r.awards) - 1 loop
                        a := r.awards -> k;
                        gain := (a ->> 'rp')::integer;
                        v_rp := v_rp + gain;
                        v_earned := v_earned + gain;
                        v_since := r.d;
                        -- A duel lands on its week's Sunday but is paid after the
                        -- week, so last Sunday's duels are in this week's list.
                        if r.d >= this_week or (r.d = this_week - 1 and a ->> 'kind' = 'duel') then
                            items := items || jsonb_build_object('d', r.d, 'kind', a ->> 'kind', 'rp', gain);
                        end if;
                    end loop;
                end if;

                -- The placement day: the first counted day with the season's
                -- workouts behind it (it need not be a workout day). After the
                -- day's own RP, the placement raises RP to its rank's line; what
                -- it adds is kept apart from the RP earned.
                if v_placed is null and v_workouts >= placement then
                    v_placed := r.d;
                    start_rank := public.ranked_placement(p_user, p_season, p_today);
                    start_line := lines[array_position(ladder, start_rank)];
                    if start_line > v_rp then
                        v_lift := start_line - v_rp;
                        v_rp := start_line;
                        v_since := r.d;
                        if r.d >= this_week then
                            items := items || jsonb_build_object('d', r.d, 'kind', 'place', 'rp', v_lift, 'rank', start_rank);
                        end if;
                    end if;
                end if;

                if v_placed is not null then
                    v_rank := 1;
                    for k in 2 .. array_length(lines, 1) loop
                        if v_rp >= lines[k] then v_rank := k; end if;
                    end loop;
                    v_best := greatest(v_best, v_rank);
                end if;

                -- Skipped days, charged once the day is over and you have a rank
                -- (never on the placement day, never before skips_from): a
                -- training day with no workout, and on the Sunday of a week
                -- with no workout and no holiday day, as many more as make the
                -- week idle_skips skipped days, whatever the plan says (so a
                -- plan with one or two days cannot turn the cost off), for a
                -- week the rank was held from its Monday.
                if v_placed is not null and v_placed < r.d and r.d < p_today and r.d >= skips_from then
                    missed := 0;
                    if not r.done and not (r.d = any(holidays)) then
                        if no_plan then
                            planned := due;
                        else
                            planned := r.d = any(moved_to)
                                       or (coalesce((lay_now -> 'layout' ->> (extract(isodow from r.d)::integer - 1))::boolean, false)
                                           and not (r.d = any(forgiven)));
                        end if;
                        if planned then
                            wk_skips := wk_skips + 1;
                            if wk_skips <= skip_free then
                                if r.d >= this_week then
                                    items := items || jsonb_build_object('d', r.d, 'kind', 'skip', 'rp', 0, 'note', 'free');
                                end if;
                            elsif wk_costed >= skip_cap then
                                if r.d >= this_week then
                                    items := items || jsonb_build_object('d', r.d, 'kind', 'skip', 'rp', 0, 'note', 'cap');
                                end if;
                            else
                                missed := 1;
                            end if;
                        end if;
                    end if;
                    charges := missed;
                    if extract(isodow from r.d) = 7 and wk_days = 0 and not wk_holiday
                       and v_placed < r.d - 6 and r.d - 6 >= skips_from then
                        charges := charges + greatest(0, least(skip_cap, greatest(wk_skips, idle_skips) - skip_free) - wk_costed - missed);
                    end if;
                    -- Each charge is the price of the rank held at that moment,
                    -- and never more than is there: RP stops at 0.
                    for j in 1 .. charges loop
                        wk_costed := wk_costed + 1;
                        cost := costs[v_rank];
                        floor_rp := case when safe_days > 0 and v_last is not null and r.d - v_last <= safe_days
                                         then lines[v_rank] else 0 end;
                        take := least(cost, greatest(0, v_rp - floor_rp));
                        if take > 0 then
                            v_rp := v_rp - take;
                            v_lost := v_lost + take;
                            v_since := r.d;
                            v_rank := 1;
                            for k in 2 .. array_length(lines, 1) loop
                                if v_rp >= lines[k] then v_rank := k; end if;
                            end loop;
                        end if;
                        -- Last Sunday's charges are made on the Monday, so they are
                        -- in this week's list.
                        if r.d >= this_week or (r.d = this_week - 1 and take > 0) then
                            items := items || jsonb_build_object('d', r.d, 'kind', 'skip', 'rp', -take,
                                                                 'note', case when take < cost and safe_days > 0 then 'protected'
                                                                              when j > missed then 'inactive' end);
                        end if;
                    end loop;
                end if;
            end if;

            if r.done then v_last := r.d; end if;
            near2 := near1;
            near1 := r.done or due;
        end loop;
    end if;

    -- The row, locked, so two settles at once cannot write over each other.
    insert into public.ranked_members (user_id, season) values (p_user, p_season) on conflict do nothing;
    select m.* into result from public.ranked_members m
     where m.user_id = p_user and m.season = p_season for update;

    new_rank := case when v_placed is null then 'unranked' else ladder[v_rank] end;
    new_best := case when v_best = 0 then 'unranked' else ladder[v_best] end;
    -- The season's best rank only goes up: a workout unticked and ticked
    -- again must not say "New rank" twice.
    if coalesce(array_position(ladder, result.best), 0) > v_best then
        new_best := result.best;
    end if;
    new_week := case when p_today <= e
                     then jsonb_build_object('from', this_week, 'workouts', wk_days, 'kept', wk_kept, 'items', items)
                     else '{}'::jsonb end;
    -- Worked out already today with the same answer: the row stays as it is,
    -- so looking at the page again writes nothing.
    if result.settled_on = p_today
       and (result.rp, result.rank, result.best, result.workouts, result.placed_on, result.rp_since, result.earned,
            result.lost, result.placed_rp, result.last_workout, result.week)
           is not distinct from (v_rp, new_rank, new_best, v_workouts, v_placed, v_since, v_earned,
                                 v_lost, v_lift, v_last, new_week) then
        return result;
    end if;

    update public.ranked_members m
       set rp = v_rp,
           rank = new_rank,
           best = new_best,
           workouts = v_workouts,
           placed_on = v_placed,
           rp_since = v_since,
           earned = v_earned,
           lost = v_lost,
           placed_rp = v_lift,
           last_workout = v_last,
           week = new_week,
           settled_on = p_today,
           settled_at = now()
     where m.user_id = p_user and m.season = p_season
    returning * into result;
    return result;
end;
$$;

revoke execute on function public.ranked_walk(uuid, integer, date) from public, anon, authenticated;


-- The top of a season, in order: placed members with a username who are not
-- hidden, by RP, then who got there first, then who was placed first, then
-- who joined first (profiles.created_at, which no member can change, unlike
-- a username). p_limit null lists everyone. Olympian: a Universal in the
-- first 100 places (Universals are always the top, since rank follows RP).
create or replace function public.ranked_top(p_season integer, p_limit integer)
returns table (user_id uuid, username text, avatar_url text, rp integer, rank text, place integer, olympian boolean)
language sql
stable
security definer set search_path = ''
as $$
    select b.user_id, b.username, b.avatar_url, b.rp, b.rank, b.place::integer,
           b.rank = 'universal' and b.place <= (public.ranked_rules() ->> 'olympians')::integer
      from (select x.user_id, x.username, x.avatar_url, x.rp, x.rank,
                   row_number() over (order by x.rp desc, x.since asc, x.placed_on asc, x.joined asc, x.user_id asc) as place
              from (select m.user_id, p.username, p.avatar_url, m.rp, m.rank, m.placed_on,
                           coalesce(m.rp_since, 'infinity'::date) as since, p.created_at as joined
                      from public.ranked_members m
                      join public.profiles p on p.id = m.user_id
                     where m.season = p_season
                       and m.placed_on is not null
                       and p.username is not null
                       and not exists (select 1 from public.ranked_hidden h where h.user_id = m.user_id)
                     order by m.rp desc, coalesce(m.rp_since, 'infinity'::date) asc, m.placed_on asc,
                              p.created_at asc, m.user_id asc
                     limit p_limit) x) b;
$$;

-- The whole board of a season (everyone listed), for checks and an optional
-- admin view. Nothing here reads it: closing counts places with ranked_place.
create or replace function public.ranked_board(p_season integer)
returns table (user_id uuid, username text, avatar_url text, rp integer, rank text, place integer, olympian boolean)
language sql
stable
security definer set search_path = ''
as $$
    select t.user_id, t.username, t.avatar_url, t.rp, t.rank, t.place, t.olympian
      from public.ranked_top(p_season, null) t;
$$;

-- One member's place on the board (null when not listed), by counting who
-- is ahead in the board's order, which reads only the rows above them.
create or replace function public.ranked_place(p_user uuid, p_season integer)
returns integer
language sql
stable
security definer set search_path = ''
as $$
    select (select count(*)::integer + 1
              from public.ranked_members m
              join public.profiles p on p.id = m.user_id
             where m.season = p_season
               and m.placed_on is not null
               and p.username is not null
               and not exists (select 1 from public.ranked_hidden h where h.user_id = m.user_id)
               and m.rp >= me.rp
               and (m.rp > me.rp
                    or (coalesce(m.rp_since, 'infinity'::date), m.placed_on, p.created_at, m.user_id)
                       < (me.since, me.placed_on, me.joined, me.user_id)))
      from (select m.user_id, m.rp, coalesce(m.rp_since, 'infinity'::date) as since, m.placed_on,
                   p.created_at as joined
              from public.ranked_members m
              join public.profiles p on p.id = m.user_id
             where m.user_id = p_user and m.season = p_season
               and m.placed_on is not null
               and p.username is not null
               and not exists (select 1 from public.ranked_hidden h where h.user_id = m.user_id)) me;
$$;

-- How many are listed, how many of them are Universal, and the RP of place
-- 100 when more than 100 are (the Olympian cut).
create or replace function public.ranked_stats(p_season integer)
returns table (total integer, universal integer, cut integer)
language sql
stable
security definer set search_path = ''
as $$
    select c.total, c.universal,
           case when c.universal > (public.ranked_rules() ->> 'olympians')::integer then
               (select t.rp from public.ranked_top(p_season, (public.ranked_rules() ->> 'olympians')::integer) t
                 where t.place = (public.ranked_rules() ->> 'olympians')::integer)
           end
      from (select count(*)::integer as total, (count(*) filter (where m.rank = 'universal'))::integer as universal
              from public.ranked_members m
              join public.profiles p on p.id = m.user_id
             where m.season = p_season
               and m.placed_on is not null
               and p.username is not null
               and not exists (select 1 from public.ranked_hidden h where h.user_id = m.user_id)) c;
$$;

revoke execute on function public.ranked_top(integer, integer) from public, anon, authenticated;
revoke execute on function public.ranked_board(integer) from public, anon, authenticated;
revoke execute on function public.ranked_place(uuid, integer) from public, anon, authenticated;
revoke execute on function public.ranked_stats(integer) from public, anon, authenticated;


-- A season is over: its place and rank are kept for good.
create or replace function public.ranked_close(p_user uuid, p_season integer)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
    v_place integer := public.ranked_place(p_user, p_season);
begin
    update public.ranked_members m
       set closed = true,
           final_position = v_place,
           final_rank = case when m.placed_on is null then 'unranked'
                             when m.rank = 'universal' and v_place <= (public.ranked_rules() ->> 'olympians')::integer
                                  then 'olympian'
                             else m.rank end
     where m.user_id = p_user and m.season = p_season;
end;
$$;

revoke execute on function public.ranked_close(uuid, integer) from public, anon, authenticated;


-- PART 2 HOOK. Bring one member up to date: work out last season again
-- while it is still open, and close it from the Wednesday after it ended
-- (the Monday can still tick off the Sunday, and Duels pays that week's
-- duels on the Tuesday), by the member's date and the server's alike, so a
-- date sent from ahead cannot close a season while others can still change
-- it; then work out this one. p_today is the member's date (their own
-- clock when null). The server's date is UTC's whatever time zone a request
-- asks for (PostgREST sets one from a "Prefer: timezone" header).
create or replace function public.ranked_settle(p_user uuid, p_today date default null)
returns public.ranked_members
language plpgsql
security definer set search_path = ''
set timezone = 'UTC'
as $$
declare
    today date := coalesce(p_today, public.member_today(p_user));
    y integer := extract(isoyear from today)::integer;
    old record;
begin
    if p_user is null or today is null or not exists (select 1 from public.profiles p where p.id = p_user) then
        return null;
    end if;
    perform public.ranked_lock(p_user, true);
    perform public.ranked_open(p_user);
    -- Last season leaves a row behind if anything was done in it (the loop
    -- below works it out).
    if not exists (select 1 from public.ranked_members m where m.user_id = p_user and m.season = y - 1)
       and exists (select 1 from public.calendar_logs c
                    where c.user_id = p_user and c.workout_done
                      and c.log_date between public.ranked_season_first_day(y - 1) and public.ranked_season_start(y) - 1) then
        insert into public.ranked_members (user_id, season) values (p_user, y - 1) on conflict do nothing;
    end if;
    for old in
        select m.season from public.ranked_members m
         where m.user_id = p_user and m.season < y and not m.closed
         order by m.season
    loop
        perform public.ranked_walk(p_user, old.season, today);
        if least(today, current_date) > public.ranked_season_start(old.season + 1) + 1 then
            perform public.ranked_close(p_user, old.season);
        end if;
    end loop;
    return public.ranked_walk(p_user, y, today);
end;
$$;

revoke execute on function public.ranked_settle(uuid, date) from public, anon, authenticated;


-- Brings the rows of a season that could be shown up to date, at most p_max
-- of them, highest RP first among the top p_rows: this season's rows not yet
-- worked out on the member's own today; last season's rows not yet worked
-- out since it ended (from its Monday, so the places it closes with are
-- taken from rows that are up to date), and not yet closed once they can be
-- (the Wednesday rule in ranked_settle). Members someone else is working out
-- right now are skipped. Also fit for an optional nightly pg_cron job.
create or replace function public.ranked_settle_top(p_season integer, p_rows integer, p_max integer)
returns integer
language plpgsql
security definer set search_path = ''
set timezone = 'UTC'
as $$
declare
    x record;
    n integer := 0;
    today date;
    y integer;
begin
    if p_season is null or coalesce(p_max, 0) <= 0 or coalesce(p_rows, 0) <= 0 then return 0; end if;
    for x in
        select m.user_id, m.settled_on, m.closed
          from public.ranked_members m
         where m.season = p_season and m.placed_on is not null
         order by m.rp desc
         limit p_rows
    loop
        continue when x.closed;
        today := public.member_today(x.user_id);
        y := extract(isoyear from today)::integer;
        continue when not ((p_season < y and (x.settled_on is null
                                              or x.settled_on < public.ranked_season_start(p_season + 1)
                                              or least(today, current_date) > public.ranked_season_start(p_season + 1) + 1))
                           or (p_season = y and (x.settled_on is null or x.settled_on < today)));
        continue when not public.ranked_lock(x.user_id, false);
        perform public.ranked_settle(x.user_id, today);
        n := n + 1;
        exit when n >= p_max;
    end loop;
    return n;
end;
$$;

revoke execute on function public.ranked_settle_top(integer, integer, integer) from public, anon, authenticated;


-- What Home, the Ranked page and the profile show about you. locked,
-- unlocks_at and now are the lock (the countdown runs on the server's two
-- moments, so a phone with a wrong clock shows the right time left);
-- placement is the rank your season started at, the RP that added and its
-- day; place_top the highest rank a placement can give (null when placement
-- by strength is off).
create or replace function public.my_rank(p_today date default null)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    rules jsonb := public.ranked_rules();
    slots integer := (rules ->> 'olympians')::integer;
    today date;
    y integer;
    v_row public.ranked_members;
    st record;
    v_place integer;
    shown text;
    ladder text[];
    lines integer[];
    costs integer[];
    idx integer;
    next_rank text;
    next_at integer;
    v_last record;
    opens timestamptz;
    start_rank text;
    tops integer := jsonb_array_length(rules -> 'place_scores');
begin
    if me is null then raise exception 'You must be logged in'; end if;
    today := public.caller_today(me, p_today);
    y := extract(isoyear from today)::integer;
    v_row := public.ranked_settle(me, today);
    opens := public.ranked_unlocks_at(me);
    start_rank := case when v_row.placed_on is not null then public.ranked_placement(me, y, null) end;
    select array_agg(j.x order by j.n) into ladder from jsonb_array_elements_text(rules -> 'ladder') with ordinality j(x, n);
    select array_agg(j.x::integer order by j.n) into lines from jsonb_array_elements_text(rules -> 'lines') with ordinality j(x, n);
    select array_agg(j.x::integer order by j.n) into costs from jsonb_array_elements_text(rules -> 'skip_cost') with ordinality j(x, n);

    select s.total, s.universal, s.cut into st from public.ranked_stats(y) s;
    v_place := public.ranked_place(me, y);

    shown := case when v_row.placed_on is null then 'unranked'
                  when v_row.rank = 'universal' and v_place <= slots then 'olympian'
                  else v_row.rank end;
    idx := array_position(ladder, v_row.rank);
    if v_row.placed_on is null or shown = 'olympian' then
        next_rank := null;
    elsif v_row.rank = 'universal' then
        -- Only a member who can be in the top 100 can become an Olympian.
        if v_place is not null and st.universal > slots and st.cut is not null then
            next_rank := 'olympian';
            next_at := st.cut + 1;
        end if;
    else
        next_rank := ladder[idx + 1];
        next_at := lines[idx + 1];
        -- With fewer than 100 Universals, reaching the line makes you an Olympian.
        if next_rank = 'universal' and v_place is not null and st.universal < slots then
            next_rank := 'olympian';
        end if;
    end if;

    select m.season, m.final_rank, m.final_position into v_last
      from public.ranked_members m
     where m.user_id = me and m.season < y and m.closed
     order by m.season desc limit 1;

    return jsonb_build_object(
        'season', public.ranked_season_info(y),
        'locked', coalesce(now() < opens, false),
        'unlocks_at', opens,
        'now', now(),
        'rank', shown,
        'rp', coalesce(v_row.rp, 0),
        'best', coalesce(v_row.best, 'unranked'),
        'placed', v_row.placed_on is not null,
        'placement', case when start_rank is null then null
                          else jsonb_build_object('rank', start_rank, 'rp', v_row.placed_rp, 'on', v_row.placed_on) end,
        'place_top', case when tops > 1 then ladder[tops] end,
        'workouts', coalesce(v_row.workouts, 0),
        'workouts_needed', greatest(0, (rules ->> 'placement')::integer - coalesce(v_row.workouts, 0)),
        'line', case when v_row.placed_on is null then null else lines[idx] end,
        'next', case when next_rank is null then null
                     else jsonb_build_object('rank', next_rank, 'at', next_at,
                                             'need', greatest(0, next_at - coalesce(v_row.rp, 0))) end,
        'position', v_place,
        'total', coalesce(st.total, 0),
        'universal', coalesce(st.universal, 0),
        'olympian_cut', st.cut,
        'protected_until', case when (rules ->> 'safe_days')::integer > 0
                                     and v_row.placed_on is not null and v_row.last_workout is not null
                                then v_row.last_workout + (rules ->> 'safe_days')::integer end,
        'week', coalesce(v_row.week, '{}'::jsonb),
        'ladder', (select jsonb_agg(jsonb_build_object('rank', ladder[k], 'from', lines[k], 'skip', costs[k]) order by k)
                     from generate_series(1, array_length(ladder, 1)) k),
        'rules', rules - 'ladder' - 'lines' - 'skip_cost' - 'place_scores',
        'last_season', case when v_last.season is null then null
                            else public.ranked_season_info(v_last.season)
                                 || jsonb_build_object('rank', v_last.final_rank, 'position', v_last.final_position) end
    );
end;
$$;

revoke execute on function public.my_rank(date) from public, anon;
grant execute on function public.my_rank(date) to authenticated;


-- The top 100 (or fewer) this season, and where you are: me is {position,
-- rank, rp, placed, workouts_needed, locked, unlocks_at}. A member whose
-- Ranked is still locked, or who has no rank yet, is in no row and no total.
create or replace function public.ranked_leaderboard(p_limit integer default 100, p_today date default null)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    rules jsonb := public.ranked_rules();
    slots integer := (rules ->> 'olympians')::integer;
    lim integer := least(greatest(coalesce(p_limit, slots), 1), slots);
    today date;
    y integer;
    v_row public.ranked_members;
    st record;
    v_place integer;
    v_rows jsonb;
    opens timestamptz;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    today := public.caller_today(me, p_today);
    y := extract(isoyear from today)::integer;
    -- Early in a season, last season's top rows are closed first. You are
    -- worked out last, so your own lock (which the page's my_rank call
    -- waits for) is held only for the end of this call.
    perform public.ranked_settle_top(y - 1, 150, 25);
    perform public.ranked_settle_top(y, lim + 50, 25);
    v_row := public.ranked_settle(me, today);
    opens := public.ranked_unlocks_at(me);

    select s.total, s.universal, s.cut into st from public.ranked_stats(y) s;
    v_place := public.ranked_place(me, y);

    select coalesce(jsonb_agg(jsonb_build_object(
               'position', t.place,
               'username', t.username,
               'avatar_url', t.avatar_url,
               'rank', case when t.olympian then 'olympian' else t.rank end,
               'rp', t.rp,
               'me', t.user_id = me) order by t.place), '[]'::jsonb)
      into v_rows
      from public.ranked_top(y, lim) t;

    return jsonb_build_object(
        'season', public.ranked_season_info(y),
        'rows', v_rows,
        'me', jsonb_build_object(
            'position', v_place,
            'rank', case when v_row.placed_on is null then 'unranked'
                         when v_row.rank = 'universal' and v_place <= slots then 'olympian'
                         else v_row.rank end,
            'rp', coalesce(v_row.rp, 0),
            'placed', v_row.placed_on is not null,
            'workouts_needed', greatest(0, (rules ->> 'placement')::integer - coalesce(v_row.workouts, 0)),
            'locked', coalesce(now() < opens, false),
            'unlocks_at', opens),
        'total', coalesce(st.total, 0),
        'universal', coalesce(st.universal, 0),
        'olympian_cut', st.cut
    );
end;
$$;

revoke execute on function public.ranked_leaderboard(integer, date) from public, anon;
grant execute on function public.ranked_leaderboard(integer, date) to authenticated;


-- Ranks beside names (feed, chats, profiles): at most 60 usernames a call,
-- in the order given, however the array is shaped. place is the place in the
-- top 100 (null outside it, unplaced, without a username, or hidden).
-- Members an admin hid show as Unranked to everyone but themselves.
create or replace function public.rank_badges(p_usernames text[], p_today date default null)
returns table (username text, rank text, place integer)
language plpgsql
security definer set search_path = ''
as $$
declare
    y integer;
    x record;
    names text[] := array(select lower(v.u) from unnest(p_usernames) with ordinality as v(u, n)
                           where v.u is not null order by v.n limit 60);
begin
    if auth.uid() is null then raise exception 'You must be logged in'; end if;
    y := extract(isoyear from public.caller_today(auth.uid(), p_today))::integer;
    -- Stale rows of this season are brought up to date first, but only for
    -- members whose own today is in it (around New Year a viewer can be a
    -- season ahead of them; settling them would not write this season's row).
    for x in
        select p.id from public.profiles p
          left join public.ranked_members m on m.user_id = p.id and m.season = y
         where p.username is not null
           and lower(p.username) = any(names)
           and (m.settled_on is null or m.settled_on < public.member_today(p.id))
           and extract(isoyear from public.member_today(p.id))::integer = y
         limit 20
    loop
        continue when not public.ranked_lock(x.id, false);
        perform public.ranked_settle(x.id, public.member_today(x.id));
    end loop;
    return query
    select p.username,
           case when m.placed_on is null then 'unranked'
                when p.id <> auth.uid() and exists (select 1 from public.ranked_hidden h where h.user_id = p.id)
                     then 'unranked'
                when coalesce(t.olympian, false) then 'olympian' else m.rank end,
           t.place
      from public.profiles p
      left join public.ranked_members m on m.user_id = p.id and m.season = y
      left join public.ranked_top(y, (public.ranked_rules() ->> 'olympians')::integer) t on t.user_id = p.id
     where p.username is not null
       and lower(p.username) = any(names);
end;
$$;

revoke execute on function public.rank_badges(text[], date) from public, anon;
grant execute on function public.rank_badges(text[], date) to authenticated;


-- PART 2 HOOK. Has this member a rank this season (Ranked open and 3
-- workouts)? For the referral gate.
create or replace function public.ranked_is_placed(p_user uuid)
returns boolean
language sql
stable
security definer set search_path = ''
as $$
    select not coalesce(now() < public.ranked_unlocks_at(p_user), false)
           and count(*) >= (public.ranked_rules() ->> 'placement')::integer
      from public.calendar_logs c
     where c.user_id = p_user and c.workout_done
       and c.log_date between public.ranked_season_first_day(extract(isoyear from public.member_today(p_user))::integer)
                          and public.member_today(p_user);
$$;

revoke execute on function public.ranked_is_placed(uuid) from public, anon, authenticated;


-- PART 2 HOOK (runs and events later). RP from outside the training days,
-- once per (member, source, ref); a late award reopens a closed season.
-- Returns the RP stored (0 when that ref was already paid, or for 0 RP).
create or replace function public.ranked_award(p_user uuid, p_source text, p_ref text, p_on date, p_rp integer,
                                               p_opponent uuid default null, p_bonus boolean default false)
returns integer
language plpgsql
security definer set search_path = ''
as $$
declare
    y integer := extract(isoyear from p_on)::integer;
begin
    if p_user is null or p_on is null or coalesce(p_rp, 0) <= 0 then return 0; end if;
    perform public.ranked_lock(p_user, true);
    insert into public.ranked_awards (user_id, season, awarded_on, source, ref, rp, opponent, bonus)
    values (p_user, y, p_on, p_source, p_ref, least(p_rp, 1000), p_opponent, coalesce(p_bonus, false))
    on conflict (user_id, source, ref) do nothing;
    if not found then return 0; end if;
    update public.ranked_members m set closed = false where m.user_id = p_user and m.season = y and m.closed;
    return least(p_rp, 1000);
end;
$$;

revoke execute on function public.ranked_award(uuid, text, text, date, integer, uuid, boolean) from public, anon, authenticated;


-- A duel week's RP for one side: finished (2+ workouts) pays 10 plus 1 for
-- every duel_per (50) of your points, rounded; a win adds 1 for every
-- duel_per of the loser's points. Not finished pays 0 (ranked_duel_award
-- passes "both sides finished").
create or replace function public.ranked_duel_rp(p_score integer, p_opp_score integer, p_finished boolean, p_won boolean)
returns integer
language sql
immutable
set search_path = ''
as $$
    select case when not coalesce(p_finished, false) then 0
                else ((public.ranked_rules() ->> 'duel_finish')::integer * (public.ranked_rules() ->> 'duel_per')::integer
                      + greatest(coalesce(p_score, 0), 0)
                      + case when coalesce(p_won, false) then greatest(coalesce(p_opp_score, 0), 0) else 0 end
                      + (public.ranked_rules() ->> 'duel_per')::integer / 2)
                     / (public.ranked_rules() ->> 'duel_per')::integer end;
$$;

-- PART 2 HOOK. One side of a settled duel; Duels' settle calls it once for
-- each side, with all 9 arguments, then ranked_settle() for each (in user id
-- order). A duel pays only when both sides finished (2+ workouts each; the
-- 9th argument: left out, it counts as not finished, so nothing is paid).
-- The win bonus needs a win, points from the loser and a named opponent
-- other than the member, and counts at most duel_bonus_wins (12) times a
-- season against the same person. The RP lands on the Sunday of the duel's
-- week, in that week's season. Returns the RP stored.
-- A side for which Ranked was not open on that Sunday (its first counted day
-- is later) is paid nothing, and the duel's own award row says why
-- (duel_awards.ranked_locked). Such a loser gives the winner no win bonus
-- either, and a bonus refused for that is not counted against the 12.
create or replace function public.ranked_duel_award(p_user uuid, p_ref text, p_week_end date, p_opponent uuid,
                                                    p_score integer, p_opp_score integer, p_finished boolean, p_won boolean,
                                                    p_opp_finished boolean default false)
returns integer
language plpgsql
security definer set search_path = ''
as $$
declare
    sunday date := p_week_end + (7 - extract(isodow from p_week_end)::integer);
    y integer := extract(isoyear from sunday)::integer;
    bonus boolean := coalesce(p_won, false) and coalesce(p_finished, false)
                     and coalesce(p_opp_finished, false) and coalesce(p_opp_score, 0) > 0
                     and p_opponent is not null and p_opponent is distinct from p_user;
begin
    if p_user is null or p_week_end is null then return 0; end if;
    perform public.ranked_lock(p_user, true);
    perform public.ranked_open(p_user);
    if public.ranked_first_day(p_user) > sunday then
        update public.duel_awards a set ranked_locked = true where a.user_id = p_user and a.duel_id::text = p_ref;
        return 0;
    end if;
    if bonus and not coalesce(public.ranked_first_day(p_opponent) <= sunday, true) then
        bonus := false;
    end if;
    if bonus and (select count(*) from public.ranked_awards aw
                   where aw.user_id = p_user and aw.season = y and aw.source = 'duel'
                     and aw.opponent = p_opponent and aw.bonus) >= (public.ranked_rules() ->> 'duel_bonus_wins')::integer then
        bonus := false;
    end if;
    return public.ranked_award(p_user, 'duel', p_ref, sunday,
                               public.ranked_duel_rp(p_score, p_opp_score,
                                                     coalesce(p_finished, false) and coalesce(p_opp_finished, false), bonus),
                               p_opponent, bonus);
end;
$$;

revoke execute on function public.ranked_duel_rp(integer, integer, boolean, boolean) from public, anon;
revoke execute on function public.ranked_duel_award(uuid, text, date, uuid, integer, integer, boolean, boolean, boolean) from public, anon, authenticated;


-- Admins: keep someone out of the top 100 (faked logs), or let them back.
create or replace function public.admin_set_ranked_hidden(target_id uuid, p_hidden boolean)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
    if not public.is_admin() then raise exception 'Admins only'; end if;
    if target_id is null then raise exception 'Choose a member'; end if;
    if coalesce(p_hidden, false) then
        insert into public.ranked_hidden (user_id, hidden_by) values (target_id, auth.uid())
        on conflict (user_id) do nothing;
    else
        delete from public.ranked_hidden h where h.user_id = target_id;
    end if;
    perform public.admin_log('ranked_hidden', target_id, jsonb_build_object('hidden', coalesce(p_hidden, false)));
end;
$$;

revoke execute on function public.admin_set_ranked_hidden(uuid, boolean) from public, anon;
grant execute on function public.admin_set_ranked_hidden(uuid, boolean) to authenticated;


-- Part 1's RP-to-spend mirror is gone (10/11/2026); dropped here for a database
-- that ran the first version of this file. After the new ranked_walk above: a
-- walk still naming a dropped column would fail when it runs.
drop trigger if exists ranked_config_mirror on public.ranked_config;
drop function if exists public.ranked_config_mirror();
alter table public.ranked_config drop column if exists mirror_from;
alter table public.ranked_config drop column if exists wallet_mirror;
alter table public.ranked_members drop column if exists wallet_paid;

-- The first run of these rules on a database (lock, placement, 8 and 16 RP,
-- Silver at 400): open seasons are worked out again under them at the next
-- read, and the two "not before" dates are kept for good. No RP is written
-- here, and nobody's RP is lower after that next read: every charge for a day
-- before skips_from (the latest date it is anywhere on Earth at this moment)
-- is dropped, and the placement only adds. Accounts made before lock_from
-- (now) are never locked.
update public.ranked_members m
   set settled_on = null,
       best = 'unranked',
       rank = case when m.placed_on is null then 'unranked' else public.ranked_rank_for(m.rp) end
 where not m.closed
   and exists (select 1 from public.ranked_config c where c.skips_from is null);

update public.ranked_config
   set lock_from = coalesce(lock_from, now()),
       skips_from = coalesce(skips_from, ((now() at time zone 'utc') + interval '14 hours')::date)
 where lock_from is null or skips_from is null;

notify pgrst, 'reload schema';
