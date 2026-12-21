// Today's training on Home (HAVOC orange): this week's row of days, then a
// photo card (the session's photo, a tag, its name, the day of the plan and
// the minutes), three tiles (exercises, sets, the RP it pays) and one white
// Start, with the day's exercises under it. home.js says what today is
// through BroteinTasks.setTraining, your streak through setStreak and what you
// lifted last time through setHistory. A rest day dims the photo and names the
// next session; a finished day shows "Done".
(function () {
    const root = document.getElementById('tasks');
    const body = document.getElementById('tasksBody');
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
    let streak = null;         // from home.js: { current, atRisk, risk }
    let history = null;        // from home.js: { [exercise]: { kg, reps, date } }
    let listOpen = false;
    let rpValue = null;        // RP a workout pays (my_rank().rules.workout_sets), null while locked
    let goalHit = null;        // from home.js on a done day: { exercise, kg, reps } that beat last time

    // ---- the photo: one per kind of session, dimmed on a rest day ----
    // HavocUI.paintScenes puts /photos/orange-<photo>.jpg into [data-scene]
    // (the scene drawing stays as the fallback when the photo cannot load).
    const PHOTOS = [
        [/leg|squat|glute/i, 'legs', 'rack'],
        [/lower/i, 'lower', 'rack'],
        [/pull|back|row/i, 'pull', 'pullup'],
        [/push|chest|bench|press/i, 'push', 'benchpress'],
        [/upper|arm|bicep|tricep|curl|shoulder/i, 'upper', 'curls'],
        [/core|abs|mobility|stretch/i, 'lower', 'mat']
    ];
    function photoFor(title) {
        const hit = PHOTOS.find(([pattern]) => pattern.test(String(title || '')));
        return hit ? { photo: hit[1], scene: hit[2] } : { photo: 'upper', scene: 'dumbbells' };
    }
    function photoHtml() {
        const kind = training.kind;
        const pick = kind === 'rest' ? { photo: 'bench', scene: 'bench' }
            : kind === 'none' ? { photo: 'lower', scene: 'floorbar' }
            : photoFor(training.title);
        const dim = kind === 'rest' || kind === 'none' ? ' data-dim="0.45"' : training.done ? ' data-dim="0.35"' : '';
        return `<div class="k-pc-photo hb-media" aria-hidden="true" data-scene="${pick.scene}" data-photo="${pick.photo}"${dim}></div>`;
    }
    // The photo card: a tag, the title and one meta line over the photo.
    function cardHtml({ tag, tagIcon, tagCls, title, meta, titleCls }) {
        return `<div class="k-photo-card hb-card">${photoHtml()}`
            + `<span class="k-tag ${tagCls || ''}" data-no-translate>${icon(tagIcon)}${escapeHtml(tag)}</span>`
            + `<div><h3 class="k-pc-title hb-title${titleCls ? ' ' + titleCls : ''}" id="hbTitle"${training.noTranslate ? ' data-no-translate' : ''}>${escapeHtml(title)}</h3>`
            + (meta ? `<div class="k-pc-meta hb-meta">${meta}</div>` : '')
            + '</div></div>';
    }
    const metaHtml = (name, text) => (text ? `<span class="k-meta" data-no-translate>${icon(name)}${escapeHtml(text)}</span>` : '');
    const tileHtml = (name, text, cls) => `<div class="k-tile${cls ? ' ' + cls : ''}">${icon(name)}<span class="k-tile-label" data-no-translate>${escapeHtml(text)}</span></div>`;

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

    // The third tile: the RP this session pays, with a "?" that says what RP
    // is (a button), or the minutes while Ranked is locked.
    function rpHtml() {
        const n = Number(rpValue) || 0;
        if (n && !training.done) {
            return `<button type="button" class="k-tile hb-rp" data-hb-toast="RP = rank points for this session." aria-label="${escapeHtml(fill('+{n} RP. What is RP?', { n }))}">`
                + `${icon('star')}<span class="k-tile-label" data-no-translate>+${n} RP</span><span class="hb-help" aria-hidden="true">${icon('question')}</span></button>`;
        }
        return training.minutes ? tileHtml('clock', fill('{m} min', { m: training.minutes }), 'hb-rp') : '<div class="k-tile hb-rp is-empty" aria-hidden="true"></div>';
    }

    function nextHtml(tomorrowWord) {
        const next = training.next;
        if (!next) return '';
        const head = tomorrowWord && next.tomorrow ? fill('Tomorrow: {session}', { session: next.title }) : fill('Next: {day}, {session}', { day: next.weekday, session: next.title });
        return `<a class="hb-next" href="/html/calendar.html"><span class="k-bubble">${icon('calendar')}</span><span class="hb-next-text"><b data-no-translate>${escapeHtml(head)}</b>`
            + `${next.detail ? `<span data-no-translate>${escapeHtml(next.detail)}</span>` : ''}</span>${icon('caretRight')}</a>`;
    }

    function trainingBody() {
        const count = Array.isArray(training.lines) ? training.lines.length : 0;
        const sets = Array.isArray(training.lines) ? training.lines.reduce((sum, line) => sum + (Number(line.sets) || 0), 0) : 0;
        const meta = metaHtml('level', training.kicker) + metaHtml('clock', training.minutes ? fill('{m} min', { m: training.minutes }) : '');
        return cardHtml({ tag: t('Today'), tagIcon: 'weight', tagCls: 'is-weight', title: training.title, meta })
            + `<div class="k-tiles hb-tiles">${tileHtml('dumbbell', fill(count === 1 ? '1 exercise' : '{n} exercises', { n: count }))}`
            + (sets ? tileHtml('weight', fill(sets === 1 ? '1 set' : '{n} sets', { n: sets })) : tileHtml('barbell', training.detail || ''))
            + rpHtml() + '</div>'
            + goalHtml()
            + `<a class="k-cta hb-start" href="${escapeHtml(training.href)}"><span data-no-translate>${escapeHtml(fill('Start {session}', { session: training.title }))}</span></a>`
            + (count ? `<button type="button" class="k-ghost hb-see" aria-expanded="${listOpen}" aria-controls="hbList"><span data-no-translate>${escapeHtml(fill(count === 1 ? 'See the exercise' : 'See the {n} exercises', { n: count }))}</span>${icon('caretDown')}</button>` : '');
    }

    function doneBody() {
        const n = Number(streak && streak.current) || 0;
        const meta = metaHtml('check', t('Workout done')) + metaHtml('level', training.kicker);
        return cardHtml({ tag: t('Done'), tagIcon: 'check', tagCls: 'is-gold', title: training.title, meta, titleCls: 'is-done' })
            + `<p class="sr-only" data-no-translate>${escapeHtml(fill('{session} done.', { session: training.title }))}</p>`
            + '<div class="hb-done-row">'
            + (n ? `<button type="button" class="k-points hb-streak-chip" data-streak-open>${icon('flame')}<span data-no-translate>${escapeHtml(fill('Streak {n}', { n }))}</span></button>` : '')
            + `<a class="hb-again" href="${escapeHtml(training.href)}">${escapeHtml(t('Open the session'))}</a></div>`
            + (goalHit ? `<p class="hb-goal hb-line">${icon('trendUp', 'ic-sm')}<span data-no-translate>${escapeHtml(fill('Goal hit: {exercise} {kg} kg × {reps}', { exercise: goalHit.exercise, kg: kg(goalHit.kg), reps: goalHit.reps }))}</span></p>` : '')
            + nextHtml(true);
    }

    // "Halfway. 2 of 4 done." under "Rest": how far through the week's sessions you are.
    function progressText() {
        const p = training.progress;
        const total = Number(p && p.total) || 0;
        if (!total) return '';
        const done = Math.min(total, Number(p.done) || 0);
        const lead = done >= total ? t('Week kept.') : done * 2 === total ? t('Halfway.') : '';
        const count = fill('{done} of {total} done.', { done, total });
        return lead ? `${lead} ${count}` : count;
    }

    function restBody() {
        // With no session left this week the line still links to the calendar, as the old rest card did.
        const after = training.next ? nextHtml(false)
            : `<a class="hb-next" href="/html/calendar.html"><span class="k-bubble">${icon('calendar')}</span><span class="hb-next-text"><b>${escapeHtml(t('Recovery is part of the plan.'))}</b></span>${icon('caretRight')}</a>`;
        return cardHtml({ tag: t('Today, a rest day'), tagIcon: 'moon', tagCls: 'is-core', title: t('Rest'), meta: metaHtml('check', progressText()), titleCls: 'is-rest' })
            + `<p class="hb-goal hb-line">${icon('shield', 'ic-sm')}<span>${escapeHtml(t('Rest days keep your streak going.'))}</span></p>`
            + after;
    }

    function noneBody() {
        return cardHtml({ tag: t('Today'), tagIcon: 'barbell', tagCls: '', title: t(training.title), meta: '', titleCls: 'is-long' })
            + `<p class="hb-day">${escapeHtml(t(training.detail))}</p>`
            + `<a class="k-cta hb-start" href="${escapeHtml(training.href)}"><span>${escapeHtml(t('Build my plan'))}</span></a>`;
    }

    function loadingBody() {
        return '<span class="k-skel hb-skel-card" aria-hidden="true"></span>'
            + '<span class="k-skel k-skel-line hb-skel-tiles" aria-hidden="true"></span>'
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
        swapPart('.hb-rp', rpHtml(), (el) => { const tiles = body.querySelector('.hb-tiles'); if (tiles) tiles.append(el); });
        drawList();
    }

    function render() {
        const kind = training.kind;
        const state = kind === 'training' ? (training.done ? 'is-done' : 'is-train') : `is-${kind}`;
        root.className = `tasks hb-hero ${state}`;
        root.setAttribute('aria-busy', String(kind === 'loading'));
        root.setAttribute('aria-label', t(kind === 'rest' ? 'Today, a rest day' : training.done ? 'Today’s workout, done' : 'Today’s workout'));
        const week = kind === 'training' || kind === 'rest' ? weekHtml(training.week) : '';
        const inner = kind === 'loading' ? loadingBody()
            : kind === 'none' ? noneBody()
            : kind === 'rest' ? restBody()
            : training.done ? doneBody() : trainingBody();
        body.innerHTML = week + inner;
        if (window.HavocUI && typeof window.HavocUI.paintScenes === 'function') window.HavocUI.paintScenes(body);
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

    let resizeTimer = 0;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimer);
        // Turned or resized past the narrow width: the week row's day names change form.
        resizeTimer = setTimeout(() => { if (weekNarrow !== null && weekNarrow !== narrowWeek()) render(); }, 120);
    });

    window.BroteinTasks = {
        // From home.js: { kind: 'training' | 'rest' | 'none', title, kicker,
        // detail, minutes, href, done, noTranslate, week, lines, next }. week is this
        // week, Monday first: { short, narrow, long, label, title, session, done,
        // today, past } for each day (see weekOf in home.js); lines are today's
        // exercises { name, scheme, sets }; next is { weekday, title, detail, tomorrow }.
        setTraining(info) {
            if (!info || !info.done) goalHit = null;
            training = { ...info };
            render();
        },
        // From home.js: { current, atRisk, risk }, or null.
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
