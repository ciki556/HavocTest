-- ==========================================================================
-- Orange design: linked accounts, "show my year", month counts, rank
-- divisions, and the routine kept private
-- ==========================================================================
-- Run in the Supabase SQL editor after schema.sql. The order with
-- duels-migration.sql, ranked-migration.sql and ranked-part2-migration.sql
-- does not matter: nothing here needs them when the file runs (the rank
-- functions are plpgsql, so what they call is looked up when they are
-- called), and none of them changes anything this file makes. Safe to run
-- twice. Also in schema.sql (the last section).
--
-- Re-running an OLDER file afterwards (schema.sql from before this section,
-- profile-migration.sql, streaks-migration.sql, friends-trained-migration.sql,
-- admin-crown-migration.sql) would put the old public_profile, friend_feed,
-- friend_streaks, streak_badges and friends_trained_today back: run this
-- file again after it.
--
-- In this file, in order:
--   0. a check that the base objects are there (stops with a clear message)
--   1. profiles.link_instagram / link_youtube / link_tiktok and show_year
--   2. set_my_link(site, handle)
--   3. profile_extras(username, year): links and month counts, never days
--   4. ranked_division_for(rank, rp) and rank_divisions(usernames)
--   5. the routine kept private: others see month counts (finished months)
--      and the streak number as it stood at the end of yesterday, never
--      which days anyone trained (streak_for's history gains a planned flag
--      for your own card; streak_seen, public_profile, friend_feed,
--      friend_streaks, streak_badges, friends_trained_today)

begin;

-- 0. Base objects ------------------------------------------------------------
-- Everything below reads these. A database without them has not run
-- schema.sql (or profile-migration.sql): stop before anything changes.
do $check$
declare
    missing text[] := '{}';
    f text;
begin
    foreach f in array array['public.member_today(uuid)', 'public.caller_today(uuid,date)',
                             'public.streak_for(uuid,date)', 'public.records_for(uuid)',
                             'public.are_friends(uuid,uuid)', 'public.layout_on(uuid,date)'] loop
        if to_regprocedure(f) is null then missing := missing || f; end if;
    end loop;
    foreach f in array array['public.profiles', 'public.calendar_logs', 'public.friendships',
                             'public.favorite_gyms', 'public.gym_ratings', 'public.xp_week_awards',
                             'public.workout_plans', 'public.food_plans', 'public.training_layouts',
                             'public.calendar_reschedules', 'public.shop_purchases'] loop
        if to_regclass(f) is null then missing := missing || f; end if;
    end loop;
    foreach f in array array['created_at', 'show_records', 'favorite_gym_id', 'achievements', 'avatar_url', 'is_admin'] loop
        if not exists (select 1 from information_schema.columns
                        where table_schema = 'public' and table_name = 'profiles' and column_name = f) then
            missing := missing || ('public.profiles.' || f);
        end if;
    end loop;
    if cardinality(missing) > 0 then
        raise exception 'orange-migration.sql: run supabase/schema.sql first. Missing: %', array_to_string(missing, ', ');
    end if;
end
$check$;

-- 1. Columns -----------------------------------------------------------------
-- Handles are stored bare and in lower case (never a URL); the page builds
-- the link. show_year is on unless the member turns it off.
alter table public.profiles add column if not exists link_instagram text;
alter table public.profiles add column if not exists link_youtube   text;
alter table public.profiles add column if not exists link_tiktok    text;
alter table public.profiles add column if not exists show_year boolean not null default true;

alter table public.profiles drop constraint if exists profiles_link_instagram_check;
alter table public.profiles add constraint profiles_link_instagram_check check (
    link_instagram is null or (char_length(link_instagram) between 1 and 30
                               and link_instagram ~ '^[a-z0-9_]+(\.[a-z0-9_]+)*$'));
