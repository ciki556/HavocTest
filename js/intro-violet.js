// The intro in the HAVOC orange look (index.html, data-look="violet" is the
// look's internal name). The file keeps its old name and its old contract,
// window.BroteinIntroViolet(api), because intro.js loads it by that name.
//
// intro.js still decides everything: where it starts, the answers and the
// draft, Back, the building steps, the trial, the security check and the
// account. It hands this file what it needs, and this file only changes how
// screens look. Every screen not listed in `screens` is intro.js's own
// (api.SCREENS), restyled by css/havoc-intro.css and dressed in shown().
//
//   the top bar   the round Back, a 4px orange line and "3 of 9" on a
//                 question; Back alone on the plan, What you get and the trial
//   code, relock  caps line, title, six tiles over the one real field
//                 (intro.js checks the code, counts the tries and locks)
//   welcome       a photo hero, the line and a still grid of six tiles
//   shown()       the kit's outline icons in place of the old glyphs, an icon
//                 per part of What you get, the food targets as ring tiles,
//                 and the logo over the save step
(function () {
    window.BroteinIntroViolet = function (api) {
        const { main, t, say, $, reduced } = api;
        const esc = api.escapeHtml;
        const UI = () => window.HavocUI || null;
        const icon = (name) => (UI() ? UI().icon(name) : '');
        const LOGO = '/photos/havoc-logo.png?v=1';
        const logo = (cls) => `<img class="${cls}" src="${LOGO}" alt="HAVOC" width="44" height="44" decoding="async">`;
        const paintScenes = (root) => {
            if (UI() && typeof UI().paintScenes === 'function') UI().paintScenes(root);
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
        const backButton = () => `<button type="button" class="intro-back icon-btn k-back" aria-label="${esc(t('Back'))}">${icon('chev-left')}</button>`;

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
                : say('Enter the code you were given to continue.');
            const tiles = Array.from({ length: 6 }, () => '<span class="hv-box" aria-hidden="true"></span>').join('');
            return {
                body: `<div class="hv-code">
                    ${logo('hv-code-logo')}
                    <p class="hv-caps">${say('HAVOC is in testing')}</p>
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

        // The tiles show the digits typed; the next empty one gets a white
        // ring while the field has focus; a wrong code (the status turns
        // "bad") rings them red.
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
        // What HAVOC does, as six still tiles (nothing moves on its own).
        // Screen readers get the same list once, plainly.
        const TILES = [
            ['calendar', 'Plan', '4 days, built around you'],
            ['dumbbell', 'Today', 'Legs, set 2 of 4'],
            ['forkKnife', 'Food', '2,750 kcal, 165 g protein'],
            ['flame-outline', 'Streak', '29 days and counting'],
            ['users', 'Friends', 'Luka trained an hour ago'],
            ['mapPin', 'Gyms', '3 open near you now']
        ];

        function welcomeScreen() {
            const base = api.SCREENS.welcome();
            const tiles = TILES.map(([name, word]) => `<li class="k-tile hv-tile">${icon(name)}<span class="k-tile-label">${say(word)}</span></li>`).join('');
            return {
                wide: true,
                body: `<div class="hv-welcome">
                    <section class="hv-hero" aria-labelledby="hvWelcomeTitle">
                        <div class="hv-hero-media" data-scene="plates" data-photo="legs" aria-hidden="true"></div>
                        ${logo('hv-welcome-logo')}
                    </section>
                    <div class="hv-welcome-body">
                        <h1 class="hv-hero-title" id="hvWelcomeTitle" tabindex="-1">${say('Less thinking, more lifting.')}</h1>
                        <p class="hv-hero-line">${say('Answer nine quick questions and get a training week built around your goal, your kit and your time.')}</p>
                        <ul class="k-tiles hv-tiles" aria-hidden="true">${tiles}</ul>
                        <ul class="hide" aria-label="${esc(t('What HAVOC does'))}">${TILES.map(([, word, line]) => `<li>${say(word)}: ${say(line)}</li>`).join('')}</ul>
                        ${api.homeScreenCard()}
                    </div>
                </div>`,
                bar: base.bar,
                wire: base.wire
            };
        }

        // ---- after a screen is drawn ------------------------------------------------------
        // intro.js's markup still names the old glyph font (<i class="ph ph-...">):
        // the kit's outline icons take their place where one fits.
        const GLYPHS = {
            'ph-check': 'check', 'ph-lock-simple': 'lock', 'ph-hand-tap': 'info', 'ph-export': 'share',
            'ph-plus-square': 'plus', 'ph-sparkle': 'star', 'ph-barbell': 'dumbbell', 'ph-envelope-simple': 'envelope'
        };
        function swapGlyphs(root) {
            if (!UI()) return;
            root.querySelectorAll('i.ph').forEach((glyph) => {
                const name = Object.keys(GLYPHS).find((key) => glyph.classList.contains(key));
                if (!name) return;
                const holder = document.createElement('span');
                holder.className = 'hv-ic';
                holder.setAttribute('aria-hidden', 'true');
                holder.innerHTML = icon(GLYPHS[name]);
                glyph.replaceWith(holder);
            });
        }

        // What you get: an icon per part (the parts are intro.js's sections,
        // in its order; the last one, After your 7 days, has none).
        const TOUR_ICONS = ['calendar', 'dumbbell', 'book', 'forkKnife', 'flame-outline'];
        function dressTour() {
            const parts = Array.from(main.querySelectorAll('.intro-tour .intro-sec')).filter((part) => part.querySelector('.intro-tag'));
            parts.forEach((part, index) => {
                if (part.querySelector('.hv-sec-ic') || !TOUR_ICONS[index]) return;
                part.classList.add('has-ic');
                part.insertAdjacentHTML('afterbegin', `<span class="hv-sec-ic k-bubble" aria-hidden="true">${icon(TOUR_ICONS[index])}</span>`);
            });
            dressTargets();
            // The targets arrive later after a reload (intro.js refills #introTargets).
            const box = $('introTargets');
            if (box && !box.dataset.hvWatched) {
                box.dataset.hvWatched = '1';
                new MutationObserver(dressTargets).observe(box, { childList: true });
            }
        }

        // His calories and protein as two metric tiles with an orange ring.
        const RING = '<span class="k-ring hv-ring" aria-hidden="true"><svg viewBox="0 0 54 54"><circle class="k-ring-track" cx="27" cy="27" r="25"/><circle class="k-ring-fill" cx="27" cy="27" r="25"/></svg><span class="k-ring-pct">{icon}</span></span>';
        function dressTargets() {
            const block = main.querySelector('.intro-targets');
            if (!block || block.classList.contains('k-metrics')) return;
            block.classList.add('k-metrics');
            Array.from(block.querySelectorAll(':scope > span')).forEach((tile, index) => {
                tile.classList.add('k-metric');
                tile.insertAdjacentHTML('afterbegin', RING.replace('{icon}', icon(index ? 'bolt' : 'flame')));
            });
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
            if (step === 'save') dressSave();
            swapGlyphs(main);
            paintScenes(main);
            // The Home Screen sheet left open on the screen before (the phone's Back) closes.
            const sheet = document.getElementById('introHomeScreen');
            if (sheet) sheet.classList.remove('is-open');
        }

        // The preview's photos arrive after the screen is drawn: their
        // placeholder glyph is swapped as they come in.
        // The save form's message (account.js, e.g. "Enter a valid email.") can land under the
        // bottom bar on a small phone: it is scrolled into view when its words change.
        let lastSaveStatus = '';
        function showSaveStatus() {
            const line = main.querySelector('.save-acct-status');
            const words = line ? line.textContent.trim() : '';
            if (words === lastSaveStatus) return;
            lastSaveStatus = words;
            if (!words) return;
            const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            line.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
        }

        new MutationObserver(() => {
            if (main.querySelector('i.ph')) swapGlyphs(main);
            showSaveStatus();
        }).observe(main, { childList: true, subtree: true, characterData: true });

        // The Add to Home Screen sheet is drawn outside main, on first open.
        document.addEventListener('click', (event) => {
            if (!event.target.closest('#introHow')) return;
            window.setTimeout(() => {
                const sheet = document.getElementById('introHomeScreen');
                if (sheet) swapGlyphs(sheet);
            }, 0);
        });

        // Saved (account.js): the save screen says so.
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
