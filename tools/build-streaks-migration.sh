#!/bin/sh
# Rebuilds supabase/streaks-migration.sql from the streak parts of
# supabase/schema.sql, so the two never drift. Run from the site root after
# changing anything streak-related in schema.sql, then open
# zz-streak-sql.html on the local server to test it in a real Postgres.
set -e
S=supabase/schema.sql
O=supabase/streaks-migration.sql

block() { awk -v start="$1" -v stop="$2" 'index($0, start) == 1 { p = 1 } p { print } p && index($0, stop) == 1 { exit }' "$S"; }

{
cat <<'HEAD'
-- Streaks: the streak itself, shields, the shop (streak savers and
-- holidays, paid for in XP), the streak bonus on session XP, the streak
-- achievements, the streak on public profiles, and the row guards that keep
-- the logs honest. Everything here is also in schema.sql; run this
-- on a database that already has the rest. Built by
-- tools/build-streaks-migration.sh, so edit schema.sql and rebuild.
--
-- Needs: profiles, workout_plans, calendar_logs, calendar_reschedules,
-- set_logs, xp_week_awards, apply_xp(), award_achievement(), are_friends().

-- Premium with an end date, which the shop and the streak read through
-- has_premium(); here so this file runs on a database that predates it.
alter table public.profiles add column if not exists premium_expires_at timestamptz;

create or replace function public.has_premium(p_user_id uuid)
returns boolean
language sql
stable
security definer set search_path = ''
as $$
    select exists (
        select 1
          from public.profiles p
         where p.id = p_user_id
           and p.package = 'PREMIUM'
           and (p.premium_expires_at is null or p.premium_expires_at > now())
    );
$$;

revoke execute on function public.has_premium(uuid) from public, anon;
grant execute on function public.has_premium(uuid) to authenticated;

-- ==========================================================================
HEAD
# The Streaks section only: from its header to the "-- End of streaks" line.
awk '/^-- Streaks$/ { p = 1 } p { print } p && /^-- End of streaks$/ { exit }' "$S"
printf '\n\n-- Session XP now carries a streak bonus and is paid once per day for good;\n-- returns {xp, base, bonus, streak}.\n'
block '-- Which days have been paid, kept apart from calendar_logs' 'grant execute on function public.grant_workout_done_xp'
printf '\n\n-- Week-complete XP is now checked against the plan on the server.\n'
block 'create or replace function public.grant_week_complete_xp' 'grant execute on function public.grant_week_complete_xp'
printf '\n\n-- Achievements, with the streak milestones added. This also fixes the\n-- function itself: it subtracted a bigint from a date, which Postgres\n-- refuses, so every call failed and no achievement was ever paid out.\n'
block 'create or replace function public.claim_achievements' 'grant execute on function public.claim_achievements'
printf '\n\n-- Public profiles carry the streak.\n'
block 'create or replace function public.public_profile' 'grant execute on function public.public_profile'
printf "\n\nnotify pgrst, 'reload schema';\n"
} > "$O"
echo "wrote $O ($(wc -l < "$O" | tr -d ' ') lines)"
