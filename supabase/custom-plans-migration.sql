-- Custom plans and saved exercise swaps.
--
-- Swapping an exercise on the Today page saves the swap into the plan, in
-- workout_plans.exercise_swaps, keyed by the plan's own exercise name:
--   { "Barbell Bench Press": { "name": "Dumbbell Incline Bench Press", "id": "0314", "reps": "8–12" } }
-- plan-engine.js lays it over the plan wherever the plan is shown. It is the
-- only column a member can change on their plan; everything else stays
-- insert-only, so a different plan still means deleting this one first, and
-- creating one is still Premium. Plans picked by hand in workout-builder.html
-- are stored like questionnaire plans, with answers.kind = 'custom' and goal
-- 'custom'. Run once in the Supabase SQL editor; schema.sql has the same at
-- the end. Safe to run again.

alter table public.workout_plans add column if not exists exercise_swaps jsonb;

alter table public.workout_plans drop constraint if exists workout_plans_exercise_swaps_check;
alter table public.workout_plans add constraint workout_plans_exercise_swaps_check
    check (exercise_swaps is null
        or (jsonb_typeof(exercise_swaps) = 'object' and octet_length(exercise_swaps::text) < 20000));

-- Hand-picked plans have their own goal.
alter table public.workout_plans drop constraint if exists workout_plans_goal_check;
alter table public.workout_plans add constraint workout_plans_goal_check
    check (goal in ('loss', 'maintain', 'gain', 'muscle', 'strength', 'health', 'custom'));

-- Members may change the swaps on their own plan, and nothing else.
revoke update on public.workout_plans from anon, authenticated;
grant update (exercise_swaps) on public.workout_plans to authenticated;

drop policy if exists "Users update own plan swaps" on public.workout_plans;
create policy "Users update own plan swaps"
    on public.workout_plans for update
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

-- The training layout (which the streak reads) depends only on the plan's
-- days, so saving a swap must not record it again: only a new plan, a
-- deleted one or a change of days does.
drop trigger if exists record_layout_on_plan on public.workout_plans;
create trigger record_layout_on_plan
    after insert or update of days or delete on public.workout_plans
    for each row execute function public.on_workout_plan_change();

notify pgrst, 'reload schema';
