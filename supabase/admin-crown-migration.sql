-- Streak marks as pictures, and the admin crown.
--
-- The flame beside a name is drawn by streak.js from streak-*.png; admins
-- wear the black crown whatever their streak, so the badge query now says
-- who is an admin. Its row shape changed (a third column), hence the drop.
-- Run once in the Supabase SQL editor; schema.sql has the same. Safe to run
-- again.

drop function if exists public.streak_badges(text[], date);
create function public.streak_badges(p_usernames text[], p_today date default null)
returns table (username text, current integer, admin boolean)
language sql
stable
security definer set search_path = ''
as $$
    select p.username, (public.streak_for(p.id, p_today) ->> 'current')::integer, p.is_admin
      from public.profiles p
     where auth.uid() is not null
       and p.username is not null
       and lower(p.username) in (select lower(u) from unnest(p_usernames[1:60]) u);
$$;

revoke execute on function public.streak_badges(text[], date) from public, anon;
grant execute on function public.streak_badges(text[], date) to authenticated;

notify pgrst, 'reload schema';