alter table public.profiles drop constraint if exists profiles_link_youtube_check;
alter table public.profiles add constraint profiles_link_youtube_check check (
    link_youtube is null or (char_length(link_youtube) between 3 and 30
                             and link_youtube ~ '^[a-z0-9_]([a-z0-9_.-]*[a-z0-9_])?$'));
alter table public.profiles drop constraint if exists profiles_link_tiktok_check;
alter table public.profiles add constraint profiles_link_tiktok_check check (
    link_tiktok is null or (char_length(link_tiktok) between 2 and 24
                            and link_tiktok ~ '^[a-z0-9_.]*[a-z0-9_]$'));

-- The links are written only by set_my_link(); the switch by the browser,
-- like show_records. (The table-level update was revoked in schema.sql, so
-- the revoke below only makes sure no column grant was ever added.)
revoke update (link_instagram, link_youtube, link_tiktok) on public.profiles from anon, authenticated;
grant update (show_year) on public.profiles to authenticated;

-- 2. set_my_link(site, handle): null or '' unlinks ---------------------------
-- Strips one leading @, refuses links and anonymous (intro) accounts, and
-- checks the handle against the site's own rules (ASCII only). Returns the
-- handle as stored, or null when unlinked.
create or replace function public.set_my_link(p_site text, p_handle text)
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    site text := lower(btrim(coalesce(p_site, '')));
    h text := lower(btrim(coalesce(p_handle, '')));
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if site not in ('instagram', 'youtube', 'tiktok') then raise exception 'Unknown account type'; end if;
    if exists (select 1 from auth.users u where u.id = me and coalesce(u.is_anonymous, false)) then
        raise exception 'Save your account first';
    end if;
    if left(h, 1) = '@' then h := btrim(substr(h, 2)); end if;
    if h = '' then
        h := null;
    elsif h ~ '[/:\s]' or h ~ '^(www\.|https?)' or h ~ '\.(com|net|org|be|tv)$' then
        raise exception 'Enter just your handle, not a link';
    elsif site = 'instagram' and not (char_length(h) between 1 and 30 and h ~ '^[a-z0-9_]+(\.[a-z0-9_]+)*$') then
        raise exception 'That is not an Instagram handle';
    elsif site = 'youtube' and not (char_length(h) between 3 and 30 and h ~ '^[a-z0-9_]([a-z0-9_.-]*[a-z0-9_])?$') then
        raise exception 'That is not a YouTube handle';
    elsif site = 'tiktok' and not (char_length(h) between 2 and 24 and h ~ '^[a-z0-9_.]*[a-z0-9_]$') then
        raise exception 'That is not a TikTok handle';
    end if;
    update public.profiles
       set link_instagram = case when site = 'instagram' then h else link_instagram end,
           link_youtube   = case when site = 'youtube'   then h else link_youtube end,
           link_tiktok    = case when site = 'tiktok'    then h else link_tiktok end
     where id = me;
    return h;
end;
$$;
revoke execute on function public.set_my_link(text, text) from public, anon;
grant execute on function public.set_my_link(text, text) to authenticated;

