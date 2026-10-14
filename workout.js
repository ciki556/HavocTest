// Today's workout: weight × reps for every set, nothing else. Each set is filled
// in from the last time that exercise was done, so most sets take one tap. A set
// is saved the moment it's ticked; "Finish workout" marks the day done in the
// calendar and pays the same XP as "Mark done" there.
(function () {
    const $ = (id) => document.getElementById(id);
    const db = window.broteinSupabase;
    const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const MIN_SETS = 2;
    const MAX_SETS = 5;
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
    let workoutFinishedAt = null;
    let swapSaves = Promise.resolve();   // plan saves run one after another, see saveSwap()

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
            showCard('Log in to train', 'Log in and today&rsquo;s workout from your plan shows up here, ready to tick off.', [['login.html', 'Log in']]);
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
                [['plan.html', 'Answer nine questions'], ['workout-builder.html', 'Pick my own exercises']]);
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
            showCard('Rest day', 'Nothing is scheduled today. Recovery is part of the plan. Training anyway? Change your days in the calendar to move a session to today.', [['calendar.html', 'Open calendar']]);
            return;
        }

        // A moved session is a frozen copy, so swaps saved since still need applying.
        const day = slot.moved ? withSwaps(slot.session) : slot.session;
        const lines = day.exercises;
        const baseLines = planLinesFor(slot, day, lines.length);
        $('wkTitle').textContent = day.title;
        // A plan you built names its days after body parts ("Back"), which the
        // translator would read as the navigation word.
        if (planRow.answers?.kind === 'custom') $('wkTitle').setAttribute('data-no-translate', '');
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
            if (doneToday) workoutFinishedAt = Math.max(...setStartTimes);
        }
        buildExercises(history);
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
        if (!ex.last.length) {
            return ex.timed ? 'First time. Enter the seconds and tick each set.'
                            : 'First time. Enter a weight once, the other sets follow.';
        }
        const sets = ex.last.map((s) => ex.timed ? `${s.r} s` : `${s.w == null ? 'BW' : kg(s.w)} &times; ${s.r}`).join(' &middot; ');
        return `Last time, ${shortDate(ex.lastDate)}: <b>${sets}</b>`;
    }

    function rowHtml(ex, ei, row, si) {
        const weight = ex.timed ? '' : `<label><input type="text" inputmode="decimal" autocomplete="off" data-f="w" value="${escapeHtml(row.w)}" placeholder="0" aria-label="Set ${si + 1} weight in kilograms"><span>kg</span></label>`;
        return `<div class="set${ex.timed ? ' timed' : ''}${row.done ? ' done' : ''}" data-e="${ei}" data-s="${si}">
            <span class="no">${si + 1}</span>
            ${weight}
            <label><input type="text" inputmode="numeric" autocomplete="off" data-f="r" value="${escapeHtml(row.r)}" placeholder="${ex.timed ? 'sec' : 'reps'}" aria-label="Set ${si + 1} ${ex.timed ? 'seconds' : 'reps'}"><span>${ex.timed ? 'sec' : 'reps'}</span></label>
            <button type="button" class="tick" aria-pressed="${row.done}" aria-label="Set ${si + 1} done">${TICK}</button>
        </div>`;
    }

    // Form and Swap. Left out if exercise-library.js didn't load.
    function toolsHtml(ex, ei) {
        if (!window.BroteinExercises) return '';
        return `<div class="ex-tools">
                <button type="button" class="btn quiet xs" data-form="${ei}" aria-describedby="exName${ei}"><i class="ph ph-info" aria-hidden="true"></i> Form</button>
                <button type="button" class="btn quiet xs" data-swap="${ei}" aria-describedby="exName${ei}"${ex.swapping ? ' disabled' : ''}><i class="ph ph-arrows-left-right" aria-hidden="true"></i> ${ex.swapping ? 'Swapping…' : 'Swap'}</button>
                ${ex.savedToPlan ? SAVED_NOTE : ''}
            </div>`;
    }

    function cardHtml(ex, ei) {
        const complete = ex.rows.length && ex.rows.every((r) => r.done);
        return `<section class="panel card ex${complete ? ' is-complete' : ''}" data-card="${ei}"${ex.swapping ? ' aria-busy="true"' : ''}>
            <div class="ex-top"><h2 id="exName${ei}" data-no-translate>${escapeHtml(ex.name)}</h2><span class="target">${ex.rows.length} &times; ${escapeHtml(ex.target)}</span></div>
            ${ex.alternates.length ? `<p class="ex-alt">or <span data-no-translate>${ex.alternates.map(escapeHtml).join(' / ')}</span></p>` : ''}
            ${toolsHtml(ex, ei)}
            <p class="ex-last">${lastLine(ex)}</p>
            ${ex.rows.map((row, si) => rowHtml(ex, ei, row, si)).join('')}
            <div class="set-actions">
                <button type="button" class="add-set" data-add="${ei}"><i class="ph ph-plus" aria-hidden="true"></i> Add a set</button>
                <button type="button" class="remove-set" data-remove="${ei}"${ex.rows.length <= MIN_SETS ? ' disabled' : ''}><i class="ph ph-minus" aria-hidden="true"></i> Remove a set</button>
            </div>
            <p class="set-limit-notice" role="status" hidden>Woah, slow down buddy, more than 5 sets isn't optimal.</p>
        </section>`;
    }

    function render() {
        $('wkBody').innerHTML = exercises.map(cardHtml).join('');
        $('wkProgress').style.display = '';
        $('wkFoot').style.display = '';
        progress();
    }

    function redrawCard(ei) {
        const old = document.querySelector(`[data-card="${ei}"]`);
        if (old) old.outerHTML = cardHtml(exercises[ei], ei);
    }

    function progress() {
        const total = exercises.reduce((n, ex) => n + ex.rows.length, 0);
        const done = exercises.reduce((n, ex) => n + ex.rows.filter((r) => r.done).length, 0);
        const pct = total ? Math.round(done / total * 100) : 0;
        $('wkBar').firstElementChild.style.width = pct + '%';
        $('wkBar').setAttribute('aria-valuenow', String(pct));
        $('wkCount').textContent = `${done} of ${total} sets`;
        $('wkHead').classList.toggle('is-done', doneToday);

        exercises.forEach((ex, ei) => {
            const card = document.querySelector(`[data-card="${ei}"]`);
            if (card) card.classList.toggle('is-complete', ex.rows.every((r) => r.done));
        });

        const btn = $('finishBtn');
        if (doneToday) {
            btn.disabled = false;
            btn.textContent = 'Done today ✓';
            $('wkFootNote').textContent = 'Changes still save as you go.';
        } else {
            btn.disabled = done === 0;
            btn.textContent = 'Finish workout';
            $('wkFootNote').textContent = done ? `${done} set${done === 1 ? '' : 's'} saved.` : 'Every ticked set is saved straight away.';
        }
    }

    function rowEl(ei, si) {
        return document.querySelector(`.set[data-e="${ei}"][data-s="${si}"]`);
    }

    function paintRow(ei, si, state, message) {
        const el = rowEl(ei, si);
        if (!el) return;
        const row = exercises[ei].rows[si];
        el.classList.toggle('done', row.done);
        el.classList.toggle('saving', state === 'saving');
        el.classList.toggle('failed', state === 'failed');
        el.querySelector('.tick').setAttribute('aria-pressed', String(row.done));
        if (el.nextElementSibling?.classList.contains('set-err')) el.nextElementSibling.remove();
        if (message) el.insertAdjacentHTML('afterend', `<p class="set-err">${message}</p>`);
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
            const tools = document.querySelector(`[data-card="${exercises.indexOf(ex)}"] .ex-tools`);
            if (tools && !tools.querySelector('.ex-saved')) tools.insertAdjacentHTML('beforeend', SAVED_NOTE);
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
    });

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

    // What went up since last time: a heavier top set, or more reps at the same weight.
    function wins() {
        const list = [];
        exercises.forEach((ex) => {
            const done = ex.rows.filter((r) => r.done).map((r) => ({ w: toNumber(r.w), r: toNumber(r.r) }));
            if (!done.length || !ex.last.length) return;
            if (ex.timed) {
                const best = Math.max(...done.map((s) => s.r));
                const before = Math.max(...ex.last.map((s) => s.r));
                if (best > before) list.push([ex.name, `+${best - before} s`]);
                return;
            }
            const top = Math.max(...done.map((s) => s.w || 0));
            const lastTop = Math.max(...ex.last.map((s) => s.w || 0));
            if (top > lastTop) {
                list.push([ex.name, `+${kg(top - lastTop)} kg`]);
                return;
            }
            if (top === lastTop) {
                const reps = done.filter((s) => (s.w || 0) === top).reduce((n, s) => n + s.r, 0);
                const before = ex.last.filter((s) => (s.w || 0) === top).reduce((n, s) => n + s.r, 0);
                if (reps > before) list.push([ex.name, `+${reps - before} rep${reps - before === 1 ? '' : 's'}`]);
            }
        });
        return list;
    }

    // fresh: the session was just finished (not a revisit), so the card celebrates.
    function summary(fresh = false) {
        const sets = exercises.reduce((n, ex) => n + ex.rows.filter((r) => r.done).length, 0);
        const calories = estimateCalories();
        const moves = exercises.filter((ex) => ex.rows.some((r) => r.done)).length;
        const firstEver = exercises.every((ex) => !ex.last.length);
        const up = wins();

        let winsHtml;
        if (up.length) {
            winsHtml = `<p class="sub" style="margin:22px 0 0">Better than last time</p><ul class="wins">${up.map(([name, gain]) => `<li><span data-no-translate>${escapeHtml(name)}</span><b>${gain}</b></li>`).join('')}</ul>`;
        } else if (firstEver) {
            winsHtml = '<p>First workout logged. Next time every number is filled in for you. Just beat it.</p>';
        } else {
            winsHtml = '<p>Same numbers as last time. Next session, try one more rep or a little more weight.</p>';
        }

        $('wkProgress').style.display = 'none';
        $('wkFoot').style.display = 'none';
        $('wkBody').innerHTML = `<section class="panel raised done-card${fresh ? ' is-fresh' : ''}">
            <div class="glow-bg"></div>
            <h2 class="h1">Nice work.</h2>
            <div class="done-stats">
                <div><b>${sets}</b><span>sets</span></div>
                <div class="calorie-stat"><b>${calories == null ? 'n/a' : '~' + calories.toLocaleString()}</b><span>${calories == null ? 'Add body weight for a calorie estimate' : 'Calories burnt · kcal'}</span></div>
                <div><b>${moves}</b><span>exercises</span></div>
            </div>
            <p class="sub calorie-estimate-note">Estimate based on your body weight and workout duration; actual burn varies.</p>
            <div class="done-streak" id="doneStreak"></div>
            ${winsHtml}
            <div class="done-acts">
                <a class="btn accent" href="home.html">Back home <i class="ph ph-arrow-right"></i></a>
                <button type="button" class="btn quiet" id="editAgain">Edit sets</button>
            </div>
        </section>`;
        $('editAgain').addEventListener('click', () => { render(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        paintStreak(fresh);
    }

    // The streak on the finish card: the number this session just moved, the
    // last ten days, and how far the next milestone is. Asked from the server
    // after the save, so it only celebrates what the server has counted.
    async function paintStreak(fresh = false) {
        if (!window.BroteinStreak || !$('doneStreak')) return;
        const streak = await window.BroteinStreak.mine();
        const slot = $('doneStreak');
        if (!streak || !slot) return;
        window.BroteinStreak.renderChain(slot, streak);
        const note = window.BroteinStreak.noteText(streak);
        if (note) slot.insertAdjacentHTML('beforeend', `<p class="sub" style="margin:8px 0 0">${escapeHtml(note)}</p>`);
        if (fresh) lightUp(slot, streak);
    }

    // Just finished: today's link fills with a pop and a ring, the number ticks
    // up by one, and a new flame tier grows in with its name.
    function lightUp(slot, streak) {
        const motion = !window.matchMedia('(prefers-reduced-motion: reduce)').matches && Boolean(slot.animate);
        const current = Number(streak.current) || 0;
        const link = slot.querySelector('.chain i:last-child');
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
        if (flame && now.level > before.level) {
            flame.classList.replace(now.icon, before.icon);
            setTimeout(() => {
                flame.classList.replace(before.icon, now.icon);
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

    // What the session paid, counted up on the finish card.
    function showXp(paid) {
        const xp = Number(paid && paid.xp) || 0;
        const card = document.querySelector('.done-card');
        const slot = $('doneStreak');
        if (!xp || !card || !slot) return;
        const line = document.createElement('p');
        line.className = 'done-xp';
        line.innerHTML = '+<b>0</b> XP';
        slot.after(line);
        const value = line.querySelector('b');
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            value.textContent = String(xp);
            return;
        }
        const started = performance.now();
        const step = (time) => {
            const t = Math.min(1, (time - started) / 700);
            value.textContent = String(Math.round(xp * (1 - Math.pow(1 - t, 3))));
            if (t < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
    }

    $('finishBtn').addEventListener('click', async () => {
        if (doneToday) {
            summary();
            return;
        }
        const btn = $('finishBtn');
        btn.disabled = true;
        btn.textContent = 'Saving…';
        const { error } = await db.from('calendar_logs').upsert(
            { user_id: user.id, log_date: today, workout_done: true },
            { onConflict: 'user_id,log_date' }
        );
        if (error) {
            btn.disabled = false;
            btn.textContent = 'Finish workout';
            $('wkFootNote').textContent = 'Could not save. Try again.';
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
    });

    load().catch((error) => {
        console.error('Workout page failed to load:', error);
        showCard('Something went wrong', 'The workout couldn&rsquo;t load. Refresh the page to try again.');
    });
})();
