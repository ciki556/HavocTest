create table if not exists public.chat_reports (
    id bigint generated always as identity primary key,
    reporter_id uuid not null references auth.users (id) on delete cascade,
    reported_user_id uuid not null references auth.users (id) on delete cascade,
    reason text not null check (reason in (
        'Harassment or bullying',
        'Impersonation',
        'Scam or fraud',
        'Spam',
        'Inappropriate content',
        'Threats or violence',
        'Other'
    )),
    details text not null default '' check (char_length(details) <= 1000),
    created_at timestamptz not null default now(),
    unique (reporter_id, reported_user_id)
);

alter table public.chat_reports enable row level security;
revoke all privileges on table public.chat_reports from public, anon, authenticated;

create or replace function public.report_chat(p_username text, p_reason text, p_details text default '')
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    target_user uuid;
    report_reason text := nullif(btrim(coalesce(p_reason, '')), '');
    report_details text := btrim(coalesce(p_details, ''));
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if report_reason is null or report_reason not in (
        'Harassment or bullying',
        'Impersonation',
        'Scam or fraud',
        'Spam',
        'Inappropriate content',
        'Threats or violence',
        'Other'
    ) then
        raise exception 'Choose a valid report reason';
    end if;
    if char_length(report_details) > 1000 then raise exception 'Report details must be 1000 characters or fewer'; end if;

    select p.id into target_user
    from public.profiles p
    where lower(p.username) = lower(btrim(btrim(coalesce(p_username, ''), '@')));
    if target_user is null then raise exception 'User not found'; end if;
    if target_user = me then raise exception 'You cannot report yourself'; end if;
    if not public.are_friends(me, target_user) and not exists (
        select 1 from public.messages m
        where (m.sender_id = me and m.recipient_id = target_user)
           or (m.sender_id = target_user and m.recipient_id = me)
    ) then
        raise exception 'You can only report someone you have a conversation with';
    end if;

    insert into public.chat_reports (reporter_id, reported_user_id, reason, details)
    values (me, target_user, report_reason, report_details)
    on conflict (reporter_id, reported_user_id) do nothing;
    return case when found then 'reported' else 'already_reported' end;
end;
$$;

revoke execute on function public.report_chat(text, text, text) from public, anon;
grant execute on function public.report_chat(text, text, text) to authenticated;

notify pgrst, 'reload schema';