-- 3. profile_extras(username, year): links + months, never days --------------
-- Month counts are training days per calendar month, in the member's own
-- dates. Others get finished months only (the running month would give the
-- days away one by one) and nothing when the member hides their year; the
-- owner gets every month up to today and their own switch. p_username null
-- is your own. p_year is kept between the year the account was made and the
-- member's current year; months still to come are null.
create or replace function public.profile_extras(p_username text default null, p_year integer default null)
returns jsonb
language plpgsql
stable
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    target public.profiles;
    is_self boolean;
    today date;
    this_year integer;
    y integer;
    first_year integer;
    last_full date;          -- the last day this viewer may see counted
    months jsonb;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if p_username is null then
        select * into target from public.profiles where id = me;
    else
        select * into target from public.profiles
         where lower(username) = lower(btrim(btrim(p_username), '@'));
    end if;
    if target.id is null then return null; end if;
    is_self := target.id = me;
    today := public.member_today(target.id);
    this_year := extract(year from today)::integer;
    first_year := least(extract(year from coalesce(target.created_at, now()))::integer, this_year);
    y := least(greatest(coalesce(p_year, this_year), first_year), this_year);
    last_full := case when is_self then today else date_trunc('month', today)::date - 1 end;

    if is_self or coalesce(target.show_year, true) then
        select jsonb_agg(case when make_date(y, m, 1) > last_full then null
                              else (select count(distinct c.log_date)::integer
                                      from public.calendar_logs c
                                     where c.user_id = target.id and c.workout_done
                                       and c.log_date >= make_date(y, m, 1)
                                       and c.log_date < (make_date(y, m, 1) + interval '1 month')::date
                                       and c.log_date <= last_full) end
                         order by m)
          into months
          from generate_series(1, 12) m;
    end if;

    return jsonb_build_object(
        'version', 1,
        'is_self', is_self,
        'links', jsonb_strip_nulls(jsonb_build_object(
            'instagram', target.link_instagram, 'youtube', target.link_youtube, 'tiktok', target.link_tiktok)),
        'show_year', case when is_self then coalesce(target.show_year, true) end,
        'year_hidden', not is_self and not coalesce(target.show_year, true),
        'year', case when months is null then null else jsonb_build_object(
            'year', y, 'first_year', first_year, 'months', months,
            'total', (select coalesce(sum(v::integer), 0) from jsonb_array_elements_text(months) v
                       where v is not null)) end);
end;
$$;
revoke execute on function public.profile_extras(text, integer) from public, anon;
grant execute on function public.profile_extras(text, integer) to authenticated;

-- 4. Rank divisions -------------------------------------------------------------
-- III / II / I: each rank's band (its line to the next rank's) in thirds,
-- rounded to 10 RP (js/ranks.js division() is the same rule). Bronze to
-- Grandmaster only; Universal, Olympian and Unranked have none. 3 is III,
-- 1 is I. plpgsql so this file runs before ranked-migration.sql too: until
-- that has run a call says ranked_rules() does not exist.
create or replace function public.ranked_division_for(p_rank text, p_rp integer)
returns smallint
language plpgsql
stable
set search_path = ''
as $$
declare
    rules jsonb := public.ranked_rules();
    idx integer;
    line integer;
    span integer;
    k integer;
begin
    select j.n::integer into idx
      from jsonb_array_elements_text(rules -> 'ladder') with ordinality j(x, n)
     where j.x = p_rank;
    -- Unknown, or the top of the ladder (Universal): no divisions.
    if idx is null or idx >= jsonb_array_length(rules -> 'ladder') then return null; end if;
    line := (rules -> 'lines' ->> (idx - 1))::integer;
    span := (rules -> 'lines' ->> idx)::integer - line;
    for k in reverse 2..1 loop
        if greatest(coalesce(p_rp, 0), 0) >= line + (round(span * k / 30.0) * 10)::integer then
            return (3 - k)::smallint;   -- k = 2: I, k = 1: II
        end if;
    end loop;
    return 3;
end;
$$;
revoke execute on function public.ranked_division_for(text, integer) from public, anon;
grant execute on function public.ranked_division_for(text, integer) to authenticated;

-- rank_badges() plus the division, never the RP. It wraps rank_badges, so
-- Ranked's own text is untouched (hidden members are Unranked there, so
-- they get no division here either).
create or replace function public.rank_divisions(p_usernames text[], p_today date default null)
returns table (username text, rank text, division smallint, place integer)
language plpgsql
security definer set search_path = ''
as $$
declare
    y integer;
begin
    if auth.uid() is null then raise exception 'You must be logged in'; end if;
    y := extract(isoyear from public.caller_today(auth.uid(), p_today))::integer;
    return query
    select b.username, b.rank,
           case when b.rank in ('unranked', 'universal', 'olympian') then null::smallint
                else public.ranked_division_for(b.rank, m.rp) end,
           b.place
      from public.rank_badges(p_usernames, p_today) b
      left join public.profiles p on lower(p.username) = lower(b.username)
      left join public.ranked_members m on m.user_id = p.id and m.season = y;
