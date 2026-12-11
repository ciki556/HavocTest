-- Streaks: the streak itself, shields, the shop (since 10/11/2026 it sells
-- one thing for money, the saved week; savers and holidays bought with XP
-- before then still count), the workout and full-week records, the streak
-- achievements, the streak on public profiles, and the row guards that keep
-- the logs honest. Everything here is also in schema.sql; run this on a
-- database that already has the rest. Built by
-- tools/build-streaks-migration.sh, so edit schema.sql and rebuild.
--
-- Needs: profiles, workout_plans, calendar_logs, calendar_reschedules,
-- set_logs, xp_week_awards, award_achievement(), are_friends(),
-- ranked_settle() (ranked-migration.sql) and the saved-week objects
-- (ranked-part2-migration.sql): run ranked-part2-migration.sql after it.

-- Premium with an end date, which the shop and the streak read through
-- has_premium(); here so this file runs on a database that predates it.
alter table public.profiles add column if not exists premium_expires_at timestamptz;

create or replace function public.has_premium(p_user_id uuid)
returns boolean
language sql
stable
security definer set search_path = ''
as $$
    select exists (
        select 1
          from public.profiles p
         where p.id = p_user_id
           and p.package = 'PREMIUM'
           and (p.premium_expires_at is null or p.premium_expires_at > now())
    );
$$;

revoke execute on function public.has_premium(uuid) from public, anon;
grant execute on function public.has_premium(uuid) to authenticated;

-- ==========================================================================
-- Streaks
-- ==========================================================================
-- Your streak is the run of days on which you stuck to your plan: a rest day
-- counts, a training day counts once it is ticked off, and a missed training
-- day ends it unless a shield catches it. Without a plan, training at least
-- every third day keeps it going. It is never stored: streak_for() works it
-- out from calendar_logs, the plan's weekly layout and any moved sessions, so
-- a page can only ask what the streak is, never tell the server.
--
-- Shields: every 10 sessions in a row earns one, you hold at most 2, and a
-- missed day uses one up automatically (the day is kept but not counted).

-- Which weekdays (Monday first) are training days: the same spread as
-- getWeeklyTrainingLayout() in plan-builder.js, so the server and the pages
-- never disagree about what was planned. Overrides are seven entries, one
-- per weekday: false for a rest day, and for a training day either true or
-- the number of the session held there (1 to days), which is how two
-- training days trade sessions. Only which days train matters here.
create or replace function public.training_layout(p_days integer, p_overrides jsonb)
returns boolean[]
language plpgsql
immutable
as $$
declare
    days integer := greatest(0, least(7, coalesce(p_days, 0)));
    layout boolean[] := '{}';
    overrides boolean[];
    block1 integer;
    block2 integer;
    i integer;
begin
    if jsonb_typeof(p_overrides) = 'array' and jsonb_array_length(p_overrides) = 7 then
        select array_agg((e.value = 'true'::jsonb or jsonb_typeof(e.value) = 'number') order by e.ordinality)
          into overrides
          from jsonb_array_elements(p_overrides) with ordinality e;
        if (select count(*) from unnest(overrides) o where o) = days then
            return overrides;
        end if;
    end if;

    if days >= 7 then return array_fill(true, array[7]); end if;

    block1 := case when days <= 3 then days else ceil(days / 2.0)::integer end;
    block2 := case when days <= 3 then 0 else floor(days / 2.0)::integer end;
    for i in 1..block1 loop layout := layout || true; end loop;
    if block2 > 0 then layout := layout || false; end if;
    for i in 1..block2 loop layout := layout || true; end loop;
    while coalesce(array_length(layout, 1), 0) < 7 loop layout := layout || false; end loop;
    return layout;
end;
$$;


-- The layout a member had on each day. Without this the streak would be
-- judged against today's plan, and swapping Monday to a rest day after
-- missing it would quietly mend the streak. A row is written whenever the
-- plan or the day swaps change; the walk below uses whichever row was in
-- force on the day it is looking at. layout is null while there is no plan.
-- Written only by the triggers.
--
-- One rule keeps swapping honest: sessions can move around inside the week,
-- but not out of it. A change that leaves fewer training days between today
-- and Sunday than the plan still owed only takes effect next Monday, so
-- swapping today's session to later in the week works at once, and pushing
-- it into next week (or deleting the plan to skip it) does not.
create table if not exists public.training_layouts (
    user_id uuid not null references auth.users (id) on delete cascade,
    effective_from date not null,
    layout boolean[],
    primary key (user_id, effective_from)
);

alter table public.training_layouts enable row level security;
revoke all privileges on table public.training_layouts from public, anon, authenticated;

-- The layout in force for a member on a given day; null for no plan.
create or replace function public.layout_on(p_user uuid, p_day date)
returns boolean[]
language sql
stable
security definer set search_path = ''
as $$
    select t.layout
      from public.training_layouts t
     where t.user_id = p_user and t.effective_from <= p_day
     order by t.effective_from desc
     limit 1;
$$;

revoke execute on function public.layout_on(uuid, date) from public, anon, authenticated;

create or replace function public.record_training_layout(p_user uuid)
returns void
language plpgsql
security definer set search_path = ''
set timezone = 'UTC'
as $$
declare
    plan_days integer;
    overrides jsonb;
    new_layout boolean[];
    old_layout boolean[];
    week_end date := date_trunc('week', current_date)::date + 6;
    old_left integer := 0;
    new_left integer := 0;
    d date;
