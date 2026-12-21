// The food plan (food-plan.html): a week of real recipes sized to the member's
// calories and protein. Day shows one day as a menu card (protein first, an
// eaten tick and a swap on every meal), Week shows all of it at once with the
// card for picking next week, and Shopping list adds the meals up by aisle.
// A meal opens as a sheet with its ingredients to tick off and its method;
// Start cooking hands it to cook mode (food-cook.js). Before anyone has a plan,
// the food questions (food-questions.js) ask how they eat.
//
// The recipes, the sizing and every rule about what may be eaten come from
// food-plan-engine.js; this file loads and saves, and draws what it returns.
// food_plans keeps the answers and up to four weeks of meals (recipe ids and
// who chose each); eaten ticks go into calendar_logs.meals_done.
(function () {
    const $ = (id) => document.getElementById(id);
    const E = () => window.BroteinFoodEngine;
    const db = () => window.broteinSupabase;
    // The look (data-look="violet", HAVOC's Floodlight II on top): dates as DD/MM.
    // The page itself is drawn the HAVOC way: a lit-table hero, then the tabs.
    const VIOLET = document.documentElement.dataset.look === 'violet';

    const SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'];
    const CACHE_KEY = 'brotein_food_plan';      // { v: 2, uid, row }: the plan shows before the server answers
    const LOCAL_KEY = 'brotein_food_local';     // { uid, answers, weeks, columns }: before food-plan-migration.sql only
    const SHOP_KEY = 'brotein_food_shop';       // { uid, week, ticked: [food keys] }
    const READY_KEY = 'brotein_food_ready';     // { uid, week, ticks: { 'day:slot': [line indexes] } }
    const VIEW_KEY = 'brotein_food_view';       // { uid, view }: the tab last open, a convenience
    const DRIFT_KEY = 'brotein_food_drift';     // { uid, at }: "Not now" on the targets card, with the values it was for
    const DRAFT_KEY = 'brotein_food_q';         // the questions' own draft (food-questions.js)
    const SAVE_DELAY = 600;
    const KEEP_WEEKS = 4;
    const GOAL_FROM_WORKOUT = { muscle: 'muscle', loss: 'loss', strength: 'muscle', health: 'maintain', maintain: 'maintain', gain: 'gain' };
    const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

    // Everything the page knows, filled by load() and the saves.
    const S = {
        uid: null,
        name: '',
        profile: null,
        workout: null,
        row: null,
        premium: null,           // 'trial' | 'premium' | 'trial-over' | 'free'; null until known
        answers: null,
        weeks: {},
        targets: null,
        local: false,            // the answers live on this device (before the migration)
        logs: {},                // 'YYYY-MM-DD' -> ['breakfast', ...]
        week: null,              // this week, from the engine
        next: null,              // { start, record } for the picker
        serverDone: false,
        loadError: false,        // the server did not answer
        engine: 'loading',       // 'loading' | 'ready' | 'failed'
        textLang: null,
        view: 'day',
        day: 0,
        shopRange: 'week',
        swap: null,              // { day, slot, filter, more }
        recipe: null,            // { day, slot }
        pickDay: 0,
        changedShown: false,
        cookResumed: false
    };

    // ---- words and numbers -------------------------------------------------
    function language() {
        if (window.BroteinI18n) return window.BroteinI18n.getLanguage();
        const appearance = window.BroteinAppearance;
        return appearance ? appearance.get().resolvedLanguage : 'en';
    }
    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);
    const locale = () => (language() === 'en' ? 'en-GB' : language());

    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    // A number keeps its unit on the same line ("276 g", "3,144 kcal", "15 Min."):
    // the space between a {value} or a digit and the unit after it becomes a
    // no-break space, in every language's template.
    const UNIT_SPACE = /([}\d]) (?=(?:kcal|kg|g|ml|l|min|Min|minutes|minutos|Minuten|cm|ft|in|lbs)(?![A-Za-zÀ-ÿ]))/g;
    const keepUnits = (text) => String(text).replace(UNIT_SPACE, '$1\u00a0');

    // A template translated as a whole, then filled in (plain text, for toasts
    // and labels). say() is the same, escaped, for HTML; markup values go in as
    // they are (a <b> around a number).
    function fill(template, values = {}) {
        return keepUnits(t(template)).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
    }
    function say(template, values = {}, markup = {}) {
        let html = escapeHtml(keepUnits(t(template)));
        Object.keys(values).forEach((key) => {
            const value = escapeHtml(values[key]);
            // A value that ends in a full stop (a German date, "26. Okt.") ends the sentence too.
            if (value.endsWith('.')) html = html.split('{' + key + '}.').join('{' + key + '}');
            html = html.split('{' + key + '}').join(value);
        });
        Object.keys(markup).forEach((key) => { html = html.split('{' + key + '}').join(markup[key]); });
        return html;
    }
    const nf = (n) => new Intl.NumberFormat(language()).format(Math.round(Number(n) || 0));
    function listOf(words) {
        try {
            return new Intl.ListFormat(locale(), { type: 'conjunction' }).format(words);
        } catch (error) {
            return words.join(', ');
        }
    }
    // German keeps its capitals; the other languages lower-case a label in a sentence.
    const lower = (word) => (language() === 'de' ? word : word.toLocaleLowerCase(language()));
    const slotName = (slot) => t((E() && E().labels.slot[slot]) || slot);
    const slotLower = (slot) => t((E() && E().labels.slotLower[slot]) || slot);

    // ---- dates (local time, 'YYYY-MM-DD') ----------------------------------
    function iso(date) {
        return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
    }
    // Noon, so a clock change never moves the day.
    const asDate = (day) => new Date(day + 'T12:00:00');
    function addDays(day, n) {
        const d = asDate(day);
        d.setDate(d.getDate() + n);
        return iso(d);
    }
    const todayIso = () => iso(new Date());
    function mondayOf(day) {
        const d = asDate(day);
        d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
        return iso(d);
    }
    const dayIndexOf = (day) => (asDate(day).getDay() + 6) % 7;
    const fmt = (day, options) => new Intl.DateTimeFormat(locale(), options).format(asDate(day));
    const weekdayName = (day) => fmt(day, { weekday: 'long' });
    // A heading starts with a capital, also in Spanish and French ("lunes" becomes "Lunes").
    const cap = (text) => text.charAt(0).toLocaleUpperCase(language()) + text.slice(1);
    const weekdayShort = (day) => fmt(day, { weekday: 'short' });
    // The violet look writes every date as DD/MM ("26/10"), as Home and Workout do.
    function ddmm(day) {
        const d = asDate(day);
        return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0');
    }
    const dayMonth = (day) => (VIOLET ? ddmm(day) : fmt(day, { day: 'numeric', month: 'long' }));
    const fullDate = (day) => (VIOLET ? weekdayName(day) + ' ' + ddmm(day) : fmt(day, { weekday: 'long', day: 'numeric', month: 'long' }));
    // "19 to 25 October", "26 October to 1 November": the month written once when it can be.
    function rangeText(from, to) {
        if (VIOLET) return fill('{a} to {b}', { a: ddmm(from), b: ddmm(to) });
        const sameMonth = asDate(from).getMonth() === asDate(to).getMonth();
        return fill('{a} to {b}', { a: sameMonth ? dayOnly(from) : dayMonth(from), b: dayMonth(to) });
    }
    // The day as it is written before a month: "19" in English, "19." in German.
    function dayOnly(day) {
        const parts = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long' }).formatToParts(asDate(day));
        const i = parts.findIndex((part) => part.type === 'day');
        const after = parts[i + 1];
        return parts[i].value + (after && after.type === 'literal' && after.value.trim().startsWith('.') ? '.' : '');
    }

    const thisMonday = () => mondayOf(todayIso());
    const nextMonday = () => addDays(thisMonday(), 7);
    const todayIndex = () => dayIndexOf(todayIso());

    // ---- small stores on this device ---------------------------------------
    function readJson(key) {
        try {
            return JSON.parse(localStorage.getItem(key) || 'null');
        } catch (error) {
            return null;
        }
    }
    function writeJson(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
        } catch (error) {
            // Private mode or full: the page works without it.
        }
    }
    function removeKey(key) {
        try {
            localStorage.removeItem(key);
        } catch (error) {
            // Nothing was kept.
        }
    }

    // Who is signed in, read from Supabase's stored session (same check as rail.js).
    function signedInUserId() {
        try {
            for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i);
                if (/^sb-.+-auth-token$/.test(key)) {
                    const stored = JSON.parse(localStorage.getItem(key) || 'null');
                    return (stored && stored.user && stored.user.id) || null;
                }
            }
        } catch (error) {
            // No storage: nothing is reused.
        }
        return null;
    }

    // Kept with its owner's id, so the next visit can show it before the
    // server answers and another account on this device never sees it.
    function rememberFoodPlan(row) {
        const uid = S.uid || signedInUserId();
        if (!uid || !row) return;
        writeJson(CACHE_KEY, { v: 2, uid, row });
    }
    function forgetFoodPlan() {
        removeKey(CACHE_KEY);
    }
    function readLocal() {
        const kept = readJson(LOCAL_KEY);
        return kept && kept.uid === S.uid && kept.answers ? kept : null;
    }
    // Before the migration an update changes no rows (there is no update policy),
    // so this device keeps the plan's own columns too: a new goal, body or targets.
    function keepLocal(answers, weeks, columns) {
        const kept = readLocal();
        writeJson(LOCAL_KEY, { uid: S.uid, answers, weeks, columns: { ...((kept && kept.columns) || {}), ...(columns || {}) } });
    }

    function isPremium() {
        return S.premium === 'trial' || S.premium === 'premium';
    }
    const lapsed = () => S.premium !== null && !isPremium();

    // ---- toasts ------------------------------------------------------------
    function toast(text, options) {
        if (window.BroteinToast) return window.BroteinToast.show(text, options || {});
        return null;
    }
    const failToast = () => toast(fill('Could not save. Check your connection and try again.'), { tone: 'error' });

    // ---- loading -----------------------------------------------------------
    // i18n.js is deferred: text waits for it, so the first draw is translated.
    const domReady = new Promise((resolve) => {
        if (document.readyState !== 'loading') resolve();
        else document.addEventListener('DOMContentLoaded', resolve, { once: true });
    });

    async function startEngine() {
        S.engine = 'loading';
        try {
            if (!E()) throw new Error('food-plan-engine.js did not load');
            await E().ready();
            await domReady;
            S.textLang = language();
            await E().loadText(S.textLang);
            S.engine = 'ready';
        } catch (error) {
            console.warn('Food plan recipes failed to load:', error);
            S.engine = 'failed';
        }
    }

    // The cached copy draws at once; the server's copy replaces it if it differs.
    function readCache() {
        const uid = signedInUserId();
        const kept = readJson(CACHE_KEY);
        if (kept && kept.v !== 2) {
            removeKey(CACHE_KEY);
            return;
        }
        if (!kept || !uid || kept.uid !== uid || !kept.row) return;
        S.uid = uid;
        S.row = kept.row;
        // Premium from the copy of the member every page keeps, until the profile arrives.
        const user = readJson('brotein_current_user');
        if (user && window.BroteinPremium) S.premium = window.BroteinPremium.state(user);
    }

    async function load() {
        readCache();
        const engine = startEngine();
        await domReady;
        if (S.row) {
            await engine;
            adoptRow(S.row);
            render();
        } else {
            render();
        }

        const client = db();
        let session = null;
        try {
            session = client ? (await client.auth.getSession()).data.session : null;
        } catch (error) {
            session = null;
        }
        if (!session) {
            // gate.js sends signed-out visitors away; offline, the cached plan stays.
            S.serverDone = true;
            S.loadError = !S.row;
            await engine;
            render();
            return;
        }
        S.uid = session.user.id;
        const mon = thisMonday();
        const [profile, workout, food, logs] = await Promise.all([
            client.from('profiles').select('name, package, premium_expires_at, trial_started_at, weight, weight_unit, height, age, gender').eq('id', S.uid).maybeSingle(),
            client.from('workout_plans').select('goal, days').eq('user_id', S.uid).maybeSingle(),
            client.from('food_plans').select('*').eq('user_id', S.uid).maybeSingle(),
            client.from('calendar_logs').select('log_date, meals_done').eq('user_id', S.uid).gte('log_date', addDays(mon, -1)).lte('log_date', addDays(mon, 6))
        ].map((query) => Promise.resolve(query).catch((error) => ({ data: null, error }))));
        await engine;

        if (profile.data) {
            S.profile = profile.data;
            S.name = String(profile.data.name || '').trim().split(/\s+/)[0] || '';
            if (window.BroteinPremium) S.premium = window.BroteinPremium.state(profile.data);
        } else if (S.premium === null) {
            S.premium = 'free';
        }
        S.workout = workout.data || null;
        S.logs = {};
        (logs.data || []).forEach((log) => { S.logs[log.log_date] = Array.isArray(log.meals_done) ? log.meals_done.slice() : []; });

        if (food.error) {
            // Offline or the server failed: whatever was cached stays on screen.
            S.loadError = !S.row;
        } else if (food.data) {
            const changed = JSON.stringify(food.data) !== JSON.stringify(S.row);
            S.row = food.data;
            if (changed || !S.week) adoptRow(S.row);
            rememberFoodPlan(S.row);
        } else {
            // No plan on the server (deleted on My plans or another device).
            S.row = null;
            S.answers = null;
            S.week = null;
            forgetFoodPlan();
            // What this device kept was for that plan, not for a new one.
            removeKey(LOCAL_KEY);
        }
        S.serverDone = true;
        render();
        maybeOpenDraft();
        resumeCook();
    }

    // The row's answers and weeks, or this device's copy before the migration.
    function adoptRow(row) {
        S.local = false;
        S.answers = null;
        S.weeks = {};
        if (!row) return;
        const migrated = Object.prototype.hasOwnProperty.call(row, 'answers');
        const kept = S.uid ? readLocal() : null;
        if (migrated && row.answers) {
            S.answers = row.answers;
            S.weeks = (row.weeks && typeof row.weeks === 'object' && !Array.isArray(row.weeks)) ? { ...row.weeks } : {};
        } else if (kept) {
            // Before the migration, or answered on this device before it ran.
            if (kept.columns) S.row = row = { ...row, ...kept.columns };
            S.answers = kept.answers;
            S.weeks = kept.weeks && typeof kept.weeks === 'object' ? { ...kept.weeks } : {};
            S.local = !migrated;
            if (migrated && isPremium()) syncLocalUp(kept);
        }
        S.targets = targetsFor(row);
        if (S.answers && S.engine === 'ready') rebuild();
    }

    // The migration has run since the answers were kept here: they go to the server once,
    // with any goal, body or targets changed on this device before it ran.
    async function syncLocalUp(kept) {
        const { error } = await db().from('food_plans').update({ ...(kept.columns || {}), answers: kept.answers, weeks: kept.weeks || {} }).eq('user_id', S.uid);
        if (!error) removeKey(LOCAL_KEY);
    }

    function targetsFor(row) {
        if (!row || !E() || S.engine !== 'ready') return null;
        const base = E().targets({
            age: Number(row.age), heightCm: Number(row.height_cm), weightKg: Number(row.weight_kg),
            gender: row.gender, goal: row.goal, days: Number(row.days)
        });
        // The saved numbers are the plan's: a later change to the formula never moves them unseen.
        return {
            ...base,
            kcal: Number(row.daily_target_calories) || base.kcal,
            protein: Number(row.protein_target_g) || base.protein
        };
    }

    // ---- the week ----------------------------------------------------------
    function engineContext(start, record) {
        return { uid: S.uid, answers: S.answers, targets: S.targets, start, record };
    }
    const createdOn = () => (S.row && S.row.created_at ? iso(new Date(S.row.created_at)) : todayIso());

    // This week from the stored record; anything new the engine filled in is saved.
    function rebuild() {
        if (!S.answers || !S.targets || S.engine !== 'ready') return;
        if (!S.targets.kcal && S.row) S.targets = targetsFor(S.row);
        const start = thisMonday();
        const result = E().week({
            uid: S.uid, answers: S.answers, targets: S.targets, start,
            record: S.weeks[start] || null, last: S.weeks[addDays(start, -7)] || null,
            today: todayIso(), createdOn: createdOn()
        });
        S.week = result.week;
        if (result.dirty) {
            S.weeks[start] = result.record;
            saveWeeks();
        }
        const changed = result.changed || (result.week && result.week.changed) || [];
        if (changed.length && !S.changedShown) {
            S.changedShown = true;
            toast(changed.length === 1 ? fill('1 meal changed to fit your answers.') : fill('{n} meals changed to fit your answers.', { n: changed.length }));
        }
    }

    const recordOf = (start) => S.weeks[start] || null;
    function slotsOf() {
        return E() && S.answers ? E().slotsFor(S.answers) : SLOTS.slice(0, 4);
    }
    // An open week, as the engine keeps one: every meal open ('e'), a 3-meal plan without its snack ('-').
    function emptyRecord() {
        const four = slotsOf().length === 4;
        return {
            v: 1,
            meals: Array.from({ length: 7 }, () => [null, null, null, null]),
            how: Array.from({ length: 7 }, () => ['e', 'e', 'e', four ? 'e' : '-']),
            n: 0,
            saved: null
        };
    }
    function mealAt(day, slot) {
        const d = S.week && S.week.days[day];
        return d ? d.meals.find((m) => m.slot === slot) || null : null;
    }
    const recipeName = (id) => {
        const text = id && E().text(id);
        return (text && text.name) || '';
    };

    // ---- saving ------------------------------------------------------------
    // The newest four weeks are kept; older ones are dropped.
    function prunedWeeks() {
        const keys = Object.keys(S.weeks).sort();
        const out = {};
        keys.slice(-KEEP_WEEKS).forEach((key) => { out[key] = S.weeks[key]; });
        S.weeks = out;
        return out;
    }

    let saveTimer = 0;
    let saving = Promise.resolve();
    function saveWeeks(now) {
        clearTimeout(saveTimer);
        const run = () => {
            saving = saving.then(writeWeeks);
            return saving;
        };
        if (now) return run();
        saveTimer = setTimeout(run, SAVE_DELAY);
        return saving;
    }
    async function writeWeeks() {
        const weeks = prunedWeeks();
        if (S.row) S.row = { ...S.row, weeks };
        if (S.local) {
            keepLocal(S.answers, weeks);
            return true;
        }
        const client = db();
        if (!client || !S.uid) return false;
        const { error } = await client.from('food_plans').update({ weeks }).eq('user_id', S.uid);
        if (!error) {
            rememberFoodPlan(S.row);
            return true;
        }
        if (error.code === 'PGRST204' || error.code === '42703') {
            // The migration has not run: this device keeps the weeks.
            S.local = true;
            keepLocal(S.answers, weeks);
            return true;
        }
        // A lapsed member the server refuses keeps the week on screen; anyone else hears about it.
        if (!(error.code === '42501' && lapsed())) failToast();
        return false;
    }

    // ---- the questions -----------------------------------------------------
    function hasDraft() {
        const questions = window.BroteinFoodQuestions;
        if (questions && typeof questions.hasDraft === 'function') return questions.hasDraft(S.uid, 'new');
        const draft = readJson(DRAFT_KEY);
        return Boolean(draft && draft.uid === S.uid && draft.mode === 'new' && Date.now() - Date.parse(draft.at || 0) < 7 * 864e5);
    }
    function maybeOpenDraft() {
        if (!S.row && isPremium() && hasDraft() && S.engine === 'ready') openQuestions('new');
    }

    function knownFor(mode) {
        const p = S.profile || {};
        const row = S.row;
        const unit = p.weight_unit === 'lbs' ? 'lbs' : 'kg';
        const known = { goal: null, days: null, gender: null, body: null };
        if (row && mode !== 'new') {
            known.goal = row.goal || null;
            known.days = Number(row.days) ? Math.min(6, Number(row.days)) : null;
            known.gender = row.gender || null;
            const kg = Number(row.weight_kg);
            known.body = {
                age: Number(row.age) || null,
                heightCm: Number(row.height_cm) || null,
                weight: kg ? Math.round((unit === 'lbs' ? kg * 2.20462 : kg) * 10) / 10 : null,
                weightUnit: unit
            };
            return known;
        }
        const w = S.workout;
        if (w) {
            known.goal = GOAL_FROM_WORKOUT[w.goal] || null;
            known.days = Number(w.days) ? Math.min(6, Number(w.days)) : null;
        }
        known.gender = p.gender === 'male' || p.gender === 'female' ? p.gender : null;
        known.body = {
            age: Number(p.age) || null,
            heightCm: Number(p.height) || null,
            weight: Number(p.weight) || null,
            weightUnit: unit
        };
        return known;
    }

    function openQuestions(mode) {
        const questions = window.BroteinFoodQuestions;
        if (!questions || typeof questions.open !== 'function' || S.engine !== 'ready') {
            toast(fill('The questions could not load. Check your connection and try again.'), { tone: 'error' });
            return;
        }
        if (!isPremium()) {
            openNote();
            return;
        }
        questions.open({
            mode,
            uid: S.uid,
            name: S.name,
            answers: mode === 'edit' ? S.answers : null,
            known: knownFor(mode),
            onDone: (result) => saveAnswers(mode, result),
            // Closed without finishing: "Carry on" now opens where they stopped.
            onClose: () => render()
        });
    }

    // The questions' result becomes the plan: a new row, or the old row updated.
    async function saveAnswers(mode, result) {
        const client = db();
        if (!client || !S.uid) throw new Error('Could not save. Check your connection and try again.');
        const start = thisMonday();
        const targets = result.targets;
        const hadRow = Boolean(S.row);
        const weeks = hadRow && mode === 'edit' ? { ...S.weeks } : {};

        // This week: the days gone by stay as they were; today on is chosen again.
        let record = weeks[start] ? clearFrom(weeks[start], todayIndex()) : null;
        const built = E().week({
            uid: S.uid, answers: result.answers, targets, start, record,
            last: weeks[addDays(start, -7)] || null, today: todayIso(),
            createdOn: hadRow ? createdOn() : todayIso()
        });
        weeks[start] = built.record;
        // Next week keeps the member's own picks that still fit the new answers.
        const next = addDays(start, 7);
        if (weeks[next]) weeks[next] = keepFittingPicks(weeks[next], result.answers);

        const body = result.body || {};
        const columns = {
            name: S.name || (S.row && S.row.name) || '',
            gender: result.gender,
            weight_kg: Math.round(Number(body.weightKg) * 10) / 10,
            height_cm: Math.round(Number(body.heightCm) * 10) / 10,
            age: Math.round(Number(body.age)),
            days: result.days,
            goal: result.goal,
            maintenance_calories: Math.round(Number(targets.maintenance) || 0),
            daily_target_calories: Math.round(targets.kcal),
            weekly_target_calories: Math.round(targets.kcal) * 7,
            protein_target_g: Math.round(targets.protein)
        };

        let row = null;
        let local = false;
        if (!hadRow) {
            let res = await client.from('food_plans').insert({ user_id: S.uid, ...columns, answers: result.answers, weeks }).select().maybeSingle();
            if (res.error && (res.error.code === 'PGRST204' || res.error.code === '42703')) {
                local = true;
                res = await client.from('food_plans').insert({ user_id: S.uid, ...columns }).select().maybeSingle();
            }
            if (res.error && res.error.code === '23505') {
                // A plan made on another device: this one updates it.
                res = await updateRow(columns, result.answers, weeks, local);
                local = res.local;
            }
            if (res.error) throw saveError(res.error, 'Food plans are part of Premium.');
            row = res.data;
        } else {
            const res = await updateRow(columns, result.answers, weeks, S.local);
            if (res.error) throw saveError(res.error, 'Changing a food plan needs Premium.');
            local = res.local;
            row = res.data;
        }
        if (!row) row = { ...(S.row || {}), user_id: S.uid, ...columns, created_at: (S.row && S.row.created_at) || new Date().toISOString() };
        if (!local) row = { ...row, answers: result.answers, weeks };
        if (local) {
            keepLocal(result.answers, weeks, columns);
            delete row.answers;
            delete row.weeks;
        }

        if (result.bodyChanged) {
            await client.from('profiles').update({
                age: columns.age,
                height: body.heightCm,
                weight: body.weight,
                weight_unit: body.weightUnit,
                gender: result.gender
            }).eq('id', S.uid);
            S.profile = { ...(S.profile || {}), age: columns.age, height: body.heightCm, weight: body.weight, weight_unit: body.weightUnit, gender: result.gender };
        }

        S.row = row;
        S.answers = result.answers;
        S.weeks = weeks;
        S.local = local;
        S.targets = { ...targets };
        S.changedShown = true;
        rememberFoodPlan(row);
        rebuild();
        S.view = 'day';
        S.day = todayIndex();
        rememberView();
        render();
        window.scrollTo(0, 0);
        afterQuestionsClose(() => {
            toast(mode === 'edit' ? fill('Saved. Your meals from today on fit your answers.') : fill('Your week is ready.'));
            // Only now, so "Fuelled up" lands on the week and not over "Building your week".
            if (!hadRow) window.BroteinXP?.claim();
        });
    }

    async function updateRow(columns, answers, weeks, alreadyLocal) {
        const client = db();
        let local = alreadyLocal;
        let res = local
            ? await client.from('food_plans').update(columns).eq('user_id', S.uid).select().maybeSingle()
            : await client.from('food_plans').update({ ...columns, answers, weeks }).eq('user_id', S.uid).select().maybeSingle();
        if (res.error && (res.error.code === 'PGRST204' || res.error.code === '42703')) {
            local = true;
            res = await client.from('food_plans').update(columns).eq('user_id', S.uid).select().maybeSingle();
        }
        return { data: res.data, error: res.error, local };
    }

    // The questions show the message on their check screen; it is English and they translate it.
    function saveError(error, premiumText) {
        console.error('Food plan save failed:', error);
        if (error && error.code === '42501') return new Error(premiumText);
        return new Error('Could not save. Check your connection and try again.');
    }

    // The days gone by stay; today on is open for the engine to choose again.
    const clearFrom = (record, from) => E().rebuildFrom(record, from);

    function keepFittingPicks(record, answers) {
        const copy = JSON.parse(JSON.stringify(record));
        let kept = 0;
        for (let d = 0; d < 7; d++) {
            for (let s = 0; s < 4; s++) {
                const id = copy.meals[d][s];
                const how = copy.how[d][s];
                const recipe = id && E().recipe(id);
                if (id && (how === 'p' || how === 'l') && recipe && E().fits(recipe, answers).ok) {
                    kept++;
                    continue;
                }
                copy.meals[d][s] = null;
                if (copy.how[d][s] !== '-') copy.how[d][s] = 'e';
            }
        }
        copy.saved = null;
        return kept ? copy : null;
    }

    function afterQuestionsClose(then) {
        const questions = window.BroteinFoodQuestions;
        let tries = 0;
        const check = () => {
            if (!questions || !questions.isOpen || !questions.isOpen() || tries++ > 25) then();
            else setTimeout(check, 200);
        };
        setTimeout(check, 200);
    }

    // ---- photos ------------------------------------------------------------
    // The food icon sits under every photo: it shows while the photo loads and
    // stays when it fails (one listener below drops the broken image).
    function pic(recipe, w, h, cls) {
        const url = recipe ? E().photo(recipe, w, h) : '';
        return '<span class="fp-pic' + (cls ? ' ' + cls : '') + '"><i class="ph ph-fork-knife" aria-hidden="true"></i>' +
            (url ? '<img src="' + escapeHtml(url) + '" alt="" decoding="async" loading="lazy">' : '') + '</span>';
    }
    document.addEventListener('error', (event) => {
        if (event.target.matches && event.target.matches('.fp-pic img, .vf-deck img, .hf-meal-photo img')) event.target.remove();
    }, true);

    // ---- HAVOC: the lit-table hero ------------------------------------------
    // Every state opens on a hero: a floodlit table (the "mat" scene with a plate,
    // a fork and a glass drawn in), a kicker, one big word and the one amber
    // button. With a plan the hero is today's next meal.
    const ic = (name, cls) => (window.HavocUI && window.HavocUI.icon ? window.HavocUI.icon(name, cls) : '');
    const PLATE = '<rect x="34" y="200" width="322" height="8" rx="2"/><rect x="62" y="208" width="9" height="24"/><rect x="319" y="208" width="9" height="24"/>' +
        '<path d="M130 196h130l-10 6H140z"/><ellipse cx="195" cy="194" rx="72" ry="8"/>' +
        '<path d="M146 192q6-26 30-24q18-18 40-4q26-4 30 28z"/>' +
        '<rect x="98" y="150" width="4" height="48" rx="2"/><rect x="93" y="136" width="2.4" height="18"/><rect x="98.8" y="136" width="2.4" height="18"/><rect x="104.6" y="136" width="2.4" height="18"/><rect x="93" y="150" width="14" height="5" rx="2"/>' +
        '<path d="M286 198v-58q10 4 9 26l-3 4v28z"/><rect x="316" y="150" width="22" height="48" rx="3"/>';
    // The orange look: the hero shows the meal's own photo (data-fp-photo); without one, or when it
    // fails, the kit's photo for the scene (HavocUI.paintScenes, data-scene); the drawn table last.
    function drawnTable(el) {
        try {
            const svg = window.HavocUI && window.HavocUI.scene
                ? window.HavocUI.scene({ prop: 'mat', tone: 'amber', seed: 31 })
                : (window.FL_SCENE ? window.FL_SCENE({ prop: 'mat', tone: 'amber', seed: 31 }) : '');
            el.innerHTML = svg.replace(/(<g fill="#060606"[^>]*>)[\s\S]*?(<\/g>)/, '$1' + PLATE + '$2');
        } catch (error) {
            console.warn('Food plan scene not drawn:', error);
        }
    }
    function scenePhoto(el) {
        const kit = window.HavocUI;
        if (!kit || !kit.paintScenes || !el.parentNode) { drawnTable(el); return; }
        el.setAttribute('data-scene', 'mat');
        kit.paintScenes(el.parentNode);
        if (!el.firstChild) drawnTable(el);
    }
    function paintHero() {
        document.querySelectorAll('.fp-hero-media').forEach((el) => {
            if (el.firstChild) return;
            const url = el.getAttribute('data-fp-photo');
            if (!url) { scenePhoto(el); return; }
            const img = document.createElement('img');
            img.className = 'k-pc-img';
            img.alt = '';
            img.decoding = 'async';
            img.addEventListener('error', () => { img.remove(); el.classList.remove('has-photo'); scenePhoto(el); }, { once: true });
            img.src = url;
            el.appendChild(img);
            el.classList.add('has-photo');
        });
        watchHeroTitle();
    }
    // The small title in the top bar shows once the hero's word has scrolled away.
    let heroWatch = null;
    function watchHeroTitle() {
        const small = document.querySelector('.fp-ktop .k-top-title');
        const big = $('fpH');
        if (heroWatch) heroWatch.disconnect();
        heroWatch = null;
        if (!small || !big || !('IntersectionObserver' in window)) return;
        const bar = small.closest('.k-top');
        // The bar's own bottom edge is the line (havoc-ui.js) for the small title.
        // The bar's clear/solid switch is havoc-ui.js's own.
        const kit = window.HavocUI || {};
        const margin = kit.barClear ? kit.barClear(bar) : '-64px 0px 0px 0px';
        heroWatch = new IntersectionObserver((entries) => {
            const entry = entries[entries.length - 1];
            const under = kit.isUnderBar ? kit.isUnderBar(entry) : !entry.isIntersecting;
            small.classList.toggle('is-on', under && !entry.isIntersecting);
        }, { rootMargin: margin, threshold: [0, 1] });
        heroWatch.observe(big);
    }

    // The hero's photo: the meal's own, else another meal's from the same day, so a meal without a
    // photo never falls back to the gym scene while the day has food photos.
    function dayPhoto(day, recipe) {
        const own = recipe ? E().photo(recipe, 786, 600) : '';
        if (own) return own;
        return day.meals
            .map((x) => (x.id ? x.recipe || E().recipe(x.id) : null))
            .map((r) => (r ? E().photo(r, 786, 600) : ''))
            .find(Boolean) || '';
    }

    // kicker, title and line are HTML already escaped by the caller.
    // photo: the meal's photo address (E().photo), or none for the scene photo.
    function hero({ kicker, title, line, actions, dim, fine, photo }) {
        return '<section class="k-hero fp-hero' + (dim ? ' is-dim' : '') + '" aria-labelledby="fpH">' +
            '<div class="k-hero-media fp-hero-media" aria-hidden="true"' + (photo ? ' data-fp-photo="' + escapeHtml(photo) + '"' : '') + '></div><div class="k-hero-body">' +
            (kicker ? '<p class="k-kicker">' + kicker + '</p>' : '') +
            '<h1 class="k-hero-title is-long" id="fpH">' + (title === escapeHtml(t('Food plan')) ? '' : '<span class="hide">' + escapeHtml(t('Food plan')) + ': </span>') + title + '</h1>' +
            (line ? '<p class="k-hero-line">' + line + '</p>' : '') +
            (actions ? '<div class="fp-hero-acts">' + actions + '</div>' : '') +
            (fine ? '<p class="k-small fp-hero-fine">' + fine + '</p>' : '') + '</div></section>';
    }
    // icon: a HAVOC icon name, or 'ph-...' for a Phosphor icon (the cooking pot, as on the recipe sheet).
    const ctaIcon = (icon) => (icon.startsWith('ph-') ? '<i class="ph ' + icon + '" aria-hidden="true"></i> ' : ic(icon));
    const cta = (attrs, label, icon) => '<button type="button" class="k-cta" ' + attrs + '>' + (icon ? ctaIcon(icon) : '') + escapeHtml(t(label)) + '</button>';
    const ctaLink = (href, label) => '<a class="k-cta" href="' + href + '">' + escapeHtml(t(label)) + '</a>';
    const ghost = (attrs, label) => '<button type="button" class="k-ghost fp-ghost-btn" ' + attrs + '>' + escapeHtml(t(label)) + '</button>';
    const ghostLink = (href, label) => '<a class="k-ghost" href="' + href + '">' + escapeHtml(t(label)) + '</a>';
    const targetsLine = (kcal, p) => say('{kcal} kcal and {p} g protein a day', { kcal: nf(kcal), p: nf(p) });

    // What a plan gives, under the start hero.
    const GIVES = [
        ['forkKnife', 'Real recipes', 'Breakfast, lunch, dinner and a snack, every day'],
        ['swap', 'Swap any meal', 'Every option sized to the same calories'],
        ['storefront', 'A shopping list', 'Added up by aisle, ticks as you shop'],
        ['clock', 'Cook mode', 'One step at a time, timers built in']
    ];
    function givesList() {
        return '<section class="k-section fp-gives" aria-labelledby="fpGivesH"><div class="k-section-head"><h2 id="fpGivesH">' + escapeHtml(t('What you get')) + '</h2></div><ul class="k-list">' +
            GIVES.map(([icon, title, text]) => '<li><div class="k-row"><span class="k-row-icon">' + ic(icon) + '</span><span class="k-row-text"><b>' + escapeHtml(t(title)) + '</b><span>' + escapeHtml(t(text)) + '</span></span></div></li>').join('') +
            '</ul></section>';
    }

    // ---- drawing: which state ----------------------------------------------
    function showState(html) {
        $('fpPlan').hidden = true;
        $('fpState').innerHTML = html;
        paintHero();
    }
    function render() {
        const sub = $('fpSub');
        const answersBtn = $('fpAnswers');
        answersBtn.hidden = true;
        sub.innerHTML = '';

        if (!S.row && !S.serverDone) {
            showState(skeleton());
            return;
        }
        if (S.loadError && !S.row) {
            showState(hero({ kicker: escapeHtml(t('Food plan')), title: escapeHtml(t('Not loaded')), dim: true,
                line: escapeHtml(fill('Your food plan could not load. Check your connection.')),
                actions: cta('data-fp="reload"', 'Try again') }));
            return;
        }

        const old = S.row && !S.answers;
        // No plan and no Premium, or an old plan without it: nothing needs the recipes.
        if (!S.row && !isPremium()) {
            showState(hero({ kicker: escapeHtml(t('Part of Premium')), title: escapeHtml(t('Food plan')),
                line: escapeHtml(t('A week of real recipes sized to your calories and protein, with a shopping list and cook mode.')),
                actions: ctaLink('/html/upgrade.html', 'See Premium') + ghostLink('/html/calculators.html', 'Work out your calories for free') }));
            return;
        }
        if (old && !isPremium()) {
            const summary = legacySummary();
            showState(hero({ kicker: summary ? targetsLine(summary.kcal, summary.p) : escapeHtml(t('Food plan')), title: escapeHtml(t('Food plan')),
                line: escapeHtml(t('Real recipes, swaps and a shopping list are part of Premium.')),
                actions: ctaLink('/html/upgrade.html', 'See Premium') + ghost('data-fp="legacy-pdf"', 'Download PDF') }));
            return;
        }

        if (S.engine !== 'ready') {
            showState(S.engine === 'failed'
                ? hero({ kicker: escapeHtml(t('Food plan')), title: escapeHtml(t('Not loaded')), dim: true,
                    line: escapeHtml(t('The recipes could not load. Check your connection.')), actions: cta('data-fp="retry"', 'Try again') })
                : skeleton());
            return;
        }
        if (!S.row) {
            const draft = hasDraft();
            showState(hero({ kicker: escapeHtml(t('Your week of meals, sized to you')), title: escapeHtml(t('Food plan')),
                line: escapeHtml(t('A few quick questions about how you eat, then a week of recipes sized to your calories and protein.')),
                actions: cta('data-fp="questions-new"', draft ? 'Carry on' : 'Build my food plan') }) + givesList());
            return;
        }
        if (old) {
            const summary = legacySummary();
            showState(hero({ kicker: summary ? targetsLine(summary.kcal, summary.p) : escapeHtml(t('Food plan')), title: escapeHtml(t('Real recipes')),
                line: escapeHtml(t('Your food plan has real recipes now')) + '. ' + escapeHtml(t('Answer a few questions about allergies, diet and cooking time. Your goal and body numbers are filled in.')),
                actions: cta('data-fp="questions-finish"', 'Answer the questions') }) + givesList());
            return;
        }

        if (!S.targets) S.targets = targetsFor(S.row);
        if (!S.week) rebuild();
        if (!S.week) {
            showState(hero({ kicker: escapeHtml(t('Food plan')), title: escapeHtml(t('Not loaded')), dim: true,
                line: escapeHtml(t('The recipes could not load. Check your connection.')), actions: cta('data-fp="retry"', 'Try again') }));
            return;
        }
        answersBtn.hidden = false;
        sub.innerHTML = targetsLine(S.targets.kcal, S.targets.protein);
        if (weekBlocked()) {
            showState(blockedCard());
            return;
        }
        $('fpState').innerHTML = '';
        $('fpPlan').hidden = false;
        drawTop();
        setView(S.view, true);
    }

    function legacySummary() {
        try {
            const plan = window.rowToFoodPlan ? window.rowToFoodPlan(S.row) : null;
            const summary = plan && window.getFoodPlanSummary ? window.getFoodPlanSummary(plan) : null;
            if (summary) return { kcal: summary.dailyTarget, p: summary.averageMacros ? summary.averageMacros.protein : S.row.protein_target_g };
        } catch (error) {
            console.warn('Old food plan summary failed:', error);
        }
        return S.row ? { kcal: S.row.daily_target_calories, p: S.row.protein_target_g } : null;
    }

    // A still outline of the plan while it loads (the kit's beam runs over it).
    function skeleton() {
        let rows = '';
        for (let i = 0; i < 4; i++) {
            rows += '<div class="k-skel-row"><span class="k-skel k-skel-disc"></span><span class="k-skel-text"><span class="k-skel k-skel-line" style="width:30%"></span>' +
                '<span class="k-skel k-skel-line" style="width:' + (62 + i * 7) + '%"></span></span></div>';
        }
        return '<section class="fp-skel-wrap" aria-busy="true" aria-label="' + escapeHtml(t('Loading your food plan')) + '"><h1 class="hide">' + escapeHtml(t('Food plan')) + '</h1><div class="fp-skel-hero">' +
            '<span class="k-skel" style="height:18px;width:55%"></span><span class="k-skel k-skel-title" style="margin-top:10px;height:72px;width:60%"></span>' +
            '<span class="k-skel k-skel-line" style="width:80%;margin-top:14px"></span><span class="k-skel" style="height:56px;margin-top:20px;border-radius:12px"></span></div>' +
            '<div class="k-section"><span class="k-skel" style="height:52px;border-radius:999px"></span><div style="margin-top:20px">' + rows + '</div></div></section>';
    }

    // Today's next meal, or the day done.
    function heroToday() {
        const tIdx = todayIndex();
        const day = S.week.days[tIdx];
        const kicker = targetsLine(S.targets.kcal, S.targets.protein);
        if (day.before) {
            return hero({ kicker, title: escapeHtml(t('Food plan')), line: dayLine(day), photo: dayPhoto(day, null) });
        }
        const eaten = eatenOn(day.date);
        const m = day.meals.find((x) => x.id && !eaten.includes(x.slot));
        if (!m) {
            const meals = day.meals.filter((x) => x.id);
            const actions = tIdx < 6
                ? cta('data-fp-wkday="' + (tIdx + 1) + '"', 'See tomorrow')
                : (lapsed() ? '' : cta('data-fp="pick"', nextPickLabel()));
            return hero({ kicker, title: escapeHtml(t(meals.length ? 'Done' : 'Food plan')), line: dayLine(day), actions, photo: dayPhoto(day, null) });
        }
        const recipe = m.recipe || E().recipe(m.id);
        const time = m.leftover
            ? say('Left over from {weekday}', { weekday: weekdayName(S.week.days[m.leftover.from].date) })
            : say('{n} min', { n: nf(m.minutes ? m.minutes.total : recipe.total) });
        const line = '<span data-no-translate>' + escapeHtml(recipeName(m.id)) + '</span><br><span class="muted">' +
            nf(m.kcal) + ' ' + escapeHtml(t('kcal')) + ', ' + say('{n} g protein', { n: nf(m.p) }) + ', ' + time + '</span>';
        return hero({ kicker, title: escapeHtml(slotName(m.slot)), line, photo: dayPhoto(day, recipe),
            actions: cta('data-fp-cook="' + tIdx + ':' + m.slot + '"', m.leftover ? 'Heat it up' : 'Start cooking', 'ph-cooking-pot') +
                ghost('data-fp-open="' + tIdx + ':' + m.slot + '"', 'See the recipe') });
    }

    // Today so far: protein first, in amber.
    function todayMeter() {
        const tIdx = todayIndex();
        const day = S.week.days[tIdx];
        if (day.before) return '';
        const eaten = eatenOn(day.date);
        const done = day.meals.filter((m) => m.id && eaten.includes(m.slot));
        const p = Math.round(done.reduce((n, m) => n + (m.p || 0), 0));
        const kcal = Math.round(done.reduce((n, m) => n + (m.kcal || 0), 0));
        const line = dayLine(day);
        // Two metric tiles (the kit's k-metric + k-ring): protein first, then kcal.
        const tile = (cls, icon, value, target, text, label) => {
            const share = Math.min(1, value / Math.max(1, Number(target) || 1));
            const aria = label
                ? ' role="progressbar" aria-label="' + escapeHtml(label) + '" aria-valuemin="0" aria-valuemax="' + Math.round(Number(target) || 0) + '" aria-valuenow="' + value + '"'
                : '';
            return '<div class="k-metric fp-metric ' + cls + '"' + aria + '><span class="k-bubble" aria-hidden="true">' + ic(icon) + '</span>' +
                '<span class="k-ring" aria-hidden="true"><svg viewBox="0 0 54 54"><circle class="k-ring-track" cx="27" cy="27" r="25"/>' +
                '<circle class="k-ring-fill" cx="27" cy="27" r="25" pathLength="100" stroke-dasharray="' + Math.round(share * 100) + ' 100"' + (share ? '' : ' opacity="0"') + '/></svg>' +
                '<span class="k-ring-pct">' + escapeHtml(pctText(share)) + '</span></span><p class="fp-metric-t">' + text + '</p></div>';
        };
        return '<section class="fp-meter" aria-label="' + escapeHtml(t('Today so far')) + '"><div class="k-metrics">' +
            tile('is-p', 'target', p, S.targets.protein, say('{n} of {m} g protein', { m: nf(S.targets.protein) }, { n: '<b class="fp-num">' + nf(p) + '</b>' }), t('Protein eaten today')) +
            tile('is-k', 'forkKnife', kcal, S.targets.kcal, say('{n} of {m} kcal', { m: nf(S.targets.kcal) }, { n: '<b class="fp-num">' + nf(kcal) + '</b>' })) +
            '</div>' + (line ? '<p class="k-small fp-meter-line">' + line + '</p>' : '') + '</section>';
    }
    const pctText = (share) => new Intl.NumberFormat(language(), { style: 'percent', maximumFractionDigits: 0 }).format(share);

    // Above the tabs: the hero, then Premium has ended or the targets have drifted, then today so far.
    function drawTop() {
        let html = heroToday();
        if (lapsed()) {
            html += '<div class="fp-top"><div class="k-banner is-info" role="note">' + ic('info') + '<span>' +
                escapeHtml(t('Premium has ended. Your meals keep coming; swapping, picking and changing answers need Premium.')) +
                ' <a class="k-link" href="/html/upgrade.html">' + escapeHtml(t('See Premium')) + '</a></span></div></div>';
        } else {
            const drift = driftNow();
            if (drift) {
                const text = drift.weight && drift.days ? 'Your weight and training days changed since this plan was made. Update your targets?'
                    : drift.weight ? 'Your weight changed since this plan was made. Update your targets?'
                        : 'Your training days changed since this plan was made. Update your targets?';
                html += '<div class="fp-top"><div class="k-surface fp-drift"><p>' + escapeHtml(t(text)) + '</p><div class="k-btn-row">' +
                    '<button type="button" class="k-btn" data-fp="drift-later">' + escapeHtml(t('Not now')) + '</button>' +
                    '<button type="button" class="k-btn is-primary" data-fp="drift-update">' + escapeHtml(t('Update')) + '</button></div></div></div>';
            }
        }
        html += todayMeter();
        $('fpTop').innerHTML = html;
        paintHero();
    }

    // ---- targets drift -----------------------------------------------------
    function profileKg() {
        const p = S.profile;
        const w = p && Number(p.weight);
        if (!w) return null;
        return p.weight_unit === 'lbs' ? w / 2.20462 : w;
    }
    function driftNow() {
        if (!S.row || !S.profile) return null;
        const kg = profileKg();
        const weight = kg !== null && Math.abs(kg - Number(S.row.weight_kg)) >= 1;
        const wDays = S.workout && Number(S.workout.days) ? Math.min(6, Number(S.workout.days)) : null;
        const days = wDays !== null && wDays !== Math.min(6, Number(S.row.days));
        if (!weight && !days) return null;
        const at = { kg: kg === null ? null : Math.round(kg * 10) / 10, days: wDays };
        const dismissed = readJson(DRIFT_KEY);
        if (dismissed && dismissed.uid === S.uid && JSON.stringify(dismissed.at) === JSON.stringify(at)) return null;
        return { weight, days, at };
    }

    async function updateTargets() {
        const drift = driftNow();
        if (!drift || !isPremium()) return;
        const row = S.row;
        const kg = drift.weight ? drift.at.kg : Number(row.weight_kg);
        const days = drift.days ? drift.at.days : Number(row.days);
        const targets = E().targets({ age: Number(row.age), heightCm: Number(row.height_cm), weightKg: kg, gender: row.gender, goal: row.goal, days });
        const start = thisMonday();
        const columns = {
            weight_kg: kg, days,
            maintenance_calories: Math.round(Number(targets.maintenance) || 0),
            daily_target_calories: Math.round(targets.kcal),
            weekly_target_calories: Math.round(targets.kcal) * 7,
            protein_target_g: Math.round(targets.protein)
        };
        const before = { row: S.row, weeks: S.weeks, targets: S.targets };
        const weeks = { ...S.weeks };
        const built = E().week({
            uid: S.uid, answers: S.answers, targets, start,
            record: weeks[start] ? clearFrom(weeks[start], todayIndex()) : null,
            last: weeks[addDays(start, -7)] || null, today: todayIso(), createdOn: createdOn()
        });
        weeks[start] = built.record;
        const payload = S.local ? columns : { ...columns, weeks };
        const { error } = await db().from('food_plans').update(payload).eq('user_id', S.uid);
        if (error) {
            S.row = before.row;
            failToast();
            return;
        }
        S.row = { ...row, ...columns, ...(S.local ? {} : { weeks }) };
        S.weeks = weeks;
        S.targets = { ...targets, kcal: columns.daily_target_calories, protein: columns.protein_target_g };
        if (S.local) keepLocal(S.answers, weeks, columns);
        rememberFoodPlan(S.row);
        rebuild();
        render();
        toast(fill('Targets updated: {kcal} kcal and {p} g protein a day.', { kcal: nf(S.targets.kcal), p: nf(S.targets.protein) }));
    }

    // ---- tabs --------------------------------------------------------------
    function rememberView() {
        writeJson(VIEW_KEY, { uid: S.uid, view: S.view });
    }
    function setView(view, keepScroll) {
        S.view = ['day', 'week', 'shop'].includes(view) ? view : 'day';
        document.querySelectorAll('.fp-tabs [data-view]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === S.view)));
        $('fpDay').hidden = S.view !== 'day';
        $('fpWeek').hidden = S.view !== 'week';
        $('fpShop').hidden = S.view !== 'shop';
        if (S.view === 'day') drawDay();
        if (S.view === 'week') drawWeek();
        if (S.view === 'shop') drawShop();
        if (!keepScroll) scrollToTabs();
    }
    // After a tab switch the tabs sit near the top of the screen, so the list starts in view.
    const TABS_GAP = 12;
    function scrollToTabs() {
        const tabs = document.querySelector('#fp .fp-tabs');
        if (!tabs) {
            window.scrollTo(0, 0);
            return;
        }
        const y = Math.max(0, tabs.getBoundingClientRect().top + window.scrollY - TABS_GAP);
        window.scrollTo(0, y);
    }
    function redraw() {
        if (!S.week || $('fpPlan').hidden) {
            render();
            return;
        }
        drawTop();
        setView(S.view, true);
    }

    // ---- Day ---------------------------------------------------------------
    function drawDay() {
        const week = S.week;
        const tIdx = todayIndex();
        if (S.day < 0 || S.day > 6) S.day = tIdx;
        const day = week.days[S.day];

        const strip = '<div class="fp-strip" role="group" data-no-translate aria-label="' + escapeHtml(t('Pick a day')) + '">' + week.days.map((d, i) => {
            const isToday = i === tIdx;
            const label = isToday ? t('Today') : weekdayShort(d.date);
            return '<button type="button" data-fp-day="' + i + '" class="' + (i === S.day ? 'is-on' : '') + (isToday ? ' is-today' : '') + '"' +
                ' aria-pressed="' + (i === S.day) + '"' + (isToday ? ' aria-current="date"' : '') +
                ' aria-label="' + escapeHtml(fullDate(d.date) + ', ' + nf(d.kcal) + ' ' + t('kcal')) + '">' +
                '<span class="fp-strip-d">' + escapeHtml(label) + '</span>' +
                '<span class="fp-strip-n">' + escapeHtml(fmt(d.date, { day: 'numeric' }).replace(/\.$/, '')) + '</span>' +
                '</button>';
        }).join('') + '</div>';

        let html = strip + notesCard() + menuCard(day);
        html += gapCard(day);
        // From Friday the Day tab offers next week too.
        if (todayIndex() >= 4 && !lapsed()) html += nextCard();
        html += pdfFoot();
        $('fpDay').innerHTML = html;
    }

    function pdfFoot() {
        return '<div class="fp-foot"><button type="button" class="k-btn is-block fp-pdf" data-fp="pdf">' + ic('download') + escapeHtml(t('Download the week as a PDF')) + '</button>' +
            '<p class="k-small">' + escapeHtml(t('Recipes adapted from UniTools, CC BY-SA 4.0, and our own. Calories and macros from USDA FoodData Central.')) +
            ' <a class="k-link" href="/html/credits.html#photos">' + escapeHtml(t('Photo credits')) + '</a></p></div>';
    }

    // The notes the engine has about these answers: too few recipes, short on protein.
    // The first note shows; the rest fold away so the meals stay high on the screen.
    function notesCard() {
        const notes = ((S.week && S.week.notes) || []).filter((n) => ['repeats', 'thin', 'none', 'protein'].includes(n.kind));
        if (!notes.length || weekBlocked()) return '';
        // One answer behind every short slot is said once, after them all.
        const causes = notes.filter((n) => n.cause && n.kind !== 'protein').map((n) => n.cause.kind + ':' + n.cause.value);
        const shared = causes.length > 1 && causes.every((c) => c === causes[0]) && causes.length === notes.filter((n) => n.kind !== 'protein').length;
        const first = '<p>' + noteText(notes[0], !shared) + '</p>' +
            (shared ? '<p>' + say('Most are left out by: {cause}.', { cause: causeLabel(notes.find((n) => n.cause).cause) }) + '</p>' : '');
        const rest = notes.slice(1).map((n) => '<p>' + noteText(n, !shared) + '</p>').join('');
        return '<div class="k-banner is-info fp-notes" role="note" aria-label="' + escapeHtml(t('About your answers')) + '">' + ic('info') + '<div>' + first +
            (rest ? '<details class="fp-notes-more"><summary>' + say('Show {n} more', { n: notes.length - 1 }) + '</summary>' + rest + '</details>' : '') +
            (isPremium() ? '<button type="button" class="k-link fp-linkbtn" data-fp="questions-edit">' + escapeHtml(t('Change answers')) + '</button>' : '') + '</div></div>';
    }

    // No lunch or dinner fits the answers at all (answers made before a data release).
    function weekBlocked() {
        const week = S.week;
        if (!week) return false;
        if (week.status === 'blocked') return true;
        return !week.days.some((d) => d.meals.some((m) => m.id && (m.slot === 'lunch' || m.slot === 'dinner')));
    }

    function causeLabel(cause) {
        const labels = E().labels;
        const table = { diet: labels.diet, allergy: labels.allergy, avoid: labels.avoid, time: labels.time }[cause.kind] || {};
        return t(table[cause.value] || String(cause.value));
    }
    function noteText(note, withCause) {
        let html = '';
        const slot = note.slot ? slotLower(note.slot) : '';
        if (note.kind === 'repeats') html = say('Only {n} {slot} recipes fit your answers, so they repeat during the week.', { n: note.count, slot });
        else if (note.kind === 'thin' && note.count === 1) html = say("Only 1 {slot} recipe fits your answers, so you'll see it most days.", { slot });
        else if (note.kind === 'thin') html = say("Only {n} {slot} recipes fit your answers. You'll see the same ones most days.", { n: note.count, slot });
        else if (note.kind === 'none' && (note.slot === 'lunch' || note.slot === 'dinner')) html = say("No lunch or dinner fits your answers yet, so we can't build a week.");
        else if (note.kind === 'none') html = say('No {slot} fits your answers yet, so your plan leaves it out and shares its calories over the other meals.', { slot });
        else if (note.kind === 'protein') html = say('With these answers most days land about {n} g under your protein target.', { n: note.short });
        if (withCause !== false && note.cause && note.kind !== 'protein') html += ' ' + say('Most are left out by: {cause}.', { cause: causeLabel(note.cause) });
        return html;
    }

    // In place of the plan when nothing can be built: what blocks it and the way out.
    function blockedCard() {
        const main = ((S.week && S.week.notes) || []).find((n) => n.kind === 'none' && (n.slot === 'lunch' || n.slot === 'dinner'));
        let text = say("No lunch or dinner fits your answers yet, so we can't build a week.");
        if (main && main.cause) text += ' ' + say('Most are left out by: {cause}.', { cause: causeLabel(main.cause) });
        return hero({ kicker: targetsLine(S.targets.kcal, S.targets.protein), title: escapeHtml(t('No week yet')), line: text, dim: true,
            actions: isPremium() ? cta('data-fp="questions-edit"', 'Change answers') : ctaLink('/html/upgrade.html', 'See Premium') });
    }

    function dayHit(day) {
        if (typeof day.hit === 'boolean') return day.hit;
        return day.kcal >= day.target.kcal * 0.97 && day.p >= day.target.p;
    }
    const eatenOn = (date) => S.logs[date] || [];

    // The day: its date and cooking time, the four numbers (protein first, in amber), the meals.
    function menuCard(day) {
        const tIdx = todayIndex();
        const meals = day.meals.filter((m) => m.slot);
        const pOk = day.p >= day.target.p;
        const stats = '<dl class="hf-stats">' +
            '<div class="is-p"><dt>' + escapeHtml(t('protein')) +
            (pOk ? ' <span class="hf-ok" role="img" aria-label="' + escapeHtml(t('on target')) + '">' + ic('check', 'ic-sm') + '</span>' : '') + '</dt><dd>' + say('{n} g', { n: nf(day.p) }) + '</dd></div>' +
            '<div><dt>' + escapeHtml(t('kcal')) + '</dt><dd>' + nf(day.kcal) + '</dd></div>' +
            '<div><dt>' + escapeHtml(t('carbs')) + '</dt><dd>' + say('{n} g', { n: nf(day.c) }) + '</dd></div>' +
            '<div><dt>' + escapeHtml(t('fat')) + '</dt><dd>' + say('{n} g', { n: nf(day.f) }) + '</dd></div></dl>';
        const cook = day.cookMin && !day.before ? '<span class="k-aside">' + say('About {n} min of cooking', { n: nf(day.cookMin) }) + '</span>' : '';
        // Today's line sits in the meter above the tabs; other days say it here.
        const line = S.day === tIdx ? '' : dayLine(day);
        return '<section class="k-section hf-day" aria-labelledby="fpDayH"><div class="k-section-head"><h2 id="fpDayH" data-no-translate>' +
            escapeHtml(cap(weekdayName(day.date))) + ' ' + escapeHtml(dayMonth(day.date)) + '</h2>' + cook + '</div>' + stats +
            (line ? '<p class="k-small hf-dayline">' + line + '</p>' : '') +
            '<ul class="k-list hf-meals">' + meals.map((m) => mealRow(day, m)).join('') + '</ul></section>';
    }

    // One sentence about the day: what is left to eat, or how it went. onlyNews
    // (the violet look) leaves out the lines that only repeat the numbers above them.
    function dayLine(day, onlyNews) {
        const tIdx = todayIndex();
        const meals = day.meals.filter((m) => m.id);
        const n = meals.length;
        if (day.before) return say('Your plan starts on {weekday}.', { weekday: weekdayName(createdOn()) });
        if (!n) return say('Nothing fits your answers for this day yet.');
        const eaten = eatenOn(day.date);
        if (day.index < tIdx) {
            const count = meals.filter((m) => eaten.includes(m.slot)).length;
            return say('{eaten} of {n} meals eaten on {weekday}.', { eaten: count, n, weekday: weekdayName(day.date) });
        }
        if (day.index > tIdx) return onlyNews ? '' : say('These {n} meals add up to {kcal} kcal and {p} g protein.', { n, kcal: nf(day.kcal), p: nf(day.p) });
        const left = meals.filter((m) => !eaten.includes(m.slot));
        const hit = dayHit(day);
        if (!left.length) {
            return hit ? say('All {n} meals eaten. Both targets hit.', { n })
                : say('All {n} meals eaten: {kcal} kcal and {p} g protein.', { n, kcal: nf(day.kcal), p: nf(day.p) });
        }
        const words = listOf(left.map((m) => slotLower(m.slot)));
        if (onlyNews && hit) return '';
        return hit ? say('Eat your {meals} to hit both.', { meals: words })
            : say('Eat your {meals} to reach {kcal} kcal and {p} g protein.', { meals: words, kcal: nf(day.kcal), p: nf(day.p) });
    }

    // A meal: the eaten tick, the meal (opens the recipe), the swap.
    function mealRow(day, m) {
        const tIdx = todayIndex();
        if (!m.id) {
            return '<li class="hf-meal is-none"><span class="hf-tick-space" aria-hidden="true"></span><span class="hf-meal-open"><span class="hf-slot">' + escapeHtml(slotName(m.slot)) + '</span>' +
                '<b>' + say('No {slot} fits your answers yet.', { slot: slotLower(m.slot) }) + '</b></span></li>';
        }
        const recipe = m.recipe || E().recipe(m.id);
        const name = recipeName(m.id);
        const time = m.leftover
            ? '<i class="ph ph-repeat" aria-hidden="true"></i>' + say('Left over from {weekday}', { weekday: weekdayName(S.week.days[m.leftover.from].date) })
            : say('{n} min', { n: nf(m.minutes ? m.minutes.total : recipe.total) });
        const eaten = eatenOn(day.date).includes(m.slot);
        const canTick = !day.before && (day.index === tIdx || day.index === tIdx - 1);
        const past = day.index < tIdx - 1;
        const showSwap = !lapsed() && day.index >= tIdx && !eaten;
        let tick = '<span class="hf-tick-space" aria-hidden="true"></span>';
        if (canTick) {
            const label = eaten ? fill('{Slot} eaten. Tap to undo', { Slot: slotName(m.slot), slot: slotLower(m.slot) }) : fill('Mark {slot} as eaten', { slot: slotLower(m.slot), Slot: slotName(m.slot) });
            tick = '<button type="button" class="hf-tick' + (eaten ? ' is-on' : '') + '" data-fp-eat="' + day.index + ':' + m.slot + '" aria-pressed="' + eaten + '" aria-label="' + escapeHtml(label) + '"><span>' + TICK + '</span></button>';
        } else if (past && eaten && !day.before) {
            tick = '<span class="hf-tick is-on is-still" role="img" aria-label="' + escapeHtml(fill('{Slot} eaten', { Slot: slotName(m.slot), slot: slotLower(m.slot) })) + '"><span>' + TICK + '</span></span>';
        }
        const swap = showSwap ? '<button type="button" class="icon-btn hf-swapbtn" data-fp-swap="' + day.index + ':' + m.slot + '" aria-label="' + escapeHtml(fill('Swap {slot}', { slot: slotLower(m.slot), Slot: slotName(m.slot) })) + '">' + ic('swap') + '</button>' : '';
        const photo = E().photo(recipe, 420, 300);
        const shot = photo ? '<span class="hf-meal-photo" aria-hidden="true"><img src="' + escapeHtml(photo) + '" alt="" decoding="async" loading="lazy"></span>' : '';
        return '<li class="hf-meal' + (eaten ? ' is-eaten' : '') + (photo ? ' has-photo' : '') + '">' + shot + tick +
            '<button type="button" class="hf-meal-open" data-fp-open="' + day.index + ':' + m.slot + '" aria-label="' + escapeHtml(slotName(m.slot) + ': ' + name + ', ' + nf(m.kcal) + ' ' + t('kcal') + ', ' + fill('{n} g protein', { n: nf(m.p) })) + '">' +
            '<span class="hf-slot">' + escapeHtml(slotName(m.slot)) + '</span><b data-no-translate>' + escapeHtml(name) + '</b>' +
            '<span class="hf-mac"><em>' + say('{n} g protein', { n: nf(m.p) }) + '</em>, ' + nf(m.kcal) + ' ' + escapeHtml(t('kcal')) + ', ' + time + '</span></button>' +
            swap + '</li>';
    }

    // A short day: the one same-calorie swap that closes the most of the gap.
    function gapCard(day) {
        if (lapsed() || day.before || day.index < todayIndex() || !day.short) return '';
        const gap = E().closeGap(S.week, day.index, S.answers, eatenOn(day.date));
        if (!gap || !gap.candidate) return '';
        const c = gap.candidate;
        const short = day.short.p || Math.max(0, Math.round(day.target.p - day.p));
        const dayWord = day.index === todayIndex() ? t('Today') : weekdayName(day.date);
        const name = recipeName(c.id);
        return '<section class="k-surface is-lit hf-gap" aria-labelledby="fpGapH">' +
            '<div class="hf-gap-h"><h3 id="fpGapH">' + escapeHtml(t('Close the gap')) + '</h3><span class="hf-tag">' + say('{n} g short', { n: nf(short) }) + '</span></div>' +
            '<p class="k-small">' + say('{Day} ends at {p} of {target} g protein.', { Day: dayWord, p: nf(day.p), target: nf(day.target.p) }) + '</p>' +
            '<p class="hf-gap-swap">' + say('Swap {slot} for {name}', { slot: slotLower(gap.slot), Slot: slotName(gap.slot) }, { name: '<b data-no-translate>' + escapeHtml(name) + '</b>' }) +
            ' <span class="hf-up">' + say('+{n} g', { n: nf(c.dp) }) + '</span></p>' +
            '<button type="button" class="k-btn is-block" data-fp-gap="' + day.index + ':' + gap.slot + ':' + escapeHtml(c.id) + '">' + escapeHtml(t('Swap it')) + '</button></section>';
    }

    // ---- Week --------------------------------------------------------------
    // Every day as a row (its numbers, opens the day), its meals under it (each opens the recipe).
    function drawWeek() {
        const week = S.week;
        const tIdx = todayIndex();
        const avg = week.avg || E().dayTotals(week.days.map((d) => ({ kcal: d.kcal, p: d.p, c: d.c, f: d.f })));
        const hitDays = week.days.filter((d) => d.p >= d.target.p).length;
        const rows = week.days.map((d, i) => {
            const shortBy = d.short ? d.short.p : 0;
            const meals = d.meals.filter((m) => m.slot).map((m) => {
                if (!m.id) return '<li><span class="hf-wk-meal is-none"><span class="hf-slot">' + escapeHtml(slotName(m.slot)) + '</span><b>' + say('No {slot} fits your answers yet.', { slot: slotLower(m.slot) }) + '</b></span></li>';
                const name = recipeName(m.id);
                return '<li><button type="button" class="hf-wk-meal" data-fp-open="' + i + ':' + m.slot + '" aria-label="' + escapeHtml(weekdayName(d.date) + ', ' + slotLower(m.slot) + ': ' + name + ', ' + nf(m.kcal) + ' ' + t('kcal')) + '">' +
                    '<span class="hf-slot">' + escapeHtml(slotName(m.slot)) + '</span><b data-no-translate>' + escapeHtml(name) + '</b>' +
                    (m.leftover ? '<span class="hf-lo" role="img" aria-label="' + escapeHtml(t('Left over from dinner')) + '"><i class="ph ph-repeat" aria-hidden="true"></i></span>' : '') + '</button></li>';
            }).join('');
            return '<li class="hf-wk-item' + (i === tIdx ? ' is-today' : '') + '">' +
                '<button type="button" class="hf-wk-row" data-fp-wkday="' + i + '" aria-label="' + escapeHtml(fullDate(d.date) + ': ' + nf(d.kcal) + ' ' + t('kcal') + ', ' + fill('{n} g protein', { n: nf(d.p) })) + '">' +
                '<span class="hf-wk-day" data-no-translate><b>' + escapeHtml(weekdayShort(d.date)) + '</b><span>' + escapeHtml(fmt(d.date, { day: 'numeric' }).replace(/\.$/, '')) + '</span></span>' +
                '<span class="hf-wk-end"><b>' + nf(d.kcal) + ' ' + escapeHtml(t('kcal')) + '</b>' +
                (shortBy > 0 ? '<span class="is-warn">' + say('{n} g under', { n: nf(shortBy) }) + '</span>' : '<span class="is-you">' + say('{n} g protein', { n: nf(d.p) }) + '</span>') + '</span>' +
                ic('caretRight') + '</button><ul class="hf-wk-meals">' + meals + '</ul></li>';
        }).join('');
        const hitLine = hitDays >= 7 ? say('Every day hits your protein.') : say('{n} of 7 days hit your protein.', { n: hitDays });
        const leftovers = week.days.some((d) => d.meals.some((m) => m.leftover));
        $('fpWeek').innerHTML = notesCard() +
            '<section class="k-section hf-wk" aria-labelledby="fpWkH"><div class="k-section-head"><h2 id="fpWkH" data-no-translate>' + escapeHtml(rangeText(week.days[0].date, week.days[6].date)) + '</h2>' +
            '<span class="k-aside">' + hitLine + '</span></div>' +
            '<p class="hf-avg">' + escapeHtml(t('An average day')) + ' <b>' + nf(avg.kcal) + ' ' + escapeHtml(t('kcal')) + '</b>, <b class="k-you">' + say('{n} g protein', { n: nf(avg.p) }) + '</b></p>' +
            '<ul class="k-list">' + rows + '</ul>' +
            (leftovers ? '<p class="k-small hf-key"><i class="ph ph-repeat" aria-hidden="true"></i>' + escapeHtml(t('Left over from dinner')) + '</p>' : '') + '</section>' +
            (lapsed() ? '' : nextCard()) + pdfFoot();
    }

    // ---- Next week (pick your week) ----------------------------------------
    function nextState() {
        const start = nextMonday();
        if (!S.next || S.next.start !== start) S.next = { start, record: recordOf(start) ? JSON.parse(JSON.stringify(recordOf(start))) : emptyRecord() };
        return S.next;
    }
    function pickCounts(record) {
        const slots = slotsOf();
        let picked = 0;
        let open = 0;
        let surprise = 0;
        for (let d = 0; d < 7; d++) {
            slots.forEach((slot) => {
                const s = SLOTS.indexOf(slot);
                if (record.how[d][s] === '-') return;
                if (record.meals[d][s]) picked++; else open++;
                if (record.how[d][s] === 's') surprise++;
            });
        }
        return { picked, open, surprise, total: picked + open };
    }

    // The pick button's words: what is already picked for next week.
    function nextPickLabel() {
        const record = nextState().record;
        if (record.saved) return 'Change picks';
        return pickCounts(record).picked ? 'Keep picking' : 'Pick next week';
    }

    function nextCard() {
        const next = nextState();
        const record = next.record;
        const counts = pickCounts(record);
        const range = rangeText(next.start, addDays(next.start, 6));
        let foot;
        if (record.saved) {
            foot = '<p class="hf-next-state">' + ic('check') + escapeHtml(t('Next week is ready.')) + '</p>' +
                '<button type="button" class="k-btn is-block" data-fp="pick">' + escapeHtml(t('Change picks')) + '</button>';
        } else if (counts.picked) {
            foot = '<p class="hf-next-state">' + say('{n} of {m} picked', { n: counts.picked, m: counts.total }) + '</p>' +
                '<button type="button" class="k-btn is-block" data-fp="pick">' + escapeHtml(t('Keep picking')) + '</button>';
        } else {
            foot = '<button type="button" class="k-btn is-block" data-fp="pick">' + escapeHtml(t('Pick next week')) + '</button>';
        }
        return '<section class="k-section hf-next-wrap" aria-labelledby="fpNextH"><div class="k-surface hf-next"><h3 id="fpNextH">' + escapeHtml(t('Next week')) + '</h3>' +
            '<p class="k-small">' + say('{range}. Pick what you like from three options a meal. Anything you leave open is filled for you when the week starts.', { range }) + '</p>' +
            foot + '</div></section>';
    }

    // ---- Shopping list -----------------------------------------------------
    const AISLES = ['produce', 'meat-fish', 'dairy-eggs', 'bakery', 'frozen', 'pantry'];
    const RANGES = { week: [0, 1, 2, 3, 4, 5, 6], mw: [0, 1, 2], ts: [3, 4, 5, 6] };

    // This week's ticks, and next week's apart from them (the Next week chip).
    function shopStore() {
        const kept = readJson(SHOP_KEY);
        const fresh = { uid: S.uid, week: thisMonday(), ticked: [], next: { week: nextMonday(), ticked: [] } };
        if (!kept || kept.uid !== S.uid) return fresh;
        if (kept.week === thisMonday() && Array.isArray(kept.ticked)) fresh.ticked = kept.ticked;
        // Last week's "next" list is this week's now.
        else if (kept.next && kept.next.week === thisMonday() && Array.isArray(kept.next.ticked)) fresh.ticked = kept.next.ticked;
        if (kept.next && kept.next.week === nextMonday() && Array.isArray(kept.next.ticked)) fresh.next.ticked = kept.next.ticked;
        return fresh;
    }
    function shopTicks() {
        const store = shopStore();
        return S.shopRange === 'next' ? store.next.ticked : store.ticked;
    }
    function setShopTick(food, on) {
        const store = shopStore();
        const list = (S.shopRange === 'next' ? store.next.ticked : store.ticked).filter((f) => f !== food);
        if (on) list.push(food);
        if (S.shopRange === 'next') store.next.ticked = list; else store.ticked = list;
        writeJson(SHOP_KEY, store);
    }

    // Next week as the engine would fill it when it starts (not saved).
    function nextWeekBuilt() {
        const start = nextMonday();
        const stored = recordOf(start);
        if (!stored || !stored.meals.some((day) => day.some(Boolean))) return null;
        const ctx = engineContext(start, stored);
        const filled = E().fill(ctx, JSON.parse(JSON.stringify(stored)));
        return E().week({ uid: S.uid, answers: S.answers, targets: S.targets, start, record: filled, last: S.weeks[thisMonday()] || null, today: todayIso(), createdOn: createdOn() }).week;
    }

    function shoppingFor(range) {
        if (range === 'next') {
            const week = nextWeekBuilt();
            return week ? { list: E().shopping(week, { days: RANGES.week }), from: week.days[0].date, to: week.days[6].date } : null;
        }
        const days = RANGES[range] || RANGES.week;
        return { list: E().shopping(S.week, { days }), from: S.week.days[days[0]].date, to: S.week.days[days[days.length - 1]].date };
    }

    function amountHtml(amount) {
        if (!amount) return '';
        if (amount.taste) return '<span class="fp-amt is-taste">' + escapeHtml(t('To taste')) + '</span>';
        const unit = amount.u ? '\u00a0' + t(amount.u) : '';
        return '<span class="fp-amt">' + escapeHtml(String(amount.v) + unit) + (amount.sub ? '<small>' + escapeHtml(amount.sub) + '</small>' : '') + '</span>';
    }

    function forText(ids) {
        const names = ids.map(recipeName).filter(Boolean);
        if (names.length > 2) return fill('{a}, {b} and {n} more', { a: names[0], b: names[1], n: names.length - 2 });
        return listOf(names);
    }

    function drawShop() {
        const hasNext = Boolean(nextWeekBuilt());
        if (S.shopRange === 'next' && !hasNext) S.shopRange = 'week';
        const got = shoppingFor(S.shopRange);
        const list = got.list;
        const ticked = shopTicks();
        const items = [];
        list.aisles.forEach((a) => a.items.forEach((it) => items.push(it)));
        const done = items.filter((it) => ticked.includes(it.food)).length;
        const chips = [['week', 'Whole week'], ['mw', 'Mon to Wed'], ['ts', 'Thu to Sun']].concat(hasNext ? [['next', 'Next week']] : []).map(([key, label]) =>
            '<button type="button" class="hf-chip" data-fp-range="' + key + '" aria-pressed="' + (S.shopRange === key) + '">' + escapeHtml(t(label)) + '</button>').join('');
        const order = AISLES.concat(list.aisles.map((a) => a.key).filter((k) => !AISLES.includes(k) && k !== 'spices' && k !== 'none'));
        const cards = order.map((key) => {
            const aisle = list.aisles.find((a) => a.key === key);
            if (!aisle || !aisle.items.length) return key === 'pantry' && list.spices && list.spices.length ? spiceCard(list.spices) : '';
            const title = t((E().labels.aisle && E().labels.aisle[key]) || key);
            const rows = aisle.items.map((it) => {
                const on = ticked.includes(it.food);
                const forWhat = forText(it.recipes || []);
                return '<li><label class="hf-item' + (on ? ' is-on' : '') + '"><input type="checkbox" data-fp-shop="' + escapeHtml(it.food) + '"' + (on ? ' checked' : '') + '>' +
                    '<span class="hf-box" aria-hidden="true">' + TICK + '</span>' +
                    '<span class="k-row-text"><b data-no-translate>' + escapeHtml(it.name) + '</b>' + (forWhat ? '<span data-no-translate>' + escapeHtml(forWhat) + '</span>' : '') + '</span>' +
                    amountHtml(it.amount) + '</label></li>';
            }).join('');
            const spices = key === 'pantry' && list.spices && list.spices.length ? spiceBlock(list.spices) : '';
            const id = 'fpAisle-' + String(key).replace(/[^a-z0-9-]/gi, '');
            return '<section class="k-section hf-aisle" aria-labelledby="' + id + '"><div class="k-section-head"><h2 id="' + id + '">' + escapeHtml(title) + '</h2><span class="k-aside">' + nf(aisle.items.length) + '</span></div>' +
                '<ul class="k-list">' + rows + '</ul>' + spices + '</section>';
        }).join('');
        const all = items.length;
        const progress = all && done === all ? say('All in the basket.') : say('{n} of {m} in the basket', { n: done, m: all }, {});
        $('fpShop').innerHTML =
            '<section class="k-section hf-shop" aria-labelledby="fpShopH"><div class="hf-shop-top"><div><h2 id="fpShopH" data-no-translate>' + escapeHtml(rangeText(got.from, got.to)) + '</h2>' +
            '<p class="k-small">' + say('{n} meals, amounts for you', { n: list.meals }) + '</p></div>' +
            '<button type="button" class="icon-btn" data-fp="share" aria-label="' + escapeHtml(t('Share the list')) + '">' + ic('share') + '</button></div>' +
            '<div class="hf-chips" role="group" aria-label="' + escapeHtml(t('Shop for')) + '">' + chips + '</div>' +
            '<div class="hf-shop-prog"><p>' + progress + '</p><div class="hf-bar" aria-hidden="true"><i style="width:' + (all ? Math.round(done / all * 100) : 0) + '%"></i></div></div></section>' +
            (cards || '<p class="k-small hf-pad">' + escapeHtml(t('Nothing to buy for these days.')) + '</p>') +
            '<p class="k-small hf-pad hf-shop-foot">' + escapeHtml(t('Swap a meal and the list changes with it.')) + '</p>';
    }
    const spiceBlock = (spices) => '<p class="hf-spices"><b>' + escapeHtml(t('Spices to check you have')) + '</b><span data-no-translate>' + escapeHtml(spices.join(', ')) + '</span></p>';
    const spiceCard = (spices) => '<section class="k-section hf-aisle">' + spiceBlock(spices) + '</section>';

    async function shareList() {
        const got = shoppingFor(S.shopRange);
        const title = fill('Shopping list') + ', ' + rangeText(got.from, got.to);
        const lines = [title, ''];
        got.list.aisles.forEach((a) => {
            if (!a.items.length) return;
            lines.push(t((E().labels.aisle && E().labels.aisle[a.key]) || a.key));
            a.items.forEach((it) => {
                const amt = it.amount ? (it.amount.taste ? t('To taste') : String(it.amount.v) + (it.amount.u ? ' ' + t(it.amount.u) : '')) : '';
                lines.push('- ' + it.name + (amt ? ', ' + amt : ''));
            });
            lines.push('');
        });
        if (got.list.spices && got.list.spices.length) lines.push(t('Spices to check you have') + ': ' + got.list.spices.join(', '));
        const text = lines.join('\n').trim();
        if (navigator.share) {
            try {
                await navigator.share({ title, text });
                return;
            } catch (error) {
                if (error && error.name === 'AbortError') return;
            }
        }
        try {
            await navigator.clipboard.writeText(text);
            toast(fill('List copied.'));
            return;
        } catch (error) {
            // Older browsers, or no permission: the old way below.
        }
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px';
        document.body.appendChild(area);
        area.select();
        let copied = false;
        try {
            copied = document.execCommand('copy');
        } catch (error) {
            copied = false;
        }
        area.remove();
        toast(copied ? fill('List copied.') : fill('The list could not be copied.'), copied ? {} : { tone: 'error' });
    }

    // ---- sheets ------------------------------------------------------------
    let sheetReturn = null;
    function openSheet(id) {
        const sheet = $(id);
        const card = sheet.querySelector('.sheet-card');
        if (!document.querySelector('.sheet.is-open')) sheetReturn = document.activeElement;
        card._sheetDismiss = () => closeSheet(id);
        sheet.classList.add('is-open');
        card.scrollTop = 0;
        card.focus({ preventScroll: true });
    }
    function closeSheet(id) {
        const sheet = $(id);
        if (!sheet.classList.contains('is-open')) return;
        sheet.classList.remove('is-open');
        if (id === 'fpRecipe') S.recipe = null;
        if (id === 'fpSwap') S.swap = null;
        if (!document.querySelector('.sheet.is-open') && sheetReturn && sheetReturn.isConnected) {
            try { sheetReturn.focus({ preventScroll: true }); } catch (error) { /* gone */ }
        }
        // Picks are kept as they are made: the pick buttons' words (Keep picking, Change picks) follow.
        if (id === 'fpPick' && S.week) {
            redraw();
            refocus('[data-fp="pick"]');
        }
    }
    const openSheetId = () => {
        const open = document.querySelectorAll('.sheet.is-open');
        return open.length ? open[open.length - 1].id : null;
    };

    // ---- the recipe sheet --------------------------------------------------
    function readyTicks(day, slot) {
        const kept = readJson(READY_KEY);
        const ticks = kept && kept.uid === S.uid && kept.week === thisMonday() && kept.ticks ? kept.ticks : {};
        return ticks[day + ':' + slot] || [];
    }
    function setReadyTicks(day, slot, list) {
        const kept = readJson(READY_KEY);
        const ticks = kept && kept.uid === S.uid && kept.week === thisMonday() && kept.ticks ? kept.ticks : {};
        ticks[day + ':' + slot] = list;
        writeJson(READY_KEY, { uid: S.uid, week: thisMonday(), ticks });
    }

    const countryName = (code) => {
        if (!code) return '';
        try {
            return new Intl.DisplayNames([language()], { type: 'region' }).of(code) || code;
        } catch (error) {
            return code;
        }
    };

    const DIET_TAG = { vegetarian: 'Vegetarian', vegan: 'Vegan', pescatarian: 'Pescatarian', halal: 'Fits halal', kosher: 'Fits kosher' };
    // Allergen tags as the member's answers name them (shellfish and molluscs are one answer).
    function allergenWords(tags) {
        const labels = E().labels.allergy || {};
        const words = [];
        (tags || []).forEach((tag) => {
            const key = tag === 'crustaceans' || tag === 'molluscs' ? 'shellfish' : tag;
            const word = key === 'coconut' ? t('Coconut') : t(labels[key] || key);
            if (!words.includes(word)) words.push(word);
        });
        return words;
    }

    // Can this dinner make the next day's lunch too?
    function cook2State(day, m) {
        if (m.slot !== 'dinner' || !m.id) return null;
        if (m.cook2) return { on: true };
        const recipe = m.recipe || E().recipe(m.id);
        if (!recipe || !(recipe.keeps >= 1) || day.index >= 6) return null;
        const rec = recordOf(thisMonday());
        const how = rec && rec.how[day.index + 1] ? rec.how[day.index + 1][1] : null;
        if (how === 'p' || how === 'w') return null;
        return { on: false };
    }

    function openRecipe(day, slot) {
        S.recipe = { day, slot };
        drawRecipe();
        openSheet('fpRecipe');
    }

    function drawRecipe(keepScroll) {
        const { day: di, slot } = S.recipe;
        const day = S.week.days[di];
        const m = mealAt(di, slot);
        if (!m || !m.id) return;
        const recipe = m.recipe || E().recipe(m.id);
        const text = E().text(m.id) || {};
        const credit = E().credit(recipe) || {};
        const tIdx = todayIndex();
        const card = $('fpRecipe').querySelector('.sheet-card');
        const y = card.scrollTop;
        // The toggle changes the plan: not once Premium has ended, on a day gone by, or while cooking it.
        const cooking = window.BroteinFoodCook && window.BroteinFoodCook.isOpen();
        const cook2 = (!lapsed() && di >= tIdx && !cooking) ? cook2State(day, m) : (m.cook2 ? { on: true, still: true } : null);
        const batch = m.cook2 ? 2 : 1;
        const lines = E().lines(m, { batch });
        const ticks = readyTicks(di, slot);
        const ready = ticks.filter((i) => i < lines.length).length;

        // 1. The photo and its credit.
        const photo = credit.photo;
        let html = recipe.photo ? pic(recipe, 780, 390, 'fp-r-photo') : '';
        if (photo) {
            html += '<p class="fp-r-pcredit">' + say('Photo: {author}, {licence}', {}, {
                author: '<a href="' + escapeHtml(photo.page) + '" target="_blank" rel="noopener" data-no-translate>' + escapeHtml(photo.by) + '</a>',
                // Public domain photos have no licence page: plain text then.
                licence: photo.licUrl
                    ? '<a href="' + escapeHtml(photo.licUrl) + '" target="_blank" rel="noopener" data-no-translate>' + escapeHtml(photo.lic) + '</a>'
                    : '<span data-no-translate>' + escapeHtml(photo.lic) + '</span>'
            }) + '</p>';
        }
        // 2. The name and when.
        const meta = [cap(weekdayName(day.date)), slotName(slot)];
        if (!m.leftover) meta.push(fill('{n} min', { n: nf(m.minutes ? m.minutes.total : recipe.total) }));
        if (recipe.country) meta.push(countryName(recipe.country));
        if (m.leftover) meta.push(fill('Left over from {weekday}', { weekday: weekdayName(S.week.days[m.leftover.from].date) }));
        html += '<h2 class="fp-r-title" id="fpRecipeTitle" data-no-translate>' + escapeHtml(text.name || '') + '</h2>' +
            '<p class="fp-r-meta" data-no-translate>' + meta.map(escapeHtml).join('<span class="fp-dot">·</span>') + '</p>';
        if (text.summary) html += '<p class="fp-r-sum" data-no-translate>' + escapeHtml(keepUnits(text.summary)) + '</p>';
        // 3. Tags. "Sized for you" is said once: by the note under the numbers,
        // or by this tag when that note is about cooking with another meal.
        const diet = S.answers.diet;
        const cookNote = Boolean(m.leftover || (cook2 && cook2.on && di < 6));
        const tags = cookNote ? ['<span class="fp-tag is-accent"><i class="ph ph-scales" aria-hidden="true"></i>' + escapeHtml(t('Sized for you')) + '</span>'] : [];
        if (DIET_TAG[diet] && (recipe.fits || []).includes(diet)) tags.push('<span class="fp-tag">' + escapeHtml(t(DIET_TAG[diet])) + '</span>');
        if (tags.length) html += '<div class="fp-r-tags">' + tags.join('') + '</div>';
        // 4. The numbers, protein first.
        html += '<div class="fp-r-mac">' +
            '<div class="is-p"><b>' + say('{n} g', { n: nf(m.p) }) + '</b><span>' + escapeHtml(t('protein')) + '</span></div>' +
            '<div><b>' + nf(m.kcal) + '</b><span>' + escapeHtml(t('kcal')) + '</span></div>' +
            '<div class="is-s"><b>' + say('{n} g', { n: nf(m.c) }) + '</b><span>' + escapeHtml(t('carbs')) + '</span></div>' +
            '<div class="is-s"><b>' + say('{n} g', { n: nf(m.f) }) + '</b><span>' + escapeHtml(t('fat')) + '</span></div></div>';
        // 5. What it is sized to.
        let sized;
        if (m.leftover) sized = say('Cooked together with dinner on {weekday}. Already made? Just heat it up.', { weekday: weekdayName(S.week.days[m.leftover.from].date) });
        else if (cookNote) sized = say('Dinner on {weekday} and lunch on {next} in one pot.', { weekday: weekdayName(day.date), next: weekdayName(S.week.days[di + 1].date) });
        else sized = say('Sized for you: {portion}, to fit your {kcal} kcal {slot}.', { portion: E().portionWords(m.servings), kcal: nf(m.kcal), slot: slotLower(slot) });
        html += '<p class="fp-r-sized"><i class="ph ph-scales" aria-hidden="true"></i><span>' + sized + '</span></p>';
        // 6. Ingredients, with the counter and the 1 meal | 2 meals toggle.
        const toggle = cook2 && !cook2.still
            ? '<span class="fp-mseg" role="group" aria-label="' + escapeHtml(t('Cook for')) + '"><button type="button" data-fp-cook2="0" aria-pressed="' + !cook2.on + '">' + escapeHtml(t('1 meal')) + '</button>' +
              '<button type="button" data-fp-cook2="1" aria-pressed="' + cook2.on + '">' + escapeHtml(t('2 meals')) + '</button></span>'
            : '';
        html += '<div class="fp-r-h"><h3>' + escapeHtml(t('Ingredients')) + '</h3><span id="fpReady">' + say('{n} of {m} ready', { m: lines.length }, { n: '<b>' + ready + '</b>' }) + '</span></div>' +
            (toggle ? '<div class="fp-r-toggle">' + toggle + '</div>' : '');
        // 7. The checklist.
        html += '<ul class="fp-ings">' + lines.map((line, i) => {
            const on = ticks.includes(i);
            return '<li><button type="button" class="fp-ing' + (on ? ' is-on' : '') + (line.taste ? ' is-taste' : '') + '" data-fp-ing="' + i + '" aria-pressed="' + on + '">' +
                '<span class="fp-box is-round" aria-hidden="true">' + TICK + '</span>' +
                '<span class="fp-ing-n"><b data-no-translate>' + escapeHtml(line.name) + '</b>' + (line.note ? '<small data-no-translate>' + escapeHtml(keepUnits(line.note)) + '</small>' : '') + '</span>' +
                amountHtml(line.amount || (line.taste ? { taste: true } : null)) + '</button></li>';
        }).join('') + '</ul>';
        // 8. Buying notes, 9. allergens.
        const buy = E().buyNotes(recipe, S.answers) || [];
        if (buy.length) html += '<ul class="fp-r-notes">' + buy.map((note) => '<li><i class="ph ph-info" aria-hidden="true"></i><span>' + escapeHtml(t(note)) + '</span></li>').join('') + '</ul>';
        const allergens = allergenWords(recipe.allergens);
        if (allergens.length) {
            html += '<p class="fp-r-contains"><i class="ph ph-warning-circle" aria-hidden="true"></i><span>' +
                say('Contains: {allergens}. Check labels if an allergy is severe.', { allergens: listOf(allergens.map(lower)) }) + '</span></p>';
        }
        // 10. The method. A step gets the timer pill only when cook mode has a timer for it.
        const steps = E().steps(m) || [];
        html += '<div class="fp-r-h"><h3>' + escapeHtml(t('Method')) + '</h3><span>' + say('{n} steps', { n: steps.length }) + '</span></div>' +
            '<ol class="fp-steps">' + steps.map((step, i) => '<li><span class="fp-sn">' + (i + 1) + '</span><div><p data-no-translate>' + keepUnits(E().stepHtml(step.text, { mark: false })) + '</p>' +
                (step.timer && step.min ? '<span class="fp-tpill"><i class="ph ph-timer" aria-hidden="true"></i>' + escapeHtml(minutesLabel(step)) + '</span>' : '') + '</div></li>').join('') + '</ol>';
        if (text.warn) html += '<p class="fp-r-warn" data-no-translate>' + escapeHtml(keepUnits(text.warn)) + '</p>';
        // 11. Credits.
        html += '<div class="fp-r-credits">' + creditLines(recipe, text, credit) + '</div>';
        // 12. The foot: Swap and Start cooking (Back to cooking under cook mode).
        const canSwap = !lapsed() && di >= tIdx && !cooking && !eatenOn(day.date).includes(slot);
        html += '<div class="fp-sfoot">' +
            (canSwap ? '<button type="button" class="fp-round is-big" data-fp-swap="' + di + ':' + slot + '" aria-label="' + escapeHtml(t('Swap this meal')) + '"><i class="ph ph-swap" aria-hidden="true"></i></button>' : '') +
            (cooking
                ? '<button type="button" class="btn accent" data-fp-close><i class="ph ph-cooking-pot" aria-hidden="true"></i> ' + escapeHtml(t('Back to cooking')) + '</button>'
                : '<button type="button" class="btn accent" data-fp-cook="' + di + ':' + slot + '"><i class="ph ph-cooking-pot" aria-hidden="true"></i> ' + escapeHtml(t('Start cooking')) + '</button>') +
            '</div>';
        $('fpRecipeBody').innerHTML = html;
        if (keepScroll) card.scrollTop = y;
    }

    function minutesLabel(step) {
        if (step.max && step.max !== step.min) return fill('{a} to {b} min', { a: step.min, b: step.max });
        return fill('{n} min', { n: step.min });
    }

    function creditLines(recipe, text, credit) {
        const parts = [];
        if (recipe.src === 'unitools' || credit.unitools) {
            const changed = text.changed || credit.changed || '';
            parts.push('<p>' + say('Recipe adapted from {unitools}, {licence}.', {}, {
                unitools: '<a href="https://theunitools.com/en/data" target="_blank" rel="noopener" data-no-translate>UniTools</a>',
                licence: '<a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener" data-no-translate>CC BY-SA 4.0</a>'
            }) + (changed ? ' ' + escapeHtml(t('Changed by HAVOC:')) + ' <span data-no-translate>' + escapeHtml(keepUnits(changed)) + '</span>' : '') + '</p>');
        } else {
            parts.push('<p>' + escapeHtml(t('Recipe by HAVOC.')) + '</p>');
        }
        parts.push('<p>' + escapeHtml(t('Calories and macros worked out from USDA FoodData Central.')) + '</p>');
        if (language() !== 'en' && !text.fallback && text.checked === false) parts.push('<p>' + escapeHtml(t('Translated by HAVOC, not yet checked.')) + '</p>');
        return parts.join('');
    }

    // ---- the swap sheet ----------------------------------------------------
    function openSwap(day, slot) {
        S.swap = { day, slot, filter: 'all', more: false };
        drawSwap();
        openSheet('fpSwap');
    }

    function drawSwap() {
        const { day: di, slot, filter, more } = S.swap;
        const day = S.week.days[di];
        const now = mealAt(di, slot);
        if (!now) return;
        const nowRecipe = now.recipe || (now.id && E().recipe(now.id));
        const nowMin = now.minutes ? now.minutes.total : (nowRecipe ? nowRecipe.total : 0);
        const all = E().swaps(S.week, di, slot, S.answers) || [];
        let list = all;
        if (filter === 'protein') list = all.filter((c) => c.dp > 0);
        // Quicker: 30 minutes or less, or at least 10 minutes quicker than now.
        if (filter === 'quick') list = all.filter((c) => c.minutes && c.minutes.total <= Math.max(30, nowMin - 10));
        const shown = more ? list : list.slice(0, 5);
        const rows = shown.map((c) => {
            const minutes = c.minutes ? c.minutes.total : (c.recipe ? c.recipe.total : 0);
            const dp = Math.round(c.dp);
            const delta = dp > 0 ? '<span class="fp-delta is-up">' + say('+{n} g', { n: nf(dp) }) + '</span>'
                : '<span class="fp-delta">' + escapeHtml(dp < 0 ? '−' + fill('{n} g', { n: nf(-dp) }) : fill('{n} g', { n: 0 })) + '</span>';
            return '<li><button type="button" class="fp-sw-row" data-fp-to="' + escapeHtml(c.id) + '" aria-label="' + escapeHtml(fill('Swap to {name}', { name: recipeName(c.id) }) + ', ' + fill('{n} g protein', { n: nf(c.p) })) + '">' +
                pic(c.recipe || E().recipe(c.id), 128, 128, 'fp-pic-sq is-64') +
                '<span class="fp-meal-txt"><b class="is-clamp" data-no-translate>' + escapeHtml(recipeName(c.id)) + '</b>' +
                '<span class="fp-mac"><strong>' + say('{n} g protein', { n: nf(c.p) }) + '</strong> · ' + say('{n} min', { n: nf(minutes) }) + '</span></span>' + delta + '</button></li>';
        }).join('');
        const chip = (id, label) => '<button type="button" class="fp-chip' + (filter === id ? ' is-on' : '') + '" data-fp-filter="' + id + '" aria-pressed="' + (filter === id) + '">' + escapeHtml(t(label)) + '</button>';
        let note = '';
        if (!all.length) note = '<p class="fp-empty">' + say('No other {slot} fits your answers yet.', { slot: slotLower(slot) }) + '</p>';
        else if (!list.length) note = '<p class="fp-empty">' + escapeHtml(t('Nothing here yet. Try All.')) + '</p>';
        else if (all.length < 5 && filter === 'all') note = '<p class="fp-empty">' + say('Only {n} other recipes fit your answers for {slot}.', { n: all.length, slot: slotLower(slot) }) + '</p>';
        const title = '<h2 class="fp-sh-title" id="fpSwapTitle">' + say('Swap {slot}', { slot: slotLower(slot), Slot: slotName(slot) }) + '</h2>';
        const date = '<p class="fp-sh-date" data-no-translate>' + escapeHtml(cap(fullDate(day.date))) + '</p>';
        $('fpSwapBody').innerHTML =
            // The violet look puts the date over the title, as every kicker in the look sits.
            (VIOLET ? date + title : title + date) +
            '<p class="fp-sh-sub">' + say('Every option is sized to the same {kcal} kcal. Tap one to swap.', { kcal: nf(now.kcal) }) + '</p>' +
            (now.id ? '<div class="fp-sw-now">' + pic(nowRecipe, 104, 104, 'fp-pic-sq is-52') + '<span class="fp-meal-txt"><b class="is-clamp" data-no-translate>' + escapeHtml(recipeName(now.id)) + '</b>' +
                '<small>' + say('{n} g protein', { n: nf(now.p) }) + ' · ' + say('{n} min', { n: nf(nowMin) }) + '</small></span><span class="fp-tag-now">' + escapeHtml(t('Now')) + '</span></div>' : '') +
            '<div class="fp-chips" role="group" aria-label="' + escapeHtml(t('Show')) + '">' + chip('all', 'All') + chip('protein', 'More protein') + chip('quick', 'Quicker') + '</div>' +
            (rows ? '<ul class="fp-sw-list">' + rows + '</ul>' : '') + note +
            (!more && list.length > 5
                ? '<div class="fp-sfoot"><button type="button" class="btn quiet" data-fp="more">' + say('Show {n} more', { n: list.length - 5 }) + '</button></div>'
                : '<div class="fp-send"></div>');
    }

    // A redraw replaces the button that had focus; put focus back on its new copy.
    function refocus(selector) {
        const active = document.activeElement;
        if (active && active !== document.body && active.isConnected) return;
        const again = document.querySelector(selector);
        if (again) again.focus({ preventScroll: true });
    }
    const eatSel = (di, slot) => '[data-fp-eat="' + di + ':' + slot + '"]';
    const swapSel = (di, slot) => '[data-fp-swap="' + di + ':' + slot + '"]';

    function applySwap(di, slot, id) {
        if (lapsed()) return;
        const start = thisMonday();
        const before = JSON.parse(JSON.stringify(S.weeks[start]));
        const ctx = engineContext(start, S.weeks[start]);
        const res = E().applySwap(ctx, JSON.parse(JSON.stringify(S.weeks[start])), di, slot, id);
        S.weeks[start] = res.record;
        rebuild();
        closeSheet('fpSwap');
        if (S.recipe) closeSheet('fpRecipe');
        redraw();
        refocus(swapSel(di, slot));
        saveWeeks();
        const name = recipeName(id);
        const text = res.lunchChanged && di < 6
            ? fill('{Slot} is now {name}. Lunch on {weekday} changed too.', { Slot: slotName(slot), slot: slotLower(slot), name, weekday: weekdayName(S.week.days[di + 1].date) })
            : fill('{Slot} is now {name}.', { Slot: slotName(slot), slot: slotLower(slot), name });
        toast(text, {
            action: t('Undo'), ms: 5000,
            onAction: () => {
                S.weeks[start] = before;
                rebuild();
                redraw();
                refocus(swapSel(di, slot));
                saveWeeks();
            }
        });
    }

    function setCook2(di, on) {
        if (lapsed()) return;
        const start = thisMonday();
        const ctx = engineContext(start, S.weeks[start]);
        S.weeks[start] = E().setCook2(ctx, JSON.parse(JSON.stringify(S.weeks[start])), di, on);
        rebuild();
        drawRecipe(true);
        redraw();
        saveWeeks();
    }

    // ---- eaten ticks -------------------------------------------------------
    async function toggleEaten(di, slot, quiet) {
        const day = S.week.days[di];
        const date = day.date;
        const before = eatenOn(date).slice();
        const on = !before.includes(slot);
        const after = on ? before.concat(slot) : before.filter((s) => s !== slot);
        S.logs[date] = after;
        redraw();
        refocus(eatSel(di, slot));
        const client = db();
        const { error } = client
            ? await client.from('calendar_logs').upsert({ user_id: S.uid, log_date: date, meals_done: after }, { onConflict: 'user_id,log_date' })
            : { error: new Error('offline') };
        if (error) {
            console.warn('Eaten tick failed:', error);
            S.logs[date] = before;
            redraw();
            refocus(eatSel(di, slot));
            failToast();
            return false;
        }
        // The first tick of a day: the server may now pay "Meal tracker".
        if (on && !before.length) window.BroteinXP?.claim();
        if (on && !quiet) {
            const m = mealAt(di, slot);
            const eatenP = S.week.days[di].meals.filter((x) => after.includes(x.slot)).reduce((sum, x) => sum + (x.p || 0), 0);
            const text = di === todayIndex()
                ? fill('{Slot} eaten: +{p} g protein. {eaten} of {target} g today.', { Slot: slotName(slot), slot: slotLower(slot), p: nf(m ? m.p : 0), eaten: nf(eatenP), target: nf(day.target.p) })
                : fill('{Slot} eaten on {weekday}.', { Slot: slotName(slot), slot: slotLower(slot), weekday: weekdayName(date) });
            toast(text, { action: t('Undo'), ms: 5000, onAction: () => toggleEaten(di, slot, true) });
        }
        return true;
    }

    // ---- cook mode ---------------------------------------------------------
    function cookOptions(di, slot) {
        const m = mealAt(di, slot);
        if (!m || !m.id) return null;
        const date = S.week.days[di].date;
        return {
            uid: S.uid, date, slot, meal: m, batch: m.cook2 ? 2 : 1,
            onDone: async ({ eaten }) => {
                window.BroteinFoodCook.close();
                if (eaten && !eatenOn(date).includes(slot)) await toggleEaten(di, slot);
                else if (eaten) toast(fill('{Slot} eaten on {weekday}.', { Slot: slotName(slot), slot: slotLower(slot), weekday: weekdayName(date) }));
            },
            onWholeRecipe: () => openRecipe(di, slot)
        };
    }
    function startCooking(di, slot) {
        const options = cookOptions(di, slot);
        if (!options || !window.BroteinFoodCook) return;
        closeSheet('fpRecipe');
        window.BroteinFoodCook.open(options);
    }
    // A session cut short (a reload, iOS closing the page) opens where it was.
    function resumeCook() {
        if (S.cookResumed || !S.week || !window.BroteinFoodCook) return;
        S.cookResumed = true;
        window.BroteinFoodCook.resume(S.uid, (saved) => {
            const di = S.week.days.findIndex((d) => d.date === saved.date);
            if (di < 0) return null;
            const options = cookOptions(di, saved.slot);
            return options && options.meal.id === saved.id ? options : null;
        });
    }

    // ---- the picker (pick your week) ---------------------------------------
    function openPicker() {
        if (lapsed()) return;
        S.next = null;
        const next = nextState();
        const counts = pickCounts(next.record);
        // Start on the first day with an open meal.
        S.pickDay = 0;
        for (let d = 0; d < 7; d++) {
            if (slotsOf().some((slot) => !next.record.meals[d][SLOTS.indexOf(slot)])) {
                S.pickDay = d;
                break;
            }
        }
        if (!counts.open) S.pickDay = 0;
        drawPicker();
        openSheet('fpPick');
    }

    function bestOf(options) {
        const ps = options.map((o) => o.p);
        const sorted = ps.slice().sort((a, b) => b - a);
        return sorted.length > 1 && sorted[0] - sorted[1] >= 3 ? ps.indexOf(sorted[0]) : -1;
    }

    // Every recipe the slot can use, sized to the slot's share of the day: the
    // engine's swap list for a day with nothing in it yet.
    const sizedCache = {};
    function sizedFor(slot) {
        const key = slot + '|' + slotKcal(slot) + '|' + JSON.stringify(S.answers);
        if (sizedCache[key]) return sizedCache[key];
        const empty = { days: [{ meals: [{ slot, id: null, kcal: slotKcal(slot), p: 0 }], target: { kcal: S.targets.kcal, p: S.targets.protein } }], perSlot: (S.week && S.week.perSlot) || {} };
        const map = {};
        (E().swaps(empty, 0, slot, S.answers) || []).forEach((c) => { map[c.id] = c; });
        sizedCache[key] = map;
        return map;
    }
    function optionInfo(slot, option) {
        const recipe = E().recipe(option.id);
        const sized = sizedFor(slot)[option.id] || sizedFor('dinner')[option.id];
        const kcal = sized ? sized.kcal : slotKcal(slot);
        const p = sized ? sized.p : (recipe && recipe.per ? recipe.per.p * (kcal / recipe.per.kcal) : 0);
        const minutes = sized && sized.minutes ? sized.minutes.total : (recipe ? recipe.total : 0);
        return { ...option, recipe, kcal, p: Math.round(p), minutes };
    }
    function slotKcal(slot) {
        const per = (S.week && S.week.perSlot) || (S.targets && S.targets.perSlot);
        if (per && per[slot]) return per[slot];
        const shares = slotsOf().length === 4 ? { breakfast: 0.25, lunch: 0.30, dinner: 0.30, snack: 0.15 } : { breakfast: 0.30, lunch: 0.35, dinner: 0.35 };
        return Math.round((S.targets ? S.targets.kcal : 2000) * (shares[slot] || 0.25));
    }

    function drawPicker(keepScroll) {
        const next = nextState();
        const record = next.record;
        const counts = pickCounts(record);
        const d = S.pickDay;
        const date = addDays(next.start, d);
        const slots = slotsOf();
        const ctx = engineContext(next.start, record);
        const body = $('fpPickBody').querySelector('.fp-pk-body');
        const y = keepScroll && body ? body.scrollTop : 0;

        const chips = Array.from({ length: 7 }, (_, i) => {
            const dd = addDays(next.start, i);
            const dots = slots.map((slot) => '<i class="' + (record.meals[i][SLOTS.indexOf(slot)] ? 'is-on' : '') + '"></i>').join('');
            return '<button type="button" class="fp-pk-day' + (i === d ? ' is-cur' : '') + '" data-fp-pkday="' + i + '" aria-pressed="' + (i === d) + '" aria-label="' + escapeHtml(fullDate(dd)) + '">' +
                '<small>' + escapeHtml(weekdayShort(dd)) + '</small><b>' + escapeHtml(fmt(dd, { day: 'numeric' }).replace(/\.$/, '')) + '</b><span class="fp-pk-dots" aria-hidden="true">' + dots + '</span></button>';
        }).join('');

        const dayDone = slots.every((slot) => record.meals[d][SLOTS.indexOf(slot)]);
        const sections = slots.map((slot) => {
            const s = SLOTS.indexOf(slot);
            const options = (E().options(ctx, d, slot) || []).map((o) => optionInfo(slot, o));
            const chosen = record.meals[d][s];
            const best = bestOf(options);
            let cards = options.map((o, i) => {
                const on = chosen === o.id && (!o.leftover || record.how[d][s] === 'l') && (o.leftover || record.how[d][s] !== 'l');
                return '<button type="button" class="fp-opt' + (on ? ' is-on' : '') + '" aria-pressed="' + on + '" data-fp-opt="' + d + ':' + slot + ':' + escapeHtml(o.id) + ':' + (o.leftover ? 1 : 0) + '">' +
                    '<span class="fp-opt-pic">' + pic(o.recipe, 240, 200, 'fp-pic-fill') + (i === best ? '<span class="fp-opt-best">' + escapeHtml(t('Most protein')) + '</span>' : '') + '</span>' +
                    '<span class="fp-opt-check" aria-hidden="true">' + TICK + '</span>' +
                    '<span class="fp-opt-name" data-no-translate>' + escapeHtml(recipeName(o.id)) + '</span>' +
                    (o.leftover ? '<span class="fp-opt-lo"><i class="ph ph-repeat" aria-hidden="true"></i>' + say('Left over from {weekday}', { weekday: weekdayName(addDays(date, -1)) }) + '</span>' : '') +
                    '<span class="fp-opt-p">' + say('{n} g protein', { n: nf(o.p) }) + '</span>' +
                    '<span class="fp-opt-k">' + nf(o.kcal) + '\u00a0' + escapeHtml(t('kcal')) + '</span>' +
                    // The time too, as on the Day rows (a leftover has nothing to cook).
                    (o.leftover || !o.minutes ? '' : '<span class="fp-opt-k">' + say('{n} min', { n: nf(o.minutes) }) + '</span>') + '</button>';
            }).join('');
            let after = '';
            if (!options.length) after = '<p class="fp-empty">' + say('No {slot} fits your answers yet.', { slot: slotLower(slot) }) + '</p>';
            else if (options.length < 3) after = '<p class="fp-empty">' + say('Only {n} recipes fit your answers here.', { n: options.length }) + '</p>';
            return '<section class="fp-pk-slot"><div class="fp-pk-slot-h"><h3>' + escapeHtml(slotName(slot)) + '</h3><span>' + say('about {kcal} kcal each', { kcal: nf(slotKcal(slot)) }) + '</span></div>' +
                (cards ? '<div class="fp-opts">' + cards + '</div>' : '') + after + '</section>';
        }).join('');

        const allPicked = counts.open === 0;
        const right = (d === 6 || allPicked)
            ? '<button type="button" class="btn accent" data-fp="pk-save">' + escapeHtml(t('Save my week')) + '</button>'
            : '<button type="button" class="btn accent" data-fp="pk-next">' + say('Next: {weekday}', { weekday: weekdayName(addDays(date, 1)) }) + ' <i class="ph ph-arrow-right" aria-hidden="true"></i></button>';
        let left = '';
        if (counts.open) left = '<button type="button" class="btn quiet" data-fp="pk-surprise"><i class="ph ph-shuffle" aria-hidden="true"></i> ' + escapeHtml(t('Surprise me')) + '</button>';
        else if (counts.surprise) left = '<button type="button" class="btn quiet" data-fp="pk-shuffle"><i class="ph ph-shuffle" aria-hidden="true"></i> ' + escapeHtml(t('Shuffle')) + '</button>';

        $('fpPickBody').innerHTML =
            '<div class="fp-pk-head"><h2 class="fp-sh-title" id="fpPickTitle">' + escapeHtml(t('Pick your week')) + '</h2>' +
            '<p class="fp-sh-sub">' + escapeHtml(rangeText(next.start, addDays(next.start, 6))) + ' · ' + say('{n} of {m} picked', {}, { n: '<b>' + counts.picked + '</b>', m: '<b>' + counts.total + '</b>' }) + '</p>' +
            '<div class="fp-pk-days" role="group" data-no-translate aria-label="' + escapeHtml(t('Days')) + '">' + chips + '</div></div>' +
            '<div class="fp-pk-body">' +
            '<div class="fp-pk-dayline"><b data-no-translate>' + escapeHtml(cap(weekdayName(date)) + ' ' + dayMonth(date)) + '</b><span>' + escapeHtml(t(dayDone ? 'All picked' : 'One tap per meal')) + '</span></div>' +
            sections +
            '<p class="fp-credits-link"><a href="/html/credits.html#photos">' + escapeHtml(t('Photo credits')) + '</a></p></div>' +
            '<div class="fp-pk-foot' + (left ? '' : ' is-one') + '">' + left + right + '</div>';
        const newBody = $('fpPickBody').querySelector('.fp-pk-body');
        if (newBody) newBody.scrollTop = y;
    }

    function storeNext() {
        const next = S.next;
        S.weeks[next.start] = JSON.parse(JSON.stringify(next.record));
        saveWeeks();
    }

    function pickOption(d, slot, id, leftover) {
        const next = nextState();
        const s = SLOTS.indexOf(slot);
        const same = next.record.meals[d][s] === id && ((next.record.how[d][s] === 'l') === leftover);
        next.record = E().pick(next.record, d, slot, same ? null : id, leftover);
        next.record.saved = null;
        storeNext();
        drawPicker(true);
    }

    function surprise() {
        const next = nextState();
        const before = pickCounts(next.record).open;
        next.record = E().surprise(engineContext(next.start, next.record), next.record);
        next.record.saved = null;
        storeNext();
        drawPicker(true);
        toast(fill('Surprise me picked the other {n}. Tap any to change it.', { n: before - pickCounts(next.record).open }));
    }
    function shuffle() {
        const next = nextState();
        const count = pickCounts(next.record).surprise;
        next.record = E().shuffle(engineContext(next.start, next.record), next.record);
        next.record.saved = null;
        storeNext();
        drawPicker(true);
        toast(fill('Shuffled the {n} meals Surprise me picked. Yours stay.', { n: count }));
    }
    function saveNext() {
        const next = nextState();
        next.record = E().fill(engineContext(next.start, next.record), next.record);
        next.record.saved = new Date().toISOString();
        S.weeks[next.start] = JSON.parse(JSON.stringify(next.record));
        saveWeeks(true);
        closeSheet('fpPick');
        redraw();
        refocus('[data-fp="pick"]');
        toast(fill('Next week is saved. Portions are sized to your {kcal} kcal.', { kcal: nf(S.targets.kcal) }));
    }

    // ---- the note sheet (answers once Premium has ended) -------------------
    function openNote() {
        $('fpNoteBody').innerHTML = '<h2 class="fp-sh-title" id="fpNoteTitle">' + escapeHtml(t('Your answers')) + '</h2>' +
            '<p class="fp-sh-sub">' + escapeHtml(t('Premium has ended. Your meals keep coming; swapping, picking and changing answers need Premium.')) + '</p>' +
            // Without Premium the answers stay as they are, so a new allergy has one way out.
            '<p class="fp-sh-sub">' + escapeHtml(t('A new allergy or a change of diet? Delete this food plan on My plans and these meals stop.')) + '</p>' +
            '<div class="fp-sfoot"><a class="btn quiet" href="/html/my-plans.html">' + escapeHtml(t('My plans')) + '</a>' +
            '<a class="btn accent" href="/html/upgrade.html">' + escapeHtml(t('See Premium')) + '</a></div>';
        openSheet('fpNote');
    }

    // ---- the PDF -----------------------------------------------------------
    async function downloadPdf(legacy) {
        try {
            await window.BroteinPdf.ready();
        } catch (error) {
            toast(fill('The PDF could not be made. Check your connection and try again.'), { tone: 'error' });
            return;
        }
        let doc;
        let plan;
        try {
            plan = window.rowToFoodPlan(S.row);
            doc = !legacy && typeof window.createFoodWeekPdf === 'function'
                ? window.createFoodWeekPdf({ row: { ...S.row, answers: S.answers }, week: S.week, lang: language() })
                : window.createFoodPlanPdf(plan);
        } catch (error) {
            console.error('Food plan PDF failed:', error);
            toast(fill('The PDF could not be made. Check your connection and try again.'), { tone: 'error' });
            return;
        }
        const url = URL.createObjectURL(doc.output('blob'));
        const link = document.createElement('a');
        link.href = url;
        link.download = window.getFoodPlanFilename(plan);
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
    }

    // ---- taps --------------------------------------------------------------
    const pair = (value) => {
        const [d, slot] = String(value).split(':');
        return [Number(d), slot];
    };

    document.addEventListener('click', (event) => {
        const target = event.target;
        if (!(target instanceof Element)) return;
        // A tap on the dim around a sheet (computers; phones have ui.js).
        if (target.classList.contains('sheet') && target.closest('.fp-sheet') === target) {
            closeSheet(target.id);
            return;
        }
        const b = target.closest('button, a');
        if (!b) return;
        const ds = b.dataset;
        if (ds.view && b.closest('.fp-tabs')) {
            setView(ds.view);
            rememberView();
            return;
        }
        if ('fpClose' in ds) {
            const id = b.closest('.sheet') ? b.closest('.sheet').id : openSheetId();
            if (id) closeSheet(id);
            return;
        }
        if (ds.fpDay != null) {
            S.day = Number(ds.fpDay);
            drawDay();
            return;
        }
        if (ds.fpWkday != null) {
            S.day = Number(ds.fpWkday);
            setView('day');
            rememberView();
            return;
        }
        if (ds.fpOpen) {
            const [d, slot] = pair(ds.fpOpen);
            openRecipe(d, slot);
            return;
        }
        if (ds.fpSwap) {
            const [d, slot] = pair(ds.fpSwap);
            closeSheet('fpRecipe');
            openSwap(d, slot);
            return;
        }
        if (ds.fpEat) {
            const [d, slot] = pair(ds.fpEat);
            toggleEaten(d, slot);
            return;
        }
        if (ds.fpGap) {
            const [d, slot, id] = ds.fpGap.split(':');
            applySwap(Number(d), slot, id);
            return;
        }
        if (ds.fpTo) {
            applySwap(S.swap.day, S.swap.slot, ds.fpTo);
            return;
        }
        if (ds.fpFilter) {
            S.swap.filter = ds.fpFilter;
            S.swap.more = false;
            drawSwap();
            return;
        }
        if (ds.fpCook) {
            const [d, slot] = pair(ds.fpCook);
            startCooking(d, slot);
            return;
        }
        if (ds.fpCook2 != null && S.recipe) {
            setCook2(S.recipe.day, ds.fpCook2 === '1');
            return;
        }
        if (ds.fpIng != null && S.recipe) {
            const i = Number(ds.fpIng);
            const list = readyTicks(S.recipe.day, S.recipe.slot).filter((x) => x !== i);
            const on = !b.classList.contains('is-on');
            if (on) list.push(i);
            setReadyTicks(S.recipe.day, S.recipe.slot, list);
            b.classList.toggle('is-on', on);
            b.setAttribute('aria-pressed', String(on));
            const total = b.closest('.fp-ings').children.length;
            $('fpReady').innerHTML = say('{n} of {m} ready', { m: total }, { n: '<b>' + list.length + '</b>' });
            return;
        }
        if (ds.fpRange) {
            S.shopRange = ds.fpRange;
            drawShop();
            return;
        }
        if (ds.fpPkday != null) {
            S.pickDay = Number(ds.fpPkday);
            drawPicker();
            return;
        }
        if (ds.fpOpt) {
            const [d, slot, id, lo] = ds.fpOpt.split(':');
            pickOption(Number(d), slot, id, lo === '1');
            return;
        }
        switch (ds.fp) {
            case 'questions-new': openQuestions('new'); break;
            case 'questions-finish': openQuestions('finish'); break;
            case 'questions-edit': openQuestions('edit'); break;
            case 'retry':
                startEngine().then(() => {
                    S.targets = targetsFor(S.row);
                    if (S.answers) rebuild();
                    render();
                });
                break;
            case 'reload': location.reload(); break;
            case 'legacy-pdf': downloadPdf(true); break;
            case 'pdf': downloadPdf(false); break;
            case 'share': shareList(); break;
            case 'more': S.swap.more = true; drawSwap(); break;
            case 'pick': openPicker(); break;
            case 'pk-next': S.pickDay = Math.min(6, S.pickDay + 1); drawPicker(); break;
            case 'pk-save': saveNext(); break;
            case 'pk-surprise': surprise(); break;
            case 'pk-shuffle': shuffle(); break;
            case 'drift-update': updateTargets(); break;
            case 'drift-later': {
                const drift = driftNow();
                if (drift) writeJson(DRIFT_KEY, { uid: S.uid, at: drift.at });
                drawTop();
                break;
            }
            default: break;
        }
    });

    // The ingredients in the shopping list are real checkboxes inside their label.
    document.addEventListener('change', (event) => {
        const input = event.target;
        if (!input.dataset || !input.dataset.fpShop) return;
        setShopTick(input.dataset.fpShop, input.checked);
        const y = window.scrollY;
        drawShop();
        window.scrollTo(0, y);
        const again = document.querySelector('[data-fp-shop="' + CSS.escape(input.dataset.fpShop) + '"]');
        if (again) again.focus({ preventScroll: true });
    });

    $('fpAnswers').addEventListener('click', () => (isPremium() ? openQuestions('edit') : openNote()));

    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        if (window.BroteinFoodQuestions?.isOpen?.()) return;
        const id = openSheetId();
        if (id) {
            event.stopImmediatePropagation();
            closeSheet(id);
        }
    }, true);

    // A new language: the recipe text in it, then everything drawn again.
    document.addEventListener('languagechange', async () => {
        const lang = language();
        if (lang === S.textLang || S.engine !== 'ready') return;
        S.textLang = lang;
        try {
            await E().loadText(lang);
        } catch (error) {
            // English stays.
        }
        render();
        if (window.BroteinFoodCook && window.BroteinFoodCook.refresh) window.BroteinFoodCook.refresh();
        if (S.recipe && $('fpRecipe').classList.contains('is-open')) drawRecipe(true);
        if (S.swap && $('fpSwap').classList.contains('is-open')) drawSwap();
        if ($('fpPick').classList.contains('is-open')) drawPicker(true);
    });

    // Back on the page after midnight: today moves on.
    let shownOn = todayIso();
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible' || shownOn === todayIso()) return;
        shownOn = todayIso();
        S.day = todayIndex();
        S.next = null;
        if (S.answers) rebuild();
        render();
    });

    // The top bar's icons from the HAVOC set (Phosphor stays as the fallback).
    [['fpBack', 'caretLeft'], ['fpAnswers', 'sliders']].forEach(([id, name]) => {
        const svg = ic(name);
        if (svg && $(id)) $(id).innerHTML = svg;
    });

    // The tab last open, for this member.
    (function restoreView() {
        const kept = readJson(VIEW_KEY);
        const uid = signedInUserId();
        if (kept && uid && kept.uid === uid && ['day', 'week', 'shop'].includes(kept.view)) S.view = kept.view;
        S.day = todayIndex();
    })();

    window.BroteinFoodMenu = Object.freeze({
        // For the test pages: what the page holds now, and a redraw after changing it.
        state: () => S,
        refresh: () => {
            rebuild();
            render();
        }
    });

    load();
})();
