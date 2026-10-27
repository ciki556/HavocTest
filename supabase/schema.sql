-- Brotein user profiles.
-- Run this once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- Passwords live in Supabase Auth (auth.users); this table holds the extra profile data.

create table if not exists public.profiles (
    id uuid primary key references auth.users (id) on delete cascade,
    name text not null default 'Unknown',
    email text,
    package text not null default 'FREE' check (package in ('FREE', 'PREMIUM')),
    is_admin boolean not null default false,
    created_at timestamptz not null default now()
);

alter table public.profiles add column if not exists premium_expires_at timestamptz;

-- The free trial: when it started (once per account) and the plan chosen for
-- after it. Changed only by start_premium_trial() and upgrade_to_premium();
-- they are not in the grant update lists below, so the browser cannot write them.
alter table public.profiles add column if not exists trial_started_at timestamptz;
alter table public.profiles add column if not exists premium_plan text;
alter table public.profiles drop constraint if exists profiles_premium_plan_check;
alter table public.profiles add constraint profiles_premium_plan_check
    check (premium_plan is null or premium_plan in ('monthly', 'yearly'));

alter table public.profiles enable row level security;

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

-- True when the signed-in user is an admin. security definer so it can read
-- profiles without triggering the RLS policies below (which would recurse).
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer set search_path = ''
as $$
    select coalesce(
        (select is_admin from public.profiles where id = auth.uid()),
        false
    );
$$;

-- Users read their own profile; admins read everyone's. There is no update
-- policy, so nobody can change their package or admin flag from the browser.
drop policy if exists "Users can read own profile" on public.profiles;
drop policy if exists "Read own profile or admin reads all" on public.profiles;
create policy "Read own profile or admin reads all"
    on public.profiles for select
    using (auth.uid() = id or public.is_admin());

-- Create a profile row automatically whenever someone signs up. Every new
-- account starts on FREE (Premium comes from the trial or an upgrade, never
-- from what the sign-up sends). The intro's accounts are Supabase anonymous
-- accounts: they get the name from the questionnaire, no email and no
-- appearance, so the accent already chosen on the phone stays.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
    is_anon boolean := coalesce(new.is_anonymous, false);
    chosen_gender text := lower(coalesce(new.raw_user_meta_data ->> 'gender', ''));
    display_name text;
    wanted_username text;
    base_username text;
    suffix integer := 1;
begin
    -- New accounts come from the intro (anonymous). Log in with Google for a
    -- Google account Brotein does not know would make one here, so it is
    -- refused and none is left behind; login.html says there is no account.
    -- Adding Google to an existing account (linkIdentity, or Supabase linking
    -- it to the same email) changes that user and never runs this.
    if not is_anon and coalesce(new.raw_app_meta_data ->> 'provider', '') = 'google' then
        raise exception 'No Brotein account for this Google account';
    end if;

    if chosen_gender not in ('male', 'female') then
        chosen_gender := null;
    end if;

    display_name := left(coalesce(
        nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
        nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
        case when is_anon then 'Athlete' else 'Unknown' end
    ), 60);
    wanted_username := nullif(trim(coalesce(new.raw_user_meta_data ->> 'username', '')), '');
    if wanted_username !~ '^[A-Za-z0-9_]{3,30}$' then
        wanted_username := null;
    end if;

    base_username := left(regexp_replace(lower(display_name), '[^a-z0-9]', '', 'g'), 24);
    if char_length(base_username) < 3 then
        base_username := 'brotein';
    end if;

    if wanted_username is not null
        and exists (select 1 from public.profiles where lower(username) = lower(wanted_username))
    then
        wanted_username := null;
    end if;

    if wanted_username is null then
        wanted_username := base_username;
    end if;

    loop
        insert into public.profiles (id, name, email, package, username, gender, appearance)
        values (
            new.id,
            display_name,
            nullif(new.email, ''),
            'FREE',
            wanted_username,
            chosen_gender,
            case when is_anon then null
                 else jsonb_build_object('accent', case when chosen_gender = 'female' then 'pink' else 'lime' end)
            end
        )
        on conflict do nothing;
        exit when found;

        suffix := suffix + 1;
        wanted_username := left(base_username, greatest(1, 24 - length(suffix::text))) || suffix::text;
    end loop;
    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute procedure public.handle_new_user();

-- An account saved with an email after the intro gets it on its profile too
-- (admin, Settings). Runs when Supabase confirms the new address.
create or replace function public.handle_user_email_change()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
    if new.email is distinct from old.email then
        update public.profiles set email = nullif(new.email, '') where id = new.id;
    end if;
    return new;
end;
$$;

revoke execute on function public.handle_user_email_change() from public, anon, authenticated;
drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed
    after update of email on auth.users
    for each row execute function public.handle_user_email_change();

