// The food plan questions (food-plan.html): before a food plan is built, a few
// questions about how the member eats, one screen at a time, as a chat like
// the intro's (intro.js): HAVOC asks in a bubble beside the app icon, your
// last answer sits above it as your own.
//
//   q-goal, q-days, q-gender, q-body   only when the app doesn't know them yet
//                                      (the food plan, the workout plan and the
//                                      profile fill them in)
//   q-diet ... q-leftovers             six one-tap questions, always asked
//   check      your daily targets, every answer as a row to change, and notes
//              when your answers leave few recipes
//   building   a short "building your week" moment while the page saves
//
// food-plan-menu.js opens it (BroteinFoodQuestions.open) into
// #foodQuestions and saves what comes back through onDone: this file never
// touches the database. The answers stay on the phone (localStorage
// brotein_food_q) until onDone succeeds, so an app that iOS closed in the
// background opens on the same question.
(function () {
    const DRAFT_KEY = 'brotein_food_q';
    const DRAFT_MS = 7 * 864e5;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // The violet look (prototype): a strip of recipe photos over each question,
    // as the intro has. The default look is untouched.
    const VIOLET = document.documentElement.dataset.look === 'violet';
    // HAVOC (css/havoc.css loaded on top of the violet look) draws the questions without photos.
    const HAVOC = Boolean(document.querySelector('link[href*="/css/havoc.css"]'));

    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);
    const language = () => (window.BroteinI18n ? window.BroteinI18n.getLanguage() : document.documentElement.lang || 'en');
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    // A number keeps its unit on the same line ("165 g", "182 cm", "15 Minuten"):
    // the space between a {value} or a digit and the unit after it becomes a
    // no-break space, in every language.
    const UNIT_SPACE = /([}\d]) (?=(?:kcal|kg|g|ml|l|min|Min|minutes|minutos|Minuten|cm|ft|in|lbs)(?![A-Za-zÀ-ÿ]))/g;
    const keepUnits = (text) => String(text ?? '').replace(UNIT_SPACE, '$1\u00a0');
    // A sentence, translated and escaped, with its values put in (escaped too,
    // so a name can never turn into markup). `markup` values go in as they are.
    function say(text, values = {}, markup = {}) {
        let html = escapeHtml(keepUnits(t(text)));
        Object.keys(values).forEach((key) => {
            const value = escapeHtml(values[key]);
            // A value that ends in a full stop (a German date, "26. Okt.") ends
            // the sentence too: no second one after it.
            if (value.endsWith('.')) html = html.split(`{${key}}.`).join(`{${key}}`);
            html = html.split(`{${key}}`).join(value);
        });
        Object.keys(markup).forEach((key) => { html = html.split(`{${key}}`).join(markup[key]); });
        return html;
    }
    const engine = () => window.BroteinFoodEngine || null;

    function number(value) {
        try {
            return new Intl.NumberFormat(language()).format(value);
        } catch (error) {
            return String(value);
        }
    }

    // "Gluten, Milk and Eggs", in the language on show (British English, as
    // the dates are: no comma before "and").
    function listOf(items) {
        try {
            return new Intl.ListFormat(language() === 'en' ? 'en-GB' : language(), { style: 'long', type: 'conjunction' }).format(items);
        } catch (error) {
            return items.join(', ');
        }
    }

    // ---- the questions ----------------------------------------------------------
    // Text is English; i18n.js translates it where it is shown. The diet,
    // allergy, never-eat, time and meals words are the engine's shared food
    // words, so the plan page says them the same way.
    const QUESTIONS = {
        goal: {
            title: "What's the goal for your food?",
            options: [
                { value: 'muscle', label: 'Build muscle', note: 'About 10% more than you burn, plenty of protein' },
                { value: 'loss', label: 'Lose fat', note: 'About 20% less than you burn, protein kept high' },
                { value: 'maintain', label: 'Keep my weight', note: 'Eat what you burn' },
                { value: 'gain', label: 'Gain weight', note: 'About 10% more than you burn' }
            ]
        },
        days: {
            title: 'How many days a week do you train?',
            hint: 'This sets how much you burn.',
            options: [
                { value: '1', label: 'Once a week or less' },
                { value: '2', label: '2 days' }, { value: '3', label: '3 days' }, { value: '4', label: '4 days' },
                { value: '5', label: '5 days' }, { value: '6', label: '6 days' }
            ]
        },
        gender: {
            title: 'Plans are shaped a little differently for men and women. Which are you?',
            options: [{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]
        },
        diet: {
            title: 'How do you eat?',
            options: [
                { value: 'everything', label: 'I eat everything' },
                { value: 'vegetarian', label: 'Vegetarian', note: 'No meat or fish' },
                { value: 'vegan', label: 'Vegan', note: 'Nothing from animals' },
                { value: 'pescatarian', label: 'Pescatarian', note: 'Fish and seafood, no meat' },
                { value: 'halal', label: 'Halal', note: 'No pork or alcohol' },
                { value: 'kosher', label: 'Kosher', note: 'No pork or shellfish, no meat with dairy' }
            ]
        },
        allergies: {
            title: 'Any allergies or foods that make you unwell?',
            hint: 'Pick all that apply. We leave out every recipe with them, sauces and stock cubes too.',
            noneLabel: 'No allergies',
            options: [
                { value: 'gluten', label: 'Gluten', note: 'Wheat, rye, barley, oats' },
                { value: 'milk', label: 'Milk', note: 'Lactose too' },
                { value: 'eggs', label: 'Eggs' },
                { value: 'peanuts', label: 'Peanuts' },
                { value: 'nuts', label: 'Tree nuts', note: 'And coconut' },
                { value: 'fish', label: 'Fish' },
                { value: 'shellfish', label: 'Shellfish', note: 'Prawns, crab, mussels, squid' },
                { value: 'soy', label: 'Soy' },
                { value: 'sesame', label: 'Sesame' },
                { value: 'mustard', label: 'Mustard' },
                { value: 'celery', label: 'Celery' },
                { value: 'sulphites', label: 'Sulphites', note: 'Wine, vinegar, dried fruit' },
                { value: 'lupin', label: 'Lupin', note: 'A flour in some breads' }
            ]
        },
        avoid: {
            title: 'Anything you never eat?',
            hint: 'We leave these out too.',
            noneLabel: "Nothing, I'll eat it all",
            options: [
                { value: 'pork', label: 'Pork' },
                { value: 'beef', label: 'Beef' },
                { value: 'lamb', label: 'Lamb' },
                { value: 'poultry', label: 'Poultry', note: 'Chicken and turkey, stock too' },
                { value: 'fish', label: 'Fish' },
                { value: 'shellfish', label: 'Shellfish' },
                { value: 'mushrooms', label: 'Mushrooms' },
                { value: 'spicy', label: 'Spicy food' },
                { value: 'coriander', label: 'Coriander' }
            ]
        },
        time: {
            title: 'How much time do you have to cook each day?',
            hint: 'For lunch and dinner. Breakfasts and snacks stay quick, and leftovers keep it short.',
            options: [
                { value: '15', label: 'About 15 minutes', note: 'Quick breakfasts and snacks, a simple dinner' },
                { value: '30', label: 'About 30 minutes', note: 'One proper meal a day' },
                { value: '60', label: 'An hour or more', note: 'Room for slower dishes' },
                { value: '0', label: 'It changes. Show me every meal', note: 'Any recipe, each with its time on it' }
            ]
        },
        meals: {
            title: 'How many meals a day suit you?',
            options: [
                { value: '4', label: 'Three meals and a snack' },
                { value: '3', label: 'Three meals' }
            ]
        },
        leftovers: {
            title: "Happy to eat last night's dinner for lunch?",
            hint: 'Cook once, eat twice: a few times a week, dinner makes enough for the next day.',
            options: [
                { value: 'yes', label: 'Yes, leftovers are fine' },
                { value: 'no', label: 'No, a fresh lunch every day' }
            ]
        }
    };

    // Every screen in order and the answer it sets. The ones the app may
    // already know come first, so the always-asked ones end the flow.
    const STEPS = [
        { step: 'q-goal', key: 'goal' },
        { step: 'q-days', key: 'days' },
        { step: 'q-gender', key: 'gender' },
        { step: 'q-body', key: 'body' },
        { step: 'q-diet', key: 'diet' },
        { step: 'q-allergies', key: 'allergies' },
        { step: 'q-avoid', key: 'avoid' },
        { step: 'q-time', key: 'time' },
        { step: 'q-meals', key: 'meals' },
        { step: 'q-leftovers', key: 'leftovers' }
    ];
    const keyOf = (step) => (STEPS.find((entry) => entry.step === step) || {}).key || null;
    const MULTI = ['allergies', 'avoid'];
    // What each never-eat answer is already ruled out by: those answers are
    // not offered (a vegetarian is not asked about beef).
    const MEATS = ['pork', 'beef', 'lamb', 'poultry'];
    function avoidRuledOut(diet, allergies) {
        const out = new Set();
        if (diet === 'vegetarian' || diet === 'vegan') [...MEATS, 'fish', 'shellfish'].forEach((value) => out.add(value));
        if (diet === 'pescatarian') MEATS.forEach((value) => out.add(value));
        if (diet === 'halal' || diet === 'kosher') out.add('pork');
        // Kosher leaves out shellfish too, so it isn't asked either.
        if (diet === 'kosher') out.add('shellfish');
        if (allergies.includes('fish')) out.add('fish');
        if (allergies.includes('shellfish')) out.add('shellfish');
        return out;
    }
    // A workout plan's goal, as a food goal ("Get stronger" eats like "Build
    // muscle"). A custom plan says nothing about food.
    const FROM_WORKOUT = { muscle: 'muscle', loss: 'loss', strength: 'muscle', health: 'maintain', maintain: 'maintain', gain: 'gain' };

    function labelFor(key, value) {
        const question = QUESTIONS[key];
        const option = question && question.options.find((item) => item.value === String(value));
        return option ? option.label : String(value ?? '');
    }

    // ---- the state while open -----------------------------------------------------
    let opts = null;
    let known = null;
    let draft = null;
    let draftStored = false;
    let flow = [];            // the questions this member sees, fixed at open()
    let layer = null;
    let main = null;
    let current = null;
    let editing = null;       // the questions opened from a row on the check screen
    let moving = false;
    let busy = false;
    let isOpenNow = false;
    let walkingBack = false;
    let lastFill = 0;
    let opener = null;
    let engineReady = false;
    let timers = [];

    function later(callback, ms) {
        timers.push(window.setTimeout(callback, ms));
    }

    function stopTimers() {
        timers.forEach((timer) => window.clearTimeout(timer));
        timers = [];
    }

    // ---- the draft ------------------------------------------------------------------
    //   { v: 1, uid, mode, step, answers: { diet, allergies, avoid, time, meals,
    //     leftovers }, none: { allergies, avoid }, body: { age, height,
    //     heightUnit, ft, in, weight, weightUnit }, bodyTouched, goal, days,
    //     gender, at }
    // Single answers are kept as the strings on their buttons, as in the intro.
    function readDraft(uid, mode) {
        try {
            const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
            if (saved && saved.v === 1 && saved.uid === uid && saved.mode === mode
                && Date.now() - Number(saved.at) < DRAFT_MS && saved.answers && typeof saved.answers === 'object') {
                return saved;
            }
        } catch (error) {
            // Not ours, or no storage: start again.
        }
        return null;
    }

    function saveDraft() {
        draft.at = Date.now();
        draftStored = true;
        try {
            localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
        } catch (error) {
            // Private mode: the answers last as long as the page does.
        }
    }

    function forgetDraft() {
        draftStored = false;
        try { localStorage.removeItem(DRAFT_KEY); } catch (error) { /* no storage */ }
    }

    // A number typed in a field, or null. A comma works as the decimal point.
    function numberIn(value) {
        const text = String(value ?? '').trim().replace(',', '.');
        if (!text) return null;
        const parsed = Number(text);
        return Number.isFinite(parsed) ? parsed : null;
    }

    const usesImperial = () => /^en-US$/i.test(navigator.language || '');
    const toKg = (weight, unit) => (unit === 'lbs' ? Math.round((weight / 2.20462) * 10) / 10 : weight);

    function bodyComplete(body) {
        return Boolean(body) && Number(body.age) > 0 && Number(body.heightCm) > 0 && Number(body.weight) > 0;
    }

    // The fields of q-body filled in from what the page knows, in its units
    // (lbs goes with feet). Nothing known: the screen picks the phone's units.
    function bodyFields(body) {
        const fields = {};
        if (!body) return fields;
        fields.weightUnit = body.weightUnit === 'lbs' ? 'lbs' : 'kg';
        if (body.weightUnit) fields.heightUnit = fields.weightUnit === 'lbs' ? 'ft' : 'cm';
        if (Number(body.age) > 0) fields.age = String(body.age);
        if (Number(body.weight) > 0) fields.weight = String(body.weight);
        const cm = Number(body.heightCm);
        if (cm > 0) {
            fields.height = String(Math.round(cm * 10) / 10);
            let feet = Math.floor(cm / 2.54 / 12);
            let inches = Math.round(cm / 2.54 - feet * 12);
            if (inches === 12) { feet += 1; inches = 0; }
            fields.ft = String(feet);
            fields.in = String(inches);
        }
        return fields;
    }

    // What q-body holds, checked: null for anything missing or out of range
    // (the intro's own checks). Height ends up in cm and weight in kg.
    function bodyValues() {
        const body = draft.body || {};
        const age = numberIn(body.age);
        let heightCm = null;
        if (body.heightUnit === 'ft') {
            const feet = numberIn(body.ft);
            const inches = numberIn(body.in) ?? 0;
            if (feet !== null && inches >= 0 && inches < 12) heightCm = Math.round((feet * 12 + inches) * 2.54 * 10) / 10;
        } else {
            heightCm = numberIn(body.height);
        }
        const weightUnit = body.weightUnit === 'lbs' ? 'lbs' : 'kg';
        let weight = numberIn(body.weight);
        if (weight !== null) {
            const [low, high] = weightUnit === 'lbs' ? [66, 660] : [30, 300];
            weight = weight >= low && weight <= high ? Math.round(weight * 10) / 10 : null;
        }
        return {
            age: age !== null && Number.isInteger(age) && age >= 13 && age <= 100 ? age : null,
            heightCm: heightCm !== null && heightCm >= 100 && heightCm <= 250 ? heightCm : null,
            weight,
            weightUnit,
            weightKg: weight === null ? null : toKg(weight, weightUnit)
        };
    }

    // The body the plan is built for: what the page passed in, unless it was
    // typed or changed here.
    function bodyFinal() {
        if (!draft.bodyTouched && bodyComplete(known.body)) {
            const body = known.body;
            const weightUnit = body.weightUnit === 'lbs' ? 'lbs' : 'kg';
            return { age: Number(body.age), heightCm: Number(body.heightCm), weight: Number(body.weight), weightUnit, weightKg: toKg(Number(body.weight), weightUnit) };
        }
        const values = bodyValues();
        return { age: values.age, heightCm: values.heightCm, weight: values.weight, weightUnit: values.weightUnit, weightKg: values.weightKg };
    }

    // Has this question an answer yet?
    function answered(key) {
        const answers = draft.answers;
        if (key === 'goal' || key === 'days' || key === 'gender') return Boolean(draft[key]);
        if (key === 'body') {
            const body = bodyFinal();
            return body.age !== null && body.heightCm !== null && body.weight !== null;
        }
        if (MULTI.includes(key)) return Array.isArray(answers[key]) && (answers[key].length > 0 || draft.none[key] === true);
        return answers[key] !== undefined && answers[key] !== null && answers[key] !== '';
    }

    function firstMissing() {
        const step = flow.find((entry) => !answered(keyOf(entry)));
        return step || null;
    }

    // The answers as food_plans.answers keeps them (the engine's Answers).
    // A never-eat answer the diet or the allergies already rule out is left
    // off: it changes nothing, and the check screen doesn't list it.
    function finalAnswers() {
        const answers = draft.answers;
        const allergies = QUESTIONS.allergies.options.map((option) => option.value).filter((value) => (answers.allergies || []).includes(value));
        const out = avoidRuledOut(answers.diet, allergies);
        const avoid = QUESTIONS.avoid.options.map((option) => option.value).filter((value) => (answers.avoid || []).includes(value) && !out.has(value));
        return {
            v: 1,
            diet: answers.diet,
            allergies,
            avoid,
            time: Number(answers.time),
            meals: Number(answers.meals) === 3 ? 3 : 4,
            leftovers: answers.leftovers !== 'no',
            at: new Date().toISOString()
        };
    }

    // The targets for what is known so far, or null while something is missing.
    function targetsNow() {
        const food = engine();
        const body = bodyFinal();
        if (!food || typeof food.targets !== 'function' || !draft.goal || !draft.days || !draft.gender) return null;
        if (body.age === null || body.heightCm === null || body.weightKg === null) return null;
        try {
            const meals = Number(draft.answers.meals) === 3 ? 3 : 4;
            return food.targets({ age: body.age, heightCm: body.heightCm, weightKg: body.weightKg, gender: draft.gender, goal: draft.goal, days: Number(draft.days), meals });
        } catch (error) {
            console.warn('The food targets could not be worked out:', error);
            return null;
        }
    }

    // What onDone gets.
    function result() {
        const body = bodyFinal();
        const genderChanged = draft.gender !== known.gender;
        return {
            answers: finalAnswers(),
            goal: draft.goal,
            days: Number(draft.days),
            gender: draft.gender,
            body: { age: body.age, heightCm: body.heightCm, weight: body.weight, weightUnit: body.weightUnit, weightKg: body.weightKg },
            // The page saves the body to the profile too when it was typed or
            // changed here, or the gender was.
            bodyChanged: Boolean(draft.bodyTouched) || !bodyComplete(known.body) || genderChanged,
            targets: targetsNow()
        };
    }

    // ---- moving between screens -----------------------------------------------------
    // Like the intro: every screen is a history entry, so the phone's Back and
    // the browser's walk back through the questions. The address does not
    // change. The layer's first entry has depth 1; Back from it closes.
    const FLOW = () => [...flow, 'check'];
    const depthNow = () => (history.state && history.state.foodQ && Number(history.state.foodQDepth)) || 0;
    const stateFor = (step, depth) => ({ ...(history.state || {}), foodQ: step, foodQDepth: depth, foodQEdit: Boolean(editing) });

    function go(step) {
        history.pushState(stateFor(step, depthNow() + 1), '');
        show(step, 'next');
    }

    function swap(step, direction = 'next') {
        history.replaceState(stateFor(step, Math.max(1, depthNow())), '');
        show(step, direction);
    }

    function previousOf(step) {
        const order = FLOW();
        return order[order.indexOf(step) - 1] || null;
    }

    function nextOf(step) {
        const order = FLOW();
        return order[order.indexOf(step) + 1] || 'check';
    }

    // The first screen has nothing behind it: its button closes.
    const isFirst = (step) => !editing && !previousOf(step);

    function back() {
        if (moving || busy) return;
        if (history.state && history.state.foodQ === current && depthNow() > 1) {
            history.back();
            return;
        }
        if (editing) {
            editing = null;
            swap('check', 'back');
            return;
        }
        const previous = previousOf(current);
        if (!previous) {
            cancel();
            return;
        }
        swap(previous, 'back');
    }

    // After an answer: the next question, or back to the check screen when
    // the question was opened from one of its rows.
    function advance(step) {
        if (!editing) {
            go(nextOf(step));
            return;
        }
        const index = editing.indexOf(step);
        if (index !== -1 && index < editing.length - 1) {
            swap(editing[index + 1], 'next');
            return;
        }
        if (history.state && history.state.foodQEdit && depthNow() > 1) {
            history.back();
            return;
        }
        editing = null;
        swap('check', 'back');
    }

    // Listening all the time: the walk back after closing (close()) arrives
    // after the layer is gone and must not count as the member's Back.
    function onPopState(event) {
        if (walkingBack) {
            walkingBack = false;
            return;
        }
        // Closed, but Back landed on an entry the questions left behind (the
        // page reloaded inside them and did not open them again): skip it, so
        // Back never seems to do nothing.
        if (!isOpenNow) {
            if (event.state && event.state.foodQ) history.back();
            return;
        }
        const state = event.state || {};
        const step = state.foodQ;
        // Building is quick and can't be stopped: stay on it.
        if (current === 'building') {
            history.pushState(stateFor('check', depthNow() + 1), '');
            return;
        }
        // Back past the first screen: out of the questions.
        if (!step) {
            finish();
            if (opts.mode === 'edit') forgetDraft();
            if (typeof opts.onClose === 'function') opts.onClose();
            return;
        }
        if (step === current) return;
        if (editing && step === 'check') {
            editing = null;
            show('check', 'back');
            return;
        }
        if (!state.foodQEdit) editing = null;
        const order = FLOW();
        if (!order.includes(step)) {
            show(order[0], 'back');
            return;
        }
        show(step, order.indexOf(step) < order.indexOf(current) ? 'back' : 'next');
    }

    function onKey(event) {
        if (event.key === 'Escape' && isOpenNow && !busy && current !== 'building') cancel();
    }

    function onLanguage() {
        if (isOpenNow && current && current !== 'building') show(current, null);
    }

    function show(step, direction) {
        // A screen needs the answers before it: send it to the first one missing.
        if (!editing) {
            const missing = firstMissing();
            const order = FLOW();
            if (missing && (step === 'check' || step === 'building' || order.indexOf(step) > order.indexOf(missing))) step = missing;
        }

        stopTimers();
        moving = false;
        current = step;
        if (!editing && step !== 'building') {
            draft.step = step;
            // Opening a screen alone leaves nothing behind; once something
            // is answered, the draft follows every move.
            if (draftStored) saveDraft();
        }

        const screen = SCREENS[step]();
        const fill = topFill(step);
        main.className = `intro fq fq-at-${step}`;
        main.innerHTML = (screen.top ? topBar(step) : '')
            + `<div class="intro-body intro-col">${screen.body}</div>`
            + (screen.bar ? `<div class="intro-bar"><div class="intro-bar-in">${screen.bar}</div></div>` : '');

        // HAVOC: the questions open on black, no photo strip (collage() stays for the old look).
        if (VIOLET && !HAVOC && step.indexOf('q-') === 0) main.querySelector('.intro-body').insertAdjacentHTML('beforebegin', collage(step));

        const backButton = main.querySelector('.intro-back');
        if (backButton) backButton.addEventListener('click', back);
        if (screen.wire) screen.wire();
        watchBar();

        layer.scrollTop = 0;
        const body = main.querySelector('.intro-body');
        if (direction && !reduced) body.classList.add(direction === 'back' ? 'intro-from-left' : 'intro-from-right');
        const heading = main.querySelector('h1');
        if (heading) heading.focus({ preventScroll: true });

        // The progress grows from where it was on the last screen.
        const bar = main.querySelector('.intro-progress span');
        if (bar && fill !== null) {
            bar.getBoundingClientRect();
            bar.style.setProperty('--p', String(fill));
        }
        if (fill !== null) lastFill = fill;
    }

    // ---- the violet look: the photo strip ---------------------------------------------
    // A few recipes, tilted and fading into the page, a different one in the middle
    // on each question; the plain violet light until the recipes have loaded.
    const PHOTOS = ['u-lomo-saltado', 'u-souvlaki', 'u-palak-paneer', 'u-nasi-goreng', 'u-sate-ayam', 'u-dal-tadka', 'u-adobo'];
    const DECK = [3, 2, 4, 1, 5, 0, 6];
    function collage(step) {
        const food = engine();
        const urls = engineReady && food
            ? PHOTOS.map((id) => food.recipe(id)).filter((recipe) => recipe && recipe.photo && recipe.photo.thumb).map((recipe) => food.photo(recipe, 280, 350))
            : [];
        const shift = Math.max(0, FLOW().indexOf(step));
        const cards = Array(7).fill('');
        urls.forEach((url, i) => { cards[DECK[i]] = urls[(i + shift) % urls.length]; });
        return `<div class="vf-collage fq-collage" aria-hidden="true"><div class="vf-deck">${cards.map((url, i) =>
            `<span${i === 3 ? ' class="is-focus"' : ''}>${url ? `<img src="${escapeHtml(url)}" alt="" decoding="async">` : ''}</span>`).join('')}</div></div>`;
    }

    // ---- the bars ---------------------------------------------------------------------
    function questionNumber(step) {
        if (editing) return null;
        const index = flow.indexOf(step);
        return index === -1 ? null : index + 1;
    }

    // How full the progress bar is: a share per question, full on the check
    // screen. Questions opened from a row show no progress.
    function topFill(step) {
        if (editing || !flow.length) return null;
        const numberNow = questionNumber(step);
        if (numberNow) return numberNow / (flow.length + 1);
        return step === 'check' ? 1 : null;
    }

    // The violet look: the intro's progress, one segment a question, the ones
    // done light violet and this one violet (all of them done on the check screen).
    function segments(numberNow, total) {
        const at = numberNow ? numberNow - 1 : total;
        return `<div class="intro-progress fq-segs" role="progressbar" aria-label="${escapeHtml(t('Progress'))}" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${numberNow || total}">${
            Array.from({ length: total }, (_, i) => `<i${i < at ? ' class="is-done"' : i === at ? ' class="is-now"' : ''}></i>`).join('')}</div>`;
    }

    function topBar(step) {
        const numberNow = questionNumber(step);
        const total = flow.length;
        const fill = topFill(step);
        const first = isFirst(step);
        const label = first ? 'Close' : 'Back';
        return `<header class="intro-top"><div class="intro-top-in">
            <button type="button" class="intro-back" aria-label="${escapeHtml(t(label))}"><i class="ph ${first ? 'ph-x' : 'ph-arrow-left'}" aria-hidden="true"></i></button>
            ${fill === null ? '' : VIOLET ? segments(numberNow, total) : `<div class="intro-progress" role="progressbar" aria-label="${escapeHtml(t('Progress'))}" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${numberNow || total}"><span style="--p:${lastFill}"></span></div>`}
            ${numberNow ? `<span class="intro-step">${say('{n} of {total}', { n: numberNow, total })}</span>` : ''}
        </div></header>`;
    }

    // The content keeps clear of the bottom bar, however tall it gets.
    const barWatcher = 'ResizeObserver' in window
        ? new ResizeObserver((entries) => entries.forEach((entry) => {
            if (main) main.style.setProperty('--intro-bar-h', `${entry.target.offsetHeight}px`);
        }))
        : null;

    function watchBar() {
        if (barWatcher) barWatcher.disconnect();
        const bar = main.querySelector('.intro-bar');
        main.style.setProperty('--intro-bar-h', bar ? `${bar.offsetHeight}px` : '0px');
        if (bar && barWatcher) barWatcher.observe(bar);
    }

    function setStatus(message, kind = '') {
        const line = main && main.querySelector('#fqStatus');
        if (!line) return;
        line.textContent = message || '';
        line.className = 'intro-status status' + (kind ? ' ' + kind : '');
    }

    const avatar = (size = 32) => `<img class="intro-avatar" src="/photos/havoc-icon-192.png?v=1" alt="" width="${size}" height="${size}" decoding="async">`;

    // ---- the chat ---------------------------------------------------------------------
    function heightText(body, unit) {
        if (unit === 'ft') {
            const fields = bodyFields({ heightCm: body.heightCm });
            return `${fields.ft} ft ${fields.in} in`;
        }
        return `${number(Math.round(body.heightCm))} cm`;
    }

    // "24 · 182 cm · 82 kg", in the units they were given in.
    function bodyLine() {
        const body = bodyFinal();
        if (body.age === null || body.heightCm === null || body.weight === null) return '';
        return [number(body.age), heightText(body, draft.body.heightUnit), `${number(body.weight)} ${body.weightUnit}`].join(' · ');
    }

    // An answer in words, as your bubble and on the check screen.
    function answerText(key, short) {
        const answers = draft.answers;
        if (key === 'goal' || key === 'gender') return t(labelFor(key, draft[key]));
        if (key === 'days') {
            const days = Number(draft.days);
            if (days <= 1) return t('Once a week or less');
            return short ? say('{n} days a week', { n: days }) : t(labelFor('days', draft.days));
        }
        if (key === 'body') return bodyLine();
        if (key === 'allergies' || key === 'avoid') {
            const final = finalAnswers()[key];
            if (!final.length) {
                if (short) return t(key === 'allergies' ? 'None' : 'Nothing');
                return t(QUESTIONS[key].noneLabel);
            }
            return listOf(final.map((value) => t(labelFor(key, value))));
        }
        if (key === 'time' && short) {
            return t({ 15: 'About 15 minutes a day', 30: 'About 30 minutes a day', 60: 'An hour or more a day', 0: 'It changes' }[Number(answers.time)] || '');
        }
        if (key === 'leftovers' && short) return t(answers.leftovers === 'no' ? 'No' : 'Yes');
        return t(labelFor(key, answers[key]));
    }

    // Your last answer, as your own bubble above HAVOC's next message.
    // Questions opened from the check screen have none.
    function echoFor(step) {
        if (editing) return '';
        const previous = flow[flow.indexOf(step) - 1];
        if (!previous) return '';
        const text = answerText(keyOf(previous), false);
        return text ? `<p class="intro-me">${escapeHtml(keepUnits(text))}</p>` : '';
    }

    // A word before the question: hello on the first screen, and two small
    // reactions on the way.
    function reactionFor(step) {
        if (editing) return '';
        if (flow[0] === step) return opts.name ? say("Let's sort out your food, {name}.", { name: opts.name }) : say("Let's sort out your food.");
        if (step === 'q-time') return say('Good to know.');
        if (step === 'q-leftovers') return say('Last one.');
        return '';
    }

    function botMessage(step, title) {
        const reaction = reactionFor(step);
        return `<div class="intro-bot">${avatar()}<div class="intro-bubble">${reaction ? `<p class="intro-react">${reaction}</p>` : ''}<h1 class="intro-q" tabindex="-1">${escapeHtml(t(title))}</h1></div></div>`;
    }

    // `noteHtml` is a note already translated and filled in.
    function answerButtons(options, isOn) {
        return options.map((option) => `
            <button type="button" class="intro-answer${isOn(option.value) ? ' is-on' : ''}" data-value="${escapeHtml(option.value)}" aria-pressed="${isOn(option.value)}">
                <span class="intro-answer-text">
                    <span class="intro-answer-label">${say(option.label)}</span>
                    ${option.noteHtml ? `<span class="intro-answer-note">${option.noteHtml}</span>` : option.note ? `<span class="intro-answer-note">${say(option.note)}</span>` : ''}
                </span>
            </button>`).join('');
    }

    // One tap answers and moves on; the choice shows as your bubble next.
    function choiceScreen(step, options, chosen, store) {
        const key = keyOf(step);
        const question = QUESTIONS[key];
        const hint = question.hint ? `<p class="intro-hint">${say(question.hint)}</p>` : '';
        return {
            top: true,
            body: `<div class="intro-chat">
                ${echoFor(step)}
                ${botMessage(step, question.title)}
                ${hint}
                <div class="intro-answers" role="group" aria-label="${escapeHtml(t(question.title))}">
                    ${answerButtons(options || question.options, (value) => String(chosen) === value)}
                </div>
            </div>`,
            wire() {
                main.querySelector('.intro-answers').addEventListener('click', (event) => {
                    const button = event.target.closest('.intro-answer');
                    if (!button || moving) return;
                    moving = true;
                    main.querySelectorAll('.intro-answer').forEach((item) => {
                        item.classList.toggle('is-on', item === button);
                        item.setAttribute('aria-pressed', String(item === button));
                    });
                    store(button.dataset.value);
                    saveDraft();
                    later(() => advance(step), reduced ? 0 : 140);
                });
            }
        };
    }

    const simpleScreen = (step) => () => {
        const key = keyOf(step);
        const own = key === 'goal' || key === 'days' || key === 'gender';
        return choiceScreen(step, null, own ? draft[key] : draft.answers[key], (value) => {
            if (own) draft[key] = value;
            else draft.answers[key] = value;
        });
    };

    // Meals: the suggestion for their calories is picked already.
    function mealsScreen() {
        const targets = targetsNow();
        const suggested = targets && targets.kcal < 1800 ? '3' : '4';
        const suggestion = targets ? say('Suggested for {kcal} kcal a day', { kcal: number(targets.kcal) }) : '';
        const options = QUESTIONS.meals.options.map((option) => ({
            ...option,
            noteHtml: option.value === suggested ? suggestion : option.value === '3' ? say('Bigger portions, no snack') : ''
        }));
        return choiceScreen('q-meals', options, draft.answers.meals || suggested, (value) => { draft.answers.meals = value; });
    }

    // Leftovers: yes is picked already.
    function leftoversScreen() {
        return choiceScreen('q-leftovers', null, draft.answers.leftovers || 'yes', (value) => { draft.answers.leftovers = value; });
    }

    // Allergies and never-eat: as many as apply, or the dashed "none" answer,
    // which moves on at once.
    function multiScreen(step) {
        const key = keyOf(step);
        const question = QUESTIONS[key];
        const grid = key === 'allergies';
        const out = key === 'avoid' ? avoidRuledOut(draft.answers.diet, draft.answers.allergies || []) : new Set();
        const options = question.options.filter((option) => !out.has(option.value));
        const offered = options.map((option) => option.value);
        const chosen = () => (Array.isArray(draft.answers[key]) ? draft.answers[key] : []).filter((value) => offered.includes(value));
        const noneOn = Array.isArray(draft.answers[key]) && chosen().length === 0 && draft.none[key] === true;
        const none = `<button type="button" class="intro-answer is-none${grid ? ' fq-none-wide' : ''}${noneOn ? ' is-on' : ''}" data-value="__none" aria-pressed="${noneOn}">
                <span class="intro-answer-text"><span class="intro-answer-label">${say(question.noneLabel)}</span></span>
            </button>`;
        return {
            top: true,
            body: `<div class="intro-chat">
                ${echoFor(step)}
                ${botMessage(step, question.title)}
                <p class="intro-hint">${say(question.hint)}</p>
                <div class="intro-answers${grid ? ' fq-grid' : ''}" role="group" aria-label="${escapeHtml(t(question.title))}">
                    ${grid ? none : ''}
                    ${answerButtons(options, (value) => chosen().includes(value))}
                    ${grid ? '' : none}
                </div>
                ${grid ? `<p class="fq-fine">${say("Check labels too if an allergy is severe: we can't see what a factory adds.")}</p>` : ''}
            </div>`,
            bar: `<button type="button" class="btn accent wide intro-main" id="fqNext"${chosen().length ? '' : ' disabled'}>${say('Continue')}</button>`,
            wire() {
                const next = main.querySelector('#fqNext');
                main.querySelector('.intro-answers').addEventListener('click', (event) => {
                    const button = event.target.closest('.intro-answer');
                    if (!button || moving) return;
                    const value = button.dataset.value;
                    if (value === '__none') {
                        moving = true;
                        draft.answers[key] = [];
                        draft.none[key] = true;
                        saveDraft();
                        main.querySelectorAll('.intro-answer').forEach((item) => {
                            item.classList.toggle('is-on', item === button);
                            item.setAttribute('aria-pressed', String(item === button));
                        });
                        later(() => advance(step), reduced ? 0 : 140);
                        return;
                    }
                    const list = chosen();
                    draft.answers[key] = list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
                    draft.none[key] = false;
                    saveDraft();
                    const on = draft.answers[key].includes(value);
                    button.classList.toggle('is-on', on);
                    button.setAttribute('aria-pressed', String(on));
                    const noneButton = main.querySelector('.intro-answer.is-none');
                    noneButton.classList.remove('is-on');
                    noneButton.setAttribute('aria-pressed', 'false');
                    next.disabled = draft.answers[key].length === 0;
                });
                next.addEventListener('click', () => {
                    if (chosen().length) advance(step);
                });
            }
        };
    }

    // Age, height and weight on one screen, in the units the phone uses
    // (intro.js bodyScreen).
    function bodyScreen() {
        const body = draft.body;
        if (!body.heightUnit) body.heightUnit = usesImperial() ? 'ft' : 'cm';
        if (!body.weightUnit) body.weightUnit = usesImperial() ? 'lbs' : 'kg';
        const seg = (name, units, on, label) => `
            <div class="seg intro-seg" role="group" aria-label="${escapeHtml(t(label))}" data-no-translate>
                ${units.map((unit) => `<button type="button" data-${name}="${unit}" class="${unit === on ? 'on' : ''}" aria-pressed="${unit === on}">${unit}</button>`).join('')}
            </div>`;
        const field = (id, unit, value, extra = '') => `
            <span class="intro-unit">
                <input class="intro-input" id="${id}" type="text" value="${escapeHtml(value ?? '')}" ${extra}>
                ${unit ? `<span class="intro-suffix" aria-hidden="true" data-no-translate>${unit}</span>` : ''}
            </span>`;
        const height = body.heightUnit === 'ft'
            ? `<div class="intro-pair">
                ${field('fqFt', 'ft', body.ft, `inputmode="numeric" pattern="[0-9]*" maxlength="1" aria-label="${escapeHtml(t('Feet'))}"`)}
                ${field('fqIn', 'in', body.in, `inputmode="decimal" maxlength="4" aria-label="${escapeHtml(t('Inches'))}"`)}
            </div>`
            : field('fqHeight', 'cm', body.height, 'inputmode="decimal" maxlength="5" aria-labelledby="fqHeightLabel"');
        return {
            top: true,
            body: `<div class="intro-chat">
                ${echoFor('q-body')}
                ${botMessage('q-body', 'A few numbers for your plan and your food targets.')}
                <div class="intro-fields">
                    <div class="intro-field">
                        <label class="intro-label" for="fqAge">${say('Age')}</label>
                        ${field('fqAge', '', body.age, 'inputmode="numeric" pattern="[0-9]*" maxlength="3"')}
                    </div>
                    <div class="intro-field">
                        <div class="intro-field-head"><span class="intro-label" id="fqHeightLabel">${say('Height')}</span>${seg('height', ['cm', 'ft'], body.heightUnit, 'Height unit')}</div>
                        ${height}
                    </div>
                    <div class="intro-field">
                        <div class="intro-field-head"><label class="intro-label" for="fqWeight">${say('Weight')}</label>${seg('weight', ['kg', 'lbs'], body.weightUnit, 'Weight unit')}</div>
                        ${field('fqWeight', body.weightUnit, body.weight, 'inputmode="decimal" maxlength="5" enterkeyhint="go"')}
                    </div>
                </div>
                <p class="intro-status status" id="fqStatus" role="status" aria-live="polite"></p>
            </div>`,
            bar: `<button type="button" class="btn accent wide intro-main" id="fqNext">${say('Continue')}</button>`,
            wire() {
                const keep = { fqAge: 'age', fqHeight: 'height', fqFt: 'ft', fqIn: 'in', fqWeight: 'weight' };
                main.querySelector('.intro-fields').addEventListener('input', (event) => {
                    const key = keep[event.target.id];
                    if (!key) return;
                    body[key] = event.target.value;
                    draft.bodyTouched = true;
                    saveDraft();
                });
                // Switching units carries the number across, so nothing typed is lost.
                main.querySelectorAll('[data-height]').forEach((button) => button.addEventListener('click', () => {
                    const unit = button.dataset.height;
                    if (unit === body.heightUnit) return;
                    const cm = bodyValues().heightCm;
                    if (unit === 'ft' && cm !== null) {
                        const fields = bodyFields({ heightCm: cm });
                        body.ft = fields.ft;
                        body.in = fields.in;
                    } else if (unit === 'cm' && cm !== null) {
                        body.height = String(Math.round(cm));
                    }
                    body.heightUnit = unit;
                    draft.bodyTouched = true;
                    saveDraft();
                    show('q-body', null);
                    main.querySelector(`[data-height="${unit}"]`).focus();
                }));
                main.querySelectorAll('[data-weight]').forEach((button) => button.addEventListener('click', () => {
                    const unit = button.dataset.weight;
                    if (unit === body.weightUnit) return;
                    const typed = numberIn(body.weight);
                    if (typed !== null) {
                        body.weight = String(unit === 'lbs' ? Math.round(typed * 2.20462) : Math.round((typed / 2.20462) * 10) / 10);
                    }
                    body.weightUnit = unit;
                    draft.bodyTouched = true;
                    saveDraft();
                    show('q-body', null);
                    main.querySelector(`[data-weight="${unit}"]`).focus();
                }));
                const submit = () => {
                    // What was filled in for them counts as typed once they
                    // move on from here.
                    draft.bodyTouched = true;
                    const values = bodyValues();
                    if (values.age === null || values.heightCm === null || values.weight === null) {
                        setStatus(t('Enter your age (13 to 100), your height and your weight.'), 'bad');
                        return;
                    }
                    saveDraft();
                    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
                    advance('q-body');
                };
                main.querySelector('#fqNext').addEventListener('click', submit);
                main.querySelector('#fqWeight').addEventListener('keydown', (event) => {
                    if (event.key === 'Enter') submit();
                });
            }
        };
    }

    // ---- the check screen ---------------------------------------------------------------
    // The targets, every answer as a row that opens its question, and what the
    // answers mean for the recipes (BroteinFoodEngine.pool).
    const ROWS = [
        { key: 'goal', label: 'Goal', opens: ['q-goal'] },
        { key: 'body', label: 'Body', opens: ['q-gender', 'q-body'] },
        { key: 'days', label: 'Training', opens: ['q-days'] },
        { key: 'diet', label: 'Diet', opens: ['q-diet'] },
        { key: 'allergies', label: 'Allergies', opens: ['q-allergies'] },
        { key: 'avoid', label: 'Never eat', opens: ['q-avoid'] },
        { key: 'time', label: 'Cooking time', opens: ['q-time'] },
        { key: 'meals', label: 'Meals', opens: ['q-meals'] },
        { key: 'leftovers', label: 'Leftovers', opens: ['q-leftovers'] }
    ];
    const MAINS = ['lunch', 'dinner'];

    function slotWord(slot) {
        const food = engine();
        const word = food && food.labels && food.labels.slotLower && food.labels.slotLower[slot];
        return t(word || slot);
    }

    // The answer that leaves out the most recipes, in words.
    function causeText(cause) {
        if (!cause) return '';
        const key = { diet: 'diet', allergy: 'allergies', avoid: 'avoid', time: 'time' }[cause.kind];
        if (!key) return '';
        return t(labelFor(key, cause.value));
    }

    function withCause(html, note) {
        const cause = causeText(note.cause);
        return cause ? `${html} ${say('Most are left out by: {cause}.', { cause })}` : html;
    }

    // The notes as cards: { tone: 'bad' | 'warn' | '', html }. `blocked` is
    // true when no lunch or dinner fits, and the week can't be built.
    function checkNotes(answers, targets) {
        const notes = [];
        let blocked = false;
        let pool = null;
        const food = engine();
        if (food && engineReady && typeof food.pool === 'function' && targets) {
            try {
                pool = food.pool(answers, targets);
            } catch (error) {
                console.warn('The recipe pool could not be worked out:', error);
            }
        }
        const list = pool && Array.isArray(pool.notes) ? pool.notes : [];
        const mainNone = list.filter((note) => note.kind === 'none' && MAINS.includes(note.slot));
        if (mainNone.length || (pool && pool.status === 'blocked')) {
            blocked = true;
            notes.push({ tone: 'bad', html: withCause(say("No lunch or dinner fits your answers yet, so we can't build a week."), mainNone[0] || {}) });
        }
        // Lunch and dinner share their recipes, so the same count for both is one note.
        const seen = new Set();
        list.forEach((note) => {
            if (!['repeats', 'thin', 'none'].includes(note.kind)) return;
            if (note.kind === 'none' && MAINS.includes(note.slot)) return;
            const id = `${note.kind}|${MAINS.includes(note.slot) ? 'main' : note.slot}|${note.count}`;
            if (seen.has(id)) return;
            seen.add(id);
            // The engine sends one note for both (main: true); two alike read as one too.
            const pair = MAINS.includes(note.slot) && (note.main === true || list.some((other) => other !== note && other.kind === note.kind && other.count === note.count && MAINS.includes(other.slot) && other.slot !== note.slot));
            const slot = pair ? listOf(MAINS.map(slotWord)) : slotWord(note.slot);
            const values = { n: number(note.count || 0), slot };
            const text = note.kind === 'repeats' ? 'Only {n} {slot} recipes fit your answers, so they repeat during the week.'
                : note.kind === 'thin' && note.count === 1 ? "Only 1 {slot} recipe fits your answers, so you'll see it most days."
                    : note.kind === 'thin' ? "Only {n} {slot} recipes fit your answers. You'll see the same ones most days."
                        : 'No {slot} fits your answers yet, so your plan leaves it out and shares its calories over the other meals.';
            notes.push({ tone: 'warn', html: withCause(say(text, values), note) });
        });
        const protein = list.find((note) => note.kind === 'protein');
        if (protein && protein.short > 0 && !blocked) {
            notes.push({ tone: 'warn', html: say('With these answers most days land about {n} g under your protein target.', { n: number(protein.short) }) });
        }
        if ((targets && targets.floor) || list.some((note) => note.kind === 'floor')) {
            notes.push({ tone: '', html: say('We kept you at {kcal} kcal. Going lower is something to do with a doctor.', { kcal: number(targets ? targets.kcal : 0) }) });
        }
        // Only a cut is kept small for under-18s; the others eat as anyone does.
        if ((targets && targets.teen && draft.goal === 'loss') || list.some((note) => note.kind === 'teen')) {
            notes.push({ tone: '', html: say('Under 18, we keep the cut small. Talk to a parent or a doctor before dieting.') });
        }
        if (answers.diet === 'halal') notes.push({ tone: '', html: say('Halal here means no pork or alcohol in the recipe. Buy halal meat.') });
        if (answers.diet === 'kosher') notes.push({ tone: '', html: say('Kosher here means no pork or shellfish, and no meat with dairy. Buy kosher meat and cheese.') });
        if (answers.allergies.length) notes.push({ tone: '', html: say('We leave out every recipe with your allergies. Check labels if an allergy is severe.') });
        return { notes, blocked };
    }

    function checkScreen() {
        const answers = finalAnswers();
        const targets = targetsNow();
        const { notes, blocked } = checkNotes(answers, targets);
        const rows = ROWS.map((row) => {
            let value = answerText(row.key, true);
            if (row.key === 'body') value = [t(labelFor('gender', draft.gender)), bodyLine()].filter(Boolean).join(' · ');
            return `<button type="button" class="fq-row" data-opens="${row.opens.join(' ')}">
                <span class="fq-row-label">${say(row.label)}</span>
                <span class="fq-row-value">${escapeHtml(keepUnits(value))}</span>
                <i class="ph ph-caret-right" aria-hidden="true"></i>
            </button>`;
        }).join('');
        const icon = { bad: 'ph-prohibit', warn: 'ph-warning' };
        const cards = notes.map((note) => `<p class="fq-note${note.tone ? ` is-${note.tone}` : ''}"><i class="ph ${icon[note.tone] || 'ph-info'}" aria-hidden="true"></i><span>${note.html}</span></p>`).join('');
        const edit = opts.mode === 'edit';
        return {
            top: true,
            body: `<div class="intro-head fq-head">
                    <h1 class="intro-title" tabindex="-1">${say('Your daily targets')}</h1>
                    ${targets ? `<p class="fq-targets">
                        <span>${say('{n} kcal', {}, { n: `<b>${escapeHtml(number(targets.kcal))}</b>` })}</span>
                        <span class="fq-protein">${say('{n} g protein', {}, { n: `<b>${escapeHtml(number(targets.protein))}</b>` })}</span>
                    </p>` : ''}
                    <p class="intro-sub">${say('Worked out from your body, your training and your goal.')}</p>
                </div>
                ${cards ? `<div class="fq-notes">${cards}</div>` : ''}
                <div class="fq-rows">${rows}</div>
                <p class="intro-fine">${say('Plans are for information, not medical advice. Talk to a doctor before you start a new routine.')}</p>`,
            bar: `<button type="button" class="btn accent wide intro-main" id="fqBuild"${blocked || !targets ? ' disabled' : ''}>${say(edit ? 'Save changes' : 'Build my week')}</button>
                <p class="intro-status status" id="fqStatus" role="status" aria-live="polite"></p>`,
            wire() {
                main.querySelector('.fq-rows').addEventListener('click', (event) => {
                    const row = event.target.closest('.fq-row');
                    if (!row || moving) return;
                    const opens = row.dataset.opens.split(' ');
                    editing = opens;
                    go(opens[0]);
                });
                main.querySelector('#fqBuild').addEventListener('click', () => {
                    if (blocked || !targets || busy) return;
                    show('building', 'next');
                });
                if (pendingError) {
                    setStatus(pendingError, 'bad');
                    pendingError = '';
                }
            }
        };
    }

    // ---- building ---------------------------------------------------------------------
    // Three lines tick in while the page saves the plan (onDone). Not a history
    // entry: Back stays here, and a failure goes back to the check screen.
    let pendingError = '';

    function buildingScreen() {
        const done = result();
        const targets = done.targets || { kcal: 0, protein: 0 };
        const lines = [
            say("Leaving out what you don't eat"),
            say('Sizing meals to {kcal} kcal a day', { kcal: number(targets.kcal) }),
            say('Getting {p} g protein into every day', { p: number(targets.protein) })
        ];
        return {
            body: `<div class="intro-building">
                <span class="intro-building-face">${avatar(56)}</span>
                <h1 class="intro-title" tabindex="-1">${say('Building your week')}</h1>
                <ol class="intro-build">${lines.map((line) => `<li><span class="intro-build-mark" aria-hidden="true"></span><span>${line}</span></li>`).join('')}</ol>
            </div>`,
            wire() {
                busy = true;
                const items = Array.from(main.querySelectorAll('.intro-build li'));
                if (reduced) {
                    items.forEach((item) => item.classList.add('is-shown', 'is-done'));
                } else {
                    items.forEach((item, index) => later(() => {
                        item.classList.add('is-shown');
                        if (index > 0) items[index - 1].classList.add('is-done');
                    }, index * 600));
                    later(() => items[items.length - 1].classList.add('is-done'), items.length * 600);
                }
                // The page saves at once; the screen stays until both are done.
                const shown = new Promise((resolve) => window.setTimeout(resolve, reduced ? 800 : 1800));
                let work;
                try {
                    work = Promise.resolve(typeof opts.onDone === 'function' ? opts.onDone(done) : undefined);
                } catch (error) {
                    work = Promise.reject(error);
                }
                const session = opts;
                work.then(() => ({ ok: true }), (error) => ({ ok: false, error }))
                    .then((outcome) => shown.then(() => outcome))
                    .then((outcome) => {
                        busy = false;
                        if (!isOpenNow || opts !== session) return;
                        if (outcome.ok) {
                            forgetDraft();
                            close();
                            return;
                        }
                        console.warn('Saving the food plan failed:', outcome.error);
                        const message = outcome.error && outcome.error.message ? String(outcome.error.message) : 'Something went wrong. Please try again.';
                        pendingError = t(message);
                        show('check', 'back');
                    });
            }
        };
    }

    const SCREENS = {
        'q-goal': simpleScreen('q-goal'),
        'q-days': simpleScreen('q-days'),
        'q-gender': simpleScreen('q-gender'),
        'q-body': bodyScreen,
        'q-diet': simpleScreen('q-diet'),
        'q-allergies': () => multiScreen('q-allergies'),
        'q-avoid': () => multiScreen('q-avoid'),
        'q-time': simpleScreen('q-time'),
        'q-meals': mealsScreen,
        'q-leftovers': leftoversScreen,
        check: checkScreen,
        building: buildingScreen
    };

    // ---- opening and closing ---------------------------------------------------------------
    // The draft for this open: the one on the phone when it is this member's
    // and this mode's, else one filled in from what the page knows.
    function startDraft() {
        const saved = readDraft(opts.uid, opts.mode);
        const fresh = {
            v: 1, uid: opts.uid, mode: opts.mode, step: null,
            answers: {}, none: { allergies: false, avoid: false },
            body: bodyFields(known.body), bodyTouched: false,
            goal: known.goal, days: known.days, gender: known.gender, at: Date.now()
        };
        // Edit opens with everything as it is saved.
        const stored = opts.answers;
        if (opts.mode === 'edit' && stored && typeof stored === 'object') {
            fresh.answers = {
                diet: QUESTIONS.diet.options.some((option) => option.value === stored.diet) ? stored.diet : 'everything',
                // A single value still counts, so "No allergies" is only ticked when there were none.
                allergies: stored.allergies == null ? [] : [].concat(stored.allergies).map(String),
                avoid: stored.avoid == null ? [] : [].concat(stored.avoid).map(String),
                time: [15, 30, 60, 0].includes(Number(stored.time)) ? String(Number(stored.time)) : '30',
                meals: Number(stored.meals) === 3 ? '3' : '4',
                leftovers: stored.leftovers === false ? 'no' : 'yes'
            };
            fresh.none = { allergies: fresh.answers.allergies.length === 0, avoid: fresh.answers.avoid.length === 0 };
        }
        if (!saved) {
            draftStored = false;
            return fresh;
        }
        draftStored = true;
        return {
            ...fresh,
            ...saved,
            answers: { ...fresh.answers, ...(saved.answers || {}) },
            none: { ...fresh.none, ...(saved.none || {}) },
            body: saved.bodyTouched ? { ...fresh.body, ...(saved.body || {}) } : fresh.body,
            goal: saved.goal || fresh.goal,
            days: saved.days || fresh.days,
            gender: saved.gender || fresh.gender
        };
    }

    // What the page passed in, tidied: unknown is null.
    function cleanKnown(given) {
        const value = given || {};
        const days = Number(value.days);
        const body = value.body && typeof value.body === 'object' ? value.body : null;
        return {
            goal: FROM_WORKOUT[value.goal] || null,
            days: days >= 1 && days <= 7 ? String(days) : days === 0 && value.days !== null && value.days !== undefined ? '1' : null,
            gender: value.gender === 'male' || value.gender === 'female' ? value.gender : null,
            body: body ? {
                age: Number(body.age) > 0 ? Number(body.age) : null,
                heightCm: Number(body.heightCm) > 0 ? Number(body.heightCm) : null,
                weight: Number(body.weight) > 0 ? Number(body.weight) : null,
                weightUnit: body.weightUnit === 'lbs' ? 'lbs' : 'kg'
            } : null
        };
    }

    function open(options) {
        layer = document.getElementById('foodQuestions');
        if (!layer) {
            console.error('food-questions.js: #foodQuestions is missing from the page.');
            return;
        }
        if (isOpenNow) finish();
        opts = { mode: 'new', uid: '', name: '', answers: null, ...(options || {}) };
        if (!['new', 'finish', 'edit'].includes(opts.mode)) opts.mode = 'new';
        known = cleanKnown(opts.known);
        // The questions this member sees, fixed now so "3 of 8" never jumps.
        flow = STEPS.filter(({ key }) => {
            if (key === 'goal') return !known.goal;
            if (key === 'days') return !known.days;
            if (key === 'gender') return !known.gender;
            if (key === 'body') return !bodyComplete(known.body);
            return opts.mode !== 'edit';
        }).map((entry) => entry.step);
        draft = startDraft();
        editing = null;
        moving = false;
        busy = false;
        pendingError = '';
        lastFill = 0;
        opener = document.activeElement;

        layer.innerHTML = '<div class="intro fq" id="fqMain"></div>';
        main = layer.querySelector('#fqMain');
        layer.setAttribute('role', 'dialog');
        layer.setAttribute('aria-modal', 'true');
        layer.setAttribute('aria-label', t('Food plan'));
        layer.hidden = false;
        document.documentElement.classList.add('in-food-questions');
        isOpenNow = true;
        document.addEventListener('keydown', onKey);
        document.addEventListener('languagechange', onLanguage);

        // Where to start: edit on the check screen, a draft where it stopped,
        // otherwise the first question still without an answer.
        const order = FLOW();
        let start = opts.mode === 'edit' ? 'check' : order.includes(draft.step) ? draft.step : order[0];
        if (start === 'building') start = 'check';
        // A reload inside the questions keeps their history entries.
        const inside = history.state && history.state.foodQ;
        if (inside) history.replaceState(stateFor(start, depthNow()), '');
        else history.pushState(stateFor(start, 1), '');

        // The check screen needs the recipes: wait for them (the plan page has
        // usually loaded them already), then draw it again with its notes.
        const food = engine();
        engineReady = false;
        const ready = food && typeof food.ready === 'function' ? Promise.resolve().then(() => food.ready()) : Promise.reject(new Error('food-plan-engine.js is missing'));
        const session = opts;
        ready.then(() => {
            engineReady = true;
        }, (error) => {
            console.warn('The recipes did not load for the questions:', error);
        }).then(() => {
            if (isOpenNow && opts === session && current === 'check') show('check', null);
            // The violet look's strip: the photos, now the recipes are here.
            const strip = VIOLET && isOpenNow && opts === session && main && main.querySelector('.fq-collage');
            if (strip && engineReady) strip.outerHTML = collage(current);
        });
        show(start, null);
    }

    // Hide the layer and put the page back as it was.
    function finish() {
        if (!isOpenNow) return;
        isOpenNow = false;
        stopTimers();
        if (barWatcher) barWatcher.disconnect();
        document.removeEventListener('keydown', onKey);
        document.removeEventListener('languagechange', onLanguage);
        document.documentElement.classList.remove('in-food-questions');
        layer.hidden = true;
        layer.innerHTML = '';
        main = null;
        current = null;
        editing = null;
        busy = false;
        if (opener && document.contains(opener) && typeof opener.focus === 'function') opener.focus({ preventScroll: true });
        opener = null;
    }

    // Closes the questions and walks back their history entries, so the
    // page's history is as it was. The page calls this too; it is safe twice.
    function close() {
        if (!isOpenNow) return;
        const depth = depthNow();
        finish();
        if (depth > 0) {
            walkingBack = true;
            history.go(-depth);
        }
    }

    // Closed without finishing: X, Back on the first screen, Escape. An edit
    // that was not saved is let go; new and finish keep their draft, so
    // "Carry on" opens on the same question.
    function cancel() {
        const done = opts && opts.onClose;
        if (opts && opts.mode === 'edit') forgetDraft();
        close();
        if (typeof done === 'function') done();
    }

    const isOpen = () => isOpenNow;

    // For the plan page's "Carry on": is there a draft for this member?
    function hasDraft(uid, mode = 'new') {
        return Boolean(readDraft(uid, mode));
    }

    window.addEventListener('popstate', onPopState);
    window.BroteinFoodQuestions = Object.freeze({ open, close, isOpen, hasDraft });
})();
