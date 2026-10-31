// Cook mode (food-plan.html, design 3): one step of a recipe at a time, in big
// type, with what that step needs and a timer when the step has a wait in it.
// The screen is kept awake where the phone allows it. Timers are kept as the
// moment they end, so they carry on through a step change, a reload or iOS
// pausing the page; one interval redraws the clock while any of them runs.
// The session is kept on the device, so the page can open it again where it was.
//
// window.BroteinFoodCook.open({ uid, date, slot, meal, batch, onDone, onWholeRecipe })
//   meal is the engine's Meal; batch is 1, or 2 for a dinner cooked with the
//   next day's lunch. onDone({ eaten }) runs on the last step's button;
//   onWholeRecipe() opens the recipe sheet over cook mode.
// close(), isOpen(), resume(uid, getMeal): getMeal(saved) returns the options
//   for open() (without the step) when the saved meal still exists, else null.
(function () {
    const $ = (id) => document.getElementById(id);
    const E = () => window.BroteinFoodEngine;
    const KEY = 'brotein_food_cook';
    const KEEP_MS = 3 * 60 * 60 * 1000;
    const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
    const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 5.5v13l10.5-6.5z"/></svg>';
    const PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>';
    // The violet look (prototype): the timer's progress as Workout's rest line, a
    // rounded track inset in the card. The default look is untouched.
    const VIOLET = document.documentElement.dataset.look === 'violet';

    let cook = null;        // { options, step, timers: { [step]: { total, end, left, done } } }
    let clock = 0;
    let lock = null;        // the screen wake lock while it is held
    let audio = null;
    let returnFocus = null;

    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);
    const language = () => (window.BroteinI18n ? window.BroteinI18n.getLanguage() : 'en');
    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }
    // A number keeps its unit on the same line ("12 min", "150 g"): the space
    // between a {value} or a digit and the unit after it becomes a no-break space.
    const UNIT_SPACE = /([}\d]) (?=(?:kcal|kg|g|ml|l|min|Min|minutes|minutos|Minuten|cm|ft|in|lbs)(?![A-Za-zÀ-ÿ]))/g;
    const keepUnits = (text) => String(text).replace(UNIT_SPACE, '$1\u00a0');
    function fill(template, values = {}) {
        return keepUnits(t(template)).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
    }
    const say = (template, values) => escapeHtml(fill(template, values));
    const nf = (n) => new Intl.NumberFormat(language()).format(Math.round(Number(n) || 0));
    function mmss(seconds) {
        const s = Math.max(0, Math.ceil(seconds));
        return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
    }
    function iso(date) {
        return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
    }
    // "Done, I ate it" only where the meal can be ticked off: today and yesterday.
    function canEat(date) {
        const now = new Date();
        const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12);
        return date === iso(now) || date === iso(yesterday);
    }

    function toast(text, options) {
        if (window.BroteinToast) window.BroteinToast.show(text, options || {});
    }

    // ---- the session on this device -----------------------------------------
    function save() {
        if (!cook) return;
        const o = cook.options;
        try {
            localStorage.setItem(KEY, JSON.stringify({ uid: o.uid, date: o.date, slot: o.slot, id: o.meal.id, batch: o.batch, step: cook.step, timers: cook.timers, at: Date.now() }));
        } catch (error) {
            // No storage: cook mode works, it just can't come back after a reload.
        }
    }
    function forget() {
        try {
            localStorage.removeItem(KEY);
        } catch (error) {
            // Nothing was kept.
        }
    }

    // ---- timers --------------------------------------------------------------
    // { total, end, left, done }: end is when it rings (ms) while it runs; left is
    // the seconds remaining while it waits or is paused.
    function timerFor(step, index) {
        if (!step.timer || !step.min) return null;
        if (!cook.timers[index]) cook.timers[index] = { total: step.min * 60, end: null, left: step.min * 60, done: false };
        return cook.timers[index];
    }
    const leftOf = (timer) => (timer.end ? Math.max(0, (timer.end - Date.now()) / 1000) : timer.left);
    const running = (timer) => Boolean(timer && timer.end && !timer.done);

    // Two short beeps, from the AudioContext made on the first tap of play (iOS
    // only lets sound start from a tap).
    function beep() {
        try {
            if (!audio) return;
            if (audio.state === 'suspended') audio.resume();
            [0, 0.25].forEach((offset) => {
                const osc = audio.createOscillator();
                const gain = audio.createGain();
                osc.frequency.value = 880;
                gain.gain.value = 0.18;
                osc.connect(gain);
                gain.connect(audio.destination);
                const at = audio.currentTime + offset;
                osc.start(at);
                osc.stop(at + 0.15);
            });
        } catch (error) {
            // No sound: the card still says the time is up.
        }
        if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    }

    // One interval, only while a timer runs: it redraws the clock and rings any
    // timer that has reached zero.
    function runClock() {
        clearInterval(clock);
        if (!cook || !Object.values(cook.timers).some(running)) return;
        clock = setInterval(tick, 250);
        tick();
    }
    function tick() {
        if (!cook) return;
        let rang = false;
        Object.keys(cook.timers).forEach((key) => {
            const timer = cook.timers[key];
            if (running(timer) && timer.end <= Date.now()) {
                timer.end = null;
                timer.left = 0;
                timer.done = true;
                rang = true;
                beep();
                if (Number(key) !== cook.step) toast(fill('Step {n} timer is done.', { n: Number(key) + 1 }));
            }
        });
        if (rang) {
            save();
            render();
            runClock();
            return;
        }
        const timer = cook.timers[cook.step];
        const clockEl = $('fpCookClock');
        if (timer && clockEl) {
            const left = leftOf(timer);
            clockEl.textContent = mmss(left);
            const bar = $('fpCookBar');
            if (bar) bar.style.width = Math.min(100, 100 * (1 - left / timer.total)) + '%';
        }
        document.querySelectorAll('[data-cook-jump]').forEach((el) => {
            const other = cook.timers[el.dataset.cookJump];
            const time = el.querySelector('b');
            if (other && time) time.textContent = mmss(leftOf(other));
        });
    }

    function playPause() {
        const step = currentSteps()[cook.step];
        const timer = timerFor(step, cook.step);
        if (!timer) return;
        if (!audio) {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            try { audio = Ctx ? new Ctx() : null; } catch (error) { audio = null; }
        }
        if (timer.done) {
            Object.assign(timer, { end: Date.now() + timer.total * 1000, left: timer.total, done: false });
        } else if (timer.end) {
            timer.left = leftOf(timer);
            timer.end = null;
        } else {
            timer.end = Date.now() + timer.left * 1000;
        }
        save();
        render();
        runClock();
    }
    function addMinute() {
        const step = currentSteps()[cook.step];
        const timer = timerFor(step, cook.step);
        if (!timer) return;
        timer.total += 60;
        if (timer.done) Object.assign(timer, { done: false, left: 60, end: null });
        else if (timer.end) timer.end += 60000;
        else timer.left += 60;
        save();
        render();
        runClock();
    }

    // ---- the screen stays on -------------------------------------------------
    async function holdScreen() {
        if (!cook || !navigator.wakeLock || document.visibilityState !== 'visible') return;
        try {
            lock = await navigator.wakeLock.request('screen');
            lock.addEventListener('release', () => {
                lock = null;
                drawCredits();
            });
        } catch (error) {
            lock = null;
        }
        drawCredits();
    }
    function letScreenGo() {
        if (lock) {
            lock.release().catch(() => {});
            lock = null;
        }
    }
    document.addEventListener('visibilitychange', () => {
        if (!cook) return;
        if (document.visibilityState === 'visible') {
            holdScreen();
            tick();
        }
    });

    // ---- drawing -------------------------------------------------------------
    function currentSteps() {
        return (E() && E().steps(cook.options.meal)) || [];
    }
    function recipeOf() {
        const m = cook.options.meal;
        return m.recipe || E().recipe(m.id);
    }

    function creditsHtml() {
        const recipe = recipeOf();
        const words = recipe && recipe.src === 'unitools' ? t('Recipe adapted from UniTools, CC BY-SA 4.0.') : t('Recipe by Brotein.');
        return escapeHtml(words) + (lock ? ' ' + escapeHtml(t('Your screen stays on while you cook.')) : '');
    }
    function drawCredits() {
        // The lock can be let go while cook mode closes.
        if (!cook) return;
        const el = $('fpCookCredits');
        if (el) el.innerHTML = creditsHtml();
    }

    function timerNote(step, timer) {
        if (timer.done) return t('Time is up');
        if (running(timer)) return fill('of {time}, running', { time: mmss(timer.total) });
        if (timer.left < timer.total) return t('Paused');
        const label = step.max && step.max !== step.min ? fill('{a} to {b} min', { a: step.min, b: step.max }) : fill('{n} min', { n: step.min });
        return fill('{label} timer, tap to start', { label });
    }

    function render() {
        if (!cook) return;
        const steps = currentSteps();
        const n = steps.length;
        const i = Math.min(cook.step, Math.max(0, n - 1));
        cook.step = i;
        const step = steps[i] || { text: '', uses: [] };
        const meal = cook.options.meal;
        const name = (E().text(meal.id) || {}).name || '';
        const timer = timerFor(step, i);
        const last = i === n - 1;

        // Running timers of other steps, as bars that jump back to their step.
        const others = Object.keys(cook.timers).filter((key) => Number(key) !== i && running(cook.timers[key]))
            .map((key) => '<button type="button" class="fp-cook-other" data-cook-jump="' + key + '">' +
                '<i class="ph ph-timer" aria-hidden="true"></i><span>' + say('Step {n} timer', { n: Number(key) + 1 }) + ' · <b>' + mmss(leftOf(cook.timers[key])) + '</b></span>' +
                '<i class="ph ph-arrow-right" aria-hidden="true"></i></button>').join('');

        let timerHtml = '';
        if (timer) {
            const left = leftOf(timer);
            const on = running(timer);
            // The violet look draws no line before the timer has run at all.
            const idle = VIOLET && !on && !timer.done && left >= timer.total;
            timerHtml = '<div class="fp-timer' + (timer.done ? ' is-done' : '') + (on ? ' is-on' : '') + (idle ? ' is-idle' : '') + '">' +
                '<div><b class="fp-clock" id="fpCookClock">' + mmss(left) + '</b><small>' + escapeHtml(timerNote(step, timer)) + '</small></div>' +
                '<button type="button" class="fp-plus" data-cook="plus">' + say('+1 min') + '</button>' +
                '<button type="button" class="fp-play" data-cook="play" aria-label="' + escapeHtml(t(on ? 'Pause timer' : 'Start timer')) + '">' + (on ? PAUSE : PLAY) + '</button>' +
                (VIOLET
                    ? '<span class="fp-tline" aria-hidden="true"><i class="fp-tbar" id="fpCookBar" style="width:' + Math.min(100, 100 * (1 - left / timer.total)) + '%"></i></span></div>'
                    : '<i class="fp-tbar" id="fpCookBar" style="width:' + Math.min(100, 100 * (1 - left / timer.total)) + '%"></i></div>');
        }

        const lines = E().lines(meal, { batch: cook.options.batch }) || [];
        const uses = (step.uses || []).filter((u) => lines[u]);
        const items = uses.map((u) => {
            const line = lines[u];
            const a = line.amount || {};
            const amount = a.taste || line.taste ? t('To taste') : String(a.v ?? '') + (a.u ? '\u00a0' + t(a.u) : '');
            return '<li><span data-no-translate>' + escapeHtml(line.name) + '</span><b' + (a.taste || line.taste ? ' class="is-taste"' : '') + '>' + escapeHtml(amount) + '</b></li>';
        }).join('');

        const done = canEat(cook.options.date)
            ? '<button type="button" class="btn accent" data-cook="done"><i class="ph ph-check-circle fp-fill" aria-hidden="true"></i> ' + escapeHtml(t('Done, I ate it')) + '</button>'
            : '<button type="button" class="btn accent" data-cook="done-only"><i class="ph ph-check-circle fp-fill" aria-hidden="true"></i> ' + escapeHtml(t('Finished')) + '</button>';

        $('fpCook').innerHTML =
            '<div class="fp-cook-in">' +
            '<header class="fp-cook-top">' +
            '<button type="button" class="fp-round" data-cook="leave" aria-label="' + escapeHtml(t('Leave cook mode')) + '"><i class="ph ph-x" aria-hidden="true"></i></button>' +
            '<div class="fp-cook-title"><b>' + say('Step {n} of {m}', { n: i + 1, m: n }) + '</b><span data-no-translate>' + escapeHtml(name) + '</span></div>' +
            '<button type="button" class="fp-round" data-cook="recipe" aria-label="' + escapeHtml(t('Whole recipe')) + '"><i class="ph ph-list-checks" aria-hidden="true"></i></button></header>' +
            '<div class="fp-prog" aria-hidden="true">' + steps.map((_, j) => '<i class="' + (j < i ? 'is-done' : j === i ? 'is-on' : '') + '"></i>').join('') + '</div>' +
            others +
            '<div class="fp-cook-body" id="fpCookBody">' +
            '<p class="fp-step-text" data-no-translate>' + keepUnits(E().stepHtml(step.text, { mark: true })) + '</p>' +
            timerHtml +
            '<h3 class="fp-for">' + escapeHtml(t('For this step')) + '</h3>' +
            '<ul class="fp-sing">' + (items || '<li class="is-none">' + escapeHtml(t('Nothing new for this step.')) + '</li>') + '</ul>' +
            '<p class="fp-cook-credits" id="fpCookCredits">' + creditsHtml() + '</p>' +
            '</div>' +
            '<footer class="fp-cook-foot">' +
            '<button type="button" class="fp-round is-big" data-cook="prev" aria-label="' + escapeHtml(t('Previous step')) + '"' + (i === 0 ? ' disabled' : '') + '><i class="ph ph-arrow-left" aria-hidden="true"></i></button>' +
            (last ? done : '<button type="button" class="btn accent" data-cook="next">' + escapeHtml(t('Next step')) + ' <i class="ph ph-arrow-right" aria-hidden="true"></i></button>') +
            '</footer></div>';
    }

    function setStep(i) {
        cook.step = i;
        save();
        render();
        const body = $('fpCookBody');
        if (body) body.scrollTop = 0;
        runClock();
    }

    // ---- open and close ------------------------------------------------------
    function open(options, at) {
        if (!options || !options.meal || !options.meal.id || !E()) return;
        clearInterval(clock);
        returnFocus = document.activeElement;
        cook = { options, step: at ? at.step || 0 : 0, timers: at && at.timers ? at.timers : {} };
        // Saved timers are plain objects; one that ran out while away is up now.
        Object.values(cook.timers).forEach((timer) => {
            if (timer.end && timer.end <= Date.now()) Object.assign(timer, { end: null, left: 0, done: true });
        });
        const layer = $('fpCook');
        layer.hidden = false;
        document.documentElement.classList.add('in-cook');
        render();
        save();
        runClock();
        holdScreen();
        const first = layer.querySelector('.fp-step-text');
        if (first) {
            first.setAttribute('tabindex', '-1');
            first.focus({ preventScroll: true });
        }
    }

    function close() {
        if (!cook) return;
        clearInterval(clock);
        cook = null;
        letScreenGo();
        forget();
        const layer = $('fpCook');
        layer.hidden = true;
        layer.innerHTML = '';
        document.documentElement.classList.remove('in-cook');
        if (returnFocus && returnFocus.isConnected) {
            try { returnFocus.focus({ preventScroll: true }); } catch (error) { /* gone */ }
        }
    }

    // Leaving with a timer running asks first.
    async function leave() {
        if (!cook) return;
        if (Object.values(cook.timers).some(running) && window.BroteinUI) {
            const ok = await window.BroteinUI.confirm(t('Leave cook mode? Your timer stops.'), { title: t('Leave cook mode'), confirmLabel: t('Leave') });
            if (!ok) return;
        }
        close();
    }

    function resume(uid, getMeal) {
        let saved = null;
        try {
            saved = JSON.parse(localStorage.getItem(KEY) || 'null');
        } catch (error) {
            saved = null;
        }
        if (!saved || saved.uid !== uid || !(Date.now() - saved.at < KEEP_MS)) {
            if (saved) forget();
            return false;
        }
        const options = typeof getMeal === 'function' ? getMeal(saved) : null;
        if (!options) {
            forget();
            return false;
        }
        open({ ...options, batch: saved.batch || options.batch }, { step: saved.step, timers: saved.timers });
        return true;
    }

    // ---- taps ----------------------------------------------------------------
    document.addEventListener('click', (event) => {
        if (!cook) return;
        const b = event.target instanceof Element ? event.target.closest('#fpCook button') : null;
        if (!b) return;
        if (b.dataset.cookJump != null) {
            setStep(Number(b.dataset.cookJump));
            return;
        }
        const n = currentSteps().length;
        switch (b.dataset.cook) {
            case 'leave': leave(); break;
            case 'recipe': if (cook.options.onWholeRecipe) cook.options.onWholeRecipe(); break;
            case 'prev': if (cook.step > 0) setStep(cook.step - 1); break;
            case 'next': if (cook.step < n - 1) setStep(cook.step + 1); break;
            case 'play': playPause(); break;
            case 'plus': addMinute(); break;
            case 'done':
            case 'done-only': {
                const options = cook.options;
                const eaten = b.dataset.cook === 'done';
                if (options.onDone) options.onDone({ eaten });
                else close();
                break;
            }
            default: break;
        }
    });

    // Escape leaves on a computer, unless a sheet or a notice is over cook mode.
    document.addEventListener('keydown', (event) => {
        if (!cook || event.key !== 'Escape') return;
        if (document.querySelector('.sheet.is-open, dialog[open]')) return;
        leave();
    });

    window.BroteinFoodCook = Object.freeze({
        open: (options) => open(options),
        close,
        isOpen: () => Boolean(cook),
        resume,
        // Drawn again in a new language, once the page has loaded the recipe text in it.
        refresh: () => render()
    });
})();
