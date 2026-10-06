-- Like and reply counts (and the report flag) on the feed.
--
-- post-likes-migration.sql and post-replies-migration.sql create the tables
-- and the like/reply functions, but the feed itself only learns to count
-- them here. Without this, every post shows 0 likes and 0 replies after a
-- reload. Run this after those two; schema.sql already contains all of it.

create table if not exists public.post_reports (
    id bigint generated always as identity primary key,
    post_id bigint not null references public.posts (id) on delete cascade,
    reporter_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    reason text not null default 'Other' check (char_length(reason) <= 200),
    created_at timestamptz not null default now(),
    unique (post_id, reporter_id)
);

alter table public.post_reports enable row level security;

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

-- The return type changes, so the old function has to go first.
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

notify pgrst, 'reload schema';
