// The logged-in home: today's tasks (training first, drawn by tasks.js) and
// your streak, then your friends' feed. Social interactions come from
// social-feed.js, the rail from rail.js; this file works out today's training
// and the streak.
(function () {
    const db = window.broteinSupabase;
    const $ = (id) => document.getElementById(id);

    function dayKey(date) {
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    }

    function greeting(name) {
        const hour = new Date().getHours();
        const part = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
        const first = String(name || '').trim().split(/\s+/)[0];
        return first ? `${part}, ${first}` : part;
    }

    // A session moved in the calendar is a snapshot from the day it was moved,
    // so exercise swaps saved since then are laid over it (plan-engine.js).
    function withPlanSwaps(session, planRow) {
        // Even with no swaps left, a snapshot taken while one was on goes back
        // to the plan's own lines.
        if (!session || typeof applyExerciseSwaps !== 'function') return session;
        return applyExerciseSwaps(session, (planRow && planRow.exercise_swaps) || null);
    }

    // Text with numbers in it, translated as a whole (i18n.js matches whole
    // strings, so "Day 2 of 4" is built from "Day {n} of {total}").
    function fill(template, values) {
        const text = window.BroteinI18n ? window.BroteinI18n.t(template) : template;
        return text.replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
    }

    function setTraining(info) {
        if (window.BroteinTasks) window.BroteinTasks.setTraining(info);
    }

    // i18n.js is deferred, so it may not have run yet when the plan answers
    // come back (at once, from a cache): wait for it. Redrawn when the
    // language changes, since the text has numbers filled in.
    const ready = new Promise((resolve) => {
        if (document.readyState !== 'loading') resolve();
        else document.addEventListener('DOMContentLoaded', resolve, { once: true });
    });
    let lastTraining = null;
    document.addEventListener('languagechange', () => { if (lastTraining) renderTraining(...lastTraining); });

    // What today asks of you, as the first task: the session, a rest day or
    // "build a plan".
    function renderTraining(planRow, overrides, doneToday, moves) {
        lastTraining = [planRow, overrides, doneToday, moves];
        if (!planRow) {
            setTraining({ kind: 'none', title: 'No plan yet', detail: 'Answer nine questions and your week is built for you.', href: 'plan.html', done: false });
            return;
        }
        let slot = weeklyScheduleFromRow(planRow, overrides)[(new Date().getDay() + 6) % 7];
        // A session moved in the calendar lands on a rest day, and the day it
        // came from is free: today follows the move, not just the weekly plan.
        const todayKey = dayKey(new Date());
        const movedIn = (moves || []).find((m) => m.rescheduled_date === todayKey && m.session_data);
        if (movedIn) slot = { type: 'training', session: withPlanSwaps(movedIn.session_data, planRow), moved: true };
        else if ((moves || []).some((m) => m.original_date === todayKey)) slot = { type: 'rest' };
        if (!slot || slot.type !== 'training') {
            setTraining({ kind: 'rest', title: 'Rest day', detail: 'Recovery is part of the plan.', href: 'calendar.html', done: false });
            return;
        }
        const session = slot.session;
        setTraining({
            kind: 'training',
            title: session.title,
            // Hand-picked plans name their days after body parts ("Back"),
            // which the translator would otherwise read as the navigation word.
            noTranslate: planRow.answers?.kind === 'custom',
            kicker: slot.moved ? 'Moved here' : fill('Day {n} of {total}', { n: slot.dayNumber, total: planRow.days }),
            detail: doneToday ? 'Workout done'
                : session.minutes ? fill('{n} exercises, {m} min', { n: session.exercises.length, m: session.minutes })
                : fill('{n} exercises', { n: session.exercises.length }),
            href: 'workout.html',
            done: Boolean(doneToday)
        });
    }

    async function start() {
        $('todayLabel').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
        if (!db) return;
        const { data: { session } } = await db.auth.getSession();
        if (!session) return;   // gate.js is already sending them to log in
        const user = session.user;
        renderStreak();   // needs nothing below; asked for alongside it

        const [profileRes, planRes, logsRes, movesRes] = await Promise.all([
            db.from('profiles').select('name, training_day_overrides').eq('id', user.id).maybeSingle(),
            db.from('workout_plans').select('*').eq('user_id', user.id).maybeSingle(),
            db.from('calendar_logs').select('log_date, workout_done').eq('user_id', user.id).eq('log_date', dayKey(new Date())),
            // Moves that land today or later; one that left today is among them.
            db.from('calendar_reschedules').select('original_date, rescheduled_date, session_data')
                .eq('user_id', user.id).gte('rescheduled_date', dayKey(new Date()))
        ]);

        const profile = profileRes.data || {};
        $('greeting').textContent = greeting(profile.name || user.user_metadata?.name);

        const logs = logsRes.data || [];
        const planRow = planRes.data || null;
        const overrides = Array.isArray(profile.training_day_overrides) ? profile.training_day_overrides : null;
        await ready;
        renderTraining(planRow, overrides, logs.some((l) => l.log_date === dayKey(new Date()) && l.workout_done), movesRes.data || []);
    }

    // The streak as a chain of the last ten days, above today's tasks, with
    // what to do about it today. Worked out on the server, so this only draws
    // the answer.
    async function renderStreak() {
        if (!window.BroteinStreak) return;
        const streak = await window.BroteinStreak.mine();
        window.BroteinStreak.renderChain($('streakCard'), streak);
        if (!streak) return;

        const risk = window.BroteinStreak.riskText(streak);
        const line = $('streakRisk');
        if (line && risk && (streak.today === 'pending' || streak.today === 'holiday')) {
            line.textContent = risk;
            line.hidden = false;
        }
    }

    start();
})();
