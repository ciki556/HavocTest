// Today's workout: weight × reps for every set, nothing else. Each set is filled
// in from the last time that exercise was done, so most sets take one tap. A set
// is saved the moment it's ticked; "Finish workout" marks the day done in the
// calendar and pays the same XP as "Mark done" there. While a workout is on, a
// bar along the bottom takes the tab bar's place: the next set and one Tick,
// the rest after each tick, then Finish.
(function () {
    const $ = (id) => document.getElementById(id);
    const db = window.broteinSupabase;
    const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const MIN_SETS = 2;
    const MAX_SETS = 5;
    const REST_SECONDS = 90;    // the rest the bar counts down after every tick
    const RECENT_LIMIT = 1000;  // also PostgREST's default row cap
    const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
    const ARROW = '<svg class="arr" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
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
    let nextUp = null;          // { title, date } of the plan's next session this week, for the first finish card
    let inWorkout = false;      // the sets are on screen and today isn't finished: the bar is up
    let rest = null;            // { endsAt } while the bar counts a rest down
    let restTimer = 0;
    let finishing = false;
    let finishError = '';
    let lastBarHtml = '';
    let sessionXp = 0;          // what finishing paid, counted up in the streak box
    let streakDrawn = false;

    // The finish card shows what was earned itself, so this page has no XP toasts.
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

    // The tab bar is hidden during a workout, so the link at the top says
    // where it goes back to: the calendar when that's where the person came
    // from, otherwise Home.
    (function backLink() {
        const link = document.querySelector('.wk-back');
        let from = null;
        try {
            from = document.referrer ? new URL(document.referrer) : null;
        } catch (error) { /* no usable referrer: Home */ }
        if (!link || !from || from.origin !== location.origin || !/calendar\.html$/.test(from.pathname)) return;
        link.href = from.pathname + from.search;
        link.innerHTML = '<i class="ph ph-arrow-left"></i> Calendar';
    })();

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
        return new Date(key + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    }

    // ---- screens that aren't the workout ---------------------------------
    // links: [[href, label], ...]; the first is the main action.
    function showCard(title, text, links = []) {
        // These titles are ours, so they translate (a day title above does not).
        $('wkTitle').removeAttribute('data-no-translate');
        $('wkTitle').textContent = title;
        const buttons = links.map(([href, label], i) => i === 0
            ? `<a class="btn accent" href="${href}">${label} <i class="ph ph-arrow-right"></i></a>`
            : `<a class="btn quiet" href="${href}">${label}</a>`).join('');
        $('wkBody').innerHTML = `<section class="panel card wk-card">
            <p style="margin-top:0">${text}</p>
            ${buttons ? `<div class="wk-acts">${buttons}</div>` : ''}
        </section>`;
        $('wkFoot').style.display = 'none';
        $('wkProgress').style.display = 'none';
    }

    function notice(html) {
        $('wkNotice').innerHTML = html ? `<div class="wk-notice">${html}</div>` : '';
    }

    // ---- loading ----------------------------------------------------------
    async function load() {
        $('wkDate').textContent = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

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
            // Sessions moved in the calendar that land today or later.
            db.from('calendar_reschedules').select('original_date, rescheduled_date, session_data')
                .eq('user_id', user.id).gte('rescheduled_date', today)
        ]);

        planRow = planRes.data || null;
        if (profileRes.error) console.warn('Could not load profile weight for the calorie estimate:', profileRes.error.message);
        bodyWeightKg = resolveBodyWeightKg(profileRes.data, planRow);
        overrides = Array.isArray(profileRes.data?.training_day_overrides) ? profileRes.data.training_day_overrides : null;
        (logsRes.data || []).forEach((row) => { weekLogs[row.log_date] = row; });
        doneToday = Boolean(weekLogs[today]?.workout_done);

        if (!planRow) {
            showCard('No plan yet', 'Get a workout plan first: answer a few questions and it&rsquo;s built for you, or pick the exercises yourself. Then every training day shows up here.',
                [['/html/plan.html', 'Answer nine questions'], ['/html/workout-builder.html', 'Pick my own exercises']]);
            return;
        }

        const schedule = weeklyScheduleFromRow(planRow, overrides);
        let slot = schedule[weekdayIndex(now)];
        // A session moved here in the calendar is today's workout; a day a
        // session was moved away from is free.
        const moves = movesRes.data || [];
        const movedIn = moves.find((m) => m.rescheduled_date === today && m.session_data);
        if (movedIn) slot = { type: 'training', session: movedIn.session_data, moved: true };
        else if (moves.some((m) => m.original_date === today)) slot = { type: 'rest' };
        if (!slot || slot.type !== 'training') {
            showCard('Rest day', 'Nothing is scheduled today. Recovery is part of the plan. Training anyway? Change your days in the calendar to move a session to today.', [['/html/calendar.html', 'Open calendar']]);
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
        dayTitle = day.title;
        $('wkTitle').textContent = day.title;
        // Day titles stay English: some ('Legs', 'Arms', 'Back') match words
        // i18n.js translates elsewhere, and a half-translated week reads worse.
        $('wkTitle').setAttribute('data-no-translate', '');
        $('wkDate').textContent += slot.moved ? ', moved session' : `, day ${slot.dayNumber}`;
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
        return data || [];
    }

    // Each exercise gets rows to tick. Rows already saved today come back ticked;
    // the rest are filled from the newest earlier session of the same exercise.
    function buildExercises(history) {
        exercises.forEach((ex) => buildOne(ex, history));
    }

    // One card's "Last time" and rows; also used again after a swap.
    function buildOne(ex, history) {
        const mine = history.filter((h) => h.exercise === ex.name);
        const todays = mine.filter((h) => h.log_date === today);
        const lastDate = mine.find((h) => h.log_date < today)?.log_date || null;
        ex.lastDate = lastDate;
        ex.last = lastDate
            ? mine.filter((h) => h.log_date === lastDate).map((h) => ({ w: h.weight_kg == null ? null : Number(h.weight_kg), r: Number(h.reps) }))
            : [];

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
                ? { w: kg(from.w), r: String(from.r), done: false, edited: false }
                : { w: '', r: ex.lowReps == null ? '' : String(ex.lowReps), done: false, edited: false };
            if (todaysWeight !== null) row.w = todaysWeight;
            ex.rows.push(row);
        }
    }

    // ---- drawing ----------------------------------------------------------
    function lastLine(ex) {
        const sets = ex.last.map((s) => ex.timed ? `${s.r} s` : `${s.w == null ? 'BW' : kg(s.w)} &times; ${s.r}`).join(' &middot; ');
        return `Last time, ${shortDate(ex.lastDate)}: <b>${sets}</b>`;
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
        return text.replace(/ /g, '\u00a0');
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
        return gain ? `<p class="set-gain"><span class="hide">Beat last time by </span><span data-no-translate>${escapeHtml(gain)}</span></p>` : '';
    }

    function rowHtml(ex, ei, row, si) {
        const weight = ex.timed ? '' : `<label><input type="text" inputmode="decimal" autocomplete="off" data-f="w" value="${escapeHtml(row.w)}" placeholder="0" aria-label="Set ${si + 1} weight in kilograms"><span>kg</span></label>`;
        return `<div class="set${ex.timed ? ' timed' : ''}${row.done ? ' done' : ''}" data-e="${ei}" data-s="${si}">
            <span class="no">${si + 1}</span>
            ${weight}
            <label><input type="text" inputmode="numeric" autocomplete="off" data-f="r" value="${escapeHtml(row.r)}" placeholder="${ex.timed ? 'sec' : 'reps'}" aria-label="Set ${si + 1} ${ex.timed ? 'seconds' : 'reps'}"><span>${ex.timed ? 'sec' : 'reps'}</span></label>
            <button type="button" class="tick" aria-pressed="${row.done}" aria-label="Set ${si + 1} done">${TICK}</button>
        </div>${gainHtml(ex, row, si)}`;
    }

    // How to do it (the exercise's form sheet) and Swap, as two round icon
    // buttons beside the name. Left out if exercise-library.js didn't load.
    function toolsHtml(ex, ei) {
        if (!window.BroteinExercises) return '';
        return `<div class="ex-icons">
                <button type="button" class="ex-icon" data-form="${ei}" aria-label="How to do it" aria-describedby="exName${ei}"><i class="ph ph-book-open-text" aria-hidden="true"></i></button>
                <button type="button" class="ex-icon" data-swap="${ei}" aria-label="${ex.swapping ? 'Swapping…' : 'Swap exercise'}" aria-describedby="exName${ei}"${ex.swapping ? ' disabled' : ''}><i class="ph ph-arrows-left-right" aria-hidden="true"></i></button>
            </div>`;
    }

    function cardHtml(ex, ei) {
        return `<section class="panel card ex" data-card="${ei}"${ex.swapping ? ' aria-busy="true"' : ''}>
            <div class="ex-head">
                <div class="ex-name">
                    <h2 id="exName${ei}" data-no-translate>${escapeHtml(ex.name)}</h2>
                    <p class="ex-target" data-no-translate>${escapeHtml(targetText(ex))}</p>
                    ${ex.alternates.length ? `<p class="ex-alt">or <span data-no-translate>${ex.alternates.map(escapeHtml).join(' / ')}</span></p>` : ''}
                    ${ex.swapping ? '<p class="ex-swapping" role="status">Swapping…</p>' : ''}
                    ${ex.savedToPlan ? SAVED_NOTE : ''}
                </div>
                ${toolsHtml(ex, ei)}
            </div>
            ${ex.last.length ? `<p class="ex-last">${lastLine(ex)}</p>` : ''}
            ${ex.rows.map((row, si) => rowHtml(ex, ei, row, si)).join('')}
            <div class="set-actions">
                <button type="button" class="add-set" data-add="${ei}"><i class="ph ph-plus" aria-hidden="true"></i> Add a set</button>
                ${ex.rows.length > MIN_SETS ? `<button type="button" class="remove-set" data-remove="${ei}"><i class="ph ph-minus" aria-hidden="true"></i> Remove a set</button>` : ''}
            </div>
            <p class="set-limit-notice" role="status" hidden>Woah, slow down buddy, more than 5 sets isn't optimal.</p>
        </section>`;
    }

    // "First time", said once above the first exercise while any exercise
    // has no history (a swap can change that); the cards with history keep
    // their "Last time" line.
    function paintHint() {
        // A save that comes back after the finish card is up leaves it alone.
        if (document.querySelector('#wkBody .done-card')) return;
        const fresh = exercises.filter((ex) => !ex.last.length);
        const kind = !fresh.length ? '' : fresh.every((ex) => ex.timed) ? 'timed' : 'weight';
        const old = $('wkHint');
        if ((old ? old.dataset.kind : '') === kind) return;
        if (old) old.remove();
        if (!kind) return;
        const text = kind === 'timed'
            ? 'First time. Enter the seconds and tick each set.'
            : 'First time. Enter a weight once, the other sets follow.';
        $('wkBody').insertAdjacentHTML('afterbegin', `<p class="wk-hint" id="wkHint" data-kind="${kind}"><i class="ph ph-hand-tap" aria-hidden="true"></i><span>${text}</span></p>`);
    }

    // While today isn't finished the workout is on: the bar replaces the tab
    // bar and the foot below the list offers to finish early. Once it is
    // finished (Edit sets, or a visit later in the day) the old foot says so.
    function render() {
        inWorkout = !doneToday && exercises.length > 0;
        $('wkBody').innerHTML = exercises.map(cardHtml).join('');
        $('wkProgress').style.display = '';
        $('wkFoot').style.display = inWorkout ? 'none' : '';
        $('wkEnd').hidden = !inWorkout;
        progress();
    }

    function redrawCard(ei) {
        const old = document.querySelector(`[data-card="${ei}"]`);
        if (old) old.outerHTML = cardHtml(exercises[ei], ei);
    }

    function counts() {
        const total = exercises.reduce((n, ex) => n + ex.rows.length, 0);
        const done = exercises.reduce((n, ex) => n + ex.rows.filter((r) => r.done).length, 0);
        return { done, total };
    }

    function progress() {
        const { done, total } = counts();
        const pct = total ? Math.round(done / total * 100) : 0;
        $('wkBar').firstElementChild.style.width = pct + '%';
        $('wkBar').setAttribute('aria-valuenow', String(pct));
        $('wkCount').textContent = fill('{done} of {total} sets', { done, total });
        $('wkHead').classList.toggle('is-done', doneToday);
        paintHint();

        const btn = $('finishBtn');
        if (doneToday) {
            btn.disabled = false;
            btn.textContent = 'Done today ✓';
            $('wkFootNote').textContent = 'Changes still save as you go.';
        }
        paintBar();
    }

    function rowEl(ei, si) {
        return document.querySelector(`.set[data-e="${ei}"][data-s="${si}"]`);
    }

    function paintRow(ei, si, state, message) {
        const el = rowEl(ei, si);
        if (!el) return;
        const ex = exercises[ei];
        const row = ex.rows[si];
        el.classList.toggle('done', row.done);
        el.classList.toggle('saving', state === 'saving');
        el.classList.toggle('failed', state === 'failed');
        el.querySelector('.tick').setAttribute('aria-pressed', String(row.done));
        // Under the row: what it beat last time by, then any error.
        while (el.nextElementSibling?.matches('.set-gain, .set-err')) el.nextElementSibling.remove();
        if (message) el.insertAdjacentHTML('afterend', `<p class="set-err">${message}</p>`);
        if (state !== 'saving') el.insertAdjacentHTML('afterend', gainHtml(ex, row, si));
    }

    // ---- the workout bar --------------------------------------------------
    // Along the bottom while the workout is on, in the tab bar's place: the
    // set it will log next in big numbers with one Tick (the same as that
    // row's own tick), the rest after each tick counting down, then Finish
    // once every set is ticked. It steps aside while a number is typed, since
    // the phone's keyboard is up, and for the finish card.
    function nextSet() {
        for (let ei = 0; ei < exercises.length; ei++) {
            const si = exercises[ei].rows.findIndex((row) => !row.done);
            if (si >= 0) return { ei, si };
        }
        return null;
    }

    function barHtml() {
        const next = nextSet();
        if (!next) {
            const { done, total } = counts();
            // Only time measured here: from the first set saved today to the last.
            const minutes = workoutStartedAt === null || lastSetAt === null ? null : Math.round((lastSetAt - workoutStartedAt) / 60000);
            const sub = finishError || (minutes >= 1 && minutes <= 240 ? fill('sets in {m} min', { m: minutes }) : 'sets');
            return `<div class="wbar-in">
                <div class="wbar-text"><b class="wbar-big" data-no-translate>${escapeHtml(fill('{done} of {total}', { done, total }))}</b><span class="wbar-sub${finishError ? ' is-bad' : ''}">${escapeHtml(sub)}</span></div>
                <button type="button" class="btn accent wbar-finish" data-finish${finishing ? ' disabled' : ''}><i class="ph ph-flag-checkered" aria-hidden="true"></i> ${finishing ? 'Saving…' : 'Finish workout'}</button>
            </div>`;
        }
        const ex = exercises[next.ei];
        const row = ex.rows[next.si];
        const numbers = setText(ex, row.w, row.r) || fill('Set {n}', { n: next.si + 1 });
        if (rest) {
            return `<button type="button" class="wbar-in" data-skip>
                <span class="wbar-text"><b class="wbar-big"><span class="dim">Rest</span> <span class="wbar-time" data-no-translate></span></b><span class="wbar-sub" data-no-translate>${escapeHtml(fill('Next: {name} set {n}, {set}', { name: ex.name, n: next.si + 1, set: numbers }))}</span></span>
                <span class="wbar-skip">Skip <i class="ph ph-skip-forward" aria-hidden="true"></i></span>
            </button>`;
        }
        return `<div class="wbar-in">
            <div class="wbar-text"><b class="wbar-big" data-no-translate>${escapeHtml(numbers)}</b><span class="wbar-sub" data-no-translate>${escapeHtml(fill('{name}, set {n} of {total}', { name: ex.name, n: next.si + 1, total: ex.rows.length }))}</span></div>
            <button type="button" class="wbar-tick" data-tick aria-label="${escapeHtml(fill('Tick set {n} of {name}', { n: next.si + 1, name: ex.name }))}">${TICK}<span>Tick</span></button>
        </div>`;
    }

    // Drawn again only when what it says has changed, so a tap that starts
    // as a field loses focus still lands on the same button.
    function paintBar() {
        const bar = $('wbar');
        const next = inWorkout ? nextSet() : null;
        document.documentElement.classList.toggle('in-workout', inWorkout);
        document.querySelectorAll('.set.is-next').forEach((el) => el.classList.remove('is-next'));
        if (next) rowEl(next.ei, next.si)?.classList.add('is-next');
        if (!inWorkout) {
            stopRest();
            bar.hidden = true;
            return;
        }
        if (!next) stopRest();
        const { done } = counts();
        $('finishEarly').hidden = !done || !next;
        $('finishEarly').disabled = finishing;
        $('wkEndNote').textContent = finishError || 'Every ticked set is saved straight away.';
        $('wkEndNote').classList.toggle('is-bad', Boolean(finishError));

        bar.hidden = false;
        bar.classList.toggle('is-rest', Boolean(next && rest));
        bar.setAttribute('aria-label', !next ? 'Workout done' : rest ? 'Rest' : 'Next set');
        const html = barHtml();
        if (html !== lastBarHtml) {
            lastBarHtml = html;
            bar.innerHTML = html;
        }
        restTick();
    }

    function startRest() {
        rest = { endsAt: Date.now() + REST_SECONDS * 1000 };
        clearInterval(restTimer);
        restTimer = setInterval(restTick, 250);
    }

    function stopRest() {
        rest = null;
        clearInterval(restTimer);
        restTimer = 0;
    }

    // Counted from the clock, not from the timer's ticks, so a rest still
    // ends on time when the phone was locked or the app was in the background.
    function restTick() {
        if (!rest) return;
        const bar = $('wbar');
        const left = rest.endsAt - Date.now();
        if (left <= 0) {
            stopRest();
            // A short buzz where the phone allows it, unless the rest ran out
            // long ago while the app was away.
            if (left > -2000 && navigator.vibrate) navigator.vibrate(200);
            paintBar();
            return;
        }
        const seconds = Math.ceil(left / 1000);
        const time = bar.querySelector('.wbar-time');
        if (time) time.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
        bar.style.setProperty('--left', (left / (REST_SECONDS * 1000) * 100).toFixed(2) + '%');
    }

    // ---- saving -----------------------------------------------------------
    function check(ex, row) {
        const reps = toNumber(row.r);
        if (reps == null || reps < 1 || reps > 999 || !Number.isInteger(reps)) {
            return { field: 'r', message: ex.timed ? 'Add the seconds you held it.' : 'Add how many reps you did.' };
        }
        if (!ex.timed) {
            const weight = toNumber(row.w);
            if (row.w.trim() !== '' && (weight == null || weight < 0 || weight > 1000)) {
                return { field: 'w', message: 'That weight doesn’t look right.' };
            }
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
            weight_kg: ex.timed ? null : toNumber(row.w),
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
        if (!el || el.classList.contains('saving') || ex.swapping) return;

        if (!row.done) {
            const problem = check(ex, row);
            if (problem) {
                paintRow(ei, si, 'failed', problem.message);
                el.querySelector(`[data-f="${problem.field}"]`)?.focus();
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
        // A tick starts the rest before the next set; an untick puts the bar
        // back on the set to do.
        if (!failure && row.done) startRest();
        if (!failure && !row.done) stopRest();
        paintRow(ei, si, failure ? 'failed' : '', failure || '');
        progress();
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
        return !ex || ex.swapping || ex.removingSet || Boolean(document.querySelector(`[data-card="${ei}"] .set.saving`));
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
            const name = document.querySelector(`[data-card="${exercises.indexOf(ex)}"] .ex-name`);
            if (name && !name.querySelector('.ex-saved')) name.insertAdjacentHTML('beforeend', SAVED_NOTE);
        }).catch((error) => console.warn('Swap not saved to the plan:', error));
    }

    // ---- events -----------------------------------------------------------
    $('wkBody').addEventListener('click', async (event) => {
        const tick = event.target.closest('.tick');
        if (tick) {
            const el = tick.closest('.set');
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
        const add = event.target.closest('[data-add]');
        if (add) {
            const ei = Number(add.dataset.add);
            const ex = exercises[ei];
            if (ex.removingSet || ex.swapping) return;
            if (ex.rows.length >= MAX_SETS) {
                const limitNotice = add.closest('.ex').querySelector('.set-limit-notice');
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
                remove.closest('.set-actions').querySelectorAll('button').forEach((button) => { button.disabled = true; });
                const failure = await removeSet(ei, setIndex);
                ex.removingSet = false;
                if (failure) {
                    paintRow(ei, setIndex, 'failed', failure);
                    const actions = document.querySelector(`[data-card="${ei}"] .set-actions`);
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
    $('wkBody').addEventListener('input', (event) => {
        const input = event.target.closest('input[data-f]');
        if (!input) return;
        const el = input.closest('.set');
        const ei = Number(el.dataset.e);
        const si = Number(el.dataset.s);
        const ex = exercises[ei];
        const field = input.dataset.f;
        ex.rows[si][field] = input.value;
        ex.rows[si].edited = true;
        if (field === 'w') {
            for (let j = si + 1; j < ex.rows.length; j++) {
                const next = ex.rows[j];
                if (next.done || next.edited) continue;
                next.w = input.value;
                const target = rowEl(ei, j)?.querySelector('[data-f="w"]');
                if (target) target.value = input.value;
            }
        }
        if (el.classList.contains('failed') && !ex.rows[si].done) paintRow(ei, si, '');
        paintBar();
    });

    // While a number is typed the bar steps aside (on a phone the keyboard
    // covers it anyway); moving on to the next field keeps it away.
    $('wkBody').addEventListener('focusin', (event) => {
        if (event.target.matches('input[data-f]')) document.documentElement.classList.add('is-typing');
    });
    $('wkBody').addEventListener('focusout', (event) => {
        if (event.relatedTarget && event.relatedTarget.matches('#wkBody input[data-f]')) return;
        document.documentElement.classList.remove('is-typing');
        paintBar();
    });

    // The bar's Tick is the next row's own tick: the same checks, save and
    // message. One at a time, so a quick second tap can't tick the set after.
    $('wbar').addEventListener('click', (event) => {
        if (event.target.closest('[data-skip]')) {
            stopRest();
            paintBar();
            return;
        }
        if (event.target.closest('[data-tick]')) {
            const next = nextSet();
            if (next && !document.querySelector('#wkBody .set.saving')) toggle(next.ei, next.si);
            return;
        }
        if (event.target.closest('[data-finish]')) finish();
    });
    $('finishEarly').addEventListener('click', () => finish());
    document.addEventListener('visibilitychange', restTick);

    // Fixing a number on a set that's already ticked saves it again.
    $('wkBody').addEventListener('change', async (event) => {
        const input = event.target.closest('input[data-f]');
        if (!input) return;
        const el = input.closest('.set');
        const ei = Number(el.dataset.e);
        const si = Number(el.dataset.s);
        const ex = exercises[ei];
        const row = ex.rows[si];
        if (!row.done || ex.swapping) return;
        const problem = check(ex, row);
        if (problem) {
            paintRow(ei, si, 'failed', problem.message);
            return;
        }
        paintRow(ei, si, 'saving');
        const failure = await saveSet(ei, si);
        paintRow(ei, si, failure ? 'failed' : '', failure || '');
    });

    // ---- finishing --------------------------------------------------------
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

    // One set to aim at next time, in a dashed box like today's open link.
    function goalHtml(ex, set) {
        const numbers = ex.timed ? `${set.r}<small> s</small>`
            : set.w ? `${kg(set.w)}<small> kg</small> &times; ${set.r}`
            : `${set.r}<small> ${escapeHtml(fill(set.r === 1 ? 'rep' : 'reps'))}</small>`;
        return `<div class="pf-target"><i class="ph ph-target" aria-hidden="true"></i><span class="nm" data-no-translate>${escapeHtml(ex.name)}</span><b data-no-translate>${numbers}</b></div>`;
    }

    // The top of the finish card, in Archivo: what went up since last time.
    // A first session gets one set to beat next time, the same numbers get
    // that set plus one rep, and a session that came in under gets last
    // time's set back as the goal.
    function progressHtml() {
        const results = exercises.map(compare).filter(Boolean);
        const up = results.filter((c) => c.state === 'up');
        if (up.length) {
            return `<h2 class="pf-title" id="doneTitle">Better than last time.</h2>
                <ul class="pf-gains">${up.map((c) => `<li><span class="nm" data-no-translate>${escapeHtml(c.ex.name)}</span><b class="up" data-no-translate>${escapeHtml(c.gain)}</b><span class="was" data-no-translate>${escapeHtml(c.was)}</span></li>`).join('')}</ul>`;
        }
        const first = exercises.find((ex) => bestSet(ex));
        if (firstSession()) {
            // A plan you built names its days after body parts, which aren't translated.
            const name = planRow?.answers?.kind === 'custom' || !window.BroteinI18n ? dayTitle : window.BroteinI18n.t(dayTitle);
            const moved = exercises.filter((ex) => ex.rows.some((r) => r.done)).length;
            const saved = fill(moved === 1 ? '1 exercise is saved.' : moved === exercises.length ? 'All {n} exercises are saved.' : '{n} exercises are saved.', { n: moved });
            return `<h2 class="pf-title" id="doneTitle" data-no-translate>${escapeHtml(fill('First {name} logged.', { name }))}</h2>
                ${first ? `<p class="pf-lead">Next time, beat:</p>${goalHtml(first, bestSet(first))}` : ''}
                ${canSave && moved ? `<p class="pf-note" data-no-translate>${escapeHtml(saved + ' ' + fill('Next time every number is filled in for you.'))}</p>` : ''}`;
        }
        const down = results.find((c) => c.state === 'down');
        if (down || !results.length) {
            const goal = down ? goalHtml(down.ex, down.then) : first ? goalHtml(first, bestSet(first)) : '';
            return `<h2 class="pf-title" id="doneTitle">Session logged.</h2>
                ${goal ? `<p class="pf-lead">Next time, beat:</p>${goal}` : ''}`;
        }
        const same = results.find((c) => !c.ex.timed) || results[0];
        const goal = same.ex.timed ? { w: 0, r: same.now.r + 5 } : { w: same.now.w, r: same.now.r + 1 };
        const note = sameNote(same);
        return `<h2 class="pf-title" id="doneTitle">Same as last time.</h2>
            <p class="pf-lead">${same.ex.timed ? 'Next time, hold it a little longer.' : 'Next time, one more rep.'}</p>
            ${goalHtml(same.ex, goal)}
            ${note ? `<p class="pf-note" data-no-translate>${escapeHtml(note)}</p>` : ''}`;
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

    // fresh: the session was just finished (not a revisit), so the card
    // celebrates: today's link lights up and the XP counts up once, inside
    // the card. Sets, exercises and calories are one quiet line at the end.
    function summary(fresh = false) {
        const sets = counts().done;
        const moves = exercises.filter((ex) => ex.rows.some((r) => r.done)).length;
        const calories = estimateCalories();
        const stats = [fill(sets === 1 ? '1 set' : '{n} sets', { n: sets }), fill(moves === 1 ? '1 exercise' : '{n} exercises', { n: moves })];
        if (calories != null) stats.push(fill('about {n} kcal', { n: calories.toLocaleString() }));

        inWorkout = false;
        sessionXp = 0;
        streakDrawn = false;
        paintBar();
        $('wkProgress').style.display = 'none';
        $('wkFoot').style.display = 'none';
        $('wkEnd').hidden = true;
        $('wkBody').innerHTML = `<section class="panel raised done-card${fresh ? ' is-fresh' : ''}" aria-labelledby="doneTitle">
            ${progressHtml()}
            <div class="done-streak" id="doneStreak"></div>
            <ul class="pf-earned" id="doneEarned"></ul>
            <p class="pf-stats" data-no-translate>${escapeHtml(stats.join(', '))}</p>
            <div class="pf-acts">
                <a class="btn accent" href="/html/home.html">Back home <i class="ph ph-arrow-right"></i></a>
                <button type="button" class="btn quiet" id="editAgain">Edit sets</button>
            </div>
        </section>`;
        $('editAgain').addEventListener('click', () => { render(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        paintStreak(fresh);
    }

    // "6 days to the next flame.", from the five flame stages.
    function nextFlameText(current) {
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

    // The streak on the finish card: the chain with today's link, the XP
    // this session paid and how far the next flame is (on a first session,
    // the next session in the plan instead). Asked from the server
    // after the save, so it only celebrates what the server has counted.
    async function paintStreak(fresh = false) {
        const slot = $('doneStreak');
        const streak = slot && window.BroteinStreak ? await window.BroteinStreak.mine() : null;
        if (!slot || !slot.isConnected) return;   // the card was left meanwhile
        if (streak) {
            window.BroteinStreak.renderChain(slot, streak);
            const next = firstSession() && nextUp ? nextUpText() : nextFlameText(Number(streak.current) || 0);
            const chain = slot.querySelector('.streak-chain');
            if (next && chain) chain.insertAdjacentHTML('beforeend', `<p class="pf-next" data-no-translate>${escapeHtml(next)}</p>`);
            if (fresh) lightUp(slot, streak);
        }
        streakDrawn = true;
        placeXp();
    }

    // Just finished: today's link fills with a pop and a ring, the number ticks
    // up by one, and a new flame tier grows in with its name.
    function lightUp(slot, streak) {
        const motion = !window.matchMedia('(prefers-reduced-motion: reduce)').matches && Boolean(slot.animate);
        const current = Number(streak.current) || 0;
        const link = slot.querySelector('.chain-day.is-today .chain-mark');
        if (!motion || !link || !link.classList.contains('done') || current < 1) return;
        const arrive = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

        link.animate([
            { transform: 'scale(0.55)', opacity: 0.35 },
            { transform: 'scale(1.12)', opacity: 1, offset: 0.6 },
            { transform: 'scale(1)', opacity: 1 }
        ], { duration: 440, delay: 380, easing: arrive, fill: 'backwards' });
        const pulse = document.createElement('span');
        pulse.className = 'chain-pulse';
        link.appendChild(pulse);
        pulse.animate([{ transform: 'scale(1)', opacity: 0.6 }, { transform: 'scale(2.6)', opacity: 0 }],
            { duration: 600, delay: 560, easing: 'ease-out', fill: 'both' }).finished.then(() => pulse.remove());

        const number = slot.querySelector('.streak-count b');
        if (number) {
            number.textContent = String(current - 1);
            setTimeout(() => {
                number.animate([{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(-40%)', opacity: 0 }],
                    { duration: 160, easing: 'cubic-bezier(0.4, 0, 1, 1)' }).finished.then(() => {
                    number.textContent = String(current);
                    number.animate([{ transform: 'translateY(40%)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }],
                        { duration: 320, easing: arrive });
                });
            }, 620);
        }

        const before = window.BroteinStreak.tier(current - 1);
        const now = window.BroteinStreak.tier(current);
        const flame = slot.querySelector('.streak-flame');
        const picture = flame && flame.querySelector('img');
        if (picture && now.level > before.level) {
            // The stage before shows first, then the new one grows in.
            const src = picture.getAttribute('src');
            picture.setAttribute('src', src.replace(now.img, before.img));
            setTimeout(() => {
                picture.setAttribute('src', src);
                flame.animate([
                    { transform: 'scale(0.4) rotate(-12deg)', filter: 'drop-shadow(0 0 0 var(--accent))' },
                    { transform: 'scale(1.25) rotate(4deg)', filter: 'drop-shadow(0 0 14px var(--accent))', offset: 0.6 },
                    { transform: 'scale(1) rotate(0)', filter: 'drop-shadow(0 0 0 var(--accent))' }
                ], { duration: 640, easing: arrive });
                const count = slot.querySelector('.streak-count');
                if (count) {
                    const label = document.createElement('span');
                    label.className = 'streak-tierup';
                    label.textContent = now.name;
                    count.appendChild(label);
                    label.animate([{ transform: 'translateY(6px)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }],
                        { duration: 320, delay: 200, easing: arrive, fill: 'backwards' });
                }
            }, 900);
        }
    }

    // What the session paid, counted up once in the streak box (on its own in
    // the box when there is no streak to sit beside).
    function showXp(paid) {
        sessionXp = Number(paid && paid.xp) || 0;
        placeXp();
    }

    function placeXp() {
        const slot = $('doneStreak');
        if (!sessionXp || !streakDrawn || !slot || slot.querySelector('.pf-xp')) return;
        const xp = sessionXp;
        const line = document.createElement('p');
        line.className = 'pf-xp';
        line.innerHTML = '<b>+<span>0</span></b> XP';
        (slot.querySelector('.streak-top') || slot).appendChild(line);
        const value = line.querySelector('span');
        // A timer lands the final number whatever happens to the frames on
        // the way (a locked phone, a hidden tab).
        const land = () => { value.textContent = String(xp); };
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            land();
            return;
        }
        setTimeout(land, 1600);
        const started = performance.now() + 650;   // once today's link has lit up
        const step = (time) => {
            const t = Math.max(0, Math.min(1, (time - started) / 700));
            value.textContent = String(Math.round(xp * (1 - Math.pow(1 - t, 3))));
            if (t < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
    }

    // With the toasts off, whatever else finishing earned (the full week, an
    // achievement, a new level) arrives here and is listed in the card. The
    // session's own XP is already counting up in the streak box.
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
        } else if (item.label === 'Level up') {
            const level = String(item.name || '').match(/\d+/);
            title = level ? fill('Level {n}', { n: level[0] }) : item.name;
            note = item.label;
            value = '';
        }
        list.insertAdjacentHTML('beforeend', `<li><span><b>${escapeHtml(title)}</b>${note ? `<small>${escapeHtml(note)}</small>` : ''}</span>${value ? `<em data-no-translate>${escapeHtml(value)}</em>` : ''}</li>`);
    });

    // Marks today done in the calendar, then shows the finish card. Reached
    // from the bar once every set is ticked, from "Finish early" under the
    // list, and from "Done today" later on (which shows the card again).
    async function finish() {
        if (doneToday) {
            summary();
            return;
        }
        if (finishing) return;
        finishing = true;
        finishError = '';
        paintBar();
        // A set still saving (or a swap, or a set being removed) lands first,
        // so the card counts only what was kept. A save that fails stops the
        // finish, so its message stays on the set to tap again.
        const failed = document.querySelectorAll('#wkBody .set.failed').length;
        await settled();
        if (document.querySelectorAll('#wkBody .set.failed').length > failed) {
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
        summary(true);
        try {
            if (window.BroteinXP) {
                const paid = await window.BroteinXP.grantWorkoutDoneXp(today);
                showXp(paid);
                await window.BroteinXP.claim();
                await maybeWeekXp();
            }
        } catch (err) {
            console.error('Workout XP failed:', err.message);
        }
    }

    $('finishBtn').addEventListener('click', () => finish());

    load().catch((error) => {
        console.error('Workout page failed to load:', error);
        showCard('Something went wrong', 'The workout couldn&rsquo;t load. Refresh the page to try again.');
    });
})();
