-- Durable bicep reactions on chat messages. Run once in the Supabase SQL editor.

create table if not exists public.message_reactions (
    message_id bigint not null references public.messages (id) on delete cascade,
    user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (message_id, user_id)
);

alter table public.message_reactions enable row level security;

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
    reaction_count integer,
    reacted_by_me boolean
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

    return query
    select t.id, t.mine, t.body, t.created_at, t.delivered_at, t.read_at,
        (select count(*)::integer from public.message_reactions r where r.message_id = t.id),
        exists (select 1 from public.message_reactions r where r.message_id = t.id and r.user_id = me)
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

notify pgrst, 'reload schema';
