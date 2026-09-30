// Shared XP / leveling system. Load after supabase-client.js on any page that
// has the account-trigger button; this paints the "xp ring" around it and
// exposes helpers other pages call to grant XP for completed actions.
(function () {
    const CURRENT_USER_KEY = 'brotein_current_user';

    // Mirrors public.xp_level_cost / public.xp_level_for in supabase/schema.sql.
    function levelCost(level) {
        return level <= 3 ? 50 : 100;
    }

    function levelInfo(totalXp) {
        let remaining = Math.max(0, Number(totalXp) || 0);
        let level = 1;
        let cost = levelCost(level);
        while (remaining >= cost) {
            remaining -= cost;
            level += 1;
            cost = levelCost(level);
        }
        return {
            level,
            xpIntoLevel: remaining,
            xpForNextLevel: cost,
            xpRemaining: cost - remaining,
            percent: Math.max(0, Math.min(100, Math.round((remaining / cost) * 100)))
        };
    }

    function paintRing(totalXp) {
        const trigger = document.querySelector('.account-trigger');
        if (!trigger) return;
        const info = levelInfo(totalXp);
        trigger.classList.add('has-xp-ring');
        trigger.style.setProperty('--xp-percent', info.percent + '%');
        trigger.setAttribute('title', `Level ${info.level} \u2022 ${info.xpRemaining} XP to level ${info.level + 1}`);
        trigger.setAttribute('data-xp-level', String(info.level));
        return info;
    }

    function readUser() {
        try {
            const user = JSON.parse(localStorage.getItem(CURRENT_USER_KEY) || 'null');
            return user && user.loggedIn ? user : null;
        } catch (error) {
            return null;
        }
    }

    async function getSessionAndDb() {
        const db = window.broteinSupabase;
        const user = readUser();
        if (!db || !user || user.guest) return null;
        const { data: { session } } = await db.auth.getSession();
        if (!session) return null;
        return { db, session };
    }

    // Fetches the signed-in user's xp and paints the ring. Safe to call on
    // any page; it's a no-op when logged out or Supabase isn't configured.
    async function refreshRing() {
        try {
            const ctx = await getSessionAndDb();
            if (!ctx) return null;
            const { data } = await ctx.db.from('profiles').select('xp').eq('id', ctx.session.user.id).maybeSingle();
            return paintRing(Number(data?.xp || 0));
        } catch (error) {
            console.error('Could not load XP:', error.message);
            return null;
        }
    }

    async function callRpc(name, args) {
        try {
            const ctx = await getSessionAndDb();
            if (!ctx) return;
            const { error } = await ctx.db.rpc(name, args);
            if (error) throw error;
            await refreshRing();
        } catch (error) {
            console.error(`XP grant (${name}) failed:`, error.message);
        }
    }

    window.BroteinXP = {
        levelInfo,
        refreshRing,
        grantFirstPlanXp: () => callRpc('grant_first_plan_xp'),
        grantFirstFoodPlanXp: () => callRpc('grant_first_food_plan_xp'),
        grantWorkoutDoneXp: (logDate) => callRpc('grant_workout_done_xp', { p_log_date: logDate }),
        grantWeekCompleteXp: (weekStart) => callRpc('grant_week_complete_xp', { p_week_start: weekStart })
    };

    document.addEventListener('DOMContentLoaded', () => { refreshRing(); });
})();
