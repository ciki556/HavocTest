alter table public.profiles add column if not exists gender text;
alter table public.profiles add column if not exists appearance jsonb;

alter table public.profiles drop constraint if exists profiles_gender_check;
alter table public.profiles add constraint profiles_gender_check
    check (gender in ('male', 'female'));

grant update (gender, appearance) on public.profiles to authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
    chosen_package text := upper(coalesce(new.raw_user_meta_data ->> 'package', 'FREE'));
    chosen_gender text := lower(coalesce(new.raw_user_meta_data ->> 'gender', ''));
    display_name text;
    wanted_username text;
    base_username text;
    suffix integer := 1;
begin
    if chosen_package not in ('FREE', 'PREMIUM') then
        chosen_package := 'FREE';
    end if;

    if chosen_gender not in ('male', 'female') then
        chosen_gender := null;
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
        insert into public.profiles (id, name, email, package, username, gender, appearance)
        values (
            new.id,
            display_name,
            new.email,
            chosen_package,
            wanted_username,
            chosen_gender,
            jsonb_build_object('accent', case when chosen_gender = 'female' then 'pink' else 'lime' end)
        )
        on conflict do nothing;
        exit when found;

        suffix := suffix + 1;
        wanted_username := left(base_username, greatest(1, 24 - length(suffix::text))) || suffix::text;
    end loop;
    return new;
end;
$$;
