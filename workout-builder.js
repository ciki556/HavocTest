// Build your own plan: pick the exercises for each training day and save them
// as the workout plan. The row is made by plan-engine.js's planToRow like a
// questionnaire plan, with the picked days in answers.custom, so every page
// that reads plans (Today, Calendar, My plans, the PDF) keeps working.
(function () {
    const db = window.broteinSupabase;
    const $ = (id) => document.getElementById(id);

    const CURRENT_USER_KEY = 'brotein_current_user';
    const DRAFT_PREFIX = 'brotein_builder_draft:';
    const REPS = ['5–8', '8–12', '12–15', '30–60 s'];
    const DEFAULT_REPS = '8–12';
    const TIMED_REPS = '30–60 s';
    const DEFAULT_SETS = 3;
    // The Today page logs between two and five sets of anything.
    const MIN_SETS = 2;
    const MAX_SETS = 5;
    const MIN_DAYS = 2;
    const MAX_DAYS = 6;
    const DEFAULT_DAYS = 3;
    const MAX_EXERCISES = 10;   // more than this no longer fits the PDF page
    const LBS_PER_KG = 2.20462;

    // Body parts as the words a day title uses: arms and legs are one word each.
    const PART_WORD = {
        back: 'back', cardio: 'cardio', chest: 'chest', neck: 'neck', shoulders: 'shoulders', waist: 'core',
        'upper arms': 'arms', 'lower arms': 'arms', 'upper legs': 'legs', 'lower legs': 'legs'
    };
    const UPPER_WORDS = ['back', 'chest', 'arms', 'shoulders', 'neck'];

    const state = {
        days: [],
        userId: null,
        planId: null,
        profile: {},
        missing: [],
        gender: '',
        premium: null,
        loaded: false,
        saving: false,
        leaving: false
    };
    let libraryReady = false;

    function library() {
        return window.BroteinExercises || null;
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

    function confirmBox(message, options) {
        return window.BroteinUI ? window.BroteinUI.confirm(message, options) : Promise.resolve(window.confirm(message));
    }

    // The message is set as text; a link is built as a real element.
    function setStatus(message, tone, link) {
        const status = $('wbStatus');
        status.textContent = message || '';
        if (link) {
            const anchor = document.createElement('a');
            anchor.href = link.href;
            anchor.textContent = link.text;
            status.append(' ', anchor);
        }
        status.className = 'status' + (tone ? ' ' + tone : '');
    }

    function showPremiumNeeded(tone) {
        setStatus('Saving a plan needs Premium.', tone, { href: 'upgrade.html', text: 'Go Premium' });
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
        const counts = new Map();
        exercises.forEach((exercise) => {
            const item = itemFor(exercise);
            const word = item && PART_WORD[item.part];
            if (word) counts.set(word, (counts.get(word) || 0) + 1);
        });
        if (!counts.size) return 'Workout';
        // The sort is stable, so a tie keeps the order the exercises were added in.
        const ranked = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
        const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
        if (ranked.length === 1) return capital(ranked[0][0]);
        if (ranked.length >= 3 && ranked[2][1] === ranked[0][1]) {
            const words = ranked.map(([word]) => word).filter((word) => word !== 'core' && word !== 'cardio');
            if (words.length && words.every((word) => UPPER_WORDS.includes(word))) return 'Upper body';
            if (words.length && words.every((word) => word === 'legs')) return 'Lower body';
            return 'Full body';
        }
        return capital(`${ranked[0][0]} and ${ranked[1][0]}`);
    }

    // Same estimate the engine uses for accessory work: two minutes a set, plus a warm-up.
    function dayMinutes(exercises) {
        return Math.round(exercises.reduce((total, exercise) => total + exercise.sets * 2, 0) + 8);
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
        const days = list.slice(0, MAX_DAYS).map((day) => ({
            exercises: (Array.isArray(day && day.exercises) ? day.exercises : [])
                .map(cleanExercise).filter(Boolean).slice(0, MAX_EXERCISES)
        }));
        while (days.length < MIN_DAYS) days.push({ exercises: [] });
        return days;
    }

    function emptyDays(count) {
        return Array.from({ length: count }, () => ({ exercises: [] }));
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
            localStorage.setItem(key, JSON.stringify({ base: state.planId, days: state.days }));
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

    function changed() {
        saveDraft();
        updateSaveState();
    }

    // ---- drawing ----

    function setsHtml(sets) {
        return `<b>${sets}</b> ${sets === 1 ? 'set' : 'sets'}`;
    }

    function repsHtml(reps) {
        return /\d\s*s\b/.test(reps) ? `<b>${escapeHtml(reps)}</b>` : `<b>${escapeHtml(reps)}</b> reps`;
    }

    function exerciseRow(exercise, index) {
        const item = itemFor(exercise);
        const meta = item ? [item.target, item.equip].filter(Boolean).join(' · ') : '';
        return `
            <li class="wb-ex" data-ex="${index}">
                <button type="button" class="wb-name" data-act="form">
                    <b><span class="wb-n" data-no-translate>${escapeHtml(exercise.name)}</span><i class="ph ph-info" aria-hidden="true"></i></b>
                    ${meta ? `<small data-no-translate>${escapeHtml(meta)}</small>` : ''}
                    <span class="hide">How to do it</span>
                </button>
                <div class="wb-ctl">
                    <div class="wb-step" role="group" aria-label="Sets">
                        <button type="button" data-act="less" aria-label="One set fewer" aria-disabled="${exercise.sets <= MIN_SETS}"><i class="ph ph-minus" aria-hidden="true"></i></button>
                        <span class="wb-sets" aria-live="polite">${setsHtml(exercise.sets)}</span>
                        <button type="button" data-act="more" aria-label="One set more" aria-disabled="${exercise.sets >= MAX_SETS}"><i class="ph ph-plus" aria-hidden="true"></i></button>
                    </div>
                    <button type="button" class="wb-reps" data-act="reps" title="Change reps"><span aria-live="polite">${repsHtml(exercise.reps)}</span></button>
                    <button type="button" class="wb-remove" data-act="remove" aria-label="Remove exercise" title="Remove exercise"><i class="ph ph-x" aria-hidden="true"></i></button>
                </div>
            </li>`;
    }

    function dayInner(dayIndex) {
        const exercises = state.days[dayIndex].exercises;
        const list = exercises.length
            ? `<ol class="wb-list">${exercises.map(exerciseRow).join('')}</ol>`
            : '<p class="wb-none">No exercises yet.</p>';
        const add = exercises.length < MAX_EXERCISES
            ? '<button type="button" class="btn quiet sm" data-act="add"><i class="ph ph-plus" aria-hidden="true"></i> Add exercise</button>'
            : '<p class="wb-note">10 exercises is the most for one day.</p>';
        return `
            <div class="wb-day-head">
                <h2 class="wb-h" id="wbDay${dayIndex}"><span>Day</span> ${dayIndex + 1}</h2>
                <span class="wb-day-title" data-no-translate>${escapeHtml(dayTitle(exercises))}</span>
            </div>
            ${list}
            ${add}`;
    }

    function renderDays() {
        $('wbDayList').innerHTML = state.days.map((day, dayIndex) =>
            `<section class="card" data-day="${dayIndex}" aria-labelledby="wbDay${dayIndex}">${dayInner(dayIndex)}</section>`).join('');
        $('wbDaysSeg').querySelectorAll('[data-days]').forEach((button) => {
            const on = Number(button.dataset.days) === state.days.length;
            button.classList.toggle('on', on);
            button.setAttribute('aria-checked', String(on));
        });
        updateSaveState();
    }

    // Redraws one day and puts the focus back where the hand is, since the
    // button that was pressed has just been replaced.
    function renderDay(dayIndex, focus) {
        const card = $('wbDayList').querySelector(`[data-day="${dayIndex}"]`);
        if (!card) {
            renderDays();
            return;
        }
        card.innerHTML = dayInner(dayIndex);
        if (!focus) return;
        const target = (focus.ex != null && card.querySelector(`[data-ex="${focus.ex}"] [data-act="${focus.act}"]`))
            || card.querySelector('[data-act="add"]')
            || card.querySelector('[data-act="remove"]');
        if (target) target.focus();
    }

    function updateSaveState() {
        const complete = state.days.length > 0 && state.days.every((day) => day.exercises.length > 0);
        $('wbSave').disabled = !complete || state.saving || state.leaving;
        $('wbSaveHint').hidden = complete;
    }

    function paintGender() {
        $('wbGender').querySelectorAll('[data-v]').forEach((button) => {
            const on = button.dataset.v === state.gender;
            button.classList.toggle('on', on);
            button.setAttribute('aria-checked', String(on));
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
        $('wbWeightLabel').textContent = unit === 'lbs' ? 'Weight (lbs)' : 'Weight (kg)';
        if (Number(local.weight) > 0 && (local.weightUnit || 'kg') === unit) $('wbWeight').value = local.weight;
        if (Number(local.height) > 0) $('wbHeight').value = local.height;
        if (Number(local.age) > 0) $('wbAge').value = local.age;
        state.gender = ['male', 'female'].includes(local.gender) ? local.gender : '';
        paintGender();
    }

    // ---- actions ----

    function openPicker(dayIndex) {
        const lib = library();
        if (!lib) {
            setStatus("Couldn't load the exercise list. Check your connection and try again.", 'bad');
            return;
        }
        lib.openPicker({
            title: 'Add exercise',
            // A plan's own name ("Lat Pulldown") can stand for a dataset entry with
            // another name, so both are left out: one movement once a day.
            exclude: state.days[dayIndex].exercises.flatMap((exercise) => {
                const item = itemFor(exercise);
                return item ? [exercise.name, item.name] : [exercise.name];
            }),
            onPick(item) {
                // The picker only lists exercises once the data is in; if it
                // wasn't at load, every day's title and details can show now.
                const wasReady = libraryReady;
                libraryReady = true;
                const day = state.days[dayIndex];
                if (!day || day.exercises.length >= MAX_EXERCISES) return;
                day.exercises.push({
                    name: item.name,
                    id: item.id || null,
                    sets: DEFAULT_SETS,
                    reps: looksTimed(item) ? TIMED_REPS : DEFAULT_REPS
                });
                changed();
                if (wasReady) renderDay(dayIndex);
                else renderDays();
                // After the picker has closed, so its own focus handling can't undo this.
                setTimeout(() => {
                    const card = $('wbDayList').querySelector(`[data-day="${dayIndex}"]`);
                    const target = card && (card.querySelector('[data-act="add"]') || card.querySelector('[data-act="remove"]'));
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

    function changeSets(dayIndex, exIndex, step, row) {
        const exercise = state.days[dayIndex].exercises[exIndex];
        const sets = Math.min(MAX_SETS, Math.max(MIN_SETS, exercise.sets + step));
        if (sets === exercise.sets) return;
        exercise.sets = sets;
        // Changed in place, so the focus stays on the button and the count is read out.
        row.querySelector('.wb-sets').innerHTML = setsHtml(sets);
        row.querySelector('[data-act="less"]').setAttribute('aria-disabled', String(sets <= MIN_SETS));
        row.querySelector('[data-act="more"]').setAttribute('aria-disabled', String(sets >= MAX_SETS));
        changed();
    }

    function cycleReps(dayIndex, exIndex, row) {
        const exercise = state.days[dayIndex].exercises[exIndex];
        // A target from an older plan that isn't in the list starts the cycle over.
        exercise.reps = REPS[(REPS.indexOf(exercise.reps) + 1) % REPS.length];
        row.querySelector('.wb-reps span').innerHTML = repsHtml(exercise.reps);
        changed();
    }

    function removeExercise(dayIndex, exIndex) {
        const exercises = state.days[dayIndex].exercises;
        exercises.splice(exIndex, 1);
        changed();
        renderDay(dayIndex, { ex: Math.min(exIndex, exercises.length - 1), act: 'remove' });
    }

    $('wbDayList').addEventListener('click', (event) => {
        const button = event.target.closest('[data-act]');
        const card = button && button.closest('[data-day]');
        if (!card) return;
        const dayIndex = Number(card.dataset.day);
        if (!state.days[dayIndex]) return;
        const row = button.closest('[data-ex]');
        const exIndex = row ? Number(row.dataset.ex) : -1;
        const exercise = row ? state.days[dayIndex].exercises[exIndex] : null;
        if (row && !exercise) return;
        // The plan being saved was read when Save was pressed: a change now
        // would be lost, so only the form guide stays open to use.
        if ((state.saving || state.leaving) && button.dataset.act !== 'form') return;

        switch (button.dataset.act) {
            case 'add': openPicker(dayIndex); break;
            case 'form': openForm(exercise); break;
            case 'less': changeSets(dayIndex, exIndex, -1, row); break;
            case 'more': changeSets(dayIndex, exIndex, 1, row); break;
            case 'reps': cycleReps(dayIndex, exIndex, row); break;
            case 'remove': removeExercise(dayIndex, exIndex); break;
            default: break;
        }
    });

    $('wbDaysSeg').addEventListener('click', async (event) => {
        const button = event.target.closest('[data-days]');
        if (!button || !state.loaded || state.saving || state.leaving) return;
        const count = Number(button.dataset.days);
        if (!(count >= MIN_DAYS && count <= MAX_DAYS) || count === state.days.length) return;
        if (count < state.days.length) {
            if (state.days.slice(count).some((day) => day.exercises.length)) {
                const ok = await confirmBox('This removes the exercises on the days you drop.', { title: 'Fewer days', confirmLabel: 'Remove days', danger: true });
                if (!ok) return;
            }
            state.days = state.days.slice(0, count);
        } else {
            while (state.days.length < count) state.days.push({ exercises: [] });
        }
        changed();
        renderDays();
    });

    $('wbGender').addEventListener('click', (event) => {
        const button = event.target.closest('[data-v]');
        if (!button) return;
        state.gender = button.dataset.v;
        paintGender();
    });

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

    function statsProblem(stats) {
        const asked = (stat) => state.missing.includes(stat);
        const badWeight = !(stats.weight > 0);
        const badHeight = !(stats.height > 0) || (asked('height') && stats.height > 250);
        const badAge = !(stats.age > 0) || (asked('age') && (!Number.isInteger(stats.age) || stats.age > 100));
        if (badWeight || badHeight || badAge) return 'Enter your weight, your height (up to 250 cm) and your age (1 to 100).';
        if (!['male', 'female'].includes(stats.gender)) return 'Choose your gender.';
        return '';
    }

    // Stats typed here go to the profile too, so they are not asked for again.
    async function saveMissingStats(stats) {
        if (!state.missing.length) return;
        const update = {};
        if (state.missing.includes('weight')) {
            update.weight = stats.weight;
            update.weight_unit = stats.unit;
        }
        if (state.missing.includes('height')) update.height = stats.height;
        if (state.missing.includes('age')) update.age = stats.age;
        if (state.missing.includes('gender')) update.gender = stats.gender;

        const { error } = await db.from('profiles').update(update).eq('id', state.userId);
        if (error) {
            console.error('Could not save your stats to your profile:', error.message);
            return;
        }
        state.profile = { ...state.profile, ...update };
        state.missing = [];
        try {
            const user = readCurrentUser();
            if (user) {
                const mirrored = { ...(user.profile || {}) };
                if ('weight' in update) Object.assign(mirrored, { weight: update.weight, weightUnit: update.weight_unit });
                if ('height' in update) mirrored.height = update.height;
                if ('age' in update) mirrored.age = update.age;
                if ('gender' in update) mirrored.gender = update.gender;
                localStorage.setItem(CURRENT_USER_KEY, JSON.stringify({ ...user, profile: mirrored }));
            }
        } catch (error) {
            // Storage unavailable: the profile is read again next time.
        }
    }

    // The answers the plan row stores; plan-engine.js turns them back into days.
    function customAnswers(user, stats) {
        const custom = state.days.map((day) => ({
            title: dayTitle(day.exercises) || 'Workout',
            exercises: day.exercises.map((exercise) => {
                const item = itemFor(exercise);
                const saved = { name: exercise.name, id: exercise.id || (item ? item.id : null), sets: exercise.sets, reps: exercise.reps };
                // The body part lets My plans count weekly sets without loading the exercise list.
                if (item && item.part) saved.part = item.part;
                return saved;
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
        state.saving = saving;
        $('wbSave').setAttribute('aria-busy', String(saving));
        updateSaveState();
    }

    // Busy from the first tap: the session check below waits (a token refresh
    // can take a moment), and a second tap must not start another save.
    async function save() {
        if (state.saving || state.leaving) return;
        if (!state.days.every((day) => day.exercises.length)) return;
        setSaving(true);
        try {
            await saveNow();
        } finally {
            setSaving(false);
        }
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
            setStatus('Log in with your account to save a plan.', 'bad');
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
            if (lib && !libraryReady) await lib.ready().then(() => { libraryReady = true; }).catch(() => {});
            const answers = customAnswers(user, stats);
            // Fails here, before anything is deleted, if the engine can't read it.
            buildWorkoutPlan(answers);

            // Looked up again: a plan may have been made on another device since the page loaded.
            const { data: existing, error: lookupError } = await db.from('workout_plans').select('*').eq('user_id', session.user.id).maybeSingle();
            if (lookupError) throw lookupError;
            if (existing) {
                const ok = await confirmBox('This replaces your current workout plan.', { title: 'Replace your plan', confirmLabel: 'Replace', danger: true });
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
                    setStatus('Could not delete your plan: ' + deleteError.message, 'bad');
                    return;
                }
            }

            const { error } = await db.from('workout_plans').insert(planToRow(answers, session.user.id));
            if (error) {
                if (existing) await restorePlan(existing);
                if (error.code === '23505') {
                    setStatus('You already have a workout plan. Press Save my plan again to replace it.', 'bad');
                } else if (error.code === '42501') {
                    showPremiumNeeded('bad');
                } else if (error.code === '23514' && /goal/i.test(error.message || '')) {
                    // The goal check only allows 'custom' once supabase/custom-plans-migration.sql has run.
                    setStatus('Saving your own plan needs the latest database update.', 'bad');
                } else {
                    setStatus('Could not save your plan: ' + error.message, 'bad');
                }
                return;
            }

            state.leaving = true;
            clearDraft();
            // Swapped days belonged to the old plan; the new one starts from its own layout.
            const { error: overridesError } = await db.from('profiles').update({ training_day_overrides: null }).eq('id', session.user.id);
            if (overridesError) console.error('Could not reset swapped days:', overridesError.message);
            setStatus('Plan saved.', 'ok');
            const won = window.BroteinXP ? await window.BroteinXP.claim() : [];
            // Time to see an achievement toast before the page changes.
            setTimeout(() => { location.href = 'my-plans.html'; }, won && won.length ? 1800 : 300);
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
            if (planResult.error) {
                console.error('Could not load your plan:', planResult.error.message);
            } else {
                result.row = planResult.data;
                result.planKnown = true;
            }
            if (profileResult.error) console.error('Could not load your profile:', profileResult.error.message);
            else result.profile = profileResult.data;
        } catch (error) {
            console.error('Could not load your plan:', error);
        }
        return result;
    }

    function findMissingStats() {
        const stats = state.profile;
        state.missing = [
            !(Number(stats.weight) > 0) && 'weight',
            !(Number(stats.height) > 0) && 'height',
            !(Number(stats.age) > 0) && 'age',
            !['male', 'female'].includes(stats.gender) && 'gender'
        ].filter(Boolean);
    }

    async function load() {
        const lib = library();
        const dataReady = lib
            ? lib.ready().then(() => { libraryReady = true; }).catch((error) => console.warn('Exercise list not loaded:', error))
            : Promise.resolve();

        let session = null;
        try {
            session = db ? (await db.auth.getSession()).data.session : null;
        } catch (error) {
            session = null;
        }
        state.userId = session ? session.user.id : null;

        const { row, planKnown, profile } = await fetchPlanAndProfile();
        // Titles and details need the exercise list, but a slow connection
        // shouldn't hold the page: they fill in when it arrives.
        await Promise.race([dataReady, new Promise((resolve) => setTimeout(resolve, 4000))]);
        if (!libraryReady) dataReady.then(() => { if (libraryReady && state.loaded) renderDays(); });

        state.planId = row ? row.id : null;
        if (profile) {
            state.profile = profile;
            state.premium = window.BroteinPremium.isActive(profile);
        } else {
            // No profile read: fall back to what this device stored at log-in.
            const local = (readCurrentUser() || {}).profile || {};
            state.profile = { weight: local.weight, weight_unit: local.weightUnit, height: local.height, age: local.age, gender: local.gender };
        }
        findMissingStats();

        // A draft started from another plan than the one saved now is dropped.
        // When the plan couldn't be read, the draft is kept and used as it is.
        const draft = readDraft();
        const draftFits = draft && (!planKnown || (draft.base ?? null) === state.planId);
        const draftDays = draftFits ? cleanDays(draft.days) : null;
        if (draft && planKnown && !draftDays) clearDraft();
        if (draftDays && !planKnown) state.planId = draft.base ?? null;
        state.days = draftDays || daysFromPlan(row) || emptyDays(DEFAULT_DAYS);

        // With a plan already saved, back goes to it rather than to the questionnaire.
        if (row) {
            const back = $('wbBack');
            back.href = 'my-plans.html';
            back.innerHTML = '<i class="ph ph-arrow-left"></i> My plans';
        }

        prefillStats();
        renderStats();
        state.loaded = true;
        renderDays();
        if (state.premium === false) showPremiumNeeded('');
    }

    load().catch((error) => {
        console.error('The builder could not load:', error);
        if (!state.days.length) state.days = emptyDays(DEFAULT_DAYS);
        findMissingStats();
        renderStats();
        state.loaded = true;
        renderDays();
    });
})();
