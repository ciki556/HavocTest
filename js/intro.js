// The intro (index.html): what someone new sees when they open Brotein, one
// screen at a time, like an app.
//
//   code      the access code, first, while Brotein is in testing
//   relock    the code again for an account that is not saved yet, after a
//             break (the automatic logout sends it here instead of logging out)
//   welcome   what Brotein does: Build my plan, or log in
//   q-name ... q-body   nine questions, one to a screen, as a chat: Brotein
//             asks in a bubble, your last answer sits above as your own
//   building  the plan being built, step by step, each with what it found
//   preview   the week the answers make: Day 1's first two exercises open,
//             the rest of the plan blurred until the free week starts
//   tour      what Premium gives, and what stays free, with the app's own
//             screens and the plan's own photos and food targets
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
    // The violet look draws the screens with intro-violet.js (VIEW, near the
    // end): the same steps, answers, plan and saving as below, new markup.
    const VIOLET = document.documentElement.dataset.look === 'violet';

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
    const FLOW = ['welcome', ...QUESTION_STEPS.map((entry) => entry.step), 'preview', 'tour', 'paywall'];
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
    //     weight, weightUnit }, plan: 'yearly' | 'monthly', ref, user, at,
    //     builtFor }
    // builtFor is the answers the last full build ran on (engineAnswers() as
    // JSON): building again with the same ones skips the steps. The plan
    // itself is never kept here, only in memory (builtPlan).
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

    // The status line while Cloudflare asks for a tap on the paywall.
    const tapLine = () => t('Cloudflare needs one tap to check you are a person.');

    const avatar = (size = 32) => `<img class="intro-avatar" src="/photos/broteinico-192.png" alt="" width="${size}" height="${size}" decoding="async">`;
    const logo = () => '<img class="intro-logo" src="/photos/broteinlogo.png?v=1" alt="Brotein" height="28" decoding="async">';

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

        const screen = (VIEW && VIEW.screens[step] ? VIEW.screens[step] : SCREENS[step])();
        const fill = topFill(step);
        main.className = `intro intro-at-${step}`;
        main.innerHTML = (screen.top ? (VIEW ? VIEW.topBar(step) : topBar(step)) : '')
            + `<div class="intro-body${screen.wide ? '' : ' intro-col'}">${screen.body}</div>`
            + (screen.bar ? `<div class="intro-bar"><div class="intro-bar-in">${screen.bar}</div></div>` : '');

        const backButton = main.querySelector('.intro-back');
        if (backButton) backButton.addEventListener('click', back);
        if (screen.wire) screen.wire();
        watchBar();
        if (VIEW) VIEW.shown(step, screen);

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

    // How full the progress bar is: a tenth per question, full from the plan on.
    function topFill(step) {
        const number = questionNumber(step);
        if (number) return number / (QUESTION_STEPS.length + 1);
        return step === 'preview' || step === 'tour' || step === 'paywall' ? 1 : null;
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
                ${relock ? '' : `<a class="intro-alt" href="/html/login.html">${say('I already have an account')}</a>`}`,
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
        return ours ? '/html/' + next : '/html/home.html';
    }

    function welcomeScreen() {
        const ios = homeScreenCard();
        return {
            body: `<div class="intro-welcome">
                ${logo()}
                ${belt()}
                <div class="intro-welcome-main">
                    <h1 class="display intro-hero" tabindex="-1">${say('Less thinking, more lifting.')}</h1>
                    <p class="lead">${say('Answer nine quick questions and get a training week built around your goal, your kit and your time.')}</p>
                    <ul class="hide" aria-label="${escapeHtml(t('What Brotein does'))}">${FEATURES.map((feature) => `<li>${say(feature.title)}</li>`).join('')}</ul>
                    ${ios}
                </div>
            </div>`,
            bar: `<button type="button" class="btn accent wide intro-main" id="introNext">${say('Build my plan')}</button>
                <a class="intro-alt" href="/html/login.html">${say('I already have an account')}</a>`,
            wire() {
                $('introNext').addEventListener('click', () => go('q-name'));
                const how = $('introHow');
                if (how) how.addEventListener('click', () => openHomeScreenSheet(how));
                wireBelt();
            }
        };
    }

    // ---- the welcome's belt -------------------------------------------------------
    // What Brotein does, as small cards drawn like the app's own screens (with
    // made-up numbers), on two rows running past in opposite directions:
    // training and food on top, progress, friends and the tools below. On a
    // short screen the top row carries every card alone (brotein.css). Each
    // row holds its cards twice, so sliding it by half its width ends exactly
    // where it started. The belt is a picture: screen readers get the plain
    // list under the lead instead.
    const TICK_SVG = '<svg class="feat-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
    const PAUSE_SVG = '<svg class="feat-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>';
    // The streak flame of the icon set (icons.js), in one colour for the chain.
    const FLAME_SVG = '<svg class="feat-flame" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path d="M34 8Q39 20 30 25Q32 16 25 12Q24 24 16 31Q7 40 15 49Q23 58 36 52Q51 45 46 31Q44 24 39 19Q40 29 34 31Q38 18 34 8Z"/></svg>';
    // Training days in the sample week: Monday, Tuesday, Thursday and Friday.
    const SAMPLE_DAYS = [0, 1, 3, 4];

    const number = (value, digits = 0) => {
        try {
            return Number(value).toLocaleString(language(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
        } catch (error) {
            return String(value);
        }
    };
    // Monday is 0, as in the plan.
    const weekdayOf = (date) => (date.getDay() + 6) % 7;

    // The food plan's photos: Wikimedia Commons through wsrv.nl, at the address
    // food-plan-engine.js's photo() makes, so a phone that has opened the food
    // plan may hold them already. Every one is CC0 or public domain, so the
    // belt needs no credit line. Each is its recipe's photo in recipe-index.json
    // (own-overnight-oats, own-chicken-rice-broccoli, own-tofu-stir-fry,
    // own-chicken-avocado-toast, own-tomato-chicken-pasta, own-breakfast-burrito);
    // the two whose names show carry them.
    const DISHES = {
        oats: { name: 'Overnight oats with skyr and berries', thumb: 'f/f2/Fresh-muesli.jpg', focus: [50, 52] },
        chicken: { name: 'Paprika chicken with rice and broccoli', thumb: 'f/fc/Chicken_breast_with_paprika_and_other_spices%2C_sauteed_broccoli%2C_and_sauteed%2C_sliced_potato_-_Massachusetts.jpg', focus: [50, 40] },
        tofu: { thumb: '3/37/Horka_Litinova_Panev_Tofu_Zlaty_Klas_2025.jpg', focus: [50, 46] },
        toast: { thumb: 'c/c9/Chicken_breast_and_avocado_slices%2C_with_mustard%2C_on_rye_bread_-_Massachusetts.jpg', focus: [50, 50] },
        pasta: { thumb: '4/4d/Chicken_breast%2C_tomatoes%2C_and_tomato_sauce_on_penne_-_Massachusetts.jpg', focus: [50, 50] },
        burrito: { thumb: '6/64/%D0%A2%D0%BE%D1%80%D1%82%D0%B8%D1%99%D0%B8_%D1%81%D0%BE_%D1%98%D0%B0%D1%98%D1%86%D0%B5_%D0%B8_%D1%81%D0%BF%D0%B0%D0%BD%D0%B0%D1%9C.jpg', focus: [55, 55] }
    };

    function dishUrl(dish, size) {
        const file = dish.thumb.split('/').pop();
        const source = `thumb.wikimedia.org/wikipedia/commons/thumb/${dish.thumb}/960px-${file}`;
        return `https://wsrv.nl/?url=${encodeURIComponent(source)}&w=${size}&h=${size}&fit=cover&a=focal&fpx=${dish.focus[0] / 100}&fpy=${dish.focus[1] / 100}&output=webp&q=72&v=1`;
    }

    // As the food plan draws one (food-plan-menu.js, pic()): the food icon
    // shows while the photo loads and stays if it never comes. The photos
    // are about twice the size they show at.
    const dish = (key) => `<span class="fp-pic feat-dish"><i class="ph ph-fork-knife" aria-hidden="true"></i><img src="${escapeHtml(dishUrl(DISHES[key], 80))}" alt="" loading="lazy" decoding="async" fetchpriority="low"></span>`;

    // Exercise photos (free-exercise-db, public domain) through wsrv.nl, as
    // tasks.js and exercise-library.js load them. The folder is a library
    // item's photo (exercise-index.json), encoded as exercise-library.js does.
    function liftUrl(folder, frame, width, height) {
        const source = `cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5/exercises/${encodeURIComponent(folder)}/${frame}.jpg`;
        return `https://wsrv.nl/?url=${encodeURIComponent(source)}&w=${width}&h=${height}&fit=cover&q=60`;
    }

    function lift(folder, frame, width, height) {
        return `<img src="${escapeHtml(liftUrl(folder, frame, width, height))}" alt="" loading="lazy" decoding="async" fetchpriority="low">`;
    }

    const meter = (share) => `<i class="feat-bar"><i style="width:${Math.round(share * 100)}%"></i></i>`;

    // The plan the nine questions make (the plan preview).
    function featureWeek() {
        let session = 0;
        const days = weekdayNames('narrow').map((name, index) => SAMPLE_DAYS.includes(index)
            ? `<span class="is-on"><small>${escapeHtml(name)}</small><b>${++session}</b></span>`
            : `<span><small>${escapeHtml(name)}</small></span>`).join('');
        return `<div class="feat-days" data-no-translate>${days}</div>
            <p class="feat-line">${say('{days} sessions a week, about {minutes} minutes each.', { days: 4, minutes: 60 })}</p>
            <div class="feat-day"><span class="day-tag">${say('Day {n}', { n: 1 })}</span><b data-no-translate>Push</b><small>${say('{n} exercises, about {m} min', { n: 6, m: 55 })}</small></div>`;
    }

    // Today's workout: one set ticked, the next one up, and the workout bar
    // counting the rest down (workout.js). The tour names the plan's first
    // lift; the numbers stay the sample's.
    function featureWorkout(name = 'Barbell Bench Press') {
        const set = (no, state) => `<div class="feat-set is-${state}"><span class="feat-set-no">${no}</span><span class="feat-set-v"><b>60</b><small>kg</small></span><span class="feat-set-v"><b>8</b><small>${say('reps')}</small></span><span class="feat-tick">${TICK_SVG}</span></div>`;
        return `<b class="feat-lift" data-no-translate>${escapeHtml(name)}</b>
            ${set(1, 'done')}${set(2, 'next')}
            <div class="feat-rest"><b><span>${say('Rest')}</span> <span data-no-translate>1:24</span></b><span class="feat-skip"><i class="ph ph-skip-forward" aria-hidden="true"></i></span></div>`;
    }

    // An exercise's form: the start and the end of the move (exercise-library.js).
    // The tour passes the plan's own exercise ({ name, item }) once its photos
    // are known; the belt shows the squat.
    function featureForms(shown) {
        const name = shown ? shown.name : 'Barbell Full Squat';
        const folder = shown ? shown.item.photo : 'Barbell_Full_Squat';
        const what = shown ? [shown.item.target, shown.item.equip].filter(Boolean).join(' · ') : 'Glutes · barbell';
        return `<div class="feat-poses">${lift(folder, 0, 160, 112)}${lift(folder, 1, 160, 112)}</div>
            <span class="feat-lift-name" data-no-translate><b>${escapeHtml(name)}</b><small>${escapeHtml(what.charAt(0).toUpperCase() + what.slice(1))}</small></span>
            <span class="feat-pill"><i class="ph ph-book-open-text" aria-hidden="true"></i>${say('How to do it')}</span>`;
    }

    // The calendar's week: a session done, one moved to another day, a weigh-in.
    function featureCalendar() {
        const names = weekdayNames('short');
        const monday = new Date();
        monday.setDate(monday.getDate() - weekdayOf(monday));
        const day = (index, title, photo, badge) => {
            const date = new Date(monday);
            date.setDate(monday.getDate() + index);
            return `<div class="feat-calday">${lift(photo[0], photo[1], 320, 96)}
                <span class="feat-calday-date" data-no-translate><small>${escapeHtml(names[index])}</small><b>${date.getDate()}</b></span>
                <b class="feat-calday-title" data-no-translate>${title}</b>${badge}</div>`;
        };
        // Tuesday's session is ticked once Tuesday is past; before, it is still to come.
        const done = weekdayOf(new Date()) > 1 ? `<span class="feat-badge is-done">${TICK_SVG}</span>` : '';
        return day(1, 'Pull', ['Pullups', 0], done)
            + day(3, 'Legs', ['Barbell_Full_Squat', 1], `<span class="feat-badge">${say('Moved')}</span>`)
            + `<div class="feat-weigh"><i class="ph ph-scales" aria-hidden="true"></i><span>${say('Body weight')}</span><b data-no-translate>${escapeHtml(number(82.4, 1))} kg</b></div>`;
    }

    // The sample's food targets. The tour passes his own (null until they
    // are known, which leaves the food cards' numbers out).
    const SAMPLE_TARGETS = { kcal: 3140, protein: 170 };

    // Three days of the food plan's week, a photo for every meal, each day
    // a little either side of the calorie target.
    function featureMeals(targets = SAMPLE_TARGETS) {
        const names = weekdayNames('short');
        // Yesterday, today and tomorrow, inside the week.
        const today = weekdayOf(new Date());
        const start = Math.max(0, Math.min(today - 1, 4));
        const meals = [['oats', 'chicken', 'tofu', 0], ['toast', 'pasta', 'chicken', 34], ['burrito', 'tofu', 'pasta', -13]];
        return meals.map(([breakfast, lunch, dinner, off], index) => `
            <div class="feat-mealday${start + index === today ? ' is-today' : ''}">
                <span data-no-translate><b>${escapeHtml(names[start + index])}</b>${targets ? `<small>${escapeHtml(number(targets.kcal + off))}</small>` : ''}</span>
                ${dish(breakfast)}${dish(lunch)}${dish(dinner)}
            </div>`).join('');
    }

    // Cook mode: one step in big type and its timer running (food-cook.js).
    function featureCook() {
        return `<b class="feat-cook-top">${say('Step {n} of {m}', { n: 3, m: 4 })}</b>
            <div class="feat-steps"><i></i><i></i><i></i><i class="is-left"></i></div>
            <p class="feat-cook-step">${say('Boil or steam the broccoli for {time}, until just tender.', {}, { time: `<mark>${say('4 minutes')}</mark>` })}</p>
            <div class="feat-timer"><span><b data-no-translate>3:12</b><small>${say('of {time}, running', { time: '4:00' })}</small></span><span class="feat-play">${PAUSE_SVG}</span><i style="width:20%"></i></div>`;
    }

    // The week's shopping, by aisle, ticked off in the shop.
    function featureShopping() {
        const item = (food, amount, on) => `<div class="feat-item${on ? ' is-on' : ''}"><span class="feat-box">${TICK_SVG}</span><b>${say(food)}</b><span data-no-translate>${amount}</span></div>`;
        return `<div class="feat-basket"><span>${say('{n} of {m} in the basket', { n: 4, m: 39 })}</span>${meter(0.1)}</div>
            <div class="feat-aisle">
                <div class="feat-aisle-head"><b>${say('Fruit and veg')}</b><small>${say('{n} items', { n: 12 })}</small></div>
                ${item('Broccoli', '450 g', true)}${item('Bananas', '590 g', false)}${item('Tomatoes', '400 g', false)}
            </div>`;
    }

    // A day of the food plan against its protein target. The two meals'
    // protein keeps the sample's share of the day's.
    function featureProtein(targets = SAMPLE_TARGETS) {
        const share = targets ? targets.protein / SAMPLE_TARGETS.protein : 1;
        const meal = (key, grams) => `<div class="feat-meal">${dish(key)}<span><b>${say(DISHES[key].name)}</b>${targets ? `<small>${say('{n} g protein', { n: Math.round(grams * share) })}</small>` : ''}</span></div>`;
        return `${targets ? `<div class="feat-macros">
                <span><b class="is-protein" data-no-translate>${escapeHtml(`${number(targets.protein)} g`)}</b><small>${say('protein')} <i class="feat-ok">${TICK_SVG}</i></small></span>
                <span><b data-no-translate>${escapeHtml(number(targets.kcal + 16))}</b><small>${say('kcal')}</small></span>
            </div>` : ''}
            ${meal('oats', 42)}${meal('chicken', 54)}`;
    }

    // Home's to-dos: today's session, then the habits everyone gets (tasks.js).
    function featureTodos() {
        return `<div class="feat-task is-training">${lift('Barbell_Full_Squat', 1, 320, 96)}<span class="feat-task-tag"><i class="ph ph-barbell" aria-hidden="true"></i>${say('Training')}</span><b data-no-translate>Legs</b></div>
            <div class="feat-task is-done"><span><b>${say('Sleep 8 hours')}</b><small>${say('Every day')}</small></span><span class="feat-check">${TICK_SVG}</span></div>
            <div class="feat-task"><span><b>${say('Drink 2L of water')}</b><small>${say('{n} of {goal} {unit}', { n: number(1.5, 1), goal: 2, unit: 'L' })}</small></span><span class="feat-check"></span>${meter(0.75)}</div>`;
    }

    // The streak: the flame, a saver in hand and the last seven days as a
    // chain ending today (streak.js).
    function featureStreak() {
        const letters = weekdayNames('narrow');
        const today = weekdayOf(new Date());
        const chain = Array.from({ length: 7 }, (_, index) => {
            const day = (today + index + 1) % 7;
            const state = index === 6 ? 'today' : SAMPLE_DAYS.includes(day) ? 'done' : 'rest';
            return `<li class="is-${state}"><span>${state === 'done' ? FLAME_SVG : ''}</span><small data-no-translate>${escapeHtml(letters[day])}</small></li>`;
        }).join('');
        return `<div class="feat-streak"><img src="/photos/streak-blaze.png?v=2" alt="" loading="lazy" decoding="async" fetchpriority="low"><b data-no-translate>31</b><small>${say('day streak')}</small></div>
            <ol class="feat-chain">${chain}</ol>
            <span class="feat-saver"><i class="ph ph-shield-check" aria-hidden="true"></i>${say('{n} saver', { n: 1 })}</span>`;
    }

    // Levels from XP, and the achievements that pay it (xp-system.js).
    function featureLevels() {
        return `<div class="feat-level"><b>${say('Level {n}', { n: 4 })}</b><small>${say('{n} of {m} XP', { n: 120, m: 200 })}</small></div>
            ${meter(0.6)}
            <div class="feat-medal is-earned"><span class="feat-tile"><i class="ph ph-sparkle" aria-hidden="true"></i></span><span><b>${say('A new beginning')}</b><small data-no-translate>+20 XP</small></span></div>
            <div class="feat-medal"><span class="feat-tile"><i class="ph ph-trophy" aria-hidden="true"></i></span><span><b>${say('Hundred days')}</b>${meter(0.31)}</span></div>`;
    }

    // The XP shop: streak savers and holidays, paid for with XP (shop.html).
    function featureShop() {
        const item = (icon, name, price) => `<div class="feat-buy"><span class="feat-tile"><i class="ph ${icon}" aria-hidden="true"></i></span><b>${say(name)}</b><span class="feat-price" data-no-translate>${price} XP</span></div>`;
        return `<div class="feat-wallet"><b data-no-translate>340</b><small>${say('XP to spend')}</small></div>
            ${item('ph-shield-check', 'Streak saver', 50)}${item('ph-island', 'Holiday', 100)}`;
    }

    // The profile: the face, the level and the Month calendar's last three
    // weeks, this one at the bottom (dashboard.js, drawMonth()): days trained,
    // today, the sessions still to come and the rest days, each with its date.
    // The weekdays head it, not a month, as the weeks can start in the last one.
    function featureProfile() {
        const now = new Date();
        // Today's place among the 21 days, which start on the Monday two weeks back.
        const today = 14 + weekdayOf(now);
        const cells = Array.from({ length: 21 }, (_, index) => {
            const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - today + index);
            const state = index === today ? 'today'
                : !SAMPLE_DAYS.includes(index % 7) ? 'rest' : index < today ? 'done' : 'plan';
            return `<i class="is-${state}">${date.getDate()}</i>`;
        });
        const names = weekdayNames('narrow').map((name) => `<small>${escapeHtml(name)}</small>`).join('');
        return `<div class="feat-me"><span class="av" data-avatar="sam"></span><span><b data-no-translate>Sam</b><small>@sam · ${say('Level {n}', { n: 4 })}</small>${meter(0.6)}</span></div>
            <div class="feat-month" data-no-translate><span>${names}</span><span>${cells.join('')}</span></div>`;
    }

    // Chats with friends, unread ones first (social.html).
    function featureChats() {
        const row = (user, name, line, unread, online) => `<div class="feat-chat${unread ? ' is-unread' : ''}">
            <span class="feat-face"><span class="av" data-avatar="${user}"></span>${online ? '<i></i>' : ''}</span>
            <span><b data-no-translate>${name}</b><small>${line}</small></span>${unread ? `<span class="feat-count">${unread}</span>` : ''}</div>`;
        return row('jelena', 'Jelena P.', say('See you at 6?'), 2, true)
            + row('luka', 'Luka', say('Nice session'), 0, false)
            + row('nina', 'Nina L.', '<span data-no-translate>@nina</span>', 0, true);
    }

    // A friend's progress story, open (social-feed.js). The photo has plain
    // wall at the top, so the name and the time read clearly over it.
    function featureStories() {
        return `<div class="feat-story">${lift('Pushups', 0, 320, 248)}
            <span class="feat-story-bars"><i></i><i class="is-on"></i></span>
            <span class="feat-story-head"><span class="av" data-avatar="luka"></span><b data-no-translate>Luka</b><small data-no-translate>2h</small></span>
            <span class="feat-story-reply">${say('Write a reply')}</span></div>`;
    }

    // The gym finder: gyms on the map, open ones first (gym-finder.js).
    function featureGyms() {
        const pins = [[22, 30], [64, 22], [24, 78], [80, 58]].map(([x, y]) => `<span class="feat-pin" style="left:${x}%;top:${y}%"><i class="ph ph-map-pin" aria-hidden="true"></i></span>`).join('');
        return `<div class="feat-map"><i class="feat-road is-a"></i><i class="feat-road is-b"></i><i class="feat-road is-c"></i><i class="feat-park"></i>${pins}<span class="feat-you"></span></div>
            <div class="feat-gym"><b data-no-translate>Riverside Gym</b><small><span data-no-translate>${escapeHtml(number(0.8, 1))} km</span> · <span class="is-open">${say('Open now')}</span></small></div>`;
    }

    // The calculators: BMI on its dial, and the calories a day.
    function featureCalculators() {
        // The dial runs from BMI 15 to 35; 24.8 sits just under half way.
        const share = (24.8 - 15) / 20;
        const angle = Math.PI * (1 - share);
        const x = (60 + 48 * Math.cos(angle)).toFixed(1);
        const y = (58 - 48 * Math.sin(angle)).toFixed(1);
        return `<svg class="feat-dial" viewBox="0 0 120 66" aria-hidden="true" focusable="false">
                <path class="feat-dial-track" d="M12 58a48 48 0 0 1 96 0"/>
                <path class="feat-dial-fill" d="M12 58A48 48 0 0 1 ${x} ${y}"/>
                <circle class="feat-dial-dot" cx="${x}" cy="${y}" r="6"/>
            </svg>
            <div class="feat-bmi"><b data-no-translate>${escapeHtml(number(24.8, 1))}</b><small>${say('BMI, healthy range')}</small></div>
            <div class="feat-kcal"><b data-no-translate>${escapeHtml(number(2856))}</b><small>${say('kcal a day to maintain')}</small></div>`;
    }

    // In order: training first, then food (the top row), then progress,
    // friends and the tools (the bottom row).
    const FEATURES = [
        { row: 'a', key: 'week', title: 'Your training week', draw: featureWeek },
        { row: 'a', key: 'workout', title: 'Today\'s workout', draw: featureWorkout },
        { row: 'a', key: 'forms', title: 'Exercise forms', draw: featureForms },
        { row: 'a', key: 'calendar', title: 'Your calendar', draw: featureCalendar },
        { row: 'a', key: 'meals', title: 'A week of meals', draw: featureMeals },
        { row: 'a', key: 'cook', title: 'Cook mode', draw: featureCook },
        { row: 'a', key: 'shopping', title: 'Shopping list', draw: featureShopping },
        { row: 'a', key: 'protein', title: 'Protein on target', draw: featureProtein },
        { row: 'b', key: 'todos', title: 'Daily to-dos', draw: featureTodos },
        { row: 'b', key: 'streak', title: 'Keep your streak', draw: featureStreak },
        { row: 'b', key: 'levels', title: 'XP and levels', draw: featureLevels },
        { row: 'b', key: 'shop', title: 'XP shop', draw: featureShop },
        { row: 'b', key: 'profile', title: 'Your profile', draw: featureProfile },
        { row: 'b', key: 'chats', title: 'Friends and chats', draw: featureChats },
        { row: 'b', key: 'stories', title: 'Progress stories', draw: featureStories },
        { row: 'b', key: 'gyms', title: 'Gym finder', draw: featureGyms },
        { row: 'b', key: 'calculators', title: 'BMI and calories', draw: featureCalculators }
    ];

    // The top row holds every card and shows only its own unless it runs
    // alone; the bottom row holds its own. --na is how many it shows on two
    // rows, --nall alone: the loop's length follows from it.
    // One card: its title, then its view (drawn by the feature, or given).
    // A long title (in some languages) is set narrower, to stay on one line.
    function featCard(feature, view = feature.draw()) {
        return `<div class="feat is-${feature.row}"><p class="feat-title${t(feature.title).length > 18 ? ' is-long' : ''}">${say(feature.title)}</p><div class="feat-view is-${feature.key}">${view}</div></div>`;
    }

    const featureBy = (key) => FEATURES.find((feature) => feature.key === key);

    function belt() {
        const cards = FEATURES.map((feature) => featCard(feature));
        const row = (name, list) => {
            const set = list.join('');
            const own = FEATURES.filter((feature) => feature.row === name).length;
            // tabindex -1: a still row (reduced motion) scrolls, and is then
            // kept out of the Tab order, as the belt is hidden from screen readers.
            return `<div class="intro-belt-row is-${name}" tabindex="-1" style="--na:${own};--nall:${list.length}"><div class="intro-belt-track"><div class="intro-belt-set">${set}</div><div class="intro-belt-set">${set}</div></div></div>`;
        };
        return `<div class="intro-belt" aria-hidden="true">
            ${row('a', cards)}
            ${row('b', cards.filter((card, index) => FEATURES[index].row === 'b'))}
        </div>`;
    }

    // A finger on the belt holds it still, to read a card; out of sight
    // (another app, the phone locked) it stops too.
    function wireBelt() {
        const strip = main.querySelector('.intro-belt');
        if (!strip) return;
        strip.classList.toggle('is-away', document.visibilityState === 'hidden');
        strip.addEventListener('pointerdown', () => strip.classList.add('is-held'));
        ['pointerup', 'pointercancel', 'pointerleave'].forEach((type) => strip.addEventListener(type, () => strip.classList.remove('is-held')));
        dropBrokenPhotos(strip);
        // The photos wait until the page has loaded, then all come in, so the
        // cards still to roll in have theirs before they get there. Not when
        // the screen is too short for any row: they stay lazy until one shows.
        const warm = () => {
            if (!strip.isConnected || ![...strip.querySelectorAll('.intro-belt-row')].some((row) => row.offsetHeight)) return;
            strip.querySelectorAll('img[loading="lazy"]').forEach((img) => { img.loading = 'eager'; });
        };
        if (document.readyState === 'complete') later(warm, 400);
        else window.addEventListener('load', () => later(warm, 400), { once: true });
    }

    document.addEventListener('visibilitychange', () => {
        const strip = main.querySelector('.intro-belt');
        if (strip) strip.classList.toggle('is-away', document.visibilityState === 'hidden');
    });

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

    // ---- the plan, and what loads around it ---------------------------------------
    // The plan the answers make, kept in memory only (the draft keeps the
    // answers). Preview, tour and paywall build it themselves after a reload.
    function currentPlan() {
        if (!builtPlan) builtPlan = Q.build(engineAnswers());
        return builtPlan;
    }

    // How many exercises the plan has, all days together.
    const exerciseCount = (plan) => plan.days.reduce((sum, day) => sum + day.exercises.length, 0);

    // Scripts other pages load with a <script> tag, fetched here only when the
    // plan needs them, at the versions those pages use (so the service
    // worker's copy serves both), the way captcha.js loads Turnstile. One
    // promise per src; one that fails lets the next call try again.
    const scripts = {};
    function loadScript(src) {
        if (!scripts[src]) {
            scripts[src] = new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = src;
                script.async = true;
                const timer = window.setTimeout(() => reject(new Error(`${src} timed out`)), 15000);
                script.onload = () => { window.clearTimeout(timer); resolve(); };
                script.onerror = () => { window.clearTimeout(timer); reject(new Error(`${src} did not load`)); };
                document.head.appendChild(script);
            }).catch((error) => {
                delete scripts[src];
                throw error;
            });
        }
        return scripts[src];
    }

    // The exercise library, the same file Home and Today load. It fetches
    // exercise-index.json itself.
    function exerciseLib() {
        const ready = () => window.BroteinExercises.ready();
        return window.BroteinExercises ? ready() : loadScript('/js/exercise-library.js?v=9').then(ready);
    }

    // The photo sizes, about twice the size they show at: the preview's pair,
    // its small one, and the tour's library photos. The violet preview shows
    // them taller.
    const HERO = VIOLET ? [400, 440] : [320, 240];
    const THUMB = VIOLET ? [112, 132] : [112, 84];
    const LIBRARY = [344, 256];

    // Day 1's first two exercises as the library has them (null where there
    // is no photo), and which one the preview shows big: the first with
    // photos, or -1 when neither has any. { index, items }, kept per plan;
    // photosKnown has it once it is in, for the screens drawn after that.
    const photosOf = new WeakMap();
    const photosKnown = new WeakMap();
    function firstPhotos(plan) {
        if (!photosOf.has(plan)) {
            const found = exerciseLib().then(() => {
                const items = plan.days[0].exercises.slice(0, 2).map((exercise) => {
                    const item = window.BroteinExercises.find(exercise.name);
                    return item && item.photo ? item : null;
                });
                const value = { index: items.findIndex(Boolean), items };
                photosKnown.set(plan, value);
                return value;
            });
            found.catch(() => photosOf.delete(plan));
            photosOf.set(plan, found);
        }
        return photosOf.get(plan);
    }

    // The exercise the preview and the tour show with photos: { name, item }, or null.
    function heroLift(plan, found) {
        return found && found.index !== -1 ? { name: plan.days[0].exercises[found.index].name, item: found.items[found.index] } : null;
    }

    // Fetched and decoded now, so the preview draws it at once.
    function preload(url) {
        const image = new Image();
        image.src = url;
        return image.decode();
    }

    // The photos the preview opens with, fetched while the plan builds: the
    // first frame, or in the violet look both frames and the small photo
    // beside each open exercise.
    function heroPhotos(found, shown) {
        if (!VIOLET) return preload(liftUrl(shown.item.photo, 0, ...HERO));
        found.items.forEach((item) => {
            if (item) preload(liftUrl(item.photo, 0, ...THUMB)).catch(() => {});
        });
        return Promise.all([0, 1].map((frame) => preload(liftUrl(shown.item.photo, frame, ...HERO))));
    }

    // As food-plan-menu.js (GOAL_FROM_WORKOUT) maps a workout goal.
    const FOOD_GOAL = { muscle: 'muscle', loss: 'loss', strength: 'muscle', health: 'maintain' };
    let targetsFor = { key: '', promise: null, value: null };

    // The calories and protein the food plan starts from: the same function
    // (food-plan-engine.js) with the same inputs, so they are the numbers the
    // food plan will show. Only the script loads, not the recipes.
    // { kcal, protein }, kept for the answers it was worked out from.
    function foodTargets() {
        const answers = engineAnswers();
        const key = JSON.stringify(answers);
        if (targetsFor.key !== key || !targetsFor.promise) {
            const loaded = window.BroteinFoodEngine ? Promise.resolve() : loadScript('/js/food-plan-engine.js?v=2');
            const entry = { key, promise: null, value: null };
            entry.promise = loaded.then(() => {
                const result = window.BroteinFoodEngine.targets({
                    age: answers.age,
                    heightCm: answers.height,
                    weightKg: answers.weight,
                    gender: answers.gender,
                    goal: FOOD_GOAL[answers.goal],
                    days: Math.min(6, Number(answers.days) || 0)
                });
                entry.value = { kcal: result.kcal, protein: result.protein };
                return entry.value;
            });
            entry.promise.catch(() => {
                if (targetsFor === entry) targetsFor = { key: '', promise: null, value: null };
            });
            targetsFor = entry;
        }
        return targetsFor.promise;
    }

    const knownTargets = () => (targetsFor.key === JSON.stringify(engineAnswers()) ? targetsFor.value : null);

    // A photo that never comes leaves its tile (the barbell, the food icon) under it.
    function dropBrokenPhotos(root) {
        root.addEventListener('error', (event) => {
            if (event.target.tagName === 'IMG') event.target.remove();
        }, true);
    }

    // "a, b and c" in the interface language (no comma before "and" in
    // English, as food-questions.js writes it).
    function listOf(items) {
        try {
            return new Intl.ListFormat(language() === 'en' ? 'en-GB' : language(), { style: 'long', type: 'conjunction' }).format(items);
        } catch (error) {
            return items.join(', ');
        }
    }

    // The injury answers as the words "Working around your {areas}" takes.
    // Elbows and wrists are two words, so the list reads "shoulders, elbows
    // and wrists", not "shoulders and elbows and wrists".
    const AREA_WORDS = { knee: ['knees'], back: ['lower back'], shoulder: ['shoulders'], elbow: ['elbows', 'wrists'] };
    const injuriesOf = (answers) => answers.injuries.filter((key) => AREA_WORDS[key]);
    const areasOf = (injuries) => listOf(injuries.flatMap((key) => AREA_WORDS[key].map(t)));

    // ---- building ---------------------------------------------------------------------
    // The engine builds the plan at once. The screen then goes through what it
    // did for these answers, a step at a time, each with what came out of it.
    // The pace of steps 1 to 6 is ours; 7 and 8 also wait for real downloads
    // (Day 1's photos, the food targets), BUILD_WAIT_MS longer at most. Then
    // the plan is ready for READY_MS. Not a history entry, so Back from the
    // plan is the last question.
    const BUILD_STEP_MS = 1100;
    const BUILD_WAIT_MS = 1500;
    const READY_MS = 1600;
    const READY_AGAIN_MS = 1200;

    // The steps for this plan, as { line, detail, wait, failed }: detail is
    // the result shown under a finished step ('' for none, null when it comes
    // from the wait); wait a download the step waits for too, giving the
    // detail; failed the line a step ends on when its download fails.
    function buildSteps(plan, answers) {
        const injuries = injuriesOf(answers);
        const kit = EQUIPMENT_TIERS[answers.equipment] || EQUIPMENT_TIERS.full;
        const prescription = GOAL_PRESCRIPTION[answers.goal] || GOAL_PRESCRIPTION.muscle;
        const place = Q.byId('equipment').options.find((option) => option.value === answers.equipment);
        const dayNames = weekdayNames('short');
        const steps = [
            { line: say('Picking your split'), detail: escapeHtml(listOf([...new Set(plan.days.map((day) => day.title))])) },
            { line: say('Choosing exercises for your kit'), detail: place ? say(place.note || place.label) : '' }
        ];
        if (injuries.length) {
            // What the injuries rule out of this kit (the avoid lists in plan-engine.js).
            const out = EXERCISES.filter((exercise) => kit.includes(exercise.equip) && exercise.avoid.some((key) => injuries.includes(key))).length;
            steps.push({
                line: say('Working around your {areas}', { areas: areasOf(injuries) }),
                detail: out === 1 ? say('1 exercise left out') : say('{n} exercises left out', { n: number(out) })
            });
        } else {
            steps.push({
                line: say('Matching the lifts to your experience'),
                detail: say(answers.experience === 'beginner' ? 'Simpler lifts first' : 'Harder lifts included')
            });
        }
        // "Most sets": raises, flys, rear delts and calves get the engine's
        // isoReps, and some moves their own reps (plan-engine.js, repsFor).
        const reps = answers.goal === 'strength' ? '{reps} reps on the heavy lifts, with a rep or two to spare'
            : prescription.rir === '0–1' ? '{reps} reps on most sets, close to failure' : '{reps} reps on most sets, with a rep or two to spare';
        const training = Q.weekOf(answers).map((entry, index) => (entry.type === 'training' ? dayNames[index] : null)).filter(Boolean);
        steps.push(
            { line: say('Setting reps for your goal'), detail: say(reps, { reps: prescription.mainReps }) },
            // The engine trims each session to the time chosen and often lands
            // well under it, so the line names no limit: only the time it came
            // to, which counts the warm-up (plan-engine.js, estimateMinutes).
            { line: say('Fitting each session to your time'), detail: say('About {m} minutes each, warm-up included', { m: plan.sessionMinutes }) },
            { line: say('Placing your sessions in the week'), detail: escapeHtml(listOf(training)) },
            {
                // The result is the exercise the preview shows big, which is open there.
                line: say('Getting the form photos for Day 1'),
                detail: null,
                wait: firstPhotos(plan).then((found) => {
                    const shown = heroLift(plan, found);
                    return shown ? heroPhotos(found, shown).then(() => say('{name}, start and end of the move', { name: shown.name })) : '';
                }),
                failed: say('Form photos will load later')
            },
            {
                line: say('Working out your calories and protein'),
                detail: null,
                wait: foodTargets().then((value) => say('About {kcal} kcal and {protein} g protein a day', { kcal: number(value.kcal), protein: number(value.protein) })),
                failed: say('Your food targets come with the food plan')
            }
        );
        // Started now, in parallel; a screen left early leaves no unhandled failure.
        steps.forEach((step) => { if (step.wait) step.wait.catch(() => {}); });
        return steps;
    }

    function buildingScreen() {
        const answers = engineAnswers();
        const builtWith = JSON.stringify(answers);
        let failed = false;
        try {
            builtPlan = Q.build(answers);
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
        const plan = builtPlan;
        const name = draft.answers.name;
        const readyLine = `<p class="intro-sub">${say('{days} sessions a week, about {minutes} minutes each.', { days: plan.days.length, minutes: plan.sessionMinutes })}</p>`;

        // The same answers as the last full build (Back to the last question,
        // then on again): only the moment it is ready, so looking back costs
        // no second wait. Changed answers get the whole build.
        if (draft.builtFor === builtWith) {
            firstPhotos(plan).catch(() => {});
            foodTargets().catch(() => {});
            return {
                body: `<div class="intro-building is-ready">
                    <span class="intro-ready-mark" aria-hidden="true">${TICK_SVG}</span>
                    <h1 class="intro-title" tabindex="-1">${say('Your plan is ready, {name}.', { name })}</h1>
                    ${readyLine}
                </div>`,
                wire() {
                    later(() => go('preview'), READY_AGAIN_MS);
                }
            };
        }

        const steps = buildSteps(plan, answers);
        const rows = steps.map((step) => `<li>
                <span class="intro-build-mark" aria-hidden="true"></span>
                <span class="intro-build-text"><span class="intro-build-line">${step.line}</span>${step.detail === '' ? '' : `<span class="intro-build-detail" data-no-translate>${step.detail ?? '&nbsp;'}</span>`}</span>
            </li>`).join('');
        return {
            body: `<div class="intro-building">
                <span class="intro-building-face">${avatar(56)}</span>
                <h1 class="intro-title" tabindex="-1">${say('Building your plan, {name}', { name })}</h1>
                <div class="intro-progress intro-build-bar" role="progressbar" aria-label="${escapeHtml(t('Progress'))}" aria-valuemin="0" aria-valuemax="${steps.length}" aria-valuenow="0"><span style="--p:0"></span></div>
                <ol class="intro-build">${rows}</ol>
                <p class="hide" role="status" id="introReady"></p>
            </div>`,
            wire() {
                const box = main.querySelector('.intro-building');
                const items = Array.from(box.querySelectorAll('.intro-build li'));
                const bar = box.querySelector('.intro-build-bar');

                // The plan is ready: a tick in place of the icon, the heading
                // says so (read out once), then the plan.
                const ready = () => {
                    draft.builtFor = builtWith;
                    saveDraft();
                    box.classList.add('is-ready');
                    box.querySelector('.intro-building-face').outerHTML = `<span class="intro-ready-mark" aria-hidden="true">${TICK_SVG}</span>`;
                    const heading = box.querySelector('h1');
                    heading.innerHTML = say('Your plan is ready, {name}.', { name });
                    heading.insertAdjacentHTML('afterend', readyLine);
                    bar.setAttribute('aria-valuetext', heading.textContent);
                    $('introReady').textContent = heading.textContent;
                    later(() => go('preview'), READY_MS);
                };

                // A step is over: a tick and its result, or a dash and the line
                // for a download that failed. The bar moves on, then the next step.
                const end = (index, ok, detail) => {
                    const item = items[index];
                    const slot = item.querySelector('.intro-build-detail');
                    if (ok) {
                        item.classList.add('is-done');
                        if (detail && slot) slot.innerHTML = detail;
                    } else {
                        item.classList.add('is-skipped');
                        item.querySelector('.intro-build-line').innerHTML = steps[index].failed;
                        if (slot) slot.remove();
                    }
                    bar.querySelector('span').style.setProperty('--p', String((index + 1) / steps.length));
                    bar.setAttribute('aria-valuenow', String(index + 1));
                    run(index + 1);
                };

                const run = (index) => {
                    if (index === steps.length) {
                        ready();
                        return;
                    }
                    const step = steps[index];
                    const item = items[index];
                    item.classList.add('is-shown');
                    // Asked where it is, a screen reader says the step, not a number.
                    bar.setAttribute('aria-valuetext', item.querySelector('.intro-build-line').textContent);
                    // A short screen scrolls with the newest step; never smoothly.
                    item.scrollIntoView({ block: 'nearest', behavior: 'instant' });
                    if (!step.wait) {
                        later(() => end(index, true, null), BUILD_STEP_MS);
                        return;
                    }
                    // A download step: as long as the others at least, then until
                    // the download is in, or BUILD_WAIT_MS more at most.
                    let outcome = null;
                    step.wait.then((detail) => { outcome = { ok: true, detail }; }, () => { outcome = { ok: false }; });
                    later(() => {
                        let over = false;
                        const finish = () => {
                            if (over || !item.isConnected) return;
                            over = true;
                            end(index, Boolean(outcome && outcome.ok), outcome && outcome.detail);
                        };
                        if (outcome) {
                            finish();
                            return;
                        }
                        step.wait.then(finish, finish);
                        later(finish, BUILD_WAIT_MS);
                    }, BUILD_STEP_MS);
                };
                run(0);
            }
        };
    }

    // ---- the plan, open and veiled -------------------------------------------------------
    // Letters a veiled row is made of: no f, j, q, x or z, so it reads as words.
    const VEIL_LETTERS = 'abcdeghiklmnoprstuvwy';

    // The shape of his real plan, not its words: the real ones arrive with the
    // trial. Each letter becomes a random one (a capital stays a capital) and
    // each digit a random digit; spaces and × – - & stay. So the rows have the
    // plan's word lengths, while nothing on the page, read out or copied is
    // an exercise, a set or a rep of it.
    function veil(text) {
        const letter = () => VEIL_LETTERS[Math.floor(Math.random() * VEIL_LETTERS.length)];
        return String(text)
            .replace(/\p{L}/gu, (real) => (real === real.toLowerCase() ? letter() : letter().toUpperCase()))
            .replace(/\p{Nd}/gu, () => String(Math.floor(Math.random() * 10)));
    }

    const setsOf = (exercise) => `${exercise.sets} × ${exercise.reps}`;

    // Rows like the open ones, blurred (brotein.css), hidden from screen
    // readers: each locked block has its own sentence for them.
    function veiled(exercises) {
        const rows = exercises.map((exercise) => `<li><span>${escapeHtml(veil(exercise.name))}</span><b>${escapeHtml(veil(setsOf(exercise)))}</b></li>`).join('');
        return `<div class="intro-veil" aria-hidden="true" data-no-translate><ul>${rows}</ul></div>`;
    }

    // An exercise photo in the food plan's tile: the barbell shows while it
    // loads, and stays if it never comes (dropBrokenPhotos).
    const liftPic = (item, frame, [width, height], extra = '') => `<span class="fp-pic${extra}"><i class="ph ph-barbell" aria-hidden="true"></i>${item ? `<img src="${escapeHtml(liftUrl(item.photo, frame, width, height))}" alt="" decoding="async">` : ''}</span>`;

    // Day 1's first two exercises, readable. The first with photos is big,
    // the start and the end of the move side by side; the other is a row
    // with a small photo. They keep the plan's order. Until the library has
    // answered (found null), the first is big, on the barbell tiles.
    function openLifts(day, found) {
        const hero = found && found.index !== -1 ? found.index : 0;
        return day.exercises.slice(0, 2).map((exercise, index) => {
            const item = found ? found.items[index] : null;
            const text = `<span class="intro-row-name" data-no-translate>${escapeHtml(exercise.name)}</span><b>${escapeHtml(setsOf(exercise))}</b>`;
            return index === hero
                ? `<div class="intro-lift"><div class="intro-lift-photos">${liftPic(item, 0, HERO)}${liftPic(item, 1, HERO)}</div><div class="intro-row">${text}</div></div>`
                : `<div class="intro-row">${liftPic(item, 0, THUMB, ' intro-thumb')}${text}</div>`;
        }).join('');
    }

    function previewScreen() {
        const answers = engineAnswers();
        const plan = currentPlan();
        const week = Q.weekOf(answers);
        const names = weekdayNames('short');
        const injuries = injuriesOf(answers);
        const chips = [GOAL_LABELS[answers.goal], EXPERIENCE_LABELS[answers.experience], EQUIPMENT_LABELS[answers.equipment]]
            .filter(Boolean).map((label) => `<span>${escapeHtml(t(label))}</span>`)
            .concat(injuries.length ? `<span>${say('Working around your {areas}', { areas: areasOf(injuries) })}</span>` : [])
            .join('');
        const cells = week.map((entry, index) => entry.type === 'training'
            ? `<span class="is-train"><small data-no-translate>${escapeHtml(names[index])}</small><b>${entry.dayNumber}</b></span>`
            : `<span><small data-no-translate>${escapeHtml(names[index])}</small><span class="hide">${say('Rest')}</span></span>`).join('');
        // Day titles stay English: some ('Legs', 'Arms', 'Back') match words
        // i18n.js translates elsewhere, and a half-translated week reads worse.
        const head = (day, index) => `<span class="day-tag">${say('Day {n}', { n: index + 1 })}</span>
            <span class="intro-day-title" data-no-translate>${escapeHtml(day.title)}</span>
            <span class="intro-day-meta">${say('{n} exercises, about {m} min', { n: day.exercises.length, m: day.minutes })}</span>`;
        const first = plan.days[0];
        const more = first.exercises.slice(2);
        const total = exerciseCount(plan);
        const firstLocked = more.length ? `<div class="intro-locked">
                <p class="hide">${more.length === 1 ? say('1 more exercise, locked until your free week starts.') : say('{n} more exercises, locked until your free week starts.', { n: more.length })}</p>
                ${veiled(more)}
                <span class="intro-veil-lock" aria-hidden="true"><i class="ph ph-lock-simple" aria-hidden="true"></i><span>${say('Unlocks when your free week starts')}</span></span>
            </div>` : '';
        // The other days: their heads readable, their exercises veiled. They
        // do not open.
        const locked = plan.days.slice(1).map((day, offset) => `
            <section class="intro-day is-locked">
                <div class="intro-day-head" aria-hidden="true">${head(day, offset + 1)}<i class="ph ph-lock-simple" aria-hidden="true"></i></div>
                <p class="hide">${say('Day {n}, {title}: {count} exercises, about {m} minutes. Locked until your free week starts.', { n: offset + 2, title: day.title, count: day.exercises.length, m: day.minutes })}</p>
                ${veiled(day.exercises.slice(0, 3))}
            </section>`).join('');
        const known = photosKnown.get(plan) || null;
        // His answers as chips come after the days, so the first view at
        // 390 x 844 reaches Day 1's veiled rows and their lock.
        return {
            top: true,
            body: `<div class="intro-head">
                    <h1 class="intro-title" tabindex="-1">${say('{name}, here is your week.', { name: draft.answers.name })}</h1>
                    <p class="intro-sub">${say('{days} sessions a week, about {minutes} minutes each.', { days: plan.days.length, minutes: plan.sessionMinutes })} ${say('The first two exercises of Day 1 are open. The other {n} unlock when your free week starts.', { n: total - 2 })}</p>
                </div>
                <div class="intro-week">${cells}</div>
                <div class="intro-days">
                    <section class="intro-day is-open">
                        <div class="intro-day-head">${head(first, 0)}</div>
                        <div class="intro-lifts" id="introLifts">${openLifts(first, known)}</div>
                        ${firstLocked}
                    </section>
                    ${locked}
                </div>
                <div class="intro-chips">${chips}</div>
                <div class="intro-unlock">
                    <h2 class="intro-h2">${say('Unlock your full plan')}</h2>
                    <p>${say('All {n} days and {total} exercises, with their sets and reps and how to do each one.', { n: plan.days.length, total })}</p>
                </div>
                <p class="intro-fine">${say('Plans are for information, not medical advice. Talk to a doctor before you start a new routine.')}</p>`,
            bar: `<p class="intro-bar-note">${say('7 days free. Nothing to pay today.')}</p>
                <button type="button" class="btn accent wide intro-main" id="introNext">${say('See what you get')}</button>`,
            wire() {
                $('introNext').addEventListener('click', () => go('tour'));
                dropBrokenPhotos(main.querySelector('.intro-body'));
                // After a reload the photos are not in yet: they fill in when
                // the library answers. The food targets get going for the tour.
                if (!known) {
                    firstPhotos(plan).then((found) => {
                        const box = $('introLifts');
                        if (current === 'preview' && box) box.innerHTML = openLifts(first, found);
                    }).catch(() => { /* the barbell tiles stay */ });
                }
                foodTargets().catch(() => {});
            }
        };
    }

    // ---- what you get -----------------------------------------------------------------
    // Before the price: what the free week gives, part by part, each with a
    // picture. The welcome's cards are drawn as they are (their names and
    // numbers are examples, as the fine print says), beside his own plan,
    // his first exercise's photos and his food targets; the two food cards
    // take his targets, so no sample day disagrees with them. Each part is
    // tagged the way the database rules have it (schema.sql): building a
    // plan and the food plan need Premium, the rest stays free after the trial.
    function tourScreen() {
        const answers = engineAnswers();
        const plan = currentPlan();
        const found = photosKnown.get(plan) || null;
        const shown = heroLift(plan, found);
        const targets = knownTargets();
        const tag = (premium) => (premium
            ? `<span class="intro-tag is-premium">${say('Premium')}</span>`
            : `<span class="intro-tag is-free">${say('Stays free')}</span>`);
        const section = (title, premium, picture, line) => `<section class="intro-sec">
                <div class="intro-sec-head"><h2 class="intro-h2">${say(title)}</h2>${tag(premium)}</div>
                ${picture}
                <p class="intro-sec-line">${line}</p>
            </section>`;
        // A sideways row of cards. A picture: the section's words carry it for
        // screen readers, and it stays out of the Tab order (as the belt).
        const cards = (list) => `<div class="intro-cards" aria-hidden="true" tabindex="-1">${list.map(([key, view]) => featCard(featureBy(key), view)).join('')}</div>`;
        // The plan's first lift names the workout card; on a bodyweight plan the
        // sample's kilos would not fit it, so it keeps the sample's bench press.
        const liftName = answers.equipment === 'bodyweight' ? undefined : plan.days[0].exercises[0].name;
        const after = (title, icon, lines) => `<div><h3>${say(title)}</h3><ul>${lines.map((line) => `<li><i class="ph ${icon}" aria-hidden="true"></i><span>${say(line)}</span></li>`).join('')}</ul></div>`;
        return {
            top: true,
            body: `<div class="intro-tour">
                <div class="intro-head">
                    <h1 class="intro-title" tabindex="-1">${say("Here's what you get, {name}.", { name: draft.answers.name })}</h1>
                    <p class="intro-sub">${say('All of it is yours free for 7 days. Your plan and everything you log stay yours after that.')}</p>
                </div>
                ${section('Your plan, built from your answers', true,
                    `<div class="feat intro-plan-card" aria-hidden="true">${planWeek(plan, Q.weekOf(answers))}</div>`,
                    say('All {days} days and {total} exercises open when your free week starts, and stay yours after it. A new plan when your goals change needs Premium.', { days: plan.days.length, total: exerciseCount(plan) }))}
                ${section("Today's workout, set by set", false,
                    cards([['workout', featureWorkout(liftName)], ['forms', featureForms(shown)], ['calendar', featureCalendar()]]),
                    say('Every set starts from what you lifted last time, so most take one tap. After each set, a 90-second rest counts down.'))}
                ${section('An exercise library with photos', false,
                    `<div class="intro-lib" aria-hidden="true">${libraryPicture()}</div>`,
                    `<span id="introLibLine">${libraryLine()}</span>`)}
                ${section('A food plan to match', true,
                    `<div id="introTargets">${targetsBlock(targets)}</div>${cards([['meals', featureMeals(targets)], ['protein', featureProtein(targets)], ['cook', featureCook()], ['shopping', featureShopping()]])}`,
                    say('Real recipes sized to your calories and protein, a shopping list by aisle, and cook mode with a timer on the steps that need one.'))}
                ${section('Progress you can see', false,
                    cards([['streak', featureStreak()], ['profile', featureProfile()], ['chats', featureChats()]]),
                    say('Finish your planned sessions and your streak grows. Your calendar and profile show every week you trained.'))}
                ${proofBlock()}
                <section class="intro-sec">
                    <h2 class="intro-h2">${say('After your 7 days')}</h2>
                    <div class="intro-after">
                        ${after('With Premium', 'ph-sparkle', ['A new plan when your goals change', 'Making or changing a food plan, and swapping meals', 'Your own accent colour and the Premium mark'])}
                        ${after('Stays free', 'ph-check', ['Your plan, with swaps and moved days', "Today's workout and everything you log", 'The exercise library', 'Your streak, calendar and profile', 'Friends and chats'])}
                    </div>
                </section>
                <p class="intro-fine">${say("The pictures are Brotein's own screens. Names and numbers in them are examples, apart from your plan and your food targets.")}</p>
            </div>`,
            bar: `<p class="intro-bar-note">${say('7 days free. Nothing to pay today.')}</p>
                <button type="button" class="btn accent wide intro-main" id="introNext">${say('Continue')}</button>`,
            wire() {
                $('introNext').addEventListener('click', () => go('paywall'));
                const tour = main.querySelector('.intro-tour');
                dropBrokenPhotos(tour);
                // The cards' photos come in once the screen has settled, so the
                // ones further along a row are there by the time it is swiped.
                later(() => tour.querySelectorAll('img[loading="lazy"]').forEach((img) => { img.loading = 'eager'; }), 400);
                // After a reload: his photos, the library's counts and his
                // targets fill in as they arrive.
                if (!found) {
                    firstPhotos(plan).then((value) => {
                        const now = heroLift(plan, value);
                        if (current !== 'tour' || !now) return;
                        const forms = tour.querySelector('.feat-view.is-forms');
                        if (forms) forms.innerHTML = featureForms(now);
                    }).catch(() => { /* the squat stays */ });
                }
                exerciseLib().then(() => {
                    if (current === 'tour') $('introLibLine').innerHTML = libraryLine();
                }).catch(() => { /* the line without the counts stays */ });
                // The food cards wait for them without numbers.
                if (!targets) {
                    foodTargets().then((value) => {
                        if (current !== 'tour') return;
                        $('introTargets').innerHTML = targetsBlock(value);
                        tour.querySelector('.feat-view.is-meals').innerHTML = featureMeals(value);
                        tour.querySelector('.feat-view.is-protein').innerHTML = featureProtein(value);
                    }).catch(() => { /* the food cards say enough */ });
                }
            }
        };
    }

    // His week as the plan card draws it: the training days numbered, the
    // length of a session, and each day's title.
    function planWeek(plan, week) {
        const letters = weekdayNames('narrow');
        const days = week.map((entry, index) => (entry.type === 'training'
            ? `<span class="is-on"><small>${escapeHtml(letters[index])}</small><b>${entry.dayNumber}</b></span>`
            : `<span><small>${escapeHtml(letters[index])}</small></span>`)).join('');
        const titles = plan.days.map((day, index) => `<span class="intro-plan-day"><span class="day-tag">${say('Day {n}', { n: index + 1 })}</span><b data-no-translate>${escapeHtml(day.title)}</b></span>`).join('');
        return `<div class="feat-days" data-no-translate>${days}</div>
            <p class="feat-line">${say('{days} sessions a week, about {minutes} minutes each.', { days: plan.days.length, minutes: plan.sessionMinutes })}</p>
            <div class="intro-plan-days">${titles}</div>`;
    }

    // Four moves from the library, at the end of each: his own lift is on the
    // forms card above. None is in plan-engine.js, so no photo's address can
    // name an exercise his plan keeps veiled; one added to the engine should
    // be swapped out here. Barbell, dumbbell, body weight and a machine.
    const LIBRARY_MOVES = ['Barbell_Deadlift', 'Arnold_Dumbbell_Press', 'Hanging_Leg_Raise', 'Seated_Leg_Curl'];

    function libraryPicture() {
        return `<div class="intro-lib-photos">${LIBRARY_MOVES.map((photo) => liftPic({ photo }, 1, LIBRARY)).join('')}</div>`;
    }

    // The library's real counts once it has loaded, the same words without them before.
    function libraryLine() {
        const items = window.BroteinExercises ? window.BroteinExercises.all() : [];
        if (!items.length) return say("The steps for every exercise in your plan, and photos of the start and the end of most moves. Don't like an exercise in your plan? Swap it.");
        return say("{n} exercises in the library, {m} with photos of the start and the end of the move. Don't like one in your plan? Swap it.", {
            n: number(items.length),
            m: number(items.filter((item) => item.photo).length)
        });
    }

    // His starting calories and protein, big; nothing until they are known.
    function targetsBlock(value) {
        if (!value) return '';
        return `<div class="intro-targets">
                <span><b data-no-translate>${escapeHtml(number(value.kcal))}</b><small>${say('kcal a day')}</small></span>
                <span><b data-no-translate>${escapeHtml(`${number(value.protein)} g`)}</b><small>${say('protein a day')}</small></span>
                <p>${say('Starting targets, from your body, your training and your goal.')}</p>
            </div>`;
    }

    // What members say, and how many there are, goes here: only real numbers
    // and real reviews given with consent (FTC 16 CFR 465, UWG Anhang Nr. 23b
    // and 23c). Until then it stays empty.
    function proofBlock() {
        return '';
    }

    // A price in dollars, shown in the local currency as an estimate once
    // local-price.js has the rate (BroteinPrice.refresh in show()).
    const price = (usd, text) => `<span data-local-price data-usd-price="${usd}">${text}</span>`;

    // The plan choice: yearly first and chosen unless they picked monthly.
    // The same markup is on upgrade.html (brotein.css, .plan-choice). Yearly
    // is $59.99: $5.00 a month, $0.16 a day.
    function planChoice(chosen) {
        const option = (plan, inner) => `<button type="button" class="plan-choice-opt" role="radio" aria-checked="${chosen === plan}" tabindex="${chosen === plan ? 0 : -1}" data-plan="${plan}">${inner}</button>`;
        return `<div class="plan-choice" role="radiogroup" aria-label="${escapeHtml(t('Choose your plan'))}">
            ${option('yearly', `
                <span class="plan-choice-top"><b>${say('Yearly')}</b><span class="plan-choice-save">${say('Save 37%')}</span></span>
                <span class="plan-choice-price">${price('59.99', '$59.99')} ${say('a year')}</span>
                <span class="plan-choice-note" data-no-translate>${say('About {month} a month, or {day} a day', {}, { month: price('5', '$5.00'), day: price('0.16', '$0.16') })}</span>`)}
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

    // The price, after the plan and what Premium gives. Monthly for a year
    // ($7.99 x 12 = $95.88) is set beside yearly as a comparison, never as
    // an old price. The free week ends by itself: the app cannot remind
    // anyone before it does (send-reminders has no such message), so the
    // timeline promises no reminder.
    function paywallScreen() {
        const ends = new Date(Date.now() + TRIAL_DAYS * 864e5);
        return {
            top: true,
            body: `<div class="intro-head">
                    <h1 class="intro-title" tabindex="-1">${say('Try Premium free for 7 days')}</h1>
                    <p class="intro-sub">${say('Your plan is ready, {name}. Start your free week to unlock all {total} exercises and keep them.', { name: draft.answers.name, total: exerciseCount(currentPlan()) })}</p>
                </div>
                ${planChoice(draft.plan === 'monthly' ? 'monthly' : 'yearly')}
                <p class="intro-anchor" data-no-translate>${say('Yearly saves {saving} against paying monthly for a year ({total}).', {}, { saving: price('35.89', '$35.89'), total: price('95.88', '$95.88') })}</p>
                <ol class="intro-timeline">
                    <li><b>${say('Today')}</b><span>${say('Your full plan unlocks and is saved, and Premium opens. Nothing to pay.')}</span></li>
                    <li><b>${escapeHtml(shortDate(ends))}</b><span>${say('Your free week ends. Premium switches off by itself, with no charge.')}</span></li>
                </ol>
                <div class="intro-print">
                    <p class="intro-fine">${say('This is a test build. No payment is taken and no card is needed.')}</p>
                    <p class="intro-fine">${say('When the 7 days end, Premium switches off on its own. You keep your free account, your plan and everything you logged.')}</p>
                    <p class="intro-fine">${say('Once billing is live, you only pay if you choose to subscribe.')}</p>
                    <p class="intro-fine">${say('Local prices are estimates. All transactions are processed in USD.')}</p>
                </div>`,
            bar: `<div id="trialCaptcha" class="captcha-widget"></div>
                <button type="button" class="btn accent wide intro-main" id="introTrial">${say('Start my free trial')}</button>
                <p class="intro-terms">${say("By starting you confirm you are at least 13, have a parent's OK if you are under 18, and agree to the")} <a href="/html/tos.html">${say('Terms of Service')}</a> ${say('and')} <a href="/html/privacy.html">${say('Privacy Policy')}</a>.</p>
                <p class="intro-status status" id="introStatus" role="status" aria-live="polite"></p>`,
            wire() {
                wirePlanChoice(main.querySelector('.plan-choice'), (plan) => {
                    draft.plan = plan;
                    saveDraft();
                });
                $('introTrial').addEventListener('click', startTrial);
                // The security check gets going now, so its token is ready by the
                // time they tap. Not needed once the account exists.
                // Its box stays shut unless Cloudflare asks for a tap (captcha.js);
                // while it asks, a line says why it is there, unless a failed
                // start is being explained: then the open box says enough.
                const onAsk = (on) => {
                    const line = $('introStatus');
                    if (current !== 'paywall' || !line) return;
                    if (on && !line.classList.contains('bad')) setStatus(tapLine());
                    else if (!on && line.textContent === tapLine()) setStatus('');
                };
                hasSession().then((signedIn) => {
                    if (!signedIn && window.BroteinCaptcha && current === 'paywall') {
                        window.BroteinCaptcha.render('trialCaptcha', { onAsk }).catch((error) => console.warn('The security check did not load:', error));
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
        // While Cloudflare asks for a tap, its line stays: that tap is what the start waits for.
        const asking = () => Boolean($('trialCaptcha') && $('trialCaptcha').classList.contains('is-asking'));
        setStatus(asking() ? tapLine() : '');
        try {
            let session = await currentSession();

            // 1. The account, made only now, behind the security check.
            if (!session) {
                const captcha = window.BroteinCaptcha;
                const slow = window.setTimeout(() => { if (!asking()) setStatus(t('Running the security check...')); }, 600);
                let token = '';
                try {
                    token = captcha ? await captcha.token('trialCaptcha') : '';
                } finally {
                    window.clearTimeout(slow);
                }
                setStatus('');
                // No token while the box still asks: the tap never came, the connection is fine.
                if (!token && captcha && captcha.required) {
                    throw { intro: asking() ? tapLine() : t('The security check could not finish. Check your connection and try again.') };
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
        location.replace('/html/home.html');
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
                laterButton.addEventListener('click', () => location.replace('/html/home.html'));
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
        tour: tourScreen,
        paywall: paywallScreen,
        save: saveScreen
    };

    // ---- the violet look ----------------------------------------------------------
    // intro-violet.js draws every screen in the violet look. It decides
    // nothing: the answers, the draft, Back, the build, the trial and the
    // account all stay here, and its screens reuse these screens' wiring
    // (SCREENS) wherever they do the same thing. The default look never
    // gets a VIEW. index.html asks for the two files with the page, so the
    // first screen doesn't wait for them and the service worker stores them
    // with the intro; loadView() fetches them only if they aren't there yet.
    // If they cannot load, the screens above are drawn.
    let VIEW = null;
    const VIEW_SCRIPTS = ['/js/intro-photos.js?v=2', '/js/intro-violet.js?v=2'];
    function loadView() {
        const loaded = window.BroteinIntroPhotos && window.BroteinIntroViolet;
        return (loaded ? Promise.resolve() : Promise.all(VIEW_SCRIPTS.map(loadScript))).then(() => {
            VIEW = makeView();
        }).catch((error) => console.error('The violet intro could not load:', error));
    }
    const makeView = () => window.BroteinIntroViolet({
        main, Q, t, say, escapeHtml, $, reduced, language,
        draft: () => draft, saveDraft, go, swap, show, back, later,
        current: () => current,
        moving: (value) => {
            if (typeof value === 'boolean') moving = value;
            return moving;
        },
        trialEndsAt: () => trialEndsAt,
        SCREENS, QUESTION_STEPS, questionFor, labelFor, nextOf, setStatus,
        bodyValues, engineAnswers, usesImperial, memberName, homeScreenCard, openHomeScreenSheet,
        weekdayNames, number, listOf, injuriesOf, areasOf,
        currentPlan, setPlan: (plan) => { builtPlan = plan; }, exerciseCount, buildSteps,
        firstPhotos, knownPhotos: (plan) => photosKnown.get(plan) || null, heroLift, liftUrl, preload, HERO, THUMB,
        foodTargets, knownTargets, dishUrl: (key, size) => dishUrl(DISHES[key], size),
        veil, setsOf, dropBrokenPhotos, price,
        timing: { BUILD_STEP_MS, BUILD_WAIT_MS, READY_MS, READY_AGAIN_MS, TRIAL_DAYS }
    });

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
    const run = VIOLET ? () => loadView().then(begin) : begin;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
    else run();
})();
