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
-- Points: the legacy XP and level columns, and achievements
-- ==========================================================================
-- Ranks come from the Ranked section (rank points, worked out from the logs);
-- nothing pays XP since 10/11/2026. profiles.xp and level keep what was
-- earned before then, unused (the referral gate still reads xp). The jsonb
-- bag of achievement flags (e.g. {"first_workout_plan": "<when>"}) records
-- each achievement once.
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

-- Adds xp to a profile and keeps the `level` column in sync. Nothing calls it
-- since 10/11/2026; kept for the record, never callable by clients.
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

-- Achievement: "A new beginning", creating your first workout plan: stamped
-- once. It pays nothing since 10/11/2026.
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
end;
$$;

revoke execute on function public.grant_first_plan_xp() from public, anon;
grant execute on function public.grant_first_plan_xp() to authenticated;

-- Achievement: creating your first food plan: stamped once. It pays nothing
-- since 10/11/2026.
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
end;
$$;

revoke execute on function public.grant_first_food_plan_xp() from public, anon;
grant execute on function public.grant_first_food_plan_xp() to authenticated;

-- xp_awarded and xp_day_awards record the workout days already counted.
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

-- A full week: every scheduled training day of a week done, recorded once per
-- week (by its Monday) in xp_week_awards (two achievements and public
-- profiles count them); pays nothing since 10/11/2026. The week is checked
-- here against the plan's layout, so calling it early, or for a week that
-- was not finished, records nothing.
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


-- Stamps one achievement if its condition holds and it is not stamped yet.
-- Returns the achievement as a one-element array, or an empty one. It pays
-- nothing since 10/11/2026: p_xp is ignored and the answer says xp 0.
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

    return jsonb_build_array(jsonb_build_object('key', p_key, 'title', p_title, 'xp', 0));
end;
$$;

revoke execute on function public.award_achievement(uuid, text, text, integer, boolean) from public, anon, authenticated;


-- Checks every achievement and stamps the ones newly earned. Returns an
-- array of {key, title, xp} for whatever was just earned (xp is 0 since
-- 10/11/2026), so the page can show a toast for each.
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


drop function if exists public.post_replies(bigint);
create function public.post_replies(p_post_id bigint)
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

-- Deletes have a trigger of their own, so that running an older file again
-- (it makes the one above, for inserts and updates) leaves it in place.
drop trigger if exists guard_calendar_log_delete on public.calendar_logs;
create trigger guard_calendar_log_delete
    before delete on public.calendar_logs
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
    -- A rank this season (3 workouts), or 150 XP earned before ranks (what
    -- level 4 took), opens a code.
    if coalesce(my_xp, 0) < 150 and not coalesce(public.ranked_is_placed(me), false) then
        raise exception 'Get your first rank to create a code. Finish % workouts this season.',
            public.ranked_rules() ->> 'placement';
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
-- every member gets the same everyday habits. Which tasks exist and their
-- goals live only in daily_task_list(), so a page cannot invent a task. Tasks
-- are habits and pay nothing (since 10/11/2026; xp is 0): finishing one is
-- recorded once per task per day in daily_task_awards, apart from the
-- member's own row (as xp_day_awards does for sessions). "Today" is the
-- page's date, trusted to within a day.

-- In the order the page shows them. goal and step are for counted tasks
-- ("0 / 2 L", +0.25 a tap); a task without a goal is a plain tick.
create or replace function public.daily_task_list()
returns jsonb
language sql
immutable
set search_path = ''
as $$
    select '[
        {"task": "sleep", "goal": null, "step": null, "xp": 0},
        {"task": "water", "goal": 2, "step": 0.25, "xp": 0}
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
-- task that is not done never shows full. Returns what was saved:
-- {day, task, status, progress, xp}, xp always 0 (tasks pay nothing).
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


-- ==========================================================================
-- Duels: one week, Monday to Sunday, against one friend
-- ==========================================================================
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
-- award_duel_result() pays rank points through ranked_duel_award() (the
-- Ranked section).
-- Also in duels-migration.sql. my_notifications() is made again in this
-- section, with the three duel kinds, after the tables it reads.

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

-- End of Duels (also in duels-migration.sql)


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

-- End of Ranked (also in ranked-migration.sql)


-- ==========================================================================
-- Saved week and payments
-- ==========================================================================
-- The shop sells one thing for money: a saved week, 7 days in a row on which
-- the streak waits and skipped days cost no rank points. Stripe takes the
-- payment on its own checkout page; Brotein never sees card details. Two
-- edge functions (checkout, stripe-webhook) call the service functions below
-- with the member's id from a verified token; members never call them.
--
-- A paid week is a holiday row in shop_purchases (item 'holiday', days 7,
-- cost 0) with its payment_id, so streak_for() and ranked_walk() read it as
-- they read any holiday. payments keeps one row per checkout:
--   pending     held while the member is on Stripe's page (until hold_until)
--   expired     the hold lapsed, was released or replaced, or Stripe's page
--               expired; nothing was paid
--   paid        granted: the holiday row exists
--   refund_due  paid but not usable (the month or the days already taken, a
--               mismatch, a deleted account): the edge functions refund it
--   refunded    refunded; before its start that also ends the week
--   disputed    the bank took the money back; buying is paused until an
--               admin sets the row to 'paid' (won) or 'refunded' (lost)
-- One a calendar month, by the start day's month in the member's own dates:
-- a hold while it lasts, a paid or disputed week and a week refunded after it
-- started claim their month (uses_month); old XP holidays never count. A week
-- starts from today to 60 days ahead, never yesterday; it can be cancelled
-- for a full refund before its start day and is never taken back once it has
-- started. A member who cancelled 3 weeks in the last 30 days books again
-- once the third of them is 30 days old (saved_week_book_from); cancelling
-- is never limited. Payment rows outlive the account (user_id becomes null);
-- the holiday row goes with it.
--
-- Locks: a payment's settle and its refund and dispute records first take a
-- lock on its payment intent (one payment at a time); then always the
-- member's profiles row, then the payments row, so two requests for one
-- member run one after the other and never deadlock.
-- The switch, flipped in the SQL editor: payments_config.saved_week is 'off'
-- (nothing on sale), 'test' (admins only, Stripe test keys) or 'live'
-- (everyone, live keys). The price lives in saved_week_rules().
-- Also in ranked-part2-migration.sql.