begin
    -- Nothing to record for an account that is on its way out.
    if not exists (select 1 from auth.users u where u.id = p_user) then return; end if;

    select w.days, p.training_day_overrides into plan_days, overrides
      from public.profiles p
      left join public.workout_plans w on w.user_id = p.id
     where p.id = p_user;
    if not found then return; end if;

    if coalesce(plan_days, 0) > 0 then
        new_layout := public.training_layout(plan_days, overrides);
    end if;
    old_layout := public.layout_on(p_user, current_date);

    -- Training days still to come this week, before and after the change.
    d := current_date;
    while d <= week_end loop
        if old_layout is not null and old_layout[extract(isodow from d)::integer] then old_left := old_left + 1; end if;
        if new_layout is not null and new_layout[extract(isodow from d)::integer] then new_left := new_left + 1; end if;
        d := d + 1;
    end loop;

    if new_left < old_left then
        -- This week stays as it was; the new layout starts on Monday.
        insert into public.training_layouts (user_id, effective_from, layout)
        values (p_user, week_end + 1, new_layout)
        on conflict (user_id, effective_from) do update set layout = excluded.layout;
    else
        insert into public.training_layouts (user_id, effective_from, layout)
        values (p_user, current_date, new_layout)
        on conflict (user_id, effective_from) do update set layout = excluded.layout;
        -- An earlier change that was waiting for Monday is overtaken by this one.
        delete from public.training_layouts t
         where t.user_id = p_user and t.effective_from > current_date;
    end if;
end;
$$;

revoke execute on function public.record_training_layout(uuid) from public, anon, authenticated;

create or replace function public.on_workout_plan_change()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
    if tg_op = 'DELETE' then
        perform public.record_training_layout(old.user_id);
        return old;
    end if;
    -- A new plan starts from its own layout: the old plan's swapped days are
    -- cleared here, before its first layout row is written. Cleared by the
    -- server, so it is not a change of days (see on_training_overrides_change).
    if tg_op = 'INSERT' then
        update public.profiles
           set training_day_overrides = null
         where id = new.user_id and training_day_overrides is not null;
    end if;
    perform public.record_training_layout(new.user_id);
    return new;
end;
$$;

drop trigger if exists record_layout_on_plan on public.workout_plans;
create trigger record_layout_on_plan
    after insert or update or delete on public.workout_plans
    for each row execute function public.on_workout_plan_change();

