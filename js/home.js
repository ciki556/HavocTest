// The logged-in home (HAVOC orange): the greeting (your face, the date, the
// bell), the rank card, today's training (tasks.js), the duel (duels.js), the
// events (events.js), the streak card (this week's chain), the private "Your
// month" (month-calendar.js), then friends. The cards are drawn by
// home-cards.js; the bell and the friends who trained today are home-social.js's;
// social interactions come from social-feed.js, the menu from
// havoc-dock.js. This file asks for the data: your rank, today's training,
// the streak, the month, the events and the duel.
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

    // A session moved in the calendar is a snapshot from the day it was moved,
    // so exercise swaps saved since then are laid over it (plan-engine.js).
    function withPlanSwaps(session, planRow) {
        // Even with no swaps left, a snapshot taken while one was on goes back
        // to the plan's own lines.
        if (!session || typeof applyExerciseSwaps !== 'function') return session;
        if (typeof liveMovedSession === 'function') return liveMovedSession(session, planRow);
        return applyExerciseSwaps(session, (planRow && planRow.exercise_swaps) || null);
    }

    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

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
    let firePending = false;   // the streak fire is still to play: the chip stays gray until it does
    // i18n.js is deferred, so its own languagechange listener (the one that
    // switches the translations) runs after this one: redraw once it has.
    document.addEventListener('languagechange', () => setTimeout(() => {
        if (lastTraining) renderTraining(...lastTraining);
        if (lastStreak !== undefined) { drawStreakBadge(); reelKey = ''; drawReel(); }
        drawHello();
        if (window.HomeSocial) window.HomeSocial.redraw();
    }));

    // This week, Monday to Sunday, as the plan lays it out after any moves in
    // the calendar: each day's session (none on a rest day), its number in
    // the plan, and whether a workout was logged that day. A plan made this
    // week asked nothing of the days before it was made, so one of those
    // without a workout has no session (a dot, not a missed day).
    function weekOf(planRow, overrides, doneDays, moves) {
        const schedule = weeklyScheduleFromRow(planRow, overrides);
        const monday = mondayOf(new Date());
        const todayKey = dayKey(new Date());
        const made = new Date(planRow.created_at);
        const madeKey = Number.isNaN(made.getTime()) ? '' : dayKey(made);
        return schedule.map((slot, i) => {
            const date = new Date(monday);
            date.setDate(monday.getDate() + i);
            const key = dayKey(date);
            const day = { date, today: key === todayKey, past: key < todayKey, done: doneDays.has(key), session: null, number: null, moved: false };
            if (key < madeKey && !day.done) return day;
            // A session moved in the calendar lands on a rest day, and the day
            // it came from is free. It keeps its number from the plan.
            const movedIn = moves.find((m) => m.rescheduled_date === key && m.session_data);
            if (movedIn) {
                const movedTitle = movedIn.session_data.baseTitle || movedIn.session_data.title;
                const same = schedule.find((s) => s.type === 'training' && (s.session.baseTitle || s.session.title) === movedTitle);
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
            setTraining({ kind: 'none', title: 'No plan yet', detail: 'Answer nine questions and your week is built for you.', href: '/html/plan.html', done: false });
            return;
        }
        // Day titles stay English: some ('Legs', 'Arms', 'Back') match words
        // i18n.js translates elsewhere, and a half-translated week reads worse.
        const named = (session) => String(session.title || '');
        const lang = window.BroteinI18n ? window.BroteinI18n.getLanguage() : undefined;
        const weekday = (date) => date.toLocaleDateString(lang, { weekday: 'long' });
        const days = weekOf(planRow, overrides, doneDays, moves);
        const index = days.findIndex((day) => day.today);
        const today = days[index];
        // The row of days on the card (drawn by tasks.js). A session without
        // a number (moved from an older plan) shows its first letter.
        const week = days.map((day) => ({
            short: day.date.toLocaleDateString(lang, { weekday: 'short' }),
            narrow: day.date.toLocaleDateString(lang, { weekday: 'narrow' }),
            long: weekday(day.date),
            label: day.session ? String(day.number || named(day.session).charAt(0).toUpperCase()) : '',
            title: day.session ? named(day.session) : '',
            session: Boolean(day.session),
            done: day.done,
            today: day.today,
            past: day.past
        }));
        // The next session after today this week, for the rest and done views.
        const nextDay = days.slice(index + 1).find((day) => day.session && !day.done);
        const next = nextDay ? {
            weekday: weekday(nextDay.date),
            title: named(nextDay.session),
            detail: sizeText(nextDay.session),
            tomorrow: days.indexOf(nextDay) === index + 1
        } : null;
        // How far through the week's sessions you are, for the rest day's line.
        const progress = {
            total: days.filter((day) => day.session).length,
            done: days.filter((day) => day.session && day.done).length
        };
        if (!today.session) {
            setTraining({
                kind: 'rest',
                progress,
                title: 'Rest day',
                detail: next ? fill('Next: {session}, {day}', { session: next.title, day: next.weekday }) : 'Recovery is part of the plan.',
                href: '/html/calendar.html',
                done: false,
                week,
                next
            });
            return;
        }
        const session = today.session;
        const lines = (session.exercises || []).map((line) => {
            const parsed = parseExerciseLine(line);
            return { name: parsed.name, sets: Number(parsed.sets) || 0, scheme: parsed.target ? `${parsed.sets} × ${parsed.target}` : '' };
        });
        setTraining({
            kind: 'training',
            title: session.title,
            exercises: lines.map((line) => line.name),
            lines,
            noTranslate: true,
            kicker: today.moved ? t('Moved here') : fill('Day {n} of {total}', { n: today.number, total: planRow.days }),
            detail: today.done ? 'Workout done' : sizeText(session),
            minutes: Number(session.minutes) || 0,
            href: '/html/workout.html',
            done: today.done,
            week,
            next
        });
        if (!today.done) loadHistory(lines.map((line) => line.name));
        else loadGoalHit(lines.map((line) => line.name));
    }

    // "6 exercises, 36 min": how big a session is.
    function sizeText(session) {
        const n = (session.exercises || []).length;
        return session.minutes ? fill('{n} exercises, {m} min', { n, m: session.minutes }) : fill('{n} exercises', { n });
    }

    // What you lifted the last time you did each of today's exercises (the
    // heaviest set of that day), for the goal line and the list. Read only;
    // without it (an error, or never done) the hero just leaves the goal out.
    const HISTORY_WEEKS = 6;
    let historyAsked = '';
    // The sets of these exercises from HISTORY_WEEKS back up to `until`
    // (a day key), newest first. Read only; null on an error (warned).
    async function setsUntil(names, until) {
        const since = new Date();
        since.setDate(since.getDate() - HISTORY_WEEKS * 7);
        let data = null;
        let error = null;
        try {
            ({ data, error } = await db.from('set_logs')
                .select('exercise, log_date, weight_kg, reps')
                .eq('user_id', currentUser.id)
                .in('exercise', names)
                .gte('log_date', dayKey(since))
                .lte('log_date', until)
                .order('log_date', { ascending: false }));
        } catch (thrown) {
            error = thrown;
        }
        if (error) {
            console.warn('Could not load what you lifted last time:', error.message);
            return null;
        }
        return data || [];
    }
    // The heaviest set (more reps on a tie) of the newest day of each
    // exercise among the rows, skipping rows the test leaves out.
    const better = (a, b) => !b || a.kg > b.kg || (a.kg === b.kg && a.reps > b.reps);
    function heaviestOfNewestDay(rows, keep) {
        const last = {};
        rows.forEach((row) => {
            const set = { kg: Number(row.weight_kg), reps: Number(row.reps), date: row.log_date };
            if (!(set.kg > 0) || !(set.reps > 0) || !keep(row)) return;
            const seen = last[row.exercise];
            if (seen && seen.date !== row.log_date) return;   // only the newest day counts
            if (better(set, seen)) last[row.exercise] = set;
        });
        return last;
    }
    async function loadHistory(names) {
        const key = names.join('\n');
        if (!db || !currentUser || !names.length || key === historyAsked) return;
        historyAsked = key;
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const rows = await setsUntil(names, dayKey(yesterday));
        if (!rows) return;
        const last = heaviestOfNewestDay(rows, () => true);
        if (window.BroteinTasks && window.BroteinTasks.setHistory) window.BroteinTasks.setHistory(last);
    }
    // On a finished day: the first of today's exercises whose heaviest set
    // today beat the heaviest of the last time before, for the done hero's
    // "Goal hit" line. Nothing beaten (or an error): the line stays out.
    async function loadGoalHit(names) {
        const key = 'done\n' + names.join('\n');
        if (!db || !currentUser || !names.length || key === historyAsked) return;
        historyAsked = key;
        const todayKey = dayKey(new Date());
        const rows = await setsUntil(names, todayKey);
        if (!rows) return;
        const now = heaviestOfNewestDay(rows, (row) => row.log_date === todayKey);
        const before = heaviestOfNewestDay(rows, (row) => row.log_date !== todayKey);
        const name = names.find((n) => now[n] && before[n] && better(now[n], before[n]));
        const hit = name ? { exercise: name, kg: now[name].kg, reps: now[name].reps } : null;
        if (window.BroteinTasks && window.BroteinTasks.setGoalHit) window.BroteinTasks.setGoalHit(hit);
    }

    // ---- the top of Home ---------------------------------------------------
    // The greeting (your face, the date, "Hi, name", friends who trained today
    // and the bell), then the rank card. Once the rank card has gone under the
    // top edge a compact bar drops in: your face, your streak, your rank and
    // the bell.
    const bar = $('helloBar');
    const lang = () => (window.BroteinI18n ? window.BroteinI18n.getLanguage() : undefined);
    let greetName = '';

    // "MONDAY, 26/10" (the caps come from CSS) and "Hi, Andrija".
    function drawGreeting() {
        const now = new Date();
        const date = `${now.toLocaleDateString(lang(), { weekday: 'long' })}, ${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}`;
        $('hbDate').textContent = date;
        $('hbHi').textContent = greetName ? fill('Hi, {name}', { name: greetName }) : t('Hi');
    }

    // ---- your rank (ranks.js, drawn by home-cards.js) ----
    // The rank card and the compact bar's chip: your rank with its division,
    // your RP and the climb to the next division; a lock and the time left
    // while Ranked is locked; the placement workouts before your first rank.
    // Every word and number come from BroteinRanks.status(). Hidden until the
    // rank has answered, and for good when it does not.
    const RANK_STALE_MS = 60000;   // shown again after this long, the rank is asked for again
    let rank = null;      // the newest my_rank() answer
    let rankAt = 0;       // when it came

    const rankStatus = () => (rank && window.BroteinRanks && typeof window.BroteinRanks.status === 'function' ? window.BroteinRanks.status(rank) : null);

    function drawRank() {
        drawRankExtras();
        if (!window.HomeCards) return;
        const drawn = window.HomeCards.rank($('helloRank'), $('barRank'), rankStatus(), rank);
        if (drawn) countRpUp();
        compact();
    }

    // ---- what the rank adds to Home ------------------------------------------
    // The "+8 RP" tile on today's training (not while Ranked is locked) and
    // the RP line under the streak card. All numbers come from my_rank().
    const fmtNum = (n) => Math.max(0, Math.round(Number(n) || 0)).toLocaleString(lang());
    // "8 RP" never breaks between the number and RP (no lone "RP." on a line).
    const keepRp = (text) => text.replace(/(\d) RP\b/g, '$1\u00A0RP');
    function rankLine() {
        const status = rankStatus();
        if (!status) return null;
        const perWorkout = Math.round(Number(rank.rules && rank.rules.workout_sets)) || 0;
        if (status.state === 'locked') {
            return { icon: 'lock', lead: [t('Ranked'), status.value].filter(Boolean).join(' '), rest: t('The lifts you log now set your first rank.') };
        }
        if (status.state === 'unplaced') {
            const needed = Math.round(Number(rank.rules && rank.rules.placement)) || 0;
            return {
                icon: 'lightning', lead: fill('Placement {value}', { value: status.value }),
                rest: needed ? fill('After {n} workouts your first rank is set from your lifts.', { n: needed }) : ''
            };
        }
        return {
            icon: 'lightning',
            lead: status.need > 0 && status.nextLabel ? keepRp(fill('{n} RP to {next}', { n: fmtNum(status.need), next: status.nextLabel })) : status.label || status.title,
            rest: perWorkout ? keepRp(fill('Every logged workout adds {n} RP.', { n: perWorkout })) : ''
        };
    }
    function drawRankExtras() {
        const status = rankStatus();
        const perWorkout = Math.round(Number(rank && rank.rules && rank.rules.workout_sets)) || 0;
        if (window.BroteinTasks && window.BroteinTasks.setRp) {
            window.BroteinTasks.setRp(status && status.state !== 'locked' && perWorkout > 0 ? perWorkout : null);
        }
        drawReel();
    }

    // ---- after a finished workout: the RP counts up on the card, once ----------
    // workout.html leaves sessionStorage['brotein_workout_finished'] = JSON
    // { date, at, streak, xp } (xp = the RP that workout added). Home plays the
    // count the first time it shows after that finish, from rank.rp - xp (or the
    // RP it showed before), never on a plain visit. The flag
    // brotein_rp_lit_<date> keeps it to one time. The older key
    // brotein_just_finished is still read as a fallback.
    const RP_SEEN_KEY = 'brotein_home_rp';
    const FINISHED_KEYS = ['brotein_workout_finished', 'brotein_just_finished'];
    function readStore(store, key) {
        try { return store.getItem(key); } catch (error) { return null; }
    }
    function writeStore(store, key, value) {
        try { store.setItem(key, value); } catch (error) { /* private mode: it may play again */ }
    }
    function justFinished() {
        const raw = FINISHED_KEYS.map((key) => readStore(sessionStorage, key)).find(Boolean);
        if (!raw) return null;
        let info = {};
        try { info = JSON.parse(raw); } catch (error) { info = { date: raw }; }
        if (!info || typeof info !== 'object') info = {};
        const today = dayKey(new Date());
        if (info.date && String(info.date).slice(0, 10) !== today && raw !== '1') return null;
        return info;
    }
    function countRpUp() {
        if (!rank || !currentUser || !window.BroteinRanks) return;
        const status = rankStatus();
        if (!status || status.state !== 'placed') return;
        const now = Math.max(0, Math.round(Number(rank.rp) || 0));
        const key = `${RP_SEEN_KEY}:${currentUser.id}`;
        const before = Number(readStore(localStorage, key));
        writeStore(localStorage, key, String(now));
        const done = justFinished();
        const litKey = `brotein_rp_lit_${dayKey(new Date())}`;
        if (!done || readStore(sessionStorage, litKey)) return;
        const gained = typeof done.xp === 'number' && Number.isFinite(done.xp) ? done.xp : null;
        const from = gained !== null ? now - gained : Number.isFinite(Number(done.rpFrom)) ? Number(done.rpFrom) : before;
        if (!Number.isFinite(from) || from <= 0 || from >= now || !window.HM) return;
        writeStore(sessionStorage, litKey, '1');
        window.HomeCards.rankCountUp($('helloRank'), from, now, status);
    }

    // Keeps an answer and when it came. True when it is a new one.
    function keepRank(mine) {
        if (!mine || mine === rank) return false;
        rank = mine;
        rankAt = Date.now();
        return true;
    }
    // ranks.js announces every answer that arrives, whichever script asked,
    // and the same one again while Ranked is locked (its countdown has moved
    // on). The words need i18n.js.
    document.addEventListener('brotein:rank', (event) => {
        const mine = event.detail && event.detail.mine;
        if (!mine) return;
        keepRank(mine);
        ready.then(drawRank);
    });
    // The answer comes back through brotein:rank; one that arrived before
    // this script was listening is taken from the call itself.
    function askRank(fresh) {
        if (!window.BroteinRanks) return;
        window.BroteinRanks.myRank({ fresh }).then((mine) => {
            if (keepRank(mine)) ready.then(drawRank);
        });
    }
    // RP changes on other pages and on the server (a workout, a duel that
    // ended, a skipped day, the lock ending), so Home asks again on the ways
    // back to it: the Back button, and the app or tab shown again after a
    // while. By the device's clock on purpose: a phone that slept counts.
    window.addEventListener('pageshow', (event) => { if (event.persisted) askRank(true); });
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible' || !rank) return;
        if (Date.now() - rankAt > RANK_STALE_MS) askRank(true);
    });

    // Your streak in the compact bar, the flame and the count, gray until
    // today is done, from the same answer as the streak card. Tapping it
    // opens the streak sheet.
    function drawStreakChip(n) {
        if (!window.HomeCards) return;
        const s = lastStreak;
        // While the fire is still to play the chip shows the morning count.
        const count = n != null ? n : firePending && s ? Math.max(0, (Number(s.current) || 0) - 1) : undefined;
        window.HomeCards.streakChip($('barStreak'), s, Boolean(s && s.today === 'done' && !firePending), count);
    }
    $('barStreak').addEventListener('click', (event) => {
        if (lastStreak) window.BroteinStreak.openSheet(lastStreak, event.currentTarget);
    });

    function drawHello() {
        drawGreeting();
        drawStreakChip();
        // rail.js puts data-avatar on the face, and i18n.js leaves those
        // alone, so its label is translated here.
        $('topAvatar').setAttribute('aria-label', t('Your profile'));
        $('topAvatar').title = t('Your profile');
        drawRank();
    }

    // The small face copies the big one, which rail.js fills in and
    // avatars.js draws (the initials stay until it has).
    function copyFace() {
        const face = $('topAvatar');
        const small = $('barAvatar');
        if (!face.dataset.avatar || small.dataset.avatar === face.dataset.avatar) return;
        if (!face.querySelector('svg')) small.textContent = face.textContent;
        small.dataset.avatar = face.dataset.avatar;
    }
    new MutationObserver(copyFace).observe($('topAvatar'), { attributes: true, attributeFilter: ['data-avatar'] });

    // The compact bar is in once the rank card's bottom (the greeting's,
    // while the rank is hidden) has gone under the bar's top edge. While the
    // page is still opening the bar comes in without the slide, so a page
    // that opens scrolled has it there on the first frame.
    let barInset = 0;   // the bar's own padding for the notch
    function measureBar() {
        barInset = parseFloat(getComputedStyle(bar).paddingTop) || 0;
    }
    function compact() {
        const card = $('helloRank');
        const mark = card && !card.hidden ? card : $('hello');
        const on = mark.getBoundingClientRect().bottom < barInset;
        if (on === bar.classList.contains('is-on')) return;
        bar.classList.toggle('is-on', on);
        bar.setAttribute('aria-hidden', String(!on));
        bar.querySelectorAll('a, button').forEach((el) => { el.tabIndex = on ? 0 : -1; });
    }
    // Scroll events come once a frame, so the bar is right in the frame that
    // first shows the new position.
    window.addEventListener('scroll', compact, { passive: true });
    window.addEventListener('resize', () => {
        measureBar();
        compact();
    });
    // A moment after load, once the browser has put back where you were.
    window.addEventListener('load', () => setTimeout(() => bar.classList.remove('is-instant'), 250));
    if (document.fonts) document.fonts.ready.then(compact);

    drawHello();
    copyFace();
    measureBar();
    compact();
    // i18n.js is deferred: once it has run, the bits drawn with t() again.
    ready.then(drawHello);

    let currentUser = null;

    async function start() {
        if (!db) return;
        const { data: { session } } = await db.auth.getSession();
        if (!session) return;   // gate.js is already sending them to log in
        const user = session.user;
        currentUser = user;
        if (window.HomeSocial) window.HomeSocial.start(user);   // the bell's dot and, once i18n.js is in, the crew
        if (!greetName) greetName = String((user.user_metadata && user.user_metadata.name) || '').trim().split(/\s+/)[0] || '';
        drawGreeting();
        renderStreak();   // needs nothing below; asked for alongside it
        // A rank that arrived before the session was known was drawn without
        // the after-workout count (it needs the user): give it its chance now.
        if (rank) ready.then(countRpUp);
        askRank(false);
        loadEvents();
        attachPull();
        await loadTraining(user);
    }

    // Today's training: the plan, the moves and the logs since 1 January last
    // year (this week's for the training card, all of them for "Your month").
    // The duel is asked for once the card is drawn, so it never pushes the
    // page about.
    let monthData = null;   // { logs, plan, overrides, moves } for "Your month" and the streak chain
    async function loadTraining(user) {
        const monday = mondayOf(new Date());
        const sunday = new Date(monday);
        sunday.setDate(monday.getDate() + 6);
        const since = new Date(new Date().getFullYear() - 1, 0, 1);
        const [profileRes, planRes, logsRes, movesRes] = await Promise.all([
            db.from('profiles').select('name, created_at, training_day_overrides').eq('id', user.id).maybeSingle(),
            db.from('workout_plans').select('*').eq('user_id', user.id).maybeSingle(),
            db.from('calendar_logs').select('log_date, workout_done').eq('user_id', user.id)
                .gte('log_date', dayKey(since)).lte('log_date', dayKey(sunday)),
            // Moves that land this week or later; one that left a day of this
            // week is among them.
            db.from('calendar_reschedules').select('original_date, rescheduled_date, session_data')
                .eq('user_id', user.id).gte('rescheduled_date', dayKey(monday))
        ]);
        if (logsRes.error) console.warn('Could not load your workouts:', logsRes.error.message);

        const profile = profileRes.data || {};
        const logs = logsRes.data || [];
        const weekFrom = dayKey(monday);
        const doneDays = new Set(logs.filter((l) => l.workout_done && l.log_date >= weekFrom).map((l) => l.log_date));
        const planRow = planRes.data || null;
        const overrides = Array.isArray(profile.training_day_overrides) ? profile.training_day_overrides : null;
        const moves = movesRes.data || [];
        const meta = user.user_metadata || {};
        greetName = String(profile.name && profile.name !== 'Unknown' ? profile.name : meta.name || '').trim().split(/\s+/)[0] || '';
        monthData = { logs, plan: planRow, overrides, moves, joined: profile.created_at || user.created_at || null };
        await ready;
        try {
            drawGreeting();
            renderTraining(planRow, overrides, doneDays, moves);
            drawMonth();
            reelKey = '';
            drawReel();
        } finally {
            await loadDuel();   // under the training card, once it is drawn
        }
    }

    // ---- your month (month-calendar.js, private) ----------------------------
    // Only you see it: the days you trained, a month at a time, the saved days
    // from the streak, and a day's sets in a sheet.
    function drawMonth() {
        const el = $('hbMonth');
        if (!el || !monthData || !window.HomeCards || !currentUser) return;
        window.HomeCards.month(el, {
            logs: monthData.logs, plan: monthData.plan, overrides: monthData.overrides, moves: monthData.moves,
            history: lastStreak && lastStreak.history ? lastStreak.history : [],
            userId: currentUser.id, joined: monthData.joined, today: new Date()
        });
        $('hbMonthSection').hidden = false;
    }
    const plannedDays = () => (monthData && monthData.plan && window.BroteinMonth ? window.BroteinMonth.planner(monthData) : null);

    // ---- pull to refresh -----------------------------------------------------
    // Pulling the top of Home down asks again for what Home draws itself: the
    // rank, the streak, today's training, the duel, the crew and the events.
    // (The feed keeps itself fresh: social-feed.js polls it.)
    function refresh() {
        if (!currentUser) return Promise.resolve();
        askRank(true);
        loadEvents();
        if (window.HomeSocial) window.HomeSocial.loadCrew();
        historyAsked = '';
        return Promise.all([renderStreak(), loadTraining(currentUser)]);
    }
    const PULL_BLOCKERS = 'dialog[open], .sheet.is-open, .crew-sheet.is-open, .k-overlay:not([hidden]), .vdock.is-open, .dock-scrim.is-on, .m-crack';
    function attachPull() {
        if (!window.HM) return;
        window.HM.play('pull-refresh', $('main'), {
            load: refresh,
            rows: '.hb-duel, .events, .hb-streak, .hb-month',
            // Not while the bell, a sheet (the crew sheet too), a dialog, the
            // dock's fan or the crack is open.
            when: () => !(window.HomeSocial && window.HomeSocial.isBellOpen()) && !document.querySelector(PULL_BLOCKERS)
        });
    }

    // HAVOC's own icons in the page's static markup ([data-hv-icon]), and the
    // bell drawn with them (havoc-icons.js; Phosphor stays as the fallback).
    function paintIcons() {
        if (!window.FL_ICON) return;
        document.querySelectorAll('#main [data-hv-icon]').forEach((el) => {
            el.innerHTML = window.FL_ICON(el.getAttribute('data-hv-icon'));
        });
        document.querySelectorAll('.hello-bell > i.ph-bell').forEach((el) => {
            el.outerHTML = window.FL_ICON('bell');
        });
    }
    paintIcons();

    // ---- events (events.js) ---------------------------------------------------
    // What is on, under the duel, drawn by BroteinEvents into #events. With
    // nothing on, or if the list cannot be loaded, the section keeps the row
    // that says so (it is in home.html from the start).
    function loadEvents() {
        if (!window.BroteinEvents) return;
        window.BroteinEvents.mount($('events'), { today: dayKey(new Date()) })
            .catch((error) => console.warn('Could not show events on Home:', error));
    }

    // ---- duels (duels.js) ----------------------------------------------------
    // Friends' challenges and this week's duel (or last week's result, or next
    // week's) after the events, drawn by BroteinDuels into #duelHome. With no
    // duel, before the database update, or if the server fails, the holder
    // stays hidden and duels.js only warns in the console.
    function loadDuel() {
        if (!window.BroteinDuels) {
            syncDuel();
            return Promise.resolve();
        }
        return window.BroteinDuels.home($('duelHome'), { today: dayKey(new Date()) })
            .then((overview) => {
                syncDuel();
                playDuel(overview);
            })
            .catch((error) => {
                syncDuel();
                console.warn('Could not show the duel on Home:', error);
            });
    }

    // The Duel section's own head: duels.js's heading stays for screen readers
    // (its card is labelled by it) and its "Ends Sunday" moves to the head.
    // With nothing to show (no duel, no challenge, no friends yet) one row
    // invites you to find a rival.
    function syncDuel() {
        const holder = $('duelHome');
        const count = holder.querySelector('.todo-count');
        $('hbDuelAside').textContent = !holder.hidden && count ? count.textContent : '';
        $('hbRival').hidden = !holder.hidden && holder.innerHTML.trim() !== '';
    }
    new MutationObserver(syncDuel).observe($('duelHome'), { childList: true, attributes: true, attributeFilter: ['hidden'] });

    // The duel's moments: the score bars fill on the first show of this week's
    // card, and a won result cracks the screen the first time it is seen:
    // BroteinDuels.celebrate (duels.js), the same crack and once-key
    // (duel:<id> in brotein_crack_seen) as on the Duels page.
    let barsPlayed = false;
    function playDuel(overview) {
        const holder = $('duelHome');
        if (!window.HM || holder.hidden) return;
        if (!barsPlayed && holder.querySelector('.dt-score, .dc-score')) {
            barsPlayed = true;
            window.HM.play('duel-bars', holder);
        }
        const result = overview && overview.result;
        if (result && window.BroteinDuels && typeof window.BroteinDuels.celebrate === 'function') {
            window.BroteinDuels.celebrate(result);
        }
    }
    // Back on Home with the Back button: a challenge answered or a result seen
    // on Duels meanwhile is drawn as it is now.
    window.addEventListener('pageshow', (event) => { if (event.persisted) loadDuel(); });

    // The streak, worked out on the server: the streak card, the "Streak N"
    // chip on the done card (tasks.js draws it) and the compact bar's chip.
    // Tapping any of them opens the sheet that says what each day was.
    async function renderStreak() {
        if (!window.BroteinStreak) return;
        const streak = await window.BroteinStreak.mine();
        // The numbers in the text need i18n.js.
        await ready;
        lastStreak = streak;
        drawStreakBadge();
        drawReel();
        drawStreakChip();
        drawMonth();   // the saved days come from the streak
    }

    // ---- the streak card (orange) -------------------------------------------------
    // Gray until today's workout is done, then (once, the first time Home shows
    // after that finish) it catches fire and settles orange. The chain is this
    // week, Monday to Sunday, with the days still to come from the plan, and a
    // perfect week banded. Under the card: what today asks for, how a streak
    // starts, and the RP line from your rank. No saver counts (the shop has them).
    const icon = (name, cls) => (window.FL_ICON ? window.FL_ICON(name, cls) : '');
    const FIRE_KEY = 'brotein_fire_lit_';
    const FIRE_SEEN = 0.6;   // share of the card on screen before the fire starts
    let reelKey = '';
    function streakLines(s) {
        const current = Number(s.current) || 0;
        const line = rankLine();
        const risk = s.today === 'pending' && s.at_risk ? window.BroteinStreak.riskText(s) : '';
        const lead = current ? '' : !s.has_plan ? t(window.BroteinStreak.riskText(s)) : (Number(s.best) > 0 ? t('Today’s session starts a new streak.') : t('Your streak starts once today’s workout is done.'));
        return [
            risk ? { icon: 'warning', text: t(risk) } : null,
            lead ? { icon: 'flame', text: lead, quiet: true } : null,
            line ? { icon: line.icon, lead: line.lead, text: line.rest || line.lead, href: '/html/ranked.html', quiet: true } : null
        ];
    }
    function drawReel() {
        const reel = $('hbReel');
        const s = lastStreak;
        if (!reel || !s || !window.HomeCards) {
            if (reel && lastStreak === null) {
                reel.hidden = false;
                reel.innerHTML = `<p class="hb-streak-none">${escapeHtml(t('Your streak is not available right now.'))}</p>`;
            }
            return;
        }
        const lines = streakLines(s);
        const key = JSON.stringify([s, lines, Boolean(monthData && monthData.plan)]);
        if (key === reelKey) return;
        reelKey = key;
        const card = window.HomeCards.streak(reel, s, { planned: plannedDays(), lines });
        if (card) fireStreak(card, s);
    }

    // After a finished workout the card burns from gray to orange and the
    // count rolls from N - 1 to N, once (flag brotein_fire_lit_<date>), when
    // it comes on screen. Never on a plain visit.
    function fireStreak(card, s) {
        const current = Number(s.current) || 0;
        const litKey = FIRE_KEY + dayKey(new Date());
        firePending = false;
        if (s.today !== 'done' || current < 1 || !justFinished() || readStore(sessionStorage, litKey) || !window.HM || !window.StreakFire) return;
        firePending = true;
        // A week this workout made perfect sweeps in as the fire's last beat, not before it.
        card.querySelectorAll('[data-pw-now]').forEach((el) => { el.removeAttribute('data-pw-now'); el.classList.remove('pw-on'); });
        window.StreakFire.gray(card, { num: current - 1 });
        drawStreakChip(current - 1);
        window.HM.onVisible(card, () => {
            if (!card.isConnected) return;
            writeStore(sessionStorage, litKey, '1');
            window.HM.play('streak-fire', card, {
                from: current - 1, to: current,
                onNumber: (n) => { firePending = false; drawStreakChip(n); }
            }).then(() => { firePending = false; drawStreakChip(); });
        }, FIRE_SEEN);
    }
    $('hbReel').addEventListener('click', (event) => {
        const help = event.target.closest('[data-hb-toast]');
        if (help && window.HavocUI) window.HavocUI.toast(t(help.getAttribute('data-hb-toast')));
    });

    function drawStreakBadge() {
        if (!window.BroteinTasks || !window.BroteinTasks.setStreak) return;
        const s = lastStreak;
        const open = s && (s.today === 'pending' || s.today === 'holiday');
        window.BroteinTasks.setStreak(s ? {
            current: Number(s.current) || 0,
            atRisk: s.today === 'pending' && Boolean(s.at_risk),
            risk: open ? window.BroteinStreak.riskText(s) : ''
        } : null);
    }

    // The streak on the done hero ("Streak N") and the reel's count open the
    // streak sheet, not the workout the hero links to. On the document in the capture phase, added before
    // page-transition.js adds its own there (on DOMContentLoaded), so it runs
    // first and that one never starts the move to the workout.
    document.addEventListener('click', (event) => {
        const mark = event.target.closest('#tasks [data-streak-open], #hbReel [data-streak-open], #hbStreakOpen');
        if (!mark) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (lastStreak) window.BroteinStreak.openSheet(lastStreak, mark);
    }, true);

    start();
})();