create table if not exists public.payments (
    id bigint generated always as identity primary key,
    user_id uuid references auth.users (id) on delete set null,   -- null once the account is deleted
    product text not null check (product in ('saved_week')),       -- Premium adds its products later
    status text not null default 'pending'
        check (status in ('pending', 'expired', 'paid', 'refund_due', 'refunded', 'disputed')),
    uses_month boolean not null default true,       -- counts for "one a month"
    amount_cents integer not null check (amount_cents > 0),
    currency text not null check (currency ~ '^[a-z]{3}$'),
    livemode boolean not null,                      -- Stripe live (true) or test (false)
    starts_on date,
    ends_on date,
    month date,                                     -- first day of starts_on's month
    starts_today boolean not null default false,    -- consented to an immediate start
    hold_until timestamptz,                         -- a pending row lapses after this
    checkout_session text unique,                   -- cs_...
    checkout_url text,
    payment_intent text unique,                     -- pi_..., set when paid
    refunded_cents integer not null default 0 check (refunded_cents >= 0),
    dispute_id text,
    reason text,                                    -- why it expired or was refunded
    checked_at timestamptz,                         -- last Stripe read by confirm
    cancel_asked_at timestamptz,                    -- last cancel let through to Stripe (one at a time)
    created_at timestamptz not null default now(),
    paid_at timestamptz,
    closed_at timestamptz,
    check (product <> 'saved_week' or (
        starts_on is not null and ends_on = starts_on + 6
        and month = starts_on - (extract(day from starts_on)::integer - 1)))
);
-- Added after the first version of this section (11/11/2026).
alter table public.payments add column if not exists cancel_asked_at timestamptz;
create unique index if not exists payments_saved_week_month_idx
    on public.payments (user_id, month) where product = 'saved_week' and uses_month;
create unique index if not exists payments_pending_idx
    on public.payments (user_id) where status = 'pending';
create index if not exists payments_user_idx on public.payments (user_id, created_at desc);

-- What Stripe told us: one row per event, so a retry is answered at once. No
-- payloads: Stripe's events carry names, emails and addresses.
create table if not exists public.stripe_events (
    id text primary key check (id ~ '^evt_[A-Za-z0-9]+$'),
    type text not null,
    livemode boolean not null,
    object_id text,                  -- cs_..., ch_..., dp_...
    payment_intent text,             -- a refund or dispute that arrives before its payment
    attempts integer not null default 1,
    received_at timestamptz not null default now(),
    handled_at timestamptz,          -- set only after every side effect succeeded
    outcome text,
    amount_refunded integer check (amount_refunded >= 0)  -- a refund that arrives before its payment: Stripe's refunded total
);
alter table public.stripe_events add column if not exists amount_refunded integer check (amount_refunded >= 0);
create index if not exists stripe_events_intent_idx on public.stripe_events (payment_intent)
    where payment_intent is not null;

-- The switch. One row; off until Stripe is set up.
create table if not exists public.payments_config (
    id boolean primary key default true check (id),
    saved_week text not null default 'off' check (saved_week in ('off', 'test', 'live'))
);
insert into public.payments_config (id) values (true) on conflict (id) do nothing;

-- Members reach none of these; the service functions below do.
alter table public.payments enable row level security;
alter table public.stripe_events enable row level security;
alter table public.payments_config enable row level security;
revoke all privileges on table public.payments, public.stripe_events, public.payments_config from public, anon, authenticated;
revoke all privileges on sequence public.payments_id_seq from public, anon, authenticated;

-- A saved week's holiday row points at its payment.
alter table public.shop_purchases
    add column if not exists payment_id bigint references public.payments (id) on delete set null;
create unique index if not exists shop_purchases_payment_idx
    on public.shop_purchases (payment_id) where payment_id is not null;

-- Every number a saved week uses, in one place. days is also fixed by the
-- payments check (ends_on = starts_on + 6): changing the length means changing
-- both. Changing the price is this function only (Stripe is sent the hold's
-- own amount). opening_seconds: how long a new hold waits for its Stripe page
-- before another request may let it go (a start makes the page in about 10 s
-- at most).
create or replace function public.saved_week_rules()
returns jsonb
language sql
immutable
set search_path = ''
as $$
    select '{"cents": 399, "currency": "usd", "days": 7, "ahead": 60,
             "session_minutes": 31, "hold_extra_minutes": 5,
             "tries_an_hour": 10, "read_every_seconds": 2,
             "opening_seconds": 60}'::jsonb;
$$;
revoke execute on function public.saved_week_rules() from public, anon;

-- The first holiday or saved week of a member (not cancelled) that meets the
-- days p_from to p_to: {from, to, kind 'holiday' | 'saved_week'}, or null.
create or replace function public.saved_week_taken(p_user uuid, p_from date, p_to date)
returns jsonb
language sql
stable
security definer set search_path = ''
as $$
    select jsonb_build_object('from', sp.starts_on, 'to', sp.starts_on + sp.days - 1,
                              'kind', case when sp.payment_id is not null then 'saved_week' else 'holiday' end)
      from public.shop_purchases sp
     where sp.user_id = p_user and sp.item = 'holiday' and sp.cancelled_at is null
       and sp.starts_on <= p_to and p_from <= sp.starts_on + sp.days - 1
     order by sp.starts_on, sp.id
     limit 1;
$$;

revoke execute on function public.saved_week_taken(uuid, date, date) from public, anon, authenticated;