-- ---------------------------------------------------------------------------
-- Training day changes (twice a week)
--
-- On the calendar a member can move their training days around the week
-- (any number of swaps, two training days can trade sessions, then
-- confirm). Each confirmed change is one of two allowed per week (Monday to
-- Sunday, on the member's own clock); the third is refused by the trigger
-- below, so a page cannot get round it. The count comes from
-- training_day_changes, which only the trigger writes.
create or replace function public.training_changes_limit()
returns integer
language sql
immutable
as $$ select 2; $$;

-- One row per confirmed change, dated on the member's own clock.
create table if not exists public.training_day_changes (
    id bigint generated always as identity primary key,
    user_id uuid not null references auth.users (id) on delete cascade,
    changed_on date not null,
    created_at timestamptz not null default now()
);

create index if not exists training_day_changes_user_week
    on public.training_day_changes (user_id, changed_on);

alter table public.training_day_changes enable row level security;
revoke all privileges on table public.training_day_changes from public, anon, authenticated;

-- Changes made so far in the week that holds p_day.
create or replace function public.training_changes_used(p_user uuid, p_day date)
returns integer
language sql
stable
security definer set search_path = ''
as $$
    select count(*)::integer
      from public.training_day_changes c
     where c.user_id = p_user
       and c.changed_on >= date_trunc('week', p_day)::date
       and c.changed_on <  date_trunc('week', p_day)::date + 7;
$$;

revoke execute on function public.training_changes_used(uuid, date) from public, anon, authenticated;

-- The trigger on profiles.training_day_overrides: the layout bookkeeping
-- for the streak, behind the weekly limit.
create or replace function public.on_training_overrides_change()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
    today date;
    used integer;
begin
    if new.training_day_overrides is distinct from old.training_day_overrides then
        -- Only a member's own change counts: not the server clearing the days
        -- for a new plan (nested, see on_workout_plan_change), and not a page
        -- clearing them either.
        if pg_trigger_depth() <= 1 and new.training_day_overrides is not null then
            today := public.member_today(new.id);
            used := public.training_changes_used(new.id, today);
            if used >= public.training_changes_limit() then
                raise exception 'TRAINING_CHANGES_USED_UP'
                    using hint = 'Training days can be changed twice a week. The next change is possible on Monday.',
                          errcode = 'check_violation';
            end if;
            insert into public.training_day_changes (user_id, changed_on) values (new.id, today);
        end if;
        perform public.record_training_layout(new.id);
    end if;
    return new;
end;
$$;

drop trigger if exists record_layout_on_overrides on public.profiles;
create trigger record_layout_on_overrides
    after update on public.profiles
    for each row execute function public.on_training_overrides_change();

-- For the calendar: {used, limit, left, week_start, next_week}.
create or replace function public.my_training_changes(p_today date default null)
returns jsonb
language plpgsql
stable
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    d date;
    used integer;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    d := public.caller_today(me, p_today);
    used := public.training_changes_used(me, d);
    return jsonb_build_object(
        'used', used,
        'limit', public.training_changes_limit(),
        'left', greatest(0, public.training_changes_limit() - used),
        'week_start', date_trunc('week', d)::date,
        'next_week', date_trunc('week', d)::date + 7);
end;
$$;

revoke execute on function public.my_training_changes(date) from public, anon;
grant execute on function public.my_training_changes(date) to authenticated;
-- ---------------------------------------------------------------------------

-- Everyone who already has a plan starts with the layout they have now.
-- Only for members with no history yet, so running this file again never
-- rewrites what somebody's weeks looked like.
insert into public.training_layouts (user_id, effective_from, layout)
select p.id, date '2000-01-01', public.training_layout(w.days, p.training_day_overrides)
  from public.profiles p
  join public.workout_plans w on w.user_id = p.id
 where coalesce(w.days, 0) > 0
   and not exists (select 1 from public.training_layouts t where t.user_id = p.id)
on conflict do nothing;

-- Where a member is on the clock, as minutes ahead of UTC, so the server can
-- tell what "today" is for them when the page is not there to say (someone
-- else looking at their profile). Set by my_streak(); a wrong value moves
-- their day by a few hours at most.
alter table public.profiles add column if not exists utc_offset_minutes smallint;

create or replace function public.member_today(p_user uuid)
returns date
language sql
stable
security definer set search_path = ''
as $$
    select ((now() at time zone 'utc') + make_interval(mins => coalesce(
        (select p.utc_offset_minutes from public.profiles p where p.id = p_user), 0)::integer))::date;
$$;

revoke execute on function public.member_today(uuid) from public, anon, authenticated;

-- The day the caller means by "today": the date the page sends, trusted to
-- within a day of the server's, or the member's own clock when there is none.
-- The server's date is UTC's whatever time zone a request asks for
-- (PostgREST sets one from a "Prefer: timezone" header).
create or replace function public.caller_today(p_user uuid, p_today date)
returns date
language sql
stable
security definer set search_path = ''
set timezone = 'UTC'
as $$
    select case when p_today is null then public.member_today(p_user)
                else least(greatest(p_today, current_date - 1), current_date + 1) end;
$$;

revoke execute on function public.caller_today(uuid, date) from public, anon, authenticated;

-- The earliest date it can be anywhere on Earth right now (UTC-12). A page
-- may send a "today" a day behind the server's; for anything that would
-- reach back in time (dating a saver, cancelling a holiday that began) the
-- date is never taken as earlier than this.
create or replace function public.earliest_today()
returns date
language sql
stable
set search_path = ''
as $$
    select ((now() at time zone 'utc') - interval '12 hours')::date;
$$;


-- ---------------------------------------------------------------------------
-- The shop
--
-- Points buy nothing (10/11/2026): rank points only set your rank. The shop
-- sells one thing for money, a saved week (the Saved week section at the end
-- of this file), stored here as a 7-day holiday row with its payment_id, so
-- the streak and the rank read it as they read any holiday. Savers and
-- holidays bought with XP before then count until used or over; the functions
-- that sold them only say the shop has changed.
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists xp_spent integer not null default 0 check (xp_spent >= 0);

create or replace function public.shop_prices()
returns jsonb
language sql
immutable
set search_path = ''
as $$
    select '{"saver": 50, "saver_max": 2, "holiday": {"7": 100, "10": 130, "30": 300}}'::jsonb;
$$;

create table if not exists public.shop_purchases (
    id bigint generated always as identity primary key,
    user_id uuid not null references auth.users (id) on delete cascade,
    item text not null check (item in ('saver', 'holiday')),
    cost integer not null check (cost >= 0),
    bought_on date not null,
    starts_on date,
    days integer,
    created_at timestamptz not null default now(),
    cancelled_at timestamptz,
    check (item <> 'holiday' or (starts_on is not null and days is not null and days in (7, 10, 30)))
);

create index if not exists shop_purchases_user_idx on public.shop_purchases (user_id, item);

alter table public.shop_purchases enable row level security;
revoke all privileges on table public.shop_purchases from public, anon, authenticated;


-- The streak itself. p_today is the caller's local date, since "today" in
-- Belgrade is not "today" on the server; it is only trusted within a day of
-- the server's own date, and when nobody gives one the member's own clock
-- (member_today) decides. Returns:
--   current, best, shields, sessions (planned sessions done in the current
--   run), at_risk (today's session is still open), today ('done' | 'rest' |
--   'pending' | 'none'), has_plan, shield_used (ever), next_milestone, and
--   history: one entry per day from the Monday seven weeks back to today,
--   each 'done' | 'rest' | 'missed' | 'shield' | 'pending' | 'none'.
-- The walk looks back 800 days, which is as long as a streak can be told
-- apart; the last milestone is two years.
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
            history := history || jsonb_build_object('d', d, 's', state);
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


-- Your own streak. The page also says how far ahead of UTC its clock is,
-- which is remembered for the times the server has to guess your "today".
drop function if exists public.my_streak(date);
create or replace function public.my_streak(p_today date default null, p_utc_offset integer default null)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
begin
    if auth.uid() is null then raise exception 'You must be logged in'; end if;

    if p_utc_offset is not null then
        update public.profiles
           set utc_offset_minutes = greatest(-720, least(840, p_utc_offset))
         where id = auth.uid()
           and utc_offset_minutes is distinct from greatest(-720, least(840, p_utc_offset));
    end if;

    -- Skipped days cost rank points. Every page that shows your streak asks
    -- for it first (Home on every visit), so they are settled here. A
    -- problem there must never take the streak down with it.
    begin
        perform public.ranked_settle(auth.uid(), public.caller_today(auth.uid(), p_today));
    exception when others then
        raise warning 'ranked_settle failed for %: %', auth.uid(), sqlerrm;
    end;

    return public.streak_for(auth.uid(), p_today);
end;
$$;

revoke execute on function public.my_streak(date, integer) from public, anon;
grant execute on function public.my_streak(date, integer) to authenticated;


-- Your friends' streaks, for the row of faces on the hub.
create or replace function public.friend_streaks(p_today date default null)
returns table (username text, current integer, best integer, at_risk boolean)
language sql
stable
security definer set search_path = ''
as $$
    select p.username,
           (s->>'current')::integer,
           (s->>'best')::integer,
           (s->>'at_risk')::boolean
      from public.friendships f
      join public.profiles p
        on p.id = case when f.requester_id = auth.uid() then f.addressee_id else f.requester_id end
      cross join lateral public.streak_for(p.id, p_today) s
     where auth.uid() is not null
       and f.status = 'accepted'
       and (f.requester_id = auth.uid() or f.addressee_id = auth.uid())
       and p.username is not null;
$$;

revoke execute on function public.friend_streaks(date) from public, anon;
grant execute on function public.friend_streaks(date) to authenticated;


-- The current streak of a handful of people by username, for the flame shown
-- beside names in the feed, chats and lists. The same number their public
-- profile shows; sixty names at most per call.
-- The flame beside each name, and whether the member is an admin (admins
-- wear the crown whatever their streak). The row shape changed once, hence
-- the drop.
drop function if exists public.streak_badges(text[], date);
create function public.streak_badges(p_usernames text[], p_today date default null)
returns table (username text, current integer, admin boolean)
language sql
stable
security definer set search_path = ''
as $$
    select p.username, (public.streak_for(p.id, p_today) ->> 'current')::integer, p.is_admin
      from public.profiles p
     where auth.uid() is not null
       and p.username is not null
       and lower(p.username) in (select lower(u) from unnest(p_usernames[1:60]) u);
$$;

revoke execute on function public.streak_badges(text[], date) from public, anon;
grant execute on function public.streak_badges(text[], date) to authenticated;


-- Everything the shop page shows: the saved week (whether it is on sale, its
-- price, the booking window, the months and days already taken, a suggested
-- start, a payment still open, the weeks booked), the savers held and the
-- holidays bought with XP. why_not 'cancel_limit' (3 weeks cancelled in 30
-- days) comes with book_from, the day booking opens again. xp, spent,
-- balance and prices are kept for a shop page cached before 10/11/2026: 0,
-- so its buy buttons stay off. Writes nothing.
create or replace function public.shop_state(p_today date default null)
returns jsonb
language plpgsql
stable
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    rules jsonb := public.saved_week_rules();
    today date;
    latest date;
    s jsonb;
    sales text;
    admin boolean;
    why text;
    book_from date;
    used date[];
    taken jsonb;
    suggested date;
    pend jsonb;
    weeks jsonb;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    today := public.caller_today(me, p_today);
    latest := today + (rules ->> 'ahead')::integer;
    s := public.streak_for(me, today);
    sales := coalesce((select c.saved_week from public.payments_config c), 'off');
    admin := coalesce((select p.is_admin from public.profiles p where p.id = me), false);
    book_from := public.saved_week_book_from(me, sales = 'live');
    why := case when sales = 'off' or (sales = 'test' and not admin) then 'coming_soon'
                when coalesce((select u.is_anonymous from auth.users u where u.id = me), false) then 'save_account'
                when exists (select 1 from public.payments x where x.user_id = me and x.status = 'disputed') then 'paused'
                when book_from is not null then 'cancel_limit'
           end;

    -- The months already claimed, from this one on (a hold only while it lasts).
    select coalesce(array_agg(distinct x.month order by x.month), '{}') into used
      from public.payments x
     where x.user_id = me and x.product = 'saved_week' and x.uses_month
       and (x.status <> 'pending' or x.hold_until > now())
       and x.month >= today - (extract(day from today)::integer - 1);

    -- Every holiday and saved week going on now or still to come.
    select coalesce(jsonb_agg(jsonb_build_object(
               'from', sp.starts_on, 'to', sp.starts_on + sp.days - 1,
               'kind', case when sp.payment_id is not null then 'saved_week' else 'holiday' end)
             order by sp.starts_on, sp.id), '[]'::jsonb)
      into taken
      from public.shop_purchases sp
     where sp.user_id = me and sp.item = 'holiday' and sp.cancelled_at is null
       and sp.starts_on + sp.days - 1 >= today;

    -- The first free week from tomorrow (a week booked ahead can still be
    -- cancelled), else today when that is free.
    select g.d into suggested
      from (select today + i as d, i = 0 as is_today from generate_series(0, latest - today) i) g
     where not ((g.d - (extract(day from g.d)::integer - 1)) = any(used))
       and not exists (select 1 from public.shop_purchases sp
                        where sp.user_id = me and sp.item = 'holiday' and sp.cancelled_at is null
                          and sp.starts_on <= g.d + 6 and g.d <= sp.starts_on + sp.days - 1)
     order by g.is_today, g.d
     limit 1;

    select jsonb_build_object('id', x.id, 'starts_on', x.starts_on, 'ends_on', x.ends_on, 'hold_until', x.hold_until)
      into pend
      from public.payments x
     where x.user_id = me and x.status = 'pending' and x.hold_until > now()
     order by x.created_at desc, x.id desc
     limit 1;

    -- Paid weeks not over yet, and refunds and disputes of the last 30 days.
    select coalesce(jsonb_agg(jsonb_build_object(
               'id', x.id, 'starts_on', x.starts_on, 'ends_on', x.ends_on,
               'status', case when x.status = 'paid' and x.starts_on > today then 'upcoming'
                              when x.status = 'paid' then 'active'
                              when x.status = 'refund_due' then 'refunding'
                              else x.status end,
               'can_cancel', x.status = 'paid' and x.starts_on > greatest(today, public.earliest_today()),
               'amount_cents', x.amount_cents, 'currency', x.currency, 'test', not x.livemode, 'reason', x.reason)
             order by x.starts_on, x.id), '[]'::jsonb)
      into weeks
      from public.payments x
     where x.user_id = me and x.product = 'saved_week'
       and ((x.status = 'paid' and x.ends_on >= today)
            or (x.status in ('refund_due', 'refunded', 'disputed')
                and greatest(x.created_at, x.paid_at, x.closed_at) >= now() - interval '30 days'));

    return jsonb_build_object(
        'today', today,
        'streak', coalesce((s ->> 'current')::integer, 0),
        'earned_savers', coalesce((s ->> 'shields')::integer, 0),
        'bought_savers', coalesce((s ->> 'savers')::integer, 0),
        'xp', 0,
        'spent', 0,
        'balance', 0,
        'prices', public.shop_prices(),
        'holidays', (
            select coalesce(jsonb_agg(jsonb_build_object(
                       'id', sp.id,
                       'starts_on', sp.starts_on,
                       'ends_on', sp.starts_on + sp.days - 1,
                       'days', sp.days,
                       'cost', sp.cost,
                       'status', case when sp.starts_on > today then 'upcoming'
                                      when sp.starts_on + sp.days - 1 >= today then 'active'
                                      else 'past' end)
                   order by sp.starts_on), '[]'::jsonb)
              from public.shop_purchases sp
             where sp.user_id = me and sp.item = 'holiday' and sp.cancelled_at is null
               and sp.payment_id is null
               and sp.starts_on + sp.days - 1 >= today - 30),
        'saved_week', jsonb_build_object(
            'sales', sales,
            'test', sales = 'test' and admin,
            'why_not', why,
            'price_cents', (rules ->> 'cents')::integer,
            'currency', rules ->> 'currency',
            'days', (rules ->> 'days')::integer,
            'earliest', today,
            'latest', latest,
            'months_used', to_jsonb(used),
            'taken', taken,
            'suggested', suggested,
            'pending', pend,
            'weeks', weeks)
          || case when why = 'cancel_limit' then jsonb_build_object('book_from', book_from) else '{}'::jsonb end
    );
end;
$$;

revoke execute on function public.shop_state(date) from public, anon;
grant execute on function public.shop_state(date) to authenticated;


-- Savers and holidays were sold for XP until 10/11/2026. These three keep
-- their signatures and grants for a shop page cached before then, which may
-- call them once; holidays bought with XP run their course (no cancelling).
create or replace function public.buy_streak_saver(p_today date default null)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
begin
    if auth.uid() is null then raise exception 'You must be logged in'; end if;
    raise exception 'The shop has changed. Reload the page.';
end;
$$;

revoke execute on function public.buy_streak_saver(date) from public, anon;
grant execute on function public.buy_streak_saver(date) to authenticated;


create or replace function public.buy_holiday(p_days integer, p_start date, p_today date default null)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
begin
    if auth.uid() is null then raise exception 'You must be logged in'; end if;
    raise exception 'The shop has changed. Reload the page.';
end;
$$;

revoke execute on function public.buy_holiday(integer, date, date) from public, anon;
grant execute on function public.buy_holiday(integer, date, date) to authenticated;


create or replace function public.cancel_holiday(p_id bigint, p_today date default null)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
begin
    if auth.uid() is null then raise exception 'You must be logged in'; end if;
    raise exception 'The shop has changed. Reload the page.';
end;
$$;

revoke execute on function public.cancel_holiday(bigint, date) from public, anon;
grant execute on function public.cancel_holiday(bigint, date) to authenticated;


-- ---------------------------------------------------------------------------
-- Keeping the logs honest
--
-- The pages write calendar_logs and set_logs directly, so the rules that make
-- a streak worth anything live on the rows themselves: a workout can only be
-- ticked off for today (a day either side, for time zones) and an eaten meal
-- for today or yesterday (up to two days back in UTC),
-- the server stamps when a set was logged, and xp_awarded cannot be reset to
-- collect the same XP twice. The checks apply to the authenticated role only,
-- so the grant functions (which run as the owner) are unaffected. Their dates
-- are the server's in UTC whatever time zone a request asks for (PostgREST
-- sets one from a "Prefer: timezone" header), so each guard is pinned to UTC.
-- ---------------------------------------------------------------------------
create or replace function public.guard_calendar_log()
returns trigger
language plpgsql
set search_path = ''
set timezone = 'UTC'
as $$
begin
    -- A done workout is taken back (unticked, or its day deleted) in the
    -- window a tick has and no later: Ranked's placement day and its skipped-
    -- day charges are worked out from the done days, so taking an old one
    -- back would move the placement and undo the charges since. A deleted
    -- account's rows go by cascade, run as the table's owner: not checked.
    if tg_op = 'DELETE' then
        if current_user in ('authenticated', 'anon') and old.workout_done
           and (old.log_date < current_date - 1 or old.log_date > current_date + 1) then
            raise exception 'A workout can only be unticked on the day';
        end if;
        return old;
    end if;

    if current_user in ('authenticated', 'anon') then
        if tg_op = 'INSERT' then
            new.xp_awarded := false;
        elsif new.xp_awarded is distinct from old.xp_awarded then
            raise exception 'XP is awarded by the server';
        elsif new.log_date <> old.log_date or new.user_id <> old.user_id then
            raise exception 'A logged day cannot be moved to another date';
        end if;

        -- Only a fresh tick is checked. The pages save with an upsert, which
        -- arrives here as an INSERT even when the day is already there, so a
        -- weigh-in on an old day that was done long ago must still go through.
        -- A weigh-in outside 20 to 400 kg can only be a typo.
        if new.weight_kg is not null and (new.weight_kg < 20 or new.weight_kg > 400) then
            raise exception 'Enter a weight between 20 and 400 kg';
        end if;

        if new.workout_done
           and (new.log_date < current_date - 1 or new.log_date > current_date + 1)
           and (case when tg_op = 'INSERT'
                     then not exists (select 1 from public.calendar_logs c
                                       where c.user_id = new.user_id and c.log_date = new.log_date and c.workout_done)
                     else not old.workout_done end) then
            raise exception 'A workout can only be ticked off on the day';
        end if;

        -- An untick arrives as an UPDATE, the pages' upsert too (by its
        -- conflict path), so the INSERT half of an upsert is never refused
        -- for it.
        if tg_op = 'UPDATE' and old.workout_done and not new.workout_done
           and (old.log_date < current_date - 1 or old.log_date > current_date + 1) then
            raise exception 'A workout can only be unticked on the day';
        end if;

        -- Eaten meals (food-plan.html) count only on the day too, but the
        -- menu also lets you tick yesterday, and on an evening west of UTC
        -- (Texas after about 19:00) yesterday is two days back by the
        -- server's clock, hence the - 2. An INSERT with an empty list is not
        -- checked: the workout and weight upserts arrive as an INSERT with
        -- the default '{}' even when the day has meals, and their DO UPDATE
        -- leaves meals_done alone.
        if (new.log_date < current_date - 2 or new.log_date > current_date + 1)
           and (case when tg_op = 'INSERT'
                     then cardinality(new.meals_done) > 0
                          and new.meals_done is distinct from coalesce(
                              (select c.meals_done from public.calendar_logs c
                                where c.user_id = new.user_id and c.log_date = new.log_date), '{}')
                     else new.meals_done is distinct from old.meals_done end) then
            raise exception 'Meals can only be ticked off on the day';
        end if;
    end if;

    -- updated_at is when the workout or the weigh-in was logged (the friend
    -- feed shows a training day at that time), so ticking off a meal alone
    -- leaves it where it was.
    if tg_op = 'UPDATE'
       and new.meals_done is distinct from old.meals_done
       and (new.workout_done, new.weight_kg, new.xp_awarded) is not distinct from (old.workout_done, old.weight_kg, old.xp_awarded) then
        new.updated_at := old.updated_at;
    else
        new.updated_at := now();
    end if;
    return new;
