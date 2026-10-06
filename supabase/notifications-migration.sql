create or replace function public.my_notifications()
returns table (
    notification_type text,
    actor_username text,
    actor_name text,
    created_at timestamptz,
    post_id bigint
)
language sql
stable
security definer set search_path = ''
as $$
    with notifications as (
        select 'like'::text as notification_type, actor.username as actor_username,
               actor.name as actor_name, l.created_at, p.id as post_id
        from public.post_likes l
        join public.posts p on p.id = l.post_id
        join public.profiles actor on actor.id = l.user_id
        where p.user_id = auth.uid()
          and l.user_id <> auth.uid()
          and nullif(btrim(actor.username), '') is not null

        union all

        select 'reply'::text, actor.username, actor.name, r.created_at, p.id
        from public.post_replies r
        join public.posts p on p.id = r.post_id
        join public.profiles actor on actor.id = r.user_id
        where p.user_id = auth.uid()
          and r.user_id <> auth.uid()
          and nullif(btrim(actor.username), '') is not null

        union all

        select 'message'::text, actor.username, actor.name, m.created_at, null::bigint
        from public.messages m
        join public.profiles actor on actor.id = m.sender_id
        where m.recipient_id = auth.uid()
          and nullif(btrim(actor.username), '') is not null

        union all

        select 'friend_request'::text, actor.username, actor.name, f.created_at, null::bigint
        from public.friendships f
        join public.profiles actor on actor.id = f.requester_id
        where f.addressee_id = auth.uid()
          and f.status = 'pending'
          and nullif(btrim(actor.username), '') is not null
    )
    select n.notification_type, n.actor_username, n.actor_name, n.created_at, n.post_id
    from notifications n
    where auth.uid() is not null
    order by n.created_at desc, n.notification_type, n.actor_username
    limit 10;
$$;

revoke execute on function public.my_notifications() from public, anon;
grant execute on function public.my_notifications() to authenticated;

notify pgrst, 'reload schema';