end;
$$;
revoke execute on function public.rank_divisions(text[], date) from public, anon;
grant execute on function public.rank_divisions(text[], date) to authenticated;

-- 5. The routine kept private ------------------------------------------------
-- Others see month counts (finished months, section 3) and the streak
-- number. Nobody else learns which days someone trained: no week of days,
-- no "trained today", no gym, no weekly or running session counts, and no
-- last day a lift was done. What you see of yourself is unchanged.

-- streak_for: as in schema.sql, with one more field in each history entry:
-- p, whether the layout in force on that day asked for a workout. The own
-- streak card needs it to judge a perfect week after the plan changed
-- (today's plan cannot say what last week's asked for). history only ever
-- goes to the member themself (my_streak); streak_seen() below drops it.
create or replace function public.streak_for(p_user uuid, p_today date default null)
returns jsonb
language plpgsql
stable
security definer set search_path = ''
as $$
declare
    today date := public.caller_today(p_user, p_today);
    start_day date;
    history_from date := (date_trunc('week', today)::date) - 49;
    layouts jsonb;
    layout_count integer;
    layout_at integer := 0;
    layout_now jsonb := null;
    has_plan boolean := false;
    done_days date[];
    moved_to date[];
    forgiven date[];
    saver_days date[];
    saver_count integer;
    saver_next integer := 0;
    holiday_days date[];
    holiday_next jsonb;
    d date;
    is_done boolean;
    planned boolean;
    alive boolean;
    state text;
    current integer := 0;
    best integer := 0;
    shields integer := 0;
    run_sessions integer := 0;
    shield_used boolean := false;
    at_risk boolean := false;
    today_state text := 'none';
    history jsonb := '[]'::jsonb;
    milestones integer[] := array[7, 14, 30, 60, 100, 200, 365, 500, 730];
    next_milestone integer := null;
    m integer;
