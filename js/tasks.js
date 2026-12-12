// Today's training on Home, drawn as Home B's lit hero (HAVOC, Floodlight II):
// the week row, the session's name at poster size, what it is, the goal from
// last time and one amber Start, with the day's exercises under it. home.js
// says what today is through BroteinTasks.setTraining, your streak through
// setStreak and what you lifted last time through setHistory. A rest day keeps
// the lights low and names the next session; a finished day shows the tick.
(function () {
    const root = document.getElementById('tasks');
    const body = document.getElementById('tasksBody');
    const media = root ? root.querySelector('.hb-media') : null;
    const listBox = document.getElementById('hbList');
    if (!root || !body) return;

    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);
    const fill = (template, values) => t(template).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const icon = (name, cls) => (window.FL_ICON ? window.FL_ICON(name, cls) : '');
    const kg = (n) => (Math.round(Number(n) * 10) / 10).toLocaleString('en-US');

    function dayKey(date) {
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    }

    const day = dayKey(new Date());
    let training = { kind: 'loading' };
    let streak = null;         // from home.js: { current, savers, atRisk, risk }
    let history = null;        // from home.js: { [exercise]: { kg, reps, date } }
    let listOpen = false;
    let rpValue = null;        // RP a workout pays (my_rank().rules.workout_sets), null while locked
    let goalHit = null;        // from home.js on a done day: { exercise, kg, reps } that beat last time

    // ---- the scene: one prop per kind of session, lights low on a rest day ----
    const PROPS = [
        [/leg|squat|lower|glute/i, 'rack'],
        [/pull|back|row/i, 'pullup'],
        [/push|chest|bench|press/i, 'benchpress'],
        [/arm|bicep|tricep|curl/i, 'curls'],
        [/core|abs|mobility|stretch/i, 'mat'],
        [/full|total|body/i, 'floorbar'],
        [/upper/i, 'benchpress']
    ];
    const REST_PROPS = ['bench', 'plates', 'mat'];
    const SCENE_SEED = 11;
    const SCENE_X = 195;
    function propFor(title) {
        const hit = PROPS.find(([pattern]) => pattern.test(String(title || '')));
        return hit ? hit[1] : 'dumbbells';
    }
    function sceneHtml() {
        const ui = window.HavocUI;
        if (!ui || typeof ui.scene !== 'function') return '';
        if (training.kind === 'rest' || training.kind === 'none') {
            const prop = training.kind === 'none' ? 'floorbar' : REST_PROPS[new Date().getDay() % REST_PROPS.length];
            return ui.scene({ prop, lx: SCENE_X, seed: 23, dim: 0.55, low: true, raised: true });
        }
        return ui.scene({ prop: propFor(training.title), lx: SCENE_X, seed: SCENE_SEED, raised: true, dim: training.done ? 0.12 : 0 });
    }
    let drawnScene = '';
    function drawScene() {
        if (!media) return;
        const key = training.kind === 'loading' ? '' : [training.kind, training.done, propFor(training.title)].join('|');
        if (key === drawnScene) return;
        drawnScene = key;
        media.innerHTML = key ? sceneHtml() : '';
    }

    // ---- this week: a pill a day, ticks on trained days, today ringed ----
    const NARROW_WEEK_PX = 360;   // under this width the days are one letter
    const narrowWeek = () => window.matchMedia(`(max-width: ${NARROW_WEEK_PX - 1}px)`).matches;
    let weekNarrow = null;   // the form the row was last drawn in
    function weekHtml(week) {
        if (!Array.isArray(week) || week.length !== 7) return '';
        weekNarrow = narrowWeek();
        const cells = week.map((entry) => {
            const state = entry.done ? 'trained' : entry.session ? 'session' : 'rest';
            const mark = entry.done ? icon('check', 'ic-sm') : entry.session ? '' : icon('moon', 'ic-sm');
            // The weekday's name, as in the mockup (the one-letter form on narrow phones).
            const label = escapeHtml(weekNarrow ? (entry.narrow || entry.short.charAt(0)) : entry.short);
            const classes = ['wr-day', `is-${state}`, entry.today ? 'is-today' : '', entry.past && entry.session && !entry.done ? 'is-past' : ''].filter(Boolean).join(' ');
            return `<li class="${classes}">${mark}<span data-no-translate>${label}</span></li>`;
        }).join('');
        const spoken = week.map((entry) => {
            const what = entry.session ? `${entry.title}${entry.done ? `, ${t('done')}` : ''}` : t('rest');
            return `${entry.long}${entry.today ? ` (${t('Today')})` : ''}: ${what}`;
        });
        return `<p class="wr-label" aria-hidden="true">${escapeHtml(t('This week'))}</p><ol class="week-row" aria-hidden="true">${cells}</ol>`
            + `<p class="sr-only" data-no-translate>${escapeHtml(`${t('This week')}: ${spoken.join('. ')}.`)}</p>`;
    }

    // ---- the goal: beat the heaviest set of the last time you did one of today's exercises ----
    function goalHtml() {
        if (!history || !Array.isArray(training.lines)) return '';
        const line = training.lines.find((entry) => history[entry.name]);
        if (!line) return '';
        const last = history[line.name];
        return `<p class="hb-goal">${icon('target', 'ic-sm')}<span class="hb-goal-main" data-no-translate>${escapeHtml(fill('Beat last time: {exercise}', { exercise: line.name }))}</span>`
            + `<span class="k-muted hb-goal-last" data-no-translate>${escapeHtml(fill('{kg} kg × {reps}', { kg: kg(last.kg), reps: last.reps }))}</span></p>`;
    }

    function rpHtml() {
        const n = Number(rpValue) || 0;
        if (!n || training.done) return '';
        return `<span class="hb-rp"><span class="k-badge is-you">${icon('lightning')}<span data-no-translate>+${n} RP</span></span>`
            + `<button type="button" class="hb-help" data-hb-toast="RP = rank points for this session." aria-label="${escapeHtml(t('What is RP?'))}">${icon('question')}</button></span>`;
    }

    function nextHtml(tomorrowWord) {
        const next = training.next;
        if (!next) return '';
        const head = tomorrowWord && next.tomorrow ? fill('Tomorrow: {session}', { session: next.title }) : fill('Next: {day}, {session}', { day: next.weekday, session: next.title });
        return `<a class="hb-next" href="/html/calendar.html">${icon('calendar')}<span class="hb-next-text"><b data-no-translate>${escapeHtml(head)}</b>`
            + `${next.detail ? `<span data-no-translate>${escapeHtml(next.detail)}</span>` : ''}</span>${icon('caretRight')}</a>`;
    }

    const titleHtml = (extra, cls) => `<h2 class="hb-title${cls ? ' ' + cls : ''}" id="hbTitle" data-fit="2"${training.noTranslate ? ' data-no-translate' : ''}>${escapeHtml(training.title)}${extra || ''}</h2>`;

    function trainingBody() {
        const count = Array.isArray(training.lines) ? training.lines.length : 0;
        const kicker = [t('Today'), training.kicker].filter(Boolean).join(' · ');
        return `<p class="hb-kicker" data-no-translate>${escapeHtml(kicker)}</p>${titleHtml()}`
            + `<div class="hb-meta"><span data-no-translate>${escapeHtml(training.detail || '')}</span>${rpHtml()}</div>`
            + goalHtml()
            + `<a class="k-cta hb-start" href="${escapeHtml(training.href)}">${icon('play')}<span data-no-translate>${escapeHtml(fill('Start {session}', { session: training.title }))}</span></a>`
            + (count ? `<button type="button" class="k-ghost hb-see" aria-expanded="${listOpen}" aria-controls="hbList"><span data-no-translate>${escapeHtml(fill(count === 1 ? 'See the exercise' : 'See the {n} exercises', { n: count }))}</span></button>` : '');
    }

    function doneBody() {
        const n = Number(streak && streak.current) || 0;
        return `<p class="hb-kicker" data-no-translate>${escapeHtml([t('Today'), training.kicker].filter(Boolean).join(' · '))}</p>`
            + titleHtml(`<span class="hb-tick" aria-hidden="true">${icon('check')}</span>`, 'is-done')
            + `<p class="sr-only" data-no-translate>${escapeHtml(fill('{session} done.', { session: training.title }))}</p>`
            + `<div class="hb-meta"><span>${escapeHtml(t('Workout done'))}</span>`
            + (n ? `<button type="button" class="k-badge is-you hb-streak-chip" data-streak-open>${icon('flame')}<span data-no-translate>${escapeHtml(fill('Streak {n}', { n }))}</span></button>` : '')
            + '</div>'
            + (goalHit ? `<p class="hb-goal hb-line">${icon('trendUp', 'ic-sm')}<span data-no-translate>${escapeHtml(fill('Goal hit: {exercise} {kg} kg × {reps}', { exercise: goalHit.exercise, kg: kg(goalHit.kg), reps: goalHit.reps }))}</span></p>` : '')
            + `<a class="hb-again k-link" href="${escapeHtml(training.href)}">${escapeHtml(t('Open the session'))}</a>`
            + nextHtml(true);
    }

    // "Halfway. 2 of 4 done." under "Rest": how far through the week's sessions you are.
    function progressHtml() {
        const p = training.progress;
        const total = Number(p && p.total) || 0;
        if (!total) return '';
        const done = Math.min(total, Number(p.done) || 0);
        const lead = done >= total ? t('Week kept.') : done * 2 === total ? t('Halfway.') : '';
        const count = fill('{done} of {total} done.', { done, total });
        return `<p class="hb-day" data-no-translate>${escapeHtml(lead ? `${lead} ${count}` : count)}</p>`;
    }

    function restBody() {
        // With no session left this week the line still links to the calendar, as the old rest card did.
        const after = training.next ? nextHtml(false)
            : `<a class="hb-next" href="/html/calendar.html">${icon('calendar')}<span class="hb-next-text"><b>${escapeHtml(t('Recovery is part of the plan.'))}</b></span>${icon('caretRight')}</a>`;
        return `<p class="hb-kicker" data-no-translate>${escapeHtml(t('Today, a rest day'))}</p>`
            + `<h2 class="hb-title is-rest" id="hbTitle" data-fit="2">${escapeHtml(t('Rest'))}</h2>`
            + progressHtml()
            + `<p class="hb-goal hb-line">${icon('shield', 'ic-sm')}<span>${escapeHtml(t('Rest days keep your streak going.'))}</span></p>`
            + after;
    }

    function noneBody() {
        return `<p class="hb-kicker">${escapeHtml(t('Today'))}</p>`
            + `<h2 class="hb-title is-long" id="hbTitle" data-fit="2">${escapeHtml(t(training.title))}</h2>`
            + `<p class="hb-day">${escapeHtml(t(training.detail))}</p>`
            + `<a class="k-cta hb-start" href="${escapeHtml(training.href)}">${icon('barbell')}<span>${escapeHtml(t('Build my plan'))}</span></a>`;
    }

    function loadingBody() {
        return '<span class="k-skel k-skel-line hb-skel-week" aria-hidden="true"></span>'
            + '<span class="k-skel k-skel-title hb-skel-title" aria-hidden="true"></span>'
            + '<span class="k-skel k-skel-line" aria-hidden="true"></span>'
            + `<p class="sr-only">${escapeHtml(t('Loading your training'))}</p>`;
    }

    // ---- the day's exercises, under the hero ----
    function listHtml() {
        const lines = Array.isArray(training.lines) ? training.lines : [];
        const rows = lines.map((line) => {
            const last = history && history[line.name];
            const end = last
                ? `<span class="hb-ex-kg"><b data-no-translate>${escapeHtml(kg(last.kg))} kg</b><span data-no-translate>${escapeHtml(fill('last {kg} × {reps}', { kg: kg(last.kg), reps: last.reps }))}</span></span>`
                : '';
            return `<li class="hb-ex"><span class="hb-ex-text"><b data-no-translate>${escapeHtml(line.name)}</b>`
                + `${line.scheme ? `<span data-no-translate>${escapeHtml(line.scheme)}</span>` : ''}</span>${end}</li>`;
        }).join('');
        return rows ? `<ol class="hb-ex-list" aria-label="${escapeHtml(t('Today’s exercises'))}">${rows}</ol>` : '';
    }
    function drawList() {
        if (!listBox) return;
        const show = listOpen && training.kind === 'training' && !training.done;
        listBox.innerHTML = show ? listHtml() : '';
        listBox.hidden = !show || !listBox.innerHTML;
    }

    // ---- big Anton titles: at most two lines, shrinking until they fit ----
    const FIT_MIN_PX = 40;
    const FIT_STEP_PX = 2;
    function lineCount(el) {
        const lineHeight = parseFloat(getComputedStyle(el).lineHeight) || el.getBoundingClientRect().height;
        return Math.round(el.scrollHeight / lineHeight);
    }
    function fitTitle() {
        const el = body.querySelector('[data-fit]');
        if (!el || !el.getClientRects().length) return;
        el.style.fontSize = '';
        el.style.lineHeight = '';
        if (el.classList.contains('is-clamped')) {
            // Drawn cut before (a narrower screen): start again from the full name.
            const textNode = Array.from(el.childNodes).find((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
            if (textNode && el.getAttribute('aria-label')) textNode.textContent = el.getAttribute('aria-label');
            el.classList.remove('is-clamped');
            el.removeAttribute('aria-label');
        }
        const max = parseInt(el.getAttribute('data-fit'), 10) || 2;
        const style = getComputedStyle(el);
        let size = parseFloat(style.fontSize);
        const ratio = (parseFloat(style.lineHeight) || size) / size;
        let guard = 60;
        while (guard > 0 && size > FIT_MIN_PX && (el.scrollWidth > el.clientWidth + 1 || lineCount(el) > max)) {
            size -= FIT_STEP_PX;
            el.style.fontSize = `${size}px`;
            el.style.lineHeight = `${(size * ratio).toFixed(1)}px`;
            guard -= 1;
        }
        // Still too long at the smallest size (a long custom plan name): cut
        // to two lines with an ellipsis. Done on the words, not with CSS
        // line-clamp: Anton's tall capitals at this tight line height would
        // show the top of the hidden third line. The full name stays in the
        // heading's label for screen readers.
        if (lineCount(el) > max) clampWords(el, max);
    }
    function clampWords(el, max) {
        const textNode = Array.from(el.childNodes).find((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
        if (!textNode) return;
        const full = textNode.textContent.trim();
        const words = full.split(/\s+/);
        el.classList.add('is-clamped');
        el.setAttribute('aria-label', full);
        let keep = words.length - 1;
        while (keep > 1) {
            textNode.textContent = `${words.slice(0, keep).join(' ')}…`;
            if (lineCount(el) <= max) return;
            keep -= 1;
        }
        textNode.textContent = `${words[0]}…`;
    }

    // Only the goal line or the RP badge changed (setHistory / setRp just
    // after the first draw): swap those in place, so focus on Start or
    // "See the N exercises" stays and the title is not fitted again.
    function swapPart(selector, html, place) {
        const old = body.querySelector(selector);
        const fresh = html ? document.createRange().createContextualFragment(html).firstElementChild : null;
        if (old && fresh) old.replaceWith(fresh);
        else if (old) old.remove();
        else if (fresh) place(fresh);
    }
    function patchTraining() {
        if (training.kind !== 'training' || training.done || !body.querySelector('.hb-start')) {
            render();
            return;
        }
        swapPart('.hb-goal', goalHtml(), (el) => body.querySelector('.hb-start').before(el));
        swapPart('.hb-rp', rpHtml(), (el) => { const meta = body.querySelector('.hb-meta'); if (meta) meta.append(el); });
        drawList();
    }

    function render() {
        const kind = training.kind;
        const state = kind === 'training' ? (training.done ? 'is-done' : 'is-train') : `is-${kind}`;
        root.className = `tasks hb-hero ${state}`;
        root.setAttribute('aria-busy', String(kind === 'loading'));
        root.setAttribute('aria-label', t(kind === 'rest' ? 'Today, a rest day' : training.done ? 'Today’s workout, done' : 'Today’s workout'));
        drawScene();
        const week = kind === 'training' || kind === 'rest' ? weekHtml(training.week) : '';
        const inner = kind === 'loading' ? loadingBody()
            : kind === 'none' ? noneBody()
            : kind === 'rest' ? restBody()
            : training.done ? doneBody() : trainingBody();
        body.innerHTML = week + inner;
        fitTitle();
        drawList();
    }

    // "See the N exercises" opens the list under the hero; the "?" says what RP is.
    body.addEventListener('click', (event) => {
        const see = event.target.closest('.hb-see');
        if (see) {
            listOpen = !listOpen;
            see.setAttribute('aria-expanded', String(listOpen));
            drawList();
            if (listOpen && listBox && !listBox.hidden && window.HM) window.HM.play('screen-transitions', listBox, { dir: 'forward', withRoot: true });
            return;
        }
        const help = event.target.closest('[data-hb-toast]');
        if (help && window.HavocUI) window.HavocUI.toast(t(help.getAttribute('data-hb-toast')));
    });

    // A page left open past midnight starts the new day afresh the next time
    // it is looked at (coming back to it, its window in front again, or at
    // midnight itself), unless something is being typed on it.
    const stale = () => dayKey(new Date()) !== day;
    function rollover() {
        if (!stale()) return;
        const busy = /^(input|textarea)$/i.test((document.activeElement || {}).tagName || '');
        if (document.visibilityState === 'visible' && !busy) location.reload();
    }
    document.addEventListener('visibilitychange', rollover);
    window.addEventListener('focus', rollover);
    const midnight = new Date(); midnight.setHours(24, 0, 1, 0);
    setTimeout(rollover, Math.max(1000, midnight.getTime() - Date.now()));

    let fitTimer = 0;
    window.addEventListener('resize', () => {
        clearTimeout(fitTimer);
        // Turned or resized past the narrow width: the week row's day names change form.
        fitTimer = setTimeout(() => (weekNarrow !== null && weekNarrow !== narrowWeek() ? render() : fitTitle()), 120);
    });
    if (document.fonts) document.fonts.ready.then(fitTitle);

    window.BroteinTasks = {
        // From home.js: { kind: 'training' | 'rest' | 'none', title, kicker,
        // detail, href, done, noTranslate, week, lines, next }. week is this
        // week, Monday first: { short, narrow, long, label, title, session, done,
        // today, past } for each day (see weekOf in home.js); lines are today's
        // exercises { name, scheme }; next is { weekday, title, detail, tomorrow }.
        setTraining(info) {
            if (!info || !info.done) goalHit = null;
            training = { ...info };
            render();
        },
        // From home.js: { current, savers, atRisk, risk }, or null.
        setStreak(info) {
            streak = info ? { ...info } : null;
            if (training.done) render();
        },
        // From home.js: the heaviest set of the last session of each exercise.
        setHistory(map) {
            history = map && typeof map === 'object' ? { ...map } : null;
            if (training.kind === 'training') patchTraining();
        },
        // The session's RP for the badge (null while Ranked is locked).
        setRp(n) {
            if (rpValue === n) return;
            rpValue = n;
            if (training.kind === 'training' && !training.done) patchTraining();
        },
        // From home.js on a done day: today's set that beat last time, or null.
        setGoalHit(hit) {
            goalHit = hit && hit.exercise ? { ...hit } : null;
            if (training.kind === 'training' && training.done) render();
        }
    };

    render();
    // Drawn again once i18n.js (deferred) has run, for the labels built above.
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => render(), { once: true });
})();