-- The cancel cap: the day a member who cancelled 3 saved weeks in the shop in
-- the last 30 days may book again (the UTC date the third most recent of
-- those cancels was made, plus 30), or null while they may book now. A
-- cancel counts on the 30 UTC days from the one it was made on, so booking
-- opens at 00:00 UTC on that day. Only the shop's own cancels count (refunded,
-- reason 'cancelled'), and only those paid in the Stripe mode asked about
-- (p_livemode): test payments never limit live ones. Refunds owed back or
-- made in Stripe's Dashboard do not count. The shop's copy names both
-- numbers: change it with them.
create or replace function public.saved_week_book_from(p_user uuid, p_livemode boolean)
returns date
language plpgsql
stable
security definer set search_path = ''
as $$
declare
    cancels_allowed constant integer := 3;
    days_counted constant integer := 30;
    third date;
begin
    select (x.closed_at at time zone 'utc')::date into third
      from public.payments x
     where x.user_id = p_user and x.product = 'saved_week' and x.status = 'refunded' and x.reason = 'cancelled'
       and x.livemode = p_livemode
       and (x.closed_at at time zone 'utc')::date > (now() at time zone 'utc')::date - days_counted
     order by x.closed_at desc, x.id desc
    offset cancels_allowed - 1
     limit 1;
    return third + days_counted;
end;
$$;

revoke execute on function public.saved_week_book_from(uuid, boolean) from public, anon, authenticated;

-- How the webhook and the shop's confirm hear about a session they settled:
-- {outcome, payment_id, status, starts_on, ends_on, refund, expire_sessions}.
-- refund is set while the row is refund_due: {payment_intent, amount_cents,
-- reason, stripe_reason}; stripe_reason is 'duplicate' when the month or the
-- days were taken. expire_sessions: other checkout pages to close.
create or replace function public.saved_week_answer(p_payment bigint, p_outcome text, p_expire text[])
returns jsonb
language sql
stable
security definer set search_path = ''
as $$
    select jsonb_build_object(
        'outcome', p_outcome,
        'payment_id', x.id,
        'status', x.status,
        'starts_on', x.starts_on,
        'ends_on', x.ends_on,
        'refund', case when x.status = 'refund_due' then jsonb_build_object(
                      'payment_intent', x.payment_intent, 'amount_cents', x.amount_cents, 'reason', x.reason,
                      'stripe_reason', case when x.reason in ('month_used', 'overlap') then 'duplicate' end) end,
        'expire_sessions', to_jsonb(coalesce(p_expire, '{}'::text[])))
      from public.payments x
     where x.id = p_payment;
$$;

revoke execute on function public.saved_week_answer(bigint, text, text[]) from public, anon, authenticated;


