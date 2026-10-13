-- Daily tasks on Home.
--
-- Home lists today's training first, then the everyday habits every member
-- gets: "Sleep 8 hours" (a tick) and "Drink 2L of water" (0 / 2 L, +250 ml a
-- tap). Ticks are saved per day in daily_tasks, written only through
-- set_daily_task(), and finishing a task pays 2 XP once per task per day
-- (daily_task_awards keeps the record, so un-ticking and ticking again pays
-- nothing). The list, goals and XP live only in daily_task_list(). Needs the
-- streaks migration (caller_today) and the XP system (apply_xp), both already
-- run. Run once in the Supabase SQL editor; schema.sql has the same at the
-- end. Safe to run again.

-- ==========================================================================
-- Daily tasks (the list on Home)
-- ==========================================================================
-- Today's training comes from the plan and is ticked off as before. Under it,
-- every member gets the same everyday habits. Which tasks exist, their goals
-- and what they pay live only in daily_task_list(), so a page cannot invent a
-- task or an amount. Finishing a task pays its XP once per task per day:
-- un-ticking and ticking again pays nothing, because daily_task_awards keeps
-- the record apart from the member's own row (as xp_day_awards does for
-- sessions). "Today" is the page's date, trusted to within a day.

-- In the order the page shows them. goal and step are for counted tasks
-- ("0 / 2 L", +0.25 a tap); a task without a goal is a plain tick.
create or replace function public.daily_task_list()
returns jsonb
language sql
immutable
set search_path = ''
as $$
    select '[
        {"task": "sleep", "goal": null, "step": null, "xp": 2},
        {"task": "water", "goal": 2, "step": 0.25, "xp": 2}
    ]'::jsonb;
$$;

revoke execute on function public.daily_task_list() from public, anon;
grant execute on function public.daily_task_list() to authenticated;

create table if not exists public.daily_tasks (
    user_id uuid not null references auth.users (id) on delete cascade,
    day date not null,
    task text not null,
    status text not null default 'todo' check (status in ('todo', 'done', 'skipped')),
    progress numeric(7, 2) not null default 0 check (progress >= 0),
    updated_at timestamptz not null default now(),
    primary key (user_id, day, task)
);

-- Read and written only through the functions below.
alter table public.daily_tasks enable row level security;
revoke all privileges on table public.daily_tasks from public, anon, authenticated;

create table if not exists public.daily_task_awards (
    user_id uuid not null references auth.users (id) on delete cascade,
    day date not null,
    task text not null,
    created_at timestamptz not null default now(),
    primary key (user_id, day, task)
);

alter table public.daily_task_awards enable row level security;
revoke all privileges on table public.daily_task_awards from public, anon, authenticated;

-- The caller's tasks for a day: {day, tasks: [{task, goal, step, xp, status,
-- progress, paid}]}, every task in the list whether touched yet or not.
create or replace function public.my_daily_tasks(p_today date default null)
returns jsonb
language plpgsql
stable
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    d date;
    result jsonb;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    d := public.caller_today(me, p_today);

    select coalesce(jsonb_agg(jsonb_build_object(
               'task', l.value ->> 'task',
               'goal', l.value -> 'goal',
               'step', l.value -> 'step',
               'xp', (l.value ->> 'xp')::integer,
               'status', coalesce(t.status, 'todo'),
               'progress', coalesce(t.progress, 0),
               'paid', a.task is not null
           ) order by l.n), '[]'::jsonb)
      into result
      from jsonb_array_elements(public.daily_task_list()) with ordinality as l(value, n)
      left join public.daily_tasks t
             on t.user_id = me and t.day = d and t.task = l.value ->> 'task'
      left join public.daily_task_awards a
             on a.user_id = me and a.day = d and a.task = l.value ->> 'task';

    return jsonb_build_object('day', d, 'tasks', result);
end;
$$;

revoke execute on function public.my_daily_tasks(date) from public, anon;
grant execute on function public.my_daily_tasks(date) to authenticated;

-- Ticks, skips or un-ticks a task, or sets a counted task's amount. A counted
-- task is kept in whole steps between 0 and its goal: done means full, and a
-- task that is not done never shows full. Returns what was saved and the XP
-- paid for it: {day, task, status, progress, xp}.
create or replace function public.set_daily_task(
    p_task text,
    p_status text,
    p_progress numeric default null,
    p_today date default null
)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    d date;
    spec jsonb;
    goal numeric;
    step numeric;
    amount numeric := 0;
    paid integer := 0;
begin
    if me is null then raise exception 'You must be logged in'; end if;

    select l.value into spec
      from jsonb_array_elements(public.daily_task_list()) as l(value)
     where l.value ->> 'task' = p_task;
    if spec is null then raise exception 'Unknown task'; end if;
    if p_status is null or p_status not in ('todo', 'done', 'skipped') then
        raise exception 'Unknown status';
    end if;

    d := public.caller_today(me, p_today);
    goal := (spec ->> 'goal')::numeric;
    step := (spec ->> 'step')::numeric;
    if goal is not null then
        amount := least(goal, greatest(0, floor(coalesce(p_progress, 0) / step) * step));
        if p_status = 'done' then
            amount := goal;
        elsif amount >= goal then
            amount := goal - step;
        end if;
    end if;

    insert into public.daily_tasks (user_id, day, task, status, progress, updated_at)
    values (me, d, p_task, p_status, amount, now())
    on conflict (user_id, day, task) do update
        set status = excluded.status, progress = excluded.progress, updated_at = now();

    if p_status = 'done' then
        insert into public.daily_task_awards (user_id, day, task)
        values (me, d, p_task)
        on conflict do nothing;
        if found then
            paid := (spec ->> 'xp')::integer;
            perform public.apply_xp(me, paid);
        end if;
    end if;

    return jsonb_build_object('day', d, 'task', p_task, 'status', p_status, 'progress', amount, 'xp', paid);
end;
$$;

revoke execute on function public.set_daily_task(text, text, numeric, date) from public, anon;
grant execute on function public.set_daily_task(text, text, numeric, date) to authenticated;
