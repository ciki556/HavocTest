// The intro in the HAVOC look (Floodlight II; index.html, data-look="violet").
// The file keeps its old name because intro.js loads it by that name; the
// photo wall, the orb and the story cards of the violet look are gone.
//
// intro.js still decides everything: where it starts, the answers and the
// draft, Back, the building steps, the trial, the security check and the
// account. It hands this file what it needs, BroteinIntroViolet(api), and
// this file only changes how a few screens look. Every other screen is
// intro.js's own (api.SCREENS), restyled by css/havoc-intro.css, which is how
// the approved mockup (zz-havoc/concept-11/pages/intro.html) was drawn too.
//
//   the top bar   Back, a thin amber line and "3 of 9" on a question; Back
//                 alone on the plan, What you get and the trial
//   code, relock  the six lit tiles over the one real field (intro.js checks
//                 the code, counts the tries and locks the screen)
//   welcome       one lit scene, the line, and a belt of small frames
//   tour, paywall, save   intro.js's screens with an icon per part, a lit
//                 scene over the price and the logo over the save step
(function () {
    window.BroteinIntroViolet = function (api) {
        const { main, t, say, $, reduced } = api;
        const esc = api.escapeHtml;
        const UI = () => window.HavocUI || null;
        const icon = (name) => (UI() ? UI().icon(name) : '');
        const LOGO = '/photos/havoc-logo.png?v=1';
        const logo = (cls) => `<img class="${cls}" src="${LOGO}" alt="HAVOC" width="44" height="44" decoding="async">`;
        const paintScenes = (root) => {
            if (window.HavocScenes && typeof window.HavocScenes.paint === 'function') window.HavocScenes.paint(root);
            else if (UI() && typeof UI().paintScenes === 'function') UI().paintScenes(root);
        };

        // ---- the top bar ---------------------------------------------------------------
        // The same parts intro.js's own bar has (.intro-back, .intro-progress
        // span with --p, .intro-step), so its Back and its progress grow work
        // as before. The line starts where the last question left it.
        const total = api.QUESTION_STEPS.length;
        const questionNumber = (step) => api.QUESTION_STEPS.findIndex((entry) => entry.step === step) + 1;
        let lastFill = 0;
        const fillOf = (step) => {
            const n = questionNumber(step);
            if (n) return n / (total + 1);
            return ['preview', 'tour', 'paywall'].includes(step) ? 1 : null;
        };
        const backButton = () => `<button type="button" class="intro-back" aria-label="${esc(t('Back'))}">${icon('caretLeft')}</button>`;

        function topBar(step) {
            const n = questionNumber(step);
            if (!n) return `<header class="intro-top is-back"><div class="intro-top-in">${backButton()}</div></header>`;
            return `<header class="intro-top"><div class="intro-top-in">${backButton()}
                <div class="intro-progress" role="progressbar" aria-label="${esc(t('Progress'))}" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${n}"><span style="--p:${lastFill}"></span></div>
                <span class="intro-step" aria-hidden="true" data-no-translate>${say('{n} of {total}', { n, total })}</span>
            </div></header>`;
        }

        // ---- the access code, and the code again ---------------------------------------
        // intro.js's own screen and wiring, with the six tiles drawn over its
        // field. The field keeps its id, name and limits.
        function codeScreen(relock) {
            const base = api.SCREENS[relock ? 'relock' : 'code']();
            const name = relock ? api.memberName() : '';
            const title = !relock ? say('Enter the access code') : name ? say('Welcome back, {name}.', { name }) : say('Welcome back.');
            const lead = relock
                ? say('HAVOC is in testing, so the access code is asked again now and then. Your plan and progress are safe.')
                : say('HAVOC is in testing. Enter the code you were given to continue.');
            const tiles = Array.from({ length: 6 }, () => '<span class="hv-box" aria-hidden="true"></span>').join('');
            return {
                body: `<div class="hv-code">
                    ${logo('hv-code-logo')}
                    <h1 class="intro-title" tabindex="-1">${title}</h1>
                    <p class="intro-lead">${lead}</p>
                    <label class="intro-label" for="introCode">${say('Access code')}</label>
                    <div class="hv-boxes" data-no-translate>
                        <input class="hv-boxes-input" id="introCode" name="accessCode" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="one-time-code" enterkeyhint="go" aria-describedby="introCodeHint">
                        ${tiles}
                    </div>
                    <p class="intro-hint-line" id="introCodeHint">${say('6 digits.')}</p>
                    <p class="intro-status status" id="introStatus" role="status" aria-live="polite"></p>
                    ${relock ? '' : api.homeScreenCard()}
                </div>`,
                bar: base.bar,
                wire() {
                    base.wire();
                    wireTiles($('introCode'));
                }
            };
        }

        // The tiles show the digits typed; the next empty one is lit while the
        // field has focus; a wrong code (the status turns "bad") lights them red.
        function wireTiles(input) {
            if (!input) return;
            const holder = input.closest('.hv-boxes');
            const tiles = Array.from(holder.querySelectorAll('.hv-box'));
            const paint = () => {
                const value = input.value.replace(/\D/g, '').slice(0, 6);
                if (value !== input.value) input.value = value;
                const focused = document.activeElement === input;
                holder.classList.toggle('is-focus', focused);
                holder.classList.toggle('is-locked', input.disabled);
                tiles.forEach((tile, index) => {
                    tile.textContent = value[index] || '';
                    tile.classList.toggle('is-filled', Boolean(value[index]));
                    tile.classList.toggle('is-next', index === Math.min(value.length, 5));
                });
                const status = $('introStatus');
                holder.classList.toggle('is-error', Boolean(status && status.classList.contains('bad') && !value));
            };
            ['input', 'focus', 'blur'].forEach((type) => input.addEventListener(type, paint));
            // A wrong code empties the field without an input event: paint
            // once intro.js has looked at it.
            const after = () => window.setTimeout(paint, 0);
            const next = $('introNext');
            if (next) next.addEventListener('click', after);
            input.addEventListener('keydown', (event) => { if (event.key === 'Enter') after(); });
            paint();
        }

        // ---- the welcome ---------------------------------------------------------------
        // What HAVOC does, as small frames on a slow belt (example numbers).
        // A picture: screen readers get the same list once, plainly.
        const BELT = [
            ['Plan', '4 days, built around you'],
            ['Today', 'Legs, set 2 of 4'],
            ['Food', '2,750 kcal, 165 g protein'],
            ['Streak', '29 days and counting'],
            ['Friends', 'Luka trained an hour ago'],
            ['Gyms', '3 open near you now'],
            ['Calculators', 'One-rep max, calories, BMI']
        ];

        function welcomeScreen() {
            const base = api.SCREENS.welcome();
            const frames = BELT.map(([word, line]) => `<li class="hv-frame"><b>${say(word)}</b><span>${say(line)}</span></li>`).join('');
            return {
                wide: true,
                body: `<div class="hv-welcome">
                    ${logo('hv-welcome-logo')}
                    <section class="hv-hero" aria-labelledby="hvWelcomeTitle">
                        <div class="hv-hero-media" data-scene="rack" data-seed="31" data-raised></div>
                        <div class="hv-hero-body">
                            <h1 class="hv-hero-title" id="hvWelcomeTitle" tabindex="-1">${say('Less thinking, more lifting.')}</h1>
                            <p class="hv-hero-line">${say('Answer nine quick questions and get a training week built around your goal, your kit and your time.')}</p>
                        </div>
                    </section>
                    <div class="hv-belt" aria-hidden="true"><ul class="hv-belt-track">${frames}${frames}</ul></div>
                    <ul class="hide" aria-label="${esc(t('What HAVOC does'))}">${BELT.map(([word, line]) => `<li>${say(word)}: ${say(line)}</li>`).join('')}</ul>
                    <div class="hv-pad">${api.homeScreenCard()}</div>
                </div>`,
                bar: base.bar,
                wire: base.wire
            };
        }

        // ---- after a screen is drawn ------------------------------------------------------
        // What you get: an icon per part (the parts are intro.js's sections,
        // in its order; the last one, After your 7 days, has none).
        const TOUR_ICONS = ['barbell', 'play', 'book', 'forkKnife', 'flame'];
        function dressTour() {
            const parts = Array.from(main.querySelectorAll('.intro-tour .intro-sec')).filter((part) => part.querySelector('.intro-tag'));
            parts.forEach((part, index) => {
                if (part.querySelector('.hv-sec-ic') || !TOUR_ICONS[index]) return;
                part.classList.add('has-ic');
                part.insertAdjacentHTML('afterbegin', `<span class="hv-sec-ic" aria-hidden="true">${icon(TOUR_ICONS[index])}</span>`);
            });
        }

        // The price: one lit scene above it, as in the mockup.
        function dressPaywall() {
            const body = main.querySelector('.intro-body');
            if (!body || body.querySelector('.hv-pay-scene')) return;
            body.insertAdjacentHTML('afterbegin', '<div class="hv-pay-scene" aria-hidden="true"><div class="hv-hero-media" data-scene="plates" data-seed="23"></div></div>');
        }

        // Saving the account: the logo where the top bar would be.
        function dressSave() {
            const body = main.querySelector('.intro-body');
            if (!body || body.querySelector('.hv-save-logo')) return;
            body.insertAdjacentHTML('afterbegin', logo('hv-save-logo'));
        }

        function shown(step) {
            const fill = fillOf(step);
            if (fill !== null) lastFill = fill;
            if (step === 'tour') dressTour();
            if (step === 'paywall') dressPaywall();
            if (step === 'save') dressSave();
            paintScenes(main);
            // The Home Screen sheet left open on the screen before (the phone's Back) closes.
            const sheet = document.getElementById('introHomeScreen');
            if (sheet) sheet.classList.remove('is-open');
        }

        // Saved (account.js): the save screen says so, as the mockup does.
        document.addEventListener('brotein:account-saved', () => {
            if (api.current() !== 'save') return;
            const heading = main.querySelector('.intro-title');
            if (!heading) return;
            const name = (api.draft().answers || {}).name || api.memberName();
            // say() escapes the words and the name, as every screen uses it.
            heading.innerHTML = name ? say("You're all set, {name}", { name }) : say("You're all set");
        });

        const screens = {
            code: () => codeScreen(false),
            relock: () => codeScreen(true),
            welcome: welcomeScreen
        };

        return { screens, topBar, shown, reduced };
    };
})();
