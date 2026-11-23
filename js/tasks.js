// The To-dos on Home: today's training as one card (home.js says what it is,
// through BroteinTasks.setTraining), with your streak in its corner
// (setStreak) and this week's days under it. Once the workout is done the
// card is a slim row with a dotted outline, still a link to the session.
(function () {
    const root = document.getElementById('tasks');
    const list = root ? root.querySelector('.task-list') : null;
    if (!list) return;
    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);

    // Free exercise photos (public domain), resized by wsrv.nl like the
    // thumbnails in exercise-library.js.
    const PHOTO = (folder, w = 720, h = 320) => `https://wsrv.nl/?url=${encodeURIComponent(`cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5/exercises/${folder}/0.jpg`)}&w=${w}&h=${h}&fit=cover&q=60`;
    const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

    function dayKey(date) {
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    }
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    const day = dayKey(new Date());
    let training = { kind: 'loading' };
    let streak = null;         // from home.js: { current, savers, atRisk, risk }

    // This week under the training card, from home.js: a circle with the
    // session's number on each training day (filled, with a tick, once it is
    // done), a small dot on each rest day, and today ringed. The streak card
    // above is the last ten days; this row is the plan for this week.
    function weekHtml(week) {
        if (!Array.isArray(week) || week.length !== 7) return '';
        const days = week.map((entry) => {
            const kind = entry.done ? 'is-done' : entry.session ? 'is-session' : 'is-rest';
            const classes = [kind, entry.today ? 'is-today' : '', entry.past && !entry.done ? 'is-past' : ''].filter(Boolean).join(' ');
            const mark = entry.done ? TICK : escapeHtml(entry.label);
            const name = entry.today ? '<small>Today</small>' : `<small data-no-translate>${escapeHtml(entry.short)}</small>`;
            return `<span class="${classes}"><b>${mark}</b>${name}</span>`;
        });
        // For screen readers: the training days in words.
        const spoken = week.filter((entry) => entry.session).map((entry) =>
            `${entry.long}${entry.today ? ` (${t('Today')})` : ''}: ${entry.title}${entry.done ? `, ${t('done')}` : ''}`);
        return `<span class="task-week" aria-hidden="true">${days.join('')}</span>`
            + (spoken.length ? `<span class="hide" data-no-translate>${escapeHtml(`${t('This week')}: ${spoken.join('. ')}.`)}</span>` : '');
    }

    // Your streak on the training card: in its top corner across from the
    // arrow (the flame, the count and any savers), or as a small flame and
    // count in the row once the workout is done. Nothing without a streak.
    // Tapping it opens the streak sheet (home.js), not the workout.
    function streakHtml(small) {
        const n = Number(streak && streak.current) || 0;
        if (!n || !window.BroteinStreak) return '';
        const flame = `<span class="task-streak-flame">${window.BroteinStreak.tierIcon(n)}</span>`;
        if (small) return `<span class="task-streak is-small" data-streak-open>${flame}<b>${n}</b></span>`;
        const savers = Number(streak.savers) || 0;
        return `<span class="task-streak${streak.atRisk ? ' is-risk' : ''}" data-streak-open${streak.risk ? ` title="${escapeHtml(t(streak.risk))}"` : ''}>${flame}<b>${n}</b><small>day streak</small>`
            + (savers ? `<span class="task-streak-savers" title="${escapeHtml(t('A saver covers a missed training day by itself.'))}"><i class="ph ph-shield-check" aria-hidden="true"></i>${savers}</span>` : '')
            + '</span>';
    }

    // Prefer the first pictured exercise of the day, then a related muscle-group photo.
    let libraryReady = false;
    function trainingPhoto(exercises) {
        const lib = window.BroteinExercises;
        if (!libraryReady || !lib) return '';
        return lib.photoForDay(exercises || (training.firstExercise ? [training.firstExercise] : [])) || '';
    }

    // Today's training as a task: the workout, a rest day or "build a plan".
    // Always the same element (#trainingTask, in home.html from the start so
    // page-transition.js can morph the workout page out of it and back into
    // it): render() only changes what it shows. Once the workout is done it
    // is a slim row, still a link to the session.
    function trainingNode() {
        let node = document.getElementById('trainingTask');
        if (!node) { node = document.createElement('a'); node.id = 'trainingTask'; }
        if (training.kind === 'loading') {
            node.className = 'task-card is-training is-loading';
            node.removeAttribute('href');
            node.innerHTML = '<div class="task-art" aria-hidden="true"></div><span class="task-open"><span class="task-meta">Loading your training</span></span>';
            return node;
        }
        // A training day shows its first exercise; rest and empty cards keep a fixed photo.
        const fixed = training.kind === 'rest' ? 'Childs_Pose' : 'Barbell_Deadlift';
        const firstUrl = training.kind === 'training' ? trainingPhoto(training.exercises) : '';
        const photoUrl = (w, h) => {
            if (training.kind !== 'training') return PHOTO(fixed, w, h);
            return firstUrl ? `https://wsrv.nl/?url=${encodeURIComponent(firstUrl.replace(/^https?:\/\//, ''))}&w=${w}&h=${h}&fit=cover&q=60` : '';
        };
        const image = (cls, w, h, extra) => {
            const url = photoUrl(w, h);
            return url ? `<img${cls ? ` class="${cls}"` : ''} src="${url}" alt="" ${extra}decoding="async">` : '';
        };
        const title = `<h3 class="task-title"${training.noTranslate ? ' data-no-translate' : ''}>${escapeHtml(training.title)}</h3>`;
        node.setAttribute('href', training.href);
        if (training.done) {
            node.className = 'task-card is-training is-done';
            node.innerHTML = `
                <span class="task-row-art is-photo" aria-hidden="true">${image('', 160, 160, '')}</span>
                <span class="task-open">
                    ${title}
                    <span class="task-meta"><span>${escapeHtml(training.detail)}</span>${streakHtml(true)}</span>
                </span>
                <span class="task-check" aria-hidden="true">${TICK}</span>`;
            return node;
        }
        const meta = [training.kicker, training.detail].filter(Boolean);
        const week = weekHtml(training.week);
        node.className = `task-card is-training${week ? ' has-week' : ''}`;
        node.innerHTML = `
                <div class="task-art" aria-hidden="true">${image('task-photo', 720, 320, 'loading="lazy" ')}</div>
                <span class="task-check task-go" aria-hidden="true"><i class="ph ph-arrow-right"></i></span>
                ${streakHtml(false)}
                <span class="task-open">
                    ${title}
                    <span class="task-meta">${meta.map((part) => `<span>${escapeHtml(part)}</span>`).join('')}</span>
                </span>
                ${week}`;
        return node;
    }

    // The card is in home.html from the start, so drawing only changes what
    // it shows; a page without it gets it at the top of the list.
    function render() {
        const card = trainingNode();
        if (!card.isConnected) list.prepend(card);
    }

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

    window.BroteinTasks = {
        // From home.js: { kind: 'training' | 'rest' | 'none', title, kicker,
        // detail, href, done, noTranslate, week }. week is this week, Monday
        // first: { short, long, label, title, session, done, today, past }
        // for each day (see weekOf in home.js).
        setTraining(info) {
            training = { ...info };
            render();
        },
        // From home.js: { current, savers, atRisk, risk }, or null.
        setStreak(info) {
            streak = info ? { ...info } : null;
            render();
        }
    };

    render();
    // Drawn again once i18n.js (deferred) has run, for the labels built above.
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => render(), { once: true });
    // Drawn once more when the exercise list arrives; one time only. Without
    // the list the card keeps its dark glow in place of a photo.
    if (window.BroteinExercises) {
        window.BroteinExercises.ready().then(() => { libraryReady = true; render(); }).catch(() => {});
    }
})();
