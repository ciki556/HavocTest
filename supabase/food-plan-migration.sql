-- Food plans: the questions' answers, the stored weeks, and eaten meals.
--
-- food-plan.html asks a few questions (diet, allergies, foods never eaten,
-- cooking time, meals a day, leftovers) and builds each week from recipes.
-- This adds to food_plans:
--   answers     the questions' answers (null for plans made before them)
--   weeks       the meals of up to four weeks and who chose each, keyed by
--               the week's Monday
--   updated_at  when the plan last changed
-- plus an update policy for your own plan. Changing what a plan is built from
-- (the answers, the goal, the body numbers, the targets) needs Premium; the
-- weeks do not, so a member whose Premium has ended keeps getting new weeks.
-- Creating a plan stays Premium, as before.
--
-- Eaten meals go into calendar_logs.meals_done as slot keys ('breakfast',
-- 'lunch', 'dinner', 'snack'), and like workouts they can only be ticked off
-- on the day (today and yesterday in the member's time zone, which can be
-- two days back in UTC). That makes "Meal tracker" (7 days with eaten meals)
-- earnable. Ticks saved by the calendar's first version ('Breakfast',
-- 'Lunch', ...) are turned into slot keys. Ticking a meal leaves
-- calendar_logs.updated_at alone, so a friend's training day does not jump
-- back to the top of the feed.
--
-- Run once in the Supabase SQL editor (SQL Editor -> New query -> paste ->
-- Run) on a database that has the rest of schema.sql. schema.sql has the same
-- at the end, and guard_calendar_log() there and in streaks-migration.sql has
-- the same text (pinned to UTC, whatever time zone a request asks for). Safe
-- to run twice, in any order with streaks-migration.sql.
--
-- Needs: food_plans, calendar_logs (with xp_awarded), has_premium().

begin;

alter table public.food_plans add column if not exists answers jsonb;
alter table public.food_plans add column if not exists weeks jsonb;
alter table public.food_plans add column if not exists updated_at timestamptz not null default now();

alter table public.food_plans drop constraint if exists food_plans_answers_check;
alter table public.food_plans add constraint food_plans_answers_check
    check (answers is null or (jsonb_typeof(answers) = 'object' and octet_length(answers::text) < 4000));
alter table public.food_plans drop constraint if exists food_plans_weeks_check;
alter table public.food_plans add constraint food_plans_weeks_check
    check (weeks is null or (jsonb_typeof(weeks) = 'object' and octet_length(weeks::text) < 32000));

-- Members may change these columns on their own plan, nothing else (not
-- user_id, id, created_at or updated_at).
revoke update on public.food_plans from anon, authenticated;
grant update (name, gender, weight_kg, height_cm, age, days, goal, maintenance_calories,
    daily_target_calories, weekly_target_calories, protein_target_g, answers, weeks)
    on public.food_plans to authenticated;

drop policy if exists "Users update own food plan" on public.food_plans;
create policy "Users update own food plan"
    on public.food_plans for update
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

-- The Premium rule for updates, and updated_at. The check applies to the
-- browser's roles only, so a plan can still be fixed by hand in the dashboard.
create or replace function public.guard_food_plan()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if tg_op = 'UPDATE'
       and current_user in ('authenticated', 'anon')
       and (new.answers, new.goal, new.days, new.gender, new.weight_kg, new.height_cm, new.age, new.name,
            new.maintenance_calories, new.daily_target_calories, new.weekly_target_calories, new.protein_target_g)
           is distinct from
           (old.answers, old.goal, old.days, old.gender, old.weight_kg, old.height_cm, old.age, old.name,
            old.maintenance_calories, old.daily_target_calories, old.weekly_target_calories, old.protein_target_g)
       and not public.has_premium(auth.uid()) then
        raise exception 'Changing a food plan needs Premium' using errcode = '42501';
    end if;

    new.updated_at := now();
    return new;
end;
$$;

drop trigger if exists guard_food_plan on public.food_plans;
create trigger guard_food_plan
    before insert or update on public.food_plans
    for each row execute function public.guard_food_plan();

