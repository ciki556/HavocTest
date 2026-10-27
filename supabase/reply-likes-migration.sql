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
