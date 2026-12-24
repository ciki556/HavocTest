// Today's workout (HAVOC, Floodlight II): weight × reps for every set, nothing
// else. Each set is filled in from the last time that exercise was done, so
// most sets take one tap. A set is saved the moment it's ticked; "Finish
// workout" marks the day done in the calendar and pays the same rank points
// as "Mark done" there.
//
// Screens: a Start page before the first set (the lit rack, the day, this
// week, every exercise, the plan's notes, Start in the bar), then logging (one
// exercise drawn large with its sets, the rest of the day under it, the next
// set and one Tick in the bar where the dock was, the rest counting down
// after each tick), then the finish card (what went up, the duel, the streak,
// the RP). A milestone (25, 50 ... workouts or streak days), then a personal
// best or a rank up, breaks the screen (HavocCrack, js/milestones.js).
(function () {
    const $ = (id) => document.getElementById(id);
    const db = window.broteinSupabase;
    const MIN_SETS = 2;
    const MAX_SETS = 5;
    const REST_SECONDS = 90;    // the rest the bar counts down after every tick
    const RECENT_LIMIT = 1000;  // also PostgREST's default row cap
    const KG_STEP = 2.5;        // the rest bar's minus and plus
    const SECONDS_STEP = 5;
    const MAX_WEIGHT = 1000;
    const MAX_REPS = 999;
    // Kit that needs no weight in the field: an empty or 0 weight logs as
    // bodyweight. plan-engine.js says 'bodyweight', the exercise library 'body weight'.
    const NO_LOAD_EQUIP = ['bodyweight', 'body weight', 'band', 'resistance band', 'assisted'];
    const WEIGHT_PROBLEM = 'Enter weight';
    const MOVE_ON_MS = 450;               // the last set of an exercise ticked: the next one comes up
    const TICK_MOTION_MS = 600;           // the set tick's moment (forge-combo and set-tick both)
    const REST_HOLD_MS = 500;             // the rest clock waits this long after the tick's moment
    const REST_STEP_MS = 250;             // the rest clock is redrawn this often
    const REST_LATE_MS = 2000;            // a rest that ran out longer ago than this (app away) ends quietly
    const TICK_MOMENT = 'forge-combo';    // js/motion/forge-combo.js; 'set-tick' if it did not load
    const ACHIEVEMENT_DELAY_MS = 1500;    // the achievement toast, after the flame
    const RP_WAIT_MS = 2500;              // the longest the finish waits for the RP answer before its moments
    const FINISHED_KEY = 'brotein_workout_finished';   // for Home: a workout was just finished (sessionStorage)
    // One scene per exercise card when it has no form photo; the Start hero owns the lit rack.
    const SCENE_PROPS = ['plates', 'floorbar', 'dumbbells', 'bench', 'mat', 'pullup', 'kettlebells', 'curls'];
    const SAVED_NOTE = '<span class="ex-saved" role="status"><i class="ph ph-check" aria-hidden="true"></i> Saved to your plan</span>';

    const now = new Date();
    const today = dayKey(now);

    let user = null;
    let planRow = null;
    let overrides = null;
    let weekLogs = {};          // log_date -> calendar_logs row, for this week
    let exercises = [];         // see buildExercises()
    let canSave = true;         // false until supabase/schema.sql has created set_logs
    let doneToday = false;
    let bodyWeightKg = null;
    let plannedMinutes = null;
    let workoutStartedAt = null;
    let lastSetAt = null;       // when the newest of today's sets was saved: the bar's "sets in {m} min" ends here
    let workoutFinishedAt = null;
    let swapSaves = Promise.resolve();   // plan saves run one after another, see saveSwap()
    let dayTitle = '';
    let dateLine = '';          // "Monday 26/10"
    let dayOf = '';             // "Day 3 of 4" or "Moved here"
    let nextUp = null;          // { title, date } of the plan's next session this week, for the first finish card
    let inWorkout = false;      // the sets are on screen and today isn't finished: the bar is up
    // While the bar counts a rest down: { startsAt, endsAt, total, counting } (Date.now() ms).
    // The countdown starts at startsAt, 500 ms after the tick's moment has finished (or 500 ms
    // after the tap with motion off); until then the clock shows the full rest standing still.
    let rest = null;
    let restTimer = 0;
    let restAlign = 0;          // the one step when the countdown starts
    let restMoment = false;     // the forge-combo rest look is on the bar for this rest
    let restEndPending = '';    // 'done' or 'skip': played on the new bar once it is drawn
    let restResync = false;     // the app came back: the rest look re-syncs at the next step
    let finishing = false;
    let finishError = '';
    let lastBarHtml = '';
    let sessionXp = 0;          // the rank points finishing paid, counted up in the streak box
    let streakDrawn = false;
    let view = '';              // 'start' before the first set, 'live' once started or on a day already done, '' otherwise
    let onCard = false;         // the finish card is up
    let started = false;        // Start was tapped, or a set was already ticked today
    let viewCard = -1;          // the exercise drawn large on the logging page
    let planMoves = [];         // calendar_reschedules from this week on (the streak card's plan)
    let slotInfo = null;        // { dayNumber, moved } of today's session
    let weekDays = [];          // this week, for the row of days on the Start page
    let xpAtEnd = null;         // the rank points a logged workout pays, once my_rank() answers (not while Ranked is locked)
    let rankBefore = null;      // my_rank() before finishing, for the rank-up crack
    let streakBefore = null;    // my_streak() before finishing (a promise), so the flame lights only when the streak went up
    let prevBestFromYear = new Set();   // exercises whose earlier best came from the year-long history
    let celebrating = false;    // a fresh finish whose moments are still to play
    let toastsOpen = false;     // ... and the achievement toasts may show now
    let earnedQueue = [];       // achievements that arrived before then

    // The finish card shows what was earned itself, so this page has no point toasts.
    if (window.BroteinXP && window.BroteinXP.quiet) window.BroteinXP.quiet(true);

    // i18n.js is deferred, so it may not have run yet when the plan comes back
    // (at once, from a cache): text with numbers in it waits for it.
    const ready = new Promise((resolve) => {
        if (document.readyState !== 'loading') resolve();
        else document.addEventListener('DOMContentLoaded', resolve, { once: true });
    });

    // Text with numbers in it, translated as a whole (i18n.js matches whole
    // strings, so "2 sets" is built from "{n} sets").
    function fill(template, values = {}) {
        const text = window.BroteinI18n ? window.BroteinI18n.t(template) : template;
        return text.replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
    }

    // The page's language, for weekday names: appearance.js sets <html lang>
    // before any script runs, and i18n.js may not have run yet.
    function pageLang() {
        return window.BroteinI18n ? window.BroteinI18n.getLanguage() : (document.documentElement.lang || undefined);
    }

    function icon(name, cls) {
        return window.FL_ICON ? window.FL_ICON(name, cls) : '';
    }

    function motion() {
        return Boolean(window.HM && window.HM.enabled && window.HM.enabled());
    }

    function play(name, el, opts) {
        if (!window.HM || !window.HM.get || !window.HM.get(name)) return Promise.resolve();
        return Promise.resolve(window.HM.play(name, el, opts)).catch(() => {});
    }

    // The forge combo tick is there (it falls back to the old set-tick if its files did not load).
    function forge() {
        return Boolean(window.HM && window.HM.get && window.HM.get(TICK_MOMENT));
    }

    // The tick's moment on the ticked row, and the rest look on the bar when a rest follows.
    function playTick(row) {
        const hold = rest ? Math.max(0, rest.startsAt - Date.now()) : 0;
        if (!forge()) {
            play('set-tick', row, rest ? { bar: $('woBar'), left: rest.total, total: rest.total, hold } : {});
            return;
        }
        play(TICK_MOMENT, row, { phase: 'tick' });
        if (!rest) return;
        restMoment = true;
        play(TICK_MOMENT, $('woBar'), { phase: 'rest-start', total: rest.total, left: rest.total, hold: hold / 1000 });
    }

    // A card was drawn again: its combo meter comes back, still.
    function paintMeters() {
        if (forge()) play(TICK_MOMENT, $('woBody'), { phase: 'meter' });
    }

    // True the first time a moment is seen on this device (HavocUI keeps the list).
    function firstTime(key) {
        return window.HavocUI && window.HavocUI.once ? window.HavocUI.once(key) : true;
    }

    function paintScenes(root) {
        if (!root) return;
        if (window.HavocScenes && window.HavocScenes.paint) window.HavocScenes.paint(root);
        else if (window.HavocUI && window.HavocUI.paintScenes) window.HavocUI.paintScenes(root);
    }

    // While a workout is on the dock steps aside and the link at the top says
    // where it goes back to: the calendar when that's where the person came
    // from, otherwise Home.
    const back = (function () {
        let from = null;
        try {
            from = document.referrer ? new URL(document.referrer) : null;
        } catch (error) { /* no usable referrer: Home */ }
        if (from && from.origin === location.origin && /calendar\.html$/.test(from.pathname)) {
            return { href: from.pathname + from.search, label: 'Back to Calendar' };
        }
        return { href: '/html/home.html', label: 'Back to Home' };
    })();

    function backHtml(onScene) {
        return `<a class="icon-btn k-back wo-back${onScene ? ' on-scene' : ''}" href="${escapeHtml(back.href)}" aria-label="${escapeHtml(fill(back.label))}">${icon('caretLeft')}</a>`;
    }

    function dayKey(date) {
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    }

    function weekdayIndex(date) {
        return (date.getDay() + 6) % 7;
    }

    function mondayOf(date) {
        const monday = new Date(date);
        monday.setHours(0, 0, 0, 0);
        monday.setDate(monday.getDate() - weekdayIndex(monday));
        return monday;
    }

    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    // Accepts "82,5" as well as "82.5".
    function toNumber(value) {
        const text = String(value ?? '').replace(',', '.').trim();
        if (text === '') return null;
        const n = Number(text);
        return Number.isFinite(n) ? n : null;
    }

    function kg(value) {
        return value == null ? '' : String(Math.round(Number(value) * 100) / 100);
    }

    function resolveBodyWeightKg(profile, plan) {
        const profileWeight = Number(profile?.weight);
        if (Number.isFinite(profileWeight) && profileWeight > 0) {
            return profile.weight_unit === 'lbs' ? profileWeight * 0.45359237 : profileWeight;
        }
        const planWeight = Number(plan?.weight_kg);
        return Number.isFinite(planWeight) && planWeight > 0 ? planWeight : null;
    }

    function estimateCalories() {
        if (!bodyWeightKg) return null;
        const startedAt = workoutStartedAt === null ? null : Number(workoutStartedAt);
        const finishedAt = workoutFinishedAt === null ? Date.now() : Number(workoutFinishedAt);
        const elapsedMinutes = Number.isFinite(startedAt) && Number.isFinite(finishedAt)
            ? (finishedAt - startedAt) / 60000
            : null;
        const durationMinutes = elapsedMinutes !== null && elapsedMinutes >= 0 && elapsedMinutes <= 240
            ? elapsedMinutes + 8
            : plannedMinutes;
        if (!durationMinutes || durationMinutes <= 0) return null;
        const strengthTrainingMet = 3.5;
        return Math.round(strengthTrainingMet * 3.5 * bodyWeightKg / 200 * durationMinutes);
    }

    function shortDate(key) {
        return dayMonth(new Date(key + 'T00:00:00'));
    }

    // Dates read day/month everywhere: 27/10.
    function dayMonth(date) {
        return String(date.getDate()).padStart(2, '0') + '/' + String(date.getMonth() + 1).padStart(2, '0');
    }

    // A day title on a message card: shorter titles are drawn larger.
    function titleSize(text) {
        const length = String(text || '').length;
        return length > 14 ? ' is-xlong' : length > 7 ? ' is-long' : '';
    }

    function setScreen(name) {
        const root = document.documentElement;
        ['wo-start', 'wo-live', 'wo-done', 'wo-message'].forEach((cls) => root.classList.toggle(cls, cls === 'wo-' + name));
    }

    // ---- screens that aren't the workout ---------------------------------
    // links: [[href, label], ...]; the first is the main action.
    function showCard(title, text, links = [], scene = 'rack') {
        setScreen('message');
        $('woHead').innerHTML = '';
        $('woEnd').hidden = true;
        const buttons = links.map(([href, label], i) => i === 0
            ? `<a class="k-cta" href="${href}">${label} ${icon('caretRight')}</a>`
            : `<a class="k-ghost" href="${href}">${label}</a>`).join('');
        // These titles are ours, so they translate (a day title does not).
        $('woBody').innerHTML = `<section class="k-hero wo-message" aria-labelledby="wkTitle">
                <div class="k-hero-media" data-scene="${scene}" data-seed="11" data-raised></div>
                <div class="k-hero-body">
                    ${dateLine ? `<p class="k-kicker" data-no-translate>${escapeHtml(dateLine)}</p>` : ''}
                    <h1 class="k-hero-title${titleSize(title)}" id="wkTitle">${title}</h1>
                    <p class="k-hero-line">${text}</p>
                    ${buttons}
                </div>
            </section>`;
        $('woBody').removeAttribute('aria-busy');
        paintScenes($('woBody'));
    }

    function notice(html) {
        $('wkNotice').innerHTML = html ? `<div class="wo-notice" role="status">${html}</div>` : '';
    }

    // ---- loading ----------------------------------------------------------
    async function load() {
        dateLine = `${now.toLocaleDateString(pageLang(), { weekday: 'long' })} ${dayMonth(now)}`;
        // The cards show form photos: the exercise list starts loading now.
        const library = window.BroteinExercises ? window.BroteinExercises.ready().catch(() => null) : null;

        const session = db ? (await db.auth.getSession()).data.session : null;
        if (!session) {
            showCard('Log in to train', 'Log in and today&rsquo;s workout from your plan shows up here, ready to tick off.', [['/html/login.html', 'Log in']]);
            return;
        }
        user = session.user;

        const monday = mondayOf(now);
        const sunday = new Date(monday);
        sunday.setDate(monday.getDate() + 6);
        const sixWeeksAgo = new Date(now);
        sixWeeksAgo.setDate(sixWeeksAgo.getDate() - 42);

        // The last six weeks of sets for every exercise, asked for alongside the
        // plan so most visits need no second round trip. Awaited only on a
        // training day, so the rest day card doesn't wait for it.
        const recentRequest = db.from('set_logs')
            .select('exercise, log_date, set_number, weight_kg, reps, created_at')
            .eq('user_id', user.id)
            .gte('log_date', dayKey(sixWeeksAgo))
            .lte('log_date', today)
            .order('log_date', { ascending: false })
            .order('set_number', { ascending: true })
            .limit(RECENT_LIMIT)
            .then((r) => r);

        const [planRes, profileRes, logsRes, movesRes] = await Promise.all([
            db.from('workout_plans').select('*').eq('user_id', user.id).maybeSingle(),
            db.from('profiles').select('training_day_overrides, weight, weight_unit').eq('id', user.id).maybeSingle(),
            db.from('calendar_logs').select('log_date, workout_done, weight_kg')
                .eq('user_id', user.id).gte('log_date', dayKey(monday)).lte('log_date', dayKey(sunday)),
            // Sessions moved in the calendar that land this week or later.
            db.from('calendar_reschedules').select('original_date, rescheduled_date, session_data')
                .eq('user_id', user.id).gte('rescheduled_date', dayKey(monday))
        ]);

        planRow = planRes.data || null;
        if (profileRes.error) console.warn('Could not load profile weight for the calorie estimate:', profileRes.error.message);
        bodyWeightKg = resolveBodyWeightKg(profileRes.data, planRow);
        overrides = Array.isArray(profileRes.data?.training_day_overrides) ? profileRes.data.training_day_overrides : null;
        (logsRes.data || []).forEach((row) => { weekLogs[row.log_date] = row; });
        doneToday = Boolean(weekLogs[today]?.workout_done);

        if (!planRow) {
            showCard('No plan yet', 'Get a workout plan first: answer a few questions and it&rsquo;s built for you, or pick the exercises yourself. Then every training day shows up here.',
                [['/html/plan.html', 'Answer nine questions'], ['/html/workout-builder.html', 'Pick my own exercises']], 'rack');
            return;
        }

        const schedule = weeklyScheduleFromRow(planRow, overrides);
        let slot = schedule[weekdayIndex(now)];
        // A session moved here in the calendar is today's workout; a day a
        // session was moved away from is free.
        const moves = movesRes.data || [];
        planMoves = moves;
        const movedIn = moves.find((m) => m.rescheduled_date === today && m.session_data);
        if (movedIn) slot = { type: 'training', session: movedIn.session_data, moved: true };
        else if (moves.some((m) => m.original_date === today)) slot = { type: 'rest' };
        if (!slot || slot.type !== 'training') {
            showCard('Rest day', 'Nothing is scheduled today. Recovery is part of the plan. Training anyway? Change your days in the calendar to move a session to today.', [['/html/calendar.html', 'Open calendar']], 'mat');
            return;
        }

        // The next session after today, for "Next up" on the first finish card:
        // a session moved onto a later day counts, a day it was moved from doesn't.
        for (let i = weekdayIndex(now) + 1; i < 7 && !nextUp; i++) {
            const date = new Date(monday);
            date.setDate(monday.getDate() + i);
            const key = dayKey(date);
            const movedHere = moves.find((m) => m.rescheduled_date === key && m.session_data);
            const planned = schedule[i]?.type === 'training' && !moves.some((m) => m.original_date === key) ? schedule[i].session : null;
            const session = movedHere ? movedHere.session_data : planned;
            if (session) nextUp = { title: session.title, date };
        }

        // A moved session is a frozen copy, so swaps saved since still need applying.
        const day = slot.moved ? withSwaps(slot.session) : slot.session;
        const lines = day.exercises;
        const baseLines = planLinesFor(slot, day, lines.length);
        // Day titles stay English: some ('Legs', 'Arms', 'Back') match words
        // i18n.js translates elsewhere, and a half-translated week reads worse.
        dayTitle = day.title;
        exercises = lines.map((line, i) => {
            const exercise = parseExerciseLine(line);
            // Generated plans start every exercise at two sets; a plan you built
            // yourself keeps the sets you picked.
            exercise.sets = planRow.answers?.kind === 'custom' ? exercise.sets : 2;
            // The plan's own exercise behind this card: swaps are saved under it.
            exercise.baseLine = baseLines ? baseLines[i] : null;
            const base = exercise.baseLine ? parseExerciseLine(exercise.baseLine) : null;
            exercise.planName = base ? base.name : planKeyFor(exercise.name);
            exercise.planTarget = base ? base.target : null;
            return exercise;
        });
        const sessionMinutes = Number(day.minutes);
        plannedMinutes = Number.isFinite(sessionMinutes) && sessionMinutes > 0
            ? sessionMinutes
            : Math.round(exercises.reduce((total, exercise) => total + exercise.sets * 2.5, 0) + 8);

        const history = await historyFor(exercises.map((e) => e.name), recentRequest);
        const setStartTimes = history.filter((set) => set.log_date === today)
            .map((set) => Date.parse(set.created_at))
            .filter(Number.isFinite);
        if (setStartTimes.length) {
            workoutStartedAt = Math.min(...setStartTimes);
            lastSetAt = Math.max(...setStartTimes);
            if (doneToday) workoutFinishedAt = lastSetAt;
        }
        buildExercises(history);
        // The targets and the bar have numbers in their text.
        await ready;
        slotInfo = { dayNumber: slot.dayNumber, moved: Boolean(slot.moved) };
        const total = Number(planRow.days);
        dayOf = slot.moved ? fill('Moved here')
            : total > 0 ? fill('Day {n} of {total}', { n: slot.dayNumber, total }) : fill('Day {n}', { n: slot.dayNumber });
        weekDays = weekRow(schedule, moves);
        loadXpAtEnd();
        if (!doneToday && window.BroteinStreak) streakBefore = Promise.resolve(window.BroteinStreak.mine()).catch(() => null);
        // The photos wait for the exercise list a moment; a slower one draws them when it lands.
        const late = library && await Promise.race([library.then(() => false), new Promise((resolve) => setTimeout(resolve, 2000, true))]);
        if (late) library.then(() => { if (view && !document.activeElement?.matches('#woBody input')) render(); });
        render();
    }

    // The six-week window is enough when every exercise has an earlier session
    // in it. Exercises it misses go to the year-long query, and so does
    // everything if the window errored or came back full (it may be cut off).
    async function historyFor(names, recentRequest) {
        const recentRes = await recentRequest;
        const rows = recentRes.data || [];
        if (recentRes.error || rows.length >= RECENT_LIMIT) return loadHistory(names);

        const recent = rows.filter((h) => names.includes(h.exercise));
        const missing = names.filter((n) => !recent.some((h) => h.exercise === n && h.log_date < today));
        if (!missing.length) return recent;
        return recent.filter((h) => !missing.includes(h.exercise)).concat(await loadHistory(missing));
    }

    // Today's sets and everything from the last year for these exercises.
    async function loadHistory(names) {
        const since = new Date(now);
        since.setDate(since.getDate() - 365);
        const { data, error } = await db.from('set_logs')
            .select('exercise, log_date, set_number, weight_kg, reps, created_at')
            .eq('user_id', user.id)
            .in('exercise', names)
            .gte('log_date', dayKey(since))
            .lte('log_date', today)
            .order('log_date', { ascending: false })
            .order('set_number', { ascending: true })
            .limit(2000);

        if (error) {
            const missing = error.code === '42P01' || error.code === 'PGRST205' || /set_logs/.test(error.message || '');
            if (missing) {
                canSave = false;
                notice('Set logging isn&rsquo;t switched on yet: the database needs the latest <code>supabase/schema.sql</code>. ' +
                       'You can still tick sets and finish the workout; the numbers just won&rsquo;t be kept.');
            } else {
                notice('Couldn&rsquo;t load your previous sets (' + escapeHtml(error.message) + '). Today&rsquo;s sets still save.');
            }
            return [];
        }
        // The best before today for these names is known over a whole year.
        prevBestFromYear = new Set([...prevBestFromYear, ...names]);
        return data || [];
    }

    // Each exercise gets rows to tick. Rows already saved today come back ticked;
    // the rest are filled from the newest earlier session of the same exercise.
    function buildExercises(history) {
        exercises.forEach((ex) => buildOne(ex, history));
    }

    // One card's "Last time", best before today and rows; also used again after a swap.
    function buildOne(ex, history) {
        const mine = history.filter((h) => h.exercise === ex.name);
        const todays = mine.filter((h) => h.log_date === today);
        const lastDate = mine.find((h) => h.log_date < today)?.log_date || null;
        ex.lastDate = lastDate;
        ex.last = lastDate
            ? mine.filter((h) => h.log_date === lastDate).map((h) => ({ w: h.weight_kg == null ? null : Number(h.weight_kg), r: Number(h.reps) }))
            : [];
        // The heaviest set before today (with the most reps at that weight), for
        // the personal best: today only counts as one when it beats this.
        ex.prevBest = mine.filter((h) => h.log_date < today && Number(h.weight_kg) > 0).reduce((best, h) => {
            const set = { w: Number(h.weight_kg), r: Number(h.reps), date: h.log_date };
            return !best || set.w > best.w || (set.w === best.w && set.r > best.r) ? set : best;
        }, null);

        const count = Math.min(MAX_SETS, Math.max(MIN_SETS, ex.sets, ...todays.map((t) => t.set_number)));
        ex.rows = [];
        let todaysWeight = null;   // coming back mid-workout, open sets follow today's weight
        for (let i = 0; i < count; i++) {
            const saved = todays.find((t) => t.set_number === i + 1);
            if (saved) {
                todaysWeight = kg(saved.weight_kg);
                ex.rows.push({ w: todaysWeight, r: String(saved.reps), done: true, edited: true });
                continue;
            }
            const from = ex.last[i] || ex.last[ex.last.length - 1];
            const row = from
                ? { w: from.w > 0 ? kg(from.w) : '', r: String(from.r), done: false, edited: false }
                : { w: '', r: ex.lowReps == null ? '' : String(ex.lowReps), done: false, edited: false };
            if (todaysWeight !== null) row.w = todaysWeight;
            ex.rows.push(row);
        }
    }

    // ---- words ------------------------------------------------------------
    function lastLine(ex) {
        return `${escapeHtml(fill('Last time, {date}:', { date: shortDate(ex.lastDate) }))} <b>${lastSets(ex)}</b>`;
    }

    // "BW × 8 · BW × 6": last time's sets.
    function lastSets(ex) {
        return ex.last.map((s) => ex.timed ? `${s.r} s` : `${s.w == null ? 'BW' : kg(s.w)} &times; ${s.r}`).join(' &middot; ');
    }

    // "Last 95×5 ×2" (every set the same) or "Last 95×5, 90×6": one short line on a row.
    function shortLast(ex) {
        const sets = ex.last.map((s) => ex.timed ? `${s.r} s` : `${s.w == null ? 'BW' : kg(s.w)}×${s.r}`);
        const same = sets.length > 1 && sets.every((s) => s === sets[0]);
        return fill('Last {sets}', { sets: same ? `${sets[0]} ×${sets.length}` : sets.join(', ') });
    }

    // "2 sets, 6 to 8 reps": the card's sets and the plan's target in words.
    // A target that isn't a plain number or range is shown as it is.
    function targetText(ex) {
        const n = ex.rows.length;
        const sets = fill(n === 1 ? '1 set' : '{n} sets', { n });
        const target = String(ex.target || '').trim();
        const m = target.match(/^(\d+)(?:\s*[–-]\s*(\d+))?\s*(s|sec|secs|seconds|reps?)?$/i);
        if (!m) return target ? `${sets}, ${target.replace(/\s*–\s*/g, ' to ')}` : sets;
        const timed = /^s/i.test(m[3] || '');
        const amount = m[2]
            ? fill(timed ? '{a} to {b} seconds' : '{a} to {b} reps', { a: m[1], b: m[2] })
            : fill(timed ? '{a} seconds' : (m[1] === '1' ? '1 rep' : '{a} reps'), { a: m[1] });
        return `${sets}, ${amount}`;
    }

    // The numbers one set logs, as the bar and the finish card write them:
    // "60 kg × 6", or just the reps or seconds when there is no weight. Held
    // together, so a line that wraps never splits them.
    function setText(ex, w, r) {
        const reps = String(r ?? '').trim();
        const weight = toNumber(w);
        let text = '';
        if (ex.timed) text = reps ? `${reps} s` : '';
        else if (weight) text = reps ? `${kg(weight)} kg × ${reps}` : `${kg(weight)} kg`;
        else if (reps) text = fill(reps === '1' ? '1 rep' : '{n} reps', { n: reps });
        return text.replace(/ /g, ' ');
    }

    function gainReps(n) {
        return fill(n === 1 ? '+1 rep' : '+{n} reps', { n });
    }

    // What a ticked set beat last time's set of the same number by: more
    // weight ("+2.5 kg"), or more reps (seconds) at the same weight.
    function setGain(ex, row, si) {
        const before = ex.last[si];
        const reps = toNumber(row.r);
        if (!row.done || !before || reps == null) return '';
        if (ex.timed) return reps > before.r ? `+${reps - before.r} s` : '';
        const weight = toNumber(row.w) || 0;
        const was = before.w || 0;
        if (weight > was) return `+${kg(weight - was)} kg`;
        return weight === was && reps > before.r ? gainReps(reps - before.r) : '';
    }

    function gainHtml(ex, row, si) {
        const gain = setGain(ex, row, si);
        return gain ? `<p class="wo-gain"><span class="sr-only">Beat last time by </span><span data-no-translate>${escapeHtml(gain)}</span></p>` : '';
    }

    // ---- pictures ---------------------------------------------------------
    // The exercise's start and end form photos, the ones its How-to sheet
    // shows (exercise-library.js), or null.
    function photosFor(ex) {
        const item = libraryItem(ex.name);
        return item && window.BroteinExercises.photos ? window.BroteinExercises.photos(item) : null;
    }

    // A lit scene that fits the lift: a squat under the rack, a pull-up on the bar...
    function propFor(ex, i) {
        const name = String(ex.name || '').toLowerCase();
        const rules = [
            [/squat/, 'rack'], [/deadlift|clean|snatch|good morning/, 'floorbar'], [/bench|chest press|floor press/, 'benchpress'],
            [/curl|biceps|triceps|extension/, 'curls'], [/pull|chin|row|lat /, 'pullup'], [/plank|crunch|sit-up|hollow|dead bug|bird dog|bridge|stretch/, 'mat'],
            [/kettlebell|swing/, 'kettlebells'], [/dumbbell|lunge|fly|raise/, 'dumbbells'], [/calf|leg press|hip thrust/, 'plates']
        ];
        const hit = rules.find(([test]) => test.test(name));
        return hit ? hit[1] : SCENE_PROPS[i % SCENE_PROPS.length];
    }

    // A small square: the form photo when there is one, else the scene, with the exercise's number.
    function thumbHtml(ex, ei, dim) {
        const urls = photosFor(ex);
        const picture = urls
            ? `<img src="${escapeHtml(urls[0])}" alt="" loading="lazy" decoding="async">`
            : `<span class="wo-thumb-scene" data-scene="${propFor(ex, ei)}" data-seed="${20 + ei}" data-lx="195"${dim ? ' data-dim=".5"' : ''}></span>`;
        return `<span class="wo-thumb" aria-hidden="true">${picture}<span class="wo-thumb-n">${ei + 1}</span></span>`;
    }

    // How to do it (the exercise's form sheet) and Swap, as two round icon
    // buttons beside the name. Left out if exercise-library.js didn't load.
    function toolsHtml(ex, ei, onScene) {
        if (!window.BroteinExercises) return '';
        const cls = `icon-btn${onScene ? ' on-scene' : ''}`;
        return `<div class="wo-tools">
                <button type="button" class="${cls}" data-form="${ei}" aria-label="How to do it" aria-describedby="exName${ei}">${icon('book')}</button>
                <button type="button" class="${cls}" data-swap="${ei}" aria-label="${ex.swapping ? 'Swapping…' : 'Swap exercise'}" aria-describedby="exName${ei}"${ex.swapping ? ' disabled' : ''}>${icon('swap')}</button>
            </div>`;
    }

    // The alternates, "Swapping…" and "Saved to your plan" under a name.
    function notesHtml(ex) {
        return `<span class="wo-ex-notes">${ex.alternates.length ? `<span class="ex-alt">or <span data-no-translate>${ex.alternates.map(escapeHtml).join(' / ')}</span></span>` : ''}${ex.swapping ? '<span class="ex-swapping" role="status">Swapping…</span>' : ''}${ex.savedToPlan ? SAVED_NOTE : ''}</span>`;
    }

    // ---- the Start page ---------------------------------------------------
    // Before the first set of today is ticked: the lit rack, the day, this
    // week, every exercise with last time's sets, and the plan's notes, with
    // Start in the bar's place. Start only switches to the logging page
    // (nothing is saved). Coming back with a set ticked goes straight to logging.
    function setView() {
        view = !exercises.length || onCard ? '' : inWorkout && !started && !counts().done ? 'start' : 'live';
        if (view === 'live' && inWorkout) started = true;
    }

    // What a workout with sets logged pays (my_rank().rules.workout_sets, 8).
    // The finish card shows what the day really paid (1 ticked off, 8, or 28
    // when it keeps the week). The chips stay hidden until your rank comes,
    // and for good when ranks are not on or while Ranked is still locked (a
    // workout pays nothing then).
    async function loadXpAtEnd() {
        const ranks = window.BroteinRanks;
        const mine = ranks ? await ranks.myRank() : null;
        rankBefore = mine || null;
        const state = ranks ? ranks.status(mine) : null;
        if (!state || state.state === 'locked') return;
        const sets = Math.round(Number(mine.rules && mine.rules.workout_sets));
        if (!(sets > 0)) return;
        xpAtEnd = sets;
        document.querySelectorAll('[data-xp-chip]').forEach((chip) => { chip.outerHTML = xpChipHtml(chip.dataset.xpChip); });
        if (parts) parts.refresh();
    }

    // "+8 RP" on the Start page, "+8 RP at the end" while logging ("pts" in Spanish and French).
    function xpChipHtml(kind) {
        const text = xpAtEnd == null ? '' : fill(kind === 'end' ? '+{n} RP at the end' : '+{n} RP', { n: xpAtEnd });
        return `<span class="k-points wo-xp" data-xp-chip="${kind}"${text ? '' : ' hidden'}>${icon('star')}<span data-no-translate>${escapeHtml(text)}</span></span>`;
    }

    // This week for the row of days, laid out as Home's training card does
    // (weekOf in home.js): each training day's number in the plan (a moved
    // session from an older plan shows its first letter), a tick once
    // trained, a moon on a rest day, today ringed. Days before the plan was
    // made without a workout are rest days.
    function weekRow(schedule, moves) {
        const monday = mondayOf(now);
        const made = new Date(planRow.created_at);
        const madeKey = Number.isNaN(made.getTime()) ? '' : dayKey(made);
        return schedule.map((slot, i) => {
            const date = new Date(monday);
            date.setDate(monday.getDate() + i);
            const key = dayKey(date);
            const day = { date, today: key === today, past: key < today, done: Boolean(weekLogs[key]?.workout_done), title: '', label: '' };
            if (key < madeKey && !day.done) return day;
            const movedIn = moves.find((m) => m.rescheduled_date === key && m.session_data);
            let session = null;
            let number = null;
            if (movedIn) {
                const title = movedIn.session_data.baseTitle || movedIn.session_data.title;
                const same = schedule.find((s) => s.type === 'training' && (s.session.baseTitle || s.session.title) === title);
                session = movedIn.session_data;
                number = same ? same.dayNumber : null;
            } else if (slot.type === 'training' && !moves.some((m) => m.original_date === key)) {
                session = slot.session;
                number = slot.dayNumber;
            }
            if (!session) return day;
            const title = String(session.title || '');
            return { ...day, title, label: String(number || title.charAt(0).toUpperCase()) };
        });
    }

    // The row of days under the tiles (js/workout-markup.js): the weekday, then the session's
    // number, a tick once done, or a short dash on a rest day.
    function weekHtml() {
        return markup.week(weekDays, pageLang());
    }

    // A row on the Start page: the form photo with its number, the name and
    // target, last time's sets, How-to and Swap.
    function startRowHtml(ex, ei) {
        return `<li class="wo-ex-row" data-card="${ei}"${ex.swapping ? ' aria-busy="true"' : ''}>
                ${thumbHtml(ex, ei)}
                <div class="wo-row-text">
                    <b id="exName${ei}" data-no-translate>${escapeHtml(ex.name)}</b>
                    <span data-no-translate>${escapeHtml(targetText(ex))}</span>
                    ${ex.last.length ? `<span class="wo-row-last" data-no-translate>${escapeHtml(shortLast(ex))}</span>` : ''}
                    ${notesHtml(ex)}
                </div>
                ${toolsHtml(ex, ei, false)}
            </li>`;
    }

    // "Title. Note." from one of plan-engine.js's notes, ranges in words (2.5 to 5 kg).
    function splitNote(text) {
        const plain = String(text).replace(/\s*–\s*/g, ' to ');
        const m = plain.match(/^(.+?[.?!])\s+(.+)$/);
        return m ? [m[1], m[2]] : [plain, ''];
    }

    // "From your plan": the rest the bar counts after each tick and, for a
    // plan built from the questions, the notes plan-engine.js writes for it
    // (the plan page's): adding weight, effort, warming up and what an injury
    // leaves out.
    function rulesHtml() {
        const rows = [[fill('{n} s rest after each set', { n: REST_SECONDS }), fill('Starts by itself when you tick a set.')]];
        const answers = planRow?.answers;
        if (answers && answers.kind !== 'custom' && typeof progressionPlan === 'function' && typeof recoveryNotes === 'function') {
            const progression = progressionPlan(answers);
            const injuries = typeof INJURY_NOTES === 'object' ? (answers.injuries || []).map((key) => INJURY_NOTES[key]) : [];
            [progression[1], progression[0], recoveryNotes(answers)[0]].concat(injuries)
                .forEach((note) => { if (note) rows.push(splitNote(note)); });
        }
        return `<section class="k-section" aria-labelledby="woPlanTitle">
                <div class="k-section-head"><h2 id="woPlanTitle">From your plan</h2></div>
                <div class="wo-tips">${rows.map(([title, note]) => `<div class="wo-tip"><b>${escapeHtml(title)}</b>${note ? `<span>${escapeHtml(note)}</span>` : ''}</div>`).join('')}</div>
            </section>`;
    }

    // The orange head (both pages): the day's photo with Back, the rounded sheet over it with the
    // day and the date, then the tiles (exercises, minutes, the estimated kg).
    const parts = window.HavocWorkoutParts || null;
    const markup = window.HavocWorkoutMarkup;
    function photoHtml() {
        return markup.photo(parts ? parts.photoFor(dayTitle) : 'push', backHtml(true));
    }

    function tilesHtml() {
        const est = parts ? parts.estKg(exercises, toNumber) : 0;
        return markup.tiles({ count: exercises.length, minutes: plannedMinutes, estKg: est, sets: counts().total, lang: pageLang() });
    }

    function startHeadHtml() {
        return `<section class="wo-hero" aria-labelledby="wkTitle">
                ${photoHtml()}
                <div class="wo-sheet">
                    <header class="wo-sheet-head">
                        <h1 class="wo-title" id="wkTitle" data-no-translate>${escapeHtml(dayTitle)}</h1>
                        <p class="wo-sub" data-no-translate>${escapeHtml(`${dayOf}, ${dateLine}`)}</p>
                        ${xpChipHtml('')}
                    </header>
                    ${tilesHtml()}
                    ${weekHtml()}
                </div>
            </section>`;
    }

    // Everything under the hero on the Start page.
    function startHtml() {
        const newest = exercises.map((ex) => ex.lastDate).filter(Boolean).sort().pop();
        return `<section class="k-section wo-ex-section" aria-labelledby="woExTitle">
                <div class="k-section-head">
                    <h2 id="woExTitle">Exercises</h2>
                    ${newest ? `<span class="k-aside wo-filled">${icon('clock', 'ic-sm')}<span data-no-translate>${escapeHtml(fill('Filled in from last time, {date}', { date: shortDate(newest) }))}</span></span>` : ''}
                </div>
                <ol class="wo-ex-list">${exercises.map(startRowHtml).join('')}</ol>
                <p class="wo-note">Every ticked set is saved straight away.</p>
                <p class="wo-note">A swap is saved to your plan, on every day that has it.</p>
            </section>
            ${rulesHtml()}`;
    }

    // ---- the logging page -------------------------------------------------
    // The head: the photo, the day and the date, the sets done with a segment per set grouped by
    // exercise, the RP chip (or Done today on a finished day), the Exercises / Summary switch and
    // the tiles. The Summary panel (#woSum) is filled by js/workout-parts.js.
    function logHeadHtml() {
        const end = inWorkout ? xpChipHtml('end') : `<span class="k-badge is-success">${icon('check', 'ic-sm')}<span>Done today</span></span>`;
        const tab = parts ? parts.tab() : 'ex';
        return `<section class="wo-hero" aria-labelledby="wkTitle">
                ${photoHtml()}
                <div class="wo-sheet">
                    <header class="wo-sheet-head">
                        <h1 class="wo-title" id="wkTitle" data-no-translate>${escapeHtml(dayTitle)}</h1>
                        <p class="wo-sub" data-no-translate>${escapeHtml(`${dayOf}, ${dateLine}`)}</p>
                    </header>
                    <div class="wo-progress">
                        <div class="wo-segs" id="woSegs" role="progressbar" aria-label="Sets done" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"></div>
                        <div class="wo-progress-row"><p class="wo-count" id="woCount" aria-live="polite" data-no-translate></p>${end}</div>
                    </div>
                    ${parts ? markup.tabs(tab) : ''}
                    ${tilesHtml()}
                </div>
            </section>
            <div class="wo-sum" id="woSum" role="tabpanel"></div>`;
    }

    // One set: its number, the weight (none for a timed exercise), the reps
    // or seconds, and the tick.
    // A weight of five characters or more (102.5) is set a size smaller so it fits.
    const LONG_FIELD = 5;
    function fieldClass(value) {
        return String(value ?? '').length >= LONG_FIELD ? 'wo-field is-long' : 'wo-field';
    }

    function fitField(input) {
        if (input) input.classList.toggle('is-long', input.value.length >= LONG_FIELD);
    }

    // The weight field: "BW" as its placeholder for a bodyweight exercise (no
    // "kg" after it while empty), "kg" only for one that needs a weight.
    function weightCellHtml(ex, ei, row, si) {
        const bodyweight = isBodyweight(ex);
        const label = fill('Set {n} weight in kilograms', { n: si + 1 });
        return `<label class="wo-cell"><input class="${fieldClass(row.w)}${bodyweight ? ' is-bw' : ''}" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" data-f="w" value="${escapeHtml(row.w)}" placeholder="${bodyweight ? 'BW' : ''}" aria-label="${escapeHtml(label)}"><small>kg</small></label>`;
    }

    function rowHtml(ex, ei, row, si) {
        const weight = ex.timed
            ? '<span class="wo-cell" aria-hidden="true"></span>'
            : weightCellHtml(ex, ei, row, si);
        return `<div class="wo-set${ex.timed ? ' is-timed' : ''}${row.done ? ' is-done' : ''}" data-e="${ei}" data-s="${si}">
            <span class="wo-set-n">${si + 1}</span>
            ${weight}
            <label class="wo-cell"><input class="wo-field" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="done" data-f="r" value="${escapeHtml(row.r)}" placeholder="${ex.timed ? 'sec' : 'reps'}" aria-label="${escapeHtml(fill(ex.timed ? 'Set {n} seconds' : 'Set {n} reps', { n: si + 1 }))}"><small>${ex.timed ? 'sec' : 'reps'}</small></label>
            <button type="button" class="tick wo-tick" aria-pressed="${row.done}" aria-label="${escapeHtml(fill('Set {n} done', { n: si + 1 }))}">${icon('check', 'ic-lg')}</button>
        </div>${gainHtml(ex, row, si)}`;
    }

    // How to do it and Swap as chips under the sets (same data-form / data-swap as the Start rows).
    function chipsHtml(ex, ei) {
        if (!window.BroteinExercises) return '';
        return `<div class="wo-ex-foot">
                <button type="button" class="k-chip wo-chip" data-swap="${ei}" aria-describedby="exName${ei}"${ex.swapping ? ' disabled' : ''}>${icon('swap')}<span>${ex.swapping ? 'Swapping…' : 'Swap exercise'}</span></button>
                <button type="button" class="k-chip wo-chip" data-form="${ei}" aria-describedby="exName${ei}">${icon('pulse')}<span>How to do it</span></button>
            </div>`;
    }

    // The exercise drawn large: the muscle tag and its target, the name, last time and the sets.
    function liveCardHtml(ex, ei) {
        const muscle = libraryItem(ex.name)?.target;
        const first = ex.timed ? 'First time. Enter the seconds and tick each set.' : 'First time. Enter a weight once, the other sets follow.';
        return `<section class="wo-ex" data-card="${ei}" aria-labelledby="exName${ei}"${ex.swapping ? ' aria-busy="true"' : ''}>
                <div class="wo-ex-top">
                    ${muscle ? `<span class="k-tag is-weight" data-no-translate>${icon('weight')}${escapeHtml(muscle)}</span>` : '<span></span>'}
                    <span class="wo-target" data-no-translate>${escapeHtml(targetText(ex))}</span>
                </div>
                <h2 class="wo-ex-name" id="exName${ei}" data-no-translate>${escapeHtml(ex.name)}</h2>
                ${notesHtml(ex)}
                ${ex.last.length ? `<p class="wo-last">${lastLine(ex)}</p>` : `<p class="wo-last">${first}</p>`}
                <div class="wo-sets">
                    <div class="wo-sets-head" aria-hidden="true"><span>Set</span><span>${ex.timed ? '' : 'Weight'}</span><span>${ex.timed ? 'Time' : 'Reps'}</span><span></span></div>
                    ${ex.rows.map((row, si) => rowHtml(ex, ei, row, si)).join('')}
                </div>
                <div class="wo-set-actions">
                    <button type="button" class="k-ghost add-set" data-add="${ei}">${icon('plus', 'ic-sm')} Add a set</button>
                    ${ex.rows.length > MIN_SETS ? `<button type="button" class="k-ghost remove-set" data-remove="${ei}">${icon('minus', 'ic-sm')} Remove a set</button>` : ''}
                </div>
                <p class="set-limit-notice wo-limit" role="status" hidden>Woah, slow down buddy, more than 5 sets isn't optimal.</p>
                ${chipsHtml(ex, ei)}
            </section>`;
    }

    // Where another exercise stands: Done, "1 of 2 sets", or its target.
    function stateText(ex) {
        const some = ex.rows.filter((row) => row.done).length;
        return some === ex.rows.length ? fill('Done') : some ? fill('{done} of {total} sets', { done: some, total: ex.rows.length }) : targetText(ex);
    }

    // An exercise above the one drawn large (done, or skipped past): a compact row that brings it up.
    function nextRowHtml(ex, ei) {
        const done = ex.rows.every((row) => row.done);
        return markup.prevRow({ ei, name: ex.name, text: done && ex.last.length ? shortSets(ex) : stateText(ex), done, busy: ex.swapping });
    }

    // "60×6, 60×6": today's ticked sets, for a done row.
    function shortSets(ex) {
        return ex.rows.filter((r) => r.done).map((r) => ex.timed ? `${r.r} s` : `${toNumber(r.w) ? kg(toNumber(r.w)) : 'BW'}×${r.r}`).join(', ');
    }

    // An exercise still to come, as an expand row: a tap on it brings it up (data-view); the
    // chevron opens last time, the best set, the rest and the muscles (js/workout-parts.js).
    function upNextHtml(ex, ei) {
        const item = libraryItem(ex.name);
        const best = ex.prevBest;
        return markup.upNext({
            ei, open: parts ? parts.isOpen(ei) : false, name: ex.name, state: stateText(ex), busy: ex.swapping,
            lastDate: ex.last.length ? shortDate(ex.lastDate) : '', lastSetsHtml: lastSets(ex),
            best: best ? `${kg(best.w)} kg × ${best.r}` : '', rest: REST_SECONDS, muscles: item && item.target ? item.target : ''
        });
    }

    // Exercise n of N with Edit plan, the ones before it, the one drawn large, then Up next.
    function liveHtml() {
        const before = exercises.map((ex, ei) => (ei < viewCard ? nextRowHtml(ex, ei) : '')).join('');
        const after = exercises.map((ex, ei) => (ei > viewCard ? upNextHtml(ex, ei) : '')).join('');
        const editHref = planRow?.answers?.kind === 'custom' ? '/html/workout-builder.html' : '/html/plan.html';
        return `<div class="k-section-head wo-head-row"><h2 data-no-translate>${escapeHtml(fill('Exercise {n} of {total}', { n: viewCard + 1, total: exercises.length }))}</h2><a class="k-aside wo-edit" href="${editHref}">Edit plan</a></div>
            ${before ? `<ul class="wo-prev-list">${before}</ul>` : ''}
            ${liveCardHtml(exercises[viewCard], viewCard)}
            ${after ? `<section class="wo-rest-of" aria-labelledby="woRestTitle">
                <div class="k-section-head wo-head-row"><h2 id="woRestTitle">Up next</h2></div>
                <ul class="wo-next-list">${after}</ul>
            </section>` : ''}`;
    }

    function cardHtml(ex, ei) {
        if (view === 'start') return startRowHtml(ex, ei);
        return ei === viewCard ? liveCardHtml(ex, ei) : ei < viewCard ? nextRowHtml(ex, ei) : upNextHtml(ex, ei);
    }

    // The head's numbers and segments (and the Summary, when it is showing).
    function paintLive() {
        if (view !== 'live') return;
        const { done, total } = counts();
        const next = nextSet();
        const count = $('woCount');
        if (count) count.textContent = fill('{done} of {total} sets', { done, total });
        const segs = $('woSegs');
        if (segs) {
            segs.style.gridTemplateColumns = `repeat(${exercises.length}, minmax(0, 1fr))`;
            segs.innerHTML = exercises.map((ex, ei) => `<span style="grid-template-columns:repeat(${ex.rows.length}, minmax(0, 1fr))">${ex.rows.map((row, si) =>
                `<i${row.done ? ' class="is-done"' : next && next.ei === ei && next.si === si ? ' class="is-current"' : ''}></i>`).join('')}</span>`).join('');
            segs.setAttribute('aria-valuenow', String(total ? Math.round(done / total * 100) : 0));
            segs.setAttribute('aria-valuetext', fill('{done} of {total} sets', { done, total }));
        }
        if (parts) parts.refresh();
    }

    // The exercise drawn large: the one the user picked, else the one holding the next set.
    function pickView() {
        if (viewCard >= 0 && viewCard < exercises.length) return;
        const next = nextSet();
        viewCard = next ? next.ei : 0;
    }

    // Brings another exercise up (a tap on its row, or the next set moving on).
    function switchView(ei) {
        if (ei === viewCard || !exercises[ei]) return;
        viewCard = ei;
        $('woBody').innerHTML = liveHtml();
        paintScenes($('woBody'));
        progress();
        paintMeters();
        const card = document.querySelector('#woBody .wo-ex');
        const top = (card || $('woBody')).getBoundingClientRect().top + window.scrollY - 16;
        window.scrollTo({ top: Math.max(0, top), behavior: motion() ? 'smooth' : 'auto' });
        if (window.HM) play('screen-transitions', $('woBody'), { dir: 'forward' });
    }

    // While today isn't finished the workout is on: the bar replaces the dock
    // and the line under the list offers to finish early. Once it is finished
    // (Edit sets, or a visit later in the day) the line says so, with the card.
    function render() {
        onCard = false;
        inWorkout = !doneToday && exercises.length > 0;
        setView();
        $('woBody').removeAttribute('aria-busy');
        if (view === 'start') {
            setScreen('start');
            $('woHead').innerHTML = startHeadHtml();
            $('woBody').innerHTML = startHtml();
        } else {
            setScreen('live');
            pickView();
            $('woHead').innerHTML = logHeadHtml();
            $('woBody').innerHTML = liveHtml();
        }
        paintScenes($('main'));
        $('woEnd').hidden = view !== 'live';
        if (parts) parts.applyTab();
        progress();
        paintMeters();
    }

    // The Summary's numbers (js/workout-parts.js asks when it paints): the volume compares today's
    // ticked sets with the same sets last time.
    function summaryData() {
        if (view !== 'live') return null;
        const { done, total } = counts();
        const { lifted, now, then } = markup.volume(exercises, toNumber);
        const lastDate = exercises.map((ex) => ex.lastDate).filter(Boolean).sort().pop();
        return { done, total, liftedKg: lifted, volume: lastDate ? { now, then, day: dayTitle, date: shortDate(lastDate) } : null, xp: xpAtEnd, today, canDuel: Boolean(user) };
    }
    if (parts) parts.connect(summaryData);

    function redrawCard(ei) {
        const old = document.querySelector(`[data-card="${ei}"]`);
        if (!old) return;
        old.outerHTML = cardHtml(exercises[ei], ei);
        paintScenes(document.querySelector(`[data-card="${ei}"]`));
        paintMeters();
    }

    function counts() {
        const total = exercises.reduce((n, ex) => n + ex.rows.length, 0);
        const done = exercises.reduce((n, ex) => n + ex.rows.filter((r) => r.done).length, 0);
        return { done, total };
    }

    function progress() {
        paintLive();
        const btn = $('finishBtn');
        btn.hidden = !doneToday;
        btn.disabled = false;
        if (doneToday) $('woEndNote').textContent = 'Changes still save as you go.';
        paintBar();
    }

    function rowEl(ei, si) {
        return document.querySelector(`.wo-set[data-e="${ei}"][data-s="${si}"]`);
    }

    function paintRow(ei, si, state, message) {
        const el = rowEl(ei, si);
        if (!el) return;
        const ex = exercises[ei];
        const row = ex.rows[si];
        el.classList.toggle('is-done', row.done);
        el.classList.toggle('is-saving', state === 'saving');
        el.classList.toggle('is-failed', state === 'failed');
        el.querySelector('.wo-tick').setAttribute('aria-pressed', String(row.done));
        // Under the row: what it beat last time by, then any error.
        while (el.nextElementSibling?.matches('.wo-gain, .wo-err')) el.nextElementSibling.remove();
        if (message) el.insertAdjacentHTML('afterend', `<p class="wo-err" id="woErr${ei}-${si}" role="alert">${message}</p>`);
        if (state !== 'saving') el.insertAdjacentHTML('afterend', gainHtml(ex, row, si));
        if (state !== 'failed') markInvalid(el, null);
    }

    // A set that can't be ticked: the message under it and the field it is
    // about outlined (aria-invalid), focused with its text selected, and a
    // small shake when the weight is missing.
    function showProblem(ei, si, problem, focus = true) {
        paintRow(ei, si, 'failed', escapeHtml(fill(problem.message)));
        const el = rowEl(ei, si);
        const input = el?.querySelector(`[data-f="${problem.field}"]`);
        if (!input) return;
        markInvalid(el, input);
        if (problem.message === WEIGHT_PROBLEM) shake(input);
        if (!focus) return;
        input.focus();
        input.select();
    }

    function shake(input) {
        input.classList.remove('is-shake');
        void input.offsetWidth;   // starts the shake again on a second tap
        input.classList.add('is-shake');
    }

    function markInvalid(el, input) {
        el.querySelectorAll('input[data-f]').forEach((field) => {
            const bad = field === input;
            field.classList.toggle('is-invalid', bad);
            if (!bad) field.classList.remove('is-shake');
            if (bad) {
                field.setAttribute('aria-invalid', 'true');
                field.setAttribute('aria-describedby', `woErr${el.dataset.e}-${el.dataset.s}`);
            } else {
                field.removeAttribute('aria-invalid');
                field.removeAttribute('aria-describedby');
            }
        });
    }

    // ---- the workout bar --------------------------------------------------
    // Along the bottom while the workout is on, in the dock's place: Start on
    // the Start page, then the set it will log next in big numbers with one
    // Tick (the same as that row's own tick), the rest after each tick (the
    // clock large, the next set's weight and reps with minus and plus), then
    // Finish once every set is ticked. It steps aside while a number is
    // typed, since the phone's keyboard is up, and for the finish card.
    function nextSet() {
        for (let ei = 0; ei < exercises.length; ei++) {
            const si = exercises[ei].rows.findIndex((row) => !row.done);
            if (si >= 0) return { ei, si };
        }
        return null;
    }

    // The bar sits beside the menu button (css/havoc-workout.css): the words on the left, one
    // white button on the right (markup in js/workout-markup.js). During a rest the next set's
    // minus and plus sit just above it.
    function barHtml() {
        const next = nextSet();
        if (!next) {
            const { done, total } = counts();
            // Only time measured here: from the first set saved today to the last.
            const minutes = workoutStartedAt === null || lastSetAt === null ? null : Math.round((lastSetAt - workoutStartedAt) / 60000);
            const sub = finishError || (minutes >= 1 && minutes <= 240 ? fill('sets in {m} min', { m: minutes }) : 'sets');
            return markup.bar.all({ done, total, sub, error: Boolean(finishError), finishing });
        }
        const ex = exercises[next.ei];
        const row = ex.rows[next.si];
        const where = { name: ex.name, n: next.si + 1, total: ex.rows.length };
        if (view === 'start') return markup.bar.start({ ...where, title: dayTitle });
        if (rest) return markup.bar.rest({ ...where, timed: ex.timed, weight: kg(toNumber(row.w) || 0), reps: String(row.r || '') });
        return markup.bar.tick({ ...where, numbers: setText(ex, row.w, row.r) || fill('Set {n}', { n: next.si + 1 }) });
    }

    // Drawn again only when what it says has changed, so a tap that starts
    // as a field loses focus still lands on the same button.
    function paintBar() {
        const bar = $('woBar');
        const next = inWorkout ? nextSet() : null;
        document.documentElement.classList.toggle('in-workout', inWorkout);
        setView();
        document.querySelectorAll('.wo-set.is-current').forEach((el) => el.classList.remove('is-current'));
        if (next) rowEl(next.ei, next.si)?.classList.add('is-current');
        if (!inWorkout) {
            stopRest('cancel');
            restEndPending = '';
            bar.hidden = true;
            $('woVeil').classList.remove('is-on');
            return;
        }
        if (!next) stopRest('cancel');
        const { done } = counts();
        $('finishEarly').hidden = !done || !next;
        $('finishEarly').disabled = finishing;
        $('woEndNote').textContent = finishError || 'Every ticked set is saved straight away.';
        $('woEndNote').classList.toggle('is-bad', Boolean(finishError));

        bar.hidden = false;
        $('woVeil').classList.toggle('is-on', Boolean(next && rest));
        bar.setAttribute('aria-label', !next ? 'Workout done' : view === 'start' ? 'Start' : rest ? 'Rest' : 'Next set');
        const html = barHtml();
        if (html !== lastBarHtml) {
            lastBarHtml = html;
            bar.innerHTML = html;
        }
        restTick();
        // The rest's end moment, on the bar just drawn (the next set with Tick).
        if (restEndPending) {
            const reason = restEndPending;
            restEndPending = '';
            play(TICK_MOMENT, bar, { phase: 'rest-end', reason });
        }
    }

    // A tick starts the rest; the countdown waits for the tick's moment plus REST_HOLD_MS
    // (shifted, not shortened: it still lasts REST_SECONDS). A tick during a rest starts a new one.
    function startRest() {
        if (rest) stopRest('restart');
        const startsAt = Date.now() + (motion() ? TICK_MOTION_MS : 0) + REST_HOLD_MS;
        rest = { startsAt, endsAt: startsAt + REST_SECONDS * 1000, total: REST_SECONDS, counting: false };
        clearInterval(restTimer);
        clearTimeout(restAlign);
        restTimer = setInterval(restTick, REST_STEP_MS);
        // When the countdown starts the steps start again with it, so every second shows on time.
        restAlign = setTimeout(() => {
            restAlign = 0;
            if (!rest) return;
            clearInterval(restTimer);
            restTimer = 0;
            restTick();
            if (rest) restTimer = setInterval(restTick, REST_STEP_MS);
        }, Math.max(0, startsAt - Date.now()) + 1);   // +1: a timer may fire a hair early
    }

    // reason: 'done' (ran out), 'skip', 'restart' (a new tick), 'cancel' (an untick, the last
    // set, the workout put away). The rest look gets exactly one end for every start.
    function stopRest(reason = 'cancel') {
        const hadMoment = restMoment;
        rest = null;
        restMoment = false;
        restResync = false;
        clearInterval(restTimer);
        restTimer = 0;
        clearTimeout(restAlign);
        restAlign = 0;
        if (!hadMoment) return;
        if (reason === 'done' || reason === 'skip') restEndPending = reason;
        else play(TICK_MOMENT, $('woBar'), { phase: 'rest-end', reason });
    }

    // Counted from the clock, not from the timer's ticks, so a rest still
    // ends on time when the phone was locked or the app was in the background.
    // Before startsAt the clock shows the whole rest, standing still.
    function restTick() {
        if (!rest) return;
        const bar = $('woBar');
        const at = Date.now();
        const left = rest.endsAt - at;
        if (left <= 0) {
            const loud = left > -REST_LATE_MS;
            const buzz = loud && !restMoment;     // the forge's LIFT buzzes itself
            stopRest(loud ? 'done' : 'cancel');
            // A short buzz where the phone allows it, unless the rest ran out
            // long ago while the app was away.
            if (buzz && navigator.vibrate) navigator.vibrate(200);
            paintBar();
            return;
        }
        const totalMs = rest.total * 1000;
        const shown = Math.min(left, totalMs);
        const seconds = Math.ceil(shown / 1000);
        const time = bar.querySelector('.wo-clock');
        if (time) time.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
        bar.style.setProperty('--left', (shown / totalMs * 100).toFixed(2) + '%');
        const counting = at >= rest.startsAt;
        const jump = counting !== rest.counting || restResync;
        if (counting !== rest.counting) rest = Object.assign({}, rest, { counting });
        restResync = false;
        if (restMoment) {
            play(TICK_MOMENT, bar, { phase: 'rest-tick', total: rest.total, left: shown / 1000, hold: Math.max(0, rest.startsAt - at) / 1000, jump });
        }
    }

    // The rest bar's minus and plus change the next set, as typing it would:
    // a weight carries down to the untouched sets after it.
    function stepNext(field, dir) {
        const next = nextSet();
        if (!next) return;
        const ex = exercises[next.ei];
        const row = ex.rows[next.si];
        const by = field === 'w' ? KG_STEP : ex.timed ? SECONDS_STEP : 1;
        const top = field === 'w' ? MAX_WEIGHT : MAX_REPS;
        // A weight that is needed never steps down to 0.
        const bottom = field === 'w' ? (isBodyweight(ex) ? 0 : KG_STEP) : 1;
        const current = toNumber(row[field]) || 0;
        if (dir < 0 && current <= bottom) return;
        const value = Math.min(top, Math.max(bottom, Math.round((current + dir * by) * 100) / 100));
        setValue(next.ei, next.si, field, field === 'w' ? kg(value) : String(Math.round(value)));
        paintBar();
    }

    // One number of one set, and the weight carried to the open sets below it.
    function setValue(ei, si, field, value) {
        const ex = exercises[ei];
        ex.rows[si][field] = value;
        ex.rows[si].edited = true;
        const input = rowEl(ei, si)?.querySelector(`[data-f="${field}"]`);
        if (input && input.value !== value) input.value = value;
        fitField(input);
        if (field !== 'w') return;
        for (let j = si + 1; j < ex.rows.length; j++) {
            const next = ex.rows[j];
            if (next.done || next.edited) continue;
            next.w = value;
            const target = rowEl(ei, j)?.querySelector('[data-f="w"]');
            if (target) target.value = value;
            fitField(target);
        }
    }

    // ---- saving -----------------------------------------------------------
    function check(ex, row) {
        const weightProblem = checkWeight(ex, row);
        if (weightProblem) return weightProblem;
        const reps = toNumber(row.r);
        if (reps == null || reps < 1 || reps > MAX_REPS || !Number.isInteger(reps)) {
            return { field: 'r', message: ex.timed ? 'Add the seconds you held it.' : 'Add how many reps you did.' };
        }
        return null;
    }

    // The weight first (it is left of the reps): a lift needs more than 0 kg,
    // a bodyweight exercise may leave it empty or 0.
    function checkWeight(ex, row) {
        if (ex.timed) return null;
        const text = String(row.w ?? '').trim();
        const weight = toNumber(text);
        const logged = weight == null ? null : Math.round(weight * 100) / 100;
        if (!isBodyweight(ex) && (logged == null || logged <= 0)) return { field: 'w', message: WEIGHT_PROBLEM };
        if (text !== '' && (logged == null || logged < 0 || logged > MAX_WEIGHT)) {
            return { field: 'w', message: 'That weight doesn’t look right.' };
        }
        return null;
    }

    // Both return null when it worked, or a message to show under the set.
    async function saveSet(ei, si) {
        if (!canSave) return null;
        const ex = exercises[ei];
        const row = ex.rows[si];
        const { error } = await db.from('set_logs').upsert({
            user_id: user.id,
            log_date: today,
            exercise: ex.name,
            set_number: si + 1,
            weight_kg: ex.timed || !(toNumber(row.w) > 0) ? null : toNumber(row.w),   // no weight = bodyweight
            reps: Math.round(toNumber(row.r))
        }, { onConflict: 'user_id,log_date,exercise,set_number' });
        return error ? 'Not saved. Check your connection and tap again.' : null;
    }

    async function removeSet(ei, si) {
        if (!canSave) return null;
        const { error } = await db.from('set_logs').delete()
            .eq('user_id', user.id).eq('log_date', today)
            .eq('exercise', exercises[ei].name).eq('set_number', si + 1);
        return error ? 'Couldn&rsquo;t untick it. Tap again.' : null;
    }

    async function toggle(ei, si) {
        const ex = exercises[ei];
        const row = ex.rows[si];
        const el = rowEl(ei, si);
        if (!el || el.classList.contains('is-saving') || ex.swapping) return;

        if (!row.done) {
            const problem = check(ex, row);
            if (problem) {
                showProblem(ei, si, problem);
                return;
            }
        }

        const wasDone = row.done;
        row.done = !wasDone;
        if (row.done) row.edited = true;
        paintRow(ei, si, 'saving');
        const failure = wasDone ? await removeSet(ei, si) : await saveSet(ei, si);
        if (failure) row.done = wasDone;
        if (!failure && row.done && workoutStartedAt === null) workoutStartedAt = Date.now();
        if (!failure && row.done) lastSetAt = Date.now();
        // A tick starts the rest before the next set (none after the last); an
        // untick puts the bar back on the set to do.
        if (!failure && row.done && nextSet()) startRest();
        else if (!failure) stopRest('cancel');
        paintRow(ei, si, failure ? 'failed' : '', failure || '');
        progress();
        if (failure || !row.done) return;
        // The end state is drawn (the row ticked, the rest bar up): the tick's motion plays on top.
        const next = nextSet();
        const ticked = rowEl(ei, si);
        if (ticked) playTick(ticked);
        // The last set of the exercise on screen: the next one comes up (after the full combo).
        if (next && next.ei !== ei && ei === viewCard && ex.rows.every((r) => r.done)) {
            setTimeout(() => {
                const still = nextSet();
                if (viewCard === ei && still && still.ei !== ei && !document.activeElement?.matches('#woBody input')) switchView(still.ei);
            }, forge() && motion() ? TICK_MOTION_MS : MOVE_ON_MS);
        }
    }

    // ---- swapping an exercise ---------------------------------------------
    // Swaps live on the plan row (exercise_swaps) under the plan's own name for
    // the exercise, so one swap changes every day that has it. plan-engine.js
    // applies them and works out the next object to save.
    // Applied even with no swaps left: a copy moved while a swap was on holds
    // the swapped names, and its baseExercises bring the plan's own back.
    function withSwaps(session) {
        if (typeof applyExerciseSwaps !== 'function') return session;
        if (typeof liveMovedSession === 'function') return liveMovedSession(session, planRow);
        return applyExerciseSwaps(session, planRow?.exercise_swaps || null);
    }

    // The plan's own line behind each card (plan-engine keeps them as
    // baseExercises), or null when they aren't known: a moved copy without
    // them may hold swapped names, so its cards go by name instead.
    function planLinesFor(slot, day, count) {
        if (slot.moved && !Array.isArray(slot.session.baseExercises)) return null;
        const base = day.baseExercises;
        if (Array.isArray(base) && base.length === count) return base;
        // Without swap support in plan-engine the lines are the plan's own.
        return typeof applyExerciseSwaps === 'function' ? null : day.exercises;
    }

    // The plan's name behind a name that may already be a swap.
    function planKeyFor(name) {
        return typeof swapKeyFor === 'function' ? swapKeyFor(planRow?.exercise_swaps, name) : name;
    }

    // Before the exercise list has loaded this simply finds nothing.
    function libraryItem(name) {
        try {
            return window.BroteinExercises?.find(name) || null;
        } catch (error) {
            return null;
        }
    }

    // Whether a set may be logged with no weight (empty or 0 = bodyweight).
    // plan-engine.js's own exercise list first (it is loaded with the page),
    // then the exercise library's kit; with neither known, last time decides:
    // a set logged with no weight before means bodyweight.
    function isBodyweight(ex) {
        if (ex.timed) return true;
        const planned = typeof EXERCISES !== 'undefined' && Array.isArray(EXERCISES)
            ? EXERCISES.find((e) => e.name === ex.name) : null;
        if (planned) return NO_LOAD_EQUIP.includes(planned.equip);
        const item = libraryItem(ex.name);
        if (item) return NO_LOAD_EQUIP.includes(String(item.equip || '').toLowerCase());
        return ex.last.length > 0 && ex.last.some((s) => !(s.w > 0));
    }

    // The card's new target, worked out as plan-engine does for what it saves:
    // seconds for something held or walked, 8–12 for a lift in a timed slot,
    // otherwise the slot's own target.
    function targetFor(newName, oldTarget) {
        if (typeof swapTarget === 'function') return swapTarget(newName, oldTarget);
        return /\d\s*(s|sec|secs|seconds)\b/i.test(oldTarget) ? '8–12' : oldTarget;
    }

    // Every name on today's cards, plus what the library calls it, so a swap
    // can't put one exercise on two cards: both would write the same set rows.
    function namesOnCards() {
        const names = [];
        exercises.forEach((ex) => {
            names.push(ex.name);
            if (ex.swapTo) names.push(ex.swapTo);   // a card still swapping counts as its new name
            const item = libraryItem(ex.name);
            if (item && item.name !== ex.name) names.push(item.name);
        });
        return names;
    }

    // A card mid-save, mid-remove or mid-swap waits, or old and new names mix.
    function cardBusy(ei) {
        const ex = exercises[ei];
        return !ex || ex.swapping || ex.removingSet || Boolean(document.querySelector(`[data-card="${ei}"] .wo-set.is-saving`));
    }

    // Resolves once no card is busy, checked every tenth of a second.
    function settled() {
        return new Promise((resolve) => {
            const check = () => (exercises.some((ex, ei) => cardBusy(ei)) ? setTimeout(check, 100) : resolve());
            check();
        });
    }

    function openSwap(ei) {
        if (!window.BroteinExercises || cardBusy(ei)) return;
        window.BroteinExercises.openPicker({
            // Translated on its own: the whole title, with the name in it, is in no dictionary.
            title: (window.BroteinI18n ? window.BroteinI18n.t('Swap') : 'Swap') + ' ' + exercises[ei].name,
            exclude: namesOnCards(),
            onPick: (item) => { swapExercise(ei, item); }
        });
    }

    // The card keeps its place (indexes tie rows to it) and its number of sets;
    // its name, target, "Last time" and rows switch to the new exercise.
    async function swapExercise(ei, item) {
        const ex = exercises[ei];
        if (!item || !item.name || cardBusy(ei)) return;
        // Picking the plan's own exercise again undoes the swap, under the plan's name.
        const planItem = libraryItem(ex.planName);
        const backToPlan = item.name.toLowerCase() === ex.planName.toLowerCase() || Boolean(planItem && planItem.id === item.id);
        const picked = typeof cleanExerciseName === 'function' ? cleanExerciseName(item.name) : item.name;
        const newName = backToPlan ? ex.planName : picked;
        const oldName = ex.name;
        const oldTarget = ex.target;
        if (!newName || newName === oldName) return;

        const logged = ex.rows.some((row) => row.done);
        if (logged) {
            const message = `Swapping removes the sets you logged for ${oldName} today.`;
            const ok = window.BroteinUI
                ? await window.BroteinUI.confirm(message, { title: 'Swap exercise', confirmLabel: 'Swap' })
                : window.confirm(message);
            if (!ok || cardBusy(ei) || ex.name !== oldName) return;
        }

        ex.swapping = true;
        ex.swapTo = newName;
        redrawCard(ei);
        try {
            if (logged && canSave) {
                const { error } = await db.from('set_logs').delete()
                    .eq('user_id', user.id).eq('log_date', today).eq('exercise', oldName);
                if (error) {
                    const failed = `Couldn't remove the sets you logged for ${oldName}, so nothing was swapped. Check your connection and try again.`;
                    if (window.BroteinUI) window.BroteinUI.notify(failed, { title: 'Swap exercise' });
                    else notice(escapeHtml(failed));
                    return;
                }
            }

            const target = backToPlan ? (ex.planTarget || targetFor(newName, oldTarget)) : targetFor(newName, oldTarget);
            const shape = parseExerciseLine(`Swap — 1 × ${target}`);
            ex.name = newName;
            ex.alternates = [];
            ex.target = shape.target;
            ex.timed = shape.timed;
            ex.lowReps = shape.lowReps;
            ex.sets = ex.rows.length;      // keeps any sets added today
            ex.savedToPlan = false;
            buildOne(ex, []);              // the old exercise's rows and ticks go now, history follows

            saveSwap(ex, oldName, oldTarget, backToPlan ? newName : { name: newName, id: item.id ?? null });

            if (canSave) buildOne(ex, await loadHistory([newName]));
        } catch (error) {
            console.error('Swap failed:', error);
        } finally {
            ex.swapping = false;
            ex.swapTo = null;
            redrawCard(ei);
            progress();
        }
    }

    function unmigrated(error) {
        return ['42703', '42501', 'PGRST204'].includes(error.code) || /exercise_swaps|permission denied/i.test(error.message || '');
    }

    // Marked so a later save that works can clear it again.
    function swapNotice(text) {
        notice(`<span data-swap-notice>${text}</span>`);
    }

    // Saves the swap into the plan; picking the plan's own exercise (a plain
    // name) takes the swap out again. One save at a time, each from the newest
    // swaps, so quick swaps on two cards don't overwrite each other. A missing
    // update policy shows up as no row coming back.
    function saveSwap(ex, oldName, oldTarget, picked) {
        if (!planRow) return;
        const newName = typeof picked === 'string' ? picked : picked.name;
        swapSaves = swapSaves.then(async () => {
            if (typeof nextExerciseSwaps !== 'function') {
                swapNotice('Swapped for today. Refresh the page to save swaps to your plan.');
                return;
            }
            const next = nextExerciseSwaps(planRow.exercise_swaps, oldName, picked, oldTarget, ex.baseLine || undefined);
            const value = Object.keys(next).length ? next : null;
            const { data, error } = await db.from('workout_plans')
                .update({ exercise_swaps: value }).eq('user_id', user.id).select('id');

            if (error && !unmigrated(error)) {
                swapNotice('Swapped for today, but it couldn&rsquo;t be saved to your plan. Check your connection, then refresh the page and swap it again to keep it.');
                return;
            }
            if (error || !data?.length) {
                swapNotice('Swapped for today. Saving swaps to your plan needs the latest database update.');
                return;
            }
            planRow.exercise_swaps = value;
            if ($('wkNotice').querySelector('[data-swap-notice]')) notice('');
            if (ex.name !== newName) return;   // swapped again meanwhile
            ex.savedToPlan = true;
            const notes = document.querySelector(`[data-card="${exercises.indexOf(ex)}"] .wo-ex-notes`);
            if (notes && !notes.querySelector('.ex-saved')) notes.insertAdjacentHTML('beforeend', SAVED_NOTE);
        }).catch((error) => console.warn('Swap not saved to the plan:', error));
    }

    // ---- events -----------------------------------------------------------
    $('woBody').addEventListener('click', async (event) => {
        const tick = event.target.closest('.wo-tick');
        if (tick) {
            const el = tick.closest('.wo-set');
            toggle(Number(el.dataset.e), Number(el.dataset.s));
            return;
        }
        const form = event.target.closest('[data-form]');
        if (form) {
            const ex = exercises[Number(form.dataset.form)];
            if (ex && window.BroteinExercises) window.BroteinExercises.openForm(ex.name);
            return;
        }
        const swap = event.target.closest('[data-swap]');
        if (swap) {
            openSwap(Number(swap.dataset.swap));
            return;
        }
        const pick = event.target.closest('[data-view]');
        if (pick) {
            switchView(Number(pick.dataset.view));
            return;
        }
        const add = event.target.closest('[data-add]');
        if (add) {
            const ei = Number(add.dataset.add);
            const ex = exercises[ei];
            if (ex.removingSet || ex.swapping) return;
            if (ex.rows.length >= MAX_SETS) {
                const limitNotice = add.closest('.wo-ex').querySelector('.set-limit-notice');
                if (limitNotice) limitNotice.hidden = false;
                return;
            }
            const prev = ex.rows[ex.rows.length - 1] || { w: '', r: '' };
            ex.rows.push({ w: prev.w, r: prev.r, done: false, edited: false });
            redrawCard(ei);
            progress();
            return;
        }
        const remove = event.target.closest('[data-remove]');
        if (remove) {
            const ei = Number(remove.dataset.remove);
            const ex = exercises[ei];
            if (ex.removingSet || ex.swapping || ex.rows.length <= MIN_SETS) return;

            const setIndex = ex.rows.length - 1;
            const row = ex.rows[setIndex];
            if (row.done) {
                ex.removingSet = true;
                remove.closest('.wo-set-actions').querySelectorAll('button').forEach((button) => { button.disabled = true; });
                const failure = await removeSet(ei, setIndex);
                ex.removingSet = false;
                if (failure) {
                    paintRow(ei, setIndex, 'failed', failure);
                    const actions = document.querySelector(`[data-card="${ei}"] .wo-set-actions`);
                    if (actions) {
                        actions.querySelector('.add-set').disabled = false;
                        actions.querySelector('.remove-set').disabled = ex.rows.length <= MIN_SETS;
                    }
                    return;
                }
            }

            ex.rows.pop();
            redrawCard(ei);
            progress();
        }
    });

    // Typing a weight carries it down to the sets below that haven't been
    // touched yet, so one change covers the whole exercise.
    $('woBody').addEventListener('input', (event) => {
        const input = event.target.closest('input[data-f]');
        if (!input) return;
        const el = input.closest('.wo-set');
        const ei = Number(el.dataset.e);
        const si = Number(el.dataset.s);
        setValue(ei, si, input.dataset.f, input.value);
        if (el.classList.contains('is-failed') && !exercises[ei].rows[si].done) paintRow(ei, si, '');
        paintBar();
    });

    // While a number is typed the bar steps aside (on a phone the keyboard
    // covers it anyway); moving on to the next field keeps it away.
    $('woBody').addEventListener('focusin', (event) => {
        if (event.target.matches('input[data-f]')) document.documentElement.classList.add('is-typing');
    });
    $('woBody').addEventListener('focusout', (event) => {
        if (event.relatedTarget && event.relatedTarget.matches('#woBody input[data-f]')) return;
        document.documentElement.classList.remove('is-typing');
        paintBar();
    });

    // The bar's Tick is the next row's own tick: the same checks, save and
    // message. One at a time, so a quick second tap can't tick the set after.
    $('woBar').addEventListener('click', (event) => {
        // Start: on to the logging page, nothing saved.
        if (event.target.closest('[data-start]')) {
            started = true;
            viewCard = -1;
            render();
            window.scrollTo({ top: 0 });
            if (window.HM) play('screen-transitions', $('main'), { dir: 'forward' });
            $('woBar').querySelector('[data-tick]')?.focus({ preventScroll: true });
            return;
        }
        const step = event.target.closest('[data-step]');
        if (step) {
            stepNext(step.dataset.step, Number(step.dataset.dir));
            return;
        }
        if (event.target.closest('[data-skip]')) {
            stopRest('skip');
            paintBar();
            return;
        }
        if (event.target.closest('[data-tick]')) {
            const next = nextSet();
            if (!next || document.querySelector('#woBody .wo-set.is-saving')) return;
            if (next.ei !== viewCard) switchView(next.ei);
            toggle(next.ei, next.si);
            return;
        }
        if (event.target.closest('[data-finish]')) finish();
    });
    $('finishEarly').addEventListener('click', () => finish());
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && rest) restResync = true;
        restTick();
    });

    // Fixing a number on a set that's already ticked saves it again.
    $('woBody').addEventListener('change', async (event) => {
        const input = event.target.closest('input[data-f]');
        if (!input) return;
        const el = input.closest('.wo-set');
        const ei = Number(el.dataset.e);
        const si = Number(el.dataset.s);
        const ex = exercises[ei];
        const row = ex.rows[si];
        if (!row.done || ex.swapping) return;
        const problem = check(ex, row);
        if (problem) {
            showProblem(ei, si, problem, false);   // the field was just left: no pulling focus back
            return;
        }
        paintRow(ei, si, 'saving');
        const failure = await saveSet(ei, si);
        paintRow(ei, si, failure ? 'failed' : '', failure || '');
    });

    // ---- finishing --------------------------------------------------------
    // A full week is still recorded (two achievements count them); it pays nothing.
    async function maybeWeekXp() {
        const layout = getWeeklyTrainingLayout(Number(planRow.days), overrides);
        const monday = mondayOf(now);
        let training = 0;
        let done = 0;
        for (let i = 0; i < 7; i++) {
            if (!layout[i]) continue;
            training++;
            const d = new Date(monday);
            d.setDate(monday.getDate() + i);
            if (weekLogs[dayKey(d)]?.workout_done) done++;
        }
        if (training > 0 && done === training) {
            await window.BroteinXP.grantWeekCompleteXp(dayKey(monday));
            await window.BroteinXP.claim();
        }
    }

    // How an exercise done today compares with last time, for the finish
    // card: 'up' (a heavier top set, or more reps or seconds at the same
    // weight), 'same' or 'down', with today's top set and last time's.
    function compare(ex) {
        const done = ex.rows.filter((r) => r.done).map((r) => ({ w: toNumber(r.w) || 0, r: toNumber(r.r) || 0 }));
        if (!done.length || !ex.last.length) return null;
        const last = ex.last.map((s) => ({ w: s.w || 0, r: s.r || 0 }));
        const state = (a, b) => (a > b ? 'up' : a === b ? 'same' : 'down');
        if (ex.timed) {
            const best = Math.max(...done.map((s) => s.r));
            const before = Math.max(...last.map((s) => s.r));
            return { ex, state: state(best, before), gain: `+${best - before} s`,
                was: fill('{now}, was {then}', { now: setText(ex, 0, best), then: setText(ex, 0, before) }),
                now: { w: 0, r: best }, then: { w: 0, r: before } };
        }
        // The top set: the heaviest weight, with the most reps done at it.
        const top = (sets) => {
            const w = Math.max(...sets.map((s) => s.w));
            return { w, r: Math.max(...sets.filter((s) => s.w === w).map((s) => s.r)) };
        };
        const now = top(done);
        const then = top(last);
        if (now.w !== then.w) {
            return { ex, state: state(now.w, then.w), gain: `+${kg(now.w - then.w)} kg`,
                was: fill('{now}, was {then}', { now: setText(ex, now.w, now.r), then: setText(ex, then.w, then.r) }),
                now, then };
        }
        // The same weight: every rep done at it counts, so a better second set shows too.
        const reps = done.filter((s) => s.w === now.w).map((s) => s.r);
        const before = last.filter((s) => s.w === now.w).map((s) => s.r);
        const sum = (list) => list.reduce((n, r) => n + r, 0);
        const was = reps.length === 1 && before.length === 1
            ? fill('{now}, was {then}', { now: setText(ex, now.w, reps[0]), then: setText(ex, then.w, before[0]) })
            : now.w ? fill('{n} reps at {w} kg, was {m}', { n: sum(reps), w: kg(now.w), m: sum(before) })
            : fill('{n} reps, was {m}', { n: sum(reps), m: sum(before) });
        return { ex, state: state(sum(reps), sum(before)), gain: gainReps(sum(reps) - sum(before)), was, now, then };
    }

    // Today's best set of an exercise: the heaviest, with the most reps at
    // that weight (the longest hold for a timed one).
    function bestSet(ex) {
        const done = ex.rows.filter((r) => r.done).map((r) => ({ w: ex.timed ? 0 : toNumber(r.w) || 0, r: toNumber(r.r) || 0 }));
        if (!done.length) return null;
        return done.reduce((best, s) => (s.w > best.w || (s.w === best.w && s.r > best.r) ? s : best));
    }

    // One set to aim at next time, as an amber chip.
    function goalHtml(ex, set) {
        const numbers = ex.timed ? `${set.r}<small> s</small>`
            : set.w ? `${kg(set.w)}<small> kg</small> &times; ${set.r}`
            : `${set.r}<small> ${escapeHtml(fill(set.r === 1 ? 'rep' : 'reps'))}</small>`;
        return `<div class="wo-goal">${icon('target', 'ic-sm')}<span class="nm" data-no-translate>${escapeHtml(ex.name)}</span><b data-no-translate>${numbers}</b></div>`;
    }

    // The top of the finish card: what went up since last time. A first
    // session gets one set to beat next time, the same numbers get that set
    // plus one rep, and a session that came in under gets last time's set
    // back as the goal.
    function progressHtml() {
        const results = exercises.map(compare).filter(Boolean);
        const up = results.filter((c) => c.state === 'up');
        if (up.length) {
            return `<h2 class="wo-fin-title" id="doneTitle">Better than last time.</h2>
                <ul class="wo-gains">${up.map((c) => `<li><span class="nm" data-no-translate>${escapeHtml(c.ex.name)}</span><b class="up" data-no-translate>${escapeHtml(c.gain)}</b><span class="was" data-no-translate>${escapeHtml(c.was)}</span></li>`).join('')}</ul>`;
        }
        const first = exercises.find((ex) => bestSet(ex));
        if (firstSession()) {
            // A plan you built names its days after body parts, which aren't translated.
            const name = planRow?.answers?.kind === 'custom' || !window.BroteinI18n ? dayTitle : window.BroteinI18n.t(dayTitle);
            const moved = exercises.filter((ex) => ex.rows.some((r) => r.done)).length;
            const saved = fill(moved === 1 ? '1 exercise is saved.' : moved === exercises.length ? 'All {n} exercises are saved.' : '{n} exercises are saved.', { n: moved });
            return `<h2 class="wo-fin-title" id="doneTitle" data-no-translate>${escapeHtml(fill('First {name} logged.', { name }))}</h2>
                ${first ? `<p class="wo-fin-lead">Next time, beat:</p>${goalHtml(first, bestSet(first))}` : ''}
                ${canSave && moved ? `<p class="wo-fin-note" data-no-translate>${escapeHtml(saved + ' ' + fill('Next time every number is filled in for you.'))}</p>` : ''}`;
        }
        const down = results.find((c) => c.state === 'down');
        if (down || !results.length) {
            const goal = down ? goalHtml(down.ex, down.then) : first ? goalHtml(first, bestSet(first)) : '';
            return `<h2 class="wo-fin-title" id="doneTitle">Session logged.</h2>
                ${goal ? `<p class="wo-fin-lead">Next time, beat:</p>${goal}` : ''}`;
        }
        const same = results.find((c) => !c.ex.timed) || results[0];
        const goal = same.ex.timed ? { w: 0, r: same.now.r + 5 } : { w: same.now.w, r: same.now.r + 1 };
        const note = sameNote(same);
        return `<h2 class="wo-fin-title" id="doneTitle">Same as last time.</h2>
            <p class="wo-fin-lead">${same.ex.timed ? 'Next time, hold it a little longer.' : 'Next time, one more rep.'}</p>
            ${goalHtml(same.ex, goal)}
            ${note ? `<p class="wo-fin-note" data-no-translate>${escapeHtml(note)}</p>` : ''}`;
    }

    // Every exercise is new today: the finish card says so and names the next session.
    function firstSession() {
        return exercises.every((ex) => !ex.last.length);
    }

    // "Today and 12 Oct: 60 kg × 6 on all 3 sets." under the same-as-last-time
    // goal, when the top set matched; "on all" (or "on both") only when every set did.
    function sameNote(c) {
        if (c.now.w !== c.then.w || c.now.r !== c.then.r) return '';
        const sets = (list) => list.map((s) => ({ w: c.ex.timed ? 0 : s.w || 0, r: s.r || 0 }));
        const todays = sets(c.ex.rows.filter((r) => r.done).map((r) => ({ w: toNumber(r.w), r: toNumber(r.r) })));
        const before = sets(c.ex.last);
        const matches = (s) => s.w === c.now.w && s.r === c.now.r;
        const all = todays.length > 1 && todays.length === before.length && todays.every(matches) && before.every(matches);
        const values = { date: shortDate(c.ex.lastDate), set: setText(c.ex, c.now.w, c.now.r), n: todays.length };
        const text = !all ? 'Today and {date}: {set}.' : todays.length === 2 ? 'Today and {date}: {set} on both sets.' : 'Today and {date}: {set} on all {n} sets.';
        return fill(text, values);
    }

    // The finish card: the day's photo, the day and what went up, the duel, the
    // streak with the RP it paid, what else was earned, and the numbers.
    // fresh: the session was just finished (not a revisit), so the card
    // celebrates (see celebrate()).
    function summary(fresh = false) {
        const sets = counts().done;
        const moves = exercises.filter((ex) => ex.rows.some((r) => r.done)).length;
        const calories = estimateCalories();
        const stats = [fill(sets === 1 ? '1 set' : '{n} sets', { n: sets }), fill(moves === 1 ? '1 exercise' : '{n} exercises', { n: moves })];
        if (calories != null) stats.push(fill('about {n} kcal', { n: calories.toLocaleString() }));
        const kicker = slotInfo ? `${dateLine}, ${dayOf.charAt(0).toLowerCase()}${dayOf.slice(1)}` : dateLine;

        inWorkout = false;
        sessionXp = 0;
        streakDrawn = false;
        onCard = true;
        view = '';
        setScreen('done');
        paintBar();
        $('woHead').innerHTML = '';
        $('woEnd').hidden = true;
        $('woBody').innerHTML = `<div class="wo-finish${fresh ? ' is-fresh' : ''}">
            <section class="wo-finish-card" aria-labelledby="doneTitle">
                ${photoHtml()}
                <div class="wo-sheet">
                    <p class="k-caps" data-no-translate>${escapeHtml(kicker)}</p>
                    <p class="wo-finish-day" id="wkTitle" data-no-translate>${escapeHtml(dayTitle)}</p>
                    ${progressHtml()}
                </div>
            </section>
            <div class="wo-duel-slot"><a class="zd-done wo-duel" id="doneDuel" href="/html/duels.html" hidden></a></div>
            <div class="wo-streak" id="doneStreak"></div>
            <ul class="wo-earned" id="doneEarned"></ul>
            <p class="wo-stats" data-no-translate>${escapeHtml(stats.join(', '))}</p>
            <div class="wo-finish-acts">
                <a class="k-btn is-primary" href="/html/home.html">Back home</a>
                <button type="button" class="k-btn" id="editAgain">Edit sets</button>
            </div>
        </div>`;
        $('editAgain').addEventListener('click', () => {
            viewCard = -1;
            render();
            window.scrollTo({ top: 0, behavior: motion() ? 'smooth' : 'auto' });
        });
        paintScenes($('woBody'));
        window.scrollTo({ top: 0, behavior: motion() ? 'smooth' : 'auto' });
        if (fresh && window.HM) play('screen-transitions', $('woBody'), { dir: 'forward' });
        const streak = paintStreak(fresh);
        paintDuel();
        return streak;
    }

    // This week's duel on the finish card (duels.js): the two faces, what
    // today added and who leads, a row that opens Duels. Only during a live
    // duel; with none, before the database update or if the server fails, the
    // row stays hidden. Asked after the sets have landed, so today counts.
    function paintDuel() {
        const row = $('doneDuel');
        if (!row || !window.BroteinDuels) return;
        window.BroteinDuels.finish(row, { today })
            .catch((error) => console.warn('Could not show the duel on the finish card:', error));
    }

    // "6 days to the next flame.", from the five flame stages.
    function nextFlameText(current) {
        if (!window.BroteinStreak || !window.BroteinStreak.tier) return '';
        const stage = window.BroteinStreak.tier(current);
        for (let n = current + 1; n <= 365; n++) {
            if (window.BroteinStreak.tier(n).level <= stage.level) continue;
            const left = n - current;
            return fill(left === 1 ? '1 day to the next flame.' : '{n} days to the next flame.', { n: left });
        }
        return '';
    }

    // "Next up: Pull on Tuesday.", for the first finish card.
    function nextUpText() {
        const i18n = window.BroteinI18n;
        // A plan you built names its days after body parts, which aren't translated.
        const session = planRow?.answers?.kind === 'custom' || !i18n ? nextUp.title : i18n.t(nextUp.title);
        const day = nextUp.date.toLocaleDateString(i18n ? i18n.getLanguage() : undefined, { weekday: 'long' });
        return fill('Next up: {session} on {day}.', { session, day });
    }

    // The plan's days for the streak card, so this week's perfect week follows the plan
    // (js/month-calendar.js); without it the week is judged on its finished days only.
    function plannedDays() {
        const month = window.BroteinMonth;
        return month && month.planner ? month.planner({ plan: planRow, overrides, moves: planMoves }) : undefined;
    }

    // The streak block: the orange streak card (streak.js cardHtml, lit by js/motion/streak-fire.js),
    // the RP this session paid under it (placeXp), and how far the next flame is (on a first
    // session, the next session in the plan instead).
    function streakHtml(s, fresh = false) {
        const card = s && window.BroteinStreak && window.BroteinStreak.cardHtml ? window.BroteinStreak.cardHtml(s, { planned: plannedDays() }) : '';
        if (!card) return '<p class="wo-streak-zero">Your streak is not available right now.</p>';
        const current = Number(s.current) || 0;
        const next = !current ? '' : firstSession() && nextUp ? nextUpText() : nextFlameText(current);
        // Right after a finish the server has counted today (the morning count).
        const counted = fresh && s.today === 'done' && current
            ? `<p class="wo-streak-counted" data-no-translate>${escapeHtml(fill('Today counts: your streak is {n} and the flame is lit.', { n: current }))}</p>`
            : '';
        return `${card}${counted}${next ? `<p class="wo-streak-next" data-no-translate>${escapeHtml(next)}</p>` : ''}`;
    }

    // The streak on the finish card, asked from the server after the save, so
    // it only celebrates what the server has counted. Resolves with it.
    async function paintStreak(fresh = false) {
        const slot = $('doneStreak');
        const streak = slot && window.BroteinStreak ? await window.BroteinStreak.mine() : null;
        if (!slot || !slot.isConnected) return null;   // the card was left meanwhile
        if (window.BroteinStreak) slot.innerHTML = streakHtml(streak, fresh);
        if (fresh && streak) markFinished({ streak: Number(streak.current) || 0 });
        // A fresh finish: the card waits gray, on yesterday's number, until celebrate() lights it.
        const card = slot.querySelector('.sf-card');
        const before = fresh && card ? await Promise.resolve(streakBefore).catch(() => null) : null;
        const was = before ? Number(before.current) || 0 : -1;
        const current = Number(streak && streak.current) || 0;
        if (card && was >= 0 && current > was) play('streak-fire', card, { action: 'gray', num: was });
        else if (card) play('streak-fire', card, { action: streak.today === 'done' ? 'lit' : 'gray', num: current });
        streakDrawn = true;
        placeXp(fresh);
        return streak;
    }

    // What the session paid, counted up once in the streak box (on its own in
    // the box when there is no streak to sit beside).
    function showXp(paid) {
        sessionXp = Number(paid && paid.xp) || 0;
        if (sessionXp) markFinished({ xp: sessionXp });
        placeXp(true);
    }

    function placeXp(fresh) {
        const slot = $('doneStreak');
        if (!sessionXp || !streakDrawn || !slot || slot.querySelector('.wo-rp')) return;
        const holder = slot;
        holder.insertAdjacentHTML('beforeend', `<p class="wo-rp"><b>+<span data-rp-num>${sessionXp}</span></b> <span>${escapeHtml(fill('RP'))}</span></p>`);
        const rp = holder.querySelector('.wo-rp');
        if (fresh) play('rp-countup', rp, { from: 0, to: sessionXp, floor: 0, ceil: sessionXp, step: 0, num: rp.querySelector('[data-rp-num]'), delay: 650, ms: 700 });
    }

    // For Home: a workout was just finished, so its reel lights once (PLAN 9.3).
    function markFinished(values) {
        try {
            const before = JSON.parse(sessionStorage.getItem(FINISHED_KEY) || 'null');
            const base = before && before.date === today ? before : { date: today, at: Date.now() };
            sessionStorage.setItem(FINISHED_KEY, JSON.stringify({ ...base, ...values }));
        } catch (error) { /* storage blocked: Home simply does not play it */ }
    }

    // With the toasts off, whatever else finishing earned (an achievement, a
    // new rank) arrives here and is listed in the card. The session's own RP
    // is already counting up in the streak box.
    document.addEventListener('brotein:xp', (event) => {
        const item = event.detail || {};
        const list = $('doneEarned');
        if (!list || item.label === 'Session done') return;
        let title = item.label;
        let note = '';
        let value = item.name;
        if (item.label === 'Achievement unlocked') {
            title = item.name;
            note = item.label;
            value = item.gain;
            if (celebrating) {
                if (toastsOpen) achievementToast(item);
                else earnedQueue.push(item);
            }
        } else if (item.label === 'New rank') {
            // "Platinum" over "New rank · 650 RP to Emerald", as the toast says
            // it; the gain is what is left to the next rank, never a reward.
            title = item.name;
            note = item.gain ? fill(item.label) + ' · ' + item.gain : item.label;
            value = '';
        }
        list.insertAdjacentHTML('beforeend', `<li><span><b>${escapeHtml(title)}</b>${note ? `<small>${escapeHtml(note)}</small>` : ''}</span>${value ? `<em data-no-translate>${escapeHtml(value)}</em>` : ''}</li>`);
    });

    function achievementToast(item) {
        const known = (window.BroteinXP && window.BroteinXP.ACHIEVEMENTS || []).find((a) => a.title === item.name);
        play('achievement-unlock', null, {
            key: known ? known.key : '',
            title: item.name,
            note: fill('Achievement unlocked'),
            icon: 'medal',
            delay: ACHIEVEMENT_DELAY_MS
        });
    }

    // ---- the big moments after a finish --------------------------------------
    // A personal best: a set today heavier than every earlier set of that
    // exercise, and the server's records list (my_records) agrees it is the
    // record, set today. Asked only when a heavier set is seen here. Resolves
    // with the best ones, biggest jump first, or null.
    async function findPersonalBests() {
        const heavier = exercises.filter((ex) => !ex.timed && ex.prevBest && ex.rows.some((r) => r.done && (toNumber(r.w) || 0) > ex.prevBest.w));
        if (!heavier.length || !db) return null;
        let res;
        try {
            res = await db.rpc('my_records');
        } catch (error) {
            res = { error };
        }
        if (!res || res.error || !Array.isArray(res.data)) {
            console.warn('No personal best check (my_records):', res && res.error ? res.error.message || res.error : 'no answer');
            return null;
        }
        const found = heavier.map((ex) => {
            const record = res.data.find((r) => r && r.exercise === ex.name);
            const w = Number(record && record.weight_kg);
            if (!record || String(record.achieved_on).slice(0, 10) !== today || !(w > ex.prevBest.w)) return null;
            return { ex, w, r: Number(record.reps) || 0, jump: w - ex.prevBest.w };
        }).filter(Boolean).sort((a, b) => b.jump - a.jump);
        return found.length ? found : null;
    }

    // The crack for a personal best, once per exercise and day.
    function personalBestCrack(found) {
        if (!found) return null;
        const fresh = found.filter((f) => firstTime(`pb:${f.ex.name}:${today}`));
        if (!fresh.length) return null;
        const top = fresh[0];
        const before = top.ex.prevBest;
        const reps = fill(top.r === 1 ? '1 rep' : '{n} reps', { n: top.r });
        const also = fresh.slice(1).map((f) => `${f.ex.name} ${kg(f.w)} kg`);
        // "Up from" only when the earlier best was looked for over the year-long
        // history; from the six-week window alone it could name the wrong set.
        const upFrom = prevBestFromYear.has(top.ex.name)
            ? [fill('Up from {set} on {date}.', { set: `${kg(before.w)} kg × ${before.r}`, date: shortDate(before.date) })]
            : [];
        const line = upFrom.concat(also.length ? [fill('Also {list}.', { list: also.join(', ') })] : []).join(' ');
        return {
            kind: 'pb',
            kicker: `${top.ex.name}, ${reps}`,
            value: `${kg(top.w)} kg`,
            line,
            shareText: fill('New personal best on HAVOC: {name} {set}.', { name: top.ex.name, set: `${kg(top.w)} kg × ${top.r}` })
        };
    }

    // The crack for a rank up (grant_workout_done_xp's best_before and best),
    // once per rank and season.
    async function rankCrack(paid) {
        const ranks = window.BroteinRanks;
        if (!ranks || !paid || !paid.best || ranks.index(paid.best) <= ranks.index(paid.best_before)) return null;
        const season = (rankBefore && rankBefore.season && rankBefore.season.year) || today.slice(0, 4);
        if (!firstTime(`rank:${season}:${paid.best}`)) return null;
        const mine = await Promise.resolve(ranks.myRank()).catch(() => null);
        const rp = Number(mine && mine.rp);
        const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);
        return {
            kind: 'rank',
            rank: paid.best,   // the NEW rank: the lightning takes its colours
            kicker: paid.best_before ? fill('Up from {rank}', { rank: t(ranks.name(paid.best_before)) }) : '',
            value: t(ranks.name(paid.best)),
            line: rp > 0 ? fill('{n} RP reached.', { n: window.HavocUI ? window.HavocUI.fmt(rp) : rp }) : ''
        };
    }

    // Plays one crack and resolves when it is closed (at once if it could not play).
    function playCrack(opts) {
        return new Promise((resolve) => {
            if (!window.HavocCrack) { resolve(); return; }
            const impact = $('doneTitle') || $('wkTitle');
            window.HavocCrack.play({ ...opts, impact, onClose: resolve }).then((shown) => { if (!shown) resolve(); });
        });
    }

    function within(promise, ms) {
        return Promise.race([promise, new Promise((resolve) => setTimeout(resolve, ms, null))]);
    }

    // Finished workouts in total (for the milestones), or null if it cannot be counted.
    async function countWorkouts() {
        const res = await db.from('calendar_logs').select('log_date', { count: 'exact', head: true })
            .eq('user_id', user.id).eq('workout_done', true);
        if (res.error || typeof res.count !== 'number') {
            console.warn('No workout count (milestones):', res.error ? res.error.message || res.error : 'no count');
            return null;
        }
        return res.count;
    }

    // A milestone (25, 50 ... workouts or streak days) reached with this finish.
    function milestoneCrack(workouts, was, current) {
        const ms = window.HavocMilestones;
        return ms ? ms.take({ workouts, streakWas: was, streakNow: current, today }) : null;
    }

    // A division up inside the same rank (Gold III to Gold II): a small toast, once per
    // division and season (js/milestones.js). A whole rank up is the rank crack instead.
    async function divisionMoment(paid, crack) {
        const ms = window.HavocMilestones;
        const ranks = window.BroteinRanks;
        if (!ms || !ms.divisionUp || !ranks || !rankBefore || (crack && crack.kind === 'rank') || !(Number(paid && paid.xp) > 0)) return;
        const after = await Promise.resolve(ranks.myRank({ fresh: true })).catch(() => null);
        const moment = ms.divisionUp(rankBefore, after);
        if (moment) play('achievement-unlock', null, { title: moment.title, note: moment.note, icon: 'medal', href: '/html/ranked.html', delay: ACHIEVEMENT_DELAY_MS });
    }

    // After a fresh finish, in this order (PLAN 9.4): a milestone (the rarest,
    // always first), then one crack (a personal best, else a rank up; never
    // two), then the flame lights, then the achievement toasts. The moments
    // are queued: each crack waits until the one before is closed.
    async function celebrate(streakShown, paidPromise) {
        // The crack files are loaded first: if they cannot load, no crack is
        // played and no milestone, personal best or rank is marked as seen.
        const canCrack = window.HavocCrack ? Promise.resolve(window.HavocCrack.load()).catch(() => false) : Promise.resolve(false);
        const [found, paid, crackReady, workouts, streak, before] = await Promise.all([
            findPersonalBests().catch(() => null),
            within(paidPromise, RP_WAIT_MS),
            canCrack,
            countWorkouts().catch(() => null),
            Promise.resolve(streakShown).catch(() => null),
            Promise.resolve(streakBefore).catch(() => null)
        ]);
        if (!$('doneStreak')) return;   // Edit sets was tapped meanwhile
        const current = Number(streak && streak.current) || 0;
        // The morning count: the flame lights only when today's finish moved
        // the streak up (not when the server had already counted today).
        const was = before ? Number(before.current) || 0 : current - 1;
        const milestone = crackReady ? milestoneCrack(workouts, was, current) : null;
        if (milestone) await playCrack(milestone);
        const crack = crackReady ? personalBestCrack(found) || await rankCrack(paid).catch(() => null) : null;
        if (crack) await playCrack(crack);
        const card = document.querySelector('#doneStreak .sf-card');
        if (card && current >= 1 && current > was) play('streak-fire', card, { from: was, to: current });
        await divisionMoment(paid, crack);
        toastsOpen = true;
        earnedQueue.splice(0).forEach(achievementToast);
    }

    // Marks today done in the calendar, then shows the finish card. Reached
    // from the bar once every set is ticked, from "Finish early" under the
    // list, and from "Done today" later on (which shows the card again).
    // The card replaces the list and hides the buttons under it: keyboard
    // focus that was on one of them goes to the card's title, so a screen
    // reader reads the card from the top (what it earned is listed under it).
    function focusCard() {
        const active = document.activeElement;
        if (active && active !== document.body && active.isConnected && active.getClientRects().length > 0) return;
        const title = $('doneTitle');
        if (!title) return;
        title.tabIndex = -1;
        title.focus({ preventScroll: true });
    }

    async function finish() {
        if (doneToday) {
            // A set still saving lands first, so the duel row counts it.
            await settled();
            summary();
            focusCard();
            return;
        }
        if (finishing) return;
        // A ticked set edited to a bad value (0 kg, or cleared) was not saved,
        // so the database still holds the old weight: the finish stops on it
        // until it is fixed (the change handler saves it) or unticked.
        const unfixed = document.querySelector('#woBody .wo-set.is-done.is-failed input[aria-invalid="true"]');
        if (unfixed) {
            unfixed.focus();
            unfixed.select();
            shake(unfixed);
            return;
        }
        finishing = true;
        finishError = '';
        paintBar();
        // A set still saving (or a swap, or a set being removed) lands first,
        // so the card counts only what was kept. A save that fails stops the
        // finish, so its message stays on the set to tap again.
        const failed = document.querySelectorAll('#woBody .wo-set.is-failed').length;
        await settled();
        if (document.querySelectorAll('#woBody .wo-set.is-failed').length > failed) {
            finishing = false;
            paintBar();
            return;
        }
        const { error } = await db.from('calendar_logs').upsert(
            { user_id: user.id, log_date: today, workout_done: true },
            { onConflict: 'user_id,log_date' }
        );
        finishing = false;
        if (error) {
            finishError = 'Could not save. Try again.';
            paintBar();
            return;
        }
        weekLogs[today] = { ...(weekLogs[today] || {}), workout_done: true };
        workoutFinishedAt = Date.now();
        doneToday = true;
        celebrating = true;
        toastsOpen = false;
        earnedQueue = [];
        markFinished({});
        const streakShown = summary(true);
        focusCard();
        let paidAnswer = null;
        let answered = () => {};
        const paidPromise = new Promise((resolve) => { answered = resolve; });
        celebrate(streakShown, paidPromise).catch((err) => console.warn('Finish moments skipped:', err));
        try {
            if (window.BroteinXP) {
                paidAnswer = await window.BroteinXP.grantWorkoutDoneXp(today);
                answered(paidAnswer);
                showXp(paidAnswer);
                await window.BroteinXP.claim();
                await maybeWeekXp();
            }
        } catch (err) {
            console.error('Workout RP failed:', err.message);
        } finally {
            answered(paidAnswer);
        }
    }

    $('finishBtn').addEventListener('click', () => finish());

    load().catch((error) => {
        console.error('Workout page failed to load:', error);
        showCard('Something went wrong', 'The workout couldn&rsquo;t load. Refresh the page to try again.');
    });
})();