-- Starts a checkout: holds the week for the member while they pay. In order:
-- the switch and the key's mode, a saved account, no dispute, fewer than 3
-- cancels in 30 days, at most tries_an_hour checkouts an hour, the start in
-- the window, old holds lapsed, an open hold resumed or handed back, the
-- month and the days free; then a pending row. Answers {ok: true, payment:
-- {id, amount_cents, currency, starts_on, ends_on, starts_today}}, {ok: true,
-- resume_url, payment} or {ok: false, code, ...}: coming_soon, save_account,
-- paused, cancel_limit {book_from}, too_many, bad_date, busy (another request
-- is still making a page for the member's open hold: try again in a moment),
-- pending_other {payment, session}, month_used {month}, overlap {from, to,
-- kind}, server_error.
-- The window runs from today to ahead days on. A page's "today" is trusted
-- to a day behind the server's, but never before the earliest date on Earth,
-- and a week never starts before the day before the member's own date: a
-- page that forges its date reaches one of their days back at most.
create or replace function public.saved_week_hold(p_user uuid, p_start date, p_today date, p_livemode boolean)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    rules jsonb := public.saved_week_rules();
    extra integer := (rules ->> 'hold_extra_minutes')::integer;
    today date;
    sales text;
    admin boolean;
    hold record;
    v_month date;
    clash jsonb;
    book_from date;
    new_id bigint;
begin
    select coalesce(p.is_admin, false) into admin from public.profiles p where p.id = p_user for update;
    if not found then return jsonb_build_object('ok', false, 'code', 'server_error'); end if;
    today := greatest(public.caller_today(p_user, p_today), public.earliest_today());

    sales := coalesce((select c.saved_week from public.payments_config c), 'off');
    if sales = 'off' or (sales = 'test' and not admin) then
        return jsonb_build_object('ok', false, 'code', 'coming_soon');
    end if;
    if p_livemode is distinct from (sales = 'live') then
        raise warning 'saved_week_hold: mode_mismatch (sales %, livemode %)', sales, p_livemode;
        return jsonb_build_object('ok', false, 'code', 'coming_soon');
    end if;
    if coalesce((select u.is_anonymous from auth.users u where u.id = p_user), false) then
        return jsonb_build_object('ok', false, 'code', 'save_account');
    end if;
    if exists (select 1 from public.payments x where x.user_id = p_user and x.status = 'disputed') then
        return jsonb_build_object('ok', false, 'code', 'paused');
    end if;
    book_from := public.saved_week_book_from(p_user, p_livemode);
    if book_from is not null then
        return jsonb_build_object('ok', false, 'code', 'cancel_limit', 'book_from', book_from);
    end if;
    if (select count(*) from public.payments x where x.user_id = p_user and x.created_at > now() - interval '1 hour')
       >= (rules ->> 'tries_an_hour')::integer then
        return jsonb_build_object('ok', false, 'code', 'too_many');
    end if;
    if p_start is null or p_start < today or p_start < public.member_today(p_user) - 1
       or p_start > today + (rules ->> 'ahead')::integer then
        return jsonb_build_object('ok', false, 'code', 'bad_date');
    end if;

    -- Holds past their time lapse.
    update public.payments x
       set status = 'expired', uses_month = false, reason = 'lapsed', closed_at = now(), hold_until = null
     where x.user_id = p_user and x.status = 'pending' and coalesce(x.hold_until <= now(), true);

    -- A hold still open: the same week with time left on Stripe's page is
    -- resumed; one with a page is handed back to be closed. One without a
    -- page is being given one by another request for opening_seconds (busy);
    -- after that its checkout never got that far, and it lapses.
    select x.id, x.starts_on, x.ends_on, x.checkout_session, x.checkout_url, x.hold_until, x.created_at into hold
      from public.payments x where x.user_id = p_user and x.status = 'pending' for update;
    if found then
        if hold.checkout_session is null
           and hold.created_at > now() - make_interval(secs => (rules ->> 'opening_seconds')::integer) then
            return jsonb_build_object('ok', false, 'code', 'busy');
        elsif hold.checkout_session is null then
            update public.payments x
               set status = 'expired', uses_month = false, reason = 'lapsed', closed_at = now(), hold_until = null
             where x.id = hold.id;
        elsif hold.starts_on = p_start and hold.checkout_url is not null
              and hold.hold_until - make_interval(mins => extra) >= now() + interval '5 minutes' then
            return jsonb_build_object('ok', true, 'resume_url', hold.checkout_url,
                'payment', jsonb_build_object('id', hold.id, 'starts_on', hold.starts_on, 'ends_on', hold.ends_on));
        else
            return jsonb_build_object('ok', false, 'code', 'pending_other',
                'payment', jsonb_build_object('id', hold.id, 'starts_on', hold.starts_on, 'ends_on', hold.ends_on),
                'session', hold.checkout_session);
        end if;
    end if;

    v_month := p_start - (extract(day from p_start)::integer - 1);
    if exists (select 1 from public.payments x
                where x.user_id = p_user and x.product = 'saved_week' and x.uses_month and x.month = v_month) then
        return jsonb_build_object('ok', false, 'code', 'month_used', 'month', v_month);
    end if;
    clash := public.saved_week_taken(p_user, p_start, p_start + 6);
    if clash is not null then
        return jsonb_build_object('ok', false, 'code', 'overlap') || clash;
    end if;

    begin
        insert into public.payments (user_id, product, status, uses_month, amount_cents, currency, livemode,
                                     starts_on, ends_on, month, starts_today, hold_until)
        values (p_user, 'saved_week', 'pending', true, (rules ->> 'cents')::integer, rules ->> 'currency', p_livemode,
                p_start, p_start + 6, v_month, p_start = today,
                now() + make_interval(mins => (rules ->> 'session_minutes')::integer + extra))
        returning id into new_id;
    exception when unique_violation then
        return jsonb_build_object('ok', false, 'code', 'month_used', 'month', v_month);
    end;
    return jsonb_build_object('ok', true, 'payment', jsonb_build_object(
        'id', new_id, 'amount_cents', (rules ->> 'cents')::integer, 'currency', rules ->> 'currency',
        'starts_on', p_start, 'ends_on', p_start + 6, 'starts_today', p_start = today));
end;
$$;

-- The checkout page Stripe made for a hold. The hold then lasts while the
-- page does, and a little longer. Raises when the row is no longer waiting
-- for a page (the edge function then closes the page it made).
create or replace function public.saved_week_attach(p_payment bigint, p_session text, p_url text, p_expires_at timestamptz)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
    v_user uuid;
begin
    if p_session is null or p_session !~ '^cs_[A-Za-z0-9_]+$' or p_url is null or p_url !~ '^https://'
       or p_expires_at is null then
        raise exception 'A checkout needs its session, its page and when it expires';
    end if;
    select x.user_id into v_user from public.payments x where x.id = p_payment;
    perform 1 from public.profiles p where p.id = v_user for update;
    update public.payments x
       set checkout_session = p_session, checkout_url = p_url,
           hold_until = p_expires_at + make_interval(mins => (public.saved_week_rules() ->> 'hold_extra_minutes')::integer)
     where x.id = p_payment and x.status = 'pending';
    if not found then
        raise exception 'This payment is no longer waiting for a checkout';
    end if;
end;
$$;

-- The member's newest saved-week payment of the last day, for the shop's
-- confirm: {payment: {id, status, starts_on, ends_on, reason, checkout_session,
-- payment_intent, amount_cents, currency, livemode, opening} or null,
-- may_read}. may_read: Stripe has not been asked about it in the last
-- read_every_seconds (and from now on counts as asked). opening: a hold with
-- no page yet, made in the last opening_seconds (its start is still making
-- the page, so confirm and release leave it alone).
create or replace function public.saved_week_latest(p_user uuid)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    x record;
    may boolean;
begin
    perform 1 from public.profiles p where p.id = p_user for update;
    select x2.* into x from public.payments x2
     where x2.user_id = p_user and x2.product = 'saved_week' and x2.created_at > now() - interval '1 day'
     order by x2.created_at desc, x2.id desc
     limit 1
       for update;
    if not found then
        return jsonb_build_object('payment', null, 'may_read', false);
    end if;
    may := x.checked_at is null
           or x.checked_at < now() - make_interval(secs => (public.saved_week_rules() ->> 'read_every_seconds')::integer);
    if may then
        update public.payments x2 set checked_at = now() where x2.id = x.id;
    end if;
    return jsonb_build_object(
        'payment', jsonb_build_object(
            'id', x.id, 'status', x.status, 'starts_on', x.starts_on, 'ends_on', x.ends_on, 'reason', x.reason,
            'checkout_session', x.checkout_session, 'payment_intent', x.payment_intent,
            'amount_cents', x.amount_cents, 'currency', x.currency, 'livemode', x.livemode,
            'opening', coalesce(x.status = 'pending' and x.checkout_session is null
                and x.created_at > now() - make_interval(secs => (public.saved_week_rules() ->> 'opening_seconds')::integer), false)),
        'may_read', may);
end;
$$;

-- Lets go of a member's hold (back from Stripe, replaced, a Stripe error):
-- {released: true}, or {released: false, status} when it was not pending
-- (status null when it is not theirs).
create or replace function public.saved_week_release(p_user uuid, p_payment bigint, p_reason text)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    st text;
begin
    perform 1 from public.profiles p where p.id = p_user for update;
    select x.status into st from public.payments x where x.id = p_payment and x.user_id = p_user for update;
    if not found or st <> 'pending' then
        return jsonb_build_object('released', false, 'status', st);
    end if;
    update public.payments x
       set status = 'expired', uses_month = false, closed_at = now(), hold_until = null,
           reason = left(coalesce(nullif(btrim(p_reason), ''), 'released'), 40)
     where x.id = p_payment;
    return jsonb_build_object('released', true);
end;
$$;

-- A Checkout Session Stripe says is complete (the webhook, or the shop's
-- confirm reading it): the grant, or the refund the edge function then makes.
-- In order: not a saved week, ignored; this session's row (by its id, else by
-- the payment id in its metadata when that row has no session yet; with no
-- row, a refund_due row is made from the metadata so the money still goes
-- back); not paid yet, wait; settled already, the same answer again; the
-- payment must be the one the hold asked for (member, start, mode, livemode,
-- currency, amount), else refund_due 'mismatch'; a deleted account,
-- 'account_deleted'; a refund in full or a dispute Stripe reported before
-- this payment is applied instead of granting or refunding it, and a partial
-- refund is recorded; the month or the days taken by anything but the
-- member's own holds, 'month_used' / 'overlap'. Then the member's own
-- holds that claim the month or meet the days are let go ('superseded': real
-- money beats a reservation; their pages are handed back to be closed), and
-- the week is granted. A late payment keeps the dates chosen at checkout.
create or replace function public.saved_week_settle(p_session jsonb)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    meta jsonb := case when jsonb_typeof(p_session -> 'metadata') = 'object' then p_session -> 'metadata' else '{}'::jsonb end;
    sid text := p_session ->> 'id';
    intent text := p_session ->> 'payment_intent';
    paid_now boolean := coalesce(p_session ->> 'status' = 'complete' and p_session ->> 'payment_status' = 'paid', false);
    cur text := lower(coalesce(p_session ->> 'currency', ''));
    total integer;
    live boolean;
    meta_id bigint;
    meta_start date;
    meta_user uuid;
    client uuid;
    row_id bigint;
    row_user uuid;
    new_reason text := 'unknown';
    x record;
    why text;
    charged integer;
    early_refund integer;
    early_dispute boolean;
    dispute_obj text;
    applied jsonb;
    hold record;
    expire text[] := '{}';
