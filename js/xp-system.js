// The points layer: the workout RP toast, achievement toasts and the New rank
// toast, and the achievement catalogue. Load after supabase-client.js (and
// after ranks.js where a page has it). Rank points only come from training
// and duels; achievements, daily tasks and full weeks pay nothing (10/11/2026).
(function () {
    const CURRENT_USER_KEY = 'brotein_current_user';
    const RANK_TOAST_DELAY = 700;   // the New rank toast follows the session's own

    // Everything you can earn, in one place so the toasts and the profile cards
    // can never disagree. Achievements are badges: they pay no points.
    const ACHIEVEMENTS = [
        { key: 'first_workout_plan', title: 'A new beginning', note: 'Build your first workout plan', icon: '\u2726' },
        { key: 'first_food_plan', title: 'Fuelled up', note: 'Build your first food plan', icon: '\u25C6' },
        { key: 'both_plans', title: 'Fully kitted', note: 'Have a workout plan and a food plan at once', icon: '\u25C8' },
        { key: 'workouts_10', title: 'Getting into it', note: 'Log 10 workouts', icon: '\u25B0' },
        { key: 'workouts_100', title: 'Century', note: 'Log 100 workouts', icon: '\u2605' },
        { key: 'two_full_weeks', title: 'Two in a row', note: 'Complete two full weeks back to back', icon: '\u25D0' },
        { key: 'perfect_month', title: 'Perfect month', note: 'Four full weeks in a row', icon: '\u25C9' },
        { key: 'comeback', title: 'Comeback', note: 'Train again after two weeks away', icon: '\u21BB' },
        { key: 'first_weight', title: 'On the scales', note: 'Log your weight for the first time', icon: '\u2696' },
        { key: 'weight_4_weeks', title: 'Tracking it', note: 'Weigh in four weeks running', icon: '\u2261' },
        { key: 'meals_tracked', title: 'Meal tracker', note: 'Tick off meals on seven days', icon: '\u25A4' },
        { key: 'rated_5_gyms', title: 'Critic', note: 'Rate five gyms', icon: '\u2606' },
        { key: 'favourite_gym', title: 'Regular', note: 'Pick a favourite gym', icon: '\u2691' },
        { key: 'variety_3_goals', title: 'Variety', note: 'Build plans for three different goals', icon: '\u2756' },
        { key: 'profile_complete', title: 'All filled in', note: 'Picture, username, about and body stats', icon: '\u25A3' },
        { key: 'supporter', title: 'Supporter', note: 'Go Premium', icon: '\u2665' },
        { key: 'one_year', title: 'One year in', note: 'A year since you joined', icon: '\u25CB' },
        { key: 'streak_7', title: 'One week strong', note: 'A 7-day streak', icon: '\u2668' },
        { key: 'streak_30', title: 'Thirty days', note: 'A 30-day streak', icon: '\u2668' },
        { key: 'streak_100', title: 'Hundred days', note: 'A 100-day streak', icon: '\u2668' },
        { key: 'streak_365', title: 'A full year', note: 'A 365-day streak', icon: '\u2668' },
        { key: 'shield_saved', title: 'Close call', note: 'A streak saver covers a missed day', icon: '\u26E8' }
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
        .xp-toast .icon.is-badge { width: 56px; border: 0; border-radius: 0; background: none; }
        .xp-toast .rank-ico-toast { display: block; width: 56px; height: 42px; object-fit: cover; }
        .xp-toast .name { display: block; font-size: 0.98rem; font-weight: 600; }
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
    // The live region is on the page from the start: one made together with
    // its first words is not always read out (as toast.js notes).
    if (document.body) ensureToastHolder();
    else document.addEventListener('DOMContentLoaded', ensureToastHolder, { once: true });

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    // Minecraft's toast: the thing you earned as the heading, then what kind of
    // thing it is and what it was worth on one quiet line under it. `icon` is
    // markup: a mark, or a rank's badge (ranks.js badgeHtml).
    function toast({ label, name, gain, icon, gold }) {
        if (quiet) {
            document.dispatchEvent(new CustomEvent('brotein:xp', { detail: { label, name, gain, icon, gold } }));
            return;
        }
        if (!document.body) return;
        const holder = ensureToastHolder();
        const el = document.createElement('div');
        el.className = 'xp-toast' + (gold ? ' is-gold' : '');
        const badge = /^<img\b/.test(String(icon || ''));
        // The name and the label keep spans of their own so i18n.js still
        // translates them; the icon is decoration (its glyph is not read out).
        el.innerHTML = `<span class="icon${badge ? ' is-badge' : ''}" aria-hidden="true">${icon || '\u2726'}</span>
            <span>
                <span class="name">${escapeHtml(name)}</span>
                <span class="gain"><span>${escapeHtml(label)}</span>${gain ? ` \u00b7 ${escapeHtml(gain)}` : ''}</span>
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
        // checking it first meant points were silently never granted in that case.
        const local = readUser();
        if (local && local.guest) return null;

        const { data: { session } } = await db.auth.getSession();
        if (!session) return null;
        return { db, session };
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

    // Your achievements as they are now (claim() reads them after it has paid).
    async function readProgress(ctx) {
        const { data } = await ctx.db
            .from('profiles')
            .select('achievements')
            .eq('id', ctx.session.user.id)
            .maybeSingle();
        return { achievements: data?.achievements || {} };
    }

    // ---- rank points --------------------------------------------------------
    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);

    function fill(template, values) {
        return t(template).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
    }

    const num = (n) => Math.max(0, Math.round(Number(n) || 0)).toLocaleString(window.BroteinI18n ? window.BroteinI18n.getLanguage() : undefined);

    // "+8 RP" ("+8 pts" in Spanish and French): ranks.js's, or the same
    // templates when a page does not load it (the intro).
    function points(n, opts) {
        if (window.BroteinRanks) return window.BroteinRanks.points(n, opts);
        return fill(opts && opts.plus ? '+{n} RP' : '{n} RP', { n: num(n) });
    }

    // A higher best rank this season (grant_workout_done_xp's best_before and
    // best): "New rank" with the rank's badge and how far the next one is.
    // Only ever up: a rank lost, or Olympian (a place that moves without you
    // doing anything), gets no toast. Duels settle on the server, so they
    // never pass through here.
    async function announceRank(paid) {
        const ranks = window.BroteinRanks;
        if (!ranks || !paid || !paid.best || ranks.index(paid.best) <= ranks.index(paid.best_before)) return;
        const mine = await ranks.myRank({ fresh: true });
        let gain = '';
        if (mine && mine.rank === 'olympian' && mine.position) {
            gain = fill('#{n} in the top 100', { n: num(mine.position) });
        } else if (mine && mine.next && mine.next.rank) {
            gain = fill('{n} RP to {rank}', { n: num(mine.next.need), rank: t(ranks.name(mine.next.rank)) });
        }
        setTimeout(() => toast({
            label: 'New rank',
            name: ranks.name(paid.best),
            gain,
            icon: ranks.badgeHtml(paid.best, { width: 56, height: 42, cls: 'rank-ico-toast' }),
            gold: true
        }), RANK_TOAST_DELAY);
    }

    // A workout day: grant_workout_done_xp settles your rank and says what this
    // day added ({xp, best_before, best, ...}: 8 with sets, 1 ticked off, 20
    // more on the day that keeps the week). Returns that answer.
    async function grantWorkout(logDate) {
        try {
            const ctx = await getSessionAndDb();
            if (!ctx) return undefined;
            const { data: paid, error } = await ctx.db.rpc('grant_workout_done_xp', { p_log_date: logDate });
            if (error) throw error;
            const gained = Math.round(Number(paid && paid.xp) || 0);
            if (gained > 0) toast({ label: 'Session done', name: points(gained, { plus: true }), gain: '', icon: '\u2714' });
            // The page gets the answer at once; the rank toast follows by itself.
            announceRank(paid).catch((error) => console.warn('New rank toast failed:', error.message));
            return paid;
        } catch (error) {
            console.error('Workout RP failed:', error.message);
            return undefined;
        }
    }

    // Asks the server to check every achievement and stamp the new ones. Cheap
    // enough to call after anything that might have earned one; the conditions
    // are all evaluated in SQL, so the page never asserts what it has done.
    async function claim() {
        try {
            const ctx = await getSessionAndDb();
            if (!ctx) return [];

            const { data, error } = await ctx.db.rpc('claim_achievements');
            if (error) throw error;

            const won = Array.isArray(data) ? data : [];
            if (!won.length) return [];

            const after = await readProgress(ctx);
            // Pages that show your achievements themselves redraw from this.
            document.dispatchEvent(new CustomEvent('brotein:claimed', { detail: { won, achievements: after.achievements } }));

            won.forEach((item, i) => {
                const known = ACHIEVEMENTS.find((a) => a.key === item.key);
                setTimeout(() => toast({
                    label: 'Achievement unlocked',
                    name: item.title || (known && known.title) || item.key,
                    gain: '',
                    icon: (known && known.icon) || '\u2726',
                    gold: true
                }), i * 700);
            });
            return won;
        } catch (error) {
            console.error('Claiming achievements failed:', error.message);
            return [];
        }
    }

    // The names keep their XP-days spelling (the SQL functions are named so);
    // the first plans and full weeks pay nothing now, so they make no toast:
    // the week call still records the week, which two achievements count.
    window.BroteinXP = {
        ACHIEVEMENTS,
        earnedList,
        nextUp,
        toast,
        quiet: (on) => { quiet = on !== false; },
        claim,
        recordPlanGoal: (goal) => callQuiet('record_plan_goal', { p_goal: goal }),
        grantFirstPlanXp: () => callQuiet('grant_first_plan_xp'),
        grantFirstFoodPlanXp: () => callQuiet('grant_first_food_plan_xp'),
        grantWorkoutDoneXp: (logDate) => grantWorkout(logDate),
        grantWeekCompleteXp: (weekStart) => callQuiet('grant_week_complete_xp', { p_week_start: weekStart })
    };
})();
