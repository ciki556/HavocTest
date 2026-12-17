// The logged-in home (HAVOC, Home B): the top bar (your rank and RP, the bell,
// your face) over today's lit hero (today's training, drawn by tasks.js), the
// streak reel, the duel (duels.js), the events (events.js), then friends.
// Social interactions come from social-feed.js, the rail from rail.js; this
// file draws the top bar, works out today's training and the streak, and asks
// for your rank, the events and the duel.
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
    // i18n.js is deferred, so its own languagechange listener (the one that
    // switches the translations) runs after this one: redraw once it has.
    document.addEventListener('languagechange', () => setTimeout(() => {
        if (lastTraining) renderTraining(...lastTraining);
        if (lastStreak !== undefined) drawStreakBadge();
        drawHello();
        drawCrew();
        dotShown = -1;   // the bell's "N new" in the new language
        drawDot();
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
            return { name: parsed.name, scheme: parsed.target ? `${parsed.sets} × ${parsed.target}` : '' };
        });
        setTraining({
            kind: 'training',
            title: session.title,
            exercises: lines.map((line) => line.name),
            lines,
            noTranslate: true,
            kicker: today.moved ? t('Moved here') : fill('Day {n} of {total}', { n: today.number, total: planRow.days }),
            detail: today.done ? 'Workout done' : sizeText(session),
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
    // Your rank and RP on a pill at the top left (it opens Ranked), the bell
    // and your face. Once that row has gone under the top edge a compact bar
    // drops in: the same pill, your streak, the bell and a small face.
    const bar = $('helloBar');
    const topBell = document.querySelector('#hello .hello-bell');

    // ---- your rank (ranks.js) ----
    // One pill, drawn twice (the top and the compact bar): your rank's badge,
    // its name and your RP; a lock and the time left while Ranked is locked;
    // what is still needed before your first rank. Which of the three it is,
    // every word and every number come from BroteinRanks.status(): this file
    // holds no rule of the ranks. Hidden until the rank has answered, and for
    // good when it does not (no ranks yet, offline, an error).
    const RANK_STATES = ['placed', 'locked', 'unplaced'];
    const RANK_ICONS = { locked: 'ph-lock-simple', unplaced: 'ph-ranking' };
    const RANK_STALE_MS = 60000;   // shown again after this long, the rank is asked for again
    let rank = null;      // the newest my_rank() answer
    let rankAt = 0;       // when it came
    let rankDrawn = '';   // what the pills show, so the same words are not drawn twice

    // What the pills show for the newest answer, or null for nothing.
    function rankView() {
        const ranks = window.BroteinRanks;
        const status = rank && ranks && typeof ranks.status === 'function' ? ranks.status(rank) : null;
        if (!status || !RANK_STATES.includes(status.state)) return null;
        const placed = status.state === 'placed';
        const title = String(status.title || '');
        const value = String(status.value || '');
        const mark = placed ? ranks.badgeHtml(status.rank) : `<i class="ph ${RANK_ICONS[status.state]}" aria-hidden="true"></i>`;
        // Your RP comes as markup, its unit apart, so the smallest bar can show the number alone.
        const second = placed && status.valueHtml ? String(status.valueHtml) : escapeHtml(value);
        return {
            state: status.state,
            html: `${mark}<span class="hello-rank-t"><b>${escapeHtml(title)}</b>${value ? `<span>${second}</span>` : ''}</span>`,
            label: `${[title, value].filter(Boolean).join(' ')}. ${t('Open Ranked')}`
        };
    }

    // The rank and the RP side by side where they fit. Where a line would be
    // cut, the RP goes under the rank (.is-stacked) and the pill hugs its
    // longer line. The bar's pill is always one line.
    // A line is cut as soon as the pill is narrower than its words ask for,
    // by any part of a pixel (the browser then ends it on an ellipsis), so
    // the pill is measured twice: as its column holds it, and free of it
    // (.is-sizing). Whole-pixel measures such as scrollWidth miss a cut
    // smaller than one.
    const FIT_SLACK = 0.01;   // px: under this the two widths are the same
    function fitRank() {
        const pill = $('helloRank');
        pill.classList.remove('is-stacked');
        if (pill.hidden) return;
        const held = pill.getBoundingClientRect().width;
        pill.classList.add('is-sizing');
        const free = pill.getBoundingClientRect().width;
        pill.classList.remove('is-sizing');
        pill.classList.toggle('is-stacked', free - held > FIT_SLACK);
    }

    function drawRank() {
        const view = rankView();
        drawRankExtras();
        const key = view ? [view.state, view.label, view.html].join('\n') : '';
        if (key === rankDrawn) return;
        rankDrawn = key;
        [$('helloRank'), $('barRank')].forEach((pill) => {
            pill.hidden = !view;
            if (!view) return;
            pill.className = `hello-rank is-${view.state}`;
            pill.innerHTML = view.html;
            pill.setAttribute('aria-label', view.label);
        });
        fitRank();
        countRpUp();
    }

    // ---- what the rank adds to Home B ------------------------------------------
    // The "+8 RP" badge on the hero (not while Ranked is locked) and the RP line
    // under the streak reel: how far the next rank is, when Ranked opens, or
    // the placement workouts still to do. All numbers come from my_rank().
    // In the reader's language, like the rank pill (ranks.js).
    const fmtNum = (n) => Math.max(0, Math.round(Number(n) || 0)).toLocaleString(window.BroteinI18n ? window.BroteinI18n.getLanguage() : undefined);
    function rankLine() {
        const ranks = window.BroteinRanks;
        const status = rank && ranks ? ranks.status(rank) : null;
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
        const next = rank.next;
        const nextName = next && next.rank && ranks.name ? t(ranks.name(next.rank)) : '';
        const gap = next && Number.isFinite(Number(next.at)) ? Number(next.at) - Number(rank.rp) : null;
        return {
            icon: 'lightning',
            lead: nextName && gap > 0 ? fill('{n} RP to {rank}', { n: fmtNum(gap), rank: nextName }) : status.title,
            rest: perWorkout ? fill('Every logged workout adds {n} RP.', { n: perWorkout }) : ''
        };
    }
    function drawRankExtras() {
        const status = rank && window.BroteinRanks ? window.BroteinRanks.status(rank) : null;
        const perWorkout = Math.round(Number(rank && rank.rules && rank.rules.workout_sets)) || 0;
        if (window.BroteinTasks && window.BroteinTasks.setRp) {
            window.BroteinTasks.setRp(status && status.state !== 'locked' && perWorkout > 0 ? perWorkout : null);
        }
        drawReel();
    }

    // ---- after a finished workout: the RP counts up on the pill, once ----------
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
        const status = window.BroteinRanks.status(rank);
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
        const pill = $('helloRank');
        const num = pill.querySelector('.hello-rank-t > span > b') || pill.querySelector('.hello-rank-t span');
        const next = rank.next && Number.isFinite(Number(rank.next.at)) ? Number(rank.next.at) : now;
        window.HM.play('rp-countup', pill, { from, to: now, floor: Number(rank.line) || 0, ceil: Math.max(next, now), num, step: 0 });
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

    // Your streak in the compact bar, the flame and the count, from the same
    // answer as the streak card. Tapping it opens the card's sheet.
    function drawStreakChip() {
        const chip = $('barStreak');
        const current = Number(lastStreak && lastStreak.current) || 0;
        chip.hidden = !current;
        if (!current) return;
        $('barFlame').innerHTML = window.BroteinStreak.tierIcon(current);
        $('barCount').textContent = String(current);
        chip.setAttribute('aria-label', fill('{n}-day streak. What each day means', { n: current }));
    }
    $('barStreak').addEventListener('click', (event) => {
        if (lastStreak) window.BroteinStreak.openSheet(lastStreak, event.currentTarget);
    });

    function drawHello() {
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

    // The compact bar is in once the top row has gone under it, measured at
    // the bell: it is always there, while the pill is hidden until the rank
    // has answered. While the page is still opening the bar comes in without
    // the slide, so a page that opens scrolled has it there on the first frame.
    const BAR_SHOWS_AT = 40;   // px below the bar's top: the bell's lower edge is above this
    let barInset = 0;   // the bar's own padding for the notch
    function measureBar() {
        barInset = parseFloat(getComputedStyle(bar).paddingTop) || 0;
    }
    function compact() {
        const on = topBell.getBoundingClientRect().bottom < barInset + BAR_SHOWS_AT;
        if (on === bar.classList.contains('is-on')) return;
        bar.classList.toggle('is-on', on);
        bar.setAttribute('aria-hidden', String(!on));
    }
    // Scroll events come once a frame, so the bar is right in the frame that
    // first shows the new position.
    window.addEventListener('scroll', () => {
        compact();
        if (isBellOpen()) placeBell();
    }, { passive: true });
    window.addEventListener('resize', () => {
        measureBar();
        fitRank();
        compact();
        if (isBellOpen()) placeBell();
    });
    // A moment after load, once the browser has put back where you were.
    window.addEventListener('load', () => setTimeout(() => bar.classList.remove('is-instant'), 250));
    if (document.fonts) document.fonts.ready.then(() => { fitRank(); compact(); });

    // ---- the bell -----------------------------------------------------------
    // social-feed.js fills #notificationsList and keeps polling it; the bell
    // shows it in a panel that drops from whichever top bar is showing. The
    // dot is on while the newest notification is newer than the newest one
    // there was when you last opened the panel. That is kept per member in
    // this browser only; the server knows nothing about it.
    const pop = $('bellPop');
    const list = $('notificationsList');
    const bells = Array.from(document.querySelectorAll('.hello-bell'));
    let seenKey = '';    // set once the session is known
    let seenBefore = 0;  // the newest you had seen when the panel last opened
    let dotShown = 0;   // how many the bell's pill says (0: hidden)
    let opener = null;

    const isBellOpen = () => pop.classList.contains('is-open');
    function readSeen() {
        try { return Number(localStorage.getItem(seenKey)) || 0; } catch (error) { return 0; }
    }
    function writeSeen(at) {
        try { localStorage.setItem(seenKey, String(at)); } catch (error) { /* private mode: the dot comes back next visit */ }
    }
    function sentAt(row) {
        const time = row.querySelector('time[datetime]');
        return time ? Date.parse(time.getAttribute('datetime')) || 0 : 0;
    }

    function drawDot() {
        if (!seenKey) return;
        const rows = Array.from(list.querySelectorAll('.notification-item'));
        const newest = rows.reduce((max, row) => Math.max(max, sentAt(row)), 0);
        // Open, you are looking at them: they count as seen as they arrive.
        if (isBellOpen() && newest > readSeen()) writeSeen(newest);
        // In the panel, a dot on each one that came since you last looked.
        rows.forEach((row) => row.classList.toggle('is-new', sentAt(row) > seenBefore));
        // On the bell, "N new" for the ones since you last opened the panel (the mockup's pill).
        const seen = readSeen();
        const count = isBellOpen() ? 0 : rows.filter((row) => sentAt(row) > seen).length;
        if (count === dotShown) return;
        dotShown = count;
        bells.forEach((bell) => {
            const dot = bell.querySelector('.bell-dot');
            dot.hidden = !count;
            dot.textContent = count ? fill('{n} new', { n: count }) : '';
            bell.setAttribute('aria-label', count ? fill('Notifications, {n} new', { n: count }) : t('Notifications'));
        });
    }
    new MutationObserver(drawDot).observe(list, { childList: true });

    // The panel hangs from the bottom of the top bar (a little below it while
    // the top of the page shows) and stops above the phone's bottom bar, when
    // there is one.
    function placeBell() {
        const compactOn = bar.classList.contains('is-on');
        // (Under the compact bar it tucks 1 px up, so the two hairlines are one.)
        const edge = (compactOn ? bar : $('hello')).getBoundingClientRect().bottom + (compactOn ? -1 : 12);
        const nav = document.querySelector('.shell > nav');
        const box = nav ? nav.getBoundingClientRect() : null;
        pop.style.setProperty('--bell-top', `${Math.max(0, Math.round(edge))}px`);
        pop.style.setProperty('--bell-below', `${box && box.height ? Math.max(0, Math.round(window.innerHeight - box.top)) : 0}px`);
    }

    function setBell(open) {
        if (open === isBellOpen()) return;
        if (open) {
            placeBell();
            seenBefore = seenKey ? readSeen() : 0;
        }
        pop.classList.toggle('is-open', open);
        document.documentElement.classList.toggle('bell-open', open);
        bells.forEach((bell) => bell.setAttribute('aria-expanded', String(open)));
        drawDot();
        if (open) $('notificationPanel').focus({ preventScroll: true });
    }

    bells.forEach((bell) => bell.addEventListener('click', () => {
        opener = bell;
        setBell(!isBellOpen());
    }));
    // A tap outside the panel closes it, and so does following a link in it.
    // It listens on the way down: on a computer page-transition.js stops a
    // click on a link to another page before it gets back up to the document.
    document.addEventListener('click', (event) => {
        if (!isBellOpen() || event.target.closest('.hello-bell')) return;
        if (!event.target.closest('.bell-card') || event.target.closest('a')) setBell(false);
    }, { capture: true });
    // An iPhone only sends a tap's click to something that listens for it
    // itself, so the dimmed page gets its own, as rail.js does for Tools.
    pop.addEventListener('click', (event) => {
        if (event.target === pop) setBell(false);
    });
    // Coming back with the Back button: the panel is shut.
    window.addEventListener('pageshow', () => setBell(false));
    // Mark all read: the dots on the rows go too. (Opening the panel already
    // counted them as seen, so the bell's own dot is off by now.)
    $('bellMark').addEventListener('click', () => {
        seenBefore = readSeen();
        drawDot();
    });
    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || !isBellOpen()) return;
        setBell(false);
        if (opener) opener.focus({ preventScroll: true });
    });

    drawHello();
    copyFace();
    measureBar();
    compact();
    // i18n.js is deferred: once it has run, the bits drawn with t() again.
    ready.then(drawHello);

    // ---- friends who trained today (top bar) --------------------------------
    // Their faces and a count beside the bell, from friends_trained_today
    // (supabase/friends-trained-migration.sql). Nothing shows until one has
    // trained, or before that update. Tapping it opens a sheet naming them.
    const firstName = (person) => String(person.name || '').trim().split(/\s+/)[0] || person.username;
    const initialsOf = (person) => {
        const parts = String(person.name || person.username || '').trim().split(/\s+/).filter(Boolean);
        return parts.length ? (parts[0][0] + (parts[1] ? parts[1][0] : '')).toUpperCase() : '?';
    };
    const crewFace = (person) => `<span class="av" data-avatar="${escapeHtml(person.username)}" data-avatar-url="${escapeHtml(person.avatar_url || '')}" aria-hidden="true">${escapeHtml(initialsOf(person))}</span>`;
    let crew = [];

    async function loadCrew() {
        const { data, error } = await db.rpc('friends_trained_today', { p_today: dayKey(new Date()) });
        if (error) {
            if (error.code !== 'PGRST202') console.warn('Could not load who trained today:', error.message);
            return;
        }
        crew = Array.isArray(data) ? data : [];
        drawCrew();
    }

    function drawCrew() {
        const chip = $('helloCrew');
        if (!chip) return;
        chip.hidden = !crew.length;
        $('hello').classList.toggle('has-crew', crew.length > 0);
        if (!crew.length) return;
        const said = crew.length === 1
            ? fill('{name} trained today', { name: firstName(crew[0]) })
            : fill('{n} friends trained today', { n: crew.length });
        const [lead, ...rest] = said.split(' ');
        chip.innerHTML = `<span class="crew-faces">${crew.slice(0, 3).map(crewFace).join('')}</span><span data-no-translate><b>${escapeHtml(lead)}${crew.length > 1 ? ' ' + escapeHtml(rest.shift()) : ''}</b> ${escapeHtml(rest.join(' '))}</span>`;
        chip.setAttribute('aria-label', said);
        // On a computer the chip stands in the pill's row and takes room from it.
        fitRank();
    }

    let crewSheet = null;
    let crewOpener = null;
    function closeCrew() {
        if (!crewSheet || !crewSheet.classList.contains('is-open')) return;
        crewSheet.classList.remove('is-open');
        if (crewOpener && crewOpener.isConnected) crewOpener.focus();
        crewOpener = null;
    }
    function openCrew(opener) {
        if (!crewSheet) {
            crewSheet = document.createElement('div');
            crewSheet.className = 'sheet crew-sheet';
            crewSheet.setAttribute('role', 'dialog');
            crewSheet.setAttribute('aria-modal', 'true');
            crewSheet.setAttribute('aria-labelledby', 'crewTitle');
            crewSheet.innerHTML = '<div class="sheet-card" tabindex="-1"></div>';
            document.body.appendChild(crewSheet);
            // ui.js's drag down closes it the same way.
            crewSheet.querySelector('.sheet-card')._sheetDismiss = closeCrew;
            crewSheet.addEventListener('click', (event) => {
                if (event.target === crewSheet || event.target.closest('[data-sheet="close"]')) closeCrew();
            });
            document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeCrew(); });
        }
        const rows = crew.map((person) => `<li><a href="/html/profile.html?u=${encodeURIComponent(person.username)}">${crewFace(person)}<span><b data-no-translate>${escapeHtml(person.name || person.username)}</b><small data-no-translate>@${escapeHtml(person.username)}</small></span><i class="ph ph-caret-right" aria-hidden="true"></i></a></li>`).join('');
        const card = crewSheet.querySelector('.sheet-card');
        card.innerHTML = `<h2 id="crewTitle">Trained today</h2><p class="sub">Friends with a workout logged today.</p><ul class="crew-list">${rows}</ul><button type="button" class="btn quiet wide" data-sheet="close">Close</button>`;
        crewOpener = opener;
        crewSheet.classList.add('is-open');
        card.scrollTop = 0;
        card.focus({ preventScroll: true });
    }
    $('helloCrew').addEventListener('click', (event) => openCrew(event.currentTarget));

    let currentUser = null;

    async function start() {
        if (!db) return;
        const { data: { session } } = await db.auth.getSession();
        if (!session) return;   // gate.js is already sending them to log in
        const user = session.user;
        currentUser = user;
        seenKey = `brotein-bell-seen:${user.id}`;
        drawDot();
        renderStreak();   // needs nothing below; asked for alongside it
        // A rank that arrived before the session was known was drawn without
        // the after-workout count (it needs the user): give it its chance now.
        if (rank) ready.then(countRpUp);
        askRank(false);
        loadEvents();
        ready.then(loadCrew);   // the words need i18n.js
        attachPull();
        await loadTraining(user);
    }

    // Today's training: the plan, the moves, this week's logs. The duel is
    // asked for once the hero is drawn, so it never pushes the page about.
    async function loadTraining(user) {
        const monday = mondayOf(new Date());
        const sunday = new Date(monday);
        sunday.setDate(monday.getDate() + 6);
        const [profileRes, planRes, logsRes, movesRes] = await Promise.all([
            db.from('profiles').select('training_day_overrides').eq('id', user.id).maybeSingle(),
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
        const doneDays = new Set((logsRes.data || []).filter((l) => l.workout_done).map((l) => l.log_date));
        const planRow = planRes.data || null;
        const overrides = Array.isArray(profile.training_day_overrides) ? profile.training_day_overrides : null;
        await ready;
        try {
            renderTraining(planRow, overrides, doneDays, movesRes.data || []);
        } finally {
            await loadDuel();   // under the hero, once it has today's training
        }
    }

    // ---- pull to refresh -----------------------------------------------------
    // Pulling the top of Home down asks again for what Home draws itself: the
    // rank, the streak, today's training, the duel, the crew and the events.
    // (The feed keeps itself fresh: social-feed.js polls it.)
    function refresh() {
        if (!currentUser) return Promise.resolve();
        askRank(true);
        loadEvents();
        loadCrew();
        historyAsked = '';
        return Promise.all([renderStreak(), loadTraining(currentUser)]);
    }
    const PULL_BLOCKERS = 'dialog[open], .sheet.is-open, .crew-sheet.is-open, .k-overlay:not([hidden]), .vdock.is-open, .dock-scrim.is-on, .m-crack';
    function attachPull() {
        if (!window.HM) return;
        window.HM.play('pull-refresh', $('main'), {
            load: refresh,
            rows: '.hb-reel, .hb-duel, .events',
            // Not while the bell, a sheet (the crew sheet too), a dialog, the
            // dock's fan or the crack is open.
            when: () => !isBellOpen() && !document.querySelector(PULL_BLOCKERS)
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

    // The streak, worked out on the server: the reel, the "Streak N" chip on
    // the done hero (tasks.js draws it) and the compact bar's chip. Tapping
    // any of them opens the sheet that says what each day was.
    async function renderStreak() {
        if (!window.BroteinStreak) return;
        const streak = await window.BroteinStreak.mine();
        // The numbers in the text need i18n.js.
        await ready;
        lastStreak = streak;
        drawStreakBadge();
        drawStreakChip();
        drawReel();
    }

    // ---- the streak reel (Home B) ------------------------------------------------
    // The count (the morning count: the server counts today only once today's
    // workout is done), the savers with a "?" that says what they are, the last
    // ten days on film (streak.js) and the RP line from your rank. Tapping the
    // count opens the streak sheet. Hidden until the streak has answered.
    const icon = (name, cls) => (window.FL_ICON ? window.FL_ICON(name, cls) : '');
    let reelKey = '';
    function drawReel() {
        const reel = $('hbReel');
        const s = lastStreak;
        if (!reel || !s || !window.BroteinStreak || !window.BroteinStreak.filmHtml) {
            if (reel && lastStreak === null) reel.hidden = true;
            return;
        }
        const current = Number(s.current) || 0;
        const savers = (Number(s.shields) || 0) + (Number(s.savers) || 0);
        const line = rankLine();
        const risk = s.today === 'pending' && s.at_risk ? window.BroteinStreak.riskText(s) : '';
        const label = fill('{n} day streak', { n: current }) + (savers ? '. ' + fill(savers === 1 ? '{n} saver' : '{n} savers', { n: savers }) : '') + '. ' + t('What each day means');
        const lead = current ? '' : !s.has_plan ? t(window.BroteinStreak.riskText(s)) : (Number(s.best) > 0 ? t('Today’s session starts a new streak.') : t('Your streak starts once today’s workout is done.'));
        const html = '<div class="reel-top">'
            + `<button type="button" class="reel-count" data-streak-open aria-haspopup="dialog" aria-label="${escapeHtml(label)}">${icon('flame')}<span class="reel-figure"><b class="num" data-streak-num>${current}</b><span>${escapeHtml(t('day streak'))}</span></span></button>`
            + (savers ? `<span class="reel-savers"><span class="k-badge">${icon('shield')}<span data-no-translate>${escapeHtml(fill(savers === 1 ? '{n} saver' : '{n} savers', { n: savers }))}</span></span>`
                + `<button type="button" class="hb-help" data-hb-toast="A saver keeps your streak on a missed day." aria-label="${escapeHtml(t('What is a saver?'))}">${icon('question')}</button></span>` : '')
            + '</div>'
            + window.BroteinStreak.filmHtml(s.history)
            + (risk ? `<p class="reel-risk" data-no-translate>${icon('warning', 'ic-sm')}<span>${escapeHtml(t(risk))}</span></p>` : '')
            + (lead ? `<p class="reel-risk is-quiet" data-no-translate>${icon('flame', 'ic-sm')}<span>${escapeHtml(lead)}</span></p>` : '')
            + (line ? `<a class="reel-line" href="/html/ranked.html" data-no-translate>${icon(line.icon, 'ic-sm')}<span><b>${escapeHtml(line.lead)}</b>${line.rest ? '. ' + escapeHtml(line.rest) : ''}</span></a>` : '');
        if (html === reelKey) return;
        reelKey = html;
        reel.innerHTML = html;
        reel.hidden = false;
        igniteStreak(reel, s);
    }

    // After a finished workout the reel lights today's frame and rolls the
    // count from N - 1 to N, the first time Home shows after that finish
    // (flag brotein_streak_lit_<date>). Never on a plain visit.
    function igniteStreak(reel, s) {
        const current = Number(s.current) || 0;
        const litKey = `brotein_streak_lit_${dayKey(new Date())}`;
        if (s.today !== 'done' || current < 1 || !justFinished() || readStore(sessionStorage, litKey) || !window.HM) return;
        writeStore(sessionStorage, litKey, '1');
        window.HM.play('streak-ignite', reel, { from: current - 1, to: current });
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
            savers: (Number(s.shields) || 0) + (Number(s.savers) || 0),
            atRisk: s.today === 'pending' && Boolean(s.at_risk),
            risk: open ? window.BroteinStreak.riskText(s) : ''
        } : null);
    }

    // The streak on the done hero ("Streak N") and the reel's count open the
    // streak sheet, not the workout the hero links to. On the document in the capture phase, added before
    // page-transition.js adds its own there (on DOMContentLoaded), so it runs
    // first and that one never starts the move to the workout.
    document.addEventListener('click', (event) => {
        const mark = event.target.closest('#tasks [data-streak-open], #hbReel [data-streak-open]');
        if (!mark) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (lastStreak) window.BroteinStreak.openSheet(lastStreak, mark);
    }, true);

    start();
})();
