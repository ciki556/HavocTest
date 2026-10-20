-- Exercises added to or removed from a training day (calendar.html).
-- workout_plans.exercise_edits, keyed "<session index>|<session title>":
--   { "0|Push": { "removed": ["Cable Fly"], "added": ["Dips — 3 × 8–12"] } }
alter table public.workout_plans add column if not exists exercise_edits jsonb;

alter table public.workout_plans drop constraint if exists workout_plans_exercise_edits_check;
alter table public.workout_plans add constraint workout_plans_exercise_edits_check
    check (exercise_edits is null
        or (jsonb_typeof(exercise_edits) = 'object' and octet_length(exercise_edits::text) < 20000));

grant update (exercise_edits) on public.workout_plans to authenticated;
