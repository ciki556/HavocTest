-- Copying a friend's workout plan (profile.html, "Copy <name>'s plan").
-- Plans are private to their owner (RLS), so a friend reaches one only
-- through these two, and only while you are friends:
--   friend_has_workout_plan  whether there is a plan to copy (the button);
--   friend_workout_plan      what lays out its exercises: the days, goal and
--                            gender, the questionnaire answers that choose the
--                            exercises (never their name, age, weight or
--                            height), and their saved swaps and exercise edits.
-- The page saves the copy as the copier's own hand-picked plan, through the
-- usual insert policy, so copying still needs Premium. Also in schema.sql.

create or replace function public.friend_has_workout_plan(p_username text)
returns boolean
language plpgsql
stable
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    target_id uuid;
begin
    if me is null then return false; end if;
    select p.id into target_id from public.profiles p
     where lower(p.username) = lower(btrim(btrim(coalesce(p_username, '')), '@'));
    if target_id is null or target_id = me or not public.are_friends(me, target_id) then
        return false;
    end if;
    return exists (select 1 from public.workout_plans w where w.user_id = target_id);
end;
$$;

revoke execute on function public.friend_has_workout_plan(text) from public, anon;
grant execute on function public.friend_has_workout_plan(text) to authenticated;

create or replace function public.friend_workout_plan(p_username text)
returns jsonb
language plpgsql
stable
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    target_id uuid;
    result jsonb;
begin
    if me is null then raise exception 'You must be logged in'; end if;
    select p.id into target_id from public.profiles p
     where lower(p.username) = lower(btrim(btrim(coalesce(p_username, '')), '@'));
    if target_id is null or target_id = me or not public.are_friends(me, target_id) then
        return null;
    end if;

    select jsonb_build_object(
        'days', w.days,
        'goal', w.goal,
        'gender', w.gender,
        -- Only the answers that choose the exercises.
        'answers', case when w.answers is null then null else
            (select coalesce(jsonb_object_agg(a.key, a.value), '{}'::jsonb)
               from jsonb_each(w.answers) a
              where a.key in ('kind', 'goal', 'days', 'sessionMinutes', 'experience', 'equipment',
                              'injuries', 'priorities', 'recovery', 'cardio', 'gender', 'custom'))
        end,
        'exercise_swaps', w.exercise_swaps,
        'exercise_edits', w.exercise_edits)
      into result
      from public.workout_plans w
     where w.user_id = target_id;

    return result;
end;
$$;

revoke execute on function public.friend_workout_plan(text) from public, anon;
grant execute on function public.friend_workout_plan(text) to authenticated;
