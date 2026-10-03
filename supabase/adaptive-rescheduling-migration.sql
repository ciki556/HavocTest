-- One-off catch-up sessions. These do not change the recurring weekly schedule.
create table if not exists public.calendar_reschedules (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    original_date date not null,
    rescheduled_date date not null,
    session_data jsonb not null check (jsonb_typeof(session_data) = 'object'),
    created_at timestamptz not null default now(),
    constraint calendar_reschedules_one_per_origin unique (user_id, original_date),
    constraint calendar_reschedules_one_per_destination unique (user_id, rescheduled_date),
    constraint calendar_reschedules_move_forward check (rescheduled_date > original_date)
);

alter table public.calendar_reschedules enable row level security;

drop policy if exists "Users manage own calendar reschedules" on public.calendar_reschedules;
create policy "Users manage own calendar reschedules"
    on public.calendar_reschedules for all
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

grant select, insert, update, delete on public.calendar_reschedules to authenticated;