end;
$$;

drop trigger if exists guard_calendar_log on public.calendar_logs;
create trigger guard_calendar_log
    before insert or update on public.calendar_logs
    for each row execute function public.guard_calendar_log();


-- Its dates are the server's in UTC, whatever time zone a request asks for
-- (PostgREST sets one from a "Prefer: timezone" header): a duel's week locks
-- on them (duels-migration.sql).
create or replace function public.guard_set_log()
returns trigger
language plpgsql
set search_path = ''
set timezone = 'UTC'
as $$
begin
    if current_user in ('authenticated', 'anon') then
        if tg_op = 'UPDATE' and (new.log_date <> old.log_date or new.user_id <> old.user_id) then
            raise exception 'A logged set cannot be moved to another date';
        end if;
        if new.log_date < current_date - 1 or new.log_date > current_date + 1 then
            raise exception 'Sets can only be logged on the day';
        end if;
        -- Stamped once, when the set is first ticked; re-ticking keeps it.
        new.created_at := case when tg_op = 'INSERT' then now() else old.created_at end;
    end if;
    return new;
end;
$$;

drop trigger if exists guard_set_log on public.set_logs;
create trigger guard_set_log
    before insert or update on public.set_logs
    for each row execute function public.guard_set_log();


-- A session can only be moved from a day in the last two weeks to one in the
-- next month, which is more than the calendar offers; this stops a miss from
-- months ago being tidied away, or parked on a date that never comes.
create or replace function public.guard_calendar_reschedule()
returns trigger
language plpgsql
set search_path = ''
set timezone = 'UTC'
as $$
begin
    if current_user in ('authenticated', 'anon') then
        if new.original_date < current_date - 14 then
            raise exception 'Only sessions from the last two weeks can be moved';
        end if;
        if new.rescheduled_date > current_date + 30 then
            raise exception 'A session can be moved a month ahead at most';
        end if;
    end if;
    return new;
