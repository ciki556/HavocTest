-- The profile rework: profile photos are back, friends can see your best
-- lifts if you let them, and someone else's profile shows only what your
-- relation to them allows.
--
-- Photos: members pick a photo, the page crops it to a square, shrinks it to
-- 512 x 512 and saves it as WebP or JPEG (which also drops the camera data,
-- location included), then uploads it to the public "avatars" bucket as
-- <user id>/<timestamp>.webp|.jpg and calls set_my_avatar(). Anyone can
-- report a photo; three reports from different saved members hide it until
-- an admin keeps or removes it (admin.html, "Photos").
--
-- Records: a member's best set for each lift (the heaviest weight, the most
-- reps at it), worked out from set_logs. Your own on dashboard.html
-- (my_records), and on your public profile for friends once you turn on
-- "Friends can see my records" (profiles.show_records, off by default).
--
-- public_profile() answers in a new shape (version 2) and cuts it by
-- relation: strangers get the name, face, level, trophies and streak
-- numbers; friends also get this week, the gym's name, personal bests and,
-- if shared, records. The package, body weight, the gym's address and the
-- streak history are no longer in it.
--
-- Run once in the SQL editor; safe to run twice. Needs schema.sql (profiles,
-- is_admin(), admin_log(), set_logs, streak_for(), member_today()) and the
-- intro accounts (auth.users.is_anonymous). schema.sql already has all of
-- this, so a database built from it does not need this file.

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
--    the note at the end.)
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

-- 10. Records sharing. Off by default; the switch on your own profile turns
--     it on. It only decides whether friends see your lifts: strangers never do.
alter table public.profiles add column if not exists show_records boolean not null default false;
grant update (show_records) on public.profiles to authenticated;

-- 11. Records: the best set of each lift, the same rule as workout.js
--     bestSet(): the heaviest weight, then the most reps at that weight.
--     achieved_on is the first day that exact set was done, sessions the
--     number of days the lift was logged with a weight, last_on the latest.
--     Bodyweight sets (no weight, or 0) are left out. Used by the two
--     functions below only, so nobody can call it with someone else's id.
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

-- 12. Looking at someone else's profile, cut by who you are to them.
--     Everyone signed in: name, face, handle, level, about line, trophies,
--     the streak numbers, and friends you have in common.
--     Friends (and you, looking at your own): also this week's days, the
--     gym's name (never its address), when you became friends, personal
--     bests and the gym rating count; their records only if they share them.
--     Never: body stats or weigh-ins, the package, email, the plan, the
--     streak history, savers or holidays.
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

-- After running: the old photo files are still in Storage -> avatars
-- (folders named after member ids, files called avatar.jpg / avatar.png and
-- so on). Supabase does not let SQL delete them; select and delete them on
-- the Storage page. To see which they are:
--   select name, created_at from storage.objects
--    where bucket_id = 'avatars' and name !~ '/[0-9]{13}\.(webp|jpg)$';
-- To let a blocked member add photos again:
--   update public.profiles set avatar_blocked = false where lower(username) = lower('<handle>');
