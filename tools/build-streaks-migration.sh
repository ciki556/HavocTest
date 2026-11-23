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
-- Streaks: the streak itself, shields, the shop (since 10/11/2026 it sells
-- one thing for money, the saved week; savers and holidays bought with XP
-- before then still count), the workout and full-week records, the streak
-- achievements, the streak on public profiles, and the row guards that keep
-- the logs honest. Everything here is also in schema.sql; run this on a
-- database that already has the rest. Built by
-- tools/build-streaks-migration.sh, so edit schema.sql and rebuild.
--
-- Needs: profiles, workout_plans, calendar_logs, calendar_reschedules,
-- set_logs, xp_week_awards, award_achievement(), are_friends(),
-- ranked_settle() (ranked-migration.sql) and the saved-week objects
-- (ranked-part2-migration.sql): run ranked-part2-migration.sql after it.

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
printf '\n\n-- A workout day pays rank points (the Ranked section) and is recorded once;\n-- returns {xp, base, bonus, streak, best_before, best}.\n'
block '-- Which days have been paid, kept apart from calendar_logs' 'grant execute on function public.grant_workout_done_xp'
printf '\n\n-- A full week is checked against the plan on the server and recorded; it\n-- pays nothing.\n'
block 'create or replace function public.grant_week_complete_xp' 'grant execute on function public.grant_week_complete_xp'
printf '\n\n-- Achievements, with the streak milestones added (they pay nothing since\n-- 10/11/2026). This also fixes the function itself: it subtracted a bigint\n-- from a date, which Postgres refuses, so every call failed.\n'
block 'create or replace function public.claim_achievements' 'grant execute on function public.claim_achievements'
printf '\n\n-- Public profiles carry the streak.\n'
block 'create or replace function public.public_profile' 'grant execute on function public.public_profile'
printf "\n\nnotify pgrst, 'reload schema';\n"
} > "$O"
echo "wrote $O ($(wc -l < "$O" | tr -d ' ') lines)"
