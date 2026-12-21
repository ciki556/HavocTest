// The streak. streak_for() on the server does all the counting from the logs;
// this only asks for the result and draws it. Load after supabase-client.js.
//
//   render()       the number and eight weeks of days (profiles)
//   renderChain()  the number and the last ten days as a chain (Home and the
//                  finish card of a workout); on Home the card opens a sheet
//                  with what each mark means and the ten days in words
//   badge()        the flame beside someone's name: any element carrying
//                  data-tier="<username>" is filled in with that person's
//                  flame, the way avatars.js fills in faces
//   cardHtml(s, {planned})  the orange streak card (gray until today is
//                  done, then lit), with this week (Monday to Sunday) as a
//                  chain: rest days a dash, days to come from the plan (an
//                  empty ring for a workout, a faint dash for rest), a
//                  perfect week banded over all seven. The markup is
//                  the one js/motion/streak-fire.js documents, so
//                  StreakFire.play / lit run on it unchanged. planned(dayKey)
//                  -> 'plan' | 'rest' | '' (BroteinMonth.planner) lets this
//                  week turn perfect as soon as its last planned workout is
//                  done; without it a week is judged on its finished days only
//   perfectWeeks(history, {planned})  Monday -> {now, ifToday} for every
//                  week the last ten days and this week touch
//
// The flame has five stages and a different picture for each (streak-*.png
// in the site root), so how long someone has kept going shows wherever their
// name does. Admins wear the black crown always, streak or not.
(function () {
    const db = window.broteinSupabase;

    // The five stages, highest first. `level` picks the size in brotein.css
    // (.flame.t1 to .t5), `img` the picture.
    const PICS = 'v=2';
    const TIERS = [
        { from: 365, level: 5, name: 'Eternal', img: '/photos/streak-eternal.png' },
        { from: 100, level: 4, name: 'Inferno', img: '/photos/streak-inferno.png' },
        { from: 30, level: 3, name: 'Blaze', img: '/photos/streak-blaze.png' },
        { from: 7, level: 2, name: 'Flame', img: '/photos/streak-flame.png' },
        { from: 1, level: 1, name: 'Ember', img: '/photos/streak-ember.png' },
        { from: 0, level: 0, name: 'No streak yet', img: '/photos/streak-ember.png' }
    ];
    const ADMIN = { level: 'admin', name: 'Admin', img: '/photos/streak-admin.png' };
    const pic = (stage) => `<img src="${stage.img}?${PICS}" alt="" decoding="async">`;

    const STATE_LABEL = {
        done: 'Session done',
        rest: 'Rest day',
        missed: 'Missed',
        shield: 'Saved by a streak saver',
        holiday: 'Saved week',
        pending: 'Today, still open',
        none: ''
    };

    function dayKey(date) {
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    }

    function parseDay(key) {
        return new Date(key + 'T00:00:00');
    }

    function tier(current) {
        return TIERS.find((t) => current >= t.from) || TIERS[TIERS.length - 1];
    }

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    // Text this script composes is translated through i18n.js (keyed by the
    // English). Text with numbers in it is translated as a whole (i18n.js
    // matches whole strings, so "Best 12 days" is built from "Best {n} days").
    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);

    function fill(template, values) {
        const text = window.BroteinI18n ? window.BroteinI18n.t(template) : template;
        return text.replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
    }

    // The language the page is shown in, for the weekday names.
    function language() {
        return window.BroteinI18n ? window.BroteinI18n.getLanguage() : undefined;
    }

    // Your own streak, worked out for your local date.
    async function mine() {
        if (!db) return null;
        // The local date, and how far this clock is ahead of UTC, so the
        // server knows what "today" means for you when you are not there.
        const { data, error } = await db.rpc('my_streak', {
            p_today: dayKey(new Date()),
            p_utc_offset: -new Date().getTimezoneOffset()
        });
        if (error) {
            console.warn('Could not load the streak:', error.message);
            return null;
        }
        return data || null;
    }

    // Monday seven weeks before the last day in the history, so the grid is
    // eight full columns of Monday-to-Sunday with the newest week on the right.
    function gridHtml(history) {
        const byDay = Object.create(null);
        (history || []).forEach((entry) => { byDay[entry.d] = entry.s; });
        const last = history && history.length ? parseDay(history[history.length - 1].d) : new Date();
        const monday = new Date(last);
        monday.setDate(last.getDate() - ((last.getDay() + 6) % 7) - 49);

        const cells = [];
        for (let week = 0; week < 8; week++) {
            for (let day = 0; day < 7; day++) {
                const date = new Date(monday);
                date.setDate(monday.getDate() + week * 7 + day);
                const key = dayKey(date);
                const state = date > last ? 'future' : (byDay[key] || 'none');
                const label = STATE_LABEL[state];
                const title = label ? `${date.toLocaleDateString(language(), { weekday: 'short' })} ${dayMonth(date)}: ${t(label)}` : '';
                cells.push(`<i class="${state}"${title ? ` title="${escapeHtml(title)}"` : ''}></i>`);
            }
        }
        const holiday = (history || []).some((entry) => entry.s === 'holiday');
        return `<div class="streak-grid" role="img" aria-label="The last eight weeks, a column a week">${cells.join('')}</div>
            <ul class="streak-key" aria-hidden="true">
                <li><i></i>Trained</li><li><i class="rest"></i>Rest day</li><li><i class="shield"></i>Saved</li><li><i class="missed"></i>Missed</li>${holiday ? '<li><i class="holiday"></i>Saved week</li>' : ''}
            </ul>`;
    }

    function holidayEnd(s) {
        if (!s.holiday || !s.holiday.to) return '';
        return dayMonth(parseDay(s.holiday.to));
    }

    // Dates read day/month everywhere: 27/10.
    function dayMonth(date) {
        return String(date.getDate()).padStart(2, '0') + '/' + String(date.getMonth() + 1).padStart(2, '0');
    }

    // One line under the number: your best, and how far the next milestone is.
    function noteText(s) {
        const current = Number(s.current) || 0;
        const best = Number(s.best) || 0;
        const parts = [];
        if (best > current) parts.push(fill('Best {n}', { n: best }));
        if (s.next_milestone) {
            const left = s.next_milestone - current;
            parts.push(current
                ? fill(left === 1 ? '1 day to {m}' : '{n} days to {m}', { n: left, m: s.next_milestone })
                : fill('First stop: {m} days', { m: s.next_milestone }));
        }
        return parts.join(' · ');
    }

    // What to do about today, if anything.
    function riskText(s) {
        // Sessions are ticked off against a plan, so without one there is
        // nothing to train "today" yet.
        // A saved week (or a holiday booked before 10/11/2026) covers the
        // streak and the rank's skipped days alike.
        if (s.today === 'holiday') {
            return holidayEnd(s) ? fill('Saved week until {date}. Your streak and rank wait for you.', { date: holidayEnd(s) })
                : t('Saved week. Your streak and rank wait for you.');
        }
        if (!s.has_plan) return 'Build a workout plan to start a streak.';
        if (s.today === 'pending' && s.at_risk) return fill('Train today to keep your {n}-day streak.', { n: s.current });
        if (s.today === 'pending') return 'Train today to start a streak.';
        if (s.today === 'done') return 'Today is in the bag.';
        return '';
    }

    // Draws the module into `el`. opts.compact is just the number and the
    // flame; opts.quiet leaves out the "train today" line (someone else's
    // profile); opts.heading sets the small label under the number.
    function render(el, s, opts = {}) {
        if (!el) return;
        if (!s) {
            // The server could not say (most likely the database update has
            // not been run yet). The small slot just stays empty.
            el.innerHTML = opts.compact ? '' : '<p class="sub">Your streak is not available right now.</p>';
            return;
        }
        const current = Number(s.current) || 0;
        const stage = tier(current);
        const risk = opts.quiet ? '' : riskText(s);
        const classes = ['streak'];
        if (current > 0) classes.push('is-lit');
        if (s.at_risk && !opts.quiet) classes.push('is-risk');
        if (opts.compact) classes.push('is-compact');

        el.innerHTML = `
            <div class="${classes.join(' ')}">
                <div class="streak-top">
                    <span class="streak-flame" aria-hidden="true">${pic(stage)}</span>
                    <div class="streak-count">
                        <b>${current}</b>
                        <span>${opts.heading || 'day streak'}</span>
                    </div>
                </div>
                ${opts.compact ? '' : `<p class="streak-tier">${escapeHtml(stage.name)}${noteText(s) ? ' · ' + escapeHtml(noteText(s)) : ''}</p>`}
                ${opts.compact ? '' : gridHtml(s.history)}
                ${!opts.compact && risk ? `<p class="streak-risk">${escapeHtml(risk)}</p>` : ''}
            </div>`;
    }

    // ---- the chain: Home's version and the finish card's --------------------
    // The last ten days as links on one thread: a full circle with a small
    // flame for a session, a small dot for a rest day (the colour of the rest
    // squares on the profile grid), a shield where a saver covered a miss, an
    // island for a holiday, and a dashed ring for today while it is open. The
    // thread runs through every day that kept the streak going, so an
    // unbroken streak looks unbroken; a missed day is a red struck-through
    // link that cuts it. A weekday letter sits under each link.
    const CHAIN_DAYS = 10;
    // The days that keep a streak going: the thread runs through these.
    const KEPT = ['done', 'rest', 'shield', 'holiday', 'pending'];

    // Each kind of day in words, for the sheet and for screen readers. A rest
    // day only shows while a streak is running, so it always counts; 'none'
    // is a day with no streak running (before it started, or after a miss).
    const DAY_WORDS = {
        done: 'Trained',
        rest: 'Rest day, counts',
        missed: 'Missed, no saver, the streak ended',
        shield: 'Missed, a saver covered it',
        holiday: 'Saved week, the streak waits',
        pending: 'Still to do',
        none: 'No streak running'
    };

    // What the marks mean, in the sheet. Saved weeks and days with no streak
    // only join it when one of them is in the ten days.
    const LEGEND = [['done', 'Trained'], ['rest', 'Rest day'], ['shield', 'Saver used'], ['missed', 'Missed'], ['pending', 'Today']];
    const LEGEND_SOMETIMES = [['holiday', 'Saved week'], ['none', 'No streak']];

    // One link. The same marks are used in the chain, the legend and the list.
    // The sheet passes kit = true: the HAVOC kit marks the week card uses
    // (a tick, an x, a shield) in place of the old Phosphor ones.
    const KIT_MARK = { done: 'check', missed: 'x', shield: 'shield' };
    function linkHtml(state, kit = false) {
        if (kit && KIT_MARK[state] && window.FL_ICON) return `<i class="chain-mark ${state}">${icon(KIT_MARK[state])}</i>`;
        const inner = state === 'done' ? '<span class="chain-flame ph ph-flame" aria-hidden="true"></span>'
            : state === 'shield' ? '<span class="ph ph-shield-check" aria-hidden="true"></span>'
            : state === 'holiday' ? '<span class="ph ph-island" aria-hidden="true"></span>'
            : '';
        return `<i class="chain-mark ${state}">${inner}</i>`;
    }

    // The last ten days, oldest first (the last one is today), and the state
    // of the day before them, which says whether the thread runs in from
    // further back.
    // Each day's state as the chain draws it. The server marks every holiday
    // day 'holiday', streak or not. A holiday only keeps a streak that was
    // running when it began, so one taken after a miss (or before the first
    // session) is a day with no streak running and gets no thread. A holiday
    // the history starts in is given the benefit of the doubt.
    function chainByDay(history) {
        const byDay = Object.create(null);
        let running = true;
        (history || []).forEach((entry) => {
            if (!entry || !entry.d) return;
            if (entry.s !== 'holiday') running = KEPT.includes(entry.s);
            byDay[entry.d] = entry.s === 'holiday' && !running ? 'none' : entry.s;
        });
        return byDay;
    }
    const knownState = (state) => (Object.prototype.hasOwnProperty.call(DAY_WORDS, state) ? state : 'none');

    function lastDays(history) {
        const byDay = chainByDay(history);
        const last = history && history.length ? parseDay(history[history.length - 1].d) : new Date();
        const days = [];
        for (let back = CHAIN_DAYS; back >= 0; back--) {
            const date = new Date(last);
            date.setDate(last.getDate() - back);
            days.push({ date, state: knownState(byDay[dayKey(date)]) });
        }
        const before = days.shift();
        return { before: before.state, days };
    }

    function chainHtml(history) {
        const { before, days } = lastDays(history);
        const lang = language();
        const links = days.map((day, i) => {
            const today = i === days.length - 1;
            const kept = KEPT.includes(day.state);
            const classes = ['chain-day', `is-${day.state}`];
            // tie-l and tie-r draw the thread to the neighbours; tie-in runs it
            // in from the edge when the streak goes back further than ten days.
            if (kept && KEPT.includes(i ? days[i - 1].state : before)) classes.push(i ? 'tie-l' : 'tie-l tie-in');
            if (kept && !today && KEPT.includes(days[i + 1].state)) classes.push('tie-r');
            if (today) classes.push('is-today');
            const letter = today
                ? '<span class="chain-dl" aria-hidden="true">Today</span>'
                : `<span class="chain-dl" aria-hidden="true" data-no-translate>${escapeHtml(day.date.toLocaleDateString(lang, { weekday: 'narrow' }))}</span>`;
            const when = today
                ? '<span>Today</span>'
                : `<span data-no-translate>${escapeHtml(`${day.date.toLocaleDateString(lang, { weekday: 'long' })} ${dayMonth(day.date)}`)}</span>`;
            return `<li class="${classes.join(' ')}"><span class="chain-slot" aria-hidden="true">${linkHtml(day.state)}</span>${letter}<span class="hide">${when}: <span>${DAY_WORDS[day.state]}</span></span></li>`;
        });
        // A long word for "Today" (French) takes the place of the letter before it.
        const today = window.BroteinI18n ? window.BroteinI18n.t('Today') : 'Today';
        return `<ol class="chain-days${today.length > 6 ? ' is-long-today' : ''}" aria-label="The last 10 days">${links.join('')}</ol>`;
    }

    // On Home: a saver that covered a miss this past week, said once so it
    // is not a surprise. Within a week the weekday name says which day.
    function savedHtml(history) {
        const saved = lastDays(history).days.slice(-7).reverse().find((day) => day.state === 'shield');
        if (!saved) return '';
        const day = saved.date.toLocaleDateString(language(), { weekday: 'long' });
        return `<p class="tasks-risk streak-saved"><span class="ph ph-shield-check" aria-hidden="true"></span>${escapeHtml(fill('A saver covered {day}’s miss.', { day }))}</p>`;
    }

    // The flame, the number and the chain. opts.sheet (Home)
    // makes the whole card a button that opens the sheet, with a chevron and
    // the line about a saver; the today card below already says what today
    // asks for.
    function renderChain(el, s, opts = {}) {
        if (!el) return;
        if (!s) {
            el.innerHTML = '<p class="sub">Your streak is not available right now.</p>';
            return;
        }
        const current = Number(s.current) || 0;
        // Nothing to chain yet: one line, no row of empty links. It names no
        // day number, since the training card under it numbers the plan's
        // days. Someone who has never trained gets their first session.
        if (!current) {
            const first = !(Number(s.best) > 0);
            const line = s.today === 'pending'
                ? (first ? 'Your first session is today.' : 'Today’s session starts a new streak.')
                : (first ? 'Your first session starts your streak.' : 'Your next session starts a new streak.');
            el.innerHTML = `<p class="streak-zero">${pic(TIERS[TIERS.length - 1])}${line}</p>`;
            return;
        }
        const stage = tier(current);
        el.innerHTML = `
            <div class="streak streak-chain is-lit">
                <div class="streak-top">
                    <span class="streak-flame" aria-hidden="true">${pic(stage)}</span>
                    <div class="streak-count">
                        <b>${current}</b>
                        <span>day streak</span>
                    </div>
                    ${opts.sheet ? '<i class="ph ph-caret-right streak-go" aria-hidden="true"></i>' : ''}
                </div>
                ${chainHtml(s.history)}
            </div>
            ${opts.sheet ? savedHtml(s.history) : ''}
            ${opts.sheet ? '<button type="button" class="streak-open" aria-haspopup="dialog" aria-label="Your streak: what each day means"></button>' : ''}`;
        if (opts.sheet) el.querySelector('.streak-open').addEventListener('click', (event) => openSheet(s, event.currentTarget));
    }

    // ---- the film strip: Home's streak reel (HAVOC) --------------------------
    // The same ten days as the chain, as frames of film: a flame on a trained
    // day, "Rest" on a rest day, a shield where a saver or a saved week kept
    // it, an x on a miss, a dot with no streak running, and today marked
    // "Now" (a play mark while it is still open). Classes are the ones the
    // streak-ignite motion reads (.filmstrip > .film-frames > .film-frame).
    const FILM_STATE = { done: 'trained', rest: 'rest', shield: 'saved', holiday: 'saved', missed: 'missed', pending: 'todo', none: 'empty' };
    function filmIcon(name, cls) {
        return window.FL_ICON ? window.FL_ICON(name, cls) : '';
    }
    function filmHtml(history) {
        const { days } = lastDays(history);
        const lang = language();
        const frames = days.map((day, i) => {
            const today = i === days.length - 1;
            const state = FILM_STATE[day.state] || 'empty';
            const inner = state === 'trained' ? filmIcon('flame')
                : state === 'rest' ? `<span class="rest-tag">${escapeHtml(t('Rest'))}</span>`
                : state === 'saved' ? filmIcon('shield')
                : state === 'missed' ? filmIcon('x')
                : state === 'todo' ? `<span class="now">${filmIcon('play', 'ic-sm')}</span>`
                : '<span class="dot" aria-hidden="true"></span>';
            const top = today ? escapeHtml(t('Now')) : escapeHtml(day.date.toLocaleDateString(lang, { weekday: 'narrow' }));
            const when = today ? t('Today') : `${day.date.toLocaleDateString(lang, { weekday: 'long' })} ${dayMonth(day.date)}`;
            return `<li class="film-frame is-${state}${today ? ' is-now' : ''}"><small aria-hidden="true" data-no-translate>${top}</small>${inner}`
                + `<i class="num" aria-hidden="true">${day.date.getDate()}</i><span class="hide" data-no-translate>${escapeHtml(`${when}: ${t(DAY_WORDS[day.state])}`)}</span></li>`;
        }).join('');
        return `<div class="filmstrip"><ol class="film-frames" aria-label="${escapeHtml(t('The last 10 days'))}">${frames}</ol></div>`;
    }

    // ---- the orange card (cardHtml) ------------------------------------------
    // Gray until today's workout is done, lit (orange) once it is; a saved
    // week is gray with "Saved week". The chain is this week only, Monday to
    // Sunday (Andrija's answer 8), three rows: the weekday letter, a circle,
    // the date. Days gone: a tick for a workout, a dash for a rest day, a
    // shield where a saver or a saved week kept it, an x on a miss; today a
    // ring while it is open; days to come from the plan: an empty ring for a
    // planned workout, a faint dash for a rest day. A perfect week (every
    // planned workout of the week done, no saver and no saved week) puts a
    // band behind the whole chain with a "Perfect week" tab, and its dashes
    // turn orange; it lights as soon as the last planned workout is done.
    // The streak number counts on past the week; only the chain starts again
    // each Monday.
    const WEEK_DAYS = 7;
    const SPOILS = ['shield', 'missed', 'holiday', 'pending'];   // a past day like this spoils its week

    function icon(name) {
        return window.FL_ICON ? window.FL_ICON(name) : '';
    }

    function shiftKey(key, days) {
        const date = parseDay(key);
        date.setDate(date.getDate() + days);
        return dayKey(date);
    }

    function mondayOf(key) {
        const date = parseDay(key);
        return shiftKey(key, -((date.getDay() + 6) % 7));
    }

    // The days of one week and whether it is perfect: now (as the days stand)
    // and ifToday (once today's workout is done). Past days are read from the
    // streak (with the server's own "was it planned" flag, p, when the SQL
    // sends it: the layout in force on that day); days still to come from the
    // plan, so without one (planned missing) the week has to be over first.
    // A week with no planned workout is never perfect: nothing to complete.
    function judgeWeek(monday, byDay, todayKey, planned, owedByDay = {}) {
        let now = true;
        let ifToday = true;
        let done = 0;
        let doneIfToday = 0;
        let plannedDays = 0;
        for (let i = 0; i < WEEK_DAYS; i++) {
            const key = shiftKey(monday, i);
            const state = byDay[key];
            const plan = planned ? planned(key) : '';
            const owed = key < todayKey && typeof owedByDay[key] === 'boolean' ? owedByDay[key] : null;
            if (owed === null ? plan === 'plan' : owed) plannedDays += 1;
            if (key > todayKey) {
                if (plan !== 'rest') { now = false; ifToday = false; }
            } else if (key === todayKey && state === 'pending') {
                now = false;
                doneIfToday += 1;
            } else if (state === 'done') {
                done += 1;
                doneIfToday += 1;
            } else if (state === 'rest') {
                // a rest day keeps the week as it is
            } else if (state === 'none' && owed !== null) {
                // No streak running: fine only if the layout of that day did not ask for it.
                if (owed) { now = false; ifToday = false; }
            } else if (SPOILS.includes(state) || !planned || plan !== 'rest') {
                // A miss, a saver, a saved week; or a day with no streak running
                // that the plan asked for (or that no plan can vouch for).
                now = false;
                ifToday = false;
            }
        }
        const hasWork = !planned || plannedDays > 0;
        return { now: now && done > 0 && hasWork, ifToday: ifToday && doneIfToday > 0 && hasWork };
    }

    function byDayOf(history) {
        const byDay = Object.create(null);
        (history || []).forEach((entry) => { if (entry && entry.d) byDay[entry.d] = entry.s; });
        return byDay;
    }

    // The server's "the layout of that day asked for a workout" flag, where
    // it sends one (orange-migration.sql onwards).
    function owedByDayOf(history) {
        const owed = Object.create(null);
        (history || []).forEach((entry) => { if (entry && entry.d && typeof entry.p === 'boolean') owed[entry.d] = entry.p; });
        return owed;
    }

    function todayKeyOf(history) {
        return history && history.length ? history[history.length - 1].d : dayKey(new Date());
    }

    function perfectWeeks(history, opts = {}) {
        const byDay = byDayOf(history);
        const todayKey = todayKeyOf(history);
        const owedByDay = owedByDayOf(history);
        const planned = typeof opts.planned === 'function' ? opts.planned : null;
        const weeks = {};
        lastDays(history).days.concat(weekDays(history, null)).forEach((day) => {
            const monday = mondayOf(dayKey(day.date));
            if (!weeks[monday]) weeks[monday] = judgeWeek(monday, byDay, todayKey, planned, owedByDay);
        });
        return weeks;
    }

    // This week, Monday to Sunday: { date, key, state, today, plan }. A day
    // still to come has state 'future' and plan 'plan' | 'rest' | '' (no plan
    // known).
    function weekDays(history, planned) {
        const byDay = chainByDay(history);
        const todayKey = todayKeyOf(history);
        const monday = mondayOf(todayKey);
        const days = [];
        for (let i = 0; i < WEEK_DAYS; i++) {
            const key = shiftKey(monday, i);
            const future = key > todayKey;
            days.push({
                date: parseDay(key), key, today: key === todayKey,
                state: future ? 'future' : knownState(byDay[key]),
                plan: future && planned ? planned(key) : ''
            });
        }
        return days;
    }

    const TODAY_RING = '<svg class="ring" viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="22 100"/></svg>';

    // One column of the chain: the weekday letter, the circle, the date.
    // The letter is a .c-d too, so streak-fire lights it with the dates.
    function columnHtml(day, lit, band) {
        const pw = band ? ' data-pw' + (band === 'now' ? ' data-pw-now' : '') : '';
        const on = lit ? ' sf-on' : '';
        const bandOn = band === 'now' ? ' pw-on' : '';
        const isToday = day.today;
        let cls = 'c';
        let inner = '';
        let attrs = '';
        if (isToday && (day.state === 'pending' || day.state === 'done')) {
            // streak-fire's today: a ring while open, a tick once done.
            cls += ' today sf-today' + (day.state === 'done' ? ' done' : '');
            inner = day.state === 'done' ? icon('check') : TODAY_RING;
            attrs = ` data-sf-today data-sf-ring="${escapeHtml(TODAY_RING)}"`;
        } else if (day.state === 'future') {
            cls += day.plan === 'plan' ? ' plan' : day.plan === 'rest' ? ' rest future' : ' future';
        } else if (day.state === 'done') {
            cls += ' done'; inner = icon('check');
        } else if (day.state === 'rest') {
            cls += ' rest';
        } else if (day.state === 'shield' || day.state === 'holiday') {
            cls += ' saved' + (day.state === 'holiday' ? ' is-holiday' : ''); inner = icon('shield');
        } else if (day.state === 'missed') {
            cls += ' missed'; inner = icon('x');
        } else {
            cls += ' none';
        }
        if (isToday) cls += ' is-today';
        const letter = day.date.toLocaleDateString(language(), { weekday: 'narrow' });
        const todayCls = isToday ? ' today' : '';
        return {
            letter: `<span class="c-d c-w${todayCls}${on}${bandOn}"${pw} data-no-translate>${escapeHtml(letter)}</span>`,
            circle: `<span class="${cls}${on}${bandOn}"${attrs}${pw}>${inner}</span>`,
            label: `<span class="c-d${todayCls}${on}${bandOn}"${pw} data-no-translate>${day.date.getDate()}</span>`
        };
    }

    // The band behind the whole chain (all 7 columns, all 3 rows) and its tab.
    function bandHtml(now) {
        const on = now ? ' pw-on' : '';
        const mark = now ? ' data-pw-now' : '';
        return `<span class="pw-band${on}" data-sf-perfect${mark} aria-hidden="true"></span>`
            + `<span class="pw-tag${on}" data-sf-perfect${mark} aria-hidden="true">${icon('star')}${escapeHtml(t('Perfect week'))}</span>`;
    }

    // The chain in words: what each day of this week was or will be.
    function chainLabel(days, asLit, perfect) {
        const lang = language();
        const said = days.map((day) => {
            const name = day.date.toLocaleDateString(lang, { weekday: 'long' });
            let what;
            if (day.today) {
                what = asLit || day.state === 'done' ? t('Today: trained')
                    : day.state === 'pending' ? t('Today: not trained yet')
                    : day.state === 'rest' ? t('Today: rest day')
                    : day.state === 'holiday' ? t('Today: saved week') : t('Today');
                return what;
            }
            what = day.state === 'future'
                ? (day.plan === 'plan' ? t('workout planned') : day.plan === 'rest' ? t('rest day') : '')
                : t(DAY_WORDS[day.state] || '');
            return what ? `${name}: ${what}` : name;
        });
        return [t('This week'), ...said, perfect ? t('A perfect week') : ''].filter(Boolean).join('. ');
    }

    function cardHtml(s, opts = {}) {
        if (!s) return `<p class="sub">${escapeHtml(t('Your streak is not available right now.'))}</p>`;
        const current = Math.max(0, Number(s.current) || 0);
        const best = Math.max(current, Number(s.best) || 0);
        const lit = s.today === 'done';
        const history = s.history || [];
        const planned = typeof opts.planned === 'function' ? opts.planned : null;
        const days = weekDays(history, planned);
        const todayKey = todayKeyOf(history);
        const week = s.has_plan
            ? judgeWeek(mondayOf(todayKey), byDayOf(history), todayKey, planned, owedByDayOf(history))
            : { now: false, ifToday: false };
        // The card's switch for streak-fire: this week turns perfect with
        // today's workout (or already is).
        const weekPerfect = Boolean(s.has_plan) && (s.today === 'pending' || s.today === 'done') && week.ifToday;
        const band = week.now ? 'now' : weekPerfect ? 'later' : '';

        const parts = days.map((day) => columnHtml(day, lit, band));
        const flame = icon('flame').replace('<svg', '<svg data-streak-flame');
        const gray = s.today === 'holiday' ? t('Saved week')
            : !s.has_plan ? t('Build a workout plan to start a streak.')
            : s.today === 'rest' ? t('Rest day, it counts')
            : current ? t('Train to keep it') : t('Train today to start a streak.');
        const litText = fill('Best {n} days', { n: best });
        const ariaGray = chainLabel(days, false, week.now);
        const ariaLit = chainLabel(days, true, week.now || weekPerfect);
        const on = lit ? ' sf-on' : '';
        const unit = t(current === 1 ? 'day' : 'days');
        return `<div class="sf-card ${lit ? 'is-lit' : 'is-gray'}"${weekPerfect ? ' data-sf-week-perfect' : ''} data-streak-card>
            <div class="streak-top">
                <span class="streak-flame${on}" aria-hidden="true">${flame}</span>
                <div class="streak-text">
                    <div class="streak-num${on}"><span data-streak-num>${current}</span><small>${escapeHtml(unit)}</small></div>
                    <div class="streak-sub${on}" data-sf-sub data-gray="${escapeHtml(gray)}" data-lit="${escapeHtml(litText)}">${escapeHtml(lit ? litText : gray)}</div>
                </div>
            </div>
            <div class="chain is-week" role="img" aria-label="${escapeHtml(lit ? ariaLit : ariaGray)}" data-aria-gray="${escapeHtml(ariaGray)}" data-aria-lit="${escapeHtml(ariaLit)}">
                ${band ? bandHtml(band === 'now') : ''}${parts.map((p) => p.letter).join('')}${parts.map((p) => p.circle).join('')}${parts.map((p) => p.label).join('')}
            </div>
        </div>`;
    }

    // ---- the sheet: what the marks mean, and the ten days in words ----------
    // The site's .sheet, so a phone gets a bottom sheet that drags down
    // (ui.js); on a wider screen it is a box in the middle.
    let sheet = null;
    let sheetOpener = null;

    function ensureSheet() {
        if (sheet) return sheet;
        sheet = document.createElement('div');
        sheet.className = 'sheet streak-sheet';
        sheet.id = 'streakSheet';
        sheet.setAttribute('role', 'dialog');
        sheet.setAttribute('aria-modal', 'true');
        sheet.setAttribute('aria-label', 'Your streak');
        sheet.innerHTML = '<div class="sheet-card" tabindex="-1"><div class="streak-sheet-body"></div></div>';
        document.body.appendChild(sheet);
        // ui.js's close button and the drag down close it the same way.
        sheet.querySelector('.sheet-card')._sheetDismiss = closeSheet;
        sheet.addEventListener('click', (event) => {
            if (event.target === sheet || event.target.closest('[data-sheet="close"]')) closeSheet();
        });
        document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && sheet.classList.contains('is-open')) closeSheet(); });
        return sheet;
    }

    function sheetHtml(s) {
        const current = Number(s.current) || 0;
        const stage = tier(current);
        const note = noteText(s);
        // The week card's flame: gray until today is trained, then lit.
        const lit = s.today === 'done';
        const flame = icon('flame') || pic(stage);
        const { days } = lastDays(s.history);
        const seen = new Set(days.map((day) => day.state));
        const legend = LEGEND.concat(LEGEND_SOMETIMES.filter(([state]) => seen.has(state)))
            .map(([state, label]) => `<li><span class="chain-slot" aria-hidden="true">${linkHtml(state, true)}</span><span>${label}</span></li>`)
            .join('');
        const lang = language();
        // Today first.
        const rows = days.slice().reverse().map((day, i) => {
            const classes = [i === 0 ? 'is-today' : '', day.state === 'missed' ? 'is-missed' : ''].filter(Boolean);
            const when = i === 0
                ? '<b>Today</b>'
                : `<b data-no-translate>${escapeHtml(`${day.date.toLocaleDateString(lang, { weekday: 'short' })} ${day.date.getDate()}`)}</b>`;
            return `<li${classes.length ? ` class="${classes.join(' ')}"` : ''}><span class="chain-slot" aria-hidden="true">${linkHtml(day.state, true)}</span>${when}<span>${DAY_WORDS[day.state]}</span></li>`;
        }).join('');
        return `
            <div class="streak streak-chain is-lit streak-sheet-head">
                <div class="streak-top">
                    <span class="streak-flame${lit ? ' sf-on' : ''}" aria-hidden="true">${flame}</span>
                    <div class="streak-count">
                        <b>${current}</b>
                        <span>day streak</span>
                    </div>
                </div>
                <p class="streak-tier"><span>${escapeHtml(stage.name)}</span>${note ? ` · ${escapeHtml(note)}` : ''}</p>
            </div>
            <ul class="streak-legend" aria-label="What the marks mean">${legend}</ul>
            <p class="streak-sheet-note">Rest days in your plan count. A saver covers a missed training day by itself.</p>
            <h4 class="streak-sheet-h">Last 10 days</h4>
            <ol class="streak-log">${rows}</ol>
            <div class="streak-sheet-acts">
                <a class="btn quiet streak-shop" href="/html/shop.html"><i class="ph ph-storefront" aria-hidden="true"></i> Shop</a>
                <button type="button" class="btn quiet streak-sheet-close" data-sheet="close">Close</button>
            </div>`;
    }

    function openSheet(s, opener) {
        ensureSheet().querySelector('.streak-sheet-body').innerHTML = sheetHtml(s);
        sheetOpener = opener || null;
        sheet.classList.add('is-open');
        sheet.querySelector('.sheet-card').scrollTop = 0;
        sheet.querySelector('.sheet-card').focus({ preventScroll: true });
    }

    function closeSheet() {
        if (!sheet || !sheet.classList.contains('is-open')) return;
        sheet.classList.remove('is-open');
        if (sheetOpener && sheetOpener.isConnected) sheetOpener.focus();
        sheetOpener = null;
    }

    // ---- the flame beside a name --------------------------------------------
    // The mark for a streak of `current` days (or the admin crown), as HTML.
    // Nothing at zero.
    function markHtml(stage, title, large) {
        return `<i class="flame t${stage.level}${large ? ' is-large' : ''}" role="img" aria-label="${escapeHtml(title)}" title="${escapeHtml(title)}">${pic(stage)}</i>`;
    }
    function tierIcon(current, opts = {}) {
        if (opts.admin) return markHtml(ADMIN, 'Admin', opts.large);
        const n = Number(current) || 0;
        if (n < 1) return '';
        const stage = tier(n);
        return markHtml(stage, fill('{tier}: {n}-day streak', { tier: t(stage.name), n }), opts.large);
    }

    // An empty slot for `username`; the observer below fills it in.
    // opts.large is the bigger one that sits beside a name in a heading.
    function badge(username, opts = {}) {
        return username ? `<i class="flame" data-tier="${escapeHtml(username)}"${opts.large ? ' data-tier-size="large"' : ''} hidden></i>` : '';
    }

    const known = new Map();        // username (lower case) -> { current, admin }
    let waiting = new Set();
    let asking = null;
    let unavailable = false;        // the database update has not been run

    function paint(el) {
        const name = String(el.dataset.tier || '').toLowerCase();
        if (!known.has(name)) return false;
        const { current: n, admin } = known.get(name);
        // Admins wear the black crown whatever their streak.
        const stage = admin ? ADMIN : tier(n);
        if (!admin && n < 1) {
            el.hidden = true;
            el.innerHTML = '';
        } else {
            const title = admin ? t('Admin') : fill('{tier}: {n}-day streak', { tier: t(stage.name), n });
            el.className = `flame t${stage.level}${el.dataset.tierSize === 'large' ? ' is-large' : ''}`;
            el.innerHTML = pic(stage);
            el.setAttribute('role', 'img');
            el.setAttribute('aria-label', title);
            el.title = title;
            el.hidden = false;
        }
        el.dataset.tierDone = '1';
        return true;
    }

    async function ask() {
        asking = null;
        const names = [...waiting].slice(0, 60);
        waiting = new Set([...waiting].slice(60));
        if (!names.length || !db || unavailable) return;
        const { data, error } = await db.rpc('streak_badges', { p_usernames: names, p_today: dayKey(new Date()) });
        if (error) {
            // Most likely the function is not there yet; stop asking this visit.
            unavailable = true;
            console.warn('Could not load streak flames:', error.message);
            return;
        }
        names.forEach((name) => known.set(name, { current: 0, admin: false }));
        (data || []).forEach((row) => known.set(String(row.username).toLowerCase(), { current: Number(row.current) || 0, admin: Boolean(row.admin) }));
        document.querySelectorAll('[data-tier]:not([data-tier-done])').forEach(paint);
        if (waiting.size) asking = setTimeout(ask, 0);
    }

    function scan(root) {
        if (!root || unavailable) return;
        const slots = root.matches && root.matches('[data-tier]') ? [root] : [];
        (root.querySelectorAll ? root.querySelectorAll('[data-tier]:not([data-tier-done])') : []).forEach((el) => slots.push(el));
        slots.forEach((el) => {
            if (paint(el)) return;
            const name = String(el.dataset.tier || '').toLowerCase();
            if (name) waiting.add(name);
        });
        if (waiting.size && !asking) asking = setTimeout(ask, 60);
    }

    // Set a known streak without asking (your own, or the profile being shown).
    // `admin` true gives that name the crown.
    function know(username, current, admin) {
        if (!username) return;
        known.set(String(username).toLowerCase(), { current: Number(current) || 0, admin: Boolean(admin) });
        document.querySelectorAll('[data-tier]').forEach((el) => {
            if (String(el.dataset.tier).toLowerCase() === String(username).toLowerCase()) paint(el);
        });
    }

    function watch() {
        scan(document.body);
        new MutationObserver((changes) => {
            changes.forEach((change) => change.addedNodes.forEach((node) => { if (node.nodeType === 1) scan(node); }));
        }).observe(document.body, { childList: true, subtree: true });
    }
    if (document.body) watch();
    else document.addEventListener('DOMContentLoaded', watch);

    // openSheet() also serves the streak chip in Home's compact bar.
    window.BroteinStreak = { mine, render, renderChain, filmHtml, cardHtml, perfectWeeks, openSheet, tier, tierIcon, badge, know, gridHtml, noteText, riskText, dayKey };
})();