begin
    if meta ->> 'product' is distinct from 'saved_week' or sid is null then
        return jsonb_build_object('outcome', 'ignored');
    end if;
    -- One payment at a time: its refund and dispute records wait for this
    -- settle, and it for them. Always the first lock taken.
    if intent is not null then
        perform pg_advisory_xact_lock(hashtextextended('payment:' || intent, 0));
    end if;
    -- Stripe's own fields, read with care: a value that does not parse is a
    -- mismatch, never an error.
    begin total := (p_session ->> 'amount_total')::integer; exception when others then total := null; end;
    begin live := (p_session ->> 'livemode')::boolean; exception when others then live := null; end;
    begin meta_id := (meta ->> 'payment_id')::bigint; exception when others then meta_id := null; end;
    begin meta_start := (meta ->> 'starts_on')::date; exception when others then meta_start := null; end;
    begin meta_user := (meta ->> 'user_id')::uuid; exception when others then meta_user := null; end;
    begin client := (p_session ->> 'client_reference_id')::uuid; exception when others then client := null; end;

    select x2.id, x2.user_id into row_id, row_user from public.payments x2 where x2.checkout_session = sid;
    if not found and meta_id is not null then
        select x2.id, x2.user_id, case when x2.checkout_session is null and x2.payment_intent is null then 'ours' end
          into row_id, row_user, why
          from public.payments x2 where x2.id = meta_id and x2.product = 'saved_week';
        if found and why is null then
            -- That hold belongs to another checkout: this payment is not its.
            row_id := null;
            new_reason := 'mismatch';
        end if;
        why := null;
    end if;

    if row_id is null then
        if not paid_now then return jsonb_build_object('outcome', 'wait'); end if;
        if intent is null or coalesce(total, 0) <= 0 then
            raise warning 'saved_week_settle: paid session % has no payment or amount', sid;
            return jsonb_build_object('outcome', 'ignored');
        end if;
        row_user := (select u.id from auth.users u where u.id = client);
        perform 1 from public.profiles p where p.id = row_user for update;
        insert into public.payments (user_id, product, status, uses_month, amount_cents, currency, livemode,
                                     starts_on, ends_on, month, checkout_session, payment_intent, reason, paid_at)
        values (row_user, 'saved_week', 'refund_due', false, total,
                case when cur ~ '^[a-z]{3}$' then cur else 'usd' end, coalesce(live, false),
                coalesce(meta_start, current_date), coalesce(meta_start, current_date) + 6,
                coalesce(meta_start, current_date) - (extract(day from coalesce(meta_start, current_date))::integer - 1),
                sid, intent, new_reason, now())
        on conflict do nothing
        returning id into row_id;
        if row_id is null then
            -- Another request made it first.
            select x2.id into row_id from public.payments x2 where x2.checkout_session = sid;
            return public.saved_week_answer(row_id, 'refund_due', null);
        end if;
        return public.saved_week_answer(row_id, 'refund_due', null);
    end if;

    if not paid_now then
        return public.saved_week_answer(row_id, 'wait', null);
    end if;
    perform 1 from public.profiles p where p.id = row_user for update;
    select x2.* into x from public.payments x2 where x2.id = row_id for update;

    if x.status = 'refund_due' then
        return public.saved_week_answer(x.id, 'refund_due', null);
    elsif x.status in ('paid', 'refunded', 'disputed') then
        return public.saved_week_answer(x.id, 'already', null);
    end if;

    why := case when x.user_id is not null and client is distinct from x.user_id then 'mismatch'
                when client is distinct from meta_user then 'mismatch'
                when meta_start is distinct from x.starts_on then 'mismatch'
                when p_session ->> 'mode' is distinct from 'payment' then 'mismatch'
                when live is distinct from x.livemode then 'mismatch'
                when cur is distinct from x.currency then 'mismatch'
                when total is distinct from x.amount_cents then 'mismatch'
                when x.user_id is null then 'account_deleted'
           end;

    -- A refund or a dispute Stripe sent before this payment was settled,
    -- whatever else is wrong with it. A refund in full or a dispute is
    -- applied instead of granting or refunding; a partial refund is recorded
    -- and the payment goes on. amount_refunded is Stripe's running total, so
    -- the largest counts; a refund logged without one counts as in full.
    charged := case when total > 0 then total else x.amount_cents end;
    select max(case when e.type = 'charge.refunded' then coalesce(e.amount_refunded, charged) end),
           bool_or(e.type = 'charge.dispute.created'),
           (array_agg(e.object_id order by e.received_at) filter (where e.type = 'charge.dispute.created'))[1]
      into early_refund, early_dispute, dispute_obj
      from public.stripe_events e
     where e.payment_intent = intent and e.type in ('charge.refunded', 'charge.dispute.created');
    if early_refund >= charged or early_dispute then
        update public.payments x2
           set payment_intent = intent, paid_at = coalesce(x2.paid_at, now()), hold_until = null,
               checkout_session = coalesce(x2.checkout_session, sid), amount_cents = charged,
               currency = case when cur ~ '^[a-z]{3}$' then cur else x2.currency end,
               refunded_cents = greatest(x2.refunded_cents, coalesce(early_refund, 0))
         where x2.id = x.id;
        if early_refund >= charged then
            applied := public.payments_record_refund(jsonb_build_object(
                'payment_intent', intent, 'amount', charged, 'amount_refunded', early_refund), null);
        else
            applied := public.payments_record_dispute(jsonb_build_object(
                'id', dispute_obj, 'payment_intent', intent, 'amount', charged, 'reason', 'unknown'));
        end if;
        return public.saved_week_answer(x.id, coalesce(applied ->> 'outcome', 'already'), null);
    end if;
    if early_refund > 0 then
        update public.payments x2 set refunded_cents = greatest(x2.refunded_cents, early_refund) where x2.id = x.id;
    end if;

    if why is null then
        if exists (select 1 from public.payments x2
                    where x2.user_id = x.user_id and x2.product = 'saved_week' and x2.uses_month
                      and x2.month = x.month and x2.id <> x.id and x2.status <> 'pending') then
            why := 'month_used';
        elsif public.saved_week_taken(x.user_id, x.starts_on, x.ends_on) is not null then
            why := 'overlap';
        end if;
    end if;

    if why is not null then
        update public.payments x2
           set status = 'refund_due', uses_month = false, reason = why, payment_intent = intent,
               paid_at = coalesce(x2.paid_at, now()), hold_until = null,
               checkout_session = coalesce(x2.checkout_session, sid),
               amount_cents = case when total > 0 then total else x2.amount_cents end,
               currency = case when cur ~ '^[a-z]{3}$' then cur else x2.currency end
         where x2.id = x.id;
        return public.saved_week_answer(x.id, 'refund_due', null);
    end if;

    for hold in
        select x2.id, x2.checkout_session from public.payments x2
         where x2.user_id = x.user_id and x2.status = 'pending' and x2.id <> x.id
           and (x2.month = x.month or (x2.starts_on <= x.ends_on and x.starts_on <= x2.ends_on))
           for update
    loop
        update public.payments x2
           set status = 'expired', uses_month = false, reason = 'superseded', closed_at = now(), hold_until = null
         where x2.id = hold.id;
        if hold.checkout_session is not null then expire := expire || hold.checkout_session; end if;
    end loop;

    update public.payments x2
       set status = 'paid', uses_month = true, payment_intent = intent, paid_at = now(), hold_until = null,
           checkout_session = coalesce(x2.checkout_session, sid), reason = null
     where x2.id = x.id;
    insert into public.shop_purchases (user_id, item, cost, bought_on, starts_on, days, payment_id)
    values (x.user_id, 'holiday', 0, public.member_today(x.user_id), x.starts_on, 7, x.id)
    on conflict (payment_id) where payment_id is not null do nothing;
    return public.saved_week_answer(x.id, 'granted', expire);
