// Shared XP / leveling system. Load after supabase-client.js on any page that
// has the account-trigger button; this paints the "xp ring" around it and
// exposes helpers other pages call to grant XP for completed actions.
(function () {
    const CURRENT_USER_KEY = 'brotein_current_user';

    // Everything you can earn, in one place so the toasts and the profile cards
    // can never disagree. The amounts mirror the grant functions in schema.sql.
    const ACHIEVEMENTS = [
        { key: 'first_workout_plan', title: 'A new beginning', note: 'Build your first workout plan', xp: 20, icon: '\u2726' },
        { key: 'first_food_plan', title: 'Fuelled up', note: 'Build your first food plan', xp: 15, icon: '\u25C6' },
        { key: 'both_plans', title: 'Fully kitted', note: 'Have a workout plan and a food plan at once', xp: 25, icon: '\u25C8' },
        { key: 'workouts_10', title: 'Getting into it', note: 'Log 10 workouts', xp: 25, icon: '\u25B0' },
        { key: 'workouts_100', title: 'Century', note: 'Log 100 workouts', xp: 100, icon: '\u2605' },
        { key: 'two_full_weeks', title: 'Two in a row', note: 'Complete two full weeks back to back', xp: 30, icon: '\u25D0' },
        { key: 'perfect_month', title: 'Perfect month', note: 'Four full weeks in a row', xp: 60, icon: '\u25C9' },
        { key: 'comeback', title: 'Comeback', note: 'Train again after two weeks away', xp: 20, icon: '\u21BB' },
        { key: 'first_weight', title: 'On the scales', note: 'Log your weight for the first time', xp: 10, icon: '\u2696' },
        { key: 'weight_4_weeks', title: 'Tracking it', note: 'Weigh in four weeks running', xp: 30, icon: '\u2261' },
        { key: 'meals_tracked', title: 'Meal tracker', note: 'Tick off meals on seven days', xp: 15, icon: '\u25A4' },
        { key: 'rated_5_gyms', title: 'Critic', note: 'Rate five gyms', xp: 20, icon: '\u2606' },
        { key: 'favourite_gym', title: 'Regular', note: 'Pick a favourite gym', xp: 10, icon: '\u2691' },
        { key: 'variety_3_goals', title: 'Variety', note: 'Build plans for three different goals', xp: 30, icon: '\u2756' },
        { key: 'profile_complete', title: 'All filled in', note: 'Picture, username, about and body stats', xp: 20, icon: '\u25A3' },
        { key: 'supporter', title: 'Supporter', note: 'Go Premium', xp: 25, icon: '\u2665' },
        { key: 'one_year', title: 'One year in', note: 'A year since you joined', xp: 50, icon: '\u25CB' },
        { key: 'streak_7', title: 'One week strong', note: 'A 7-day streak', xp: 20, icon: '\u2668' },
        { key: 'streak_30', title: 'Thirty days', note: 'A 30-day streak', xp: 60, icon: '\u2668' },
        { key: 'streak_100', title: 'Hundred days', note: 'A 100-day streak', xp: 150, icon: '\u2668' },
        { key: 'streak_365', title: 'A full year', note: 'A 365-day streak', xp: 400, icon: '\u2668' },
        { key: 'shield_saved', title: 'Close call', note: 'A streak saver covers a missed day', xp: 10, icon: '\u26E8' }
    ];

    // XP you can earn again and again, so there is no badge for them.
    const REPEATABLE = [
        { title: 'Session done', note: 'Tick off a workout, plus 1 XP for every week of your streak (up to 10)', xp: 5, every: 'once a day', icon: '\u2714' },
        { title: 'Full week', note: 'Complete every session in a week', xp: 10, every: 'once a week', icon: '\u25CF' },
        { title: 'Daily task', note: 'Tick off a daily task on Home, like sleep or water', xp: 2, every: 'once a day per task', icon: '\u2713' }
    ];

    // The achievements someone has, most recent first. The stored value is the
    // moment it was granted; anything awarded before that was recorded is just
    // `true`, so those sit at the back in catalogue order.
    function earnedList(achievements) {
        const map = achievements || {};

        return ACHIEVEMENTS
            .map((item, index) => {
                const value = map[item.key];
                if (!value) return null;

                const at = typeof value === 'string' ? new Date(value) : null;
                return Object.assign({}, item, {
                    at: at && !isNaN(at.getTime()) ? at : null,
                    index
                });
            })
            .filter(Boolean)
            .sort((a, b) => {
                if (a.at && b.at) return b.at - a.at;
                if (a.at) return -1;
                if (b.at) return 1;
                return a.index - b.index;
            });
    }

    // The ones a page can count towards from what it knows, and which fact
    // each one counts: { key: [fact, how many it takes] }.
    const COUNTABLE = {
        workouts_10: ['workouts', 10],
        workouts_100: ['workouts', 100],
        streak_7: ['streak', 7],
        streak_30: ['streak', 30],
        streak_100: ['streak', 100],
        streak_365: ['streak', 365],
        rated_5_gyms: ['ratings', 5]
    };

    // The achievement someone is closest to, from what the page knows:
    // facts { workouts, streak, ratings } (any may be missing). Returns
    // { key, title, note, have, need } (have/need null when it cannot be counted),
    // or null when everything is earned.
    function nextUp(achievements, facts) {
        const map = achievements || {};
        const known = facts || {};
        const open = ACHIEVEMENTS.filter((item) => !map[item.key]);
        if (!open.length) return null;

        // The countable one furthest along; on a tie, a training one before
        // rating gyms (so a new member's first goal is about training), then
        // the one that takes fewer.
        let best = null;
        open.forEach((item) => {
            const rule = COUNTABLE[item.key];
            if (!rule) return;
            const fact = known[rule[0]];
            if (typeof fact !== 'number' || !Number.isFinite(fact)) return;
            const need = rule[1];
            // Already there: the server pays it out on the next claim(), so
            // it is not "next" any more.
            if (fact >= need) return;
            const have = Math.max(0, fact);
            const share = have / need;
            const side = rule[0] === 'ratings' ? 1 : 0;
            if (!best || share > best.share || (share === best.share
                && (side < best.side || (side === best.side && need < best.need)))) {
                best = { item, have, need, share, side };
            }
        });
        if (best) return { key: best.item.key, title: best.item.title, note: best.item.note, have: best.have, need: best.need };

        // Nothing to count: the first one not earned yet, in catalogue order.
        const first = open[0];
        return { key: first.key, title: first.title, note: first.note, have: null, need: null };
    }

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

    // ---- toasts -----------------------------------------------------------
    // Styles live here rather than in a stylesheet so the toast works on any
    // page that loads this script, with or without the redesign sheets.
    const TOAST_CSS = `
        .xp-toasts {
            position: fixed;
            top: 84px;
            right: 20px;
            z-index: 9990;
            display: grid;
            gap: 10px;
            justify-items: end;
            pointer-events: none;
        }
        .xp-toast {
            display: grid;
            grid-template-columns: auto minmax(0, 1fr);
            align-items: center;
            gap: 14px;
            width: min(330px, calc(100vw - 40px));
            padding: 14px 18px 14px 14px;
            border-radius: 16px;
            border: 1px solid rgba(203, 180, 159, 0.4);
            background: linear-gradient(165deg, #242423, #191918);
            box-shadow: 0 22px 46px rgba(0, 0, 0, 0.5);
            color: #f6f5f8;
            font-family: Inter, system-ui, sans-serif;
            transform: translateX(120%);
            opacity: 0;
            transition: transform 460ms cubic-bezier(0.2, 0.9, 0.3, 1), opacity 260ms ease;
        }
        .xp-toast.is-in { transform: translateX(0); opacity: 1; }
        .xp-toast .icon {
            width: 42px;
            height: 42px;
            border-radius: 12px;
            display: grid;
            place-items: center;
            font-size: 1.15rem;
            background: rgba(203, 180, 159, 0.16);
            border: 1px solid rgba(203, 180, 159, 0.45);
            color: #cbb49f;
        }
        .xp-toast.is-gold .icon { background: #b09581; border-color: #b09581; color: #221b15; }
        .xp-toast .label {
            display: block;
            font-size: 0.7rem;
            font-weight: 600;
            letter-spacing: 0.12em;
            text-transform: uppercase;
            color: #cbb49f;
        }
        .xp-toast .name { display: block; margin-top: 2px; font-size: 0.98rem; font-weight: 600; }
        .xp-toast .gain { display: block; margin-top: 2px; font-size: 0.8rem; color: rgba(246, 245, 248, 0.68); }
        @media (prefers-reduced-motion: reduce) {
            .xp-toast { transition: opacity 200ms ease; transform: none; }
        }
    `;

    let toastHolder = null;
    // A page that shows what was earned itself (the finish card on Today)
    // turns the toasts off; each one is sent to it as a 'brotein:xp' event.
    let quiet = false;

    function ensureToastHolder() {
        if (toastHolder) return toastHolder;
        const style = document.createElement('style');
        style.textContent = TOAST_CSS;
        document.head.appendChild(style);
        toastHolder = document.createElement('div');
        toastHolder.className = 'xp-toasts';
        toastHolder.setAttribute('aria-live', 'polite');
        document.body.appendChild(toastHolder);
        return toastHolder;
    }

    // Minecraft's toast: a label, the thing you earned, and what it was worth.
    function toast({ label, name, gain, icon, gold }) {
        if (quiet) {
            document.dispatchEvent(new CustomEvent('brotein:xp', { detail: { label, name, gain, icon, gold } }));
            return;
        }
        if (!document.body) return;
        const holder = ensureToastHolder();
        const el = document.createElement('div');
        el.className = 'xp-toast' + (gold ? ' is-gold' : '');
        el.innerHTML = `<span class="icon">${icon || '\u2726'}</span>
            <span>
                <span class="label">${label}</span>
                <span class="name">${name}</span>
                ${gain ? `<span class="gain">${gain}</span>` : ''}
            </span>`;
        holder.appendChild(el);
        requestAnimationFrame(() => el.classList.add('is-in'));

        setTimeout(() => {
            el.classList.remove('is-in');
            setTimeout(() => el.remove(), 500);
        }, 4600);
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
        if (!db) return null;

        // The Supabase session decides whether someone is signed in. The
        // localStorage copy is only a mirror: it is missing whenever the
        // session was restored rather than created through login.html, and
        // checking it first meant XP was silently never granted in that case.
        const local = readUser();
        if (local && local.guest) return null;

        const { data: { session } } = await db.auth.getSession();
        if (!session) return null;
        return { db, session };
    }

    // Fetches the signed-in user's xp and paints the ring. Safe to call on
    // any page; it's a no-op when logged out or Supabase isn't configured.
    async function refreshRing() {
        if (!document.querySelector('.account-trigger')) return null;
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

    async function callQuiet(name, args) {
        try {
            const ctx = await getSessionAndDb();
            if (!ctx) return;
            await ctx.db.rpc(name, args);
        } catch (error) {
            console.error(`${name} failed:`, error.message);
        }
    }

    async function readProgress(ctx) {
        const { data } = await ctx.db
            .from('profiles')
            .select('xp, achievements')
            .eq('id', ctx.session.user.id)
            .maybeSingle();
        return { xp: Number(data?.xp || 0), achievements: data?.achievements || {} };
    }

    // The grant functions return nothing, so the only way to know what a call
    // actually paid out is to compare before and after.
    async function callRpc(name, args, describe) {
        try {
            const ctx = await getSessionAndDb();
            if (!ctx) return;

            const before = await readProgress(ctx);
            const { data: paid, error } = await ctx.db.rpc(name, args);
            if (error) throw error;
            const after = await readProgress(ctx);

            paintRing(after.xp);

            const gained = after.xp - before.xp;
            if (gained <= 0) return;

            const earnedKey = Object.keys(after.achievements)
                .find((key) => after.achievements[key] && !before.achievements[key]);
            const achievement = ACHIEVEMENTS.find((a) => a.key === earnedKey);

            if (achievement) {
                toast({
                    label: 'Achievement unlocked',
                    name: achievement.title,
                    gain: `+${achievement.xp} XP`,
                    icon: achievement.icon,
                    gold: true
                });
            } else {
                toast(Object.assign(
                    { label: 'Experience earned', name: `+${gained} XP`, gain: '', icon: '\u2714' },
                    (describe && describe(paid, gained)) || {}
                ));
            }

            const wasLevel = levelInfo(before.xp).level;
            const nowLevel = levelInfo(after.xp).level;
            if (nowLevel > wasLevel) {
                setTimeout(() => toast({
                    label: 'Level up',
                    name: `Level ${nowLevel}`,
                    gain: `${levelInfo(after.xp).xpRemaining} XP to level ${nowLevel + 1}`,
                    icon: '\u25B2',
                    gold: true
                }), 700);
            }
            return paid;
        } catch (error) {
            console.error(`XP grant (${name}) failed:`, error.message);
        }
    }

    // grant_workout_done_xp says what it paid: {xp, base, bonus, streak}. The
    // toast spells out the streak bonus, since that is the reason to keep one.
    function describeSession(paid) {
        const bonus = Number(paid && paid.bonus) || 0;
        if (!bonus) return { label: 'Session done' };
        return {
            label: 'Session done',
            gain: `${Number(paid.base) || 5} for the session, ${bonus} for your ${Number(paid.streak) || 0}-day streak`
        };
    }

    // Asks the server to check every achievement and pay out the new ones. Cheap
    // enough to call after anything that might have earned one; the conditions
    // are all evaluated in SQL, so the page never asserts what it has done.
    async function claim() {
        try {
            const ctx = await getSessionAndDb();
            if (!ctx) return [];

            const before = await readProgress(ctx);
            const { data, error } = await ctx.db.rpc('claim_achievements');
            if (error) throw error;

            const won = Array.isArray(data) ? data : [];
            if (!won.length) return [];

            const after = await readProgress(ctx);
            paintRing(after.xp);
            // Pages that show your level or achievements themselves redraw from this.
            document.dispatchEvent(new CustomEvent('brotein:claimed', { detail: { won, xp: after.xp, achievements: after.achievements } }));

            won.forEach((item, i) => {
                const known = ACHIEVEMENTS.find((a) => a.key === item.key);
                setTimeout(() => toast({
                    label: 'Achievement unlocked',
                    name: item.title || (known && known.title) || item.key,
                    gain: `+${item.xp} XP`,
                    icon: (known && known.icon) || '\u2726',
                    gold: true
                }), i * 700);
            });

            const wasLevel = levelInfo(before.xp).level;
            const nowLevel = levelInfo(after.xp).level;
            if (nowLevel > wasLevel) {
                setTimeout(() => toast({
                    label: 'Level up',
                    name: `Level ${nowLevel}`,
                    gain: `${levelInfo(after.xp).xpRemaining} XP to level ${nowLevel + 1}`,
                    icon: '\u25B2',
                    gold: true
                }), won.length * 700);
            }
            return won;
        } catch (error) {
            console.error('Claiming achievements failed:', error.message);
            return [];
        }
    }

    window.BroteinXP = {
        ACHIEVEMENTS,
        REPEATABLE,
        earnedList,
        nextUp,
        levelInfo,
        refreshRing,
        toast,
        quiet: (on) => { quiet = on !== false; },
        claim,
        recordPlanGoal: (goal) => callQuiet('record_plan_goal', { p_goal: goal }),
        grantFirstPlanXp: () => callRpc('grant_first_plan_xp'),
        grantFirstFoodPlanXp: () => callRpc('grant_first_food_plan_xp'),
        grantWorkoutDoneXp: (logDate) => callRpc('grant_workout_done_xp', { p_log_date: logDate }, describeSession),
        grantWeekCompleteXp: (weekStart) => callRpc('grant_week_complete_xp', { p_week_start: weekStart }, () => ({ label: 'Full week' }))
    };

    document.addEventListener('DOMContentLoaded', () => { refreshRing(); });
})();