end;
$$;

drop trigger if exists guard_calendar_reschedule on public.calendar_reschedules;
create trigger guard_calendar_reschedule
    before insert or update on public.calendar_reschedules
    for each row execute function public.guard_calendar_reschedule();


-- End of streaks


-- A workout day pays rank points (the Ranked section) and is recorded once;
-- returns {xp, base, bonus, streak, best_before, best}.
-- Which days have been paid, kept apart from calendar_logs: that row belongs
-- to the member, who could delete it and tick the day again.
create table if not exists public.xp_day_awards (
    user_id uuid not null references auth.users (id) on delete cascade,
    log_date date not null,
    created_at timestamptz not null default now(),
    primary key (user_id, log_date)
);

alter table public.xp_day_awards enable row level security;
revoke all privileges on table public.xp_day_awards from public, anon, authenticated;

insert into public.xp_day_awards (user_id, log_date)
select c.user_id, c.log_date from public.calendar_logs c where c.xp_awarded
on conflict do nothing;

-- A workout day: 8 rank points with sets logged, 1 when only ticked off, 20
-- more on the day that keeps the week (Ranked section). The day is recorded
-- once in xp_day_awards; the RP is worked out from the logs by
-- ranked_settle(), so ticking first and logging sets later the same day tops
-- it up. Returns {xp, base, bonus, streak, best_before, best}: xp is what
-- this settle added to the season's earned RP; best_before and best are the
-- season's best rank before and after it (the "New rank" toast).
drop function if exists public.grant_workout_done_xp(date);
create function public.grant_workout_done_xp(p_log_date date)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    today date;
    yr integer;
    before_rp integer;
    after_rp integer;
    before_best text;
    after_best text;
    streak integer;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if not exists (select 1 from public.calendar_logs c
                    where c.user_id = me and c.log_date = p_log_date and c.workout_done) then
        return jsonb_build_object('xp', 0, 'base', 0, 'bonus', 0, 'streak', 0, 'best_before', null, 'best', null);
    end if;
    insert into public.xp_day_awards (user_id, log_date) values (me, p_log_date) on conflict do nothing;
    update public.calendar_logs set xp_awarded = true
     where user_id = me and log_date = p_log_date and not xp_awarded;

    today := public.caller_today(me, null);
    yr := extract(isoyear from today)::integer;
    select m.earned, m.best into before_rp, before_best
      from public.ranked_members m where m.user_id = me and m.season = yr;
    begin
        perform public.ranked_settle(me, today);
    exception when others then
        raise warning 'ranked_settle failed for %: %', me, sqlerrm;
    end;
    select m.earned, m.best into after_rp, after_best
      from public.ranked_members m where m.user_id = me and m.season = yr;
    streak := coalesce((public.streak_for(me, p_log_date) ->> 'current')::integer, 0);
    return jsonb_build_object(
        'xp', greatest(0, coalesce(after_rp, 0) - coalesce(before_rp, 0)),
        'base', greatest(0, coalesce(after_rp, 0) - coalesce(before_rp, 0)),
        'bonus', 0, 'streak', streak,
        'best_before', coalesce(before_best, 'unranked'), 'best', coalesce(after_best, 'unranked'));