end;
$$;

-- Stripe's page for a hold expired: {outcome: 'expired', payment_id}, or
-- {outcome: 'ignored'} when there was no hold waiting on it.
create or replace function public.saved_week_expired(p_session jsonb)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    meta jsonb := case when jsonb_typeof(p_session -> 'metadata') = 'object' then p_session -> 'metadata' else '{}'::jsonb end;
    sid text := p_session ->> 'id';
    meta_id bigint;
    row_id bigint;
    row_user uuid;
    st text;
begin
    if meta ->> 'product' is distinct from 'saved_week' or sid is null then
        return jsonb_build_object('outcome', 'ignored');
    end if;
    begin meta_id := (meta ->> 'payment_id')::bigint; exception when others then meta_id := null; end;
    select x.id, x.user_id into row_id, row_user from public.payments x where x.checkout_session = sid;
    if not found then
        select x.id, x.user_id into row_id, row_user from public.payments x
         where x.id = meta_id and x.checkout_session is null and x.product = 'saved_week';
    end if;
    if row_id is null then return jsonb_build_object('outcome', 'ignored'); end if;
    perform 1 from public.profiles p where p.id = row_user for update;
    select x.status into st from public.payments x where x.id = row_id for update;
    if st <> 'pending' then
        return jsonb_build_object('outcome', 'ignored', 'payment_id', row_id, 'status', st);
    end if;
    update public.payments x
       set status = 'expired', uses_month = false, reason = 'expired', closed_at = now(), hold_until = null
     where x.id = row_id;
    return jsonb_build_object('outcome', 'expired', 'payment_id', row_id);
end;
$$;