-- The rules that keep calendar_logs honest, now with eaten meals (the whole
-- function, as in schema.sql).
create or replace function public.guard_calendar_log()
returns trigger
language plpgsql
set search_path = ''
set timezone = 'UTC'
as $$
begin
    -- A done workout is taken back (unticked, or its day deleted) in the
    -- window a tick has and no later: Ranked's placement day and its skipped-
    -- day charges are worked out from the done days, so taking an old one
    -- back would move the placement and undo the charges since. A deleted
    -- account's rows go by cascade, run as the table's owner: not checked.
    if tg_op = 'DELETE' then
        if current_user in ('authenticated', 'anon') and old.workout_done
           and (old.log_date < current_date - 1 or old.log_date > current_date + 1) then
            raise exception 'A workout can only be unticked on the day';
        end if;
        return old;
    end if;

    if current_user in ('authenticated', 'anon') then
        if tg_op = 'INSERT' then
            new.xp_awarded := false;
        elsif new.xp_awarded is distinct from old.xp_awarded then
            raise exception 'XP is awarded by the server';
        elsif new.log_date <> old.log_date or new.user_id <> old.user_id then
            raise exception 'A logged day cannot be moved to another date';
        end if;

        -- Only a fresh tick is checked. The pages save with an upsert, which
        -- arrives here as an INSERT even when the day is already there, so a
        -- weigh-in on an old day that was done long ago must still go through.
        -- A weigh-in outside 20 to 400 kg can only be a typo.
        if new.weight_kg is not null and (new.weight_kg < 20 or new.weight_kg > 400) then
            raise exception 'Enter a weight between 20 and 400 kg';
        end if;

        if new.workout_done
           and (new.log_date < current_date - 1 or new.log_date > current_date + 1)
           and (case when tg_op = 'INSERT'
                     then not exists (select 1 from public.calendar_logs c
                                       where c.user_id = new.user_id and c.log_date = new.log_date and c.workout_done)
                     else not old.workout_done end) then
            raise exception 'A workout can only be ticked off on the day';
        end if;

        -- An untick arrives as an UPDATE, the pages' upsert too (by its
        -- conflict path), so the INSERT half of an upsert is never refused
        -- for it.
        if tg_op = 'UPDATE' and old.workout_done and not new.workout_done
           and (old.log_date < current_date - 1 or old.log_date > current_date + 1) then
            raise exception 'A workout can only be unticked on the day';
        end if;

        -- Eaten meals (food-plan.html) count only on the day too, but the
        -- menu also lets you tick yesterday, and on an evening west of UTC
        -- (Texas after about 19:00) yesterday is two days back by the
        -- server's clock, hence the - 2. An INSERT with an empty list is not
        -- checked: the workout and weight upserts arrive as an INSERT with
        -- the default '{}' even when the day has meals, and their DO UPDATE
        -- leaves meals_done alone.
        if (new.log_date < current_date - 2 or new.log_date > current_date + 1)
           and (case when tg_op = 'INSERT'
                     then cardinality(new.meals_done) > 0
                          and new.meals_done is distinct from coalesce(
                              (select c.meals_done from public.calendar_logs c
                                where c.user_id = new.user_id and c.log_date = new.log_date), '{}')
                     else new.meals_done is distinct from old.meals_done end) then
            raise exception 'Meals can only be ticked off on the day';
        end if;
    end if;

    -- updated_at is when the workout or the weigh-in was logged (the friend
    -- feed shows a training day at that time), so ticking off a meal alone
    -- leaves it where it was.
    if tg_op = 'UPDATE'
       and new.meals_done is distinct from old.meals_done
       and (new.workout_done, new.weight_kg, new.xp_awarded) is not distinct from (old.workout_done, old.weight_kg, old.xp_awarded) then
        new.updated_at := old.updated_at;
    else
        new.updated_at := now();
    end if;
    return new;
end;
$$;

drop trigger if exists guard_calendar_log on public.calendar_logs;
create trigger guard_calendar_log
    before insert or update on public.calendar_logs
    for each row execute function public.guard_calendar_log();

-- Eaten meals: calendar_logs.meals_done holds the slots eaten that day, and
-- guard_calendar_log() (above) keeps the ticks to today and yesterday, which
-- is what makes "Meal tracker" in claim_achievements() worth something. The
-- calendar's first version saved meal names ('Breakfast', 'Lunch', ...):
-- they become slot keys and anything else goes, so every row passes the check.
update public.calendar_logs c
   set meals_done = array(
        select s.slot
          from unnest(array['breakfast', 'lunch', 'dinner', 'snack']) with ordinality as s(slot, n)
         where s.slot in (select lower(btrim(m)) from unnest(c.meals_done) as m)
         order by s.n)
 where not (c.meals_done <@ array['breakfast', 'lunch', 'dinner', 'snack']::text[]);

alter table public.calendar_logs drop constraint if exists calendar_logs_meals_done_check;
alter table public.calendar_logs add constraint calendar_logs_meals_done_check
    check (meals_done <@ array['breakfast', 'lunch', 'dinner', 'snack']::text[]);

notify pgrst, 'reload schema';

commit;
