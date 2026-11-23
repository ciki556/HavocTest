-- Referral tracking. Each user can create one code, codes can be used by
-- multiple people, and each person can redeem at most one code.
-- Needs ranked-migration.sql (ranked_is_placed).
-- Run it once. On a database that ran intro-trial-migration.sql, running it
-- again puts back older versions of upgrade_to_premium(),
-- claim_referral_premium_reward(), my_referral_reward_status() and
-- record_referral_reward_offer(): run intro-trial-migration.sql again after it.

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

-- Time-limited Premium access and the one-time 30-referral reward.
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

-- Existing referrers receive a fresh 14-day claim window when this feature is
-- deployed; future offers are timestamped when the 30th registration arrives.
insert into public.referral_premium_rewards (user_id, qualified_at, claim_deadline)
select rc.referrer_id, now(), now() + interval '14 days'
  from public.referral_codes rc
  join public.referral_redemptions rr on rr.code = rc.code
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

create or replace function public.upgrade_to_premium()
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
    if auth.uid() is null then raise exception 'You must be logged in to upgrade'; end if;
    update public.profiles
       set package = 'PREMIUM', premium_expires_at = null
     where id = auth.uid();
end;
$$;

revoke execute on function public.upgrade_to_premium() from public, anon;
grant execute on function public.upgrade_to_premium() to authenticated;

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

create or replace function public.admin_set_package(target_id uuid, new_package text)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
    wanted text := upper(trim(new_package));
begin
    if not public.is_admin() then raise exception 'Only admins can change a package'; end if;
    if wanted not in ('FREE', 'PREMIUM') then raise exception 'Package must be FREE or PREMIUM'; end if;

    update public.profiles
       set package = wanted, premium_expires_at = null
     where id = target_id;
    if not found then raise exception 'No such user'; end if;

    perform public.admin_log('set_package', target_id, jsonb_build_object('package', wanted));
end;
$$;

revoke execute on function public.admin_set_package(uuid, text) from public, anon;
grant execute on function public.admin_set_package(uuid, text) to authenticated;