end;
$$;

revoke execute on function public.grant_workout_done_xp(date) from public, anon;
grant execute on function public.grant_workout_done_xp(date) to authenticated;


-- A full week is checked against the plan on the server and recorded; it
-- pays nothing.
create or replace function public.grant_week_complete_xp(p_week_start date)
returns void
language plpgsql
security definer set search_path = ''
set timezone = 'UTC'
as $$
declare
    layout boolean[];
    planned integer := 0;
    i integer;
begin
    if auth.uid() is null then
        raise exception 'You must be logged in';
    end if;

    -- A Monday, this week or last, measured against the plan each day had.
    if p_week_start is null or extract(isodow from p_week_start) <> 1
       or p_week_start > current_date + 1 or p_week_start < current_date - 14 then
        return;
    end if;

    for i in 1..7 loop
        layout := public.layout_on(auth.uid(), p_week_start + (i - 1));
        if layout is not null and layout[i] then
            planned := planned + 1;
            if not exists (
                select 1 from public.calendar_logs c
                 where c.user_id = auth.uid() and c.log_date = p_week_start + (i - 1) and c.workout_done
            ) then
                return;
            end if;
        end if;
    end loop;
    if planned = 0 then return; end if;

    insert into public.xp_week_awards (user_id, week_start)
    values (auth.uid(), p_week_start)
    on conflict do nothing;
