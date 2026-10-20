-- Expiring 9:16 progress stories and friend-only likes.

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

notify pgrst, 'reload schema';

-- Expired stories disappear immediately from the app. This scheduled Edge
-- Function also removes the image from Storage and then deletes the row.
-- Deploy with: supabase functions deploy expire-progress-stories --no-verify-jwt
-- First set the same random value in the deployed function:
--   supabase secrets set STORY_CLEANUP_SECRET=<random-secret>
-- Then schedule cleanup once per minute:
--
-- create extension if not exists pg_cron;
-- create extension if not exists pg_net;
-- select cron.schedule('expire-progress-stories', '* * * * *', $cron$
--     select net.http_post(
--         url := 'https://<project-ref>.supabase.co/functions/v1/expire-progress-stories',
--         headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', '<same-secret>'),
--         body := '{}'::jsonb
--     );
-- $cron$);
