-- Background reminders (Web Push). Run once in the Supabase SQL editor.
--
-- A phone or browser that has reminders turned on registers a push
-- subscription here. The send-reminders Edge Function (supabase/functions)
-- runs every 15 minutes, asks due_reminders() who should hear something now,
-- pushes it, then calls mark_reminded(). Nothing needs the site to be open.

create table if not exists public.push_subscriptions (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    endpoint text not null unique,
    p256dh text not null,
    auth text not null,
    created_at timestamptz not null default now()
);

create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists "Users read own push subscriptions" on public.push_subscriptions;
create policy "Users read own push subscriptions"
    on public.push_subscriptions for select
    using (auth.uid() = user_id);

drop policy if exists "Users remove own push subscriptions" on public.push_subscriptions;
create policy "Users remove own push subscriptions"
    on public.push_subscriptions for delete
    using (auth.uid() = user_id);

revoke all privileges on table public.push_subscriptions from public, anon, authenticated;
grant select, delete on table public.push_subscriptions to authenticated;

-- Saving goes through a function so a browser that changes hands (someone
-- else logs in on the same phone) moves its subscription to the new member
-- instead of colliding with the old row.
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
    if auth.uid() is null then raise exception 'You must be logged in'; end if;
    if coalesce(p_endpoint, '') = '' or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = ''
       or length(p_endpoint) > 2000 then
        raise exception 'Invalid subscription';
    end if;

    insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
    values (auth.uid(), p_endpoint, p_p256dh, p_auth)
    on conflict (endpoint) do update
        set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end;
$$;

revoke execute on function public.save_push_subscription(text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;

-- The last local day a member was sent their reminders, so a day gets one.
alter table public.profiles add column if not exists last_reminder_on date;

-- Who is due a reminder now, and what to say. A member is due once their own
-- clock (utc_offset_minutes, kept up to date by my_streak) passes p_hour and
-- they have not been reminded today. Mirrors the messages calendar.html used
-- to build while it was open.
create or replace function public.due_reminders(p_hour integer default 9)
returns table (user_id uuid, messages jsonb, subscriptions jsonb)
language plpgsql
security definer set search_path = ''
as $$
declare
    r record;
    today date;
    streak jsonb;
    today_state text;
    yesterday_state text;
    current_days integer;
    msgs jsonb;
begin
    for r in
        select p.id, p.utc_offset_minutes
          from public.profiles p
         where p.notifications_enabled
           and exists (select 1 from public.push_subscriptions s where s.user_id = p.id)
           and (extract(hour from (now() at time zone 'utc') + make_interval(mins => coalesce(p.utc_offset_minutes, 0)::integer)))::integer >= p_hour
           and p.last_reminder_on is distinct from public.member_today(p.id)
    loop
        today := public.member_today(r.id);
        streak := public.streak_for(r.id, today);
        if streak is null then continue; end if;

        today_state := streak ->> 'today';
        current_days := coalesce((streak ->> 'current')::integer, 0);
        msgs := '[]'::jsonb;

        select e ->> 's' into yesterday_state
          from jsonb_array_elements(streak -> 'history') e
         where (e ->> 'd')::date = today - 1;

        if yesterday_state = 'missed' then
            msgs := msgs || jsonb_build_object(
                'title', 'Missed yesterday’s workout',
                'body', 'You missed a session yesterday. Open your calendar to find a new rest day.',
                'tag', 'missed', 'url', 'calendar.html');
        end if;

        if not coalesce((streak ->> 'has_plan')::boolean, false) then
            msgs := msgs || jsonb_build_object(
                'title', 'Time to lock in 💪',
                'body', 'You don’t have a workout plan yet. Create a plan now and lock in!',
                'tag', 'daily', 'url', 'plan.html');
        elsif today_state = 'pending' and current_days > 3 then
            msgs := msgs || jsonb_build_object(
                'title', 'Your streak is at risk',
                'body', 'Don’t lose your streak, stay locked in!',
                'tag', 'daily', 'url', 'workout.html');
        elsif today_state = 'pending' then
            msgs := msgs || jsonb_build_object(
                'title', 'Training day',
                'body', 'You have a session planned today. Let’s get it.',
                'tag', 'daily', 'url', 'workout.html');
        elsif today_state <> 'done' then
            msgs := msgs || jsonb_build_object(
                'title', 'Rest day',
                'body', 'No training scheduled today, recovery is part of the plan. See you tomorrow!',
                'tag', 'daily', 'url', 'calendar.html');
        end if;

        user_id := r.id;
        messages := msgs;
        select coalesce(jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]'::jsonb)
          into subscriptions
          from public.push_subscriptions s where s.user_id = r.id;
        return next;
    end loop;
end;
$$;

create or replace function public.mark_reminded(p_users uuid[])
returns void
language sql
security definer set search_path = ''
as $$
    update public.profiles p
       set last_reminder_on = public.member_today(p.id)
     where p.id = any(p_users);
$$;

-- Only the Edge Function (service role) may call these.
revoke execute on function public.due_reminders(integer) from public, anon, authenticated;
revoke execute on function public.mark_reminded(uuid[]) from public, anon, authenticated;
grant execute on function public.due_reminders(integer) to service_role;
grant execute on function public.mark_reminded(uuid[]) to service_role;

-- Schedule (after deploying the function and setting its secrets): replace
-- <CRON_SECRET> with the same value you gave the function.
--
-- create extension if not exists pg_cron;
-- create extension if not exists pg_net;
-- select cron.schedule('send-reminders', '*/15 * * * *', $cron$
--     select net.http_post(
--         url := 'https://hpemrvjavsvvfxrnifgn.supabase.co/functions/v1/send-reminders',
--         headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', '<CRON_SECRET>'),
--         body := '{}'::jsonb
--     );
-- $cron$);