end;
$$;

revoke execute on function public.grant_week_complete_xp(date) from public, anon;
grant execute on function public.grant_week_complete_xp(date) to authenticated;


-- Achievements, with the streak milestones added (they pay nothing since
-- 10/11/2026). This also fixes the function itself: it subtracted a bigint
-- from a date, which Postgres refuses, so every call failed.
create or replace function public.claim_achievements()
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    prof public.profiles;
    out_list jsonb := '[]'::jsonb;

    v_workouts integer;
    v_weeks integer;
    v_run integer;
    v_ratings integer;
    v_goals integer;
    v_meal_days integer;
    v_weight_weeks integer;
    v_has_plan boolean;
    v_has_food boolean;
    v_first_weight boolean;
    v_comeback boolean;
    v_streak jsonb;
    v_best integer;
begin
    if me is null then
        raise exception 'You must be logged in';
    end if;

    select * into prof from public.profiles where id = me;
    if not found then
        return out_list;
    end if;

    -- The longest streak ever, so a milestone stays earned after a break.
    v_streak := public.streak_for(me, null);
    v_best := coalesce((v_streak ->> 'best')::integer, 0);

    select count(*) into v_workouts
        from public.calendar_logs where user_id = me and workout_done;

    select count(*) into v_ratings
        from public.gym_ratings where user_id = me;

    select count(*) into v_goals
        from public.xp_goals_built where user_id = me;

    select count(*) into v_meal_days
        from public.calendar_logs
        where user_id = me and coalesce(array_length(meals_done, 1), 0) > 0;

    select exists (select 1 from public.workout_plans where user_id = me) into v_has_plan;
    select exists (select 1 from public.food_plans where user_id = me) into v_has_food;
    select exists (select 1 from public.calendar_logs where user_id = me and weight_kg is not null)
        into v_first_weight;

    -- Longest run of consecutive completed weeks.
    select coalesce(max(run_length), 0) into v_run
    from (
        select count(*) as run_length
        from (
            select week_start,
                   week_start - (dense_rank() over (order by week_start) * 7)::integer as grp
            from public.xp_week_awards
            where user_id = me
        ) marked
        group by grp
    ) runs;

    select count(*) into v_weeks from public.xp_week_awards where user_id = me;

    -- Weeks in a row with at least one weigh-in.
    select coalesce(max(run_length), 0) into v_weight_weeks
    from (
        select count(*) as run_length
        from (
            select wk, wk - (dense_rank() over (order by wk) * 7)::integer as grp
            from (
                select distinct date_trunc('week', log_date)::date as wk
                from public.calendar_logs
                where user_id = me and weight_kg is not null
            ) weeks
        ) marked
        group by grp
    ) runs;

    -- A session logged at least 14 days after the one before it.
    select exists (
        select 1 from (
            select log_date, lag(log_date) over (order by log_date) as prev
            from public.calendar_logs
            where user_id = me and workout_done
        ) gaps
        where prev is not null and log_date - prev >= 14
    ) into v_comeback;

    out_list := out_list || public.award_achievement(me, 'first_workout_plan', 'A new beginning', 20, v_has_plan);
    out_list := out_list || public.award_achievement(me, 'first_food_plan', 'Fuelled up', 15, v_has_food);
    out_list := out_list || public.award_achievement(me, 'workouts_10', 'Getting into it', 25, v_workouts >= 10);
    out_list := out_list || public.award_achievement(me, 'workouts_100', 'Century', 100, v_workouts >= 100);
    out_list := out_list || public.award_achievement(me, 'two_full_weeks', 'Two in a row', 30, v_run >= 2);
    out_list := out_list || public.award_achievement(me, 'perfect_month', 'Perfect month', 60, v_run >= 4);
    out_list := out_list || public.award_achievement(me, 'first_weight', 'On the scales', 10, v_first_weight);
    out_list := out_list || public.award_achievement(me, 'weight_4_weeks', 'Tracking it', 30, v_weight_weeks >= 4);
    out_list := out_list || public.award_achievement(me, 'rated_5_gyms', 'Critic', 20, v_ratings >= 5);
    out_list := out_list || public.award_achievement(me, 'favourite_gym', 'Regular', 10, prof.favorite_gym_id is not null);
    out_list := out_list || public.award_achievement(me, 'both_plans', 'Fully kitted', 25, v_has_plan and v_has_food);
    out_list := out_list || public.award_achievement(me, 'profile_complete', 'All filled in', 20,
        prof.avatar_url is not null and prof.username is not null and prof.bio is not null
        and prof.weight is not null and prof.height is not null
        and prof.age is not null and prof.gender is not null);
    out_list := out_list || public.award_achievement(me, 'one_year', 'One year in', 50,
        prof.created_at <= now() - interval '365 days');
    out_list := out_list || public.award_achievement(me, 'supporter', 'Supporter', 25,
        public.has_premium(me));
    out_list := out_list || public.award_achievement(me, 'comeback', 'Comeback', 20, v_comeback);
    out_list := out_list || public.award_achievement(me, 'variety_3_goals', 'Variety', 30, v_goals >= 3);
    out_list := out_list || public.award_achievement(me, 'meals_tracked', 'Meal tracker', 15, v_meal_days >= 7);
    out_list := out_list || public.award_achievement(me, 'streak_7', 'One week strong', 20, v_best >= 7);
    out_list := out_list || public.award_achievement(me, 'streak_30', 'Thirty days', 60, v_best >= 30);
    out_list := out_list || public.award_achievement(me, 'streak_100', 'Hundred days', 150, v_best >= 100);
    out_list := out_list || public.award_achievement(me, 'streak_365', 'A full year', 400, v_best >= 365);
    out_list := out_list || public.award_achievement(me, 'shield_saved', 'Close call', 10,
        coalesce((v_streak ->> 'shield_used')::boolean, false));

    return out_list;
