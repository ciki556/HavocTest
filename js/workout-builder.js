// Build your own plan: pick the exercises for each training day and save them
// as the workout plan. The row is made by plan-engine.js's planToRow like a
// questionnaire plan, with the picked days in answers.custom, so every page
// that reads plans (Today, Calendar, My plans, the PDF) keeps working.
//
// HAVOC (Floodlight II) layout, as zz-havoc/concept-11/pages/workout-builder.html:
// a short hero, the week (days a week, a ready-made week in a sheet, the reel
// of days), the one day being edited, then Save. The page's own kit sheets
// come from js/havoc-ui.js; the exercise picker and the form guide are
// js/exercise-library.js's own. State is replaced, never changed in place.
(function () {
    const db = window.broteinSupabase;
    const $ = (id) => document.getElementById(id);
    const UI = window.HavocUI || null;

    const CURRENT_USER_KEY = 'brotein_current_user';
    const DRAFT_PREFIX = 'brotein_builder_draft:';
    const DEFAULT_REPS = '8–12';
    const TIMED_REPS = '30–60 s';
    // What the target box starts at, and what it accepts, counted in reps or seconds.
    const UNITS = {
        reps: { start: '8–12', min: 1, max: 100 },
        sec: { start: '30–60', min: 5, max: 600 }
    };
    const DEFAULT_SETS = 3;
    // The Today page logs between two and five sets of anything.
    const MIN_SETS = 2;
    const MAX_SETS = 5;
    const MIN_DAYS = 2;
    const MAX_DAYS = 6;
    const DEFAULT_DAYS = 3;
    const MAX_EXERCISES = 10;   // more than this no longer fits the PDF page
    const LBS_PER_KG = 2.20462;
    const LIBRARY_WAIT_MS = 4000;
    const LONG_TITLE = 12;      // a day title longer than this gets the smaller size
    const LEAVE_MS = 300;
    const LEAVE_AFTER_PRIZE_MS = 1800;

    // Body parts as the words a day title uses: arms and legs are one word each.
    const PART_WORD = {
        back: 'back', cardio: 'cardio', chest: 'chest', neck: 'neck', shoulders: 'shoulders', waist: 'core',
        'upper arms': 'arms', 'lower arms': 'arms', 'upper legs': 'legs', 'lower legs': 'legs'
    };
    const UPPER_WORDS = ['back', 'chest', 'arms', 'shoulders', 'neck'];

    // Ready-made days to start from. The names are the ones generated plans
    // use, so a lift keeps its history whichever kind of plan it is in, and
    // each has a form guide (almost all with photos).
    const PRESETS = [
        { key: 'push', label: 'Push', exercises: [
            ['Barbell Bench Press', 3, '5–8'], ['Incline Dumbbell Press', 3, '8–12'], ['Seated Dumbbell Shoulder Press', 3, '8–12'],
            ['Dumbbell Lateral Raise', 3, '12–15'], ['Rope Triceps Pressdown', 3, '8–12'], ['Overhead Dumbbell Extension', 2, '8–12']] },
        { key: 'pull', label: 'Pull', exercises: [
            ['Lat Pulldown', 3, '8–12'], ['Barbell Row', 3, '5–8'], ['Seated Cable Row', 3, '8–12'],
            ['Face Pull', 3, '12–15'], ['Dumbbell Curl', 3, '8–12'], ['Hammer Curl', 2, '8–12']] },
        { key: 'legs', label: 'Legs', exercises: [
            ['Back Squat', 3, '5–8'], ['Romanian Deadlift', 3, '8–12'], ['Leg Press', 3, '8–12'],
            ['Lying Leg Curl', 3, '8–12'], ['Leg Extension', 3, '12–15'], ['Standing Calf Raise', 3, '12–15']] },
        { key: 'upper', label: 'Upper body', exercises: [
            ['Barbell Bench Press', 3, '5–8'], ['Lat Pulldown', 3, '8–12'], ['Seated Dumbbell Shoulder Press', 3, '8–12'],
            ['Seated Cable Row', 3, '8–12'], ['Dumbbell Curl', 2, '8–12'], ['Rope Triceps Pressdown', 2, '8–12']] },
        { key: 'lower', label: 'Lower body', exercises: [
            ['Back Squat', 3, '5–8'], ['Romanian Deadlift', 3, '8–12'], ['Bulgarian Split Squat', 3, '8–12'],
            ['Lying Leg Curl', 3, '8–12'], ['Standing Calf Raise', 3, '12–15'], ['Plank', 3, '30–60 s']] },
        { key: 'full', label: 'Full body', exercises: [
            ['Back Squat', 3, '5–8'], ['Barbell Bench Press', 3, '5–8'], ['Lat Pulldown', 3, '8–12'],
            ['Romanian Deadlift', 3, '8–12'], ['Seated Dumbbell Shoulder Press', 2, '8–12'], ['Plank', 2, '30–60 s']] },
        { key: 'chest', label: 'Chest', exercises: [
            ['Barbell Bench Press', 3, '5–8'], ['Incline Dumbbell Press', 3, '8–12'], ['Machine Chest Press', 3, '8–12'],
            ['Cable Fly', 3, '12–15'], ['Weighted Dip', 2, '8–12']] },
        { key: 'back', label: 'Back', exercises: [
            ['Lat Pulldown', 3, '8–12'], ['Barbell Row', 3, '5–8'], ['One-Arm Dumbbell Row', 3, '8–12'],
            ['Seated Cable Row', 3, '8–12'], ['Back Extension', 3, '12–15']] },
        { key: 'shoulders', label: 'Shoulders', exercises: [
            ['Standing Overhead Press', 3, '5–8'], ['Seated Dumbbell Shoulder Press', 3, '8–12'], ['Dumbbell Lateral Raise', 3, '12–15'],
            ['Rear-Delt Dumbbell Fly', 3, '12–15'], ['Face Pull', 3, '12–15'], ['Dumbbell Shrug', 2, '8–12']] },
        { key: 'arms', label: 'Arms', exercises: [
            ['Barbell Curl', 3, '8–12'], ['Rope Triceps Pressdown', 3, '8–12'], ['Hammer Curl', 3, '8–12'],
            ['Dumbbell Skull Crusher', 3, '8–12'], ['Incline Dumbbell Curl', 2, '12–15'], ['Overhead Dumbbell Extension', 2, '12–15']] },
        { key: 'core', label: 'Core', exercises: [
            ['Plank', 3, '30–60 s'], ['Dead Bug', 3, '8–12'], ['Cable Crunch', 3, '12–15'],
            ['Hanging Knee Raise', 3, '8–12'], ['Farmer Carry', 3, '30–60 s']] },
        { key: 'home', label: 'At home', exercises: [
            ['Push-Up', 3, '8–12'], ['Bodyweight Squat', 3, '12–15'], ['Reverse Lunge', 3, '8–12'],
            ['Glute Bridge', 3, '12–15'], ['Plank', 3, '30–60 s'], ['Dead Bug', 2, '8–12']] }
    ];
    const PRESET_BY_KEY = new Map(PRESETS.map((preset) => [preset.key, preset]));
    // How the preset sheet groups them.
    const PRESET_GROUPS = [
        ['Split days', ['push', 'pull', 'legs', 'upper', 'lower', 'full']],
        ['Muscle days', ['chest', 'back', 'shoulders', 'arms', 'core']],
        ['No gym', ['home']]
    ];
    // Whole weeks made of those days, for each number of days a week.
    const WEEKS = {
        2: [['Full body ×2', ['full', 'full']], ['Upper / Lower', ['upper', 'lower']]],
        3: [['Push / Pull / Legs', ['push', 'pull', 'legs']], ['Full body ×3', ['full', 'full', 'full']],
            ['Upper / Lower / Full body', ['upper', 'lower', 'full']]],
        4: [['Upper / Lower ×2', ['upper', 'lower', 'upper', 'lower']], ['Push / Pull / Legs / Full body', ['push', 'pull', 'legs', 'full']]],
        5: [['Push / Pull / Legs / Upper / Lower', ['push', 'pull', 'legs', 'upper', 'lower']],
            ['Chest / Back / Legs / Shoulders / Arms', ['chest', 'back', 'legs', 'shoulders', 'arms']]],
        6: [['Push / Pull / Legs ×2', ['push', 'pull', 'legs', 'push', 'pull', 'legs']], ['Upper / Lower ×3', ['upper', 'lower', 'upper', 'lower', 'upper', 'lower']]]
    };
    // A saved day titled "Push" comes back as the Push preset, so its name stays.
    const PRESET_BY_LABEL = new Map(PRESETS.map((preset) => [preset.label.toLowerCase(), preset]));

    let state = {
        days: [],
        sel: 0,
        userId: null,
        planId: null,
        planRow: null,
        // Opened with ?edit (the saved plan) or blank: drafts are kept apart.
        editing: new URLSearchParams(location.search).has('edit'),
        profile: {},
        missing: [],
        gender: '',
        premium: null,
        loaded: false,
        saving: false,
        leaving: false
    };
    let libraryReady = false;

    function set(patch) {
        state = { ...state, ...patch };
    }

    // ---- small helpers ----

    function library() {
        return window.BroteinExercises || null;
    }

    function t(text) {
        return window.BroteinI18n ? window.BroteinI18n.t(text) : text;
    }

    function fill(template, values) {
        return t(template).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
    }

    function icon(name) {
        return UI ? UI.icon(name) : '';
    }

    function readCurrentUser() {
        try {
            const user = JSON.parse(localStorage.getItem(CURRENT_USER_KEY) || 'null');
            return user && user.loggedIn ? user : null;
        } catch (error) {
            return null;
        }
    }

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function cap(text) {
        const s = String(text ?? '');
        return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
    }

    function toast(text) {
        if (UI) UI.toast(text);
    }

    // The kit's dialog when it is there, else ui.js's, else the browser's.
    function confirmBox(opts) {
        if (UI) return UI.confirm(opts);
        if (window.BroteinUI) return window.BroteinUI.confirm(opts.body, { title: opts.title, confirmLabel: opts.confirm, danger: opts.danger });
        return Promise.resolve(window.confirm(opts.body));
    }

    // The message is set as text; a link is built as a real element.
    function setStatus(message, tone, link) {
        const status = $('wbStatus');
        status.className = 'bd-status' + (tone ? ' is-' + tone : '');
        status.textContent = '';
        if (!message) return;
        const mark = tone === 'bad' ? 'warning' : tone === 'ok' ? 'check' : '';
        if (mark) status.insertAdjacentHTML('afterbegin', icon(mark));
        const words = document.createElement('span');
        words.textContent = message;
        if (link) {
            const anchor = document.createElement('a');
            anchor.href = link.href;
            anchor.textContent = link.text;
            words.append(' ', anchor);
        }
        status.append(words);
    }

    function showPremiumNeeded(tone) {
        setStatus('Saving a plan needs Premium.', tone, { href: '/html/upgrade.html', text: 'Go Premium' });
    }

    function showLibraryError() {
        $('wbLibError').hidden = false;
        $('wbLibError').scrollIntoView({ block: 'center', behavior: UI && UI.reduced() ? 'auto' : 'smooth' });
    }

    // ---- exercises and days ----

    function itemFor(exercise) {
        const lib = library();
        if (!lib || !libraryReady || !exercise) return null;
        return (exercise.id && lib.byId(exercise.id)) || lib.find(exercise.name) || null;
    }

    // Held or done for time, so "8–12" makes no sense as a target. Uses the
    // Today page's swap rule when plan-engine.js has it, so a pick and a swap agree.
    function looksTimed(item) {
        if (item.part === 'cardio') return true;
        if (typeof swapTarget === 'function') return swapTarget(item.name, DEFAULT_REPS) === TIMED_REPS;
        return /\b(planks?|holds?|dead hang|wall sit|carry|farmers?)\b/i.test(item.name);
    }

    // "Chest and shoulders" from the two parts with the most exercises. When
    // three or more parts share the top spot it names the kind of day instead.
    function dayTitle(exercises) {
        if (!libraryReady || !exercises.length) return '';
        const counts = exercises.reduce((map, exercise) => {
            const item = itemFor(exercise);
            const word = item && PART_WORD[item.part];
            return word ? new Map(map).set(word, (map.get(word) || 0) + 1) : map;
        }, new Map());
        if (!counts.size) return 'Workout';
        // The sort is stable, so a tie keeps the order the exercises were added in.
        const ranked = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
        if (ranked.length === 1) return cap(ranked[0][0]);
        if (ranked.length >= 3 && ranked[2][1] === ranked[0][1]) {
            const words = ranked.map(([word]) => word).filter((word) => word !== 'core' && word !== 'cardio');
            if (words.length && words.every((word) => UPPER_WORDS.includes(word))) return 'Upper body';
            if (words.length && words.every((word) => word === 'legs')) return 'Lower body';
            return 'Full body';
        }
        return cap(`${ranked[0][0]} and ${ranked[1][0]}`);
    }

    // A day started from a preset keeps the preset's name; any other day is
    // named after its exercises.
    function titleOf(day) {
        const preset = day.preset && PRESET_BY_KEY.get(day.preset);
        return preset ? preset.label : dayTitle(day.exercises);
    }

    // Same estimate the engine uses for accessory work: two minutes a set, plus a warm-up.
    function dayMinutes(exercises) {
        return Math.round(exercises.reduce((total, exercise) => total + exercise.sets * 2, 0) + 8);
    }

    // "6 exercises, about 36 min": the day's line under its title.
    function countText(exercises) {
        const n = exercises.length;
        const m = dayMinutes(exercises);
        return n === 1 ? fill('1 exercise, about {m} min', { m }) : fill('{n} exercises, about {m} min', { n, m });
    }

    function cleanExercise(raw) {
        if (!raw || typeof raw.name !== 'string' || !raw.name.trim()) return null;
        const sets = Math.round(Number(raw.sets));
        return {
            name: raw.name.trim().slice(0, 120),
            id: typeof raw.id === 'string' && raw.id ? raw.id : null,
            sets: Number.isFinite(sets) ? Math.min(MAX_SETS, Math.max(MIN_SETS, sets)) : DEFAULT_SETS,
            reps: typeof raw.reps === 'string' && raw.reps.trim() ? raw.reps.trim().slice(0, 20) : DEFAULT_REPS
        };
    }

    // Anything read back from storage or an old plan goes through here, so the
    // page only ever holds 2 to 6 days of well-formed exercises.
    function cleanDays(list) {
        if (!Array.isArray(list) || !list.length) return null;
        const days = list.slice(0, MAX_DAYS).map((day) => {
            const exercises = (Array.isArray(day && day.exercises) ? day.exercises : [])
                .map(cleanExercise).filter(Boolean).slice(0, MAX_EXERCISES);
            const preset = (day && PRESET_BY_KEY.get(day.preset))
                || (day && typeof day.title === 'string' && PRESET_BY_LABEL.get(day.title.trim().toLowerCase()));
            return preset && exercises.length ? { exercises, preset: preset.key } : { exercises };
        });
        return days.length < MIN_DAYS ? days.concat(emptyDays(MIN_DAYS - days.length)) : days;
    }

    function emptyDays(count) {
        return Array.from({ length: count }, () => ({ exercises: [] }));
    }

    function presetDay(key) {
        const preset = PRESET_BY_KEY.get(key);
        return {
            exercises: preset.exercises.map(([name, sets, reps]) => {
                const item = itemFor({ name });
                return { name, id: item ? item.id : null, sets, reps };
            }),
            preset: key
        };
    }

    // The plan as the user trains it now, swaps made on the Today page included.
    // plan-engine.js's customDaysFromRow keeps the dataset ids; the sessions are
    // the fallback, and ids missing there are looked up by name when saving.
    function daysFromPlan(row) {
        if (!row) return null;
        try {
            if (typeof customDaysFromRow === 'function') return cleanDays(customDaysFromRow(row));
            if (typeof sessionsFromRow !== 'function' || typeof parseExerciseLine !== 'function') return null;
            return cleanDays(sessionsFromRow(row).map((session) => ({
                exercises: (session.exercises || []).map((line) => {
                    const parsed = parseExerciseLine(line);
                    return { name: parsed.name, id: null, sets: parsed.sets, reps: parsed.target };
                })
            })));
        } catch (error) {
            console.error('Could not read your current plan:', error);
            return null;
        }
    }

    // New days list with one day replaced (the rest are the same objects).
    function withDay(index, day) {
        return state.days.map((d, i) => (i === index ? day : d));
    }

    // New day with one exercise replaced.
    function withExercise(dayIndex, exIndex, patch) {
        const day = state.days[dayIndex];
        const exercises = day.exercises.map((e, i) => (i === exIndex ? { ...e, ...patch } : e));
        return withDay(dayIndex, { ...day, exercises });
    }

    // ---- the draft: every change is kept on this device until the plan is saved ----

    function draftKey() {
        return state.userId ? DRAFT_PREFIX + state.userId : null;
    }

    function readDraft() {
        const key = draftKey();
        if (!key) return null;
        try {
            const draft = JSON.parse(localStorage.getItem(key) || 'null');
            return draft && Array.isArray(draft.days) ? draft : null;
        } catch (error) {
            return null;
        }
    }

    function saveDraft() {
        const key = draftKey();
        if (!key) return;
        try {
            // base is the plan the draft started from: a draft made before the
            // plan was replaced elsewhere is not offered again.
            localStorage.setItem(key, JSON.stringify({ base: state.planId, edit: state.editing, days: state.days }));
        } catch (error) {
            // Private mode or full storage: the page still works, it just won't remember.
        }
    }

    function clearDraft() {
        const key = draftKey();
        if (!key) return;
        try {
            localStorage.removeItem(key);
        } catch (error) {
            // Nothing to clear.
        }
    }

    // Every change: new days in, draft kept, the reel and Save follow.
    function commit(days, sel) {
        set({ days, sel: Math.min(sel ?? state.sel, days.length - 1) });
        saveDraft();
        renderReel();
        updateSaveState();
    }

    // ---- drawing ----

    function setsHtml(sets) {
        return `<b>${sets}</b> ${escapeHtml(t(sets === 1 ? 'set' : 'sets'))}`;
    }

    // "8–12" is counted in reps, "30–60 s" in seconds.
    function splitTarget(reps) {
        const text = String(reps || '');
        const unit = /\d\s*(s|sec|secs|seconds)\b/i.test(text) ? 'sec' : 'reps';
        // Only a unit right after a number goes, so "10 reps" keeps its last letter.
        const range = text.replace(/(\d)\s*(s|sec|secs|seconds)\b.*$/i, '$1').trim();
        return { unit, range: range || UNITS[unit].start };
    }

    function joinTarget(range, unit) {
        return unit === 'sec' ? `${range} s` : range;
    }

    // Whatever was typed ("8-12", "8 to 12", "10") as one number or a low–high
    // range within sensible limits; null when there's no number in it.
    function cleanRange(text, unit) {
        const limits = UNITS[unit];
        const numbers = (String(text).match(/\d+/g) || []).slice(0, 2)
            .map((n) => Math.min(limits.max, Math.max(limits.min, Number(n))));
        if (!numbers.length) return null;
        const low = Math.min(...numbers);
        const high = Math.max(...numbers);
        return low === high ? String(low) : `${low}–${high}`;
    }

    function unitWord(unit) {
        return unit === 'sec' ? 'sec' : 'reps';
    }

    function renderDaysSeg() {
        $('wbDaysSeg').querySelectorAll('[data-days]').forEach((button) => {
            button.setAttribute('aria-pressed', String(Number(button.dataset.days) === state.days.length));
        });
        $('wbKicker').textContent = fill(state.editing ? 'Editing your plan, {n} days a week' : 'Your own plan, {n} days a week', { n: state.days.length });
    }

    function frameHtml(day, index) {
        const on = index === state.sel;
        const empty = !day.exercises.length;
        const title = titleOf(day);
        const session = fill('Session {n}', { n: index + 1 });
        const label = empty ? `${session}, ${t('no exercises yet')}` : `${session}, ${title || t('Workout')}, ${countText(day.exercises)}`;
        const count = empty ? t('No exercises') : `${day.exercises.length} · ${fill('{m} min', { m: dayMinutes(day.exercises) })}`;
        return `<button class="bd-frame${on ? ' is-on' : ''}${empty ? ' is-empty' : ''}" type="button" role="tab" id="wbTab${index}"
            aria-selected="${on}" aria-controls="wbDayList" tabindex="${on ? 0 : -1}" data-day="${index}" aria-label="${escapeHtml(label)}">
            <span class="bd-frame-n" aria-hidden="true">${index + 1}</span>
            <span class="bd-frame-t" aria-hidden="true"${empty ? '' : ' data-no-translate'}>${escapeHtml(empty ? t('Empty') : (title || t('Workout')))}</span>
            <span class="bd-frame-c" aria-hidden="true">${escapeHtml(count)}</span>
        </button>`;
    }

    function renderReel() {
        $('wbReel').innerHTML = state.days.map(frameHtml).join('');
        renderDaysSeg();
    }

    function exerciseRow(exercise, index) {
        const item = itemFor(exercise);
        const target = splitTarget(exercise.reps);
        const meta = item ? [cap(item.target), item.equip].filter(Boolean).join(', ') : '';
        const name = escapeHtml(exercise.name);
        const seconds = target.unit === 'sec';
        return `
            <li class="bd-ex" data-st-row data-ex="${index}">
                <div class="bd-ex-top">
                    <span class="bd-ex-n" aria-hidden="true">${index + 1}</span>
                    <button type="button" class="bd-ex-name" data-act="form">
                        <b data-no-translate>${name}</b>
                        ${meta ? `<small data-no-translate>${escapeHtml(meta)}</small>` : ''}
                        <span class="sr-only">How to do it</span>
                    </button>
                    <button type="button" class="icon-btn bd-ex-ic" data-act="swap" aria-label="Swap exercise" title="Swap exercise">${icon('swap')}</button>
                    <button type="button" class="icon-btn bd-ex-ic is-remove" data-act="remove" aria-label="Remove exercise" title="Remove exercise">${icon('x')}</button>
                </div>
                <div class="bd-ex-ctl">
                    <div class="bd-step" role="group" aria-label="Sets">
                        <button type="button" data-act="less" aria-label="One set fewer" aria-disabled="${exercise.sets <= MIN_SETS}">${icon('minus')}</button>
                        <span class="bd-sets" aria-live="polite">${setsHtml(exercise.sets)}</span>
                        <button type="button" data-act="more" aria-label="One set more" aria-disabled="${exercise.sets >= MAX_SETS}">${icon('plus')}</button>
                    </div>
                    <div class="bd-target">
                        <input class="bd-range" type="text" value="${escapeHtml(target.range)}" maxlength="9" autocomplete="off" enterkeyhint="done" aria-label="${seconds ? 'Seconds' : 'Reps'} per set" data-act="range">
                        <button type="button" class="bd-unit" data-act="unit" title="Switch between reps and seconds" aria-label="Counted in ${seconds ? 'seconds' : 'reps'}. Switch">${unitWord(target.unit)}</button>
                    </div>
                </div>
            </li>`;
    }

    // Draws the selected day and puts the focus back where the hand is, since
    // the button that was pressed has just been replaced.
    function renderDay(focus) {
        const panel = $('wbDayList');
        const day = state.days[state.sel];
        if (!day) return;
        const named = titleOf(day);
        // Day titles are kept as saved (untranslated), as before; only the empty one is a phrase.
        const title = named || t('Empty day');
        const exercises = day.exercises;
        const list = exercises.length
            ? `<ol class="bd-list">${exercises.map(exerciseRow).join('')}</ol>`
            : '<div class="bd-none" data-st-row><p><b>Nothing on this day yet.</b> Add exercises one by one, or start it from a preset.</p></div>';
        const add = exercises.length < MAX_EXERCISES
            ? `<button type="button" class="k-btn is-block bd-add" data-act="add" data-st-row>${icon('plus')}<span>Add exercise</span></button>`
            : `<p class="k-small bd-full" data-st-row>${icon('info')}<span>10 exercises is the most for one day.</span></p>`;
        panel.setAttribute('aria-labelledby', 'wbTab' + state.sel);
        panel.dataset.day = String(state.sel);
        panel.innerHTML = `
            <div class="bd-day-head">
                <div class="bd-day-name">
                    <p class="bd-day-of">${escapeHtml(fill('Session {n} of {d}', { n: state.sel + 1, d: state.days.length }))}</p>
                    <h2 id="wbDayTitle" data-st-title class="${title.length > LONG_TITLE ? 'is-long' : ''}"${named ? ' data-no-translate' : ''}>${escapeHtml(title)}</h2>
                    <p class="k-small bd-count">${escapeHtml(exercises.length ? countText(exercises) : t('Named after its exercises'))}</p>
                </div>
                <button type="button" class="k-btn bd-preset" data-act="preset" aria-haspopup="dialog">Use a preset</button>
            </div>
            ${list}
            ${add}`;
        if (!focus) return;
        const target = (focus.ex != null && panel.querySelector(`[data-ex="${focus.ex}"] [data-act="${focus.act}"]`))
            || panel.querySelector('[data-act="add"]')
            || panel.querySelector('[data-act="remove"]');
        if (target) target.focus({ preventScroll: true });
    }

    function renderAll() {
        renderReel();
        renderDay();
        updateSaveState();
    }

    function updateSaveState() {
        const complete = state.days.length > 0 && state.days.every((day) => day.exercises.length > 0);
        const button = $('wbSave');
        button.disabled = !complete || state.saving || state.leaving;
        button.setAttribute('aria-busy', String(state.saving));
        button.textContent = t(state.saving ? 'Saving your plan…' : (state.leaving ? 'Plan saved' : 'Save my plan'));
        $('wbSaveHint').hidden = complete;
        $('wbWeekOpen').disabled = !state.loaded || state.saving || state.leaving;
    }

    function paintGender() {
        $('wbGender').querySelectorAll('[data-value]').forEach((button) => {
            button.setAttribute('aria-pressed', String(button.dataset.value === state.gender));
        });
    }

    // Only the stats the profile lacks are asked for.
    function renderStats() {
        const box = $('wbStats');
        box.hidden = !state.missing.length;
        box.querySelectorAll('[data-stat]').forEach((field) => {
            field.hidden = !state.missing.includes(field.dataset.stat);
        });
    }

    // Filled in where this device already knows them (stored at log-in).
    function prefillStats() {
        const local = (readCurrentUser() || {}).profile || {};
        const unit = state.profile.weight_unit === 'lbs' ? 'lbs' : 'kg';
        $('wbWeightUnit').textContent = unit;
        if (Number(local.weight) > 0 && (local.weightUnit || 'kg') === unit) $('wbWeight').value = local.weight;
        if (Number(local.height) > 0) $('wbHeight').value = local.height;
        if (Number(local.age) > 0) $('wbAge').value = local.age;
        set({ gender: ['male', 'female'].includes(local.gender) ? local.gender : '' });
        paintGender();
    }

    // Another day shown in place: its rows rise (screen-transitions).
    function playDayChange(from) {
        if (!window.HM || from === state.sel) return;
        window.HM.play('screen-transitions', $('wbDayList'), { dir: state.sel > from ? 'forward' : 'back' });
    }

    function selectDay(index, focusTab) {
        const from = state.sel;
        set({ sel: Math.max(0, Math.min(state.days.length - 1, index)) });
        renderReel();
        renderDay();
        playDayChange(from);
        if (!focusTab) return;
        const tab = $('wbTab' + state.sel);
        tab.focus({ preventScroll: true });
        tab.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    }

    // ---- actions ----

    function busy() {
        return state.saving || state.leaving;
    }

    // What the picker leaves out for a day. A plan's own name ("Lat Pulldown")
    // can stand for a dataset entry with another name, so both are left out:
    // one movement once a day.
    function namesIn(day) {
        return day.exercises.flatMap((exercise) => {
            const item = itemFor(exercise);
            return item ? [exercise.name, item.name] : [exercise.name];
        });
    }

    // The picker only lists exercises once the data is in; if it wasn't at
    // load, every day's title and details can show now.
    function markLibraryReady() {
        libraryReady = true;
    }

    function openPicker(dayIndex) {
        const lib = library();
        if (!lib) {
            showLibraryError();
            setStatus("Couldn't load the exercise list. Check your connection and try again.", 'bad');
            return;
        }
        const day = state.days[dayIndex];
        lib.openPicker({
            title: 'Add exercise',
            exclude: namesIn(day),
            onPick(item) {
                markLibraryReady();
                const now = state.days[dayIndex];
                if (!now || now.exercises.length >= MAX_EXERCISES || busy()) return;
                const added = { name: item.name, id: item.id || null, sets: DEFAULT_SETS, reps: looksTimed(item) ? TIMED_REPS : DEFAULT_REPS };
                commit(withDay(dayIndex, { ...now, exercises: now.exercises.concat([added]) }));
                renderDay();
                toast(fill('Added {name}.', { name: item.name }));
                // After the picker has closed, so its own focus handling can't undo this.
                setTimeout(() => {
                    const target = $('wbDayList').querySelector('[data-act="add"]') || $('wbDayList').querySelector('[data-act="remove"]');
                    if (target) target.focus();
                }, 0);
            }
        });
    }

    // Another exercise in this one's place, as on the Today page. Its sets and
    // target stay, unless it goes from reps to time or back.
    function openSwap(dayIndex, exIndex) {
        const lib = library();
        if (!lib) {
            showLibraryError();
            setStatus("Couldn't load the exercise list. Check your connection and try again.", 'bad');
            return;
        }
        const day = state.days[dayIndex];
        const current = day.exercises[exIndex];
        lib.openPicker({
            // Translated on its own: the whole title, with the name in it, is in no dictionary.
            title: t('Swap') + ' ' + current.name,
            exclude: namesIn(day),
            onPick(item) {
                markLibraryReady();
                // The page may have moved on while the picker was open.
                if (state.days[dayIndex] !== day || busy()) return;
                const timed = looksTimed(item);
                const wasTimed = splitTarget(current.reps).unit === 'sec';
                commit(withExercise(dayIndex, exIndex, {
                    name: item.name,
                    id: item.id || null,
                    reps: timed === wasTimed ? current.reps : (timed ? TIMED_REPS : DEFAULT_REPS)
                }));
                if (state.sel === dayIndex) renderDay();
                toast(fill('Swapped in {name}.', { name: item.name }));
                setTimeout(() => {
                    const target = $('wbDayList').querySelector(`[data-ex="${exIndex}"] [data-act="swap"]`);
                    if (target) target.focus();
                }, 0);
            }
        });
    }

    function openForm(exercise) {
        const lib = library();
        if (!lib || !exercise) return;
        // By name where the library knows it, so the guide can add "Shown: ..."
        // under an app name; otherwise the saved dataset entry, if any.
        const item = libraryReady && !lib.find(exercise.name) ? itemFor(exercise) : null;
        lib.openForm(item || exercise.name);
    }

    function changeSets(exIndex, step, row) {
        const exercise = state.days[state.sel].exercises[exIndex];
        const sets = Math.min(MAX_SETS, Math.max(MIN_SETS, exercise.sets + step));
        if (sets === exercise.sets) return;
        commit(withExercise(state.sel, exIndex, { sets }));
        // Changed in place, so the focus stays on the button and the count is read out.
        row.querySelector('.bd-sets').innerHTML = setsHtml(sets);
        row.querySelector('[data-act="less"]').setAttribute('aria-disabled', String(sets <= MIN_SETS));
        row.querySelector('[data-act="more"]').setAttribute('aria-disabled', String(sets >= MAX_SETS));
        const line = $('wbDayList').querySelector('.bd-count');
        if (line) line.textContent = countText(state.days[state.sel].exercises);
    }

    // Typed into the target box: kept as a clean range with every key, since an
    // iPhone leaves the box focused when Save or the unit button is tapped (no
    // change event first). `tidy` (on change) also shows the clean range in the
    // box, or puts back what's kept if it held no number. While a save runs the
    // plan was already read, so nothing changes then.
    function setRange(exIndex, input, tidy) {
        const exercise = state.days[state.sel].exercises[exIndex];
        if (!exercise) return;
        const target = splitTarget(exercise.reps);
        const range = busy() ? null : cleanRange(input.value, target.unit);
        if (range && joinTarget(range, target.unit) !== exercise.reps) {
            commit(withExercise(state.sel, exIndex, { reps: joinTarget(range, target.unit) }));
        }
        if (tidy) input.value = range || target.range;
    }

    // Reps or seconds. A box still at one unit's starting range moves to the
    // other's; anything typed by hand is kept.
    function switchUnit(exIndex, row) {
        const exercise = state.days[state.sel].exercises[exIndex];
        const target = splitTarget(exercise.reps);
        const unit = target.unit === 'sec' ? 'reps' : 'sec';
        const range = target.range === UNITS[target.unit].start ? UNITS[unit].start : (cleanRange(target.range, unit) || UNITS[unit].start);
        commit(withExercise(state.sel, exIndex, { reps: joinTarget(range, unit) }));
        const input = row.querySelector('.bd-range');
        input.value = range;
        input.setAttribute('aria-label', `${unit === 'sec' ? 'Seconds' : 'Reps'} per set`);
        const button = row.querySelector('.bd-unit');
        button.textContent = unitWord(unit);
        button.setAttribute('aria-label', `Counted in ${unit === 'sec' ? 'seconds' : 'reps'}. Switch`);
    }

    function removeExercise(exIndex) {
        const day = state.days[state.sel];
        const gone = day.exercises[exIndex];
        const left = day.exercises.filter((e, i) => i !== exIndex);
        // A day emptied is no longer the preset it started as.
        commit(withDay(state.sel, left.length ? { ...day, exercises: left } : { exercises: left }));
        renderDay({ ex: Math.min(exIndex, left.length - 1), act: 'remove' });
        toast(fill('Removed {name}.', { name: gone.name }));
    }

    // ---- presets: a day, or the whole week ----

    function openPresets() {
        $('wbPresetFor').textContent = fill('For session {n}. You can change every exercise after.', { n: state.sel + 1 });
        $('wbPresetBody').innerHTML = PRESET_GROUPS.map(([label, keys], gi) => `
            <h3 class="bd-sheet-h" id="wbPg${gi}">${escapeHtml(t(label))}</h3>
            <ul class="k-list bd-sheet-list" aria-labelledby="wbPg${gi}">${keys.map((key) => {
                const preset = PRESET_BY_KEY.get(key);
                const line = fill('{n} exercises, about {m} min', { n: preset.exercises.length, m: dayMinutes(preset.exercises.map(([, sets]) => ({ sets }))) });
                return `<li><button class="k-row" type="button" data-preset="${key}"><span class="k-row-text"><b data-no-translate>${escapeHtml(preset.label)}</b>
                    <span>${escapeHtml(line)}</span></span><span class="k-row-end">${icon('caretRight')}</span></button></li>`;
            }).join('')}</ul>`).join('');
        if (UI) UI.openSheet('wbPresetSheet');
    }

    async function applyPreset(key) {
        const index = state.sel;
        const day = state.days[index];
        if (!PRESET_BY_KEY.has(key) || !day) return;
        if (UI) UI.closeSheet('wbPresetSheet');
        if (day.exercises.length) {
            const ok = await confirmBox({ title: 'Use a preset', body: 'This replaces the exercises on this day.', confirm: 'Replace', cancel: 'Keep it' });
            // The page may have moved on while the box was open.
            if (!ok || state.days[index] !== day || busy()) return;
        }
        commit(withDay(index, presetDay(key)), index);
        renderDay();
        toast(fill('Session {n} is now {name}.', { n: index + 1, name: PRESET_BY_KEY.get(key).label }));
    }

    function openWeeks() {
        if (!state.loaded || busy()) return;
        const weeks = WEEKS[state.days.length] || [];
        const rows = weeks.map(([label, keys], index) => `<li><button class="k-row" type="button" data-week="${index}">
            <span class="k-row-text"><b data-no-translate>${escapeHtml(label)}</b><span data-no-translate>${escapeHtml(keys.map((key) => PRESET_BY_KEY.get(key).label).join(', '))}</span></span>
            <span class="k-row-end">${icon('caretRight')}</span></button></li>`);
        const current = state.planRow ? [`<li><button class="k-row" type="button" data-week="current">
            <span class="k-row-text"><b>My current plan</b><span>${escapeHtml(t('As you train it now, with your swaps'))}</span></span>
            <span class="k-row-end">${icon('caretRight')}</span></button></li>`] : [];
        $('wbWeekFor').textContent = fill('Weeks for {n} days. Pick another number of days to see more.', { n: state.days.length });
        $('wbWeekBody').innerHTML = rows.concat(current).join('');
        if (UI) UI.openSheet('wbWeekSheet');
    }

    // A whole week from the sheet: a split for this many days, or the plan saved now.
    async function applyWeek(choice) {
        if (UI) UI.closeSheet('wbWeekSheet');
        let days = null;
        if (choice === 'current') {
            days = daysFromPlan(state.planRow);
            if (!days || !days.length) {
                setStatus("Couldn't open your current plan. Refresh the page and try again.", 'bad');
                return;
            }
        } else {
            const week = (WEEKS[state.days.length] || [])[Number(choice)];
            days = week ? week[1].map(presetDay) : null;
        }
        if (!days || !days.length) return;
        if (state.days.some((day) => day.exercises.length)) {
            const ok = await confirmBox({ title: 'Use a ready-made week', body: 'This replaces the exercises on every day.', confirm: 'Replace', cancel: 'Keep mine' });
            if (!ok || busy()) return;
        }
        commit(days, 0);
        renderDay();
        toast(choice === 'current' ? 'Loaded your current plan.' : 'Week filled in.');
    }

    // ---- days a week ----

    async function setDayCount(count) {
        if (!state.loaded || busy()) return;
        if (!(count >= MIN_DAYS && count <= MAX_DAYS) || count === state.days.length) return;
        if (count > state.days.length) {
            commit(state.days.concat(emptyDays(count - state.days.length)));
            renderDay();
            return;
        }
        if (state.days.slice(count).some((day) => day.exercises.length)) {
            renderDaysSeg();
            const ok = await confirmBox({ title: 'Fewer days', body: 'This removes the exercises on the days you drop.', confirm: 'Remove days', cancel: 'Keep them', danger: true });
            if (!ok || busy()) return;
        }
        commit(state.days.slice(0, count));
        renderDay();
    }

    // ---- events ----

    $('wbReel').addEventListener('click', (event) => {
        const frame = event.target.closest('[data-day]');
        if (frame) selectDay(Number(frame.dataset.day), true);
    });

    $('wbReel').addEventListener('keydown', (event) => {
        const keys = { ArrowRight: 1, ArrowLeft: -1, Home: -99, End: 99 };
        if (!(event.key in keys)) return;
        event.preventDefault();
        selectDay(state.sel + keys[event.key], true);
    });

    $('wbDaysSeg').addEventListener('click', (event) => {
        const button = event.target.closest('[data-days]');
        if (button) setDayCount(Number(button.dataset.days));
    });

    $('wbWeekOpen').addEventListener('click', openWeeks);

    $('wbDayList').addEventListener('click', (event) => {
        const button = event.target.closest('[data-act]');
        if (!button || button.dataset.act === 'range' || !state.days[state.sel]) return;
        const row = button.closest('[data-ex]');
        const exIndex = row ? Number(row.dataset.ex) : -1;
        const exercise = row ? state.days[state.sel].exercises[exIndex] : null;
        if (row && !exercise) return;
        // The plan being saved was read when Save was pressed: a change now
        // would be lost, so only the form guide stays open to use.
        if (busy() && button.dataset.act !== 'form') return;

        switch (button.dataset.act) {
            case 'add': openPicker(state.sel); break;
            case 'preset': openPresets(); break;
            case 'form': openForm(exercise); break;
            case 'less': changeSets(exIndex, -1, row); break;
            case 'more': changeSets(exIndex, 1, row); break;
            case 'unit': switchUnit(exIndex, row); break;
            case 'swap': openSwap(state.sel, exIndex); break;
            case 'remove': removeExercise(exIndex); break;
            default: break;
        }
    });

    function rangeTyped(field, tidy) {
        const row = field.closest('[data-ex]');
        if (row) setRange(Number(row.dataset.ex), field, tidy);
    }

    $('wbDayList').addEventListener('input', (event) => {
        if (event.target.dataset.act === 'range') rangeTyped(event.target, false);
    });

    $('wbDayList').addEventListener('change', (event) => {
        if (event.target.dataset.act === 'range') rangeTyped(event.target, true);
    });

    // Return in the target box finishes it, as on a phone keyboard.
    $('wbDayList').addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && event.target.dataset.act === 'range') event.target.blur();
    });

    $('wbPresetBody').addEventListener('click', (event) => {
        const button = event.target.closest('[data-preset]');
        if (button && !busy()) applyPreset(button.dataset.preset);
    });

    $('wbWeekBody').addEventListener('click', (event) => {
        const button = event.target.closest('[data-week]');
        if (button && state.loaded && !busy()) applyWeek(button.dataset.week);
    });

    // The kit's segmented control sets aria-pressed and says which one.
    $('wbGender').addEventListener('k:change', (event) => {
        set({ gender: event.detail && event.detail.value });
        $('wbGender').removeAttribute('aria-invalid');
        paintGender();
    });

    $('wbStats').addEventListener('input', (event) => {
        if (event.target.matches('.k-input')) event.target.removeAttribute('aria-invalid');
    });

    $('wbRetry').addEventListener('click', () => location.reload());

    // ---- saving ----

    function readStats() {
        const profile = state.profile;
        const asked = (stat) => state.missing.includes(stat);
        return {
            weight: asked('weight') ? Number($('wbWeight').value) : Number(profile.weight),
            unit: profile.weight_unit === 'lbs' ? 'lbs' : 'kg',
            height: asked('height') ? Number($('wbHeight').value) : Number(profile.height),
            age: asked('age') ? Number($('wbAge').value) : Number(profile.age),
            gender: asked('gender') ? state.gender : profile.gender
        };
    }

    // The fields that are wrong, so they can be marked and the first focused.
    function badStats(stats) {
        const asked = (stat) => state.missing.includes(stat);
        return [
            !(stats.weight > 0) && 'wbWeight',
            (!(stats.height > 0) || (asked('height') && stats.height > 250)) && 'wbHeight',
            (!(stats.age > 0) || (asked('age') && (!Number.isInteger(stats.age) || stats.age > 100))) && 'wbAge'
        ].filter(Boolean);
    }

    // Only the fields on screen (the ones asked for) are marked and focused.
    const STAT_FIELDS = { wbWeight: 'weight', wbHeight: 'height', wbAge: 'age' };

    function statsProblem(stats) {
        const shown = badStats(stats).filter((id) => state.missing.includes(STAT_FIELDS[id]));
        shown.forEach((id) => $(id).setAttribute('aria-invalid', 'true'));
        if (badStats(stats).length) {
            if (shown.length) $(shown[0]).focus();
            return 'Enter your weight, your height (up to 250 cm) and your age (1 to 100).';
        }
        if (!['male', 'female'].includes(stats.gender)) {
            if (state.missing.includes('gender')) markGender();
            return 'Choose your gender.';
        }
        return '';
    }

    function markGender() {
        const group = $('wbGender');
        group.setAttribute('aria-invalid', 'true');
        const first = group.querySelector('[data-value]');
        if (first) first.focus();
    }

    // Stats typed here go to the profile too, so they are not asked for again.
    async function saveMissingStats(stats) {
        if (!state.missing.length) return;
        const fields = {
            weight: { weight: stats.weight, weight_unit: stats.unit },
            height: { height: stats.height },
            age: { age: stats.age },
            gender: { gender: stats.gender }
        };
        const update = state.missing.reduce((all, stat) => ({ ...all, ...fields[stat] }), {});

        const { error } = await db.from('profiles').update(update).eq('id', state.userId);
        if (error) {
            console.error('Could not save your stats to your profile:', error.message);
            return;
        }
        set({ profile: { ...state.profile, ...update }, missing: [] });
        try {
            const user = readCurrentUser();
            if (user) {
                const mirrored = {
                    ...(user.profile || {}),
                    ...('weight' in update ? { weight: update.weight, weightUnit: update.weight_unit } : {}),
                    ...('height' in update ? { height: update.height } : {}),
                    ...('age' in update ? { age: update.age } : {}),
                    ...('gender' in update ? { gender: update.gender } : {})
                };
                localStorage.setItem(CURRENT_USER_KEY, JSON.stringify({ ...user, profile: mirrored }));
            }
        } catch (error) {
            // Storage unavailable: the profile is read again next time.
        }
    }

    // The answers the plan row stores; plan-engine.js turns them back into days.
    function customAnswers(user, stats) {
        const custom = state.days.map((day) => ({
            title: titleOf(day) || 'Workout',
            exercises: day.exercises.map((exercise) => {
                const item = itemFor(exercise);
                const saved = { name: exercise.name, id: exercise.id || (item ? item.id : null), sets: exercise.sets, reps: exercise.reps };
                // The body part lets My plans count weekly sets without loading the exercise list.
                return item && item.part ? { ...saved, part: item.part } : saved;
            })
        }));
        const weightKg = stats.unit === 'lbs' ? stats.weight / LBS_PER_KG : stats.weight;
        return {
            kind: 'custom',
            goal: 'custom',
            days: custom.length,
            sessionMinutes: Math.max(...custom.map((day) => dayMinutes(day.exercises))),
            name: user.name || state.profile.name || 'Athlete',
            gender: stats.gender,
            weight: Number(weightKg.toFixed(1)),
            height: stats.height,
            age: stats.age,
            custom
        };
    }

    // A failed insert after the old plan was deleted would leave the user with
    // no plan at all, so the old row goes back in.
    async function restorePlan(row) {
        const { error } = await db.from('workout_plans').insert(row);
        if (error) console.error('Could not put your old plan back:', error.message);
    }

    function setSaving(saving) {
        set({ saving });
        updateSaveState();
    }

    // Busy from the first tap: the session check below waits (a token refresh
    // can take a moment), and a second tap must not start another save.
    async function save() {
        if (busy()) return;
        if (!state.days.every((day) => day.exercises.length)) return;
        setSaving(true);
        try {
            await saveNow();
        } finally {
            setSaving(false);
        }
    }

    function insertProblem(error) {
        if (error.code === '23505') return 'You already have a workout plan. Press Save my plan again to replace it.';
        // The goal check only allows 'custom' once supabase/custom-plans-migration.sql has run.
        if (error.code === '23514' && /goal/i.test(error.message || '')) return 'Saving your own plan needs the latest database update.';
        return t('Could not save your plan:') + ' ' + error.message;
    }

    async function saveNow() {
        const user = readCurrentUser();
        let session = null;
        try {
            session = db ? (await db.auth.getSession()).data.session : null;
        } catch (error) {
            session = null;
        }
        if (!user || user.guest || !session) {
            setStatus('Log in with your account to save a plan.', 'bad', { href: '/html/login.html', text: 'Log in' });
            return;
        }
        // Like plan.html: the freshly read profile when there is one, else the stored user.
        if (!(state.premium ?? window.BroteinPremium.isActive(user))) {
            showPremiumNeeded('bad');
            return;
        }
        const stats = readStats();
        const problem = statsProblem(stats);
        if (problem) {
            setStatus(problem, 'bad');
            return;
        }
        if (typeof buildCustomPlan !== 'function' || typeof planToRow !== 'function') {
            setStatus('Refresh the page and try again.', 'bad');
            return;
        }

        setStatus('Saving your plan…');
        try {
            const lib = library();
            if (lib && !libraryReady) await lib.ready().then(markLibraryReady).catch(() => {});
            const answers = customAnswers(user, stats);
            // Fails here, before anything is deleted, if the engine can't read it.
            buildWorkoutPlan(answers);

            // Looked up again: a plan may have been made on another device since the page loaded.
            const { data: existing, error: lookupError } = await db.from('workout_plans').select('*').eq('user_id', session.user.id).maybeSingle();
            if (lookupError) throw lookupError;
            if (existing) {
                const ok = await confirmBox({ title: 'Replace your plan', body: 'This replaces your current workout plan.', confirm: 'Replace', cancel: 'Keep it', danger: true });
                if (!ok) {
                    setStatus('');
                    return;
                }
            }

            await saveMissingStats(stats);
            renderStats();

            if (existing) {
                const { error: deleteError } = await db.from('workout_plans').delete().eq('user_id', session.user.id);
                if (deleteError) {
                    setStatus(t('Could not delete your plan:') + ' ' + deleteError.message, 'bad');
                    return;
                }
            }

            const { error } = await db.from('workout_plans').insert(planToRow(answers, session.user.id));
            if (error) {
                if (existing) await restorePlan(existing);
                if (error.code === '42501') showPremiumNeeded('bad');
                else setStatus(insertProblem(error), 'bad');
                return;
            }

            set({ leaving: true });
            clearDraft();
            updateSaveState();
            // The menu's Workout plan now opens this plan (rail.js).
            if (window.BroteinNav && window.BroteinNav.setHasPlan) window.BroteinNav.setHasPlan(true);
            // Swapped days belonged to the old plan; the new one starts from its own layout.
            const { error: overridesError } = await db.from('profiles').update({ training_day_overrides: null }).eq('id', session.user.id);
            if (overridesError) console.error('Could not reset swapped days:', overridesError.message);
            setStatus('Plan saved.', 'ok');
            const won = window.BroteinXP ? await window.BroteinXP.claim() : [];
            // Time to see an achievement toast before the page changes.
            setTimeout(() => { location.href = '/html/my-plans.html'; }, won && won.length ? LEAVE_AFTER_PRIZE_MS : LEAVE_MS);
        } catch (error) {
            console.error('Saving the custom plan failed:', error);
            setStatus('Something went wrong. Please try again.', 'bad');
        }
    }

    $('wbSave').addEventListener('click', save);

    // ---- loading ----

    // Reads the user's plan and profile. Each comes back null when it could not
    // be read, which is not the same as "there is none" for the plan.
    async function fetchPlanAndProfile() {
        const result = { row: null, planKnown: false, profile: null };
        if (!state.userId) return result;
        try {
            const [planResult, profileResult] = await Promise.all([
                db.from('workout_plans').select('*').eq('user_id', state.userId).maybeSingle(),
                db.from('profiles').select('name, weight, weight_unit, height, age, gender, package, premium_expires_at').eq('id', state.userId).maybeSingle()
            ]);
            if (planResult.error) console.error('Could not load your plan:', planResult.error.message);
            if (profileResult.error) console.error('Could not load your profile:', profileResult.error.message);
            return {
                row: planResult.error ? null : planResult.data,
                planKnown: !planResult.error,
                profile: profileResult.error ? null : profileResult.data
            };
        } catch (error) {
            console.error('Could not load your plan:', error);
            return result;
        }
    }

    function findMissingStats(stats) {
        return [
            !(Number(stats.weight) > 0) && 'weight',
            !(Number(stats.height) > 0) && 'height',
            !(Number(stats.age) > 0) && 'age',
            !['male', 'female'].includes(stats.gender) && 'gender'
        ].filter(Boolean);
    }

    // The hero says whether this is a blank week or the saved plan.
    function paintHero() {
        if (!state.editing) return;
        $('wbTitle').textContent = t('Edit');
        $('wbLine').innerHTML = `${escapeHtml(t('Your plan as you train it now.'))} <span class="muted">${escapeHtml(t('Change anything, then save.'))}</span>`;
    }

    // With a plan already saved, back goes to it rather than to the questionnaire.
    function paintBack(hasPlan) {
        if (!hasPlan) return;
        const back = $('wbBack');
        back.href = '/html/my-plans.html';
        back.setAttribute('aria-label', 'Back to My plans');
    }

    function showPage() {
        set({ loaded: true });
        document.body.removeAttribute('data-state');
        $('wbDraftNote').hidden = !state.userId;
        renderAll();
        if (UI) UI.paintScenes($('main'));
    }

    async function load() {
        const lib = library();
        const dataReady = lib
            ? lib.ready().then(markLibraryReady).catch((error) => console.warn('Exercise list not loaded:', error))
            : Promise.resolve();

        let session = null;
        try {
            session = db ? (await db.auth.getSession()).data.session : null;
        } catch (error) {
            session = null;
        }
        set({ userId: session ? session.user.id : null });

        const { row, planKnown, profile } = await fetchPlanAndProfile();
        // Titles and details need the exercise list, but a slow connection
        // shouldn't hold the page: they fill in when it arrives.
        await Promise.race([dataReady, new Promise((resolve) => setTimeout(resolve, LIBRARY_WAIT_MS))]);
        if (!libraryReady) dataReady.then(() => { if (libraryReady && state.loaded) renderAll(); });

        const local = (readCurrentUser() || {}).profile || {};
        const profileNow = profile
            || { weight: local.weight, weight_unit: local.weightUnit, height: local.height, age: local.age, gender: local.gender };
        set({
            planId: row ? row.id : null,
            profile: profileNow,
            premium: profile ? window.BroteinPremium.isActive(profile) : null,
            missing: findMissingStats(profileNow)
        });

        // A draft started from another plan than the one saved now is dropped.
        // When the plan couldn't be read, the draft is kept and used as it is.
        // A draft made on a blank page doesn't stand in for the plan "Edit
        // exercises" opens, and the other way round.
        const draft = readDraft();
        const draftFits = draft && Boolean(draft.edit) === state.editing && (!planKnown || (draft.base ?? null) === state.planId);
        const draftDays = draftFits ? cleanDays(draft.days) : null;
        if (draft && planKnown && Boolean(draft.edit) === state.editing && !draftDays) clearDraft();
        if (draftDays && !planKnown) set({ planId: draft.base ?? null });
        // A blank week to fill, as many days as the saved plan has; "Edit
        // exercises" on My plans (?edit) opens the saved plan itself.
        const savedDays = row ? Math.min(MAX_DAYS, Math.max(MIN_DAYS, Number(row.days) || DEFAULT_DAYS)) : DEFAULT_DAYS;
        set({
            planRow: row || null,
            days: draftDays || (state.editing ? daysFromPlan(row) : null) || emptyDays(savedDays),
            sel: 0
        });

        paintBack(Boolean(row));
        prefillStats();
        renderStats();
        showPage();
        if (state.premium === false) showPremiumNeeded('');
    }

    // Icons the static markup leaves empty.
    document.querySelectorAll('.bd-x').forEach((button) => { button.innerHTML = icon('x'); });
    document.querySelectorAll('.bd-banner-ic').forEach((holder) => { holder.innerHTML = icon('warning'); });
    paintHero();
    load().catch((error) => {
        console.error('The builder could not load:', error);
        if (!state.days.length) set({ days: emptyDays(DEFAULT_DAYS), sel: 0 });
        set({ missing: findMissingStats(state.profile) });
        renderStats();
        showPage();
    });
})();
