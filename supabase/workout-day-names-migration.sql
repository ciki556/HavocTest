alter table public.profiles add column if not exists workout_day_names jsonb;
grant update (workout_day_names) on public.profiles to authenticated;