end;
$$;

revoke execute on function public.claim_achievements() from public, anon;
grant execute on function public.claim_achievements() to authenticated;


-- Public profiles carry the streak.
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
    viewer_gym text;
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

    streak := public.streak_for(target.id, null);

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

    if rel not in ('self', 'friend') then return result; end if;

    -- Their week, on their own clock: Monday to Sunday, done or not.
    week_start := date_trunc('week', public.member_today(target.id))::date;
    select p.favorite_gym_id into viewer_gym from public.profiles p where p.id = me;

    -- The week with the most sessions (the latest one on a tie).
    select w.wk, w.n into top_week, top_count
      from (select date_trunc('week', c.log_date)::date as wk, count(*)::integer as n
              from public.calendar_logs c
             where c.user_id = target.id and c.workout_done
             group by 1) w
     order by w.n desc, w.wk desc
     limit 1;

    result := result || jsonb_build_object(
        'friends_since', (select coalesce(f.responded_at, f.created_at)
                            from public.friendships f
                           where f.status = 'accepted'
                             and ((f.requester_id = me and f.addressee_id = target.id)
                               or (f.requester_id = target.id and f.addressee_id = me))
                           limit 1),
        'week', (select jsonb_agg(exists (select 1 from public.calendar_logs c
                                           where c.user_id = target.id and c.workout_done
                                             and c.log_date = week_start + d)
                                  order by d)
                   from generate_series(0, 6) d),
        'week_count', (select count(*) from public.calendar_logs c
                        where c.user_id = target.id and c.workout_done
                          and c.log_date between week_start and week_start + 6),
        -- Only the one gym they chose to show, by name, if they still have it saved.
        'gym', (select jsonb_build_object('name', g.name,
                                          'same_as_you', rel <> 'self' and coalesce(viewer_gym = g.gym_osm_id, false))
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
        'shows_records', coalesce(target.show_records, false)
    );

    if rel = 'self' or coalesce(target.show_records, false) then
        result := result || jsonb_build_object('records', public.records_for(target.id));
    end if;
    return result;
end;
$$;

revoke execute on function public.public_profile(text) from public, anon;
grant execute on function public.public_profile(text) to authenticated;


notify pgrst, 'reload schema';