-- Lets admins delete an account (login and profile) from admin.html.
create or replace function public.admin_delete_user(target_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
    if not public.is_admin() then
        raise exception 'Only admins can remove users';
    end if;
    if target_id = auth.uid() then
        raise exception 'You cannot remove your own account here';
    end if;
    delete from auth.users where id = target_id;
end;
$$;

revoke execute on function public.admin_delete_user(uuid) from public, anon;
grant execute on function public.admin_delete_user(uuid) to authenticated;

-- Moves the signed-in user to PREMIUM (used by upgrade.html), remembering
-- the plan they chose. There is no payment check yet, matching the site's
-- current behaviour: billing is not live. Called with no plan (an older
-- page) it counts as monthly.
drop function if exists public.upgrade_to_premium();
create or replace function public.upgrade_to_premium(p_plan text default 'monthly')
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
    if auth.uid() is null then
        raise exception 'You must be logged in to upgrade';
    end if;
    update public.profiles
       set package = 'PREMIUM',
           premium_expires_at = null,
           premium_plan = case when lower(btrim(coalesce(p_plan, ''))) in ('monthly', 'yearly')
                               then lower(btrim(p_plan)) else 'monthly' end
     where id = auth.uid();
end;
$$;

revoke execute on function public.upgrade_to_premium(text) from public, anon;
grant execute on function public.upgrade_to_premium(text) to authenticated;

-- Starts the 7-day free trial the intro ends with. Once per account: a second
-- call while the trial runs returns it unchanged (a retry after a lost answer),
-- after it ended it fails with TRIAL_USED. No payment is taken; when the 7 days
-- are up has_premium() turns false by itself.
create or replace function public.start_premium_trial(p_plan text)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    wanted text := lower(btrim(coalesce(p_plan, '')));
    started timestamptz;
    expiry timestamptz;
    chosen text;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if wanted not in ('monthly', 'yearly') then raise exception 'Choose monthly or yearly'; end if;

    select p.trial_started_at, p.premium_expires_at, p.premium_plan
      into started, expiry, chosen
      from public.profiles p where p.id = me
     for update;
    if not found then raise exception 'Your profile could not be found'; end if;

    if started is not null then
        if public.has_premium(me) then
            return jsonb_build_object('trial', true, 'plan', coalesce(chosen, wanted), 'expires_at', expiry);
        end if;
        raise exception 'TRIAL_USED' using hint = 'The free trial can be started once per account.';
    end if;

    -- Premium already (an admin, a referral reward, the test upgrade): no trial to start.
    if public.has_premium(me) then
        update public.profiles set premium_plan = coalesce(premium_plan, wanted) where id = me;
        return jsonb_build_object('trial', false, 'plan', coalesce(chosen, wanted), 'expires_at', expiry);
    end if;

    update public.profiles
       set package = 'PREMIUM',
           premium_expires_at = now() + interval '7 days',
           trial_started_at = now(),
           premium_plan = wanted
     where id = me
    returning premium_expires_at into expiry;
    return jsonb_build_object('trial', true, 'plan', wanted, 'expires_at', expiry);
end;
$$;

revoke execute on function public.start_premium_trial(text) from public, anon;
grant execute on function public.start_premium_trial(text) to authenticated;

-- Saved workout plans: one per user (unique user_id). To make a new plan the
-- user deletes the old one first. Only the inputs are stored; the site rebuilds
-- the full plan and PDF from them with plan-builder.js.
create table if not exists public.workout_plans (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null unique references auth.users (id) on delete cascade,
    name text not null default '',
    gender text not null check (gender in ('male', 'female')),
    weight_kg numeric not null check (weight_kg > 0),
    height_cm numeric not null check (height_cm > 0),
    age integer not null check (age >= 0),
    days integer not null check (days between 1 and 7),
    goal text not null check (goal in ('loss', 'maintain', 'gain', 'muscle')),
    created_at timestamptz not null default now()
);

alter table public.workout_plans enable row level security;

drop policy if exists "Users read own plan" on public.workout_plans;
create policy "Users read own plan"
    on public.workout_plans for select
    using (auth.uid() = user_id);

-- Generating plans is a Premium feature.
drop policy if exists "Premium users create own plan" on public.workout_plans;
create policy "Premium users create own plan"
    on public.workout_plans for insert
    with check (
        auth.uid() = user_id
        and exists (
            select 1 from public.profiles
            where id = auth.uid() and public.has_premium(id)
        )
    );

-- Questionnaire answers for plans built by plan-engine.js (null for older plans).
alter table public.workout_plans add column if not exists answers jsonb;

-- The questionnaire adds two goals: 'strength' and 'health'.
alter table public.workout_plans drop constraint if exists workout_plans_goal_check;
alter table public.workout_plans add constraint workout_plans_goal_check
    check (goal in ('loss', 'maintain', 'gain', 'muscle', 'strength', 'health'));

drop policy if exists "Users delete own plan" on public.workout_plans;
create policy "Users delete own plan"
    on public.workout_plans for delete
    using (auth.uid() = user_id);

-- Saved food plans: one per user (unique user_id). This mirrors the workout
-- plan storage and keeps each food plan tied to the user’s personal stats.
create table if not exists public.food_plans (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null unique references auth.users (id) on delete cascade,
    name text not null default '',
    gender text not null check (gender in ('male', 'female')),
    weight_kg numeric not null check (weight_kg > 0),
    height_cm numeric not null check (height_cm > 0),
    age integer not null check (age >= 0),
    days integer not null check (days between 1 and 7),
    goal text not null check (goal in ('loss', 'maintain', 'gain', 'muscle')),
    maintenance_calories integer not null check (maintenance_calories >= 0),
    daily_target_calories integer not null check (daily_target_calories >= 0),
    weekly_target_calories integer not null check (weekly_target_calories >= 0),
    protein_target_g integer not null check (protein_target_g >= 0),
    created_at timestamptz not null default now()
);

alter table public.food_plans enable row level security;

drop policy if exists "Users read own food plan" on public.food_plans;
create policy "Users read own food plan"
    on public.food_plans for select
    using (auth.uid() = user_id);

drop policy if exists "Premium users create own food plan" on public.food_plans;
create policy "Premium users create own food plan"
    on public.food_plans for insert
    with check (
        auth.uid() = user_id
        and exists (
            select 1 from public.profiles
            where id = auth.uid() and public.has_premium(id)
        )
    );

drop policy if exists "Users delete own food plan" on public.food_plans;
create policy "Users delete own food plan"
    on public.food_plans for delete
    using (auth.uid() = user_id);

-- Personal info users fill in on profile.html; used to prefill the calculators and plan form.
alter table public.profiles add column if not exists weight numeric check (weight >= 0);
alter table public.profiles add column if not exists weight_unit text not null default 'kg' check (weight_unit in ('kg', 'lbs'));
alter table public.profiles add column if not exists height numeric check (height >= 0);
alter table public.profiles add column if not exists age integer check (age >= 0 and age <= 120);
alter table public.profiles add column if not exists gender text check (gender in ('male', 'female'));
-- Optional username for display and login. Enforce case-insensitive uniqueness.
alter table public.profiles add column if not exists username text;
create unique index if not exists profiles_username_unique_idx on public.profiles (lower(username)) where username is not null;

-- Shown on the profile page.
alter table public.profiles add column if not exists bio text check (char_length(bio) <= 300);
alter table public.profiles add column if not exists avatar_url text;
-- Which of the user's saved gyms to show off, by gym_osm_id. Null means none.
alter table public.profiles add column if not exists favorite_gym_id text;
-- Whether friends see your best lifts on your profile ("Friends can see my
-- records" on dashboard.html). Off until you turn it on; strangers never see them.
alter table public.profiles add column if not exists show_records boolean not null default false;

-- Signup needs to know whether a username is taken, but RLS (rightly) stops an
-- anonymous visitor reading anyone's profile, so the check has to run here.
-- Returns a boolean only; it never exposes whose name it is.
create or replace function public.username_available(p_username text)
returns boolean
language sql
stable
security definer set search_path = ''
as $$
    select not exists (
        select 1 from public.profiles
        where lower(username) = lower(trim(p_username))
    );
$$;

revoke execute on function public.username_available(text) from public;
grant execute on function public.username_available(text) to anon, authenticated;

-- Users may update only these personal columns on their own row, never
-- package or is_admin (those change only through the functions above or by
-- hand in the dashboard).
revoke update on public.profiles from anon, authenticated;
-- username is deliberately NOT in this list: it is the handle other people find
-- you by, so it is set once at signup and never changed from the browser. Only
-- admin_clear_username() can remove one, for policy breaches.
-- avatar_url is not in it either: set_my_avatar() and clear_my_avatar() write
-- it after their checks (Profile photos, below).
grant update (weight, weight_unit, height, age, gender, name, bio, favorite_gym_id, show_records) on public.profiles to authenticated;

drop policy if exists "Users update own personal info" on public.profiles;
create policy "Users update own personal info"
    on public.profiles for update
    using (auth.uid() = id)
    with check (auth.uid() = id);

-- Whether the user opted in to daily gym reminder notifications (calendar.html).
alter table public.profiles add column if not exists notifications_enabled boolean not null default false;
grant update (notifications_enabled) on public.profiles to authenticated;

-- Optional overrides for which weekdays are training days (calendar.html "swap day"),
-- and per-meal reminder times. Both are arrays/objects handled entirely client-side.
alter table public.profiles add column if not exists training_day_overrides jsonb;
alter table public.profiles add column if not exists meal_reminder_times jsonb;
grant update (training_day_overrides, meal_reminder_times) on public.profiles to authenticated;

-- Daily check-ins for the calendar: workout completion, which meals were eaten, and
-- an optional bodyweight check-in. One row per user per day.
create table if not exists public.calendar_logs (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    log_date date not null,
    workout_done boolean not null default false,
    meals_done text[] not null default '{}',
    weight_kg numeric check (weight_kg >= 0),
    updated_at timestamptz not null default now(),
    unique (user_id, log_date)
);

alter table public.calendar_logs enable row level security;

drop policy if exists "Users manage own calendar logs" on public.calendar_logs;
create policy "Users manage own calendar logs"
    on public.calendar_logs for all
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

-- One-off catch-up sessions. These do not change the recurring weekly schedule.
create table if not exists public.calendar_reschedules (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    original_date date not null,
    rescheduled_date date not null,
    session_data jsonb not null check (jsonb_typeof(session_data) = 'object'),
    created_at timestamptz not null default now(),
    constraint calendar_reschedules_one_per_origin unique (user_id, original_date),
    constraint calendar_reschedules_one_per_destination unique (user_id, rescheduled_date),
    constraint calendar_reschedules_move_forward check (rescheduled_date > original_date)
);

alter table public.calendar_reschedules enable row level security;

drop policy if exists "Users manage own calendar reschedules" on public.calendar_reschedules;
create policy "Users manage own calendar reschedules"
    on public.calendar_reschedules for all
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

grant select, insert, update, delete on public.calendar_reschedules to authenticated;

-- Saved gyms from gym-finder.html. A user can favorite any number of gyms; gym_osm_id is
-- the "osm_type/osm_id" pair gym-finder.js already uses as each gym's id.
create table if not exists public.favorite_gyms (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    gym_osm_id text not null,
    name text not null,
    lat numeric not null,
    lon numeric not null,
    address text,
    created_at timestamptz not null default now(),
    unique (user_id, gym_osm_id)
);

alter table public.favorite_gyms enable row level security;

drop policy if exists "Users manage own favorite gyms" on public.favorite_gyms;
create policy "Users manage own favorite gyms"
    on public.favorite_gyms for all
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

-- To make yourself an admin, register on the site first, then run:
--   update public.profiles set is_admin = true where email = 'you@example.com';


-- ---------------------------------------------------------------------------
-- Gym ratings (used by gym-finder.js)
--
-- The feature shipped before the table was written down here. This matches what
-- the client already does: one row per (gym, user), upserted on that pair.
-- ---------------------------------------------------------------------------
create table if not exists public.gym_ratings (
    gym_osm_id text not null,
    user_id uuid not null references auth.users(id) on delete cascade,
    rating smallint not null check (rating between 1 and 5),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (gym_osm_id, user_id)
);

alter table public.gym_ratings
    add column if not exists updated_at timestamptz not null default now();

alter table public.gym_ratings enable row level security;

-- Averages are public information, so any signed-in user can read them all.
drop policy if exists "Anyone signed in reads ratings" on public.gym_ratings;
create policy "Anyone signed in reads ratings"
    on public.gym_ratings for select
    to authenticated
    using (true);

drop policy if exists "Users write own rating" on public.gym_ratings;
create policy "Users write own rating"
    on public.gym_ratings for insert
    to authenticated
    with check (auth.uid() = user_id);

drop policy if exists "Users change own rating" on public.gym_ratings;
create policy "Users change own rating"
    on public.gym_ratings for update
    to authenticated
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

-- A user can remove their own rating; an admin can remove anyone's, which is
-- what the terms of service promise about user content.
drop policy if exists "Users or admins delete a rating" on public.gym_ratings;
create policy "Users or admins delete a rating"
    on public.gym_ratings for delete
    to authenticated
    using (auth.uid() = user_id or public.is_admin());

create table if not exists public.gym_reviews (
    id bigint generated always as identity primary key,
    gym_osm_id text not null,
    gym_name text not null,
    lat numeric not null check (lat between -90 and 90),
    lon numeric not null check (lon between -180 and 180),
    address text,
    user_id uuid not null references auth.users (id) on delete cascade,
    rating smallint not null check (rating between 1 and 5),
    body text not null check (char_length(btrim(body)) between 1 and 2000),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (gym_osm_id, user_id)
);

create index if not exists gym_reviews_gym_idx on public.gym_reviews (gym_osm_id, created_at desc);

create table if not exists public.gym_review_likes (
    review_id bigint not null references public.gym_reviews (id) on delete cascade,
    user_id uuid not null references auth.users (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (review_id, user_id)
);

create table if not exists public.gym_review_replies (
    id bigint generated always as identity primary key,
    review_id bigint not null references public.gym_reviews (id) on delete cascade,
    user_id uuid not null references auth.users (id) on delete cascade,
    body text not null check (char_length(btrim(body)) between 1 and 1000),
    created_at timestamptz not null default now()
);

create index if not exists gym_review_replies_review_idx on public.gym_review_replies (review_id, created_at);

alter table public.gym_reviews enable row level security;
alter table public.gym_review_likes enable row level security;
alter table public.gym_review_replies enable row level security;

create or replace function public.save_gym_review(
    p_gym_osm_id text,
    p_gym_name text,
    p_lat numeric,
    p_lon numeric,
    p_address text,
    p_rating smallint,
    p_body text
)
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    review_id bigint;
    review_body text := btrim(coalesce(p_body, ''));
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if nullif(btrim(p_gym_osm_id), '') is null then raise exception 'Gym identity is required'; end if;
    if nullif(btrim(p_gym_name), '') is null then raise exception 'Gym name is required'; end if;
    if p_rating not between 1 and 5 then raise exception 'Rating must be between 1 and 5'; end if;
    if char_length(review_body) not between 1 and 2000 then raise exception 'Reviews must be between 1 and 2000 characters'; end if;
    if p_lat not between -90 and 90 or p_lon not between -180 and 180 then raise exception 'Gym coordinates are invalid'; end if;

    insert into public.gym_reviews (gym_osm_id, gym_name, lat, lon, address, user_id, rating, body)
    values (p_gym_osm_id, btrim(p_gym_name), p_lat, p_lon, nullif(btrim(coalesce(p_address, '')), ''), me, p_rating, review_body)
    on conflict (gym_osm_id, user_id) do nothing
    returning id into review_id;

    if review_id is null then
        raise exception 'You have already reviewed this gym';
    end if;

    insert into public.gym_ratings (gym_osm_id, user_id, rating)
    values (p_gym_osm_id, me, p_rating)
    on conflict (gym_osm_id, user_id) do update
        set rating = excluded.rating, updated_at = now();

    return review_id;
end;
$$;

revoke execute on function public.save_gym_review(text, text, numeric, numeric, text, smallint, text) from public, anon;
grant execute on function public.save_gym_review(text, text, numeric, numeric, text, smallint, text) to authenticated;


create or replace function public.gym_reviews_for_gym(p_gym_osm_id text)
returns table (
    id bigint,
    gym_osm_id text,
    gym_name text,
    lat numeric,
    lon numeric,
    address text,
    username text,
    name text,
    rating smallint,
    body text,
    created_at timestamptz,
    like_count integer,
    liked_by_me boolean,
    reply_count integer,
    mine boolean
)
language plpgsql
security definer set search_path = ''
as $$
begin
    if auth.uid() is null then raise exception 'You must be logged in'; end if;

    return query
    select r.id, r.gym_osm_id, r.gym_name, r.lat, r.lon, r.address,
           p.username, p.name, r.rating, r.body, r.created_at,
           (select count(*)::integer from public.gym_review_likes l where l.review_id = r.id),
           exists (select 1 from public.gym_review_likes l where l.review_id = r.id and l.user_id = auth.uid()),
           (select count(*)::integer from public.gym_review_replies reply where reply.review_id = r.id),
           r.user_id = auth.uid()
    from public.gym_reviews r
    join public.profiles p on p.id = r.user_id
    where r.gym_osm_id = p_gym_osm_id
    order by r.created_at desc
    limit 200;
end;
$$;

revoke execute on function public.gym_reviews_for_gym(text) from public, anon;
grant execute on function public.gym_reviews_for_gym(text) to authenticated;


create or replace function public.toggle_gym_review_like(p_review_id bigint)
returns boolean
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    removed boolean;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if not exists (select 1 from public.gym_reviews r where r.id = p_review_id) then raise exception 'Review not found'; end if;

    delete from public.gym_review_likes where review_id = p_review_id and user_id = me returning true into removed;
    if coalesce(removed, false) then return false; end if;

    insert into public.gym_review_likes (review_id, user_id) values (p_review_id, me)
    on conflict (review_id, user_id) do nothing;
    return true;
end;
$$;

revoke execute on function public.toggle_gym_review_like(bigint) from public, anon;
grant execute on function public.toggle_gym_review_like(bigint) to authenticated;


create or replace function public.add_gym_review_reply(p_review_id bigint, p_body text)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    reply_body text := btrim(coalesce(p_body, ''));
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if char_length(reply_body) not between 1 and 1000 then raise exception 'Replies must be between 1 and 1000 characters'; end if;
    if not exists (select 1 from public.gym_reviews r where r.id = p_review_id) then raise exception 'Review not found'; end if;

    insert into public.gym_review_replies (review_id, user_id, body) values (p_review_id, me, reply_body);
end;
$$;

revoke execute on function public.add_gym_review_reply(bigint, text) from public, anon;
grant execute on function public.add_gym_review_reply(bigint, text) to authenticated;


create or replace function public.gym_review_replies(p_review_id bigint)
returns table (username text, name text, body text, created_at timestamptz, mine boolean)
language plpgsql
security definer set search_path = ''
as $$
begin
    if auth.uid() is null then raise exception 'You must be logged in'; end if;
    if not exists (select 1 from public.gym_reviews r where r.id = p_review_id) then raise exception 'Review not found'; end if;

    return query
    select p.username, p.name, reply.body, reply.created_at, reply.user_id = auth.uid()
    from public.gym_review_replies reply
    join public.profiles p on p.id = reply.user_id
    where reply.review_id = p_review_id
    order by reply.created_at
    limit 200;
end;
$$;

revoke execute on function public.gym_review_replies(bigint) from public, anon;
grant execute on function public.gym_review_replies(bigint) to authenticated;


-- ---------------------------------------------------------------------------
-- Admin console
-- ---------------------------------------------------------------------------

-- Every admin action is written here. Only the security definer functions below
-- insert rows, so the log cannot be edited or forged from the browser.
create table if not exists public.admin_audit_log (
    id bigint generated always as identity primary key,
    actor_id uuid references auth.users(id) on delete set null,
    actor_email text,
    action text not null,
    target_id uuid,
    detail jsonb,
    created_at timestamptz not null default now()
);

alter table public.admin_audit_log enable row level security;

drop policy if exists "Admins read the audit log" on public.admin_audit_log;
create policy "Admins read the audit log"
    on public.admin_audit_log for select
    using (public.is_admin());

create or replace function public.admin_log(action text, target_id uuid, detail jsonb)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
    insert into public.admin_audit_log (actor_id, actor_email, action, target_id, detail)
    values (
        auth.uid(),
        (select email from public.profiles where id = auth.uid()),
        action,
        target_id,
        detail
    );
end;
$$;

revoke execute on function public.admin_log(text, uuid, jsonb) from public, anon, authenticated;


-- Move a user between FREE and PREMIUM by hand.
create or replace function public.admin_set_package(target_id uuid, new_package text)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
    wanted text := upper(trim(new_package));
begin
    if not public.is_admin() then
        raise exception 'Only admins can change a package';
    end if;
    if wanted not in ('FREE', 'PREMIUM') then
        raise exception 'Package must be FREE or PREMIUM';
    end if;

    update public.profiles
       set package = wanted, premium_expires_at = null
     where id = target_id;
    if not found then
        raise exception 'No such user';
    end if;

    perform public.admin_log('set_package', target_id, jsonb_build_object('package', wanted));
end;
$$;

revoke execute on function public.admin_set_package(uuid, text) from public, anon;
grant execute on function public.admin_set_package(uuid, text) to authenticated;


-- Grant or remove admin rights. Refuses to remove the last admin, so the
-- console can never lock everyone out.
create or replace function public.admin_set_admin(target_id uuid, make_admin boolean)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
    remaining integer;
begin
    if not public.is_admin() then
        raise exception 'Only admins can change admin rights';
    end if;

    if not make_admin then
        select count(*) into remaining
        from public.profiles
        where is_admin = true and id <> target_id;

        if remaining = 0 then
            raise exception 'This is the last admin account';
        end if;
    end if;

    update public.profiles set is_admin = make_admin where id = target_id;
    if not found then
        raise exception 'No such user';
    end if;

    perform public.admin_log('set_admin', target_id, jsonb_build_object('is_admin', make_admin));
end;
$$;

revoke execute on function public.admin_set_admin(uuid, boolean) from public, anon;
grant execute on function public.admin_set_admin(uuid, boolean) to authenticated;


-- Clear a username that breaks the rules. The user can pick a new one.
create or replace function public.admin_clear_username(target_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
    old_name text;
begin
    if not public.is_admin() then
        raise exception 'Only admins can clear a username';
    end if;

    select username into old_name from public.profiles where id = target_id;
    update public.profiles set username = null where id = target_id;
    if not found then
        raise exception 'No such user';
    end if;

    perform public.admin_log('clear_username', target_id, jsonb_build_object('was', old_name));
end;
$$;

revoke execute on function public.admin_clear_username(uuid) from public, anon;
grant execute on function public.admin_clear_username(uuid) to authenticated;


-- Everything the console shows about one user. The per-user tables are all
-- own-row only under RLS, so this reads them on the admin's behalf.
create or replace function public.admin_user_detail(target_id uuid)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    result jsonb;
begin
    if not public.is_admin() then
        raise exception 'Only admins can view a user';
    end if;

    select jsonb_build_object(
        'profile', to_jsonb(p) - 'id',
        'has_workout_plan', exists (select 1 from public.workout_plans w where w.user_id = target_id),
        'has_food_plan', exists (select 1 from public.food_plans f where f.user_id = target_id),
        'workouts_logged', (select count(*) from public.calendar_logs c where c.user_id = target_id and c.workout_done),
        'favorite_gyms', (select count(*) from public.favorite_gyms g where g.user_id = target_id),
        'ratings_given', (select count(*) from public.gym_ratings r where r.user_id = target_id),
        'last_logged', (select max(c.log_date) from public.calendar_logs c where c.user_id = target_id)
    )
    into result
    from public.profiles p
    where p.id = target_id;

    if result is null then
        raise exception 'No such user';
    end if;
    return result;
end;
$$;

revoke execute on function public.admin_user_detail(uuid) from public, anon;
grant execute on function public.admin_user_detail(uuid) to authenticated;


-- The most recent ratings, for moderation.
create or replace function public.admin_recent_ratings(limit_count integer default 50)
returns table (gym_osm_id text, user_id uuid, email text, rating smallint, created_at timestamptz)
language plpgsql
security definer set search_path = ''
as $$
begin
    if not public.is_admin() then
        raise exception 'Only admins can review ratings';
    end if;

    return query
    select r.gym_osm_id, r.user_id, p.email, r.rating, r.created_at
    from public.gym_ratings r
    left join public.profiles p on p.id = r.user_id
    order by r.created_at desc
    limit greatest(1, least(limit_count, 200));
end;
$$;

revoke execute on function public.admin_recent_ratings(integer) from public, anon;
grant execute on function public.admin_recent_ratings(integer) to authenticated;


-- Removing a rating is a policy action, so it is logged like the rest.
create or replace function public.admin_delete_rating(target_gym text, target_user uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
    if not public.is_admin() then
        raise exception 'Only admins can remove a rating';
    end if;

    delete from public.gym_ratings
    where gym_osm_id = target_gym and user_id = target_user;

    perform public.admin_log('delete_rating', target_user, jsonb_build_object('gym', target_gym));
end;
$$;

revoke execute on function public.admin_delete_rating(text, uuid) from public, anon;
grant execute on function public.admin_delete_rating(text, uuid) to authenticated;


-- admin_delete_user already existed; this adds the audit trail to it.
create or replace function public.admin_delete_user(target_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
    victim_email text;
begin
    if not public.is_admin() then
        raise exception 'Only admins can remove users';
    end if;
    if target_id = auth.uid() then
        raise exception 'You cannot remove your own account here';
    end if;

    select email into victim_email from public.profiles where id = target_id;
    perform public.admin_log('delete_user', target_id, jsonb_build_object('email', victim_email));

    delete from auth.users where id = target_id;
end;
$$;

revoke execute on function public.admin_delete_user(uuid) from public, anon;
grant execute on function public.admin_delete_user(uuid) to authenticated;


-- ---------------------------------------------------------------------------
-- Profile photos
--
-- Members pick a photo, the page crops it to a square, shrinks it to
-- 512 x 512 and saves it as WebP or JPEG (which also drops the camera data,
-- location included), then uploads it to the public "avatars" bucket as
-- <user id>/<timestamp>.webp|.jpg and calls set_my_avatar(). Anyone can
-- report a photo; three reports from different saved members hide it until
-- an admin keeps or removes it. (The same SQL is in profile-migration.sql
-- for a database made before it.)
-- ---------------------------------------------------------------------------
-- 1. The bucket: small WebP or JPEG files only. The page makes 512 x 512
--    pictures of about 30 to 150 KB, so 512 KB is plenty. This also stops
--    SVG, HTML or any other file type being stored there.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 524288, array['image/webp', 'image/jpeg'])
on conflict (id) do update
   set public = true,
       file_size_limit = excluded.file_size_limit,
       allowed_mime_types = excluded.allowed_mime_types;

-- 2. Two profile columns that only the functions below change (they are not
--    in the grant update list, so the browser cannot write them).
--    avatar_blocked: an admin stopped this member adding photos.
--    avatar_hidden_url: the photo reports hid, kept so an admin can put it back.
alter table public.profiles add column if not exists avatar_blocked boolean not null default false;
alter table public.profiles add column if not exists avatar_hidden_url text;

-- 3. The old pictures were the raw files people picked (up to 3 MB, any image
--    type, camera data such as location still inside). Nothing has shown
--    them since 2 October; clear them so only cleaned photos come back.
--    (Their files stay in the bucket: delete them on the Storage page, see
--    the note at the end of profile-migration.sql.)
update public.profiles set avatar_url = null
 where avatar_url is not null
   and avatar_url !~ ('^https://hpemrvjavsvvfxrnifgn\.supabase\.co/storage/v1/object/public/avatars/'
                      || id::text || '/[0-9]{13}\.(webp|jpg)$');

-- 4. avatar_url can only point at the member's own file in this bucket, so
--    nobody can make their picture an image from another site.
alter table public.profiles drop constraint if exists profiles_avatar_url_check;
alter table public.profiles add constraint profiles_avatar_url_check check (
    avatar_url is null
    or avatar_url ~ ('^https://hpemrvjavsvvfxrnifgn\.supabase\.co/storage/v1/object/public/avatars/'
                     || id::text || '/[0-9]{13}\.(webp|jpg)$'));

-- The browser no longer writes avatar_url itself; set_my_avatar() and
-- clear_my_avatar() do, after their checks.
revoke update (avatar_url) on public.profiles from authenticated;

-- 5. Who may upload: a saved account (an intro account lives on one phone
--    until it is saved with Google or an email), not stopped by an admin,
--    with fewer than 3 files already in their folder (the page tidies the
--    folder down to one photo after every change).
create or replace function public.avatar_upload_allowed()
returns boolean
language sql
stable
security definer set search_path = ''
as $$
    select auth.uid() is not null
       and exists (select 1 from auth.users u
                    where u.id = auth.uid() and not coalesce(u.is_anonymous, false))
       and not coalesce((select p.avatar_blocked from public.profiles p where p.id = auth.uid()), false)
       and (select count(*) from storage.objects o
             where o.bucket_id = 'avatars'
               and (storage.foldername(o.name))[1] = auth.uid()::text) < 3;
$$;

revoke execute on function public.avatar_upload_allowed() from public, anon;
grant execute on function public.avatar_upload_allowed() to authenticated;

-- 6. Storage rules. A public bucket hands out its files by URL with no read
--    policy at all; the old "readable by anyone" policy only added the
--    ability to LIST the bucket, which showed every member's id to anyone.
--    Now a member lists only their own folder, admins any folder.
drop policy if exists "Avatars are readable by anyone" on storage.objects;
drop policy if exists "Members list their own avatar folder" on storage.objects;
create policy "Members list their own avatar folder"
    on storage.objects for select
    to authenticated
    using (bucket_id = 'avatars'
           and ((storage.foldername(name))[1] = (select auth.uid()::text)
                or (select public.is_admin())));

drop policy if exists "Users upload their own avatar" on storage.objects;
create policy "Users upload their own avatar"
    on storage.objects for insert
    to authenticated
    with check (bucket_id = 'avatars'
                and (storage.foldername(name))[1] = (select auth.uid()::text)
                and name ~ '^[0-9a-f-]{36}/[0-9]{13}\.(webp|jpg)$'
                and (select public.avatar_upload_allowed()));

-- Every photo gets a new file name, so nothing is ever overwritten.
drop policy if exists "Users replace their own avatar" on storage.objects;

drop policy if exists "Users remove their own avatar" on storage.objects;
create policy "Users remove their own avatar"
    on storage.objects for delete
    to authenticated
    using (bucket_id = 'avatars'
           and ((storage.foldername(name))[1] = (select auth.uid()::text)
                or (select public.is_admin())));

-- 7. Setting and clearing your own photo. The page uploads the file first,
--    then hands its path here; the URL is built here, never sent in.
create or replace function public.set_my_avatar(p_path text)
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    clean text := btrim(coalesce(p_path, ''));
    url text;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if exists (select 1 from auth.users u where u.id = me and coalesce(u.is_anonymous, false)) then
        raise exception 'SAVE_ACCOUNT_FIRST';
    end if;
    if exists (select 1 from public.profiles p where p.id = me and p.avatar_blocked) then
        raise exception 'PHOTOS_BLOCKED';
    end if;
    if clean !~ ('^' || me::text || '/[0-9]{13}\.(webp|jpg)$')
       or not exists (select 1 from storage.objects o
                       where o.bucket_id = 'avatars' and o.name = clean) then
        raise exception 'No such picture';
    end if;

    url := 'https://hpemrvjavsvvfxrnifgn.supabase.co/storage/v1/object/public/avatars/' || clean;

    -- A photo that reports hid stays hidden until an admin keeps it (the same
    -- count report_picture() uses).
    if (select count(distinct r.reporter_id)
          from public.avatar_reports r
          join auth.users u on u.id = r.reporter_id and not coalesce(u.is_anonymous, false)
         where r.reported_user_id = me
           and r.avatar_url = url
           and r.resolved_at is null) >= 3 then
        raise exception 'PHOTO_HIDDEN';
    end if;

    update public.profiles set avatar_url = url, avatar_hidden_url = null where id = me;
    return url;
end;
$$;

revoke execute on function public.set_my_avatar(text) from public, anon;
grant execute on function public.set_my_avatar(text) to authenticated;

-- Back to the drawn face. The page deletes the file afterwards.
create or replace function public.clear_my_avatar()
returns void
language sql
security definer set search_path = ''
as $$
    update public.profiles set avatar_url = null, avatar_hidden_url = null where id = auth.uid();
$$;

revoke execute on function public.clear_my_avatar() from public, anon;
grant execute on function public.clear_my_avatar() to authenticated;

-- 8. Reports. One per member per photo; a new photo can be reported again.
create table if not exists public.avatar_reports (
    id bigint generated always as identity primary key,
    reporter_id uuid not null references auth.users (id) on delete cascade,
    reported_user_id uuid not null references auth.users (id) on delete cascade,
    avatar_url text not null,
    reason text not null check (reason in (
        'Nudity or sexual',
        'Violence or gore',
        'Hate or bullying',
        'Pretending to be someone',
        'Spam or ads',
        'Something else'
    )),
    created_at timestamptz not null default now(),
    resolved_at timestamptz,
    resolution text check (resolution in ('kept', 'removed')),
    unique (reporter_id, reported_user_id, avatar_url)
);

alter table public.avatar_reports enable row level security;
revoke all privileges on table public.avatar_reports from public, anon, authenticated;

-- Returns 'reported', 'already_reported', 'hidden' (that report was the third
-- from a saved member, so the photo is hidden now) or 'no_picture'.
create or replace function public.report_picture(p_username text, p_reason text)
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    target public.profiles;
    wanted text := btrim(coalesce(p_reason, ''));
    saved_reporters integer;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if wanted not in ('Nudity or sexual', 'Violence or gore', 'Hate or bullying',
                      'Pretending to be someone', 'Spam or ads', 'Something else') then
        raise exception 'Choose a reason';
    end if;

    select * into target from public.profiles
     where lower(username) = lower(btrim(btrim(coalesce(p_username, '')), '@'));
    if target.id is null then raise exception 'User not found'; end if;
    if target.id = me then raise exception 'You cannot report your own photo'; end if;
    if target.avatar_url is null then return 'no_picture'; end if;

    insert into public.avatar_reports (reporter_id, reported_user_id, avatar_url, reason)
    values (me, target.id, target.avatar_url, wanted)
    on conflict (reporter_id, reported_user_id, avatar_url) do nothing;
    if not found then return 'already_reported'; end if;

    -- Reports from accounts that are not saved yet are kept for the admins
    -- but do not count here, so a pile of new intro accounts cannot hide
    -- someone's photo.
    select count(distinct r.reporter_id) into saved_reporters
      from public.avatar_reports r
      join auth.users u on u.id = r.reporter_id and not coalesce(u.is_anonymous, false)
     where r.reported_user_id = target.id
       and r.avatar_url = target.avatar_url
       and r.resolved_at is null;

    if saved_reporters >= 3 then
        update public.profiles
           set avatar_url = null, avatar_hidden_url = target.avatar_url
         where id = target.id and avatar_url = target.avatar_url;
        return 'hidden';
    end if;
    return 'reported';
end;
$$;

revoke execute on function public.report_picture(text, text) from public, anon;
grant execute on function public.report_picture(text, text) to authenticated;

-- 9. The admin console (admin.html): open reports, one row per photo.
create or replace function public.admin_picture_reports()
returns table (
    user_id uuid,
    username text,
    name text,
    picture_url text,
    showing boolean,
    hidden boolean,
    reports bigint,
    reasons text[],
    first_reported timestamptz
)
language sql
stable
security definer set search_path = ''
as $$
    select r.reported_user_id, p.username, p.name, r.avatar_url,
           coalesce(p.avatar_url = r.avatar_url, false),
           coalesce(p.avatar_hidden_url = r.avatar_url, false),
           count(*), array_agg(distinct r.reason), min(r.created_at)
      from public.avatar_reports r
      join public.profiles p on p.id = r.reported_user_id
     where r.resolved_at is null
       and public.is_admin()
     group by r.reported_user_id, p.username, p.name, r.avatar_url, p.avatar_url, p.avatar_hidden_url
     order by count(*) desc, min(r.created_at);
$$;

revoke execute on function public.admin_picture_reports() from public, anon;
grant execute on function public.admin_picture_reports() to authenticated;

-- Takes a photo down (reported or not), optionally stops the member adding
-- new ones, closes its reports and logs it. Returns the file's path in the
-- bucket; admin.js then deletes the file with the Storage API (Supabase does
-- not let SQL delete storage files).
create or replace function public.admin_remove_picture(target_id uuid, p_url text, p_block boolean default false)
returns text
language plpgsql
security definer set search_path = ''
as $$
begin
    if not public.is_admin() then raise exception 'Only admins can remove a photo'; end if;

    update public.profiles
       set avatar_url = case when avatar_url = p_url then null else avatar_url end,
           avatar_hidden_url = case when avatar_hidden_url = p_url then null else avatar_hidden_url end,
           avatar_blocked = avatar_blocked or coalesce(p_block, false)
     where id = target_id;
    if not found then raise exception 'No such user'; end if;

    update public.avatar_reports
       set resolved_at = now(), resolution = 'removed'
     where reported_user_id = target_id and avatar_url = p_url and resolved_at is null;

    perform public.admin_log('remove_picture', target_id,
        jsonb_build_object('url', p_url, 'blocked', coalesce(p_block, false)));
    return substring(p_url from '/object/public/avatars/([^?]+)$');
end;
$$;

revoke execute on function public.admin_remove_picture(uuid, text, boolean) from public, anon;
grant execute on function public.admin_remove_picture(uuid, text, boolean) to authenticated;

-- The photo is fine: close its reports, and if reports had hidden it (and
-- the member has not changed it since), put it back.
create or replace function public.admin_keep_picture(target_id uuid, p_url text)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
    if not public.is_admin() then raise exception 'Only admins can review photos'; end if;

    update public.profiles
       set avatar_url = p_url, avatar_hidden_url = null
     where id = target_id
       and avatar_url is null
       and avatar_hidden_url = p_url
       and exists (select 1 from storage.objects o
                    where o.bucket_id = 'avatars'
                      and o.name = substring(p_url from '/object/public/avatars/([^?]+)$'));

    update public.avatar_reports
       set resolved_at = now(), resolution = 'kept'
     where reported_user_id = target_id and avatar_url = p_url and resolved_at is null;

    perform public.admin_log('keep_picture', target_id, jsonb_build_object('url', p_url));
end;
$$;

revoke execute on function public.admin_keep_picture(uuid, text) from public, anon;
grant execute on function public.admin_keep_picture(uuid, text) to authenticated;


-- ==========================================================================
-- XP / leveling system
-- ==========================================================================
-- Total XP and derived level, plus a jsonb bag of one-off achievement flags
-- (e.g. {"first_workout_plan": true}) so each achievement only pays out once.
alter table public.profiles add column if not exists xp integer not null default 0;
alter table public.profiles add column if not exists level integer not null default 1;
alter table public.profiles add column if not exists achievements jsonb not null default '{}'::jsonb;

-- XP required to go from `p_level` to `p_level + 1`: the first 3 level-ups
-- cost 50xp each, every level after that costs 100xp.
create or replace function public.xp_level_cost(p_level integer)
returns integer
language sql
immutable
as $$
    select case when p_level <= 3 then 50 else 100 end;
$$;

-- Turns a total xp amount into a level, walking up one level-cost at a time.
create or replace function public.xp_level_for(p_xp integer)
returns integer
language plpgsql
immutable
as $$
declare
    remaining integer := greatest(p_xp, 0);
    lvl integer := 1;
begin
    loop
        exit when remaining < public.xp_level_cost(lvl);
        remaining := remaining - public.xp_level_cost(lvl);
        lvl := lvl + 1;
    end loop;
    return lvl;
end;
$$;

-- Adds xp to a profile and keeps the `level` column in sync. Only ever called
-- from the security-definer grant functions below, never directly by clients.
create or replace function public.apply_xp(p_user_id uuid, p_amount integer)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
    new_xp integer;
begin
    update public.profiles
        set xp = xp + greatest(p_amount, 0)
        where id = p_user_id
        returning xp into new_xp;

    update public.profiles
        set level = public.xp_level_for(new_xp)
        where id = p_user_id;
end;
$$;

revoke execute on function public.apply_xp(uuid, integer) from public, anon, authenticated;

-- Achievement: "A new beginning" — creating your first workout plan (+20xp, once).
create or replace function public.grant_first_plan_xp()
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
    if auth.uid() is null then
        raise exception 'You must be logged in';
    end if;

    update public.profiles
        set achievements = achievements || jsonb_build_object('first_workout_plan', to_jsonb(now()))
        where id = auth.uid()
        and not (achievements ? 'first_workout_plan');

    if found then
        perform public.apply_xp(auth.uid(), 20);
    end if;
end;
$$;

revoke execute on function public.grant_first_plan_xp() from public, anon;
grant execute on function public.grant_first_plan_xp() to authenticated;

-- Achievement: creating your first food plan (+15xp, once).
create or replace function public.grant_first_food_plan_xp()
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
    if auth.uid() is null then
        raise exception 'You must be logged in';
    end if;

    update public.profiles
        set achievements = achievements || jsonb_build_object('first_food_plan', to_jsonb(now()))
        where id = auth.uid()
        and not (achievements ? 'first_food_plan');

    if found then
        perform public.apply_xp(auth.uid(), 15);
    end if;
end;
$$;

revoke execute on function public.grant_first_food_plan_xp() from public, anon;
grant execute on function public.grant_first_food_plan_xp() to authenticated;

-- Repeatable task: marking a workout done pays +5xp, but only once per calendar
-- day, plus a streak bonus of +1 for every full week of the streak (up to +10),
-- so a session on day 70 of a streak is worth 15. Returns what was paid:
-- {xp, base, bonus, streak}, all zero when the day had already been paid.
alter table public.calendar_logs add column if not exists xp_awarded boolean not null default false;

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

drop function if exists public.grant_workout_done_xp(date);
create function public.grant_workout_done_xp(p_log_date date)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    streak integer;
    bonus integer;
begin
    if auth.uid() is null then
        raise exception 'You must be logged in';
    end if;

    if not exists (select 1 from public.calendar_logs c
                    where c.user_id = auth.uid() and c.log_date = p_log_date and c.workout_done) then
        return jsonb_build_object('xp', 0, 'base', 0, 'bonus', 0, 'streak', 0);
    end if;

    insert into public.xp_day_awards (user_id, log_date)
    values (auth.uid(), p_log_date)
    on conflict do nothing;

    if not found then
        return jsonb_build_object('xp', 0, 'base', 0, 'bonus', 0, 'streak', 0);
    end if;

    update public.calendar_logs
        set xp_awarded = true
        where user_id = auth.uid() and log_date = p_log_date;

    streak := coalesce((public.streak_for(auth.uid(), p_log_date) ->> 'current')::integer, 0);
    bonus := least(10, streak / 7);
    perform public.apply_xp(auth.uid(), 5 + bonus);
    return jsonb_build_object('xp', 5 + bonus, 'base', 5, 'bonus', bonus, 'streak', streak);
end;
$$;

revoke execute on function public.grant_workout_done_xp(date) from public, anon;
grant execute on function public.grant_workout_done_xp(date) to authenticated;

-- Repeatable task: completing every scheduled training day in a week pays +10xp,
-- once per week (week identified by its Monday). The week is checked here
-- against the plan's layout, so calling it early, or for a week that was not
-- finished, pays nothing.
create table if not exists public.xp_week_awards (
    user_id uuid not null references auth.users (id) on delete cascade,
    week_start date not null,
    created_at timestamptz not null default now(),
    primary key (user_id, week_start)
);

alter table public.xp_week_awards enable row level security;

drop policy if exists "Users read own week awards" on public.xp_week_awards;
create policy "Users read own week awards"
    on public.xp_week_awards for select
    using (auth.uid() = user_id);

create or replace function public.grant_week_complete_xp(p_week_start date)
returns void
language plpgsql
security definer set search_path = ''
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

    if found then
        perform public.apply_xp(auth.uid(), 10);
    end if;
end;
$$;

revoke execute on function public.grant_week_complete_xp(date) from public, anon;
grant execute on function public.grant_week_complete_xp(date) to authenticated;


-- ---------------------------------------------------------------------------
-- Achievements, checked on the server
--
-- Rather than a grant function per achievement, the client calls
-- claim_achievements() after anything that might have earned one. Every
-- condition is evaluated here from the user's own rows, so the browser never
-- gets to assert "I did 100 workouts". Already-earned keys are skipped, so the
-- call is cheap and safe to make often.
-- ---------------------------------------------------------------------------

-- Which plan goals a user has built, for the "Variety" achievement. Plans are
-- one-per-user and deleted on rebuild, so the history has to be kept apart.
create table if not exists public.xp_goals_built (
    user_id uuid not null references auth.users (id) on delete cascade,
    goal text not null,
    created_at timestamptz not null default now(),
    primary key (user_id, goal)
);

alter table public.xp_goals_built enable row level security;

drop policy if exists "Users read own goals built" on public.xp_goals_built;
create policy "Users read own goals built"
    on public.xp_goals_built for select
    using (auth.uid() = user_id);

create or replace function public.record_plan_goal(p_goal text)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
    if auth.uid() is null or nullif(trim(coalesce(p_goal, '')), '') is null then
        return;
    end if;
    insert into public.xp_goals_built (user_id, goal)
    values (auth.uid(), lower(trim(p_goal)))
    on conflict do nothing;
end;
$$;

revoke execute on function public.record_plan_goal(text) from public, anon;
grant execute on function public.record_plan_goal(text) to authenticated;


-- Awards one achievement if its condition holds and it has not been paid yet.
-- Returns the achievement as a one-element array, or an empty one.
create or replace function public.award_achievement(
    p_user uuid, p_key text, p_title text, p_xp integer, p_earned boolean
)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
begin
    if not p_earned then
        return '[]'::jsonb;
    end if;

    update public.profiles
        set achievements = achievements || jsonb_build_object(p_key, to_jsonb(now()))
        where id = p_user
        and not (achievements ? p_key);

    if not found then
        return '[]'::jsonb;
    end if;

    perform public.apply_xp(p_user, p_xp);
    return jsonb_build_array(jsonb_build_object('key', p_key, 'title', p_title, 'xp', p_xp));
end;
$$;

revoke execute on function public.award_achievement(uuid, text, text, integer, boolean) from public, anon, authenticated;


-- Checks every achievement and pays out the ones newly earned. Returns an
-- array of {key, title, xp} for whatever was just awarded, so the page can
-- show a toast for each.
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


-- ---------------------------------------------------------------------------
-- Friends and messages
--
-- Profiles are readable only by their owner, so finding people and reading
-- their public details both go through security definer functions that return
-- a deliberately small set of fields. Nothing here exposes an email, body
-- stats or anyone's plans.
-- ---------------------------------------------------------------------------

create table if not exists public.friendships (
    requester_id uuid not null references auth.users (id) on delete cascade,
    addressee_id uuid not null references auth.users (id) on delete cascade,
    status text not null default 'pending' check (status in ('pending', 'accepted')),
    created_at timestamptz not null default now(),
    responded_at timestamptz,
    primary key (requester_id, addressee_id),
    check (requester_id <> addressee_id)
);

create index if not exists friendships_addressee_idx on public.friendships (addressee_id);

alter table public.friendships enable row level security;

-- Readable by the two people involved; every write goes through the functions.
drop policy if exists "Read own friendships" on public.friendships;
create policy "Read own friendships"
    on public.friendships for select
    using (auth.uid() = requester_id or auth.uid() = addressee_id);


create table if not exists public.messages (
    id bigint generated always as identity primary key,
    sender_id uuid not null references auth.users (id) on delete cascade,
    recipient_id uuid not null references auth.users (id) on delete cascade,
    body text not null check (char_length(btrim(body)) between 1 and 2000),
    created_at timestamptz not null default now(),
    delivered_at timestamptz not null default now(),
    read_at timestamptz,
    reply_to_id bigint references public.messages (id) on delete set null
);

alter table public.messages
    add column if not exists delivered_at timestamptz not null default now(),
    add column if not exists read_at timestamptz,
    add column if not exists reply_to_id bigint references public.messages (id) on delete set null;

create index if not exists messages_pair_idx on public.messages (sender_id, recipient_id, created_at desc);
create index if not exists messages_inbox_idx on public.messages (recipient_id, created_at desc);
create index if not exists messages_reply_to_idx on public.messages (reply_to_id);

alter table public.messages enable row level security;

drop policy if exists "Read own messages" on public.messages;
create policy "Read own messages"
    on public.messages for select
    using (auth.uid() = sender_id or auth.uid() = recipient_id);

create table if not exists public.message_reactions (
    message_id bigint not null references public.messages (id) on delete cascade,
    user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (message_id, user_id)
);

alter table public.message_reactions enable row level security;


create or replace function public.are_friends(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer set search_path = ''
as $$
    select exists (
        select 1 from public.friendships
        where status = 'accepted'
        and ((requester_id = p_a and addressee_id = p_b)
          or (requester_id = p_b and addressee_id = p_a))
    );
$$;

revoke execute on function public.are_friends(uuid, uuid) from public, anon;
grant execute on function public.are_friends(uuid, uuid) to authenticated;

-- Progress stories: private friend-only photos that expire after 24 hours.
create table if not exists public.progress_stories (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    image_path text not null unique,
    created_at timestamptz not null default now(),
    expires_at timestamptz not null default (now() + interval '24 hours'),
    constraint progress_stories_expiry_check check (expires_at = created_at + interval '24 hours')
);

create index if not exists progress_stories_expiry_idx
    on public.progress_stories (expires_at);
create index if not exists progress_stories_user_idx
    on public.progress_stories (user_id, created_at desc);

alter table public.progress_stories enable row level security;
drop policy if exists "Friends read active progress stories" on public.progress_stories;
create policy "Friends read active progress stories"
    on public.progress_stories for select
    to authenticated
    using (
        expires_at > now()
        and (user_id = auth.uid() or public.are_friends(auth.uid(), user_id))
    );

revoke all on public.progress_stories from anon, authenticated;
grant select on public.progress_stories to authenticated;
grant select, delete on public.progress_stories to service_role;

create table if not exists public.progress_story_likes (
    story_id uuid not null references public.progress_stories (id) on delete cascade,
    user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (story_id, user_id)
);

alter table public.progress_story_likes enable row level security;
revoke all on public.progress_story_likes from anon, authenticated;

create table if not exists public.progress_story_views (
    story_id uuid not null references public.progress_stories (id) on delete cascade,
    viewer_id uuid not null references auth.users (id) on delete cascade,
    viewed_at timestamptz not null default now(),
    primary key (story_id, viewer_id)
);

alter table public.progress_story_views enable row level security;
revoke all on public.progress_story_views from anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('progress-stories', 'progress-stories', false, 8388608, array['image/jpeg'])
on conflict (id) do update
    set public = false, file_size_limit = 8388608, allowed_mime_types = array['image/jpeg'];

drop policy if exists "Friends read active progress story images" on storage.objects;
create policy "Friends read active progress story images"
    on storage.objects for select
    to authenticated
    using (
        bucket_id = 'progress-stories'
        and exists (
            select 1
            from public.progress_stories s
            where s.image_path = storage.objects.name
              and s.expires_at > now()
              and (s.user_id = auth.uid() or public.are_friends(auth.uid(), s.user_id))
        )
    );

drop policy if exists "Users upload own progress story images" on storage.objects;
create policy "Users upload own progress story images"
    on storage.objects for insert
    to authenticated
    with check (
        bucket_id = 'progress-stories'
        and (storage.foldername(name))[1] = auth.uid()::text
        and name ~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}\.jpg$')
    );

drop policy if exists "Users delete own progress story images" on storage.objects;
create policy "Users delete own progress story images"
    on storage.objects for delete
    to authenticated
    using (
        bucket_id = 'progress-stories'
        and (storage.foldername(name))[1] = auth.uid()::text
    );

create or replace function public.create_progress_story(p_image_path text)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    story_id uuid;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if p_image_path !~ ('^' || me::text || '/[0-9a-f-]{36}\.jpg$') then
        raise exception 'Invalid progress photo';
    end if;
    if not exists (
        select 1 from storage.objects o
        where o.bucket_id = 'progress-stories' and o.name = p_image_path
    ) then
        raise exception 'Progress photo upload was not found';
    end if;

    insert into public.progress_stories (user_id, image_path)
    values (me, p_image_path)
    returning id into story_id;
    return story_id;
end;
$$;

revoke execute on function public.create_progress_story(text) from public, anon;
grant execute on function public.create_progress_story(text) to authenticated;

create or replace function public.delete_progress_story(p_story_id uuid)
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    image_path text;
begin
    if me is null then raise exception 'You must be logged in'; end if;

    delete from public.progress_stories
    where id = p_story_id and user_id = me
    returning progress_stories.image_path into image_path;
    if image_path is null then raise exception 'Progress story not found'; end if;

    return image_path;
end;
$$;

revoke execute on function public.delete_progress_story(uuid) from public, anon;
grant execute on function public.delete_progress_story(uuid) to authenticated;

drop function if exists public.list_progress_stories();
create function public.list_progress_stories()
returns table (
    id uuid,
    user_id uuid,
    username text,
    name text,
    image_path text,
    created_at timestamptz,
    expires_at timestamptz,
    like_count integer,
    liked_by_me boolean,
    viewed_by_me boolean
)
language plpgsql
stable
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
begin
    if me is null then raise exception 'You must be logged in'; end if;

    return query
    select s.id, s.user_id, p.username, p.name, s.image_path, s.created_at, s.expires_at,
        (select count(*)::integer from public.progress_story_likes l where l.story_id = s.id),
        exists (
            select 1 from public.progress_story_likes l
            where l.story_id = s.id and l.user_id = me
        ),
        exists (
            select 1 from public.progress_story_views v
            where v.story_id = s.id and v.viewer_id = me
        )
    from public.progress_stories s
    join public.profiles p on p.id = s.user_id
    where s.expires_at > now()
      and (s.user_id = me or public.are_friends(me, s.user_id))
    order by s.created_at, s.id;
end;
$$;

revoke execute on function public.list_progress_stories() from public, anon;
grant execute on function public.list_progress_stories() to authenticated;

create or replace function public.mark_progress_story_viewed(p_story_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if not exists (
        select 1 from public.progress_stories s
        where s.id = p_story_id
          and s.expires_at > now()
          and (s.user_id = me or public.are_friends(me, s.user_id))
    ) then
        raise exception 'Progress story not found';
    end if;

    insert into public.progress_story_views (story_id, viewer_id)
    values (p_story_id, me)
    on conflict (story_id, viewer_id) do nothing;
end;
$$;

revoke execute on function public.mark_progress_story_viewed(uuid) from public, anon;
grant execute on function public.mark_progress_story_viewed(uuid) to authenticated;

create or replace function public.toggle_progress_story_like(p_story_id uuid)
returns boolean
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    story_owner uuid;
    removed boolean;
begin
    if me is null then raise exception 'You must be logged in'; end if;

    select s.user_id into story_owner
    from public.progress_stories s
    where s.id = p_story_id and s.expires_at > now();
    if not found or (story_owner <> me and not public.are_friends(me, story_owner)) then
        raise exception 'Progress story not found';
    end if;

    delete from public.progress_story_likes
    where story_id = p_story_id and user_id = me
    returning true into removed;
    if coalesce(removed, false) then return false; end if;

    insert into public.progress_story_likes (story_id, user_id)
    values (p_story_id, me)
    on conflict (story_id, user_id) do nothing;
    return true;
end;
$$;

revoke execute on function public.toggle_progress_story_like(uuid) from public, anon;
grant execute on function public.toggle_progress_story_like(uuid) to authenticated;


-- Look someone up by the start of their username. Returns only what a person
-- needs to recognise someone and decide whether to add them.
create or replace function public.search_profiles(p_query text)
returns table (
    username text,
    name text,
    avatar_url text,
    level integer,
    relation text
)
language sql
stable
security definer set search_path = ''
as $$
    -- People type what they see. "@Andrija Colovic", "andrija_colovic" and
    -- "colovic" should all find the same person, so drop a leading @, treat
    -- spaces as the underscores the handle actually uses, and match anywhere in
    -- the handle or the display name rather than only at the start.
    with q as (
        select
            lower(btrim(btrim(coalesce(p_query, '')), '@')) as raw
    ), term as (
        select raw, regexp_replace(raw, '\s+', '_', 'g') as handle from q
    )
    select p.username, p.name, p.avatar_url, p.level,
        case
            when public.are_friends(auth.uid(), p.id) then 'friend'
            when exists (select 1 from public.friendships f
                         where f.requester_id = auth.uid() and f.addressee_id = p.id
                         and f.status = 'pending') then 'sent'
            when exists (select 1 from public.friendships f
                         where f.requester_id = p.id and f.addressee_id = auth.uid()
                         and f.status = 'pending') then 'incoming'
            else 'none'
        end as relation
    from public.profiles p, term t
    where auth.uid() is not null
      and p.id <> auth.uid()
      and p.username is not null
      and t.raw <> ''
      and (p.username ilike '%' || replace(replace(replace(t.handle, '\', '\\'), '%', '\%'), '_', '\_') || '%'
           or p.name ilike '%' || replace(replace(replace(t.raw, '\', '\\'), '%', '\%'), '_', '\_') || '%')
    order by
        case when p.username ilike t.handle || '%' then 0
             when p.name ilike t.raw || '%' then 1
             else 2 end,
        length(p.username), lower(p.username)
    limit 20;
$$;

revoke execute on function public.search_profiles(text) from public, anon;
grant execute on function public.search_profiles(text) to authenticated;


create or replace function public.send_friend_request(p_username text)
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    them uuid;
begin
    if me is null then raise exception 'You must be logged in'; end if;

    select p.id into them from public.profiles p where lower(p.username) = lower(btrim(btrim(p_username), '@'));
    if them is null then raise exception 'No one goes by that name'; end if;
    if them = me then raise exception 'You cannot add yourself'; end if;

    if public.are_friends(me, them) then return 'friend'; end if;

    -- They already asked you, so this is an accept rather than a new request.
    if exists (select 1 from public.friendships
               where requester_id = them and addressee_id = me and status = 'pending') then
        update public.friendships set status = 'accepted', responded_at = now()
            where requester_id = them and addressee_id = me;
        return 'friend';
    end if;

    insert into public.friendships (requester_id, addressee_id)
    values (me, them)
    on conflict (requester_id, addressee_id) do nothing;

    return 'sent';
end;
$$;

revoke execute on function public.send_friend_request(text) from public, anon;
grant execute on function public.send_friend_request(text) to authenticated;


create or replace function public.respond_friend_request(p_username text, p_accept boolean)
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    them uuid;
begin
    if me is null then raise exception 'You must be logged in'; end if;

    select p.id into them from public.profiles p where lower(p.username) = lower(btrim(btrim(p_username), '@'));
    if them is null then
        delete from public.friendships f
        where f.addressee_id = me and f.status = 'pending'
          and not exists (select 1 from public.profiles p where p.id = f.requester_id);
        return 'stale';
    end if;

    if p_accept then
        update public.friendships set status = 'accepted', responded_at = now()
            where requester_id = them and addressee_id = me and status = 'pending';
        return 'friend';
    end if;

    delete from public.friendships
        where requester_id = them and addressee_id = me and status = 'pending';
    return 'declined';
end;
$$;

revoke execute on function public.respond_friend_request(text, boolean) from public, anon;
grant execute on function public.respond_friend_request(text, boolean) to authenticated;


-- Also used to cancel a request you sent.
create or replace function public.remove_friend(p_username text)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    them uuid;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    select p.id into them from public.profiles p where lower(p.username) = lower(btrim(btrim(p_username), '@'));
    if them is null then return; end if;

    delete from public.friendships
        where (requester_id = me and addressee_id = them)
           or (requester_id = them and addressee_id = me);
end;
$$;

revoke execute on function public.remove_friend(text) from public, anon;
grant execute on function public.remove_friend(text) to authenticated;


-- Friends, with the last message and how many of theirs you have not read.
drop function if exists public.my_friends();
create function public.my_friends()
returns table (
    username text,
    name text,
    avatar_url text,
    level integer,
    last_message text,
    last_at timestamptz,
    last_mine boolean,
    last_seen boolean,
    unread integer
)
language sql
stable
security definer set search_path = ''
as $$
    with mates as (
        select case when f.requester_id = auth.uid() then f.addressee_id else f.requester_id end as other_id
        from public.friendships f
        where f.status = 'accepted'
        and (f.requester_id = auth.uid() or f.addressee_id = auth.uid())
    )
    select p.username, p.name, p.avatar_url, p.level,
        last_message_row.body,
        last_message_row.created_at,
        coalesce(last_message_row.sender_id = auth.uid(), false),
        coalesce(last_message_row.sender_id = auth.uid() and last_message_row.read_at is not null, false),
        (select count(*)::integer from public.messages m
         where m.sender_id = p.id and m.recipient_id = auth.uid() and m.read_at is null)
    from mates
    join public.profiles p on p.id = mates.other_id
    left join lateral (
        select m.body, m.created_at, m.sender_id, m.read_at
        from public.messages m
        where (m.sender_id = auth.uid() and m.recipient_id = p.id)
           or (m.sender_id = p.id and m.recipient_id = auth.uid())
        order by m.created_at desc, m.id desc
        limit 1
    ) last_message_row on true
    order by 6 desc nulls last, lower(p.username);
$$;

revoke execute on function public.my_friends() from public, anon;
grant execute on function public.my_friends() to authenticated;


drop function if exists public.my_friend_requests();
create function public.my_friend_requests()
returns table (
    user_id uuid,
    username text,
    name text,
    avatar_url text,
    direction text,
    created_at timestamptz
)
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
begin
    if me is null then raise exception 'You must be logged in'; end if;

    delete from public.friendships f
    where f.status = 'pending'
      and (f.addressee_id = me or f.requester_id = me)
            and not exists (
                    select 1 from public.profiles p
                    where p.id = case when f.addressee_id = me then f.requester_id else f.addressee_id end
                        and nullif(btrim(p.username), '') is not null
            );

    return query
    select p.id, p.username, p.name, p.avatar_url,
        case when f.addressee_id = me then 'incoming' else 'outgoing' end,
        f.created_at
    from public.friendships f
    join public.profiles p
        on p.id = case when f.addressee_id = me then f.requester_id else f.addressee_id end
    where f.status = 'pending'
      and (f.addressee_id = me or f.requester_id = me)
      and nullif(btrim(p.username), '') is not null
      and not public.are_friends(me, p.id)
    order by f.created_at desc;
end;
$$;

revoke execute on function public.my_friend_requests() from public, anon;
grant execute on function public.my_friend_requests() to authenticated;


create or replace function public.respond_friend_request_by_id(p_requester_id uuid, p_accept boolean)
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
begin
    if me is null then raise exception 'You must be logged in'; end if;

    if not exists (
        select 1 from public.friendships f
        where f.requester_id = p_requester_id and f.addressee_id = me and f.status = 'pending'
    ) then
        return 'missing';
    end if;

    if not exists (
        select 1 from public.profiles p
        where p.id = p_requester_id and nullif(btrim(p.username), '') is not null
    ) then
        delete from public.friendships
        where requester_id = p_requester_id and addressee_id = me and status = 'pending';
        return 'stale';
    end if;

    if p_accept then
        update public.friendships set status = 'accepted', responded_at = now()
        where requester_id = p_requester_id and addressee_id = me and status = 'pending';
        return 'friend';
    end if;

    delete from public.friendships
    where requester_id = p_requester_id and addressee_id = me and status = 'pending';
    return 'declined';
end;
$$;

revoke execute on function public.respond_friend_request_by_id(uuid, boolean) from public, anon;
grant execute on function public.respond_friend_request_by_id(uuid, boolean) to authenticated;


alter table public.messages
    add column if not exists story_id uuid references public.progress_stories (id) on delete set null,
    add column if not exists is_story_reply boolean not null default false;
create index if not exists messages_story_idx on public.messages (story_id);

-- You can only message someone you are actually friends with.
drop function if exists public.send_message(text, text);
drop function if exists public.send_message(text, text, bigint);
drop function if exists public.send_message(text, text, bigint, uuid);
create function public.send_message(
    p_username text,
    p_body text,
    p_reply_to_id bigint default null,
    p_story_id uuid default null
)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    them uuid;
    reply_sender uuid;
    reply_recipient uuid;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if nullif(btrim(coalesce(p_body, '')), '') is null then return; end if;

    select p.id into them from public.profiles p where lower(p.username) = lower(btrim(btrim(p_username), '@'));
    if them is null then raise exception 'No one goes by that name'; end if;
    if not public.are_friends(me, them) then raise exception 'You can only message friends'; end if;

    if p_reply_to_id is not null then
        select m.sender_id, m.recipient_id into reply_sender, reply_recipient
        from public.messages m
        where m.id = p_reply_to_id;
        if not found then raise exception 'Message to reply to was not found'; end if;
        if not ((reply_sender = me and reply_recipient = them)
            or (reply_sender = them and reply_recipient = me)) then
            raise exception 'You can only reply to messages in this conversation';
        end if;
    end if;

    if p_story_id is not null then
        if not exists (
            select 1 from public.progress_stories s
            where s.id = p_story_id and s.user_id = them and s.expires_at > now()
        ) then
            raise exception 'Progress story not found';
        end if;
    end if;

    update public.messages as m set read_at = coalesce(m.read_at, now())
        where m.sender_id = them and m.recipient_id = me and m.read_at is null;

    insert into public.messages (sender_id, recipient_id, body, reply_to_id, story_id, is_story_reply)
    values (me, them, btrim(p_body), p_reply_to_id, p_story_id, p_story_id is not null);
end;
$$;

revoke execute on function public.send_message(text, text, bigint, uuid) from public, anon;
grant execute on function public.send_message(text, text, bigint, uuid) to authenticated;


create or replace function public.toggle_message_reaction(p_message_id bigint)
returns boolean
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    sender uuid;
    recipient uuid;
    removed boolean;
begin
    if me is null then raise exception 'You must be logged in'; end if;

    select m.sender_id, m.recipient_id into sender, recipient
    from public.messages m
    where m.id = p_message_id;
    if not found then raise exception 'Message not found'; end if;
    if me not in (sender, recipient) or not public.are_friends(sender, recipient) then
        raise exception 'You can only react to messages in your conversations';
    end if;

    delete from public.message_reactions
    where message_id = p_message_id and user_id = me
    returning true into removed;
    if coalesce(removed, false) then return false; end if;

    insert into public.message_reactions (message_id, user_id)
    values (p_message_id, me)
    on conflict (message_id, user_id) do nothing;
    return true;
end;
$$;

revoke execute on function public.toggle_message_reaction(bigint) from public, anon;
grant execute on function public.toggle_message_reaction(bigint) to authenticated;


drop function if exists public.conversation(text, integer);
create function public.conversation(p_username text, p_limit integer default 100)
returns table (
    id bigint,
    mine boolean,
    body text,
    created_at timestamptz,
    delivered_at timestamptz,
    read_at timestamptz,
    reply_to_id bigint,
    reply_to_body text,
    reply_to_mine boolean,
    reaction_count integer,
    reacted_by_me boolean,
    is_story_reply boolean,
    story_image_path text
)
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    them uuid;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    -- `p.` matters: the function's own `id` output column would otherwise make this ambiguous.
    select p.id into them from public.profiles p where lower(p.username) = lower(btrim(btrim(p_username), '@'));
    if them is null or not public.are_friends(me, them) then return; end if;

    -- Opening the thread marks their side as read.
    update public.messages as m set read_at = now()
        where m.recipient_id = me and m.sender_id = them and m.read_at is null;

    -- Newest N, handed back oldest-first so the chat reads top to bottom.
    return query
    select t.id, t.mine, t.body, t.created_at, t.delivered_at, t.read_at,
        t.reply_to_id, quoted.body, quoted.sender_id = me,
        (select count(*)::integer from public.message_reactions r where r.message_id = t.id),
        exists (select 1 from public.message_reactions r where r.message_id = t.id and r.user_id = me),
        t.is_story_reply,
        case when st.expires_at > now() then st.image_path end
    from (
        select m.id, m.sender_id = me as mine, m.body, m.created_at, m.delivered_at,
            m.read_at, m.reply_to_id, m.is_story_reply, m.story_id
        from public.messages m
        where (m.sender_id = me and m.recipient_id = them)
           or (m.sender_id = them and m.recipient_id = me)
        order by m.created_at desc, m.id desc
        limit greatest(1, least(p_limit, 300))
    ) t
    left join public.messages quoted on quoted.id = t.reply_to_id
    left join public.progress_stories st on st.id = t.story_id
    order by t.created_at, t.id;
end;
$$;

revoke execute on function public.conversation(text, integer) from public, anon;
grant execute on function public.conversation(text, integer) to authenticated;


create table if not exists public.user_presence (
    user_id uuid primary key references auth.users (id) on delete cascade,
    last_active_at timestamptz not null default now(),
    typing_to uuid references auth.users (id) on delete cascade,
    typing_at timestamptz
);

alter table public.user_presence enable row level security;

create or replace function public.update_presence(p_typing_to text default null)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    them uuid;
begin
    if me is null then raise exception 'You must be logged in'; end if;

    if nullif(btrim(p_typing_to), '') is not null then
        select p.id into them from public.profiles p
        where lower(p.username) = lower(btrim(btrim(p_typing_to), '@'));
        if them is null or not public.are_friends(me, them) then
            raise exception 'You can only show presence to friends';
        end if;
    end if;

    insert into public.user_presence (user_id, last_active_at, typing_to, typing_at)
    values (me, now(), them, case when them is null then null else now() end)
    on conflict (user_id) do update
    set last_active_at = excluded.last_active_at,
        typing_to = excluded.typing_to,
        typing_at = excluded.typing_at;
end;
$$;

revoke execute on function public.update_presence(text) from public, anon;
grant execute on function public.update_presence(text) to authenticated;


create or replace function public.heartbeat_presence()
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
begin
    if me is null then raise exception 'You must be logged in'; end if;

    insert into public.user_presence (user_id, last_active_at)
    values (me, now())
    on conflict (user_id) do update
    set last_active_at = excluded.last_active_at;
end;
$$;

revoke execute on function public.heartbeat_presence() from public, anon;
grant execute on function public.heartbeat_presence() to authenticated;


create or replace function public.friend_presence()
returns table (username text, online boolean, typing boolean)
language sql
stable
security definer set search_path = ''
as $$
    select p.username,
        coalesce(up.last_active_at > now() - interval '75 seconds', false),
        coalesce(up.typing_to = auth.uid() and up.typing_at > now() - interval '8 seconds', false)
    from public.friendships f
    join public.profiles p
        on p.id = case when f.requester_id = auth.uid() then f.addressee_id else f.requester_id end
    left join public.user_presence up on up.user_id = p.id
    where f.status = 'accepted'
      and (f.requester_id = auth.uid() or f.addressee_id = auth.uid());
$$;

revoke execute on function public.friend_presence() from public, anon;
grant execute on function public.friend_presence() to authenticated;


-- ---------------------------------------------------------------------------
-- Usernames for accounts that never got one
--
-- Accounts created before the username field existed have none, so nobody can
-- find them. This fills those in from the display name, removing spaces and
-- non-alphanumeric characters, and adds a number when a name is already taken.
--
-- Only touches rows where username is null, so it is safe to run again.
-- ---------------------------------------------------------------------------
do $$
declare
    person record;
    base text;
    candidate text;
    suffix integer;
    display_name text;
begin
    for person in
        select p.id,
            coalesce(
                nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
                nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
                nullif(trim(p.name), ''),
                'Unknown'
            ) as display_name
        from public.profiles p
        left join auth.users u on u.id = p.id
        where p.username is null or trim(p.username) = ''
        order by p.created_at
    loop
        display_name := person.display_name;
        base := left(regexp_replace(lower(display_name), '[^a-z0-9]', '', 'g'), 24);
        if char_length(base) < 3 then
            base := 'brotein';
        end if;

        candidate := base;
        suffix := 1;
        while exists (select 1 from public.profiles where lower(username) = candidate) loop
            suffix := suffix + 1;
            candidate := left(base, greatest(1, 24 - length(suffix::text))) || suffix::text;
        end loop;

        update public.profiles set username = candidate where id = person.id and (username is null or trim(username) = '');
    end loop;
end $$;


-- A username is set once and then fixed, so anyone left without one (a cleared
-- name, or an account the backfill could not place) needs a way to claim one.
-- This only works while yours is empty; it cannot be used to change an existing
-- name.
create or replace function public.claim_username(p_username text)
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    wanted text := lower(btrim(coalesce(p_username, '')));
begin
    if me is null then raise exception 'You must be logged in'; end if;

    if wanted !~ '^[a-z0-9_]{3,24}$' then
        raise exception 'Use 3 to 24 letters, numbers or underscores';
    end if;

    if exists (select 1 from public.profiles where id = me and username is not null) then
        raise exception 'You already have a username';
    end if;

    if exists (select 1 from public.profiles where lower(username) = wanted) then
        raise exception 'That username is taken';
    end if;

    update public.profiles set username = wanted where id = me;
    return wanted;
end;
$$;

revoke execute on function public.claim_username(text) from public, anon;
grant execute on function public.claim_username(text) to authenticated;


-- ---------------------------------------------------------------------------
-- Looking at someone else's profile
--
-- RLS stops one person reading another's rows, so the whole card is assembled
-- here and handed back as one object, cut by who you are to them.
-- Everyone signed in: name, face, handle, level, about line, trophies, the
-- streak numbers, and friends you have in common.
-- Friends (and you, looking at your own): also this week's days, the gym's
-- name (never its address), when you became friends, personal bests and the
-- gym rating count; their records only if they share them (show_records).
-- Never: body stats or weigh-ins, the package, email, the plan, the streak
-- history, savers or holidays.
-- ---------------------------------------------------------------------------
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


-- ---------------------------------------------------------------------------
-- The social feed
--
-- What your friends have been up to, pieced together from what is already
-- stored: workouts they ticked off, achievements they earned, plans they built
-- and gyms they rated. Nothing new is recorded for it.
--
-- Only accepted friends, only the last 60 days, and nothing a stranger could
-- not already see on their public profile beyond the fact a plan was built.
-- Achievements earned before they carried a date have no time to show, so
-- they are left out rather than piled up at the top.
-- ---------------------------------------------------------------------------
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
        -- a training day ticked off (detail is which day it was for)
        select c.user_id as id, 'workout'::text as kind, c.log_date::text as detail, c.updated_at as happened_at
          from public.calendar_logs c join friends fr on fr.id = c.user_id
         where c.workout_done
           and c.log_date > current_date - 60

        union all
        -- an achievement, for the ones that carry the moment they were earned
        select p.id, 'achievement', a.key, (a.value #>> '{}')::timestamptz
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


-- ---------------------------------------------------------------------------
-- Set logging (workout.html)
--
-- One row per set: which exercise, which set, the weight and the reps. Nothing
-- else on purpose. Rows are saved the moment a set is ticked, so a workout that
-- is abandoned halfway still keeps what was done. weight_kg is null for
-- bodyweight work; for timed exercises (planks) reps holds the seconds.
-- ---------------------------------------------------------------------------
create table if not exists public.set_logs (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    log_date date not null,
    exercise text not null check (char_length(exercise) between 1 and 120),
    set_number integer not null check (set_number between 1 and 20),
    weight_kg numeric check (weight_kg >= 0 and weight_kg <= 1000),
    reps integer not null check (reps between 0 and 999),
    created_at timestamptz not null default now(),
    unique (user_id, log_date, exercise, set_number)
);

-- "Last time" looks up the newest earlier session of one exercise.
create index if not exists set_logs_user_exercise_date
    on public.set_logs (user_id, exercise, log_date desc);

alter table public.set_logs enable row level security;

drop policy if exists "Users manage own set logs" on public.set_logs;
create policy "Users manage own set logs"
    on public.set_logs for all
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

-- Records: the best set of each lift, the same rule as workout.js
-- bestSet(): the heaviest weight, then the most reps at that weight.
-- achieved_on is the first day that exact set was done, sessions the
-- number of days the lift was logged with a weight, last_on the latest.
-- Bodyweight sets (no weight, or 0) are left out. Used by the two
-- functions below only, so nobody can call it with someone else's id.
create or replace function public.records_for(p_user uuid)
returns jsonb
language sql
stable
security definer set search_path = ''
as $$
    with lifts as (
        select s.exercise, s.log_date, s.weight_kg, s.reps
          from public.set_logs s
         where s.user_id = p_user and s.weight_kg > 0
    ), best as (
        select distinct on (l.exercise) l.exercise, l.weight_kg, l.reps, l.log_date as achieved_on
          from lifts l
         order by l.exercise, l.weight_kg desc, l.reps desc, l.log_date
    ), days as (
        select l.exercise, count(distinct l.log_date)::integer as sessions, max(l.log_date) as last_on
          from lifts l
         group by l.exercise
    ), top as (
        select b.exercise, b.weight_kg, b.reps, b.achieved_on, d.sessions, d.last_on
          from best b join days d on d.exercise = b.exercise
         order by d.sessions desc, b.exercise
         limit 50
    )
    select coalesce(jsonb_agg(jsonb_build_object(
               'exercise', t.exercise, 'weight_kg', t.weight_kg, 'reps', t.reps,
               'achieved_on', t.achieved_on, 'sessions', t.sessions, 'last_on', t.last_on)
             order by t.sessions desc, t.exercise), '[]'::jsonb)
      from top t;
$$;

revoke execute on function public.records_for(uuid) from public, anon, authenticated;

-- Your own records (dashboard.html: the best-lift trend and the Record mark
-- on a day; profile.html: "Compare with me").
create or replace function public.my_records()
returns table (exercise text, weight_kg numeric, reps integer, achieved_on date, sessions integer, last_on date)
language plpgsql
stable
security definer set search_path = ''
as $$
begin
    if auth.uid() is null then raise exception 'You must be logged in'; end if;
    return query
    select r.exercise, r.weight_kg, r.reps, r.achieved_on, r.sessions, r.last_on
      from jsonb_to_recordset(public.records_for(auth.uid()))
           as r (exercise text, weight_kg numeric, reps integer, achieved_on date, sessions integer, last_on date)
     order by r.sessions desc, r.exercise;
end;
$$;

revoke execute on function public.my_records() from public, anon;
grant execute on function public.my_records() to authenticated;


-- ==========================================================================
-- Settings: appearance, cancelling Premium, deleting your own account
-- ==========================================================================

-- The theme and accent chosen in Settings, so they follow a member between
-- devices. Custom colors are stored in customAccent as a #rrggbb string.
alter table public.profiles add column if not exists appearance jsonb;
grant update (appearance) on public.profiles to authenticated;

-- Back to FREE. There is no billing yet, so this is the whole cancellation;
-- when Stripe arrives it should also end the subscription there.
create or replace function public.cancel_premium()
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    reward_pending boolean := false;
    starts_at timestamptz := now();
    expires_at timestamptz := now() + interval '30 days';
begin
    if me is null then raise exception 'You must be logged in'; end if;

    select r.pending into reward_pending
      from public.referral_premium_rewards r
     where r.user_id = me and r.pending
     for update;

    if coalesce(reward_pending, false) then
        update public.profiles
           set package = 'PREMIUM', premium_expires_at = expires_at
         where id = me;
        update public.referral_premium_rewards
           set pending = false, reward_started_at = starts_at, reward_expires_at = expires_at
         where user_id = me;
    else
        update public.profiles
           set package = 'FREE', premium_expires_at = null
         where id = me;
    end if;
end;
$$;

revoke execute on function public.cancel_premium() from public, anon;
grant execute on function public.cancel_premium() to authenticated;

-- Deletes the signed-in user. Every table that belongs to a person references
-- auth.users with on delete cascade, so the profile, plans, logs, set logs,
-- favourites, ratings, friendships and messages go with it.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
    if auth.uid() is null then
        raise exception 'You must be logged in';
    end if;
    delete from auth.users where id = auth.uid();
end;
$$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;


-- Changing your username from Settings, once every 14 days. A name set here
-- starts the clock; one from signup (no change recorded yet) can be changed
-- straight away. Admins can still clear a name at any time.
alter table public.profiles add column if not exists username_changed_at timestamptz;

create or replace function public.change_username(p_username text)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    wanted text := btrim(coalesce(p_username, ''));
    current_name text;
    last_change timestamptz;
begin
    if me is null then raise exception 'You must be logged in'; end if;

    if wanted !~ '^[A-Za-z0-9_]{3,30}$' then
        raise exception 'Use 3 to 30 letters, numbers or underscores';
    end if;

    select username, username_changed_at into current_name, last_change
    from public.profiles where id = me;

    if current_name is not null and lower(current_name) = lower(wanted) then
        raise exception 'That is already your username';
    end if;

    if current_name is not null and last_change is not null and last_change > now() - interval '14 days' then
        raise exception 'You can change your username again on %', to_char(last_change + interval '14 days', 'DD Mon YYYY');
    end if;

    if exists (select 1 from public.profiles where lower(username) = lower(wanted) and id <> me) then
        raise exception 'That username is taken';
    end if;

    update public.profiles set username = wanted, username_changed_at = now() where id = me;
    return jsonb_build_object('username', wanted, 'changed_at', now());
end;
$$;

revoke execute on function public.change_username(text) from public, anon;
grant execute on function public.change_username(text) to authenticated;


-- ==========================================================================
-- Posts: short messages people write themselves, shown on the feed
-- ==========================================================================

create table if not exists public.posts (
    id bigint generated always as identity primary key,
    user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    body text not null check (char_length(btrim(body)) between 1 and 500),
    created_at timestamptz not null default now()
);

create index if not exists posts_created_idx on public.posts (created_at desc);
create index if not exists posts_user_idx on public.posts (user_id, created_at desc);

alter table public.posts enable row level security;

-- Any signed-in member can read posts (the feed decides whose to show); you
-- write and delete only your own.
drop policy if exists "Members read posts" on public.posts;
create policy "Members read posts"
    on public.posts for select
    to authenticated
    using (true);

drop policy if exists "Users write own posts" on public.posts;
create policy "Users write own posts"
    on public.posts for insert
    to authenticated
    with check (auth.uid() = user_id);

drop policy if exists "Users delete own posts" on public.posts;
create policy "Users delete own posts"
    on public.posts for delete
    to authenticated
    using (auth.uid() = user_id);

revoke all on public.posts from anon;
grant select, insert, delete on public.posts to authenticated;
grant usage on sequence public.posts_id_seq to authenticated;

create table if not exists public.post_likes (
    post_id bigint not null references public.posts (id) on delete cascade,
    user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (post_id, user_id)
);

create table if not exists public.post_replies (
    id bigint generated always as identity primary key,
    post_id bigint not null references public.posts (id) on delete cascade,
    user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    body text not null check (char_length(btrim(body)) between 1 and 500),
    created_at timestamptz not null default now()
);

create index if not exists post_replies_post_idx on public.post_replies (post_id, created_at);

create table if not exists public.post_reports (
    id bigint generated always as identity primary key,
    post_id bigint not null references public.posts (id) on delete cascade,
    reporter_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    reason text not null default 'Other' check (char_length(reason) <= 200),
    created_at timestamptz not null default now(),
    unique (post_id, reporter_id)
);

create table if not exists public.chat_reports (
    id bigint generated always as identity primary key,
    reporter_id uuid not null references auth.users (id) on delete cascade,
    reported_user_id uuid not null references auth.users (id) on delete cascade,
    reason text not null check (reason in (
        'Harassment or bullying',
        'Impersonation',
        'Scam or fraud',
        'Spam',
        'Inappropriate content',
        'Threats or violence',
        'Other'
    )),
    details text not null default '' check (char_length(details) <= 1000),
    created_at timestamptz not null default now(),
    unique (reporter_id, reported_user_id)
);

alter table public.post_likes enable row level security;
alter table public.post_replies enable row level security;
alter table public.post_reports enable row level security;
alter table public.chat_reports enable row level security;
revoke all privileges on table public.chat_reports from public, anon, authenticated;

create or replace function public.toggle_post_like(p_post_id bigint)
returns boolean
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    removed boolean;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if not exists (select 1 from public.posts p where p.id = p_post_id) then raise exception 'Post not found'; end if;

    delete from public.post_likes where post_id = p_post_id and user_id = me returning true into removed;
    if coalesce(removed, false) then return false; end if;

    insert into public.post_likes (post_id, user_id) values (p_post_id, me)
    on conflict (post_id, user_id) do nothing;
    return true;
end;
$$;

revoke execute on function public.toggle_post_like(bigint) from public, anon;
grant execute on function public.toggle_post_like(bigint) to authenticated;


create or replace function public.create_post_reply(p_post_id bigint, p_body text)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    reply_body text := btrim(coalesce(p_body, ''));
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if char_length(reply_body) not between 1 and 500 then raise exception 'Replies must be between 1 and 500 characters'; end if;
    if not exists (select 1 from public.posts p where p.id = p_post_id) then raise exception 'Post not found'; end if;

    insert into public.post_replies (post_id, user_id, body) values (p_post_id, me, reply_body);
end;
$$;

revoke execute on function public.create_post_reply(bigint, text) from public, anon;
grant execute on function public.create_post_reply(bigint, text) to authenticated;


create or replace function public.post_replies(p_post_id bigint)
returns table (user_id uuid, username text, name text, avatar_url text, body text, created_at timestamptz, mine boolean)
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if not exists (select 1 from public.posts p where p.id = p_post_id) then raise exception 'Post not found'; end if;

    return query
    select p.id, p.username, p.name, p.avatar_url, r.body, r.created_at, r.user_id = me
    from public.post_replies r
    join public.profiles p on p.id = r.user_id
    where r.post_id = p_post_id
    order by r.created_at
    limit 200;
end;
$$;

revoke execute on function public.post_replies(bigint) from public, anon;
grant execute on function public.post_replies(bigint) to authenticated;


create or replace function public.report_post(p_post_id bigint, p_reason text default 'Other')
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    post_owner uuid;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    select p.user_id into post_owner from public.posts p where p.id = p_post_id;
    if post_owner is null then raise exception 'Post not found'; end if;
    if post_owner = me then raise exception 'You cannot report your own post'; end if;

    insert into public.post_reports (post_id, reporter_id, reason)
    values (p_post_id, me, left(coalesce(nullif(btrim(p_reason), ''), 'Other'), 200))
    on conflict (post_id, reporter_id) do nothing;
    return case when found then 'reported' else 'already_reported' end;
end;
$$;

revoke execute on function public.report_post(bigint, text) from public, anon;
grant execute on function public.report_post(bigint, text) to authenticated;

create or replace function public.report_chat(p_username text, p_reason text, p_details text default '')
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    target_user uuid;
    report_reason text := nullif(btrim(coalesce(p_reason, '')), '');
    report_details text := btrim(coalesce(p_details, ''));
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if report_reason is null or report_reason not in (
        'Harassment or bullying',
        'Impersonation',
        'Scam or fraud',
        'Spam',
        'Inappropriate content',
        'Threats or violence',
        'Other'
    ) then
        raise exception 'Choose a valid report reason';
    end if;
    if char_length(report_details) > 1000 then raise exception 'Report details must be 1000 characters or fewer'; end if;

    select p.id into target_user
    from public.profiles p
    where lower(p.username) = lower(btrim(btrim(coalesce(p_username, ''), '@')));
    if target_user is null then raise exception 'User not found'; end if;
    if target_user = me then raise exception 'You cannot report yourself'; end if;
    if not public.are_friends(me, target_user) and not exists (
        select 1 from public.messages m
        where (m.sender_id = me and m.recipient_id = target_user)
           or (m.sender_id = target_user and m.recipient_id = me)
    ) then
        raise exception 'You can only report someone you have a conversation with';
    end if;

    insert into public.chat_reports (reporter_id, reported_user_id, reason, details)
    values (me, target_user, report_reason, report_details)
    on conflict (reporter_id, reported_user_id) do nothing;
    return case when found then 'reported' else 'already_reported' end;
end;
$$;

revoke execute on function public.report_chat(text, text, text) from public, anon;
grant execute on function public.report_chat(text, text, text) to authenticated;

-- The posts for the feed, newest first. 'friends' is your friends and you;
-- 'all' is everyone. Joins profiles here because RLS keeps one person out of
-- another's row.
drop function if exists public.post_feed(text, integer);
create function public.post_feed(p_scope text default 'friends', p_limit integer default 40)
returns table (
    id bigint,
    username text,
    name text,
    avatar_url text,
    level integer,
    body text,
    created_at timestamptz,
    mine boolean,
    like_count integer,
    liked_by_me boolean,
    reply_count integer,
    reported_by_me boolean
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
    )
        select p.id, pr.username, pr.name, pr.avatar_url, pr.level, p.body, p.created_at, p.user_id = auth.uid() as mine,
            (select count(*)::integer from public.post_likes l where l.post_id = p.id),
            exists (select 1 from public.post_likes l where l.post_id = p.id and l.user_id = auth.uid()),
            (select count(*)::integer from public.post_replies r where r.post_id = p.id),
            exists (select 1 from public.post_reports r where r.post_id = p.id and r.reporter_id = auth.uid())
      from public.posts p
      join public.profiles pr on pr.id = p.user_id
     where auth.uid() is not null
       and pr.username is not null
       and (p_scope = 'all' or p.user_id = auth.uid() or p.user_id in (select id from friends))
     order by p.created_at desc
     limit least(greatest(coalesce(p_limit, 40), 1), 100);
$$;

revoke execute on function public.post_feed(text, integer) from public, anon;
grant execute on function public.post_feed(text, integer) to authenticated;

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
    )
    select n.notification_type, n.actor_username, n.actor_name, n.created_at, n.post_id
    from notifications n
    where auth.uid() is not null
    order by n.created_at desc, n.notification_type, n.actor_username
    limit 10;
$$;

revoke execute on function public.my_notifications() from public, anon;
grant execute on function public.my_notifications() to authenticated;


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
create or replace function public.caller_today(p_user uuid, p_today date)
returns date
language sql
stable
security definer set search_path = ''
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
-- XP is spent, not lost: the level always follows every point ever earned
-- (profiles.xp), and what can still be spent is xp minus xp_spent. Two things
-- are for sale, both only to keep a streak going:
--   a streak saver  covers one missed training day, used automatically after
--                   the free ones earned every ten sessions. It also covers a
--                   miss from the day before it was bought, so a missed day
--                   can be rescued the next morning. Two bought ones at most.
--   a holiday       7, 10 or 30 days on which nothing is owed: the streak
--                   neither grows nor breaks (a session done anyway counts).
--                   Booked from today up to 60 days ahead; one that has not
--                   started can be cancelled for the full price back.
-- Prices live in shop_prices(); every purchase goes through the functions
-- below, which check the balance with the profile row locked.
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


-- Everything the shop page shows: what can be spent, the prices, the savers
-- held and the holidays booked.
create or replace function public.shop_state(p_today date default null)
returns jsonb
language plpgsql
stable
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    today date;
    prof public.profiles;
    s jsonb;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    today := public.caller_today(me, p_today);
    select * into prof from public.profiles where id = me;
    s := public.streak_for(me, today);

    return jsonb_build_object(
        'today', today,
        'xp', coalesce(prof.xp, 0),
        'spent', coalesce(prof.xp_spent, 0),
        'balance', greatest(0, coalesce(prof.xp, 0) - coalesce(prof.xp_spent, 0)),
        'prices', public.shop_prices(),
        'streak', coalesce((s ->> 'current')::integer, 0),
        'earned_savers', coalesce((s ->> 'shields')::integer, 0),
        'bought_savers', coalesce((s ->> 'savers')::integer, 0),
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
               and sp.starts_on + sp.days - 1 >= today - 30)
    );
end;
$$;

revoke execute on function public.shop_state(date) from public, anon;
grant execute on function public.shop_state(date) to authenticated;


create or replace function public.buy_streak_saver(p_today date default null)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    today date;
    prof public.profiles;
    price integer := (public.shop_prices() ->> 'saver')::integer;
    most integer := (public.shop_prices() ->> 'saver_max')::integer;
    held integer;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    today := public.caller_today(me, p_today);

    -- Locked, so two purchases at once cannot both spend the same XP.
    select * into prof from public.profiles where id = me for update;
    if not found then raise exception 'No profile'; end if;
    if coalesce(prof.xp, 0) - coalesce(prof.xp_spent, 0) < price then
        raise exception 'Not enough XP yet. A streak saver costs % XP.', price;
    end if;

    -- Counted up to yesterday on the server's calendar: a day that can still
    -- be ticked off must not pass for a miss that used one up.
    held := coalesce((public.streak_for(me, current_date - 1) ->> 'savers')::integer, 0);
    if held >= most then
        raise exception 'You can hold % bought savers. Buy another once one has covered a missed day.', most;
    end if;

    insert into public.shop_purchases (user_id, item, cost, bought_on)
    values (me, 'saver', price, greatest(today, public.earliest_today()));
    update public.profiles set xp_spent = xp_spent + price where id = me;

    return public.shop_state(p_today);
end;
$$;

revoke execute on function public.buy_streak_saver(date) from public, anon;
grant execute on function public.buy_streak_saver(date) to authenticated;


create or replace function public.buy_holiday(p_days integer, p_start date, p_today date default null)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    today date;
    prof public.profiles;
    price integer := (public.shop_prices() -> 'holiday' ->> p_days::text)::integer;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if price is null then raise exception 'A holiday is 7, 10 or 30 days'; end if;
    today := public.caller_today(me, p_today);
    if p_start is null or p_start < today or p_start > today + 60 then
        raise exception 'A holiday can start today or up to 60 days from now';
    end if;

    select * into prof from public.profiles where id = me for update;
    if not found then raise exception 'No profile'; end if;

    if exists (
        select 1 from public.shop_purchases sp
         where sp.user_id = me and sp.item = 'holiday' and sp.cancelled_at is null
           and sp.starts_on <= p_start + p_days - 1
           and p_start <= sp.starts_on + sp.days - 1
    ) then
        raise exception 'That overlaps a holiday you have already booked';
    end if;

    if coalesce(prof.xp, 0) - coalesce(prof.xp_spent, 0) < price then
        raise exception 'Not enough XP yet. % days off costs % XP.', p_days, price;
    end if;

    insert into public.shop_purchases (user_id, item, cost, bought_on, starts_on, days)
    values (me, 'holiday', price, today, p_start, p_days);
    update public.profiles set xp_spent = xp_spent + price where id = me;

    return public.shop_state(p_today);
end;
$$;

revoke execute on function public.buy_holiday(integer, date, date) from public, anon;
grant execute on function public.buy_holiday(integer, date, date) to authenticated;


-- A holiday that has not started yet can be called off for the full price.
create or replace function public.cancel_holiday(p_id bigint, p_today date default null)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    today date;
    booking public.shop_purchases;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    today := public.caller_today(me, p_today);

    perform 1 from public.profiles where id = me for update;
    select * into booking from public.shop_purchases sp
     where sp.id = p_id and sp.user_id = me and sp.item = 'holiday' and sp.cancelled_at is null
       for update;
    if not found then raise exception 'There is no such holiday to cancel'; end if;
    if booking.starts_on <= greatest(today, public.earliest_today()) then
        raise exception 'This holiday has already started';
    end if;

    update public.shop_purchases set cancelled_at = now() where id = booking.id;
    update public.profiles set xp_spent = greatest(0, xp_spent - booking.cost) where id = me;

    return public.shop_state(p_today);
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
-- so the grant functions (which run as the owner) are unaffected.
-- ---------------------------------------------------------------------------
create or replace function public.guard_calendar_log()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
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


create or replace function public.guard_set_log()
returns trigger
language plpgsql
set search_path = ''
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

-- ==========================================================================
-- Referrals
-- ==========================================================================
-- Each member may generate one code, codes may be redeemed by multiple people,
-- and each member may redeem at most one code. Referral tracking grants no XP.
create table if not exists public.referral_codes (
    code text primary key,
    referrer_id uuid not null unique references public.profiles (id) on delete cascade,
    created_at timestamptz not null default now()
);

alter table public.referral_codes enable row level security;
revoke all privileges on table public.referral_codes from public, anon, authenticated;

create table if not exists public.referral_redemptions (
    code text not null references public.referral_codes (code) on delete cascade,
    invitee_id uuid not null unique,
    redeemed_at timestamptz not null default now(),
    primary key (code, invitee_id)
);

alter table public.referral_redemptions enable row level security;
revoke all privileges on table public.referral_redemptions from public, anon, authenticated;

do $$
begin
    if exists (
        select 1 from information_schema.columns
         where table_schema = 'public'
           and table_name = 'referral_codes'
           and column_name = 'redeemed_by'
    ) then
        insert into public.referral_redemptions (code, invitee_id, redeemed_at)
        select rc.code, rc.redeemed_by, rc.redeemed_at
          from public.referral_codes rc
         where rc.redeemed_by is not null
        on conflict (invitee_id) do nothing;

        alter table public.referral_codes
            drop column redeemed_by,
            drop column redeemed_at;
    end if;
end;
$$;

create or replace function public.create_referral_code()
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    my_username text;
    my_xp integer;
    existing_code text;
    candidate text;
    attempt integer := 0;
begin
    if me is null then raise exception 'You must be logged in'; end if;

    select p.username, p.xp
      into my_username, my_xp
      from public.profiles p
     where p.id = me
     for update;
    if not found then raise exception 'Your profile could not be found'; end if;
    if public.xp_level_for(coalesce(my_xp, 0)) < 4 then
        raise exception 'You must reach level 4 to create a referral code';
    end if;
    if my_username is null or my_username !~ '^[A-Za-z0-9_]{3,30}$' then
        raise exception 'Set a valid username before creating a referral code';
    end if;

    select rc.code into existing_code
      from public.referral_codes rc
     where rc.referrer_id = me;
    if found then return existing_code; end if;

    loop
        attempt := attempt + 1;
        if attempt > 100 then raise exception 'Could not generate a unique referral code'; end if;
        candidate := my_username || 'Brotein' || lpad(floor(random() * 1000)::integer::text, 3, '0');
        insert into public.referral_codes (code, referrer_id)
        values (candidate, me)
        on conflict (code) do nothing;
        if found then return candidate; end if;
    end loop;
end;
$$;

revoke execute on function public.create_referral_code() from public, anon;
grant execute on function public.create_referral_code() to authenticated;

create or replace function public.redeem_referral_code(p_code text)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    matched_code text;
    code_owner uuid;
    prior_code text;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if btrim(coalesce(p_code, '')) = '' then raise exception 'Enter a referral code'; end if;

    select rc.code, rc.referrer_id
      into matched_code, code_owner
      from public.referral_codes rc
     where upper(rc.code) = upper(btrim(p_code))
     for update;
    if not found then raise exception 'That referral code was not found'; end if;
    if code_owner = me then raise exception 'You cannot use your own referral code'; end if;

    select rr.code into prior_code
      from public.referral_redemptions rr
     where rr.invitee_id = me;
    if found then
        if upper(prior_code) = upper(matched_code) then return; end if;
        raise exception 'You have already used a referral code';
    end if;

    begin
        insert into public.referral_redemptions (code, invitee_id)
        values (matched_code, me);
    exception when unique_violation then
        raise exception 'You have already used a referral code';
    end;
end;
$$;

revoke execute on function public.redeem_referral_code(text) from public, anon;
grant execute on function public.redeem_referral_code(text) to authenticated;

create or replace function public.my_referral_info()
returns table (
    referral_code text,
    invitee_username text,
    invitee_name text,
    redeemed_at timestamptz,
    used_code boolean
)
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
begin
    if me is null then raise exception 'You must be logged in'; end if;

    return query
    select rc.code, invitee.username, invitee.name, rr.redeemed_at,
           exists (select 1 from public.referral_redemptions own_use where own_use.invitee_id = me)
      from public.profiles owner
      left join public.referral_codes rc on rc.referrer_id = owner.id
      left join public.referral_redemptions rr on rr.code = rc.code
      left join public.profiles invitee on invitee.id = rr.invitee_id
     where owner.id = me;
end;
$$;

revoke execute on function public.my_referral_info() from public, anon;
grant execute on function public.my_referral_info() to authenticated;

create or replace function public.referral_code_exists(p_code text)
returns boolean
language sql
stable
security definer set search_path = ''
as $$
    select btrim(coalesce(p_code, '')) <> ''
       and exists (
           select 1 from public.referral_codes rc
            where upper(rc.code) = upper(btrim(p_code))
       );
$$;

revoke execute on function public.referral_code_exists(text) from public, anon, authenticated;
grant execute on function public.referral_code_exists(text) to anon, authenticated;

create or replace function public.apply_signup_referral()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
    submitted_code text := nullif(btrim(new.raw_user_meta_data ->> 'referral_code'), '');
    matched_code text;
    code_owner uuid;
begin
    if submitted_code is null then return new; end if;

    select rc.code, rc.referrer_id
      into matched_code, code_owner
      from public.referral_codes rc
     where upper(rc.code) = upper(submitted_code)
     for update;
    if not found then raise exception 'Referral code was not found'; end if;
    if code_owner = new.id then raise exception 'You cannot use your own referral code'; end if;

    insert into public.referral_redemptions (code, invitee_id)
    values (matched_code, new.id);
    return new;
end;
$$;

revoke execute on function public.apply_signup_referral() from public, anon, authenticated;
drop trigger if exists on_auth_user_referral_created on auth.users;
create trigger on_auth_user_referral_created
    after insert on auth.users
    for each row execute function public.apply_signup_referral();


-- A single 30-day Premium award after 30 successful referrals. The offer
-- expires 14 days after the 30th referral; existing qualifying users receive
-- a fresh 14-day window when this schema is deployed. Only invitees with a
-- saved login count: an anonymous account (the intro's, until it is saved
-- with Google or an email) costs nothing to make, so thirty of them would
-- otherwise be free Premium.
create table if not exists public.referral_premium_rewards (
    user_id uuid primary key references public.profiles (id) on delete cascade,
    qualified_at timestamptz not null,
    claim_deadline timestamptz not null,
    claimed_at timestamptz,
    pending boolean not null default false,
    reward_started_at timestamptz,
    reward_expires_at timestamptz,
    check (reward_expires_at is null or reward_started_at is not null)
);

alter table public.referral_premium_rewards enable row level security;
revoke all privileges on table public.referral_premium_rewards from public, anon, authenticated;

insert into public.referral_premium_rewards (user_id, qualified_at, claim_deadline)
select rc.referrer_id, now(), now() + interval '14 days'
  from public.referral_codes rc
  join public.referral_redemptions rr on rr.code = rc.code
  join auth.users invitee on invitee.id = rr.invitee_id and not invitee.is_anonymous
 group by rc.referrer_id
having count(*) >= 30
on conflict (user_id) do nothing;

create or replace function public.record_referral_reward_offer()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
    referrer uuid;
    referral_total integer;
begin
    select rc.referrer_id into referrer
      from public.referral_codes rc
     where rc.code = new.code;
    if not found then return new; end if;

    select count(*)::integer into referral_total
      from public.referral_redemptions rr
      join auth.users invitee on invitee.id = rr.invitee_id and not invitee.is_anonymous
     where rr.code = new.code;
    if referral_total = 30 then
        insert into public.referral_premium_rewards (user_id, qualified_at, claim_deadline)
        values (referrer, new.redeemed_at, new.redeemed_at + interval '14 days')
        on conflict (user_id) do nothing;
    end if;
    return new;
end;
$$;

revoke execute on function public.record_referral_reward_offer() from public, anon, authenticated;
drop trigger if exists referral_reward_offer_created on public.referral_redemptions;
create trigger referral_reward_offer_created
    after insert on public.referral_redemptions
    for each row execute function public.record_referral_reward_offer();

create or replace function public.my_referral_reward_status()
returns table (
    referral_count integer,
    qualified_at timestamptz,
    claim_deadline timestamptz,
    claimed_at timestamptz,
    reward_pending boolean,
    reward_started_at timestamptz,
    reward_expires_at timestamptz,
    premium_active boolean,
    premium_expires_at timestamptz
)
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    current_package text;
begin
    if me is null then raise exception 'You must be logged in'; end if;

    select count(*)::integer into referral_count
      from public.referral_codes rc
      join public.referral_redemptions rr on rr.code = rc.code
      join auth.users invitee on invitee.id = rr.invitee_id and not invitee.is_anonymous
     where rc.referrer_id = me;

    select r.qualified_at, r.claim_deadline, r.claimed_at, r.pending,
           r.reward_started_at, r.reward_expires_at
      into qualified_at, claim_deadline, claimed_at, reward_pending,
           reward_started_at, reward_expires_at
      from public.referral_premium_rewards r
     where r.user_id = me;
    if not found and referral_count >= 30 then
        select rr.redeemed_at into qualified_at
          from public.referral_codes rc
          join public.referral_redemptions rr on rr.code = rc.code
          join auth.users invitee on invitee.id = rr.invitee_id and not invitee.is_anonymous
         where rc.referrer_id = me
         order by rr.redeemed_at, rr.invitee_id
         offset 29 limit 1;
        claim_deadline := qualified_at + interval '14 days';
    end if;

    select p.package, p.premium_expires_at
      into current_package, premium_expires_at
      from public.profiles p
     where p.id = me;
    premium_active := public.has_premium(me);
    return next;
end;
$$;

revoke execute on function public.my_referral_reward_status() from public, anon;
grant execute on function public.my_referral_reward_status() to authenticated;

create or replace function public.claim_referral_premium_reward()
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    qualified_time timestamptz;
    reward_deadline timestamptz;
    current_package text;
    current_expiry timestamptz;
    starts_at timestamptz;
    expires_at timestamptz;
    is_pending boolean := false;
    already_claimed timestamptz;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    perform 1 from public.profiles p where p.id = me for update;
    if not found then raise exception 'Your profile could not be found'; end if;

    select rr.redeemed_at into qualified_time
      from public.referral_codes rc
      join public.referral_redemptions rr on rr.code = rc.code
      join auth.users invitee on invitee.id = rr.invitee_id and not invitee.is_anonymous
     where rc.referrer_id = me
     order by rr.redeemed_at, rr.invitee_id
     offset 29 limit 1;
    if qualified_time is null then raise exception 'You need 30 referrals to claim this reward'; end if;

    insert into public.referral_premium_rewards (user_id, qualified_at, claim_deadline)
    values (me, qualified_time, qualified_time + interval '14 days')
    on conflict (user_id) do nothing;

    select r.qualified_at, r.claim_deadline, r.claimed_at
      into qualified_time, reward_deadline, already_claimed
      from public.referral_premium_rewards r
     where r.user_id = me
     for update;
    if already_claimed is not null then raise exception 'This referral reward has already been claimed'; end if;
    if now() >= reward_deadline then raise exception 'The 14-day claim period for this reward has expired'; end if;

    select p.package, p.premium_expires_at
      into current_package, current_expiry
      from public.profiles p
     where p.id = me
     for update;

    if current_package = 'PREMIUM' and current_expiry is null then
        is_pending := true;
    elsif current_package = 'PREMIUM' and current_expiry > now() then
        starts_at := current_expiry;
        expires_at := current_expiry + interval '30 days';
        update public.profiles set premium_expires_at = expires_at where id = me;
    else
        starts_at := now();
        expires_at := now() + interval '30 days';
        update public.profiles
           set package = 'PREMIUM', premium_expires_at = expires_at
         where id = me;
    end if;

    update public.referral_premium_rewards
       set claimed_at = now(),
           pending = is_pending,
           reward_started_at = starts_at,
           reward_expires_at = expires_at
     where user_id = me;
end;
$$;

revoke execute on function public.claim_referral_premium_reward() from public, anon;
grant execute on function public.claim_referral_premium_reward() to authenticated;

create or replace function public.public_profile_premium_active(p_username text)
returns boolean
language plpgsql
stable
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    target_id uuid;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    select p.id into target_id
      from public.profiles p
     where lower(p.username) = lower(btrim(btrim(coalesce(p_username, '')), '@'));
    return coalesce(public.has_premium(target_id), false);
end;
$$;

revoke execute on function public.public_profile_premium_active(text) from public, anon;
grant execute on function public.public_profile_premium_active(text) to authenticated;

drop policy if exists "Premium users create own plan" on public.workout_plans;
create policy "Premium users create own plan"
    on public.workout_plans for insert
    with check (auth.uid() = user_id and public.has_premium(auth.uid()));

drop policy if exists "Premium users create own food plan" on public.food_plans;
create policy "Premium users create own food plan"
    on public.food_plans for insert
    with check (auth.uid() = user_id and public.has_premium(auth.uid()));


-- ==========================================================================
-- Custom plans and saved exercise swaps
-- ==========================================================================
-- Swapping an exercise on the Today page saves the swap into the plan, in
-- workout_plans.exercise_swaps, keyed by the plan's own exercise name:
--   { "Barbell Bench Press": { "name": "Dumbbell Incline Bench Press", "id": "0314", "reps": "8–12" } }
-- plan-engine.js lays it over the plan wherever the plan is shown. It is the
-- only column a member can change on their plan; everything else stays
-- insert-only, so a different plan still means deleting this one first, and
-- creating one is still Premium. Plans picked by hand in workout-builder.html
-- are stored like questionnaire plans, with answers.kind = 'custom' and goal
-- 'custom'. Also in custom-plans-migration.sql.

alter table public.workout_plans add column if not exists exercise_swaps jsonb;

alter table public.workout_plans drop constraint if exists workout_plans_exercise_swaps_check;
alter table public.workout_plans add constraint workout_plans_exercise_swaps_check
    check (exercise_swaps is null
        or (jsonb_typeof(exercise_swaps) = 'object' and octet_length(exercise_swaps::text) < 20000));

-- Hand-picked plans have their own goal.
alter table public.workout_plans drop constraint if exists workout_plans_goal_check;
alter table public.workout_plans add constraint workout_plans_goal_check
    check (goal in ('loss', 'maintain', 'gain', 'muscle', 'strength', 'health', 'custom'));

-- Members may change the swaps on their own plan, and nothing else.
revoke update on public.workout_plans from anon, authenticated;
grant update (exercise_swaps) on public.workout_plans to authenticated;

-- Exercises added to or removed from a training day (calendar.html), keyed
-- "<session index>|<session title>". Also in exercise-edits-migration.sql.
alter table public.workout_plans add column if not exists exercise_edits jsonb;
alter table public.workout_plans drop constraint if exists workout_plans_exercise_edits_check;
alter table public.workout_plans add constraint workout_plans_exercise_edits_check
    check (exercise_edits is null
        or (jsonb_typeof(exercise_edits) = 'object' and octet_length(exercise_edits::text) < 20000));
grant update (exercise_edits) on public.workout_plans to authenticated;

drop policy if exists "Users update own plan swaps" on public.workout_plans;
create policy "Users update own plan swaps"
    on public.workout_plans for update
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

-- The training layout (which the streak reads) depends only on the plan's
-- days, so saving a swap must not record it again: only a new plan, a
-- deleted one or a change of days does.
drop trigger if exists record_layout_on_plan on public.workout_plans;
create trigger record_layout_on_plan
    after insert or update of days or delete on public.workout_plans
    for each row execute function public.on_workout_plan_change();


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


-- ==========================================================================
-- Food plans: answers, weeks and eaten meals
-- ==========================================================================
-- food-plan.html asks a few questions (diet, allergies, foods never eaten,
-- cooking time, meals a day, leftovers) and builds each week from recipes.
-- answers holds those answers (null for plans made before the questions);
-- weeks holds the meals of up to four weeks and who chose each, keyed by the
-- week's Monday: { "2026-10-19": { "v": 1, "meals": [...], "how": [...], ... } }.
-- Goal, training days, body numbers and targets stay in their own columns.
-- A member may update their own plan, but changing what it is built from (the
-- answers, the goal, the body numbers, the targets) needs Premium; the weeks
-- do not, so a member whose Premium has ended keeps getting new weeks from
-- the same answers. Creating a plan stays Premium (the insert policy above).
-- Also in food-plan-migration.sql.
alter table public.food_plans add column if not exists answers jsonb;
alter table public.food_plans add column if not exists weeks jsonb;
alter table public.food_plans add column if not exists updated_at timestamptz not null default now();

alter table public.food_plans drop constraint if exists food_plans_answers_check;
alter table public.food_plans add constraint food_plans_answers_check
    check (answers is null or (jsonb_typeof(answers) = 'object' and octet_length(answers::text) < 4000));
alter table public.food_plans drop constraint if exists food_plans_weeks_check;
alter table public.food_plans add constraint food_plans_weeks_check
    check (weeks is null or (jsonb_typeof(weeks) = 'object' and octet_length(weeks::text) < 32000));

-- Members may change these columns on their own plan, nothing else (not
-- user_id, id, created_at or updated_at).
revoke update on public.food_plans from anon, authenticated;
grant update (name, gender, weight_kg, height_cm, age, days, goal, maintenance_calories,
    daily_target_calories, weekly_target_calories, protein_target_g, answers, weeks)
    on public.food_plans to authenticated;

drop policy if exists "Users update own food plan" on public.food_plans;
create policy "Users update own food plan"
    on public.food_plans for update
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

-- The Premium rule for updates, and updated_at. The check applies to the
-- browser's roles only, so a plan can still be fixed by hand in the dashboard.
create or replace function public.guard_food_plan()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if tg_op = 'UPDATE'
       and current_user in ('authenticated', 'anon')
       and (new.answers, new.goal, new.days, new.gender, new.weight_kg, new.height_cm, new.age, new.name,
            new.maintenance_calories, new.daily_target_calories, new.weekly_target_calories, new.protein_target_g)
           is distinct from
           (old.answers, old.goal, old.days, old.gender, old.weight_kg, old.height_cm, old.age, old.name,
            old.maintenance_calories, old.daily_target_calories, old.weekly_target_calories, old.protein_target_g)
       and not public.has_premium(auth.uid()) then
        raise exception 'Changing a food plan needs Premium' using errcode = '42501';
    end if;

    new.updated_at := now();
    return new;
end;
$$;

drop trigger if exists guard_food_plan on public.food_plans;
create trigger guard_food_plan
    before insert or update on public.food_plans
    for each row execute function public.guard_food_plan();

-- Eaten meals: calendar_logs.meals_done holds the slots eaten that day, and
-- guard_calendar_log() (above) keeps the ticks to today and yesterday, which
-- is what makes "Meal tracker" in claim_achievements() worth something. The
-- calendar's first version saved meal names ('Breakfast', 'Lunch', ...):
-- they become slot keys and anything else goes, so every row passes the check.
update public.calendar_logs c
   set meals_done = array(
        select s.slot
          from unnest(array['breakfast', 'lunch', 'dinner', 'snack']) with ordinality as s(slot, n)
         where s.slot in (select lower(btrim(m)) from unnest(c.meals_done) as m)
         order by s.n)
 where not (c.meals_done <@ array['breakfast', 'lunch', 'dinner', 'snack']::text[]);

alter table public.calendar_logs drop constraint if exists calendar_logs_meals_done_check;
alter table public.calendar_logs add constraint calendar_logs_meals_done_check
    check (meals_done <@ array['breakfast', 'lunch', 'dinner', 'snack']::text[]);


-- ==========================================================================
-- Copying a friend's workout plan
-- ==========================================================================
-- Copying a friend's workout plan (profile.html, "Copy <name>'s plan").
-- Plans are private to their owner (RLS), so a friend reaches one only
-- through these two, and only while you are friends:
--   friend_has_workout_plan  whether there is a plan to copy (the button);
--   friend_workout_plan      what lays out its exercises: the days, goal and
--                            gender, the questionnaire answers that choose the
--                            exercises (never their name, age, weight or
--                            height), and their saved swaps and exercise edits.
-- The page saves the copy as the copier's own hand-picked plan, through the
-- usual insert policy, so copying still needs Premium. Also in schema.sql.

create or replace function public.friend_has_workout_plan(p_username text)
returns boolean
language plpgsql
stable
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    target_id uuid;
begin
    if me is null then return false; end if;
    select p.id into target_id from public.profiles p
     where lower(p.username) = lower(btrim(btrim(coalesce(p_username, '')), '@'));
    if target_id is null or target_id = me or not public.are_friends(me, target_id) then
        return false;
    end if;
    return exists (select 1 from public.workout_plans w where w.user_id = target_id);
end;
$$;

revoke execute on function public.friend_has_workout_plan(text) from public, anon;
grant execute on function public.friend_has_workout_plan(text) to authenticated;

create or replace function public.friend_workout_plan(p_username text)
returns jsonb
language plpgsql
stable
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    target_id uuid;
    result jsonb;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    select p.id into target_id from public.profiles p
     where lower(p.username) = lower(btrim(btrim(coalesce(p_username, '')), '@'));
    if target_id is null or target_id = me or not public.are_friends(me, target_id) then
        return null;
    end if;

    select jsonb_build_object(
        'days', w.days,
        'goal', w.goal,
        'gender', w.gender,
        -- Only the answers that choose the exercises.
        'answers', case when w.answers is null then null else
            (select coalesce(jsonb_object_agg(a.key, a.value), '{}'::jsonb)
               from jsonb_each(w.answers) a
              where a.key in ('kind', 'goal', 'days', 'sessionMinutes', 'experience', 'equipment',
                              'injuries', 'priorities', 'recovery', 'cardio', 'gender', 'custom'))
        end,
        'exercise_swaps', w.exercise_swaps,
        'exercise_edits', w.exercise_edits)
      into result
      from public.workout_plans w
     where w.user_id = target_id;

    return result;
end;
$$;

revoke execute on function public.friend_workout_plan(text) from public, anon;
grant execute on function public.friend_workout_plan(text) to authenticated;


-- ==========================================================================
-- Friends who trained today (Home)
-- ==========================================================================
-- "3 friends trained today" at the top of Home (home.js). Friends already see
-- each other's week on their profiles (public_profile), so this tells you
-- nothing new about anyone: only which of your friends have a workout logged
-- for today, with the name and photo the friends row shows. "Today" is the
-- page's date, like friend_streaks. Also in schema.sql.

create or replace function public.friends_trained_today(p_today date default null)
returns table (username text, name text, avatar_url text)
language sql
stable
security definer set search_path = ''
as $$
    select p.username, p.name, p.avatar_url
      from public.friendships f
      join public.profiles p
        on p.id = case when f.requester_id = auth.uid() then f.addressee_id else f.requester_id end
     where auth.uid() is not null
       and f.status = 'accepted'
       and (f.requester_id = auth.uid() or f.addressee_id = auth.uid())
       and p.username is not null
       and exists (select 1 from public.calendar_logs c
                    where c.user_id = p.id and c.workout_done
                      and c.log_date = coalesce(p_today, current_date))
     order by lower(coalesce(nullif(btrim(p.name), ''), p.username));
$$;

revoke execute on function public.friends_trained_today(date) from public, anon;
grant execute on function public.friends_trained_today(date) to authenticated;


-- ==========================================================================
-- Likes on replies
-- ==========================================================================
-- Likes on replies (the comments under a post), like the ones on posts:
-- a tap on the heart, or a double tap on the reply, in the feed
-- (social-feed.js). post_replies now also gives each reply's id, how many
-- likes it has and whether you liked it; its result changes shape, so it is
-- dropped and made again. Also in schema.sql.

create table if not exists public.post_reply_likes (
    reply_id bigint not null references public.post_replies (id) on delete cascade,
    user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (reply_id, user_id)
);

alter table public.post_reply_likes enable row level security;
revoke all privileges on table public.post_reply_likes from public, anon, authenticated;

create or replace function public.toggle_reply_like(p_reply_id bigint)
returns boolean
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    removed boolean;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if not exists (select 1 from public.post_replies r where r.id = p_reply_id) then raise exception 'Reply not found'; end if;

    delete from public.post_reply_likes where reply_id = p_reply_id and user_id = me returning true into removed;
    if coalesce(removed, false) then return false; end if;

    insert into public.post_reply_likes (reply_id, user_id) values (p_reply_id, me)
    on conflict (reply_id, user_id) do nothing;
    return true;
end;
$$;

revoke execute on function public.toggle_reply_like(bigint) from public, anon;
grant execute on function public.toggle_reply_like(bigint) to authenticated;

drop function if exists public.post_replies(bigint);
create function public.post_replies(p_post_id bigint)
returns table (user_id uuid, username text, name text, avatar_url text, body text, created_at timestamptz, mine boolean,
               id bigint, like_count integer, liked_by_me boolean)
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if not exists (select 1 from public.posts p where p.id = p_post_id) then raise exception 'Post not found'; end if;

    return query
    select p.id, p.username, p.name, p.avatar_url, r.body, r.created_at, r.user_id = me,
           r.id,
           (select count(*)::integer from public.post_reply_likes l where l.reply_id = r.id),
           exists (select 1 from public.post_reply_likes l where l.reply_id = r.id and l.user_id = me)
    from public.post_replies r
    join public.profiles p on p.id = r.user_id
    where r.post_id = p_post_id
    order by r.created_at
    limit 200;
end;
$$;

revoke execute on function public.post_replies(bigint) from public, anon;
grant execute on function public.post_replies(bigint) to authenticated;
