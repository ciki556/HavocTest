create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
    chosen_package text := upper(coalesce(new.raw_user_meta_data ->> 'package', 'FREE'));
    display_name text;
    wanted_username text;
    base_username text;
    suffix integer := 1;
begin
    if chosen_package not in ('FREE', 'PREMIUM') then
        chosen_package := 'FREE';
    end if;

    display_name := coalesce(
        nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
        nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
        'Unknown'
    );
    wanted_username := nullif(trim(coalesce(new.raw_user_meta_data ->> 'username', '')), '');
    if wanted_username !~ '^[A-Za-z0-9_]{3,30}$' then
        wanted_username := null;
    end if;

    base_username := left(regexp_replace(lower(display_name), '[^a-z0-9]', '', 'g'), 24);
    if char_length(base_username) < 3 then
        base_username := 'brotein';
    end if;

    if wanted_username is not null
        and exists (select 1 from public.profiles where lower(username) = lower(wanted_username))
    then
        wanted_username := null;
    end if;

    if wanted_username is null then
        wanted_username := base_username;
    end if;

    loop
        insert into public.profiles (id, name, email, package, username)
        values (new.id, display_name, new.email, chosen_package, wanted_username)
        on conflict do nothing;
        exit when found;

        suffix := suffix + 1;
        wanted_username := left(base_username, greatest(1, 24 - length(suffix::text))) || suffix::text;
    end loop;
    return new;
end;
$$;

do $$
declare
    person record;
    base text;
    candidate text;
    suffix integer;
begin
    for person in
        select p.id,
            coalesce(
                nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
                nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
                nullif(trim(p.name), ''),
                'Unknown'
            ) as display_name
        from public.profiles p
        left join auth.users u on u.id = p.id
        where p.username is null or trim(p.username) = ''
        order by p.created_at
    loop
        base := left(regexp_replace(lower(person.display_name), '[^a-z0-9]', '', 'g'), 24);
        if char_length(base) < 3 then
            base := 'brotein';
        end if;

        candidate := base;
        suffix := 1;
        while exists (select 1 from public.profiles where lower(username) = candidate) loop
            suffix := suffix + 1;
            candidate := left(base, greatest(1, 24 - length(suffix::text))) || suffix::text;
        end loop;

        update public.profiles set username = candidate where id = person.id and (username is null or trim(username) = '');
    end loop;
end $$;