-- May this paid week be cancelled for a full refund? Answers {ok: true,
-- payment_intent, amount_cents}, or {ok: false, code}: not_found (not the
-- member's), not_paid, started (on or before the member's today, never
-- earlier than the earliest date anywhere on Earth), wrong_mode (paid in the
-- other Stripe mode than the key the function holds), busy (a cancel of this
-- week was let through in the last read_every_seconds: one refund request at
-- a time). Writes only cancel_asked_at, when it lets a cancel through.
create or replace function public.saved_week_cancel_check(p_user uuid, p_payment bigint, p_today date, p_livemode boolean)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    x record;
begin
    perform 1 from public.profiles p where p.id = p_user for update;
    select x2.status, x2.starts_on, x2.livemode, x2.payment_intent, x2.amount_cents, x2.cancel_asked_at into x
      from public.payments x2
     where x2.id = p_payment and x2.user_id = p_user and x2.product = 'saved_week'
       for update;
    if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
    if x.status <> 'paid' then return jsonb_build_object('ok', false, 'code', 'not_paid'); end if;
    if x.starts_on <= greatest(public.caller_today(p_user, p_today), public.earliest_today()) then
        return jsonb_build_object('ok', false, 'code', 'started');
    end if;
    if x.livemode is distinct from p_livemode then
        return jsonb_build_object('ok', false, 'code', 'wrong_mode');
    end if;
    if x.cancel_asked_at >= now() - make_interval(secs => (public.saved_week_rules() ->> 'read_every_seconds')::integer) then
        return jsonb_build_object('ok', false, 'code', 'busy');
    end if;
    update public.payments x2 set cancel_asked_at = now() where x2.id = p_payment;
    return jsonb_build_object('ok', true, 'payment_intent', x.payment_intent, 'amount_cents', x.amount_cents);
end;
$$;

-- The day a refund or a dispute made at p_at (null: now) counts on for a
-- member: their own date then, but never later than UTC's. A clock set ahead
-- in my_streak cannot make a week look started; one set behind only ends
-- the member's own week, and nothing on a day is charged before it is over.
create or replace function public.payment_event_day(p_user uuid, p_at timestamptz)
returns date
language sql
stable
security definer set search_path = ''
as $$
    select least(((coalesce(p_at, now()) at time zone 'utc') + make_interval(mins => coalesce(
                     (select p.utc_offset_minutes from public.profiles p where p.id = p_user), 0)::integer))::date,
                 (coalesce(p_at, now()) at time zone 'utc')::date);
$$;

revoke execute on function public.payment_event_day(uuid, timestamptz) from public, anon, authenticated;

-- A refund of a payment ({payment_intent, amount, amount_refunded,
-- refunded_at}, Stripe's charge, and when Stripe made the refund in epoch
-- seconds when the caller knows it): ours when cancelled or owed, or one made
-- in Stripe's Dashboard. In full, the row is refunded; the week ends with it
-- when it was cancelled, had not started when the refund was made, or was
-- never granted, and only then is its month free again (a week that started
-- is never taken back). Partial refunds are only recorded. A refund of a
-- payment not settled yet leaves its amount on the logged event for
-- saved_week_settle(). Outcomes: refunded, partial, already, unknown_payment.
create or replace function public.payments_record_refund(p_charge jsonb, p_reason text default null)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    intent text := p_charge ->> 'payment_intent';
    refunded integer;
    made_at timestamptz;
    row_id bigint;
    row_user uuid;
    x record;
    cover_id bigint;
    ends boolean;
begin
    if intent is not null then
        perform pg_advisory_xact_lock(hashtextextended('payment:' || intent, 0));
    end if;
    begin refunded := greatest(coalesce((p_charge ->> 'amount_refunded')::integer, 0), 0);
    exception when others then refunded := 0;
    end;
    begin made_at := to_timestamp((p_charge ->> 'refunded_at')::double precision);
    exception when others then made_at := null;
    end;
    select x2.id, x2.user_id into row_id, row_user from public.payments x2 where x2.payment_intent = intent;
    if row_id is null then
        if refunded > 0 then
            update public.stripe_events e set amount_refunded = greatest(coalesce(e.amount_refunded, 0), refunded)
             where e.payment_intent = intent and e.type = 'charge.refunded';
        end if;
        return jsonb_build_object('outcome', 'unknown_payment');
    end if;
    perform 1 from public.profiles p where p.id = row_user for update;
    select x2.* into x from public.payments x2 where x2.id = row_id for update;
    if x.status = 'refunded' then
        return jsonb_build_object('outcome', 'already', 'payment_id', x.id, 'status', x.status);
    end if;
    if refunded < x.amount_cents then
        update public.payments x2 set refunded_cents = greatest(x2.refunded_cents, refunded) where x2.id = x.id;
        return jsonb_build_object('outcome', 'partial', 'payment_id', x.id, 'status', x.status);
    end if;

    -- A refund time that cannot be this payment's (before its checkout, or
    -- ahead of now) is not believed.
    if made_at is null or made_at < x.created_at or made_at > now() then
        made_at := now();
    end if;
    select sp.id into cover_id from public.shop_purchases sp
     where sp.payment_id = x.id and sp.cancelled_at is null
       for update;
    ends := coalesce(p_reason = 'cancelled', false) or cover_id is null
            or x.starts_on > public.payment_event_day(x.user_id, made_at);
    if ends and cover_id is not null then
        update public.shop_purchases sp set cancelled_at = now() where sp.id = cover_id;
    end if;
    update public.payments x2
       set status = 'refunded', refunded_cents = greatest(x2.refunded_cents, refunded), closed_at = now(),
           hold_until = null,
           reason = case when x.status = 'refund_due' then x.reason
                         else left(coalesce(nullif(btrim(p_reason), ''), 'dashboard'), 40) end,
           uses_month = case when ends then false else x2.uses_month end
     where x2.id = x.id;
    return jsonb_build_object('outcome', 'refunded', 'payment_id', x.id, 'status', 'refunded', 'week_ended', ends);
end;
$$;

