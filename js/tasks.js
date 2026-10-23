// The daily tasks on Home: one list of to-dos, today's training first (home.js
// says what it is, through BroteinTasks.setTraining), then the habits every
// member gets. A finished task moves to the bottom of the list as a slim row
// with a dotted outline, so the list fills up through the day instead of
// emptying. Ticks are saved on the server, which also pays the XP
// (set_daily_task in supabase/schema.sql). The day's ticks are kept in this
// browser too, so the list draws at once on the next visit and still works
// before the database update has been run (then without XP).
(function () {
    const root = document.getElementById('tasks');
    const body = document.getElementById('tasksBody');
    if (!root || !body) return;
    const db = window.broteinSupabase;
    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);
    const CACHE = 'brotein_tasks';
    // Reduced motion: no tick animation and no gliding, tasks simply move.
    const CALM = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false;

    // How each task looks. Which tasks there are, their goals and their XP
    // come from the server's daily_task_list(); this copy is used until it
    // answers. Their colour is the accent the member chose.
    const LOOK = {
        sleep: { title: 'Sleep 8 hours', icon: 'ph-moon-stars' },
        water: { title: 'Drink 2L of water', icon: 'ph-drop', unit: 'L', add: '+250 ml' }
    };
    const LIST = [
        { task: 'sleep', goal: null, step: null, xp: 2 },
        { task: 'water', goal: 2, step: 0.25, xp: 2 }
    ];

    // Free exercise photos (public domain), resized by wsrv.nl like the
    // thumbnails in exercise-library.js.
    const PHOTO = (folder, w = 720, h = 320) => `https://wsrv.nl/?url=${encodeURIComponent(`cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5/exercises/${folder}/0.jpg`)}&w=${w}&h=${h}&fit=cover&q=60`;
    const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

    function dayKey(date) {
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    }
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fmt = (n) => (Math.round(n * 100) / 100).toLocaleString(undefined);
    // Text with numbers in it, translated as a whole (i18n.js matches whole
    // strings, so "1 of 3 done" is built from "{n} of {total} done").
    function fill(template, values) {
        return t(template).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
    }

    const day = dayKey(new Date());
    let tasks = LIST.map((spec) => ({ ...spec, status: 'todo', progress: 0, paid: false }));
    let celebrated = false;    // the "every task done" moment, once a day
    let online = false;        // the server answered, so ticks are saved there and pay XP
    let training = { kind: 'loading' };
    let streak = null;         // from home.js: { current, savers, atRisk, risk }
    let bump = false;         // the count's newest bar pops on the next render
    // Tasks playing their finish animation: task -> { from, perfect }. They
    // are already saved as done; until the tick has played they stay drawn
    // as the card they were.
    const finishing = new Map();

    const find = (id) => tasks.find((item) => item.task === id);
    const isDone = (item) => item.status === 'done';

    // ---- this browser's copy of the day ----
    // Whose ticks they are, from the session Supabase keeps in localStorage
    // (sb-<project>-auth-token), so another account on this device never
    // sees them.
    function currentUserId() {
        try {
            for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i);
                if (!/^sb-.+-auth-token$/.test(key)) continue;
                const saved = JSON.parse(localStorage.getItem(key) || 'null');
                const id = saved && (saved.user || (saved.currentSession && saved.currentSession.user) || {}).id;
                if (id) return id;
            }
        } catch (error) { /* storage blocked */ }
        return null;
    }
    function loadCache() {
        try {
            const saved = JSON.parse(localStorage.getItem(CACHE) || 'null');
            if (!saved || saved.day !== day || !Array.isArray(saved.tasks)) return;
            if (!saved.user || saved.user !== currentUserId()) return;
            const byId = new Map(saved.tasks.map((item) => [item.task, item]));
            tasks = tasks.map((item) => byId.has(item.task) ? { ...item, ...byId.get(item.task) } : item);
            celebrated = Boolean(saved.celebrated);
        } catch (error) { /* start from the list */ }
    }
    function saveCache() {
        try {
            localStorage.setItem(CACHE, JSON.stringify({ day, user: currentUserId(), celebrated, tasks: tasks.map(({ task, status, progress, paid, unsynced }) => ({ task, status, progress, paid, unsynced: Boolean(unsynced) })) }));
        } catch (error) { /* private mode */ }
    }

    // ---- the server ----
    const sent = new Map();    // task -> number of the latest save
    const queue = new Map();   // task -> the save before it, so they arrive in order

    async function fetchDay() {
        if (!db) return;
        const { data: { session } } = await db.auth.getSession();
        if (!session) return;
        const { data, error } = await db.rpc('my_daily_tasks', { p_today: day });
        // No answer: most likely the database update has not been run yet.
        // The list keeps working in this browser, without XP.
        if (error || !data || !Array.isArray(data.tasks)) return;
        online = true;
        const byId = new Map(data.tasks.filter((item) => LOOK[item.task]).map((item) => [item.task, item]));
        const server = new Map();
        tasks = [...byId.values()].map((item) => {
            const spec = { task: item.task, goal: item.goal == null ? null : Number(item.goal), step: item.step == null ? null : Number(item.step), xp: Number(item.xp) || 0 };
            const theirs = { status: item.status, progress: Number(item.progress) || 0 };
            server.set(item.task, theirs);
            // A tick on its way to the server, or one made while it could not
            // be reached, wins over what the server had.
            const mine = find(item.task);
            if (mine && (sent.has(item.task) || mine.unsynced)) return { ...spec, status: mine.status, progress: mine.progress, paid: Boolean(item.paid) || mine.paid, unsynced: mine.unsynced };
            return { ...spec, ...theirs, paid: Boolean(item.paid) };
        });
        saveCache();
        render();
        // Now the server can take the ticks it missed (and pay them).
        tasks.filter((item) => item.unsynced).forEach((item) => send(item.task, server.get(item.task)));
    }

    // Saves one task as it is now. If the save fails the task goes back to
    // how it was before the change (and the day's celebration, if this tick
    // had earned it). Before the server has answered, or when it cannot be
    // reached, the change is kept here and sent once it is back.
    function send(id, before, wasCelebrated) {
        const item = find(id);
        if (!item) return;
        if (!online) { item.unsynced = true; saveCache(); return; }
        delete item.unsynced;
        saveCache();
        const args = { p_task: id, p_status: item.status, p_progress: item.progress, p_today: day };
        const number = (sent.get(id) || 0) + 1;
        sent.set(id, number);
        const run = (queue.get(id) || Promise.resolve())
            .then(() => db.rpc('set_daily_task', args))
            .then(({ data, error }) => {
                if (error) throw error;
                if (data && data.xp > 0 && window.BroteinXP) window.BroteinXP.refreshRing();
                const latest = sent.get(id) === number;
                if (latest) sent.delete(id);
                if (!data || !latest) return;
                const now = find(id);
                if (!now) return;
                delete now.unsynced;
                now.status = data.status;
                now.progress = Number(data.progress) || 0;
                if (data.status === 'done') now.paid = true;
                saveCache();
                render();
            })
            .catch(() => {
                if (sent.get(id) !== number) return;   // a newer change replaced this one
                sent.delete(id);
                const now = find(id);
                if (now && before) Object.assign(now, before);
                if (now) delete now.unsynced;
                if (wasCelebrated !== undefined) celebrated = wasCelebrated;
                const mid = finishing.get(id);
                if (mid) { mid.perfect = false; mid.failed = true; }
                saveCache();
                render({ move: true, changed: id });
                toast(t('Could not save that. Check your connection and try again.'));
            });
        queue.set(id, run);
    }

    // ---- drawing ----
    function goalText(item) {
        const look = LOOK[item.task];
        return fill('{n} of {goal} {unit}', { n: fmt(item.progress), goal: fmt(item.goal), unit: look.unit || '' }).trim();
    }

    // An open habit: the theme's own card with a glow and a large faded icon
    // in the accent, and the tick on the right.
    function cardHtml(item) {
        const look = LOOK[item.task];
        const pct = item.goal ? Math.min(100, Math.round(item.progress / item.goal * 100)) : 0;
        return `
            <article class="task-card is-habit is-${item.status}" data-task="${item.task}" data-sig="${escapeHtml(`open ${item.progress}`)}">
                <span class="habit-glyph" aria-hidden="true"><i class="ph ${look.icon}"></i></span>
                <button type="button" class="task-check" data-task-act="check" aria-pressed="false" aria-label="${escapeHtml(`${t('Done')}: ${t(look.title)}`)}">${TICK}</button>
                <button type="button" class="task-open" data-task-act="open">
                    <h3 class="task-title">${look.title}</h3>
                    <span class="task-meta">
                        <span><i class="ph ph-repeat" aria-hidden="true"></i>Every day</span>
                        ${item.goal ? `<span class="task-goal">${escapeHtml(goalText(item))}</span>` : ''}
                    </span>
                </button>
                ${item.goal ? `<span class="task-bar" aria-hidden="true"><i style="width:${pct}%"></i></span>` : ''}
            </article>`;
    }

    // A finished habit: a slim row at the bottom of the list with a dotted
    // outline and the tick filled. Tapping the tick makes it a card again.
    function rowHtml(item) {
        const look = LOOK[item.task];
        return `
            <article class="task-card is-habit is-done" data-task="${item.task}" data-sig="${escapeHtml(`done ${item.progress}`)}">
                <span class="task-row-art" aria-hidden="true"><i class="ph ${look.icon}"></i></span>
                <button type="button" class="task-open" data-task-act="open">
                    <h3 class="task-title">${look.title}</h3>
                    <span class="task-meta">
                        <span>${item.goal ? escapeHtml(goalText(item)) : 'Every day'}</span>
                        ${item.paid ? `<span class="task-xp">+${item.xp} XP</span>` : ''}
                    </span>
                </button>
                <button type="button" class="task-check" data-task-act="check" aria-pressed="true" aria-label="${escapeHtml(`${t('Not done')}: ${t(look.title)}`)}">${TICK}</button>
            </article>`;
    }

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
    // is a slim row among the finished tasks, still a link to the session.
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

    // The heading over the list: how much of today is done, in words and as
    // one bar per task.
    function headHtml(finished, total) {
        const all = total > 0 && finished === total;
        const bars = Array.from({ length: total }, (_, i) => {
            const classes = [i < finished ? 'on' : '', bump && i === finished - 1 ? 'bump' : ''].filter(Boolean).join(' ');
            return `<i${classes ? ` class="${classes}"` : ''}></i>`;
        }).join('');
        return `
            <div class="todo-head">
                <h2>To-dos</h2>
                ${total ? `<span class="todo-count${all ? ' is-all' : ''}"><span class="todo-meter" aria-hidden="true">${bars}</span><span>${escapeHtml(all ? fill('All {n} done', { n: total }) : fill('{n} of {total} done', { n: finished, total }))}</span></span>` : ''}
            </div>`;
    }

    const keyOf = (node) => (node.id === 'trainingTask' ? 'training' : node.dataset.task);

    // Where every card in the list is now, for slide().
    function positions() {
        const list = body.querySelector('.task-list');
        const tops = new Map();
        if (list) [...list.children].forEach((node) => tops.set(keyOf(node), node.getBoundingClientRect().top));
        return { height: list ? list.offsetHeight : 0, tops };
    }

    // A short move (FLIP): each card starts where it was and glides to its new
    // place, the one that changed fades in as it goes, and the list grows or
    // shrinks to its new height instead of jumping.
    function slide(before, changed) {
        const list = body.querySelector('.task-list');
        if (!list || !list.animate) return;
        const ease = { duration: 380, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' };
        [...list.children].forEach((node) => {
            const from = before.tops.get(keyOf(node));
            if (from === undefined) return;
            const dy = from - node.getBoundingClientRect().top;
            const turned = keyOf(node) === changed;
            if (Math.abs(dy) < 1 && !turned) return;
            node.animate(turned
                ? [{ transform: `translateY(${dy}px)`, opacity: 0.35 }, { transform: 'none', opacity: 1 }]
                : [{ transform: `translateY(${dy}px)` }, { transform: 'none' }], ease);
        });
        const height = list.offsetHeight;
        if (Math.abs(height - before.height) > 1) list.animate([{ height: before.height + 'px' }, { height: height + 'px' }], ease);
    }

    // opts.move: cards that change place glide there (opts.changed is the
    // task that turned from a card into a row or back).
    function render(opts = {}) {
        const shown = (item) => finishing.has(item.task) ? finishing.get(item.task).from : item.status;
        // Open tasks on top, finished ones at the bottom. (The server still
        // knows 'skipped' from before; it is shown as something to do.)
        const open = tasks.filter((item) => shown(item) !== 'done');
        const done = tasks.filter((item) => shown(item) === 'done');
        // The training card leads the open tasks until it is done, then the
        // finished ones. A rest day is shown too, but is nothing to do, so it
        // is not counted. Until home.js has said what today's training is,
        // there is no count, so it never says "all done" too early.
        const counted = training.kind === 'training' || training.kind === 'none';
        const total = training.kind === 'loading' ? 0 : tasks.length + (counted ? 1 : 0);
        const finished = done.length + (counted && training.done ? 1 : 0);
        const slot = '<i data-training-slot></i>';
        const fresh = document.createElement('div');
        fresh.innerHTML = `
            ${headHtml(finished, total)}
            <div class="task-list todo-list">
                ${training.done ? '' : slot}
                ${open.map(cardHtml).join('')}
                ${training.done ? slot : ''}
                ${done.map(rowHtml).join('')}
            </div>`;
        bump = false;

        const before = opts.move && !CALM ? positions() : null;
        // Cards stay on the page while nothing about them changed, so a move
        // or a tick that is playing is not cut short: the Training card (see
        // trainingNode), cards mid-animation, and any card drawn the same.
        // Everything else is rebuilt.
        const keep = new Map();   // key -> live node
        const oldList = body.querySelector('.task-list');
        if (oldList) {
            [...oldList.children].forEach((node) => {
                const id = node.dataset && node.dataset.task;
                if (id && finishing.has(id)) keep.set(id, node);
            });
        }
        const train = trainingNode();
        const oldHead = body.querySelector('.todo-head');
        const freshHead = fresh.querySelector('.todo-head');
        const freshList = fresh.querySelector('.task-list');
        if (!oldList) { body.replaceChildren(freshHead, freshList); } else if (oldHead) { oldHead.replaceWith(freshHead); } else { oldList.before(freshHead); }
        const list = body.querySelector('.task-list');
        const wanted = [];
        [...freshList.children].forEach((node) => {
            if (node.hasAttribute('data-training-slot')) { wanted.push(train); return; }
            const id = node.dataset && node.dataset.task;
            if (keep.has(id)) { wanted.push(keep.get(id)); return; }
            // Drawn the same (data-sig): keep it and only bring its meta line
            // up to date (the server paying the XP adds "+2 XP" there).
            const same = oldList && id ? oldList.querySelector(`.task-card[data-task="${id}"]`) : null;
            // A card still marked as finishing is left over from a tick whose
            // save failed: rebuild it.
            if (!same || same.dataset.sig !== node.dataset.sig || same.classList.contains('is-finishing')) { wanted.push(node); return; }
            const meta = same.querySelector('.task-meta');
            const freshMeta = node.querySelector('.task-meta');
            if (meta && freshMeta && meta.innerHTML !== freshMeta.innerHTML) meta.innerHTML = freshMeta.innerHTML;
            wanted.push(same);
        });
        const staying = new Set(wanted);
        [...list.children].forEach((node) => { if (!staying.has(node)) node.remove(); });
        let cursor = null;
        wanted.forEach((node) => {
            if (node.parentElement !== list || (cursor ? cursor.nextElementSibling !== node : list.firstElementChild !== node)) {
                if (cursor) cursor.after(node); else list.prepend(node);
            }
            cursor = node;
        });
        if (before) slide(before, opts.changed);
    }

    // After a tick the task is drawn anew; keep the keyboard on its tick.
    function focusCheck(id) {
        const check = body.querySelector(`.task-card[data-task="${id}"] .task-check`);
        if (check) check.focus({ preventScroll: true });
    }

    let toastEl = null;
    let toastTimer = null;
    function toast(text) {
        if (!toastEl) {
            toastEl = document.createElement('p');
            toastEl.className = 'task-toast';
            toastEl.setAttribute('role', 'status');
            toastEl.setAttribute('aria-live', 'polite');
            toastEl.setAttribute('data-no-translate', '');
            root.appendChild(toastEl);
        }
        toastEl.textContent = text;
        toastEl.classList.add('on');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toastEl.classList.remove('on'), 2200);
    }

    // ---- changing a task ----
    const snapshot = (item) => ({ status: item.status, progress: item.progress });

    // Every habit ticked (nothing left, nothing skipped): true the first time.
    function turnedPerfect() {
        if (celebrated || !tasks.length || !tasks.every(isDone)) return false;
        celebrated = true;
        return true;
    }

    function setStatus(id, status) {
        const item = find(id);
        if (!item || item.status === status) return;
        const before = snapshot(item);
        item.status = status;
        // Not done again starts a counted task from nothing.
        if (status === 'todo' && item.goal) item.progress = 0;
        send(id, before);
        render({ move: true, changed: id });
    }

    function addProgress(id) {
        const item = find(id);
        if (!item || !item.goal) return;
        const next = Math.min(item.goal, item.progress + item.step);
        if (next >= item.goal) {
            closeSheet();
            finish(id);
            return;
        }
        const before = snapshot(item);
        item.progress = next;
        send(id, before);
        render();
        fillSheet(id);
    }

    // ---- finishing a task ----
    // The tick pops and draws itself, a ring and sparks burst from it, "+XP"
    // floats up (when the server will pay it) and a light sweeps the card
    // while its bar fills. Then the card turns into its slim row and glides
    // down to the finished tasks, and the count goes up. Every task done:
    // confetti and the streak card lights up. With reduced motion the task
    // simply moves.
    const SPARKS = 10;

    function fxLayer() {
        let layer = document.getElementById('taskFx');
        if (!layer) {
            layer = document.createElement('div');
            layer.id = 'taskFx';
            layer.className = 'task-fx';
            layer.setAttribute('aria-hidden', 'true');
            document.body.appendChild(layer);
        }
        return layer;
    }
    function spawn(className, x, y, html, life) {
        const el = document.createElement('span');
        el.className = className;
        el.style.left = x + 'px';
        el.style.top = y + 'px';
        el.innerHTML = html;
        fxLayer().appendChild(el);
        setTimeout(() => el.remove(), life);
    }
    function burst(x, y) {
        let sparks = '';
        for (let i = 0; i < SPARKS; i++) sparks += `<i style="--a:${Math.round(i * 360 / SPARKS + 9)}deg"></i>`;
        spawn('task-burst', x, y, '<b></b>' + sparks, 900);
    }

    // The tick has played: draw the task as a row at the bottom and say so.
    function commit(id) {
        const info = finishing.get(id);
        if (!info) return;
        finishing.delete(id);
        const item = find(id);
        // The save failed meanwhile: the card stays where it was, and the
        // "could not save" message stays.
        const failed = info.failed || !item || !isDone(item);
        bump = !failed;
        render({ move: true, changed: id });
        if (info.focused) focusCheck(id);
        if (failed) return;
        if (info.perfect) {
            const workoutLeft = training.kind === 'training' && !training.done;
            toast(t(workoutLeft ? 'All tasks done. Training is next.' : 'Perfect day. Every task done.'));
            celebrate();
        } else if (item) {
            toast(`${t(LOOK[id].title)}: ${t('done')}`);
        }
    }

    function finish(id) {
        const item = find(id);
        if (!item || finishing.has(id) || isDone(item)) return;
        const card = body.querySelector(`.task-list .task-card[data-task="${id}"]`);
        const pays = online && !item.paid;
        // Saved straight away; render() keeps drawing the card as it was.
        const before = snapshot(item);
        const wasCelebrated = celebrated;
        const info = { from: item.status, perfect: false, failed: false, focused: Boolean(card && card.contains(document.activeElement)) };
        finishing.set(id, info);
        item.status = 'done';
        if (item.goal) item.progress = item.goal;
        info.perfect = turnedPerfect();
        send(id, before, wasCelebrated);
        if (CALM || !card || !card.animate) { commit(id); return; }

        // Show it full straight away.
        const goal = card.querySelector('.task-goal');
        if (goal) goal.textContent = goalText(item);
        const check = card.querySelector('.task-check');
        check.setAttribute('aria-pressed', 'true');
        card.classList.add('is-finishing');

        const box = check.getBoundingClientRect();
        const x = box.left + box.width / 2;
        burst(x, box.top + box.height / 2);
        if (pays) spawn('task-xpfly', x, box.top - 6, `+${item.xp} XP`, 1100);
        if (navigator.vibrate) navigator.vibrate(12);

        // Then the card becomes its row at the bottom of the list.
        setTimeout(() => commit(id), 620);
    }

    function celebrate() {
        saveCache();
        if (CALM) return;
        const layer = fxLayer();
        const width = window.innerWidth;
        const fall = window.innerHeight + 40;
        for (let i = 0; i < 48; i++) {
            const piece = document.createElement('i');
            piece.className = 'task-confetti c' + (i % 4);
            piece.style.left = Math.round(Math.random() * width) + 'px';
            layer.appendChild(piece);
            const drift = Math.round((Math.random() - 0.5) * 180);
            const spin = Math.round((Math.random() - 0.5) * 1080);
            piece.animate([
                { transform: 'translate(0, -24px) rotate(0deg)', opacity: 1 },
                { transform: `translate(${drift * 0.6}px, ${fall * 0.8}px) rotate(${spin * 0.8}deg)`, opacity: 1, offset: 0.8 },
                { transform: `translate(${drift}px, ${fall}px) rotate(${spin}deg)`, opacity: 0 }
            ], { duration: 1600 + Math.random() * 1200, delay: Math.random() * 300, easing: 'cubic-bezier(0.25, 0.55, 0.45, 1)', fill: 'backwards' })
                .finished.then(() => piece.remove(), () => piece.remove());
        }
        const mark = root.querySelector('.task-streak');
        if (mark) {
            mark.classList.remove('is-cheer');
            void mark.offsetWidth;
            mark.classList.add('is-cheer');
            setTimeout(() => mark.classList.remove('is-cheer'), 1600);
        }
    }

    // ---- the task sheet (the site's .sheet, so phones get a bottom sheet) ----
    let sheet = null;
    let sheetId = null;
    let sheetOpener = null;
    function ensureSheet() {
        if (sheet) return sheet;
        sheet = document.createElement('div');
        sheet.className = 'sheet task-sheet';
        sheet.setAttribute('role', 'dialog');
        sheet.setAttribute('aria-modal', 'true');
        sheet.setAttribute('aria-labelledby', 'taskSheetTitle');
        sheet.innerHTML = '<div class="sheet-card"><div class="task-sheet-body"></div></div>';
        document.body.appendChild(sheet);
        sheet.addEventListener('click', (event) => {
            if (event.target === sheet) { closeSheet(); return; }
            const button = event.target.closest('[data-sheet]');
            if (!button) return;
            if (stale()) { location.reload(); return; }
            const act = button.dataset.sheet;
            if (act === 'close') closeSheet();
            else if (act === 'add') addProgress(sheetId);
            else if (act === 'done') { closeSheet(); finish(sheetId); }
            else if (act === 'back') { setStatus(sheetId, 'todo'); closeSheet(); }
        });
        document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && sheet.classList.contains('is-open')) closeSheet(); });
        return sheet;
    }
    function fillSheet(id) {
        const item = find(id);
        const look = LOOK[id];
        const pct = item.goal ? Math.min(100, Math.round(item.progress / item.goal * 100)) : 0;
        ensureSheet().querySelector('.task-sheet-body').innerHTML = `
            <div class="task-sheet-art" aria-hidden="true"><span class="habit-glyph"><i class="ph ${look.icon}"></i></span></div>
            <h3 id="taskSheetTitle">${look.title}</h3>
            <p class="task-sheet-meta"><span>Every day</span> · <span>+${item.xp} XP</span></p>
            ${item.goal ? `<div class="task-sheet-goal"><b>${escapeHtml(goalText(item))}</b><span class="task-bar"><i style="width:${pct}%"></i></span></div>` : ''}
            <div class="sheet-actions task-sheet-actions">
                ${item.status === 'done'
                    ? '<button type="button" class="btn accent" data-sheet="back">Mark not done</button>'
                    : `${item.goal ? `<button type="button" class="btn quiet" data-sheet="add"><i class="ph ph-plus" aria-hidden="true"></i> ${look.add}</button>` : ''}
                    <button type="button" class="btn accent" data-sheet="done"><i class="ph ph-check" aria-hidden="true"></i> Mark done</button>`}
                <button type="button" class="btn quiet" data-sheet="close" data-sheet-cancel>Close</button>
            </div>`;
    }
    function openSheet(id, opener) {
        sheetId = id;
        sheetOpener = opener || null;
        fillSheet(id);
        sheet.classList.add('is-open');
        const first = sheet.querySelector('.sheet-actions .btn');
        if (first) first.focus();
    }
    function closeSheet() {
        if (!sheet || !sheet.classList.contains('is-open')) return;
        sheet.classList.remove('is-open');
        if (sheetOpener && sheetOpener.isConnected) sheetOpener.focus();
        sheetOpener = null;
    }

    // (data-task-act, not data-act: social-feed.js listens to the whole page
    // for its own data-act buttons.)
    root.addEventListener('click', (event) => {
        if (stale()) { location.reload(); return; }
        const button = event.target.closest('[data-task-act]');
        if (!button) return;
        const card = button.closest('[data-task]');
        if (!card || finishing.has(card.dataset.task)) return;   // its tick is playing
        const id = card.dataset.task;
        if (button.dataset.taskAct === 'check') {
            if (isDone(find(id))) {
                const focused = card.contains(document.activeElement);
                setStatus(id, 'todo');
                if (focused) focusCheck(id);
            } else {
                finish(id);
            }
        } else if (button.dataset.taskAct === 'open') {
            openSheet(id, button);
        }
    });

    // A page left open past midnight starts the new day afresh: at once if
    // nothing is being done on it, otherwise on the next tap.
    const stale = () => dayKey(new Date()) !== day;
    function rollover() {
        if (!stale()) return;
        const busy = (sheet && sheet.classList.contains('is-open')) || /^(input|textarea)$/i.test((document.activeElement || {}).tagName || '');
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

    loadCache();
    render();
    // Drawn once more when the exercise list arrives; one time only.
    if (window.BroteinExercises) {
        window.BroteinExercises.ready().then(() => { libraryReady = true; render(); }).catch(() => {});
    }
    fetchDay().catch(() => { /* stays on this browser's copy */ });
})();
