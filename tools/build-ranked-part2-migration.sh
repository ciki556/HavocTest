#!/bin/sh
# Rebuilds supabase/ranked-part2-migration.sql from supabase/schema.sql, so
# the two never drift. Run from the site root after changing anything that
# Ranked Part 2 touches in schema.sql (the saved week, the hooks, the shop),
# then open zz-part2-sql.html on the local server to test it in a real
# Postgres. Never edit the migration by hand. The ranked rules, the walk and
# the duel award are not in it: they are in ranked-migration.sql alone, which
# is the Ranked section of schema.sql word for word. The calendar guard is in
# it (at the end), so the run order brings Part 3's rule on taking a done
# workout back.
set -e
S=supabase/schema.sql
O=supabase/ranked-part2-migration.sql

block() { awk -v start="$1" -v stop="$2" 'index($0, start) == 1 { p = 1 } p { print } p && index($0, stop) == 1 { exit }' "$S"; }

# Every block must be found: an empty one means a heading moved in schema.sql.
need() { out=$(block "$1" "$2"); [ -n "$out" ] || { echo "not found in $S: $1" >&2; exit 1; }; printf '%s\n' "$out"; }

{
cat <<'HEAD'
-- Ranked Part 2: ranks replace levels, duels pay rank points, nothing pays
-- XP, and the paid saved week. Run in the Supabase SQL editor after
-- duels-migration.sql and ranked-migration.sql. Safe to run again. Built by
-- tools/build-ranked-part2-migration.sh from schema.sql: edit schema.sql and
-- rebuild.
--
-- In this file, in order: the saved week (the payments, the switch and the
-- functions the two edge functions call); the hooks (workouts and duels pay
-- rank points, nothing pays XP); the shop; the calendar guard (a done
-- workout can be taken back on the day only, so Ranked's placement and
-- charges stand). The ranked rules, the walk and the duel award are in
-- ranked-migration.sql alone: the walk reads tables only that file makes.
-- Re-running an older migration afterwards (streaks, daily tasks, referrals,
-- food plan, duels, ranked) changes nothing: they hold the same text.

-- ==========================================================================
HEAD
need '-- Saved week and payments' '-- End of saved week (also in ranked-part2-migration.sql)'
cat <<'HOOKS'


-- ==========================================================================
-- The hooks: workouts and duels pay rank points; nothing pays XP
-- ==========================================================================

HOOKS
need '-- Stamps one achievement if its condition holds' 'revoke execute on function public.award_achievement'
printf '\n'
need '-- Achievement: "A new beginning"' 'grant execute on function public.grant_first_plan_xp'
printf '\n'
need '-- Achievement: creating your first food plan' 'grant execute on function public.grant_first_food_plan_xp'
printf '\n'
need '-- Which days have been paid, kept apart from calendar_logs' 'grant execute on function public.grant_workout_done_xp'
printf '\n-- A full week is recorded (two achievements and public profiles count\n-- them) and pays nothing.\n'
need 'create or replace function public.grant_week_complete_xp' 'grant execute on function public.grant_week_complete_xp'
printf '\n'
need '-- In the order the page shows them. goal and step are for counted tasks' 'grant execute on function public.daily_task_list'
printf '\n'
need '-- Ticks, skips or un-ticks a task, or sets a counted task' 'grant execute on function public.set_daily_task'
printf '\n'
need '-- Your own streak. The page also says how far ahead of UTC' 'grant execute on function public.my_streak'
printf '\n-- A rank this season (or 150 XP from before ranks) opens a referral code.\n'
need 'create or replace function public.create_referral_code()' 'grant execute on function public.create_referral_code'
printf '\n-- Duel rank points live in ranked_rules(); duel_rules() has no XP left.\n'
need 'create or replace function public.duel_rules()' '$$;'
printf '\n'
need '-- THE reward function, once per side' '$$;'
cat <<'SHOP'


-- ==========================================================================
-- The shop: one thing for money, a saved week; nothing for points
-- ==========================================================================

SHOP
need '-- Everything the shop page shows: the saved week' 'grant execute on function public.shop_state'
printf '\n'
need '-- Savers and holidays were sold for XP until 10/11/2026.' 'grant execute on function public.cancel_holiday'
cat <<'GUARD'


-- ==========================================================================
-- The calendar guard: a done workout is taken back on the day only
-- ==========================================================================

GUARD
need 'create or replace function public.guard_calendar_log()' '$$;'
printf '\n'
need 'drop trigger if exists guard_calendar_log on public.calendar_logs;' '    for each row execute function public.guard_calendar_log();'
printf '\n'
need '-- Deletes have a trigger of their own' '    for each row execute function public.guard_calendar_log();'
printf "\n\nnotify pgrst, 'reload schema';\n"
} > "$O"
echo "wrote $O ($(wc -l < "$O" | tr -d ' ') lines)"
