// Your month: the days you trained, one month at a time, and a sheet with a
// day's sets (moved here from the profile, which shows only the year now, so
// nobody else can read your routine from it). Only your own rows, read by
// the page and handed in; nothing is kept in browser storage.
//
//   BroteinMonth.mount(el, opts)   draws the month into el and wires it up;
//                                  returns { update(opts), show(monthKey) }
//     opts.logs       calendar_logs rows ({log_date, workout_done}), since
//                     1 January last year so the arrows have months to show
//     opts.plan       the workout_plans row (null: no plan)
//     opts.overrides  profiles.training_day_overrides
//     opts.moves      calendar_reschedules rows from today on (optional)
//     opts.history    my_streak().history (optional): the saved days
//     opts.records    my_records() rows (optional): a record in the day sheet
//     opts.userId     whose set_logs the day sheet reads
//     opts.joined     the account's created_at (the first month to go back to)
//     opts.today      a Date (default: now)
//   BroteinMonth.yearCounts(logs, year, {today})  12 training-day counts,
//                                  null for months still to come
//   BroteinMonth.planner({plan, overrides, moves, today})  (dayKey) ->
//                                  'plan' | 'rest' | '' (no plan): from today on
//
// Markup (styled in css/havoc.css, the k-month part): .k-month-head
// (.k-month-title, .k-month-sub, .k-month-nav with two .icon-btn
// [data-month-go]), .k-month (7 columns: .k-month-h letters, then
// .k-month-d days: .is-on trained (a button with data-day), .is-saved a saver
// or a saved week, .is-today, .is-future, .is-plan a planned day ahead,
// .is-out another month's), .k-month-legend. The day sheet is a k-overlay /
// k-sheet the module adds to the page itself (HavocUI.openSheet).
(function () {
    'use strict';

    const WEEK = 7;
    const MONTHS = 12;
    const SHEET_ID = 'kMonthDay';
    const SAVED = ['shield', 'holiday'];

    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);
    const fill = (template, values) => t(template).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
    const lang = () => (window.BroteinI18n ? window.BroteinI18n.getLanguage() : (document.documentElement.lang || undefined));

    function escapeHtml(value) {
        return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }
    // A template escaped, its values markup already (escaped by the caller).
    function fillHtml(template, values) {
        return escapeHtml(t(template)).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
    }
    function icon(name) {
        return window.HavocUI ? window.HavocUI.icon(name) : '';
    }
    function dayKey(date) {
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    }
    const parseDay = (key) => new Date(key + 'T00:00:00');
    const weekdayIndex = (date) => (date.getDay() + 6) % 7;       // Monday 0, as the plan's layout
    const dayMonth = (date) => String(date.getDate()).padStart(2, '0') + '/' + String(date.getMonth() + 1).padStart(2, '0');
    function midnight(date) {
        const d = new Date(date || Date.now());
        d.setHours(0, 0, 0, 0);
        return d;
    }
    const monthTitle = (date) => date.toLocaleDateString(lang(), { month: 'long', year: 'numeric' });

    function doneDays(logs) {
        return new Set((logs || []).filter((l) => l && l.workout_done && typeof l.log_date === 'string').map((l) => l.log_date.slice(0, 10)));
    }

    // ---- the plan, from today on ----------------------------------------------
    function planner({ plan, overrides, moves } = {}) {
        const schedule = plan && typeof window.weeklyScheduleFromRow === 'function'
            ? window.weeklyScheduleFromRow(plan, Array.isArray(overrides) ? overrides : null) : null;
        const movedIn = new Set((moves || []).map((m) => m && m.rescheduled_date));
        const movedAway = new Set((moves || []).map((m) => m && m.original_date));
        return function planned(key) {
            if (!schedule) return '';
            if (movedIn.has(key)) return 'plan';
            const slot = schedule[weekdayIndex(parseDay(key))];
            return slot && slot.type === 'training' && !movedAway.has(key) ? 'plan' : 'rest';
        };
    }

    // ---- the year in months -------------------------------------------------------
    function yearCounts(logs, year, { today } = {}) {
        const now = midnight(today);
        const done = doneDays(logs);
        const counts = [];
        for (let m = 0; m < MONTHS; m++) {
            const first = new Date(year, m, 1);
            if (first > now) { counts.push(null); continue; }
            const from = dayKey(first);
            const to = dayKey(new Date(year, m + 1, 0));
            let n = 0;
            done.forEach((key) => { if (key >= from && key <= to) n += 1; });
            counts.push(n);
        }
        return counts;
    }

    // ---- the day sheet ------------------------------------------------------------
    let sheetAsked = '';

    function ensureSheet() {
        let el = document.getElementById(SHEET_ID);
        if (el) return el;
        el = document.createElement('div');
        el.className = 'k-overlay k-month-overlay';
        el.id = SHEET_ID;
        el.hidden = true;
        el.innerHTML = `<div class="k-sheet k-month-sheet" role="dialog" aria-modal="true" aria-labelledby="${SHEET_ID}Title">
            <span class="k-grabber" aria-hidden="true"></span>
            <div class="k-sheet-head"><h2 id="${SHEET_ID}Title" data-no-translate></h2>
                <button type="button" class="icon-btn" data-k-close aria-label="${escapeHtml(t('Close'))}">${icon('x')}</button></div>
            <div class="k-month-day-body"></div></div>`;
        document.body.appendChild(el);
        return el;
    }

    const sameLift = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
    const num = (value) => new Intl.NumberFormat(lang(), { maximumFractionDigits: 2 }).format(value);

    // 80 kg × 5, or 12 reps for a set without a weight.
    function setText(weight, reps, withUnit) {
        if (weight == null || weight === '') return fill('{n} reps', { n: reps ?? 0 });
        return `${num(Number(weight))}${withUnit ? ' kg' : ''} × ${reps ?? 0}`;
    }

    function dayHtml(rows, key, records) {
        if (!rows.length) return `<p class="k-month-day-sub">${escapeHtml(t('Ticked off as done. No sets were logged that day.'))}</p>`;
        const groups = [];
        rows.forEach((row) => {
            let group = groups.find((g) => sameLift(g.name, row.exercise));
            if (!group) groups.push(group = { name: row.exercise, sets: [] });
            group.sets.push(row);
        });
        const wins = (records || []).filter((r) => r && r.achieved_on === key);
        const winFor = (name) => wins.find((r) => sameLift(r.exercise, name));
        const firstWin = groups.map((g) => winFor(g.name)).find(Boolean);
        const sub = [fill(groups.length === 1 ? '1 exercise' : '{n} exercises', { n: groups.length }),
            fill(rows.length === 1 ? '1 set' : '{n} sets', { n: rows.length }), t('weights in kg')].join(' · ');
        const callout = firstWin ? `<p class="k-month-day-rec">${icon('trophy')}<span>${fillHtml('Your heaviest {exercise} yet: {set}.', {
            exercise: `<span data-no-translate>${escapeHtml(firstWin.exercise)}</span>`,
            set: `<span data-no-translate>${escapeHtml(setText(firstWin.weight_kg, firstWin.reps, true))}</span>`
        })}</span></p>` : '';
        const blocks = groups.map((group) => {
            const win = winFor(group.name);
            let marked = false;
            const chips = group.sets.map((s) => {
                const isWin = win && !marked && s.weight_kg != null && Number(s.weight_kg) === Number(win.weight_kg) && Number(s.reps) === Number(win.reps);
                if (isWin) marked = true;
                return `<span${isWin ? ' class="is-rec"' : ''}>${escapeHtml(setText(s.weight_kg, s.reps, false))}</span>`;
            }).join('');
            const n = group.sets.length;
            return `<div class="k-month-ex"><div class="k-month-ex-h"><b><span data-no-translate>${escapeHtml(group.name)}</span>${win ? `<span class="k-tag">${escapeHtml(t('Record'))}</span>` : ''}</b><span>${escapeHtml(fill(n === 1 ? '1 set' : '{n} sets', { n }))}</span></div>
                <div class="k-month-sets" data-no-translate>${chips}</div></div>`;
        }).join('');
        return `<p class="k-month-day-sub">${escapeHtml(sub)}</p>${callout}${blocks}`;
    }

    async function openDay(key, state) {
        const sheet = ensureSheet();
        const body = sheet.querySelector('.k-month-day-body');
        sheetAsked = key;
        sheet.querySelector('h2').textContent = `${parseDay(key).toLocaleDateString(lang(), { weekday: 'long' })} ${dayMonth(parseDay(key))}`;
        body.innerHTML = `<p class="k-month-day-sub">${escapeHtml(t('Loading'))}</p>`;
        if (window.HavocUI) window.HavocUI.openSheet(SHEET_ID);
        const db = window.broteinSupabase;
        let answer = { data: null, error: { message: 'No database' } };
        try {
            if (db && state.userId) {
                answer = await db.from('set_logs').select('exercise, set_number, weight_kg, reps, created_at')
                    .eq('user_id', state.userId).eq('log_date', key).order('created_at');
            }
        } catch (error) {
            answer = { data: null, error };
        }
        if (sheetAsked !== key) return;      // another day was opened while this one loaded
        if (answer.error) console.warn('Could not load the day:', answer.error.message);
        body.innerHTML = answer.error
            ? `<p class="k-month-day-sub is-bad">${escapeHtml(t('Couldn’t load that day. Try again.'))}</p>`
            : dayHtml(answer.data || [], key, state.records);
    }

    // ---- the month ----------------------------------------------------------------
    function bounds(state) {
        const now = state.today;
        let min = new Date(now.getFullYear() - 1, 0, 1);
        const joined = state.joined ? midnight(state.joined) : null;
        if (joined && !Number.isNaN(joined.getTime()) && joined > min) min = new Date(joined.getFullYear(), joined.getMonth(), 1);
        return { min, max: new Date(now.getFullYear(), now.getMonth() + 1, 1) };
    }

    function subLine(trained, saved) {
        if (saved) return fill('{n} trained, {m} saved', { n: trained, m: saved });
        return fill('{n} trained', { n: trained });
    }

    function cellHtml(date, state, words, inMonth) {
        const key = dayKey(date);
        const n = `<b aria-hidden="true">${date.getDate()}</b>`;
        if (!inMonth) return `<span class="k-month-d is-out" aria-hidden="true">${n}</span>`;
        const classes = ['k-month-d'];
        const said = [];
        const todayKey = dayKey(state.today);
        if (state.done.has(key)) { classes.push('is-on'); said.push(words.done); }
        else if (state.saved.has(key)) { classes.push('is-saved'); said.push(words.saved); }
        if (key > todayKey) {
            classes.push('is-future');
            if (state.planned(key) === 'plan') { classes.push('is-plan'); said.push(words.plan); }
        }
        if (key === todayKey) { classes.push('is-today'); said.unshift(words.today); }
        const label = escapeHtml([`${date.toLocaleDateString(lang(), { weekday: 'long' })} ${dayMonth(date)}`].concat(said).join(', '));
        return state.done.has(key)
            ? `<button type="button" class="${classes.join(' ')}" data-day="${key}" aria-label="${label}" aria-haspopup="dialog">${n}</button>`
            : `<span class="${classes.join(' ')}" role="img" aria-label="${label}">${n}</span>`;
    }

    function draw(el, state) {
        const first = state.month;
        const { min, max } = bounds(state);
        const prev = new Date(first.getFullYear(), first.getMonth() - 1, 1);
        const next = new Date(first.getFullYear(), first.getMonth() + 1, 1);
        const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
        const words = { done: t('trained'), saved: t('Saved'), plan: t('planned'), today: t('today') };
        const letters = [];
        for (let i = 0; i < WEEK; i++) letters.push(new Date(2026, 0, 5 + i).toLocaleDateString(lang(), { weekday: 'narrow' }));   // 5/1/2026 is a Monday

        const cells = [];
        const lead = weekdayIndex(first);
        for (let i = lead; i > 0; i--) cells.push(cellHtml(new Date(first.getFullYear(), first.getMonth(), 1 - i), state, words, false));
        for (let d = 1; d <= last.getDate(); d++) cells.push(cellHtml(new Date(first.getFullYear(), first.getMonth(), d), state, words, true));
        const tail = (WEEK - (cells.length % WEEK)) % WEEK;
        for (let i = 1; i <= tail; i++) cells.push(cellHtml(new Date(first.getFullYear(), first.getMonth() + 1, i), state, words, false));

        const from = dayKey(first);
        const to = dayKey(last);
        let trained = 0;
        let saved = 0;
        state.done.forEach((key) => { if (key >= from && key <= to) trained += 1; });
        state.saved.forEach((key) => { if (key >= from && key <= to && !state.done.has(key)) saved += 1; });
        const monthName = first.toLocaleDateString(lang(), { month: 'long' });
        const legend = [`<span><i class="is-on"></i>${escapeHtml(t('Trained'))}</span>`];
        if (saved) legend.push(`<span><i class="is-saved"></i>${escapeHtml(t('Saved'))}</span>`);
        legend.push(`<span><i class="is-today"></i>${escapeHtml(t('Today'))}</span>`);

        el.setAttribute('aria-label', monthTitle(first));
        el.innerHTML = `<div class="k-month-head">
                <div><h3 class="k-month-title" data-no-translate>${escapeHtml(monthName)}</h3><p class="k-month-sub" data-no-translate>${escapeHtml(subLine(trained, saved))}</p></div>
                <div class="k-month-nav">
                    <button type="button" class="icon-btn" data-month-go="${dayKey(prev)}" aria-label="${escapeHtml(monthTitle(prev))}"${prev < min ? ' disabled' : ''}>${icon('caretLeft')}</button>
                    <button type="button" class="icon-btn" data-month-go="${dayKey(next)}" aria-label="${escapeHtml(monthTitle(next))}"${next > max ? ' disabled' : ''}>${icon('caretRight')}</button>
                </div>
            </div>
            <div class="k-month" data-no-translate>${letters.map((l) => `<span class="k-month-h" aria-hidden="true">${escapeHtml(l)}</span>`).join('')}${cells.join('')}</div>
            <div class="k-month-legend" aria-hidden="true">${legend.join('')}</div>`;
    }

    function stateFrom(opts, keep) {
        const today = midnight(opts.today);
        const history = opts.history || [];
        return {
            today,
            done: doneDays(opts.logs),
            saved: new Set(history.filter((h) => h && SAVED.includes(h.s)).map((h) => h.d)),
            planned: planner(opts),
            records: opts.records || null,
            userId: opts.userId || null,
            joined: opts.joined || null,
            month: keep || new Date(today.getFullYear(), today.getMonth(), 1)
        };
    }

    function mount(el, opts = {}) {
        if (!el) return null;
        let options = opts;
        let state = stateFrom(options);
        draw(el, state);
        el.addEventListener('click', (event) => {
            const target = event.target.closest('button');
            if (!target || target.disabled || !el.contains(target)) return;
            if (target.dataset.monthGo) {
                const back = target === target.parentElement.firstElementChild;
                state.month = parseDay(target.dataset.monthGo);
                draw(el, state);
                // The arrows are drawn again: the focus goes to the new one.
                const again = el.querySelector(`.k-month-nav .icon-btn:${back ? 'first-child' : 'last-child'}`);
                if (again && !again.disabled) again.focus();
            } else if (target.dataset.day) {
                openDay(target.dataset.day, state);
            }
        });
        // A new language: drawn again once i18n.js has switched (it is deferred).
        document.addEventListener('languagechange', () => setTimeout(() => draw(el, state)));
        return {
            update(next) {
                options = Object.assign({}, options, next || {});
                state = stateFrom(options, state.month);
                draw(el, state);
            },
            show(monthKey) {
                if (!/^\d{4}-\d{2}/.test(String(monthKey || ''))) return;
                state.month = parseDay(String(monthKey).slice(0, 7) + '-01');
                draw(el, state);
            }
        };
    }

    window.BroteinMonth = Object.freeze({ mount, yearCounts, planner });
})();