-- The bank took a payment back ({id, payment_intent, amount, reason}, Stripe's
-- dispute): the row is disputed and the member cannot buy until an admin
-- clears it; a week that has not started (payment_event_day) ends, its
-- month stays used. An unknown payment stays logged in stripe_events with its
-- intent, and saved_week_settle() applies it when the payment arrives.
-- Outcomes: disputed, already, unknown_payment.
create or replace function public.payments_record_dispute(p_dispute jsonb)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
    intent text := p_dispute ->> 'payment_intent';
    dispute text := p_dispute ->> 'id';
    row_id bigint;
    row_user uuid;
    x record;
begin
    if intent is not null then
        perform pg_advisory_xact_lock(hashtextextended('payment:' || intent, 0));
    end if;
    select x2.id, x2.user_id into row_id, row_user from public.payments x2 where x2.payment_intent = intent;
    if row_id is null then return jsonb_build_object('outcome', 'unknown_payment'); end if;
    perform 1 from public.profiles p where p.id = row_user for update;
    select x2.* into x from public.payments x2 where x2.id = row_id for update;
    if x.status = 'disputed' and x.dispute_id is not distinct from dispute then
        return jsonb_build_object('outcome', 'already', 'payment_id', x.id, 'status', x.status);
    end if;
    if x.starts_on > public.payment_event_day(x.user_id, null) then
        update public.shop_purchases sp set cancelled_at = now()
         where sp.payment_id = x.id and sp.cancelled_at is null;
    end if;
    update public.payments x2
       set status = 'disputed', dispute_id = dispute, closed_at = now(), hold_until = null,
           reason = left('disputed:' || coalesce(nullif(btrim(p_dispute ->> 'reason'), ''), 'unknown'), 60)
     where x2.id = x.id;
    return jsonb_build_object('outcome', 'disputed', 'payment_id', x.id, 'status', 'disputed');
end;
$$;

-- An event from Stripe arrived: logged, or its attempts counted. True when it
-- was handled already (the webhook answers 200 at once).
create or replace function public.stripe_event_seen(p_id text, p_type text, p_livemode boolean, p_object text,
                                                    p_payment_intent text)
returns boolean
language plpgsql
security definer set search_path = ''
as $$
declare
    seen boolean;
begin
    insert into public.stripe_events (id, type, livemode, object_id, payment_intent)
    values (p_id, p_type, p_livemode, p_object, p_payment_intent)
    on conflict (id) do update
        set attempts = public.stripe_events.attempts + 1,
            object_id = coalesce(public.stripe_events.object_id, excluded.object_id),
            payment_intent = coalesce(public.stripe_events.payment_intent, excluded.payment_intent)
    returning handled_at is not null into seen;
    return seen;
end;
$$;

-- Every side effect of an event succeeded.
create or replace function public.stripe_event_done(p_id text, p_outcome text)
returns void
language sql
security definer set search_path = ''
as $$
    update public.stripe_events set handled_at = now(), outcome = left(p_outcome, 40) where id = p_id;
$$;

-- The service functions: the edge functions only (service role), never a
-- member and never anon.
revoke execute on function public.saved_week_hold(uuid, date, date, boolean) from public, anon, authenticated;
revoke execute on function public.saved_week_attach(bigint, text, text, timestamptz) from public, anon, authenticated;
revoke execute on function public.saved_week_latest(uuid) from public, anon, authenticated;
revoke execute on function public.saved_week_release(uuid, bigint, text) from public, anon, authenticated;
revoke execute on function public.saved_week_settle(jsonb) from public, anon, authenticated;
revoke execute on function public.saved_week_expired(jsonb) from public, anon, authenticated;
revoke execute on function public.saved_week_cancel_check(uuid, bigint, date, boolean) from public, anon, authenticated;
revoke execute on function public.payments_record_refund(jsonb, text) from public, anon, authenticated;
revoke execute on function public.payments_record_dispute(jsonb) from public, anon, authenticated;
revoke execute on function public.stripe_event_seen(text, text, boolean, text, text) from public, anon, authenticated;
revoke execute on function public.stripe_event_done(text, text) from public, anon, authenticated;
grant execute on function public.saved_week_hold(uuid, date, date, boolean) to service_role;
grant execute on function public.saved_week_attach(bigint, text, text, timestamptz) to service_role;
grant execute on function public.saved_week_latest(uuid) to service_role;
grant execute on function public.saved_week_release(uuid, bigint, text) to service_role;
grant execute on function public.saved_week_settle(jsonb) to service_role;
grant execute on function public.saved_week_expired(jsonb) to service_role;
grant execute on function public.saved_week_cancel_check(uuid, bigint, date, boolean) to service_role;
grant execute on function public.payments_record_refund(jsonb, text) to service_role;
grant execute on function public.payments_record_dispute(jsonb) to service_role;
grant execute on function public.stripe_event_seen(text, text, boolean, text, text) to service_role;
grant execute on function public.stripe_event_done(text, text) to service_role;

-- Dates are the server's in UTC whatever time zone a request asks for
-- (PostgREST sets one from a "Prefer: timezone" header): these read the
-- server's date for a member. schema.sql, streaks-migration.sql and
-- ranked-migration.sql now make them pinned; this covers a database they
-- made before.
alter function public.guard_calendar_log() set timezone = 'UTC';
alter function public.guard_calendar_reschedule() set timezone = 'UTC';
alter function public.record_training_layout(uuid) set timezone = 'UTC';
alter function public.caller_today(uuid, date) set timezone = 'UTC';
alter function public.ranked_settle(uuid, date) set timezone = 'UTC';
alter function public.ranked_settle_top(integer, integer, integer) set timezone = 'UTC';

-- End of saved week (also in ranked-part2-migration.sql)

-- ==========================================================================
-- Orange design: linked accounts, "show my year", month counts, rank
-- divisions, and the routine kept private
-- ==========================================================================
-- The same text as supabase/orange-migration.sql (without its begin/commit),
-- the last section here so its streak_for, public_profile, friend_feed,
-- friend_streaks, streak_badges and friends_trained_today are the ones that
-- stay.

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


notify pgrst, 'reload schema';
