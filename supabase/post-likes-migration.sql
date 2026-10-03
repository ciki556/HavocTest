create table if not exists public.post_likes (
    post_id bigint not null references public.posts (id) on delete cascade,
    user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (post_id, user_id)
);

alter table public.post_likes enable row level security;

create or replace function public.toggle_post_like(p_post_id bigint)
returns boolean
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    removed boolean;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if not exists (select 1 from public.posts p where p.id = p_post_id) then
        raise exception 'Post not found';
    end if;

    delete from public.post_likes
    where post_id = p_post_id and user_id = me
    returning true into removed;
    if coalesce(removed, false) then return false; end if;

    insert into public.post_likes (post_id, user_id)
    values (p_post_id, me)
    on conflict (post_id, user_id) do nothing;
    return true;
end;
$$;

revoke execute on function public.toggle_post_like(bigint) from public, anon;
grant execute on function public.toggle_post_like(bigint) to authenticated;

notify pgrst, 'reload schema';