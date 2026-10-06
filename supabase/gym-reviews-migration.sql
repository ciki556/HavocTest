alter table public.gym_ratings
    add column if not exists updated_at timestamptz not null default now();

create table if not exists public.gym_reviews (
    id bigint generated always as identity primary key,
    gym_osm_id text not null,
    gym_name text not null,
    lat numeric not null check (lat between -90 and 90),
    lon numeric not null check (lon between -180 and 180),
    address text,
    user_id uuid not null references auth.users (id) on delete cascade,
    rating smallint not null check (rating between 1 and 5),
    body text not null check (char_length(btrim(body)) between 1 and 2000),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (gym_osm_id, user_id)
);

create index if not exists gym_reviews_gym_idx
    on public.gym_reviews (gym_osm_id, created_at desc);

create table if not exists public.gym_review_likes (
    review_id bigint not null references public.gym_reviews (id) on delete cascade,
    user_id uuid not null references auth.users (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (review_id, user_id)
);

create table if not exists public.gym_review_replies (
    id bigint generated always as identity primary key,
    review_id bigint not null references public.gym_reviews (id) on delete cascade,
    user_id uuid not null references auth.users (id) on delete cascade,
    body text not null check (char_length(btrim(body)) between 1 and 1000),
    created_at timestamptz not null default now()
);

create index if not exists gym_review_replies_review_idx
    on public.gym_review_replies (review_id, created_at);

alter table public.gym_reviews enable row level security;
alter table public.gym_review_likes enable row level security;
alter table public.gym_review_replies enable row level security;

create or replace function public.save_gym_review(
    p_gym_osm_id text,
    p_gym_name text,
    p_lat numeric,
    p_lon numeric,
    p_address text,
    p_rating smallint,
    p_body text
)
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    review_id bigint;
    review_body text := btrim(coalesce(p_body, ''));
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if nullif(btrim(p_gym_osm_id), '') is null then raise exception 'Gym identity is required'; end if;
    if nullif(btrim(p_gym_name), '') is null then raise exception 'Gym name is required'; end if;
    if p_rating not between 1 and 5 then raise exception 'Rating must be between 1 and 5'; end if;
    if char_length(review_body) not between 1 and 2000 then raise exception 'Reviews must be between 1 and 2000 characters'; end if;
    if p_lat not between -90 and 90 or p_lon not between -180 and 180 then raise exception 'Gym coordinates are invalid'; end if;

    insert into public.gym_reviews (gym_osm_id, gym_name, lat, lon, address, user_id, rating, body)
    values (p_gym_osm_id, btrim(p_gym_name), p_lat, p_lon, nullif(btrim(coalesce(p_address, '')), ''), me, p_rating, review_body)
    on conflict (gym_osm_id, user_id) do nothing
    returning id into review_id;

    if review_id is null then
        raise exception 'You have already reviewed this gym';
    end if;

    insert into public.gym_ratings (gym_osm_id, user_id, rating)
    values (p_gym_osm_id, me, p_rating)
    on conflict (gym_osm_id, user_id) do update
        set rating = excluded.rating, updated_at = now();

    return review_id;
end;
$$;

revoke execute on function public.save_gym_review(text, text, numeric, numeric, text, smallint, text) from public, anon;
grant execute on function public.save_gym_review(text, text, numeric, numeric, text, smallint, text) to authenticated;

create or replace function public.gym_reviews_for_gym(p_gym_osm_id text)
returns table (
    id bigint,
    gym_osm_id text,
    gym_name text,
    lat numeric,
    lon numeric,
    address text,
    username text,
    name text,
    rating smallint,
    body text,
    created_at timestamptz,
    like_count integer,
    liked_by_me boolean,
    reply_count integer,
    mine boolean
)
language plpgsql
security definer set search_path = ''
as $$
begin
    if auth.uid() is null then raise exception 'You must be logged in'; end if;

    return query
    select r.id, r.gym_osm_id, r.gym_name, r.lat, r.lon, r.address,
           p.username, p.name, r.rating, r.body, r.created_at,
           (select count(*)::integer from public.gym_review_likes l where l.review_id = r.id),
           exists (select 1 from public.gym_review_likes l where l.review_id = r.id and l.user_id = auth.uid()),
           (select count(*)::integer from public.gym_review_replies reply where reply.review_id = r.id),
           r.user_id = auth.uid()
    from public.gym_reviews r
    join public.profiles p on p.id = r.user_id
    where r.gym_osm_id = p_gym_osm_id
    order by r.created_at desc
    limit 200;
end;
$$;

revoke execute on function public.gym_reviews_for_gym(text) from public, anon;
grant execute on function public.gym_reviews_for_gym(text) to authenticated;

create or replace function public.toggle_gym_review_like(p_review_id bigint)
returns boolean
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    removed boolean;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if not exists (select 1 from public.gym_reviews r where r.id = p_review_id) then raise exception 'Review not found'; end if;

    delete from public.gym_review_likes where review_id = p_review_id and user_id = me returning true into removed;
    if coalesce(removed, false) then return false; end if;

    insert into public.gym_review_likes (review_id, user_id) values (p_review_id, me)
    on conflict (review_id, user_id) do nothing;
    return true;
end;
$$;

revoke execute on function public.toggle_gym_review_like(bigint) from public, anon;
grant execute on function public.toggle_gym_review_like(bigint) to authenticated;

create or replace function public.add_gym_review_reply(p_review_id bigint, p_body text)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    reply_body text := btrim(coalesce(p_body, ''));
begin
    if me is null then raise exception 'You must be logged in'; end if;
    if char_length(reply_body) not between 1 and 1000 then raise exception 'Replies must be between 1 and 1000 characters'; end if;
    if not exists (select 1 from public.gym_reviews r where r.id = p_review_id) then raise exception 'Review not found'; end if;

    insert into public.gym_review_replies (review_id, user_id, body)
    values (p_review_id, me, reply_body);
end;
$$;

revoke execute on function public.add_gym_review_reply(bigint, text) from public, anon;
grant execute on function public.add_gym_review_reply(bigint, text) to authenticated;

create or replace function public.gym_review_replies(p_review_id bigint)
returns table (username text, name text, body text, created_at timestamptz, mine boolean)
language plpgsql
security definer set search_path = ''
as $$
begin
    if auth.uid() is null then raise exception 'You must be logged in'; end if;
    if not exists (select 1 from public.gym_reviews r where r.id = p_review_id) then raise exception 'Review not found'; end if;

    return query
    select p.username, p.name, reply.body, reply.created_at, reply.user_id = auth.uid()
    from public.gym_review_replies reply
    join public.profiles p on p.id = reply.user_id
    where reply.review_id = p_review_id
    order by reply.created_at
    limit 200;
end;
$$;

revoke execute on function public.gym_review_replies(bigint) from public, anon;
grant execute on function public.gym_review_replies(bigint) to authenticated;

notify pgrst, 'reload schema';
