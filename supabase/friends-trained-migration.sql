-- "3 friends trained today" at the top of Home (home.js). Friends already see
-- each other's week on their profiles (public_profile), so this tells you
-- nothing new about anyone: only which of your friends have a workout logged
-- for today, with the name and photo the friends row shows. "Today" is the
-- page's date, like friend_streaks. Also in schema.sql.

create or replace function public.friends_trained_today(p_today date default null)
returns table (username text, name text, avatar_url text)
language sql
stable
security definer set search_path = ''
as $$
    select p.username, p.name, p.avatar_url
      from public.friendships f
      join public.profiles p
        on p.id = case when f.requester_id = auth.uid() then f.addressee_id else f.requester_id end
     where auth.uid() is not null
       and f.status = 'accepted'
       and (f.requester_id = auth.uid() or f.addressee_id = auth.uid())
       and p.username is not null
       and exists (select 1 from public.calendar_logs c
                    where c.user_id = p.id and c.workout_done
                      and c.log_date = coalesce(p_today, current_date))
     order by lower(coalesce(nullif(btrim(p.name), ''), p.username));
$$;

revoke execute on function public.friends_trained_today(date) from public, anon;
grant execute on function public.friends_trained_today(date) to authenticated;
