// The intro in the violet look (index.html with data-look="violet"): the
// approved sign-up demo's design, in violet, on intro.js's own steps.
// intro.js still decides everything (where it starts, the answers and the
// draft, Back, the building steps, the trial and the account). It hands this
// file what it needs, BroteinIntroViolet(api), and draws these screens in
// place of its own. A screen that does what intro.js's screen does keeps its
// ids (introNext, introStatus, introCode, .intro-answers ...) and reuses its
// wiring (api.SCREENS[step]().wire); only the markup is new.
//
//   the photo wall  one tilted deck of photos (intro-photos.js) behind the
//                   code and question screens; each question slides it one
//                   card along and lifts that question's photo
//   the splash      the wordmark for a moment on a first open
//   your goal       the goal said back as a story card, inside q-goal
//   building        the liquid orb, filled step by step by the real steps
//   what you get    three story cards, then Less guessing, inside tour
//   the paywall     two rows of photos over the plans; what stays free in a sheet
//   save            the account form on a sheet over the dimmed wall
// The plan's labels (GOAL_LABELS ...) are plan-engine.js's globals.
(function () {
    window.BroteinIntroViolet = function (api) {
        const { main, Q, t, say, $, reduced } = api;
        const esc = api.escapeHtml;
        const draft = () => api.draft();
        const photo = (key, width) => (window.BroteinIntroPhotos ? window.BroteinIntroPhotos.url(key, width) : '');

        // Dates read day/month everywhere: 27/10.
        const dayMonth = (date) => String(date.getDate()).padStart(2, '0') + '/' + String(date.getMonth() + 1).padStart(2, '0');
        // "6–8" in the plan's words reads "6 to 8", as Workout writes it.
        const toRange = (html) => String(html).replace(/(\d)\s*–\s*(\d)/g, (all, a, b) => say('{a} to {b}', { a, b }));
        const icon = (name) => `<i class="ph ph-${name}" aria-hidden="true"></i>`;

        // ---- shared pieces ---------------------------------------------------------
        const heading = (html) => `<h1 class="iv-h1" tabindex="-1">${html}</h1>`;
        const lead = (html) => `<p class="iv-sub">${html}</p>`;
        const statusLine = () => '<p class="intro-status status" id="introStatus" role="status" aria-live="polite"></p>';
        // The question layout: room for the photo wall, then the words and answers low, near the thumb.
        const frame = (inner) => `<div class="iv-q"><div class="iv-spacer"></div><div class="iv-qbody">${inner}</div></div>`;
        const mainButton = (label, light, extra = '') => `<button type="button" class="btn ${light ? 'iv-light' : 'accent'} iv-btn intro-main" id="introNext"${extra}>${label}</button>`;

        const questionNumber = (step) => api.QUESTION_STEPS.findIndex((entry) => entry.step === step) + 1;

        // ---- the photo wall -----------------------------------------------------------
        // Columns of 4:5 cards turned -24 degrees. The middle column holds a
        // photo per screen (row k for the code, then each question); each
        // step slides the deck one card along its own axis and lifts that
        // card. A picture: hidden from screen readers.
        const PITCH_X = 182;
        const PITCH_Y = 226;
        const ODD = 104;
        const FOCUS = ['chalk', 'sunset', 'redDumbbell', 'tealRack', 'chalkClap', 'bottles', 'gymFloor', 'stretch', 'motion', 'ironPlate'];
        const FILLERS = ['stripLights', 'heavyRack', 'runners', 'emptyGym', 'neonGym', 'weightStack', 'tunnel', 'plateLock', 'gymCorner', 'floorPlate', 'lightRunner', 'deadlift', 'mountainRoad'];
        // A glass chip on some lifted cards, drawn like the app (decoration, never a result).
        const CHIPS = {
            0: () => `${icon('lock-simple')}<span>${say('Test build')}</span>`,
            1: () => `${icon('hand-waving')}<span class="iv-chip-name">${say('Hi there')}</span>`,
            2: () => `${icon('barbell')}<span>${say('Set {n} of {m}', { n: 2, m: 2 })}</span>`,
            4: () => `${icon('calendar-check')}<span>${say('Day {n}', { n: 1 })}</span>`,
            5: () => `${icon('timer')}<span>${say('Rest')} 1:30</span>`
        };
        let wall = null;
        let deck = null;
        let wallStep = -1;

        function buildWall(start) {
            wall = document.createElement('div');
            wall.className = 'iv-wall';
            wall.setAttribute('aria-hidden', 'true');
            const wide = window.innerWidth > 700;
            let cards = '';
            for (let c = wide ? -3 : -2; c <= (wide ? 3 : 2); c++) {
                for (let r = -3; r <= 12; r++) {
                    const key = c === 0 && r >= 0 && r < FOCUS.length ? FOCUS[r]
                        : FILLERS[(((r + 3) * 7 + (c + 3) * 11) % FILLERS.length + FILLERS.length) % FILLERS.length];
                    const near = Math.abs(r - start) <= 2;
                    const chip = c === 0 && CHIPS[r] ? `<span class="iv-chip">${CHIPS[r]()}</span>` : '';
                    cards += `<span class="iv-card" data-c="${c}" data-r="${r}" style="left:${c * PITCH_X}px;top:${r * PITCH_Y + (c % 2 ? ODD : 0)}px"><img src="${esc(photo(key, 420))}" alt="" decoding="async" loading="${near ? 'eager' : 'lazy'}">${chip}</span>`;
                }
            }
            wall.innerHTML = `<div class="iv-deck">${cards}</div>`;
            deck = wall.firstElementChild;
            wall.addEventListener('error', (event) => {
                if (event.target.tagName === 'IMG') event.target.remove();
            }, true);
            document.body.insertBefore(wall, document.body.firstChild);
        }

        const focusCard = (k) => deck && deck.querySelector(`.iv-card[data-c="0"][data-r="${k}"]`);

        // spec: { k, dim } or null for no wall.
        function setWall(spec) {
            if (!spec) {
                if (wall) wall.classList.remove('is-on', 'is-dim');
                return;
            }
            const first = !wall;
            if (first) buildWall(spec.k);
            const still = first || !wall.classList.contains('is-on');
            wall.classList.toggle('is-still', still);
            if (wallStep !== spec.k) {
                deck.style.setProperty('--shift', `${-spec.k * PITCH_Y}px`);
                deck.querySelectorAll('.iv-card.is-focus').forEach((card) => card.classList.remove('is-focus'));
                const card = focusCard(spec.k);
                if (card) card.classList.add('is-focus');
                wallStep = spec.k;
            }
            wall.classList.toggle('is-dim', Boolean(spec.dim));
            wall.classList.add('is-on');
            fitWall();
            if (still) {
                void wall.offsetHeight;
                window.setTimeout(() => wall.classList.remove('is-still'), 40);
            }
        }

        // The wall reaches a little under the headline, where it fades into
        // the page. A short wall (many answers, an open keyboard) shrinks the
        // deck and centres the lifted card in it, so it shows whole.
        const FOCUS_H = 278;
        function fitWall() {
            if (!wall || !wall.classList.contains('is-on')) return;
            const spacer = main.querySelector('.iv-spacer');
            // The status bar's height: the screen's own top padding.
            const page = main.querySelector('.iv-q, .iv-save');
            const top = page ? parseFloat(getComputedStyle(page).paddingTop) || 0 : 0;
            const height = spacer ? Math.round(spacer.getBoundingClientRect().height + 64) : window.innerHeight;
            wall.style.setProperty('--wall-h', `${height}px`);
            wall.classList.toggle('is-short', height < 260);
            let y = height * 0.48;
            let scale = window.innerWidth > 700 ? 1.18 : 1;
            if (wall.classList.contains('is-dim')) {
                y = Math.max(top + 150, window.innerHeight * 0.3);
            } else if (height < 420) {
                const from = top + 56;
                const to = height - 60;
                y = (from + to) / 2;
                scale = Math.max(0.5, Math.min(1, (to - from + 16) / FOCUS_H));
            }
            deck.style.setProperty('--dy', `${y.toFixed(1)}px`);
            deck.style.setProperty('--ds', scale.toFixed(3));
        }

        // An open keyboard on a phone (the visual viewport shrinks): the wall becomes a band.
        const touch = window.matchMedia('(pointer: coarse)');
        let fitting = 0;
        const refit = () => {
            window.cancelAnimationFrame(fitting);
            fitting = window.requestAnimationFrame(() => {
                const vv = window.visualViewport;
                document.documentElement.classList.toggle('iv-kb', Boolean(touch.matches && vv && vv.height < window.innerHeight - 120));
                fitWall();
            });
        };
        window.addEventListener('resize', refit);
        if (window.visualViewport) window.visualViewport.addEventListener('resize', refit);

        // The name chip on the lifted card says hello as the name is typed.
        function nameChip(value) {
            const span = focusCard(1) && focusCard(1).querySelector('.iv-chip-name');
            if (span) span.textContent = value ? t('Hi, {name}').replace('{name}', value) : t('Hi there');
        }

        // ---- the splash -----------------------------------------------------------------
        // The wordmark and the line for a moment, once a session, on a first
        // open at the code or the welcome. A tap skips it.
        const SPLASH_KEY = 'brotein_intro_splash';
        function splash() {
            try {
                if (sessionStorage.getItem(SPLASH_KEY)) return;
                sessionStorage.setItem(SPLASH_KEY, '1');
            } catch (error) {
                return;
            }
            const box = document.createElement('div');
            box.className = 'iv-splash';
            box.setAttribute('aria-hidden', 'true');
            box.innerHTML = `<img src="/photos/broteinlogo.png?v=1" alt="" width="200" height="81" decoding="async"><span class="iv-splash-bar"></span><p>${say('Less thinking, more lifting.')}</p>`;
            document.body.appendChild(box);
            let gone = false;
            const leave = () => {
                if (gone) return;
                gone = true;
                if (reduced) {
                    box.remove();
                    return;
                }
                box.classList.add('is-out');
                window.setTimeout(() => box.remove(), 320);
            };
            box.addEventListener('click', leave);
            window.setTimeout(leave, 900);
        }

        // ---- the top bar ----------------------------------------------------------------
        // Back in glass on the left; on a question, nine segments and "3 of 9"
        // (the words the food questions and the rest of the app use).
        const backButton = (className = 'intro-back') => `<button type="button" class="${className} iv-glass" aria-label="${esc(t('Back'))}">${icon('arrow-left')}</button>`;

        function topBar(step) {
            if (step === 'tour') {
                const bars = [0, 1, 2].map((index) => `<span class="${index < tourAt ? 'is-done' : index === tourAt ? 'is-now' : ''}"></span>`).join('');
                return `<header class="intro-top iv-top"><div class="intro-top-in">${backButton('iv-tour-back')}<div class="iv-segs is-story" aria-hidden="true"${tourAt > 2 ? ' hidden' : ''}>${bars}</div></div></header>`;
            }
            const n = questionNumber(step);
            if (!n || echoing(step)) return `<header class="intro-top iv-top"><div class="intro-top-in">${backButton()}</div></header>`;
            const total = api.QUESTION_STEPS.length;
            const segs = Array.from({ length: total }, (_, index) => `<span class="${index < n - 1 ? 'is-done' : index === n - 1 ? 'is-now' : ''}"></span>`).join('');
            return `<header class="intro-top iv-top"><div class="intro-top-in">${backButton()}
                <div class="iv-segs" role="progressbar" aria-label="${esc(t('Question {n} of {total}').replace('{n}', n).replace('{total}', total))}" aria-valuemin="1" aria-valuemax="${total}" aria-valuenow="${n}">${segs}</div>
                <span class="iv-count" aria-hidden="true" data-no-translate>${say('{n} of {total}', { n, total })}</span>
            </div></header>`;
        }

        // ---- the access code, and the code again after a break ----------------------
        // Six boxes drawn over one real field (intro.js checks it, counts the
        // tries and locks the screen).
        function codeScreen(relock) {
            const base = api.SCREENS[relock ? 'relock' : 'code']();
            const name = relock ? api.memberName() : '';
            const title = !relock ? say('Enter your access code') : name ? say('Welcome back, {name}.', { name }) : say('Welcome back.');
            const line = relock
                ? say('Brotein is in testing, so the access code is asked again after a break. Your plan and progress are safe.')
                : say('Brotein is in testing. Use the 6-digit code you were given.');
            const boxes = Array.from({ length: 6 }, (_, index) => `<span class="iv-box" data-i="${index}" aria-hidden="true"></span>`).join('');
            return {
                wide: true,
                wall: { k: 0 },
                body: frame(`${heading(title)}${lead(line)}
                    <div class="iv-code" data-no-translate>${boxes}<input class="iv-code-in" id="introCode" name="accessCode" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="one-time-code" enterkeyhint="go" aria-label="${esc(t('Access code'))}"></div>
                    ${statusLine()}
                    ${relock ? '' : api.homeScreenCard()}
                    ${mainButton(say('Continue'), true)}
                    ${relock ? '' : `<a class="intro-alt" href="/html/login.html">${say('I already have an account')}</a>`}`),
                wire() {
                    base.wire();
                    wireBoxes($('introCode'));
                }
            };
        }

        function wireBoxes(input) {
            const boxes = Array.from(main.querySelectorAll('.iv-code .iv-box'));
            const paint = () => {
                const value = input.value.replace(/\D/g, '').slice(0, 6);
                if (value !== input.value) input.value = value;
                const at = document.activeElement === input ? Math.min(value.length, 5) : -1;
                boxes.forEach((box, index) => {
                    box.textContent = value[index] || '';
                    box.classList.toggle('is-at', index === at);
                });
            };
            ['input', 'focus', 'blur'].forEach((type) => input.addEventListener(type, paint));
            // A wrong code empties the field without an input event: paint after intro.js has looked.
            const later = () => window.setTimeout(paint, 0);
            $('introNext').addEventListener('click', later);
            input.addEventListener('keydown', (event) => { if (event.key === 'Enter') later(); });
            paint();
        }

        // ---- the welcome ---------------------------------------------------------------
        function welcomeScreen() {
            const base = api.SCREENS.welcome();
            const src = (width) => esc(photo('deadlift', width));
            return {
                wide: true,
                body: `<div class="iv-welcome">
                    <div class="iv-welcome-photo" aria-hidden="true"><img src="${src(1000)}" srcset="${src(700)} 700w, ${src(1000)} 1000w, ${src(1600)} 1600w" sizes="100vw" alt="" decoding="async" fetchpriority="high"></div>
                    <img class="iv-wordmark" src="/photos/broteinlogo.png?v=1" alt="Brotein" width="64" height="26" decoding="async">
                    <div class="iv-welcome-words">
                        <p class="iv-kicker">${say('Built from your answers')}</p>
                        ${heading(say('A training week built around you.'))}
                        ${lead(say('Nine quick questions about your goal, your kit and your time. Then your plan.'))}
                        ${api.homeScreenCard()}
                        ${mainButton(say('Build my plan'))}
                        <a class="intro-alt" href="/html/login.html">${say('I already have an account')}</a>
                    </div>
                </div>`,
                wire: base.wire
            };
        }

        // ---- the questions -----------------------------------------------------------------
        // The intro's own short wording: one line under each question.
        const COPY = {
            'q-goal': ["What's your main goal?", 'It sets your weights, your reps and your cardio.'],
            'q-experience': ['How long have you trained?', 'Newer lifters start with simpler lifts.'],
            'q-days': ['How many days a week?', 'Your split is built around this.'],
            'q-minutes': ['How long is one session?', 'Every session is trimmed to fit, so you can always finish it.'],
            'q-place': ['Where do you train?', 'You only get moves you can do there.'],
            'q-injuries': ['Anything to work around?', 'Pick any that apply. Risky moves get swapped for safer ones.'],
            'q-gender': ['Male or female?', 'Plans and food targets are shaped a little differently for each.'],
            'q-body': ['A few numbers', 'For your calories and protein. You can change them in Settings.']
        };
        const head = (step) => heading(say(COPY[step][0])) + lead(say(COPY[step][1]));

        // One answer to a row: its words, its note, and a round chevron (or a
        // ring to tick, where several may apply). Days and minutes put the
        // number first, large.
        function answerRow(option, on, kind, extra = '') {
            const label = t(option.label);
            const split = kind === 'number' && /^(\d+\+?)\s+(.+)$/.exec(label);
            const words = split ? `<b class="iv-num" data-no-translate>${esc(split[1])}</b> ${esc(split[2])}` : esc(label);
            const note = option.note ? `<span class="iv-row-note">${toRange(esc(t(option.note)))}</span>` : '';
            return `<button type="button" class="intro-answer iv-row${extra}${on ? ' is-on' : ''}" data-value="${esc(option.value)}" aria-pressed="${on}">
                <span class="iv-row-t"><span class="iv-row-label">${words}</span>${note}</span>
                <span class="${kind === 'check' ? 'iv-tick' : 'iv-chev'}" aria-hidden="true"></span>
            </button>`;
        }

        function answerRows(question, isOn, kind) {
            return question.options.map((option) => answerRow(option, isOn(option.value), kind)).join('');
        }

        function choiceScreen(step, key) {
            const question = api.questionFor(key);
            const chosen = draft().answers[key];
            const kind = key === 'days' || key === 'sessionMinutes' ? 'number' : '';
            const base = api.SCREENS[step]();
            return {
                top: true,
                wide: true,
                wall: { k: questionNumber(step) },
                body: frame(`${head(step)}
                    <div class="intro-answers iv-rows" role="group" aria-label="${esc(t(COPY[step][0]))}">${answerRows(question, (value) => String(chosen) === value, kind)}</div>`),
                wire: base.wire
            };
        }

        function nameScreen() {
            const base = api.SCREENS['q-name']();
            return {
                top: true,
                wide: true,
                wall: { k: 1 },
                body: frame(`${heading(say('What should we call you?'))}${lead(say('It goes on your plan and your profile.'))}
                    <label class="hide" for="introName">${say('Your name')}</label>
                    <input class="iv-field" id="introName" type="text" autocomplete="given-name" autocapitalize="words" spellcheck="false" maxlength="40" placeholder="${esc(t('Your first name'))}" enterkeyhint="next" value="${esc(draft().answers.name || '')}">
                    ${statusLine()}
                    ${mainButton(say('Continue'))}`),
                wire() {
                    base.wire();
                    const input = $('introName');
                    input.addEventListener('input', () => nameChip(input.value.trim()));
                    nameChip(input.value.trim());
                }
            };
        }

        // The goal: as the other questions, then the answer said back as a
        // story card. The card is its own history entry on q-goal's step
        // (introSub), so Back from it is the question again and Back from the
        // next question is the card.
        const echoing = (step) => step === 'q-goal' && history.state && history.state.introSub === 'goal' && Boolean(draft().answers.goal);

        function goalScreen() {
            if (echoing('q-goal')) return echoScreen();
            const screen = choiceScreen('q-goal', 'goal');
            screen.wire = () => {
                main.querySelector('.intro-answers').addEventListener('click', (event) => {
                    const button = event.target.closest('.intro-answer');
                    if (!button || api.moving()) return;
                    api.moving(true);
                    main.querySelectorAll('.intro-answer').forEach((item) => {
                        item.classList.toggle('is-on', item === button);
                        item.setAttribute('aria-pressed', String(item === button));
                    });
                    draft().answers.goal = button.dataset.value;
                    api.saveDraft();
                    api.later(() => {
                        const depth = (history.state && Number(history.state.introDepth)) || 0;
                        history.pushState({ introStep: 'q-goal', introDepth: depth + 1, introSub: 'goal' }, '');
                        api.show('q-goal', 'next');
                    }, reduced ? 0 : 140);
                });
            };
            return screen;
        }

        // Back from the card (the phone's or the button's) lands on q-goal's own
        // entry: intro.js sees the same step and leaves it, so the question is
        // drawn here. Forward from the question lands on the card's entry: the card again.
        window.addEventListener('popstate', (event) => {
            const state = event.state || {};
            if (api.current() !== 'q-goal' || state.introStep !== 'q-goal') return;
            const onCard = Boolean(main.querySelector('.iv-echo'));
            if (!state.introSub && onCard) api.show('q-goal', 'back');
            else if (state.introSub === 'goal' && !onCard && draft().answers.goal) api.show('q-goal', 'next');
        });

        const GOAL_STORY = {
            muscle: { photo: 'weightStack', at: '50% 40%', line: 'Hard sets. 6\u00a0to\u00a08\u00a0reps. Close to failure.' },
            loss: { photo: 'lightRunner', at: '58% 50%', line: 'Keep your muscle. Add some cardio.' },
            strength: { photo: 'floorPlate', at: '50% 62%', line: 'Heavier weights. Fewer reps.' },
            health: { photo: 'mountainRoad', at: '50% 60%', line: 'Balanced, and easy to keep up.' }
        };

        function echoScreen() {
            const goal = draft().answers.goal;
            const story = GOAL_STORY[goal] || GOAL_STORY.muscle;
            return {
                top: true,
                wide: true,
                body: `<div class="iv-inset-screen iv-echo">
                    <div class="iv-inset">
                        <img class="iv-inset-pic is-slow" src="${esc(photo(story.photo, 900))}" alt="" aria-hidden="true" style="object-position:${story.at}" decoding="async">
                        <span class="iv-tag is-light">${icon('target')}<span>${say('Your goal: {goal}', { goal: t(api.labelFor('goal', goal)) })}</span></span>
                        <div class="iv-inset-words">${heading(say(story.line))}${lead(say("That's how your plan is set up from day one."))}</div>
                    </div>
                    ${mainButton(say('Continue'))}
                </div>`,
                wire() {
                    $('introNext').addEventListener('click', () => api.go('q-experience'));
                }
            };
        }

        // Injuries: tick as many as apply, or No injuries, which moves on at once.
        function injuriesScreen() {
            const base = api.SCREENS['q-injuries']();
            const question = Q.byId('injuries');
            const list = Array.isArray(draft().answers.injuries) ? draft().answers.injuries : [];
            const noneOn = Array.isArray(draft().answers.injuries) && list.length === 0 && draft().noInjuries === true;
            return {
                top: true,
                wide: true,
                wall: { k: 7 },
                body: frame(`${head('q-injuries')}
                    <div class="intro-answers iv-rows" role="group" aria-label="${esc(t(COPY['q-injuries'][0]))}">
                        ${answerRows(question, (value) => list.includes(value), 'check')}
                        ${answerRow({ value: '__none', label: question.noneLabel }, noneOn, '', ' is-none')}
                    </div>
                    ${mainButton(say('Continue'), false, list.length ? '' : ' disabled')}`),
                wire: base.wire
            };
        }

        // Age, height and weight, a row each, with the units the phone uses.
        function bodyScreen() {
            const base = api.SCREENS['q-body']();
            const body = draft().body;
            if (!body.heightUnit) body.heightUnit = api.usesImperial() ? 'ft' : 'cm';
            if (!body.weightUnit) body.weightUnit = api.usesImperial() ? 'lbs' : 'kg';
            const unitPick = (name, units, on, label) => `<span class="iv-units" role="group" aria-label="${esc(t(label))}" data-no-translate>
                ${units.map((unit) => `<button type="button" data-${name}="${unit}" class="${unit === on ? 'on' : ''}" aria-pressed="${unit === on}">${unit}</button>`).join('')}
            </span>`;
            const field = (id, value, extra) => `<input class="iv-num-in" id="${id}" type="text" value="${esc(value ?? '')}" ${extra}>`;
            const height = body.heightUnit === 'ft'
                ? `<span class="iv-pair">${field('introFt', body.ft, `inputmode="numeric" pattern="[0-9]*" maxlength="1" aria-label="${esc(t('Feet'))}"`)}<small aria-hidden="true">ft</small>${field('introIn', body.in, `inputmode="decimal" maxlength="4" aria-label="${esc(t('Inches'))}"`)}<small aria-hidden="true">in</small></span>`
                : field('introHeight', body.height, 'inputmode="decimal" maxlength="5" aria-labelledby="introHeightLabel"');
            return {
                top: true,
                wide: true,
                wall: { k: 9 },
                body: frame(`${head('q-body')}
                    <div class="intro-fields iv-nums">
                        <div class="iv-num-row"><label class="iv-num-label" for="introAge">${say('Age')}</label>${field('introAge', body.age, 'inputmode="numeric" pattern="[0-9]*" maxlength="3"')}</div>
                        <div class="iv-num-row"><span class="iv-num-label" id="introHeightLabel">${say('Height')}</span>${unitPick('height', ['cm', 'ft'], body.heightUnit, 'Height unit')}${height}</div>
                        <div class="iv-num-row"><label class="iv-num-label" for="introWeight">${say('Weight')}</label>${unitPick('weight', ['kg', 'lbs'], body.weightUnit, 'Weight unit')}${field('introWeight', body.weight, 'inputmode="decimal" maxlength="5" enterkeyhint="go"')}</div>
                    </div>
                    ${statusLine()}
                    ${mainButton(say('Build my plan'))}`),
                wire: base.wire
            };
        }

        // ---- building: the liquid orb ------------------------------------------------------
        // The same plan and the same steps as intro.js (buildSteps), at the
        // same pace: 1.1 s a step, the last two also waiting for their
        // downloads (1.5 s more at most), then ready for 1.6 s. The orb fills
        // a step at a time; under it the step running now and the next one,
        // then what the last step found, and a fact with its source.
        const FACTS = [
            ['Adults are advised to do strength training on 2 or more days a week.', 'World Health Organization, physical activity guidelines, 2020'],
            ['In studies, muscle gains from extra protein levelled off at about 1.6 g per kg of body weight a day.', 'Morton et al., British Journal of Sports Medicine, 2018'],
            ['Most adults need 7 or more hours of sleep a night.', 'American Academy of Sleep Medicine and Sleep Research Society, 2015']
        ];
        // What each step's result is about, in step order (buildSteps).
        const FOUND = [
            ['calendar-check', 'Your split'],
            ['barbell', 'Your kit'],
            ['check', null],
            ['barbell', 'Your reps'],
            ['timer', 'Your sessions'],
            ['calendar-check', 'Your training days'],
            ['book-open-text', 'Day 1 form photos'],
            ['bowl-food', 'Your food targets']
        ];

        const WAVE = 'M0 0 Q25 -6 50 0 T100 0 T150 0 T200 0 T250 0 T300 0 T350 0 T400 0 V240 H0 Z';
        const CREST = 'M0 0 Q25 -6 50 0 T100 0 T150 0 T200 0 T250 0 T300 0 T350 0 T400 0';
        let orbCount = 0;
        // A glass ball of violet liquid that fades into white at its surface.
        // Two waves run sideways (still, with reduced motion); the level is
        // the translate on .iv-lvl.
        function orbSvg() {
            const u = ++orbCount;
            const run = (from, to, dur) => (reduced ? '' : `<animateTransform attributeName="transform" type="translate" additive="sum" from="${from}" to="${to}" dur="${dur}" repeatCount="indefinite"/>`);
            return `<svg class="iv-orb-svg" viewBox="0 0 200 200" aria-hidden="true" focusable="false">
                <defs>
                    <radialGradient id="ivGl${u}" cx="50%" cy="42%" r="60%"><stop offset="0" stop-color="#2c2735"/><stop offset=".8" stop-color="#201c26"/><stop offset="1" stop-color="#352c4f"/></radialGradient>
                    <linearGradient id="ivFr${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ece6ff"/><stop offset=".025" stop-color="#b9a7ff"/><stop offset=".08" stop-color="#9a80ff"/><stop offset=".35" stop-color="#7552f5"/><stop offset=".8" stop-color="#4a2ec2"/><stop offset="1" stop-color="#2d1a86"/></linearGradient>
                    <linearGradient id="ivBk${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9a80ff"/><stop offset=".35" stop-color="#5b3ce0"/><stop offset="1" stop-color="#29177a"/></linearGradient>
                    <radialGradient id="ivSd${u}" cx="34%" cy="26%" r="90%"><stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset=".85" stop-color="#140b33" stop-opacity=".42"/><stop offset="1" stop-color="#140b33" stop-opacity=".7"/></radialGradient>
                    <radialGradient id="ivHi${u}" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fff" stop-opacity=".62"/><stop offset=".55" stop-color="#fff" stop-opacity=".16"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
                    <linearGradient id="ivRf${u}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f0ff" stop-opacity="0"/><stop offset=".5" stop-color="#f4f0ff" stop-opacity=".9"/><stop offset="1" stop-color="#f4f0ff" stop-opacity="0"/></linearGradient>
                    <filter id="ivBl${u}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2"/></filter>
                    <clipPath id="ivBall${u}"><circle cx="100" cy="100" r="99"/></clipPath>
                </defs>
                <circle cx="100" cy="100" r="100" fill="url(#ivGl${u})"/>
                <g clip-path="url(#ivBall${u})">
                    <g class="iv-lvl" transform="translate(0 190)">
                        <path d="${WAVE}" fill="url(#ivBk${u})" transform="translate(-50 -5)">${run('-100 0', '0 0', '3.2s')}</path>
                        <path d="${WAVE}" fill="url(#ivFr${u})">${run('0 0', '-100 0', '2.2s')}</path>
                        <path d="${CREST}" fill="none" stroke="#f4f0ff" stroke-opacity=".8" stroke-width="2">${run('0 0', '-100 0', '2.2s')}</path>
                    </g>
                    <circle cx="100" cy="100" r="100" fill="url(#ivSd${u})"/>
                    <path d="M30 150 A82 82 0 0 0 170 150" fill="none" stroke="url(#ivRf${u})" stroke-width="5" stroke-linecap="round" filter="url(#ivBl${u})" opacity=".55"/>
                </g>
                <ellipse cx="70" cy="50" rx="54" ry="27" transform="rotate(-30 70 50)" fill="url(#ivHi${u})"/>
                <ellipse cx="52" cy="42" rx="11" ry="6" transform="rotate(-36 52 42)" fill="#fff" fill-opacity=".85"/>
                <path d="M172 112 A73 73 0 0 1 126 170" fill="none" stroke="#f4f0ff" stroke-opacity=".5" stroke-width="2.5" stroke-linecap="round"/>
                <circle cx="100" cy="100" r="98.6" fill="none" stroke="#c9bbff" stroke-opacity=".45" stroke-width="2"/>
                <circle cx="100" cy="100" r="95.5" fill="none" stroke="#000" stroke-opacity=".28" stroke-width="2.5"/>
                <path class="iv-orb-tick" d="M68 102 L90 124 L134 78" fill="none" stroke="#fff" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>`;
        }

        // The level and the number, eased toward where the steps have got to.
        // A loop that races requestAnimationFrame with a timeout, so it never
        // stalls in the background, and stops once the screen is gone.
        function orbFiller(box) {
            const level = box.querySelector('.iv-lvl');
            const figure = box.querySelector('.iv-orb-pct');
            let shown = 0;
            let from = 0;
            let target = 0;
            let start = 0;
            let length = 0;
            let alive = true;
            const draw = (value) => {
                level.setAttribute('transform', `translate(0 ${(190 - 200 * value).toFixed(2)})`);
                figure.innerHTML = `${Math.floor(value * 100 + 0.0001)}<small>%</small>`;
            };
            const tick = () => {
                if (!alive) return;
                if (!box.isConnected) {
                    alive = false;
                    return;
                }
                const done = length ? Math.min(1, (performance.now() - start) / length) : 1;
                shown = from + (target - from) * (1 - Math.pow(1 - done, 2));
                draw(shown);
                if (done < 1) schedule();
            };
            let pending = false;
            const schedule = () => {
                if (pending) return;
                pending = true;
                let fired = false;
                const run = () => {
                    if (fired) return;
                    fired = true;
                    pending = false;
                    tick();
                };
                window.requestAnimationFrame(run);
                window.setTimeout(run, 50);
            };
            draw(0);
            return {
                to(value, ms) {
                    from = shown;
                    target = value;
                    start = performance.now();
                    length = reduced ? 0 : ms;
                    schedule();
                },
                stop() { alive = false; }
            };
        }

        function buildingScreen() {
            const answers = api.engineAnswers();
            const builtWith = JSON.stringify(answers);
            const name = draft().answers.name;
            let plan = null;
            try {
                plan = Q.build(answers);
            } catch (error) {
                console.error('Building the plan failed:', error);
            }
            api.setPlan(plan);
            const orb = (steps) => `<div class="iv-orb" role="progressbar" aria-label="${esc(t('Progress'))}" aria-valuemin="0" aria-valuemax="${steps}" aria-valuenow="0">
                    <span class="iv-orb-glow"></span>
                    <span class="iv-orb-wob">${orbSvg()}<span class="iv-orb-pct" data-no-translate>0<small>%</small></span></span>
                </div>`;
            // The plan could not be built: the app's error state (a mark, the
            // words, one kind line), and Try again where every main button sits.
            if (!plan) {
                return {
                    wide: true,
                    body: `<div class="iv-build is-failed">
                        <span class="iv-fail-mark" aria-hidden="true">${icon('warning-circle')}</span>
                        <h1 class="iv-build-title" tabindex="-1">${say('Something went wrong. Please try again.')}</h1>
                        <p class="iv-done">${say('Your answers are saved.')}</p>
                    </div>`,
                    bar: `<button type="button" class="btn accent iv-btn intro-main" id="introRetry">${say('Try again')}</button>`,
                    wire() {
                        $('introRetry').addEventListener('click', () => api.show('q-body', 'back'));
                    }
                };
            }
            const readyTitle = say('Your plan is ready, {name}.', { name });
            const readyLine = say('{days} sessions a week, about {minutes} minutes each.', { days: plan.days.length, minutes: plan.sessionMinutes });
            const again = draft().builtFor === builtWith;
            const steps = again ? [] : api.buildSteps(plan, answers);
            if (again) {
                api.firstPhotos(plan).catch(() => {});
                api.foodTargets().catch(() => {});
            }
            const total = again ? 1 : steps.length;
            return {
                wide: true,
                body: `<div class="iv-build${again ? ' is-ready' : ''}">
                    ${orb(total)}
                    <h1 class="hide" tabindex="-1">${again ? readyTitle : say('Building your plan, {name}', { name })}</h1>
                    <div class="iv-status" aria-hidden="true">${again ? `<p class="iv-now">${readyTitle}</p><p class="iv-done">${readyLine}</p>` : '<p class="iv-now"></p><p class="iv-next"></p>'}</div>
                    <div class="iv-found"><div class="iv-found-in"></div></div>
                    <div class="iv-fact"><div class="iv-fact-in"></div></div>
                    <p class="iv-foot-note">${say('This takes about 10 seconds.')}</p>
                    <p class="hide" role="status" id="introReady"></p>
                </div>`,
                wire() {
                    const box = main.querySelector('.iv-build');
                    const bar = box.querySelector('.iv-orb');
                    const status = box.querySelector('.iv-status');
                    const found = box.querySelector('.iv-found-in');
                    const fact = box.querySelector('.iv-fact-in');
                    const filler = orbFiller(box);
                    const { BUILD_STEP_MS, BUILD_WAIT_MS, READY_MS, READY_AGAIN_MS } = api.timing;

                    const swapIn = (node, html, animate) => {
                        if (!animate || reduced) {
                            node.innerHTML = html;
                            return;
                        }
                        node.classList.add('is-out');
                        window.setTimeout(() => {
                            node.innerHTML = html;
                            node.classList.remove('is-out');
                        }, 200);
                    };
                    const foundHtml = (iconName, bold, grey) => `<span class="iv-found-ic">${icon(iconName)}</span><b data-no-translate>${bold}</b>${grey ? `<span>${grey}</span>` : ''}`;
                    let factAt = -1;
                    const showFact = (index, animate) => {
                        if (index === factAt) return;
                        factAt = index;
                        swapIn(fact, `<p class="iv-fact-label">${icon('book-open-text')}${say('Worth knowing')}</p><p class="iv-fact-text">${say(FACTS[index][0])}</p><p class="iv-fact-source">${say('Source: {source}', { source: t(FACTS[index][1]) })}</p>`, animate);
                    };
                    const ready = () => {
                        draft().builtFor = builtWith;
                        api.saveDraft();
                        box.classList.add('is-ready');
                        filler.to(1, 450);
                        status.innerHTML = `<p class="iv-now">${readyTitle}</p><p class="iv-done">${readyLine}</p>`;
                        const heading = box.querySelector('h1');
                        heading.innerHTML = readyTitle;
                        bar.setAttribute('aria-valuetext', heading.textContent);
                        $('introReady').textContent = `${heading.textContent} ${status.querySelector('.iv-done').textContent}`;
                        api.later(() => api.go('preview'), READY_MS);
                    };

                    if (again) {
                        filler.to(1, 0);
                        bar.setAttribute('aria-valuenow', '1');
                        bar.setAttribute('aria-valuetext', readyTitle);
                        found.innerHTML = foundHtml('check', esc(t('Same answers as before')), esc(t('Your plan is as you left it')));
                        showFact(2, false);
                        api.later(() => api.go('preview'), READY_AGAIN_MS);
                        return;
                    }

                    const injuries = api.injuriesOf(answers);
                    const grey = (index) => {
                        const label = FOUND[index][1];
                        if (label) return say(label);
                        return injuries.length ? say('To go easy on your {areas}', { areas: api.areasOf(injuries) }) : say('Matched to your experience');
                    };
                    const lines = (index, animate) => {
                        const now = `${steps[index].line}...`;
                        const next = steps[index + 1] ? `${steps[index + 1].line}...` : '';
                        const write = () => { status.innerHTML = `<p class="iv-now">${now}</p><p class="iv-next">${next}</p>`; };
                        const was = status.querySelector('.iv-now');
                        if (!animate || reduced || !was) {
                            write();
                            return;
                        }
                        status.classList.add('is-moving');
                        window.setTimeout(() => {
                            write();
                            status.classList.remove('is-moving');
                        }, 260);
                    };

                    // A step is over: its result in the found block (or the line
                    // for a download that failed), the orb up a step, then the next.
                    const end = (index, ok, detail) => {
                        if (!box.isConnected) return;
                        const step = steps[index];
                        if (ok) {
                            const shown = detail || step.detail;
                            if (shown) swapIn(found, foundHtml(FOUND[index][0], toRange(shown), grey(index)), true);
                        } else {
                            swapIn(found, foundHtml('info', step.failed, ''), true);
                        }
                        filler.to((index + 1) / steps.length, 300);
                        bar.setAttribute('aria-valuenow', String(index + 1));
                        run(index + 1);
                    };

                    const run = (index) => {
                        if (index === steps.length) {
                            ready();
                            return;
                        }
                        const step = steps[index];
                        lines(index, index > 0);
                        showFact(Math.min(2, Math.floor(index / 3)), index > 0);
                        bar.setAttribute('aria-valuetext', step.line);
                        filler.to((index + 0.85) / steps.length, BUILD_STEP_MS);
                        if (!step.wait) {
                            api.later(() => end(index, true, null), BUILD_STEP_MS);
                            return;
                        }
                        // A download step: as long as the others at least, then until
                        // the download is in, or BUILD_WAIT_MS more at most.
                        let outcome = null;
                        step.wait.then((detail) => { outcome = { ok: true, detail }; }, () => { outcome = { ok: false }; });
                        api.later(() => {
                            let over = false;
                            const finish = () => {
                                if (over || !box.isConnected) return;
                                over = true;
                                end(index, Boolean(outcome && outcome.ok), outcome && outcome.detail);
                            };
                            if (outcome) {
                                finish();
                                return;
                            }
                            step.wait.then(finish, finish);
                            api.later(finish, BUILD_WAIT_MS);
                        }, BUILD_STEP_MS);
                    };

                    found.innerHTML = foundHtml('device-mobile', esc(t('Your answers stay on this phone')), esc(t('Nothing is sent until your free week starts.')));
                    run(0);
                }
            };
        }

        // ---- the plan, open and veiled -------------------------------------------------------
        // "2 sets, 6 to 8 reps", as Workout writes a target.
        function targetText(exercise) {
            const sets = exercise.sets === 1 ? say('1 set') : say('{n} sets', { n: exercise.sets });
            const m = String(exercise.reps || '').trim().match(/^(\d+)(?:\s*[–-]\s*(\d+))?\s*(s|sec|secs|seconds|reps?)?$/i);
            if (!m) return `${sets}, ${toRange(esc(exercise.reps))}`;
            const timed = /^s/i.test(m[3] || '');
            const amount = m[2]
                ? say(timed ? '{a} to {b} seconds' : '{a} to {b} reps', { a: m[1], b: m[2] })
                : say(timed ? '{a} seconds' : (m[1] === '1' ? '1 rep' : '{a} reps'), { a: m[1] });
            return `${sets}, ${amount}`;
        }

        // Rows like the open ones, blurred, hidden from screen readers: the
        // words are random letters in the shape of the real ones (intro.js, veil()).
        const veiled = (exercises) => `<div class="iv-veil" aria-hidden="true" data-no-translate><ul>${exercises.map((exercise) => `<li><span>${esc(api.veil(exercise.name))}</span><b>${esc(api.veil(`${exercise.sets} × ${exercise.reps}`))}</b></li>`).join('')}</ul></div>`;

        // Day 1's first exercise with photos, start and end of the move in one
        // dark card. Only Day 1's first two exercises may show a photo: a
        // photo's address names its exercise.
        function heroCard(plan, found) {
            if (!found) return `<div class="iv-pv-card is-waiting"><span class="iv-pv-wait">${icon('barbell')}</span></div>`;
            const shown = api.heroLift(plan, found);
            if (!shown) return '';
            // At the size the build fetched them in (intro.js, heroPhotos), so they show at once.
            const pic = (frame) => `<span class="iv-pv-shot"><img src="${esc(api.liftUrl(shown.item.photo, frame, ...api.HERO))}" alt="" decoding="async"><em class="iv-glass-chip">${frame ? say('End') : say('Start')}</em></span>`;
            const label = found.index === 0 ? say('Day 1 starts with') : say('Then, on Day 1');
            return `<div class="iv-pv-card">${pic(0)}${pic(1)}<span class="iv-pv-name"><small>${label}</small><b data-no-translate>${esc(shown.name)}</b></span></div>`;
        }

        function openLifts(day, found) {
            return day.exercises.slice(0, 2).map((exercise, index) => {
                const item = found ? found.items[index] : null;
                const thumb = item ? `<img src="${esc(api.liftUrl(item.photo, 0, ...api.THUMB))}" alt="" decoding="async">` : '';
                return `<div class="iv-lift"><span class="iv-lift-pic">${icon('barbell')}${thumb}</span>
                    <span class="iv-lift-t"><b data-no-translate>${esc(exercise.name)}</b><small>${targetText(exercise)}</small></span></div>`;
            }).join('');
        }

        function previewScreen() {
            const answers = api.engineAnswers();
            const plan = api.currentPlan();
            const week = Q.weekOf(answers);
            const shortNames = api.weekdayNames('short');
            const names = api.weekdayNames('long');
            const injuries = api.injuriesOf(answers);
            const found = api.knownPhotos(plan);
            const total = api.exerciseCount(plan);
            const first = plan.days[0];
            const more = first.exercises.slice(2);
            // The week as Home and Workout draw it: a disc per day on one strip,
            // the session's number or a dot for rest, the day's name under it.
            // No Today ring: the plan has not started.
            const cells = week.map((entry, index) => {
                const training = entry.type === 'training';
                return `<span class="${training ? 'is-session' : 'is-rest'}">
                    <b aria-hidden="true">${training ? entry.dayNumber : ''}</b>
                    <small aria-hidden="true" data-no-translate>${esc(shortNames[index])}</small>
                    <span class="hide" data-no-translate>${esc(names[index])}</span>
                    <span class="hide">${training ? say('Day {n}', { n: entry.dayNumber }) : say('Rest')}</span>
                </span>`;
            }).join('');
            // Day titles stay English, as intro.js keeps them.
            const dayHead = (day, index, locked) => `<div class="iv-day-head"${locked ? ' aria-hidden="true"' : ''}>
                <span class="iv-day-tag">${say('Day {n}', { n: index + 1 })}</span>
                <span class="iv-day-title" data-no-translate>${esc(day.title)}</span>
                ${locked ? `<span class="iv-day-lock">${icon('lock-simple')}</span>` : ''}
                <span class="iv-day-meta">${say('{n} exercises, about {m} min', { n: day.exercises.length, m: day.minutes })}</span>
            </div>`;
            const firstLocked = more.length ? `<div class="iv-locked">
                <p class="hide">${more.length === 1 ? say('1 more exercise, locked until your free week starts.') : say('{n} more exercises, locked until your free week starts.', { n: more.length })}</p>
                ${veiled(more.slice(0, 3))}
                <span class="iv-lock-pill" aria-hidden="true">${icon('lock-simple')}<span>${say('Unlocks when your free week starts')}</span></span>
            </div>` : '';
            const locked = plan.days.slice(1).map((day, offset) => `<section class="iv-day is-locked">
                ${dayHead(day, offset + 1, true)}
                <p class="hide">${say('Day {n}, {title}: {count} exercises, about {m} minutes. Locked until your free week starts.', { n: offset + 2, title: day.title, count: day.exercises.length, m: day.minutes })}</p>
                ${veiled(day.exercises.slice(0, 2))}
            </section>`).join('');
            const chips = [GOAL_LABELS[answers.goal], EXPERIENCE_LABELS[answers.experience], EQUIPMENT_LABELS[answers.equipment]]
                .filter(Boolean).map((label) => `<span class="v-chip">${esc(t(label))}</span>`)
                .concat(injuries.length ? `<span class="v-chip">${say('Working around your {areas}', { areas: api.areasOf(injuries) })}</span>` : [])
                .join('');
            return {
                top: true,
                wide: true,
                body: `<div class="iv-pv">
                    <div class="iv-pv-hero" id="introHero" aria-hidden="true">${heroCard(plan, found)}</div>
                    ${heading(say('{name}, here is your week.', { name: draft().answers.name }))}
                    ${lead(`${say('{days} sessions a week, about {minutes} minutes each.', { days: plan.days.length, minutes: plan.sessionMinutes })} ${say('The first two exercises of Day 1 are open. The other {n} unlock when your free week starts.', { n: total - 2 })}`)}
                    <div class="iv-week">${cells}</div>
                    <section class="iv-day is-open">
                        ${dayHead(first, 0, false)}
                        <div class="iv-lifts" id="introLifts">${openLifts(first, found)}</div>
                        ${firstLocked}
                    </section>
                    ${locked}
                    <div class="v-chips iv-pv-chips">${chips}</div>
                    <p class="iv-fine">${say('Plans are for information, not medical advice. Talk to a doctor before you start a new routine.')}</p>
                </div>`,
                bar: `<p class="intro-bar-note">${say('7 days free. Nothing to pay today.')}</p>
                    ${mainButton(say('See what you get'))}`,
                wire() {
                    $('introNext').addEventListener('click', () => api.go('tour'));
                    api.dropBrokenPhotos(main.querySelector('.intro-body'));
                    // After a reload the photos are not in yet: they fill in when the library answers.
                    if (!found) {
                        api.firstPhotos(plan).then((value) => {
                            if (api.current() !== 'preview' || !$('introLifts')) return;
                            $('introHero').innerHTML = heroCard(plan, value);
                            $('introLifts').innerHTML = openLifts(first, value);
                        }).catch(() => {
                            if ($('introHero')) $('introHero').innerHTML = '';
                        });
                    }
                    api.foodTargets().catch(() => {});
                }
            };
        }

        // ---- what you get: three story cards, then Less guessing ------------------------------
        // One step (tour) in intro.js; the cards are this screen's own pages.
        // Back on a card goes to the card before, then to the plan. Coming
        // back from the paywall opens Less guessing.
        let tourAt = 0;
        let lastStep = null;

        const SHAKER_SAD = `<svg class="iv-mascot" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
            <ellipse cx="60" cy="110" rx="30" ry="4" fill="#000" opacity=".3"/>
            <g transform="rotate(-8 60 104)">
                <path d="M39 70 C31 77 28 88 30 100" stroke="#7a726c" stroke-width="3.5" stroke-linecap="round" fill="none"/>
                <path d="M81 70 C89 77 92 88 90 100" stroke="#7a726c" stroke-width="3.5" stroke-linecap="round" fill="none"/>
                <rect x="53" y="17" width="14" height="14" rx="3" fill="#4f4945" stroke="#615a55" stroke-width="2"/>
                <rect x="37" y="42" width="46" height="64" rx="12" fill="#48423e" stroke="#615a55" stroke-width="2"/>
                <clipPath id="ivSadBody"><rect x="38" y="43" width="44" height="62" rx="11"/></clipPath>
                <g clip-path="url(#ivSadBody)"><rect x="36" y="89" width="48" height="20" fill="#7a726c"/><path d="M36 89 h48" stroke="#8d847d" stroke-width="2"/></g>
                <rect x="34" y="29" width="52" height="15" rx="6" fill="#57514c" stroke="#69625c" stroke-width="2"/>
                <path d="M74 54 h5 M75 61 h4" stroke="#69625c" stroke-width="2" stroke-linecap="round"/>
                <path d="M47 60 l7 -2.5 M73 60 l-7 -2.5" stroke="#aaa199" stroke-width="2.2" stroke-linecap="round"/>
                <path d="M48 66 q3.5 3.5 7 0 M65 66 q3.5 3.5 7 0" stroke="#d6cec6" stroke-width="2.5" stroke-linecap="round" fill="none"/>
                <path d="M54 80 q6 -5 12 0" stroke="#d6cec6" stroke-width="2.5" stroke-linecap="round" fill="none"/>
            </g>
        </svg>`;
        // On the violet card: white lines, the liquid violet into white, a tiny dumbbell held up.
        const SHAKER_HAPPY = `<svg class="iv-mascot" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
            <defs><linearGradient id="ivShakeFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f0ff"/><stop offset="1" stop-color="#c9bbff"/></linearGradient></defs>
            <ellipse cx="60" cy="112" rx="28" ry="4" fill="#25166b" opacity=".35"/>
            <path d="M22 18 l2.2 5.2 5.2 2.2 -5.2 2.2 -2.2 5.2 -2.2 -5.2 -5.2 -2.2 5.2 -2.2 z" fill="#fff"/>
            <path d="M33 6 l1.3 3 3 1.3 -3 1.3 -1.3 3 -1.3 -3 -3 -1.3 3 -1.3 z" fill="#fff"/>
            <path d="M39 70 C29 64 25 52 28 41" stroke="#fff" stroke-width="3.5" stroke-linecap="round" fill="none"/>
            <path d="M81 70 C93 63 99 50 101 34" stroke="#fff" stroke-width="3.5" stroke-linecap="round" fill="none"/>
            <g transform="rotate(-14 102 26)">
                <path d="M92 26 h20" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
                <rect x="88" y="19" width="6" height="14" rx="2" fill="#fff"/>
                <rect x="110" y="19" width="6" height="14" rx="2" fill="#fff"/>
            </g>
            <rect x="53" y="17" width="14" height="14" rx="3" fill="#fff"/>
            <rect x="37" y="42" width="46" height="64" rx="12" fill="#fff" fill-opacity=".2" stroke="#fff" stroke-width="2.2"/>
            <clipPath id="ivHappyBody"><rect x="38.2" y="43.2" width="43.6" height="61.6" rx="11"/></clipPath>
            <g clip-path="url(#ivHappyBody)"><rect x="36" y="56" width="48" height="52" fill="url(#ivShakeFill)"/><path d="M36 56 h48" stroke="#fff" stroke-width="2"/></g>
            <rect x="34" y="29" width="52" height="15" rx="6" fill="#fff"/>
            <path d="M47 68 q3.5 -4.5 7 0 M66 68 q3.5 -4.5 7 0" stroke="#2d1a86" stroke-width="2.6" stroke-linecap="round" fill="none"/>
            <path d="M52 76 q8 11 16 0 z" fill="#2d1a86" stroke="#2d1a86" stroke-width="2" stroke-linejoin="round"/>
        </svg>`;

        function storyCard(index) {
            const plan = api.currentPlan();
            const answers = api.engineAnswers();
            const targets = api.knownTargets();
            // Their own first lift, in kg, only on a gym plan; home and bodyweight keep the sample's bench press.
            const own = plan.days[0] && plan.days[0].exercises[0] ? plan.days[0].exercises[0].name : '';
            const lift = own && (answers.equipment === 'full' || answers.equipment === 'basic') ? own : 'Barbell Bench Press';
            const free = `<span class="iv-tag is-light">${icon('check')}<span>${say('Stays free')}</span></span>`;
            let art = '';
            let tag = free;
            let words = '';
            if (index === 0) {
                const set = (no, next) => `<div class="iv-set${next ? ' is-next' : ''}"><span class="iv-set-no">${no}</span><span class="iv-set-v"><span>60<small>kg</small></span><span>8<small>${say('reps')}</small></span></span>${next ? `<span class="iv-set-last">${say('Last time')}</span>` : ''}<span class="iv-set-tick">${next ? '' : icon('check')}</span></div>`;
                art = `<img class="iv-inset-pic is-slow" src="${esc(photo('emptyGym', 900))}" alt="" style="object-position:62% 60%" decoding="async">
                    <div class="iv-setcard" aria-hidden="true"><b><span data-no-translate>${esc(lift)}</span><small>${say('Example')}</small></b>${set(1, false)}${set(2, true)}</div>`;
                words = `<span class="iv-uichip" aria-hidden="true">${icon('timer')}<span>${say('Rest')} <span data-no-translate>1:24</span><small>${say('Counts down by itself')}</small></span></span>
                    ${heading(say('Every set starts from last time.'))}${lead(say("Most sets take one tap. Last time's weight and reps are already filled in."))}`;
            } else if (index === 1) {
                const kcal = targets ? api.number(targets.kcal) : '';
                art = `<div class="iv-plate-art"><div class="iv-plate-wrap">
                        <span class="iv-plate"><img src="${esc(api.dishUrl('chicken', 640))}" alt="" decoding="async"></span>
                        ${kcal ? `<span class="iv-uichip is-kcal" aria-hidden="true">${icon('fire')}<span><span data-no-translate>${esc(kcal)}</span> kcal<small>${say('a day, from your answers')}</small></span></span>` : ''}
                        <span class="iv-uichip is-dish" aria-hidden="true">${icon('fork-knife')}<span>${say('Paprika chicken')}<small>${say('with broccoli')}</small></span></span>
                        <span class="iv-uichip is-shop" aria-hidden="true">${icon('list-checks')}<span>${say('Shopping list')}<small>${say('sorted by aisle')}</small></span></span>
                    </div></div>`;
                tag = `<span class="iv-tag is-violet">${icon('sparkle')}<span>${say('Premium')}</span></span>`;
                words = heading(kcal ? say('Meals sized to {kcal} kcal a day.', { kcal }) : say('Meals sized to your targets.'))
                    + lead(say('Real recipes, a shopping list by aisle and cook mode with timers.'));
            } else {
                const letters = api.weekdayNames('narrow');
                const trained = Q.weekOf(answers).map((entry, day) => (entry.type === 'training' ? day : -1)).filter((day) => day >= 0);
                const days = letters.map((letter, day) => {
                    const on = trained.includes(day);
                    const done = on && trained.indexOf(day) < 2;
                    return `<span class="${done ? 'is-done' : on ? '' : 'is-rest'}"><i>${done ? icon('check') : ''}</i><span data-no-translate>${esc(letter)}</span></span>`;
                }).join('');
                art = `<img class="iv-inset-pic is-slow" src="${esc(photo('runners', 900))}" alt="" style="object-position:38% 50%" decoding="async">
                    <div class="iv-weekcard" aria-hidden="true"><p>${icon('fire')}${say('This week')}<small>${say('Example')}</small></p><div>${days}</div></div>`;
                words = heading(say('Streaks, a calendar and your friends.')) + lead(say('Finish your planned sessions and your streak grows.'));
            }
            return `<div class="iv-inset${index === 1 ? ' is-food' : ''}">
                ${art}${tag}
                <button type="button" class="iv-tap is-prev" aria-label="${esc(t('Previous'))}"></button>
                <button type="button" class="iv-tap is-next" aria-label="${esc(t('Next'))}"></button>
                <div class="iv-inset-words">${words}</div>
            </div>`;
        }

        function withoutCard() {
            const row = (name, text) => `<li>${icon(name)}<span>${say(text)}</span></li>`;
            return `<div class="iv-ww">
                ${heading(say('Less guessing. More lifting.'))}
                <div class="iv-ww-stage">
                    <section class="iv-ww-card is-without" aria-label="${esc(t('Without Brotein'))}">
                        <h2>${say('Without Brotein')}</h2>
                        <ul>${row('x', 'Guessing what to train')}${row('x', 'Plans that ignore your week')}${row('x', "Forgetting last week's weights")}${row('x', 'Workouts that run too long')}</ul>
                        ${SHAKER_SAD}
                    </section>
                    <section class="iv-ww-card is-with" aria-label="${esc(t('With Brotein'))}">
                        <h2>${say('With Brotein')}</h2>
                        <ul>${row('check', 'A plan built from your answers')}${row('check', "Last time's weights, filled in")}${row('check', 'Sessions that fit your time')}${row('check', 'Moves that fit your kit')}</ul>
                        ${SHAKER_HAPPY}
                    </section>
                </div>
            </div>`;
        }

        function tourScreen() {
            tourAt = lastStep === 'paywall' ? 3 : 0;
            const page = () => (tourAt < 3 ? `<div class="iv-inset-screen">${storyCard(tourAt)}</div>` : withoutCard());
            return {
                top: true,
                wide: true,
                body: `<div class="iv-tour${tourAt === 3 ? ' is-ww' : ''}" id="ivTour">${page()}</div>`,
                bar: mainButton(say('Continue')),
                wire() {
                    const tour = $('ivTour');
                    const draw = (direction) => {
                        tour.innerHTML = page();
                        tour.classList.toggle('is-ww', tourAt === 3);
                        tour.classList.remove('is-from-right', 'is-from-left');
                        if (direction && !reduced) {
                            void tour.offsetWidth;
                            tour.classList.add(direction === 'back' ? 'is-from-left' : 'is-from-right');
                        }
                        const bars = main.querySelector('.iv-segs.is-story');
                        if (bars) {
                            bars.hidden = tourAt > 2;
                            Array.from(bars.children).forEach((bar, index) => {
                                bar.className = index < tourAt ? 'is-done' : index === tourAt ? 'is-now' : '';
                            });
                        }
                        wirePage();
                        const title = tour.querySelector('h1');
                        if (title && direction) title.focus({ preventScroll: true });
                        if (tourAt === 1 && !api.knownTargets()) {
                            api.foodTargets().then(() => {
                                if (api.current() === 'tour' && tourAt === 1) draw(null);
                            }).catch(() => {});
                        }
                    };
                    const forward = () => {
                        if (tourAt < 3) {
                            tourAt += 1;
                            draw('next');
                        } else {
                            api.go('paywall');
                        }
                    };
                    const backward = () => {
                        if (tourAt > 0) {
                            tourAt -= 1;
                            draw('back');
                        } else {
                            api.back();
                        }
                    };
                    function wirePage() {
                        api.dropBrokenPhotos(tour);
                        const prev = tour.querySelector('.iv-tap.is-prev');
                        const next = tour.querySelector('.iv-tap.is-next');
                        if (prev) prev.addEventListener('click', backward);
                        if (next) next.addEventListener('click', forward);
                    }
                    $('introNext').addEventListener('click', forward);
                    main.querySelector('.iv-tour-back').addEventListener('click', backward);
                    draw(null);
                }
            };
        }

        // ---- the paywall ------------------------------------------------------------------
        // Photos drifting in two rows over the plans. Yearly is picked unless
        // they picked monthly; the trial cannot be skipped (no close, no skip).
        // intro.js's wiring runs the plan choice, the security check and Start.
        const PAY_ROWS = [
            ['runners', 'plateLock', 'salmon', 'chalk', 'cable', 'trailLeap'],
            ['deadlift', 'mealPrep', 'sunset', 'weightStack', 'chickenPeas', 'motion']
        ];

        function planChoice(chosen) {
            const price = api.price;
            const option = (plan, inner) => `<button type="button" class="plan-choice-opt iv-plan${plan === 'yearly' ? ' is-year' : ''}" role="radio" aria-checked="${chosen === plan}" tabindex="${chosen === plan ? 0 : -1}" data-plan="${plan}">${inner}</button>`;
            return `<div class="plan-choice iv-plans" role="radiogroup" aria-label="${esc(t('Choose your plan'))}">
                ${option('yearly', `<span class="iv-plan-band">${say('Save 37%')}</span>
                    <span class="iv-plan-body">
                        <span class="iv-plan-l"><b>${say('Yearly')}</b><small data-no-translate>${say('About {month} a month', {}, { month: price('5', '$5.00') })}</small></span>
                        <span class="iv-plan-r" data-no-translate>${price('59.99', '$59.99')}<small>${say('a year')}</small></span>
                        <span class="iv-radio" aria-hidden="true"></span>
                    </span>`)}
                ${option('monthly', `<span class="iv-plan-body">
                        <span class="iv-plan-l"><b>${say('Monthly')}</b></span>
                        <span class="iv-plan-r" data-no-translate>${price('7.99', '$7.99')}<small>${say('a month')}</small></span>
                        <span class="iv-radio" aria-hidden="true"></span>
                    </span>`)}
            </div>`;
        }

        function paywallScreen() {
            const base = api.SCREENS.paywall();
            const ends = new Date(Date.now() + api.timing.TRIAL_DAYS * 864e5);
            const rows = PAY_ROWS.map((list, index) => {
                const cells = list.concat(list).map((key) => `<span><img src="${esc(photo(key, 360))}" alt="" decoding="async"></span>`).join('');
                return `<div class="iv-pay-row is-${index + 1}">${cells}</div>`;
            }).join('');
            const price = api.price;
            return {
                top: true,
                wide: true,
                body: `<div class="iv-pay">
                    <div class="iv-pay-band" aria-hidden="true"><div class="iv-pay-rows">${rows}</div></div>
                    <div class="iv-pay-body">
                        ${heading(say('Try Premium free for 7 days'))}
                        ${lead(say('Your plan is ready, {name}. Start your free week to unlock all {total} exercises and keep them.', { name: draft().answers.name, total: api.exerciseCount(api.currentPlan()) }))}
                        ${planChoice(draft().plan === 'monthly' ? 'monthly' : 'yearly')}
                        <p class="iv-anchor" data-no-translate>${say('Yearly saves {saving} against paying monthly for a year ({total}).', {}, { saving: price('35.89', '$35.89'), total: price('95.88', '$95.88') })}</p>
                        <ol class="iv-timeline">
                            <li><b>${say('Today')}</b><span>${say('Your full plan unlocks and is saved, and Premium opens. Nothing to pay.')}</span></li>
                            <li><b data-no-translate>${esc(dayMonth(ends))}</b><span>${say('Your free week ends. Premium switches off by itself, with no charge.')}</span></li>
                        </ol>
                        <button type="button" class="iv-quiet" id="ivWhatFree">${say('What stays free after 7 days')}</button>
                        <div class="iv-print">
                            <p>${icon('info')}<span>${say('This is a test build. No payment is taken and no card is needed.')} ${say('When the 7 days end, Premium switches off on its own. You keep your free account, your plan and everything you logged.')} ${say('Once billing is live, you only pay if you choose to subscribe.')}</span></p>
                            <p class="iv-fine">${say('Local prices are estimates. All transactions are processed in USD.')}</p>
                        </div>
                    </div>
                </div>`,
                bar: `<div id="trialCaptcha" class="captcha-widget"></div>
                    <button type="button" class="btn iv-light iv-btn intro-main" id="introTrial">${say('Start my free trial')}</button>
                    <p class="intro-terms">${say("By starting you confirm you are at least 13, have a parent's OK if you are under 18, and agree to the")} <a href="/html/tos.html">${say('Terms of Service')}</a> ${say('and')} <a href="/html/privacy.html">${say('Privacy Policy')}</a>.</p>
                    <p class="intro-status status" id="introStatus" role="status" aria-live="polite"></p>`,
                wire() {
                    base.wire();
                    const opener = $('ivWhatFree');
                    opener.addEventListener('click', () => openAfterSheet(opener));
                    const band = main.querySelector('.iv-pay-band');
                    band.classList.toggle('is-away', document.visibilityState === 'hidden');
                }
            };
        }

        document.addEventListener('visibilitychange', () => {
            const band = main.querySelector('.iv-pay-band');
            if (band) band.classList.toggle('is-away', document.visibilityState === 'hidden');
        });

        // What Premium adds and what stays free after the 7 days (the words
        // the tour has in the default look), as a sheet.
        function openAfterSheet(opener) {
            let sheet = $('ivAfterSheet');
            if (!sheet) {
                const list = (lines, name) => `<ul>${lines.map((line) => `<li>${icon(name)}<span>${say(line)}</span></li>`).join('')}</ul>`;
                sheet = document.createElement('div');
                sheet.id = 'ivAfterSheet';
                sheet.className = 'sheet iv-after';
                sheet.setAttribute('role', 'dialog');
                sheet.setAttribute('aria-modal', 'true');
                sheet.setAttribute('aria-labelledby', 'ivAfterTitle');
                sheet.innerHTML = `<div class="sheet-card">
                    <h3 id="ivAfterTitle" tabindex="-1">${say('After your 7 days')}</h3>
                    <p class="iv-after-head">${say('With Premium')}</p>
                    ${list(['A new plan when your goals change', 'Making or changing a food plan, and swapping meals'], 'sparkle')}
                    <p class="iv-after-head">${say('Stays free')}</p>
                    ${list(['Your plan, with swaps and moved days', "Today's workout and everything you log", 'The exercise library', 'Your streak, calendar and profile', 'Friends and chats'], 'check')}
                    <div class="sheet-actions"><button type="button" class="btn accent wide" data-action="cancel">${say('Got it')}</button></div>
                </div>`;
                document.body.appendChild(sheet);
                const close = () => {
                    sheet.classList.remove('is-open');
                    if (sheet.opener && sheet.opener.isConnected) sheet.opener.focus();
                };
                sheet.addEventListener('click', (event) => {
                    if (event.target === sheet || event.target.closest('[data-action="cancel"]')) close();
                });
                document.addEventListener('keydown', (event) => {
                    if (event.key === 'Escape' && sheet.classList.contains('is-open')) close();
                });
            }
            sheet.opener = opener;
            sheet.classList.add('is-open');
            sheet.querySelector('[data-action="cancel"]').focus();
        }

        // ---- save the account -------------------------------------------------------------
        // A sheet over the dimmed wall: the trial is on, then account.js's
        // form (Google, or an email with a code and a password), or Later.
        function saveScreen() {
            const base = api.SCREENS.save();
            const ends = api.trialEndsAt() ? new Date(api.trialEndsAt()) : new Date(Date.now() + api.timing.TRIAL_DAYS * 864e5);
            const name = draft().answers.name || api.memberName();
            return {
                wide: true,
                wall: { k: 0, dim: true },
                body: `<div class="iv-save">
                    <div class="iv-spacer"></div>
                    <div class="iv-sheet">
                        <p class="intro-done iv-ok">${icon('check')}<span>${say('Your free trial is on until {date}.', { date: dayMonth(ends) })}</span></p>
                        <div class="intro-head">
                            <h1 class="iv-h1" tabindex="-1" id="ivSaveTitle">${name ? say('One last thing, {name}', { name }) : say('One last thing')}</h1>
                            <p class="intro-sub">${say('Right now your plan lives on this phone only. Add Google or an email so you can log in anywhere and never lose it.')}</p>
                        </div>
                        <div class="intro-save" id="introSaveForm"></div>
                        <button type="button" class="btn quiet wide intro-main iv-later" id="introLater">${say('Later')}</button>
                        <p class="intro-bar-note" id="introLaterNote">${say('You can do this any time in Settings.')}</p>
                    </div>
                </div>`,
                wire() {
                    base.wire();
                    // Saved: the title says so too.
                    const saved = () => {
                        const title = $('ivSaveTitle');
                        if (api.current() === 'save' && title) title.innerHTML = name ? say("You're all set, {name}", { name }) : say("You're all set");
                    };
                    document.addEventListener('brotein:account-saved', saved);
                }
            };
        }

        // ---- the screens, and what happens after each is drawn ---------------------------------
        const screens = {
            code: () => codeScreen(false),
            relock: () => codeScreen(true),
            welcome: welcomeScreen,
            'q-name': nameScreen,
            'q-goal': goalScreen,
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

        // The words under the wall grow or shrink on the same screen (an error
        // line, the save form's next step, a late font): the wall follows, so
        // its fade never sits under the words. The mutation watcher answers at
        // once, the size watcher catches what changes size without a mutation.
        const sizeWatcher = 'ResizeObserver' in window ? new ResizeObserver(() => fitWall()) : null;
        const textWatcher = new MutationObserver(() => fitWall());

        let opened = false;
        function shown(step, screen) {
            setWall(screen.wall || null);
            if (sizeWatcher) sizeWatcher.disconnect();
            textWatcher.disconnect();
            const words = screen.wall && main.querySelector('.iv-qbody, .iv-sheet');
            if (words) {
                if (sizeWatcher) sizeWatcher.observe(words);
                textWatcher.observe(words, { childList: true, subtree: true, characterData: true });
            }
            // A sheet opened on the step before (the phone's Back with it open) closes.
            const after = document.getElementById('ivAfterSheet');
            if (after) after.classList.remove('is-open');
            if (!opened) {
                opened = true;
                if (step === 'code' || step === 'welcome') splash();
            }
            lastStep = step;
        }

        return { screens, topBar, shown };
    };
})();
