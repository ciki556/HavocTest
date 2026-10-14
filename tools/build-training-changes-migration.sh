#!/bin/sh
# Rebuilds supabase/training-changes-migration.sql from schema.sql (the
# twice-a-week training day changes, the session order in the overrides and
# the plan trigger that clears old days), so the two never drift. Run from
# the site root after changing any of it in schema.sql, then open
# zz-training-changes-sql.html on the local server to test it in a real
# Postgres. The streaks migration carries the same when rebuilt.
set -e
S=supabase/schema.sql
O=supabase/training-changes-migration.sql

block() { awk -v start="$1" -v stop="$2" 'index($0, start) == 1 { p = 1 } p { print } p && index($0, stop) == 1 { exit }' "$S"; }

{
cat <<'HEAD'
-- Changing training days: twice a week, any number of swaps per change.
--
-- On the calendar a member can move their training days around the week
-- (swap as many as they like, two training days can trade sessions, then
-- confirm). Each confirmed change is one of two allowed per week (Monday to
-- Sunday, on the member's own clock); the third is refused by the trigger on
-- profiles.training_day_overrides, so a page cannot get round it. The
-- overrides may now hold session numbers instead of true (two training days
-- trading places), so training_layout() is updated too, and a new plan
-- clears the old plan's days from the server. Everything here is also in
-- schema.sql (Streaks section); built by tools/build-training-changes-
-- migration.sh, so edit schema.sql and rebuild. Needs the streaks migration
-- (record_training_layout, member_today, caller_today). Run once in the
-- Supabase SQL editor. Safe to run again.

HEAD
block '-- Which weekdays (Monday first) are training days' '$$;'
printf '\n\n'
block 'create or replace function public.on_workout_plan_change()' '$$;'
printf '\n\n'
block '-- Training day changes (twice a week)' 'grant execute on function public.my_training_changes'
printf "\n\nnotify pgrst, 'reload schema';\n"
} > "$O"
echo "wrote $O ($(wc -l < "$O" | tr -d ' ') lines)"
