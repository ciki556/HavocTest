-- The intro and the free trial: every new person answers the plan
-- questions, gets a Supabase anonymous account when they start the 7-day
-- free trial, and can save it with Google or an email later. This adds the
-- trial (two profile columns and start_premium_trial()), the plan chosen in
-- upgrade_to_premium(), new accounts always on FREE with the questionnaire
-- name for anonymous ones (handle_new_user() no longer trusts a package sent
-- at sign-up, and refuses a new account from Log in with Google), the profile email following a confirmed new address, and
-- the 30-referral reward counting only invitees with a saved login.
-- Everything here is also in schema.sql; run this on a database that
-- already has the rest. Safe to run twice.
--
-- Needs: profiles, has_premium() and the referral tables. In the dashboard
-- also switch on Authentication -> Sign In / Providers -> Allow anonymous
-- sign-ins and Allow manual linking.

-- Premium with an end date, which the trial is; here so this file runs on a
-- database that predates it.
alter table public.profiles add column if not exists premium_expires_at timestamptz;

-- The free trial: when it started (once per account) and the plan chosen for
-- after it. Changed only by start_premium_trial() and upgrade_to_premium();
-- they are not in the grant update lists below, so the browser cannot write them.
alter table public.profiles add column if not exists trial_started_at timestamptz;
alter table public.profiles add column if not exists premium_plan text;
alter table public.profiles drop constraint if exists profiles_premium_plan_check;
alter table public.profiles add constraint profiles_premium_plan_check
    check (premium_plan is null or premium_plan in ('monthly', 'yearly'));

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

-- The 30-referral Premium reward counts only invitees with a saved login.
-- An anonymous account (the intro's, until it is saved with Google or an
-- email) costs nothing to make, so thirty of them would otherwise be free
-- Premium for the account that shared the code.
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


notify pgrst, 'reload schema';
