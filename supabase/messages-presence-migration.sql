alter table public.messages
    add column if not exists delivered_at timestamptz not null default now(),
    add column if not exists read_at timestamptz;

create index if not exists messages_unread_idx
    on public.messages (recipient_id, sender_id)
    where read_at is null;

create table if not exists public.user_presence (
    user_id uuid primary key references auth.users (id) on delete cascade,
    last_active_at timestamptz not null default now(),
    typing_to uuid references auth.users (id) on delete cascade,
    typing_at timestamptz
);

alter table public.user_presence enable row level security;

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

create or replace function public.send_message(p_username text, p_body text)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    them uuid;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if nullif(btrim(coalesce(p_body, '')), '') is null then return; end if;

    select p.id into them
    from public.profiles p
    where lower(p.username) = lower(btrim(btrim(p_username), '@'));
    if them is null then raise exception 'No one goes by that name'; end if;
    if not public.are_friends(me, them) then raise exception 'You can only message friends'; end if;

    update public.messages as m set read_at = coalesce(m.read_at, now())
    where m.sender_id = them and m.recipient_id = me and m.read_at is null;

    insert into public.messages (sender_id, recipient_id, body)
    values (me, them, btrim(p_body));
end;
$$;

revoke execute on function public.send_message(text, text) from public, anon;
grant execute on function public.send_message(text, text) to authenticated;

drop function if exists public.conversation(text, integer);
create function public.conversation(p_username text, p_limit integer default 100)
returns table (
    id bigint,
    mine boolean,
    body text,
    created_at timestamptz,
    delivered_at timestamptz,
    read_at timestamptz
)
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    them uuid;
begin
    if me is null then raise exception 'You must be logged in'; end if;

    select p.id into them
    from public.profiles p
    where lower(p.username) = lower(btrim(btrim(p_username), '@'));
    if them is null or not public.are_friends(me, them) then return; end if;

    update public.messages as m set read_at = now()
    where m.recipient_id = me and m.sender_id = them and m.read_at is null;

    -- Newest N, handed back oldest-first so the chat reads top to bottom.
    return query
    select t.id, t.mine, t.body, t.created_at, t.delivered_at, t.read_at
    from (
        select m.id, m.sender_id = me as mine, m.body, m.created_at, m.delivered_at, m.read_at
        from public.messages m
        where (m.sender_id = me and m.recipient_id = them)
           or (m.sender_id = them and m.recipient_id = me)
        order by m.created_at desc, m.id desc
        limit greatest(1, least(p_limit, 300))
    ) t
    order by t.created_at, t.id;
end;
$$;

revoke execute on function public.conversation(text, integer) from public, anon;
grant execute on function public.conversation(text, integer) to authenticated;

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
        select p.id into them
        from public.profiles p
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

notify pgrst, 'reload schema';