begin
    if p_user is null then return null; end if;

    -- A day before sign-up, since the account can be a day younger on the
    -- server's calendar than on the member's.
    select greatest(p.created_at::date - 1, today - 800) into start_day
      from public.profiles p where p.id = p_user;
    if start_day is null then return null; end if;

    -- Every layout this member has had, oldest first.
    select coalesce(jsonb_agg(jsonb_build_object('from', t.effective_from, 'layout', to_jsonb(t.layout))
                              order by t.effective_from), '[]'::jsonb)
      into layouts
      from public.training_layouts t
     where t.user_id = p_user and t.effective_from <= today;
    layout_count := jsonb_array_length(layouts);

    select coalesce(array_agg(c.log_date), '{}') into done_days
      from public.calendar_logs c
     where c.user_id = p_user and c.workout_done and c.log_date between start_day - 2 and today;

    -- Moved sessions. A move counts while it is live: the new date is a rest
    -- day in the plan (a session cannot be "moved" onto one that was owed
    -- anyway), and the session there is done, or still ahead and no more
    -- than three weeks after the original, which is as far as the calendar
    -- offers. A live move makes the new date a training day and forgives the
    -- original. A move that was skipped or pushed too far is no move at all:
    -- the original day is the miss, once.
    select coalesce(array_agg(r.rescheduled_date), '{}'),
           coalesce(array_agg(r.original_date), '{}')
      into moved_to, forgiven
      from public.calendar_reschedules r
     where r.user_id = p_user
       and isfinite(r.original_date) and isfinite(r.rescheduled_date)
       and not coalesce((public.layout_on(p_user, r.rescheduled_date))[extract(isodow from r.rescheduled_date)::integer], false)
       and (r.rescheduled_date = any(done_days)
            or (r.rescheduled_date >= today and r.rescheduled_date - r.original_date <= 21));

    -- Bought savers, oldest first, and every day of every holiday so far.
    select coalesce(array_agg(sp.bought_on order by sp.bought_on, sp.id), '{}') into saver_days
      from public.shop_purchases sp
     where sp.user_id = p_user and sp.item = 'saver' and sp.bought_on > today - 800;
    saver_count := coalesce(array_length(saver_days, 1), 0);

    select coalesce(array_agg(sp.starts_on + g.i), '{}') into holiday_days
      from public.shop_purchases sp
     cross join lateral generate_series(0, sp.days - 1) as g(i)
     where sp.user_id = p_user and sp.item = 'holiday' and sp.cancelled_at is null
       and sp.starts_on <= today;

    -- The holiday going on now, or the next one booked.
    select jsonb_build_object('from', sp.starts_on, 'to', sp.starts_on + sp.days - 1) into holiday_next
      from public.shop_purchases sp
     where sp.user_id = p_user and sp.item = 'holiday' and sp.cancelled_at is null
       and sp.starts_on + sp.days - 1 >= today
     order by sp.starts_on
     limit 1;

    d := start_day;
    while d <= today loop
        is_done := d = any(done_days);
        alive := current > 0;

        -- Step to the layout that was in force on this day.
        while layout_at < layout_count and (layouts -> layout_at ->> 'from')::date <= d loop
            layout_now := layouts -> layout_at;
            layout_at := layout_at + 1;
        end loop;
        has_plan := layout_now is not null and jsonb_typeof(layout_now -> 'layout') = 'array';

        if has_plan then
            planned := (d = any(moved_to))
                or ((layout_now -> 'layout' ->> (extract(isodow from d)::integer - 1))::boolean
                    and not (d = any(forgiven)));
        else
            -- No plan: a day is due when the two before it had nothing.
            planned := not ((d - 1) = any(done_days)) and not ((d - 2) = any(done_days));
        end if;

        if is_done then
            state := 'done';
            current := current + 1;
            -- Shields come from sessions the plan asked for, not extra ticks
            -- on rest days; without a plan every session counts.
            if planned or not has_plan then
                run_sessions := run_sessions + 1;
                if run_sessions % 10 = 0 then shields := least(2, shields + 1); end if;
            end if;
        elsif d = any(holiday_days) then
            -- On holiday nothing is owed: the streak waits where it is.
            state := 'holiday';
        elsif d = today and planned then
            state := 'pending';
            at_risk := alive;
        elsif planned then
            if not alive then
                state := 'none';
            elsif shields > 0 then
                shields := shields - 1;
                shield_used := true;
                state := 'shield';
            elsif saver_next < saver_count and saver_days[saver_next + 1] <= d + 1 then
                -- A bought saver, bought by the day after this one.
                saver_next := saver_next + 1;
                shield_used := true;
                state := 'shield';
            else
                state := 'missed';
                current := 0;
                run_sessions := 0;
            end if;
        elsif alive then
            state := 'rest';
            current := current + 1;
        else
            state := 'none';
        end if;

        best := greatest(best, current);
        if d >= history_from then
            history := history || jsonb_build_object('d', d, 's', state, 'p', planned);
        end if;
        if d = today then today_state := state; end if;
        d := d + 1;
    end loop;

    foreach m in array milestones loop
        if m > current then next_milestone := m; exit; end if;
    end loop;

    return jsonb_build_object(
        'current', current,
        'best', best,
        'shields', shields,
        'savers', saver_count - saver_next,
        'holiday', holiday_next,
        'sessions', run_sessions,
        'at_risk', at_risk,
        'today', today_state,
        'has_plan', has_plan,
        'shield_used', shield_used,
        'next_milestone', next_milestone,
        'history', history
    );
end;
$$;

revoke execute on function public.streak_for(uuid, date) from public, anon, authenticated;

