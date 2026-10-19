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

    // Monday of this week, at midnight.
    function mondayOf(date) {
        const monday = new Date(date);
        monday.setHours(0, 0, 0, 0);
        monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
        return monday;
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

    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);

    // Text with numbers in it, translated as a whole (i18n.js matches whole
    // strings, so "Day 2 of 4" is built from "Day {n} of {total}").
    function fill(template, values) {
        return t(template).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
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
    let lastStreak;
    // i18n.js is deferred, so its own languagechange listener (the one that
    // switches the translations) runs after this one: redraw once it has.
    document.addEventListener('languagechange', () => setTimeout(() => {
        if (lastTraining) renderTraining(...lastTraining);
        if (lastStreak !== undefined) window.BroteinStreak.renderChain($('streakCard'), lastStreak, { sheet: true });
    }));

    // This week, Monday to Sunday, as the plan lays it out after any moves in
    // the calendar: each day's session (none on a rest day), its number in
    // the plan, and whether a workout was logged that day.
    function weekOf(planRow, overrides, doneDays, moves) {
        const schedule = weeklyScheduleFromRow(planRow, overrides);
        const monday = mondayOf(new Date());
        const todayKey = dayKey(new Date());
        return schedule.map((slot, i) => {
            const date = new Date(monday);
            date.setDate(monday.getDate() + i);
            const key = dayKey(date);
            const day = { date, today: key === todayKey, past: key < todayKey, done: doneDays.has(key), session: null, number: null, moved: false };
            // A session moved in the calendar lands on a rest day, and the day
            // it came from is free. It keeps its number from the plan.
            const movedIn = moves.find((m) => m.rescheduled_date === key && m.session_data);
            if (movedIn) {
                const same = schedule.find((s) => s.type === 'training' && s.session.title === movedIn.session_data.title);
                return { ...day, session: withPlanSwaps(movedIn.session_data, planRow), number: same ? same.dayNumber : null, moved: true };
            }
            if (slot.type !== 'training' || moves.some((m) => m.original_date === key)) return day;
            return { ...day, session: slot.session, number: slot.dayNumber };
        });
    }

    // What today asks of you, as the first task: the session, a rest day or
    // "build a plan", with this week's days under it.
    function renderTraining(planRow, overrides, doneDays, moves) {
        lastTraining = [planRow, overrides, doneDays, moves];
        if (!planRow) {
            setTraining({ kind: 'none', title: 'No plan yet', detail: 'Answer nine questions and your week is built for you.', href: 'plan.html', done: false });
            return;
        }
        // Hand-picked plans name their days after body parts ("Back"), which
        // the translator would otherwise read as the navigation word.
        const custom = planRow.answers?.kind === 'custom';
        const named = (session) => String((custom ? session.title : t(session.title)) || '');
        const lang = window.BroteinI18n ? window.BroteinI18n.getLanguage() : undefined;
        const weekday = (date) => date.toLocaleDateString(lang, { weekday: 'long' });
        const days = weekOf(planRow, overrides, doneDays, moves);
        const index = days.findIndex((day) => day.today);
        const today = days[index];
        // The row of days on the card (drawn by tasks.js). A session without
        // a number (moved from an older plan) shows its first letter.
        const week = days.map((day) => ({
            short: day.date.toLocaleDateString(lang, { weekday: 'short' }),
            long: weekday(day.date),
            label: day.session ? String(day.number || named(day.session).charAt(0).toUpperCase()) : '',
            title: day.session ? named(day.session) : '',
            session: Boolean(day.session),
            done: day.done,
            today: day.today,
            past: day.past
        }));
        if (!today.session) {
            const next = days.slice(index + 1).find((day) => day.session);
            setTraining({
                kind: 'rest',
                title: 'Rest day',
                detail: next ? fill('Next: {session}, {day}', { session: named(next.session), day: weekday(next.date) }) : 'Recovery is part of the plan.',
                href: 'calendar.html',
                done: false,
                week
            });
            return;
        }
        const session = today.session;
        setTraining({
            kind: 'training',
            title: session.title,
            noTranslate: custom,
            kicker: today.moved ? 'Moved here' : fill('Day {n} of {total}', { n: today.number, total: planRow.days }),
            detail: today.done ? 'Workout done'
                : session.minutes ? fill('{n} exercises, {m} min', { n: session.exercises.length, m: session.minutes })
                : fill('{n} exercises', { n: session.exercises.length }),
            href: 'workout.html',
            done: today.done,
            week
        });
    }

    async function start() {
        $('todayLabel').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
        if (!db) return;
        const { data: { session } } = await db.auth.getSession();
        if (!session) return;   // gate.js is already sending them to log in
        const user = session.user;
        renderStreak();   // needs nothing below; asked for alongside it

        const monday = mondayOf(new Date());
        const sunday = new Date(monday);
        sunday.setDate(monday.getDate() + 6);
        const [profileRes, planRes, logsRes, movesRes] = await Promise.all([
            db.from('profiles').select('name, training_day_overrides').eq('id', user.id).maybeSingle(),
            db.from('workout_plans').select('*').eq('user_id', user.id).maybeSingle(),
            // This week's workouts, for the row of days on the training card.
            db.from('calendar_logs').select('log_date, workout_done').eq('user_id', user.id)
                .gte('log_date', dayKey(monday)).lte('log_date', dayKey(sunday)),
            // Moves that land this week or later; one that left a day of this
            // week is among them.
            db.from('calendar_reschedules').select('original_date, rescheduled_date, session_data')
                .eq('user_id', user.id).gte('rescheduled_date', dayKey(monday))
        ]);

        const profile = profileRes.data || {};
        $('greeting').textContent = greeting(profile.name || user.user_metadata?.name);

        const doneDays = new Set((logsRes.data || []).filter((l) => l.workout_done).map((l) => l.log_date));
        const planRow = planRes.data || null;
        const overrides = Array.isArray(profile.training_day_overrides) ? profile.training_day_overrides : null;
        await ready;
        renderTraining(planRow, overrides, doneDays, movesRes.data || []);
    }

    // The streak as a chain of the last ten days, above today's tasks, with
    // what to do about it today. Worked out on the server, so this only draws
    // the answer. The card opens a sheet that says what each day was.
    async function renderStreak() {
        if (!window.BroteinStreak) return;
        const streak = await window.BroteinStreak.mine();
        // The weekday letters and the numbers in the text need i18n.js.
        await ready;
        lastStreak = streak;
        window.BroteinStreak.renderChain($('streakCard'), streak, { sheet: true });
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
