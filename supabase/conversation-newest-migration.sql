-- Chat threads: show the newest messages, not the oldest.
--
-- conversation() used to return the first 200 messages ever sent, so once a
-- thread passed 200, new messages (even ones you just sent) never showed up.
-- It now returns the newest 200, still oldest-first. Run once in the Supabase
-- SQL editor; schema.sql and messages-presence-migration.sql already have it.

create or replace function public.conversation(p_username text, p_limit integer default 100)
returns table (id bigint, mine boolean, body text, created_at timestamptz, delivered_at timestamptz, read_at timestamptz)
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    them uuid;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    -- `p.` matters: the function's own `id` output column would otherwise make this ambiguous.
    select p.id into them from public.profiles p where lower(p.username) = lower(btrim(btrim(p_username), '@'));
    if them is null or not public.are_friends(me, them) then return; end if;

    -- Opening the thread marks their side as read.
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

notify pgrst, 'reload schema';
