create table if not exists public.post_replies (
    id bigint generated always as identity primary key,
    post_id bigint not null references public.posts (id) on delete cascade,
    user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    body text not null check (char_length(btrim(body)) between 1 and 500),
    created_at timestamptz not null default now()
);

create index if not exists post_replies_post_idx
    on public.post_replies (post_id, created_at);

alter table public.post_replies enable row level security;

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

    insert into public.post_replies (post_id, user_id, body)
    values (p_post_id, me, reply_body);
end;
$$;

revoke execute on function public.create_post_reply(bigint, text) from public, anon;
grant execute on function public.create_post_reply(bigint, text) to authenticated;

create or replace function public.post_replies(p_post_id bigint)
returns table (
    user_id uuid,
    username text,
    name text,
    avatar_url text,
    body text,
    created_at timestamptz,
    mine boolean
)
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

notify pgrst, 'reload schema';