-- streak_seen(member): the streak as anyone else sees it. Today does not
-- count yet: a rest day and a ticked workout add one to streak_for() from
-- the moment they happen, while a planned day not trained yet does not, so
-- watching the number during the day would tell them apart. This is the
-- value at the end of yesterday (in the member's own dates). Not
-- streak_for(member, today - 1): caller_today() clamps a date in the past
-- to current_date - 1, which is not yesterday for members behind UTC in the
-- evening. Only the functions below call it.
create or replace function public.streak_seen(p_user uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = ''
as $$
declare
    s jsonb := public.streak_for(p_user, null);
    cur integer := coalesce((s ->> 'current')::integer, 0);
    bst integer := coalesce((s ->> 'best')::integer, 0);
    bump integer := case when s ->> 'today' in ('done', 'rest') then 1 else 0 end;
begin
    return jsonb_build_object(
        'current', greatest(cur - bump, 0),
        'best', case when bst = cur then greatest(bst - bump, 0) else bst end);
end;
$$;

revoke execute on function public.streak_seen(uuid) from public, anon, authenticated;

-- public_profile: as in schema.sql, but friends no longer get the week, the
-- week's count, the gym, the best week, full weeks or the session count;
-- shared records come without any date or how many days a lift was done,
-- sorted by name; and everyone but you gets the streak as it stood at the
-- end of yesterday. Your own answer is unchanged.
create or replace function public.public_profile(p_username text)
returns jsonb
language plpgsql
stable
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    target public.profiles;
    rel text;
    streak jsonb;
    week_start date;
    top_week date;
    top_count integer;
    result jsonb;
begin
    if me is null then raise exception 'You must be logged in'; end if;

    select * into target from public.profiles
     where lower(username) = lower(btrim(btrim(coalesce(p_username, '')), '@'));

    if target.id is null then return null; end if;

    rel := case
        when target.id = me then 'self'
        when public.are_friends(me, target.id) then 'friend'
        when exists (select 1 from public.friendships f
                     where f.requester_id = me and f.addressee_id = target.id
                       and f.status = 'pending') then 'sent'
        when exists (select 1 from public.friendships f
                     where f.requester_id = target.id and f.addressee_id = me
                       and f.status = 'pending') then 'incoming'
        else 'none'
    end;

    -- Others get the streak as it stood at the end of yesterday, so a rest
    -- day, a training day and a day not trained yet all look the same.
    streak := case when rel = 'self' then public.streak_for(target.id, null)
                   else public.streak_seen(target.id) end;

    result := jsonb_build_object(
        'version', 2,
        'is_self', rel = 'self',
        'relation', rel,
        'username', target.username,
        'name', target.name,
        'avatar_url', target.avatar_url,
        'bio', target.bio,
        'xp', coalesce(target.xp, 0),
        'level', coalesce(target.level, 1),
        'is_admin', coalesce(target.is_admin, false),
        'created_at', target.created_at,
        'achievements', coalesce(target.achievements, '{}'::jsonb),
        'streak_current', coalesce((streak ->> 'current')::integer, 0),
        'streak_best', coalesce((streak ->> 'best')::integer, 0),

        -- Accepted friends of both of you (never the two of you), the first
        -- three by name for the faces. Requests still pending do not count.
        'mutual', case when rel = 'self' then null else (
            with mine as (
                select case when f.requester_id = me then f.addressee_id else f.requester_id end as id
                  from public.friendships f
                 where f.status = 'accepted' and me in (f.requester_id, f.addressee_id)
            ), theirs as (
                select case when f.requester_id = target.id then f.addressee_id else f.requester_id end as id
                  from public.friendships f
                 where f.status = 'accepted' and target.id in (f.requester_id, f.addressee_id)
            ), both_know as (
                select p.username, p.name, p.avatar_url,
                       row_number() over (order by lower(p.name), lower(p.username)) as n
                  from mine m
                  join theirs t on t.id = m.id
                  join public.profiles p on p.id = m.id
                 where m.id <> me and m.id <> target.id
                   and p.username is not null
            )
            select jsonb_build_object(
                'count', count(*),
                'people', coalesce(jsonb_agg(jsonb_build_object('username', b.username, 'name', b.name, 'avatar_url', b.avatar_url)
                                             order by b.n) filter (where b.n <= 3), '[]'::jsonb))
              from both_know b
        ) end
    );

    if rel = 'friend' then
        -- A friend: when you became friends, the longest streak, the gym
        -- rating count and the records they share. Nothing that moves with
        -- each training day.
        result := result || jsonb_build_object(
            'friends_since', (select coalesce(f.responded_at, f.created_at)
                                from public.friendships f
                               where f.status = 'accepted'
                                 and ((f.requester_id = me and f.addressee_id = target.id)
                                   or (f.requester_id = target.id and f.addressee_id = me))
                               limit 1),
            'bests', jsonb_build_object('longest_streak', coalesce((streak ->> 'best')::integer, 0)),
            'ratings', (select count(*) from public.gym_ratings r where r.user_id = target.id),
            'shows_records', coalesce(target.show_records, false)
        );
        if coalesce(target.show_records, false) then
            result := result || jsonb_build_object('records', (
                select coalesce(jsonb_agg((r.v - 'sessions' - 'last_on' - 'achieved_on')
                                          order by lower(r.v ->> 'exercise'), r.n), '[]'::jsonb)
                  from jsonb_array_elements(public.records_for(target.id)) with ordinality r(v, n)));
        end if;
        return result;
    end if;

    if rel <> 'self' then return result; end if;

    -- You, looking at your own: everything, as before.
    week_start := date_trunc('week', public.member_today(target.id))::date;

    -- The week with the most sessions (the latest one on a tie).
    select w.wk, w.n into top_week, top_count
      from (select date_trunc('week', c.log_date)::date as wk, count(*)::integer as n
              from public.calendar_logs c
             where c.user_id = target.id and c.workout_done
             group by 1) w
     order by w.n desc, w.wk desc
     limit 1;

    result := result || jsonb_build_object(
        'friends_since', null,
        'week', (select jsonb_agg(exists (select 1 from public.calendar_logs c
                                           where c.user_id = target.id and c.workout_done
                                             and c.log_date = week_start + d)
                                  order by d)
                   from generate_series(0, 6) d),
        'week_count', (select count(*) from public.calendar_logs c
                        where c.user_id = target.id and c.workout_done
                          and c.log_date between week_start and week_start + 6),
        'gym', (select jsonb_build_object('name', g.name, 'same_as_you', false)
                  from public.favorite_gyms g
                 where g.user_id = target.id and g.gym_osm_id = target.favorite_gym_id
                 limit 1),
        'bests', jsonb_build_object(
            'longest_streak', coalesce((streak ->> 'best')::integer, 0),
            'best_week', coalesce(top_count, 0),
            'best_week_of', top_week,
            'full_weeks', (select count(*) from public.xp_week_awards a where a.user_id = target.id),
            'sessions', (select count(*) from public.calendar_logs c where c.user_id = target.id and c.workout_done),
            'first_session', (select min(c.log_date) from public.calendar_logs c where c.user_id = target.id and c.workout_done)),
        'ratings', (select count(*) from public.gym_ratings r where r.user_id = target.id),
        'shows_records', coalesce(target.show_records, false),
        'records', public.records_for(target.id)
    );
    return result;
end;
$$;

revoke execute on function public.public_profile(text) from public, anon;
grant execute on function public.public_profile(text) to authenticated;

-- friend_feed: as in schema.sql, without the training days (a row for each
-- day a friend ticked a workout off told everyone when they train).
-- Achievements, plans built and gyms rated stay.
create or replace function public.friend_feed(p_limit integer default 40)
returns table (
    username text,
    name text,
    avatar_url text,
    level integer,
    kind text,
    detail text,
    happened_at timestamptz
)
language sql
stable
security definer set search_path = ''
as $$
    with friends as (
        select case when f.requester_id = auth.uid() then f.addressee_id else f.requester_id end as id
          from public.friendships f
         where f.status = 'accepted'
           and auth.uid() in (f.requester_id, f.addressee_id)
    ),
    events as (
        -- an achievement, for the ones that carry the moment they were earned
        select p.id, 'achievement'::text as kind, a.key as detail, (a.value #>> '{}')::timestamptz as happened_at
          from public.profiles p join friends fr on fr.id = p.id
         cross join lateral jsonb_each(p.achievements) a
         where jsonb_typeof(a.value) = 'string'
           and (a.value #>> '{}') ~ '^\d{4}-\d{2}-\d{2}'

        union all
        select w.user_id, 'workout_plan', w.goal, w.created_at
          from public.workout_plans w join friends fr on fr.id = w.user_id

        union all
        select fp.user_id, 'food_plan', fp.goal, fp.created_at
          from public.food_plans fp join friends fr on fr.id = fp.user_id

        union all
        select r.user_id, 'rating', r.rating::text, r.created_at
          from public.gym_ratings r join friends fr on fr.id = r.user_id
    )
    select pr.username, pr.name, pr.avatar_url, pr.level, e.kind, e.detail, e.happened_at
      from events e
      join public.profiles pr on pr.id = e.id
     where auth.uid() is not null
       and pr.username is not null
       and e.happened_at > now() - interval '60 days'
     order by e.happened_at desc
     limit least(greatest(coalesce(p_limit, 40), 1), 100);
$$;

revoke execute on function public.friend_feed(integer) from public, anon;
grant execute on function public.friend_feed(integer) to authenticated;

-- friend_streaks: the number and the best only, as they stood at the end of
-- yesterday (streak_seen). at_risk ("not trained yet today") is always
-- false, so it no longer says who has trained today. p_today is kept for
-- the pages that pass it, and no longer used.
create or replace function public.friend_streaks(p_today date default null)
returns table (username text, current integer, best integer, at_risk boolean)
language sql
stable
security definer set search_path = ''
as $$
    select p.username,
           (s->>'current')::integer,
           (s->>'best')::integer,
           false
      from public.friendships f
      join public.profiles p
        on p.id = case when f.requester_id = auth.uid() then f.addressee_id else f.requester_id end
      cross join lateral public.streak_seen(p.id) s
     where auth.uid() is not null
       and f.status = 'accepted'
       and (f.requester_id = auth.uid() or f.addressee_id = auth.uid())
       and p.username is not null;
$$;

revoke execute on function public.friend_streaks(date) from public, anon;
grant execute on function public.friend_streaks(date) to authenticated;

-- streak_badges: the flame beside names. Anyone can ask for any username, so
-- others get streak_seen() too; your own flame is the live number.
create or replace function public.streak_badges(p_usernames text[], p_today date default null)
returns table (username text, current integer, admin boolean)
language sql
stable
security definer set search_path = ''
as $$
    select p.username,
           case when p.id = auth.uid() then (public.streak_for(p.id, p_today) ->> 'current')::integer
                else (public.streak_seen(p.id) ->> 'current')::integer end,
           p.is_admin
      from public.profiles p
     where auth.uid() is not null
       and p.username is not null
       and lower(p.username) in (select lower(u) from unnest(p_usernames[1:60]) u);
$$;

revoke execute on function public.streak_badges(text[], date) from public, anon;
grant execute on function public.streak_badges(text[], date) to authenticated;

-- friends_trained_today: kept so the pages that ask still get an answer,
-- but it names nobody any more.
create or replace function public.friends_trained_today(p_today date default null)
returns table (username text, name text, avatar_url text)
language sql
stable
security definer set search_path = ''
as $$
    select p.username, p.name, p.avatar_url
      from public.profiles p
     where false;
$$;

revoke execute on function public.friends_trained_today(date) from public, anon;
grant execute on function public.friends_trained_today(date) to authenticated;

commit;

notify pgrst, 'reload schema';
