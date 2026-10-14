-- Changing training days: twice a week, any number of swaps per change.
--
-- On the calendar a member can move their training days around the week
-- (swap as many as they like, two training days can trade sessions, then
-- confirm). Each confirmed change is one of two allowed per week (Monday to
-- Sunday, on the member's own clock); the third is refused by the trigger on
-- profiles.training_day_overrides, so a page cannot get round it. The
-- overrides may now hold session numbers instead of true (two training days
-- trading places), so training_layout() is updated too, and a new plan
-- clears the old plan's days from the server. Everything here is also in
-- schema.sql (Streaks section); built by tools/build-training-changes-
-- migration.sh, so edit schema.sql and rebuild. Needs the streaks migration
-- (record_training_layout, member_today, caller_today). Run once in the
-- Supabase SQL editor. Safe to run again.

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


notify pgrst, 'reload schema';
