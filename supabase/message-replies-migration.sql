-- Reply-to references for chat messages. Run after the existing messaging migrations.

alter table public.messages
    add column if not exists reply_to_id bigint
    references public.messages (id) on delete set null;

create index if not exists messages_reply_to_idx on public.messages (reply_to_id);

drop function if exists public.send_message(text, text);
drop function if exists public.send_message(text, text, bigint);
create function public.send_message(
    p_username text,
    p_body text,
    p_reply_to_id bigint default null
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

    select p.id into them
    from public.profiles p
    where lower(p.username) = lower(btrim(btrim(p_username), '@'));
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

    update public.messages as m set read_at = coalesce(m.read_at, now())
    where m.sender_id = them and m.recipient_id = me and m.read_at is null;

    insert into public.messages (sender_id, recipient_id, body, reply_to_id)
    values (me, them, btrim(p_body), p_reply_to_id);
end;
$$;

revoke execute on function public.send_message(text, text, bigint) from public, anon;
grant execute on function public.send_message(text, text, bigint) to authenticated;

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
        t.reply_to_id, quoted.body, quoted.sender_id = me,
        (select count(*)::integer from public.message_reactions r where r.message_id = t.id),
        exists (select 1 from public.message_reactions r where r.message_id = t.id and r.user_id = me)
    from (
        select m.id, m.sender_id = me as mine, m.body, m.created_at, m.delivered_at,
            m.read_at, m.reply_to_id
        from public.messages m
        where (m.sender_id = me and m.recipient_id = them)
           or (m.sender_id = them and m.recipient_id = me)
        order by m.created_at desc, m.id desc
        limit greatest(1, least(p_limit, 300))
    ) t
    left join public.messages quoted on quoted.id = t.reply_to_id
    order by t.created_at, t.id;
end;
$$;

revoke execute on function public.conversation(text, integer) from public, anon;
grant execute on function public.conversation(text, integer) to authenticated;

notify pgrst, 'reload schema';
