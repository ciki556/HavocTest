// The intro (index.html): what someone new sees when they open Brotein, one
// screen at a time, like an app.
//
//   code      the access code, first, while Brotein is in testing
//   relock    the code again for an account that is not saved yet, after a
//             break (the automatic logout sends it here instead of logging out)
//   welcome   what Brotein does: Build my plan, or log in
//   q-name ... q-body   nine questions, one to a screen, as a chat: Brotein
//             asks in a bubble, your last answer sits above as your own
//   building  a short "building your plan" moment
//   preview   the week the answers make
//   paywall   the 7-day free trial, yearly or monthly. It cannot be skipped:
//             starting it makes the account and saves the answers and the plan
//   save      saving the new account with Google or an email, or Later
//
// The answers stay on the phone (localStorage brotein_intro) until the trial
// starts, so a questionnaire nobody finishes leaves nothing on the server, and
// an app that iOS closed in the background opens on the same question. The
// account is a Supabase anonymous account (account.js); gate.js keeps it on
// this page until the trial and the plan are saved.
(function () {
    const main = document.getElementById('main');
    if (!main) return;

    const db = window.broteinSupabase;
    const Q = window.BroteinPlanQuestions;
    const DRAFT_KEY = 'brotein_intro';
    const LOCK_KEY = 'brotein_access_lock';
    const CURRENT_USER_KEY = 'brotein_current_user';
    const TRIAL_DAYS = 7;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);
    const language = () => (window.BroteinI18n ? window.BroteinI18n.getLanguage() : document.documentElement.lang || 'en');
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    // A sentence, translated and escaped, with its values put in (escaped too,
    // so a name can never turn into markup). `markup` values go in as they are.
    function say(text, values = {}, markup = {}) {
        let html = escapeHtml(t(text));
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
    const $ = (id) => document.getElementById(id);

    // ---- the questions --------------------------------------------------------
    // The nine screens in order and the answer each one sets. The wording of
    // the plan questions comes from plan-questions.js, so plan.html and the
    // intro ask the same thing; the reactions and the name, gender and body
    // screens are the intro's own.
    const QUESTION_STEPS = [
        { step: 'q-name', key: 'name' },
        { step: 'q-goal', key: 'goal' },
        { step: 'q-experience', key: 'experience' },
        { step: 'q-days', key: 'days' },
        { step: 'q-minutes', key: 'sessionMinutes' },
        { step: 'q-place', key: 'equipment' },
        { step: 'q-injuries', key: 'injuries' },
        { step: 'q-gender', key: 'gender' },
        { step: 'q-body', key: 'body' }
    ];
    // Every screen with a place in the order Back walks through. "building"
    // is no history entry: Back from the plan goes to the last question.
    const FLOW = ['welcome', ...QUESTION_STEPS.map((entry) => entry.step), 'preview', 'paywall'];
    // Where the app may open again after iOS closed it.
    const RESUMABLE = FLOW.slice(1);
    // Only these questions show their hint under the bubble; the others say
    // enough in their answers.
    const HINTED = ['days', 'sessionMinutes', 'equipment', 'injuries'];

    const GENDER = {
        id: 'gender',
        title: 'Plans are shaped a little differently for men and women. Which are you?',
        options: [{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]
    };

    const REACTIONS = {
        'q-name': () => say("Let's build your week."),
        'q-goal': () => say('Nice to meet you, {name}.', { name: draft.answers.name }),
        'q-days': () => say('Good to know.'),
        'q-body': () => say('Last one, {name}.', { name: draft.answers.name })
    };

    function questionFor(key) {
        return key === 'gender' ? GENDER : Q.byId(key);
    }

    function labelFor(key, value) {
        const question = questionFor(key);
        const option = question && question.options.find((item) => item.value === String(value));
        return option ? option.label : String(value ?? '');
    }

    // ---- the draft ------------------------------------------------------------
    //   { v: 1, step, answers: { name, goal, experience, days, sessionMinutes,
    //     equipment, injuries, gender }, body: { age, height, heightUnit, ft, in,
    //     weight, weightUnit }, plan: 'yearly' | 'monthly', ref, user, at }
    function emptyDraft() {
        return { v: 1, step: 'welcome', answers: {}, body: {}, plan: 'yearly', ref: null, user: null, at: Date.now() };
    }

    function readDraft() {
        try {
            const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
            if (saved && saved.v === 1 && saved.answers && typeof saved.answers === 'object') {
                return { ...emptyDraft(), ...saved, body: saved.body || {} };
            }
        } catch (error) {
            // Not ours, or no storage: start again.
        }
        return null;
    }

    let draft = readDraft() || emptyDraft();

    function saveDraft() {
        draft.at = Date.now();
        try {
            localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
        } catch (error) {
            // Private mode: the answers last as long as the page does.
        }
    }

    function forgetDraft() {
        try { localStorage.removeItem(DRAFT_KEY); } catch (error) { /* no storage */ }
    }

    // A number typed in a field, or null. A comma works as the decimal point.
    function numberIn(value) {
        const text = String(value ?? '').trim().replace(',', '.');
        if (!text) return null;
        const number = Number(text);
        return Number.isFinite(number) ? number : null;
    }

    const usesImperial = () => /^en-US$/i.test(navigator.language || '');

    // What q-body holds, checked: null for anything missing or out of range.
    // Height ends up in cm and weight in kg for the plan; the profile keeps
    // the weight in the unit it was typed in, as Settings does.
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
            weightKg: weight === null ? null : weightUnit === 'lbs' ? Math.round((weight / 2.20462) * 10) / 10 : weight
        };
    }

    // The answers as plan-engine.js reads them.
    function engineAnswers() {
        const answers = draft.answers;
        const body = bodyValues();
        return {
            name: answers.name,
            goal: answers.goal,
            experience: answers.experience,
            days: answers.days,
            sessionMinutes: answers.sessionMinutes,
            equipment: answers.equipment,
            injuries: Array.isArray(answers.injuries) ? answers.injuries : [],
            gender: answers.gender,
            age: body.age,
            height: body.heightCm,
            weight: body.weightKg
        };
    }

    // The first question still without an answer, or null when all are in.
    function firstMissing() {
        const answers = draft.answers;
        for (const { step, key } of QUESTION_STEPS) {
            if (key === 'body') {
                const body = bodyValues();
                if (body.age === null || body.heightCm === null || body.weight === null) return step;
            } else if (key === 'injuries') {
                if (!Array.isArray(answers.injuries)) return step;
            } else if (!answers[key]) {
                return step;
            }
        }
        return null;
    }

    // ---- small helpers ----------------------------------------------------------
    function weekdayNames(style) {
        try {
            const format = new Intl.DateTimeFormat(language(), { weekday: style });
            // 1 January 2024 was a Monday: the week starts there, as Calendar's does.
            return Array.from({ length: 7 }, (_, index) => format.format(new Date(2024, 0, 1 + index)));
        } catch (error) {
            return style === 'narrow' ? ['M', 'T', 'W', 'T', 'F', 'S', 'S'] : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
        }
    }

    function shortDate(value) {
        const date = value instanceof Date ? value : new Date(value);
        try {
            // Kept on one line: "27." and "Okt." apart read badly.
            return date.toLocaleDateString(language(), { month: 'short', day: 'numeric' }).replace(/ /g, ' ');
        } catch (error) {
            return date.toDateString();
        }
    }

    function memberName() {
        try {
            const user = JSON.parse(localStorage.getItem(CURRENT_USER_KEY) || 'null');
            return user && user.name ? String(user.name) : '';
        } catch (error) {
            return '';
        }
    }

    // Safari on an iPhone or iPad, not yet opened from the Home Screen.
    function iosBrowser() {
        const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        const standalone = navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
        return ios && !standalone;
    }

    function setStatus(message, kind = '') {
        const line = $('introStatus');
        if (!line) return;
        line.textContent = message || '';
        line.className = 'intro-status status' + (kind ? ' ' + kind : '');
    }

    const avatar = (size = 32) => `<img class="intro-avatar" src="broteinico-192.png" alt="" width="${size}" height="${size}" decoding="async">`;
    const logo = () => '<img class="intro-logo" src="broteinlogo.png?v=1" alt="Brotein" height="28" decoding="async">';

    // ---- moving between screens ---------------------------------------------------
    let current = null;
    let moving = false;
    let busy = false;
    let accountMade = false;
    let builtPlan = null;
    let trialEndsAt = null;
    let lastFill = 0;
    let timers = [];

    function later(callback, ms) {
        timers.push(window.setTimeout(callback, ms));
    }

    function stopTimers() {
        timers.forEach((timer) => window.clearTimeout(timer));
        timers = [];
    }

    const depthNow = () => (history.state && Number(history.state.introDepth)) || 0;

    // Forward: a new history entry, so the phone's Back and the browser's
    // come back here. The address does not change.
    function go(step) {
        history.pushState({ introStep: step, introDepth: depthNow() + 1 }, '');
        show(step, 'next');
    }

    // In place of the screen on show now (no new history entry).
    function swap(step, direction = 'next') {
        history.replaceState({ introStep: step, introDepth: depthNow() }, '');
        show(step, direction);
    }

    function previousOf(step) {
        return step === 'building' ? 'q-body' : FLOW[FLOW.indexOf(step) - 1] || null;
    }

    // The Back button in the top bar does what the phone's Back does, and
    // after a reload, when there is no entry behind this one, it steps back
    // in place.
    function back() {
        if (moving || busy) return;
        if (history.state && history.state.introStep === current && depthNow() > 0) {
            history.back();
            return;
        }
        const previous = previousOf(current);
        if (!previous) return;
        history.replaceState({ introStep: previous, introDepth: 0 }, '');
        show(previous, 'back');
    }

    window.addEventListener('popstate', (event) => {
        const step = event.state && event.state.introStep;
        // Once the account exists the questions are behind it for good, and the
        // code screens lead nowhere back: stay where we are.
        if (accountMade || current === 'save' || current === 'relock' || current === 'code') {
            history.pushState({ introStep: current, introDepth: depthNow() + 1 }, '');
            return;
        }
        // "building" stands on the last question's entry, so the phone's Back
        // from it lands one question too far: put that entry back and show it.
        if (current === 'building' && FLOW.indexOf(step) < FLOW.indexOf('q-body')) {
            history.pushState({ introStep: 'q-body', introDepth: depthNow() + 1 }, '');
            show('q-body', 'back');
            return;
        }
        if (!step || !FLOW.includes(step) || step === current) return;
        const from = current === 'building' ? FLOW.indexOf('preview') : FLOW.indexOf(current);
        show(step, FLOW.indexOf(step) < from ? 'back' : 'next');
    });

    // The first screen on load: no slide, and a reload keeps the history entry.
    function open(step) {
        const same = history.state && history.state.introStep === step;
        history.replaceState({ introStep: step, introDepth: same ? depthNow() : 0 }, '');
        show(step, null);
    }

    function show(step, direction) {
        // A screen needs the answers before it: send it to the first one missing.
        const missing = FLOW.includes(step) || step === 'building' ? firstMissing() : null;
        if (missing && (step === 'building' || FLOW.indexOf(step) > FLOW.indexOf(missing))) step = missing;

        stopTimers();
        moving = false;
        current = step;
        if (RESUMABLE.includes(step) && !accountMade) {
            draft.step = step;
            saveDraft();
        }

        const screen = SCREENS[step]();
        const fill = topFill(step);
        main.className = `intro intro-at-${step}`;
        main.innerHTML = (screen.top ? topBar(step) : '')
            + `<div class="intro-body${screen.wide ? '' : ' intro-col'}">${screen.body}</div>`
            + (screen.bar ? `<div class="intro-bar"><div class="intro-bar-in">${screen.bar}</div></div>` : '');

        const backButton = main.querySelector('.intro-back');
        if (backButton) backButton.addEventListener('click', back);
        if (screen.wire) screen.wire();
        watchBar();

        // At the top at once: brotein.css makes the page scroll smoothly.
        try {
            window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
        } catch (error) {
            window.scrollTo(0, 0);
        }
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
        if (window.BroteinPrice && main.querySelector('[data-local-price]')) window.BroteinPrice.refresh(main);
    }

    // ---- the bars ---------------------------------------------------------------
    function questionNumber(step) {
        const index = QUESTION_STEPS.findIndex((entry) => entry.step === step);
        return index === -1 ? null : index + 1;
    }

    // How full the progress bar is: a tenth per question, full on the plan.
    function topFill(step) {
        const number = questionNumber(step);
        if (number) return number / (QUESTION_STEPS.length + 1);
        return step === 'preview' || step === 'paywall' ? 1 : null;
    }

    function topBar(step) {
        const number = questionNumber(step);
        const total = QUESTION_STEPS.length;
        return `<header class="intro-top"><div class="intro-top-in">
            <button type="button" class="intro-back" aria-label="${escapeHtml(t('Back'))}"><i class="ph ph-arrow-left" aria-hidden="true"></i></button>
            <div class="intro-progress" role="progressbar" aria-label="${escapeHtml(t('Progress'))}" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${number || total}"><span style="--p:${lastFill}"></span></div>
            ${number ? `<span class="intro-step">${say('{n} of {total}', { n: number, total })}</span>` : ''}
        </div></header>`;
    }

    // The content keeps clear of the bottom bar, however tall it gets.
    const barWatcher = 'ResizeObserver' in window
        ? new ResizeObserver((entries) => entries.forEach((entry) => {
            main.style.setProperty('--intro-bar-h', `${entry.target.offsetHeight}px`);
        }))
        : null;

    function watchBar() {
        if (barWatcher) barWatcher.disconnect();
        const bar = main.querySelector('.intro-bar');
        main.style.setProperty('--intro-bar-h', bar ? `${bar.offsetHeight}px` : '0px');
        if (bar && barWatcher) barWatcher.observe(bar);
    }

    // ---- the chat ---------------------------------------------------------------
    // Your last answer, as your own bubble above Brotein's next message.
    function echoFor(step) {
        const index = QUESTION_STEPS.findIndex((entry) => entry.step === step);
        const previous = QUESTION_STEPS[index - 1];
        if (!previous) return '';
        const answers = draft.answers;
        if (previous.key === 'name') return `<p class="intro-me" data-no-translate>${escapeHtml(answers.name)}</p>`;
        let text;
        if (previous.key === 'injuries') {
            const list = Array.isArray(answers.injuries) ? answers.injuries : [];
            text = list.length ? list.map((value) => t(labelFor('injuries', value))).join(', ') : t('No injuries');
        } else {
            text = t(labelFor(previous.key, answers[previous.key]));
        }
        return `<p class="intro-me">${escapeHtml(text)}</p>`;
    }

    function botMessage(step, title) {
        const reaction = REACTIONS[step] ? `<p class="intro-react">${REACTIONS[step]()}</p>` : '';
        return `<div class="intro-bot">${avatar()}<div class="intro-bubble">${reaction}<h1 class="intro-q" tabindex="-1">${escapeHtml(t(title))}</h1></div></div>`;
    }

    function answerButtons(question, isOn) {
        return question.options.map((option) => `
            <button type="button" class="intro-answer${isOn(option.value) ? ' is-on' : ''}" data-value="${escapeHtml(option.value)}" aria-pressed="${isOn(option.value)}">
                <span class="intro-answer-text">
                    <span class="intro-answer-label">${escapeHtml(t(option.label))}</span>
                    ${option.note ? `<span class="intro-answer-note">${escapeHtml(t(option.note))}</span>` : ''}
                </span>
            </button>`).join('');
    }

    function nextOf(step) {
        return FLOW[FLOW.indexOf(step) + 1];
    }

    // One tap answers and moves on; the choice shows as your bubble next.
    function choiceScreen(step, key) {
        const question = questionFor(key);
        const chosen = draft.answers[key];
        const hint = HINTED.includes(key) && question.hint ? `<p class="intro-hint">${escapeHtml(t(question.hint))}</p>` : '';
        return {
            top: true,
            body: `<div class="intro-chat">
                ${echoFor(step)}
                ${botMessage(step, question.title)}
                ${hint}
                <div class="intro-answers" role="group" aria-label="${escapeHtml(t(question.title))}">
                    ${answerButtons(question, (value) => String(chosen) === value)}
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
                    draft.answers[key] = button.dataset.value;
                    saveDraft();
                    later(() => go(nextOf(step)), reduced ? 0 : 140);
                });
            }
        };
    }

    // ---- the screens ----------------------------------------------------------------
    function codeScreen(relock) {
        const name = relock ? memberName() : '';
        const title = !relock ? say('Enter the access code') : name ? say('Welcome back, {name}.', { name }) : say('Welcome back.');
        const lead = relock
            ? 'Brotein is in testing, so the access code is asked again after a break. Your plan and progress are safe.'
            : 'Brotein is in testing. Enter the code you were given to continue.';
        return {
            body: `<div class="intro-code">
                ${logo()}
                <h1 class="intro-title" tabindex="-1">${title}</h1>
                <p class="intro-lead">${say(lead)}</p>
                <label class="intro-label" for="introCode">${say('Access code')}</label>
                <input class="intro-input intro-code-input" id="introCode" name="accessCode" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="one-time-code" placeholder="000000" enterkeyhint="go">
                <p class="intro-status status" id="introStatus" role="status" aria-live="polite"></p>
                ${relock ? '' : homeScreenCard()}
            </div>`,
            bar: `<button type="button" class="btn accent wide intro-main" id="introNext">${say('Continue')}</button>
                ${relock ? '' : `<a class="intro-alt" href="login.html">${say('I already have an account')}</a>`}`,
            wire() {
                const input = $('introCode');
                const button = $('introNext');
                const lock = (until) => {
                    input.disabled = true;
                    button.disabled = true;
                    setStatus(t('Too many wrong codes. Try again in 15 minutes.'), 'bad');
                    later(() => show(current, null), Math.max(0, until - Date.now()) + 100);
                };
                const lockedUntil = (() => {
                    try {
                        const saved = JSON.parse(localStorage.getItem(LOCK_KEY) || 'null');
                        return saved && saved.until > Date.now() ? saved.until : 0;
                    } catch (error) {
                        return 0;
                    }
                })();
                if (lockedUntil) lock(lockedUntil);

                const submit = () => {
                    if (button.disabled) return;
                    const code = input.value.replace(/\D/g, '');
                    if (code.length !== 6) {
                        setStatus(t('Enter the 6-digit code.'), 'bad');
                        input.focus();
                        return;
                    }
                    const result = window.BroteinAccess ? window.BroteinAccess.attempt(code) : { ok: false };
                    if (result.ok) {
                        if (relock) location.replace(relockNext());
                        else swap(RESUMABLE.includes(draft.step) ? draft.step : 'welcome');
                        return;
                    }
                    input.value = '';
                    if (result.lockedUntil) {
                        lock(result.lockedUntil);
                        return;
                    }
                    setStatus(t('That code is not right.'), 'bad');
                    input.focus();
                };
                button.addEventListener('click', submit);
                input.addEventListener('keydown', (event) => {
                    if (event.key === 'Enter') submit();
                });
                const how = $('introHow');
                if (how) how.addEventListener('click', () => openHomeScreenSheet(how));
            }
        };
    }

    // Where the relock screen goes back to: the page the automatic logout came
    // from, when it is one of ours, or Home.
    function relockNext() {
        const next = new URLSearchParams(location.search).get('next') || '';
        const ours = /^[a-z0-9-]+\.html(\?[^#\s]*)?(#[^\s]*)?$/i.test(next) && !/^(index|login)\.html/i.test(next);
        return ours ? next : 'home.html';
    }

    function welcomeScreen() {
        const training = [true, true, false, true, true, false, false];
        let session = 0;
        const week = weekdayNames('narrow').map((name, index) => `
            <span class="intro-wk${training[index] ? ' is-on' : ''}"><i>${training[index] ? ++session : ''}</i><small data-no-translate>${escapeHtml(name)}</small></span>`).join('');
        const ios = homeScreenCard();
        return {
            body: `<div class="intro-welcome">
                ${logo()}
                <div class="intro-picture" aria-hidden="true">
                    <div class="intro-weekdemo">${week}</div>
                </div>
                <div class="intro-welcome-main">
                    <h1 class="display intro-hero" tabindex="-1">${say('Less thinking, more lifting.')}</h1>
                    <p class="lead">${say('Answer nine quick questions and get a training week built around your goal, your kit and your time.')}</p>
                    ${ios}
                </div>
            </div>`,
            bar: `<button type="button" class="btn accent wide intro-main" id="introNext">${say('Build my plan')}</button>
                <a class="intro-alt" href="login.html">${say('I already have an account')}</a>`,
            wire() {
                $('introNext').addEventListener('click', () => go('q-name'));
                const how = $('introHow');
                if (how) how.addEventListener('click', () => openHomeScreenSheet(how));
            }
        };
    }

    // Safari on an iPhone: add to the Home Screen first. The app keeps its own
    // storage, so the code and the account typed in Safari are not in it.
    function homeScreenCard() {
        return iosBrowser() ? `
            <div class="intro-ios">
                <i class="ph ph-hand-tap" aria-hidden="true"></i>
                <div>
                    <p>${say('On iPhone? Add Brotein to your Home Screen first, so it opens like an app and keeps you logged in.')}</p>
                    <button type="button" class="link intro-ios-how" id="introHow">${say('Show me how')}</button>
                </div>
            </div>` : '';
    }

    // Safari and the Home Screen app keep their own storage on iOS: an account
    // made in Safari is not in the app. So the intro asks to add it first.
    function openHomeScreenSheet(opener) {
        let sheet = $('introHomeScreen');
        if (!sheet) {
            sheet = document.createElement('div');
            sheet.id = 'introHomeScreen';
            sheet.className = 'sheet';
            sheet.setAttribute('role', 'dialog');
            sheet.setAttribute('aria-modal', 'true');
            sheet.setAttribute('aria-labelledby', 'introHomeScreenTitle');
            sheet.innerHTML = `<div class="sheet-card intro-a2hs">
                <h3 id="introHomeScreenTitle">${say('Add Brotein to your Home Screen')}</h3>
                <ol>
                    <li><span>${say('Tap the Share button at the bottom of Safari.')}</span><i class="ph ph-export" aria-hidden="true"></i></li>
                    <li><span>${say('Choose Add to Home Screen.')}</span><i class="ph ph-plus-square" aria-hidden="true"></i></li>
                    <li><span>${say('Open Brotein from your Home Screen and start there.')}</span></li>
                </ol>
                <div class="sheet-actions"><button type="button" class="btn accent wide" data-action="cancel">${say('Got it')}</button></div>
            </div>`;
            document.body.appendChild(sheet);
            const close = () => {
                sheet.classList.remove('is-open');
                const how = $('introHow');
                if (how) how.focus();
            };
            sheet.addEventListener('click', (event) => {
                if (event.target === sheet || event.target.closest('[data-action="cancel"]')) close();
            });
            document.addEventListener('keydown', (event) => {
                if (event.key === 'Escape' && sheet.classList.contains('is-open')) close();
            });
        }
        sheet.classList.add('is-open');
        sheet.querySelector('[data-action="cancel"]').focus();
    }

    function nameScreen() {
        return {
            top: true,
            body: `<div class="intro-chat">
                ${botMessage('q-name', 'What should we call you?')}
                <div class="intro-fields">
                    <label class="hide" for="introName">${say('Your name')}</label>
                    <input class="intro-input" id="introName" type="text" autocomplete="given-name" autocapitalize="words" spellcheck="false" maxlength="40" placeholder="${escapeHtml(t('Your first name'))}" enterkeyhint="next" value="${escapeHtml(draft.answers.name || '')}">
                </div>
                <p class="intro-status status" id="introStatus" role="status" aria-live="polite"></p>
            </div>`,
            bar: `<button type="button" class="btn accent wide intro-main" id="introNext">${say('Continue')}</button>`,
            wire() {
                const input = $('introName');
                input.addEventListener('input', () => {
                    draft.answers.name = input.value;
                    saveDraft();
                });
                const submit = () => {
                    const name = input.value.trim().slice(0, 40);
                    if (!name) {
                        setStatus(t('Enter your name.'), 'bad');
                        input.focus();
                        return;
                    }
                    if (typeof window.containsProfanity === 'function' && window.containsProfanity(name)) {
                        setStatus(t('Choose a different name: inappropriate words are not allowed.'), 'bad');
                        input.focus();
                        return;
                    }
                    draft.answers.name = name;
                    saveDraft();
                    input.blur();
                    go('q-goal');
                };
                $('introNext').addEventListener('click', submit);
                input.addEventListener('keydown', (event) => {
                    if (event.key === 'Enter') submit();
                });
            }
        };
    }

    // Injuries: as many as apply, or "No injuries", which moves on at once.
    function injuriesScreen() {
        const question = Q.byId('injuries');
        const chosen = () => (Array.isArray(draft.answers.injuries) ? draft.answers.injuries : []);
        const noneOn = Array.isArray(draft.answers.injuries) && draft.answers.injuries.length === 0 && draft.noInjuries === true;
        return {
            top: true,
            body: `<div class="intro-chat">
                ${echoFor('q-injuries')}
                ${botMessage('q-injuries', question.title)}
                <p class="intro-hint">${say(question.hint)}</p>
                <div class="intro-answers" role="group" aria-label="${escapeHtml(t(question.title))}">
                    ${answerButtons(question, (value) => chosen().includes(value))}
                    <button type="button" class="intro-answer is-none${noneOn ? ' is-on' : ''}" data-value="__none" aria-pressed="${noneOn}">
                        <span class="intro-answer-text"><span class="intro-answer-label">${say(question.noneLabel)}</span></span>
                    </button>
                </div>
            </div>`,
            bar: `<button type="button" class="btn accent wide intro-main" id="introNext"${chosen().length ? '' : ' disabled'}>${say('Continue')}</button>`,
            wire() {
                const next = $('introNext');
                main.querySelector('.intro-answers').addEventListener('click', (event) => {
                    const button = event.target.closest('.intro-answer');
                    if (!button || moving) return;
                    const value = button.dataset.value;
                    if (value === '__none') {
                        moving = true;
                        draft.answers.injuries = [];
                        draft.noInjuries = true;
                        saveDraft();
                        main.querySelectorAll('.intro-answer').forEach((item) => {
                            item.classList.toggle('is-on', item === button);
                            item.setAttribute('aria-pressed', String(item === button));
                        });
                        later(() => go('q-gender'), reduced ? 0 : 140);
                        return;
                    }
                    const list = chosen();
                    draft.answers.injuries = list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
                    draft.noInjuries = false;
                    saveDraft();
                    const on = draft.answers.injuries.includes(value);
                    button.classList.toggle('is-on', on);
                    button.setAttribute('aria-pressed', String(on));
                    const none = main.querySelector('.intro-answer.is-none');
                    none.classList.remove('is-on');
                    none.setAttribute('aria-pressed', 'false');
                    next.disabled = draft.answers.injuries.length === 0;
                });
                next.addEventListener('click', () => {
                    if (chosen().length) go('q-gender');
                });
            }
        };
    }

    // Age, height and weight on one screen, in the units the phone uses.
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
                ${field('introFt', 'ft', body.ft, `inputmode="numeric" pattern="[0-9]*" maxlength="1" aria-label="${escapeHtml(t('Feet'))}"`)}
                ${field('introIn', 'in', body.in, `inputmode="decimal" maxlength="4" aria-label="${escapeHtml(t('Inches'))}"`)}
            </div>`
            : field('introHeight', 'cm', body.height, 'inputmode="decimal" maxlength="5" aria-labelledby="introHeightLabel"');
        return {
            top: true,
            body: `<div class="intro-chat">
                ${echoFor('q-body')}
                ${botMessage('q-body', 'A few numbers for your plan and your food targets.')}
                <div class="intro-fields">
                    <div class="intro-field">
                        <label class="intro-label" for="introAge">${say('Age')}</label>
                        ${field('introAge', '', body.age, 'inputmode="numeric" pattern="[0-9]*" maxlength="3"')}
                    </div>
                    <div class="intro-field">
                        <div class="intro-field-head"><span class="intro-label" id="introHeightLabel">${say('Height')}</span>${seg('height', ['cm', 'ft'], body.heightUnit, 'Height unit')}</div>
                        ${height}
                    </div>
                    <div class="intro-field">
                        <div class="intro-field-head"><label class="intro-label" for="introWeight">${say('Weight')}</label>${seg('weight', ['kg', 'lbs'], body.weightUnit, 'Weight unit')}</div>
                        ${field('introWeight', body.weightUnit, body.weight, 'inputmode="decimal" maxlength="5" enterkeyhint="go"')}
                    </div>
                </div>
                <p class="intro-status status" id="introStatus" role="status" aria-live="polite"></p>
            </div>`,
            bar: `<button type="button" class="btn accent wide intro-main" id="introNext">${say('Build my plan')}</button>`,
            wire() {
                const keep = { introAge: 'age', introHeight: 'height', introFt: 'ft', introIn: 'in', introWeight: 'weight' };
                main.querySelector('.intro-fields').addEventListener('input', (event) => {
                    const key = keep[event.target.id];
                    if (!key) return;
                    body[key] = event.target.value;
                    saveDraft();
                });
                // Switching units carries the number across, so nothing typed is lost.
                main.querySelectorAll('[data-height]').forEach((button) => button.addEventListener('click', () => {
                    const unit = button.dataset.height;
                    if (unit === body.heightUnit) return;
                    const cm = bodyValues().heightCm;
                    if (unit === 'ft' && cm !== null) {
                        let feet = Math.floor(cm / 2.54 / 12);
                        let inches = Math.round(cm / 2.54 - feet * 12);
                        if (inches === 12) { feet += 1; inches = 0; }
                        body.ft = String(feet);
                        body.in = String(inches);
                    } else if (unit === 'cm' && cm !== null) {
                        body.height = String(Math.round(cm));
                    }
                    body.heightUnit = unit;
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
                    saveDraft();
                    show('q-body', null);
                    main.querySelector(`[data-weight="${unit}"]`).focus();
                }));
                const submit = () => {
                    const values = bodyValues();
                    if (values.age === null || values.heightCm === null || values.weight === null) {
                        setStatus(t('Enter your age (13 to 100), your height and your weight.'), 'bad');
                        return;
                    }
                    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
                    show('building', 'next');
                };
                $('introNext').addEventListener('click', submit);
                $('introWeight').addEventListener('keydown', (event) => {
                    if (event.key === 'Enter') submit();
                });
            }
        };
    }

    // Three lines tick in while the plan is built (at once: building it is
    // instant). Not a history entry, so Back from the plan is the last question.
    function buildingScreen() {
        let failed = false;
        try {
            builtPlan = Q.build(engineAnswers());
        } catch (error) {
            console.error('Building the plan failed:', error);
            builtPlan = null;
            failed = true;
        }
        if (failed) {
            return {
                body: `<div class="intro-building">
                    ${avatar(56)}
                    <h1 class="intro-title" tabindex="-1">${say('Something went wrong. Please try again.')}</h1>
                    <button type="button" class="btn accent intro-retry" id="introRetry">${say('Try again')}</button>
                </div>`,
                wire() {
                    $('introRetry').addEventListener('click', () => show('q-body', 'back'));
                }
            };
        }
        // The engine trims each session to the time chosen and often lands well
        // under it, so the line promises the limit, not the whole time.
        const minutes = Number(draft.answers.sessionMinutes) || 60;
        const lines = [
            say('Picking your split'),
            say('Choosing exercises for your kit'),
            say('Keeping each session within {n} minutes', { n: minutes })
        ];
        return {
            body: `<div class="intro-building">
                <span class="intro-building-face">${avatar(56)}</span>
                <h1 class="intro-title" tabindex="-1">${say('Building your plan')}</h1>
                <ol class="intro-build">${lines.map((line) => `<li><span class="intro-build-mark" aria-hidden="true"></span><span>${line}</span></li>`).join('')}</ol>
            </div>`,
            wire() {
                const items = Array.from(main.querySelectorAll('.intro-build li'));
                if (reduced) {
                    items.forEach((item) => item.classList.add('is-shown', 'is-done'));
                    later(() => go('preview'), 800);
                    return;
                }
                items.forEach((item, index) => later(() => {
                    item.classList.add('is-shown');
                    if (index > 0) items[index - 1].classList.add('is-done');
                }, index * 600));
                later(() => items[items.length - 1].classList.add('is-done'), items.length * 600);
                later(() => go('preview'), items.length * 600 + 500);
            }
        };
    }

    function previewScreen() {
        const answers = engineAnswers();
        const plan = builtPlan || Q.build(answers);
        builtPlan = plan;
        const week = Q.weekOf(answers);
        const names = weekdayNames('short');
        const chips = [GOAL_LABELS[answers.goal], EXPERIENCE_LABELS[answers.experience], EQUIPMENT_LABELS[answers.equipment]]
            .filter(Boolean).map((label) => `<span>${escapeHtml(t(label))}</span>`).join('');
        const cells = week.map((entry, index) => entry.type === 'training'
            ? `<span class="is-train"><small data-no-translate>${escapeHtml(names[index])}</small><b>${entry.dayNumber}</b></span>`
            : `<span><small data-no-translate>${escapeHtml(names[index])}</small><span class="hide">${say('Rest')}</span></span>`).join('');
        // Day titles stay English: some ('Legs', 'Arms', 'Back') match words
        // i18n.js translates elsewhere, and a half-translated week reads worse.
        const days = plan.days.map((day, index) => `
            <details class="intro-day"${index === 0 ? ' open' : ''}>
                <summary>
                    <span class="day-tag">${say('Day {n}', { n: index + 1 })}</span>
                    <span class="intro-day-title" data-no-translate>${escapeHtml(day.title)}</span>
                    <span class="intro-day-meta">${say('{n} exercises, about {m} min', { n: day.exercises.length, m: day.minutes })}</span>
                    <i class="ph ph-caret-down" aria-hidden="true"></i>
                </summary>
                <ul>${day.exercises.map((exercise) => `<li><span data-no-translate>${escapeHtml(exercise.name)}</span><b>${escapeHtml(`${exercise.sets} × ${exercise.reps}`)}</b></li>`).join('')}</ul>
            </details>`).join('');
        return {
            top: true,
            body: `<div class="intro-head">
                    <h1 class="intro-title" tabindex="-1">${say('{name}, here is your week.', { name: draft.answers.name })}</h1>
                    <p class="intro-sub">${say('{days} sessions a week, about {minutes} minutes each.', { days: plan.days.length, minutes: plan.sessionMinutes })}</p>
                </div>
                <div class="intro-chips">${chips}</div>
                <div class="intro-week">${cells}</div>
                <div class="intro-days">${days}</div>
                <p class="intro-fine">${say('Plans are for information, not medical advice. Talk to a doctor before you start a new routine.')}</p>`,
            bar: `<button type="button" class="btn accent wide intro-main" id="introNext">${say('Keep this plan')}</button>`,
            wire() {
                $('introNext').addEventListener('click', () => go('paywall'));
            }
        };
    }

    // The plan choice: yearly first and chosen unless they picked monthly.
    // The same markup is on upgrade.html (brotein.css, .plan-choice).
    function planChoice(chosen) {
        const price = (usd, text) => `<span data-local-price data-usd-price="${usd}">${text}</span>`;
        const option = (plan, inner) => `<button type="button" class="plan-choice-opt" role="radio" aria-checked="${chosen === plan}" tabindex="${chosen === plan ? 0 : -1}" data-plan="${plan}">${inner}</button>`;
        return `<div class="plan-choice" role="radiogroup" aria-label="${escapeHtml(t('Choose your plan'))}">
            ${option('yearly', `
                <span class="plan-choice-top"><b>${say('Yearly')}</b><span class="plan-choice-save">${say('Save 37%')}</span></span>
                <span class="plan-choice-price">${price('59.99', '$59.99')} ${say('a year')}</span>
                <span class="plan-choice-note" data-no-translate>${say('About {price} a month', {}, { price: price('5', '$5.00') })}</span>`)}
            ${option('monthly', `
                <span class="plan-choice-top"><b>${say('Monthly')}</b></span>
                <span class="plan-choice-price">${price('7.99', '$7.99')} ${say('a month')}</span>`)}
        </div>`;
    }

    function wirePlanChoice(group, onPick) {
        const options = Array.from(group.querySelectorAll('.plan-choice-opt'));
        const pick = (button, focus) => {
            options.forEach((item) => {
                const on = item === button;
                item.setAttribute('aria-checked', String(on));
                item.tabIndex = on ? 0 : -1;
            });
            if (focus) button.focus();
            onPick(button.dataset.plan);
        };
        group.addEventListener('click', (event) => {
            const button = event.target.closest('.plan-choice-opt');
            if (button && button.getAttribute('aria-disabled') !== 'true') pick(button, false);
        });
        group.addEventListener('keydown', (event) => {
            const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
            if (!step) return;
            event.preventDefault();
            const index = options.indexOf(document.activeElement);
            pick(options[(index + step + options.length) % options.length], true);
        });
    }

    function paywallScreen() {
        const ends = new Date(Date.now() + TRIAL_DAYS * 864e5);
        const gets = [
            ['ph-barbell', 'Your workout plan', 'Built around your week, rebuilt whenever it changes.'],
            ['ph-fork-knife', 'A food plan to match', 'Calories, protein and meals for your goal.'],
            ['ph-file-pdf', 'PDFs of both', 'Take them to the gym and the shop.'],
            ['ph-sparkle', 'A colour of your own', 'Pick any accent colour, plus the Premium mark on your profile.']
        ].map(([icon, title, note]) => `<li class="intro-get"><i class="ph ${icon}" aria-hidden="true"></i><span><b>${say(title)}</b><span>${say(note)}</span></span></li>`).join('');
        return {
            top: true,
            body: `<div class="intro-head">
                    <h1 class="intro-title" tabindex="-1">${say('Try Premium free for 7 days')}</h1>
                    <p class="intro-sub">${say('Your plan is ready, {name}. Start your free week to keep it.', { name: draft.answers.name })}</p>
                </div>
                ${planChoice(draft.plan === 'monthly' ? 'monthly' : 'yearly')}
                <ol class="intro-timeline">
                    <li><b>${say('Today')}</b><span>${say('Premium starts, free.')}</span></li>
                    <li><b>${escapeHtml(shortDate(ends))}</b><span>${say('Your free week ends.')}</span></li>
                </ol>
                <h2 class="intro-h2">${say('What you get')}</h2>
                <ul class="intro-gets">${gets}</ul>
                <div class="intro-print">
                    <p class="intro-fine">${say('This is a test build. No payment is taken and no card is needed.')}</p>
                    <p class="intro-fine">${say('When the 7 days end, Premium switches off on its own. You keep your free account, your plan and everything you logged.')}</p>
                    <p class="intro-fine">${say('Once billing is live, you only pay if you choose to subscribe.')}</p>
                    <p class="intro-fine">${say('Local prices are estimates. All transactions are processed in USD.')}</p>
                </div>`,
            bar: `<div id="trialCaptcha" class="captcha-widget"></div>
                <button type="button" class="btn accent wide intro-main" id="introTrial">${say('Start my free trial')}</button>
                <p class="intro-terms">${say("By starting you confirm you are at least 13, have a parent's OK if you are under 18, and agree to the")} <a href="tos.html">${say('Terms of Service')}</a> ${say('and')} <a href="privacy.html">${say('Privacy Policy')}</a>.</p>
                <p class="intro-status status" id="introStatus" role="status" aria-live="polite"></p>`,
            wire() {
                wirePlanChoice(main.querySelector('.plan-choice'), (plan) => {
                    draft.plan = plan;
                    saveDraft();
                });
                $('introTrial').addEventListener('click', startTrial);
                // The security check gets going now, so its token is ready by the
                // time they tap. Not needed once the account exists.
                hasSession().then((signedIn) => {
                    if (!signedIn && window.BroteinCaptcha && current === 'paywall') {
                        window.BroteinCaptcha.render('trialCaptcha').catch((error) => console.warn('The security check did not load:', error));
                    }
                });
            }
        };
    }

    async function currentSession() {
        if (!db) return null;
        try {
            return (await db.auth.getSession()).data.session || null;
        } catch (error) {
            return null;
        }
    }

    const hasSession = async () => Boolean(await currentSession());

    // What went wrong starting the trial, in words. Nothing typed is lost.
    function trialMessage(error) {
        if (error && error.intro) return error.intro;
        const message = String((error && (error.message || error.error_description || error.msg)) || '');
        if (/anonymous sign-ins are disabled/i.test(message)) return t('New accounts are switched off on the server right now.');
        if ((error && Number(error.status) === 429) || /rate limit/i.test(message)) return t('Too many new accounts from this network. Try again in an hour.');
        if (/function .*start_premium_trial/i.test(message)) return t('The server needs the latest database update (supabase/intro-trial-migration.sql).');
        return t('Could not start your trial. Check your connection and try again.');
    }

    // Start my free trial. Every step is safe to repeat: a second tap after a
    // failure skips what is already done and never makes a second account.
    async function startTrial() {
        if (busy) return;
        const button = $('introTrial');
        busy = true;
        button.disabled = true;
        button.textContent = t('Starting your trial...');
        setStatus('');
        try {
            let session = await currentSession();

            // 1. The account, made only now, behind the security check.
            if (!session) {
                const captcha = window.BroteinCaptcha;
                const slow = window.setTimeout(() => setStatus(t('Running the security check...')), 600);
                let token = '';
                try {
                    token = captcha ? await captcha.token('trialCaptcha') : '';
                } finally {
                    window.clearTimeout(slow);
                }
                setStatus('');
                if (!token && captcha && captcha.required) {
                    throw { intro: t('The security check could not finish. Check your connection and try again.') };
                }
                if (!window.BroteinAccount) throw new Error('account.js did not load');
                const result = await window.BroteinAccount.startAnonymous({
                    name: draft.answers.name,
                    gender: draft.answers.gender,
                    captchaToken: token,
                    consentAt: new Date().toISOString()
                });
                if (result.error || !result.session) {
                    if (captcha) captcha.reset('trialCaptcha');
                    throw result.error || new Error('No session came back');
                }
                session = result.session;
                // The code was typed on this device a moment ago: it moves onto
                // the new login at once, so it is not asked again.
                if (window.BroteinAccess) window.BroteinAccess.accept(session);
                draft.user = session.user.id;
                saveDraft();
            }
            const userId = session.user.id;

            // 2. The trial (once per account; a repeat while it runs changes nothing).
            const { data: trial, error: trialError } = await db.rpc('start_premium_trial', { p_plan: draft.plan === 'monthly' ? 'monthly' : 'yearly' });
            if (trialError && /TRIAL_USED/.test(trialError.message || '')) {
                await endAfterTrial(session);
                return;
            }
            if (trialError) throw trialError;
            trialEndsAt = (trial && trial.expires_at) || new Date(Date.now() + TRIAL_DAYS * 864e5).toISOString();

            // 3. The profile: the name and the body numbers, as Settings keeps them.
            const body = bodyValues();
            const { error: profileError } = await db.from('profiles').update({
                name: draft.answers.name,
                gender: draft.answers.gender,
                age: body.age,
                height: body.heightCm,
                weight: body.weight,
                weight_unit: body.weightUnit
            }).eq('id', userId);
            if (profileError) throw profileError;

            // 4. The plan. One already there (an earlier try saved it) is fine.
            const { error: planError } = await Q.save(db, userId, engineAnswers());
            if (planError && planError.code !== '23505') throw planError;

            // 5. The copy of the member the other pages read, XP, and the friend
            // who sent the link.
            if (window.BroteinAccount) await window.BroteinAccount.mirror(session.user);
            window.BroteinXP?.recordPlanGoal(draft.answers.goal);
            window.BroteinXP?.claim();
            if (draft.ref) {
                db.rpc('redeem_referral_code', { p_code: draft.ref }).then(({ error }) => {
                    if (error) console.warn('The referral code was not applied:', error.message);
                });
            }

            // 6. Done: the questions are behind the account for good.
            forgetDraft();
            accountMade = true;
            busy = false;
            swap('save');
        } catch (error) {
            console.error('Starting the trial failed:', error);
            busy = false;
            if (current !== 'paywall') return;
            const again = $('introTrial');
            again.disabled = false;
            again.textContent = t('Start my free trial');
            setStatus(trialMessage(error), 'bad');
        }
    }

    // The free week ran out before the intro finished (it stopped after the
    // trial started and they came back more than 7 days later). A trial starts
    // once per account, so the intro ends here: they keep a free account, and
    // Home tells them once that the week is over (rail.js).
    async function endAfterTrial(session) {
        // The answers go onto the profile only when the draft is this account's.
        if (draft.user === session.user.id && !firstMissing()) {
            const body = bodyValues();
            try {
                await db.from('profiles').update({
                    name: draft.answers.name,
                    gender: draft.answers.gender,
                    age: body.age,
                    height: body.heightCm,
                    weight: body.weight,
                    weight_unit: body.weightUnit
                }).eq('id', session.user.id);
            } catch (error) {
                // Settings can fill them in later; the way out matters more.
            }
        }
        forgetDraft();
        if (window.BroteinAccount) await window.BroteinAccount.mirror(session.user);
        location.replace('home.html');
    }

    function saveScreen() {
        const ends = trialEndsAt ? new Date(trialEndsAt) : new Date(Date.now() + TRIAL_DAYS * 864e5);
        return {
            body: `<p class="intro-done"><i class="ph ph-check" aria-hidden="true"></i><span>${say('Your free trial is on until {date}.', { date: shortDate(ends) })}</span></p>
                <div class="intro-head">
                    <h1 class="intro-title" tabindex="-1">${say('Save your account')}</h1>
                    <p class="intro-sub">${say('Right now your plan lives on this phone only. Add Google or an email so you can log in anywhere and never lose it.')}</p>
                </div>
                <div class="intro-save" id="introSaveForm"></div>`,
            bar: `<button type="button" class="btn quiet wide intro-main" id="introLater">${say('Later')}</button>
                <p class="intro-bar-note" id="introLaterNote">${say('You can do this any time in Settings.')}</p>`,
            wire() {
                const laterButton = $('introLater');
                laterButton.addEventListener('click', () => location.replace('home.html'));
                const form = $('introSaveForm');
                if (!window.BroteinAccount || typeof window.BroteinAccount.mountSaveForm !== 'function') return;
                window.BroteinAccount.mountSaveForm(form, {
                    context: 'intro',
                    onDone(state) {
                        if (state !== 'saved') return;
                        laterButton.textContent = t('Go to Home');
                        laterButton.classList.remove('quiet');
                        laterButton.classList.add('accent');
                        // "Lives on this phone only" is no longer true.
                        main.querySelectorAll('.intro-head .intro-sub, #introLaterNote').forEach((line) => { line.hidden = true; });
                    }
                });
            }
        };
    }

    const SCREENS = {
        code: () => codeScreen(false),
        relock: () => codeScreen(true),
        welcome: welcomeScreen,
        'q-name': nameScreen,
        'q-goal': () => choiceScreen('q-goal', 'goal'),
        'q-experience': () => choiceScreen('q-experience', 'experience'),
        'q-days': () => choiceScreen('q-days', 'days'),
        'q-minutes': () => choiceScreen('q-minutes', 'sessionMinutes'),
        'q-place': () => choiceScreen('q-place', 'equipment'),
        'q-injuries': injuriesScreen,
        'q-gender': () => choiceScreen('q-gender', 'gender'),
        'q-body': bodyScreen,
        building: buildingScreen,
        preview: previewScreen,
        paywall: paywallScreen,
        save: saveScreen
    };

    // ---- where the intro starts ---------------------------------------------------
    async function start() {
        const params = new URLSearchParams(location.search);
        const ref = params.get('ref');
        if (ref && /^[A-Za-z0-9_-]{1,40}$/.test(ref)) {
            draft.ref = ref;
            saveDraft();
        }

        const access = window.BroteinAccess;

        // An account that is not saved yet, back after a break: the code again,
        // never a logout (it would lose everything). Read from the saved login,
        // so it shows at once, without waiting for (or, offline, losing) a token refresh.
        if (access && access.isUnsaved() && !access.ok()) {
            if (params.get('access') !== '1') {
                params.set('access', '1');
                history.replaceState(history.state, '', `${location.pathname}?${params}${location.hash}`);
            }
            open('relock');
            return;
        }

        const session = await currentSession();

        // An account whose intro has not finished (gate.js only leaves a member
        // here then): the trial and the plan, unless they are saved already.
        if (session) {
            const [profileResult, planResult] = await Promise.all([
                db.from('profiles').select('*').eq('id', session.user.id).maybeSingle(),
                db.from('workout_plans').select('id').eq('user_id', session.user.id).maybeSingle()
            ]);
            const profile = profileResult.data;
            if (profile && window.BroteinPremium.state(profile) === 'trial-over') {
                await endAfterTrial(session);
                return;
            }
            if (profile && window.BroteinPremium.isActive(profile) && planResult.data) {
                forgetDraft();
                accountMade = true;
                trialEndsAt = profile.premium_expires_at;
                open('save');
                return;
            }
            open(firstMissing() || 'paywall');
            return;
        }

        if (access && access.on && !access.deviceOk()) {
            open('code');
            return;
        }
        open(RESUMABLE.includes(draft.step) ? draft.step : 'welcome');
    }

    // After i18n.js (deferred) has loaded, so every screen is drawn translated.
    function begin() {
        start().catch((error) => {
            console.error('The intro could not start:', error);
            open('welcome');
        });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', begin);
    else begin();
})();
