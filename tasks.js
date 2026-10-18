// The daily tasks on Home: today's training first (home.js says what it is,
// through BroteinTasks.setTraining), then the habits every member gets. Ticks
// are saved on the server, which also pays the XP (set_daily_task in
// supabase/schema.sql). The day's ticks are kept in this browser too, so the
// list draws at once on the next visit and still works before the database
// update has been run (then without XP).
(function () {
    const root = document.getElementById('tasks');
    const body = document.getElementById('tasksBody');
    if (!root || !body) return;
    const db = window.broteinSupabase;
    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);
    const CACHE = 'brotein_tasks';

    // How each task looks. Which tasks there are, their goals and their XP
    // come from the server's daily_task_list(); this copy is used until it
    // answers.
    const LOOK = {
        sleep: { title: 'Sleep 8 hours', icon: 'ph-moon-stars', tone: '#4b3f86' },
        water: { title: 'Drink 2L of water', icon: 'ph-drop', tone: '#2f6f9f', unit: 'L', add: '+250 ml' }
    };
    const LIST = [
        { task: 'sleep', goal: null, step: null, xp: 2 },
        { task: 'water', goal: 2, step: 0.25, xp: 2 }
    ];

    // Free exercise photos (public domain), resized by wsrv.nl like the
    // thumbnails in exercise-library.js.
    const PHOTO = (folder) => `https://wsrv.nl/?url=${encodeURIComponent(`cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5/exercises/${folder}/0.jpg`)}&w=720&h=320&fit=cover&q=60`;
    const TRAINING_PHOTO = [
        [/pull|back/i, 'Wide-Grip_Lat_Pulldown'], [/push|chest/i, 'Barbell_Bench_Press_-_Medium_Grip'],
        [/leg|lower|squat|glute/i, 'Barbell_Full_Squat'], [/upper/i, 'Barbell_Bench_Press_-_Medium_Grip'],
        [/arm|bicep|tricep/i, 'Barbell_Curl'], [/shoulder/i, 'Barbell_Shoulder_Press'], [/core|abs/i, 'Plank'],
        [/full|body/i, 'Clean_and_Press'], [/rest/i, 'Childs_Pose']
    ];

    function dayKey(date) {
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    }
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fmt = (n) => (Math.round(n * 100) / 100).toLocaleString(undefined);

    const day = dayKey(new Date());
    let tasks = LIST.map((spec) => ({ ...spec, status: 'todo', progress: 0, paid: false }));
    let celebrated = false;    // the "every task done" moment, once a day
    let online = false;        // the server answered, so ticks are saved there and pay XP
    let training = { kind: 'loading' };
    let tab = 'todo';
    let bump = null;           // the tab whose count pops on the next render
    // Tasks playing their finish animation: task -> { from, perfect }. They
    // are already saved as done; until the card has folded away they stay
    // drawn in the list they came from.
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
                render();
                toast(t('Could not save that. Check your connection and try again.'));
            });
        queue.set(id, run);
    }

    // ---- drawing ----
    function goalText(item) {
        const look = LOOK[item.task];
        return `${fmt(item.progress)} / ${fmt(item.goal)}${look.unit || ''}`;
    }

    function cardHtml(item) {
        const look = LOOK[item.task];
        const done = isDone(item);
        const pct = item.goal ? Math.min(100, Math.round(item.progress / item.goal * 100)) : (done ? 100 : 0);
        return `
            <article class="task-card is-${item.status}" data-task="${item.task}">
                <div class="task-art" aria-hidden="true"><span class="task-icon" style="--tone:${look.tone}"><i class="ph ${look.icon}"></i></span></div>
                <button type="button" class="task-check" data-task-act="check" aria-pressed="${done}" aria-label="${escapeHtml(`${t(done ? 'Not done' : 'Done')}: ${t(look.title)}`)}"><i class="ph ph-check" aria-hidden="true"></i></button>
                <button type="button" class="task-open" data-task-act="open">
                    <h3 class="task-title">${look.title}</h3>
                    <span class="task-meta">
                        <span><i class="ph ph-repeat" aria-hidden="true"></i>Every day</span>
                        ${item.goal ? `<span class="task-goal">${goalText(item)}</span>` : ''}
                        ${done && item.paid ? `<span class="task-xp">+${item.xp} XP</span>` : ''}
                    </span>
                </button>
                <span class="task-bar" aria-hidden="true"><i style="width:${pct}%"></i></span>
            </article>`;
    }

    // Today's training as a task: the workout, a rest day or "build a plan".
    // Always the same element (#trainingTask, in home.html from the start so
    // page-transition.js can morph the workout page out of it and back into
    // it): render() only changes what it shows.
    function trainingNode() {
        let node = document.getElementById('trainingTask');
        if (!node) { node = document.createElement('a'); node.id = 'trainingTask'; }
        if (training.kind === 'loading') {
            node.className = 'task-card is-training is-loading';
            node.removeAttribute('href');
            node.innerHTML = '<div class="task-art" aria-hidden="true"></div><span class="task-open"><span class="task-meta">Loading your training</span></span>';
            return node;
        }
        const found = TRAINING_PHOTO.find(([pattern]) => pattern.test(training.title || ''));
        const photo = training.kind === 'rest' ? 'Childs_Pose' : (found ? found[1] : 'Barbell_Deadlift');
        const meta = [training.kicker, training.detail].filter(Boolean);
        node.className = `task-card is-training${training.done ? ' is-done' : ''}`;
        node.setAttribute('href', training.href);
        node.innerHTML = `
                <div class="task-art" aria-hidden="true"><img class="task-photo" src="${PHOTO(photo)}" alt="" loading="lazy" decoding="async"></div>
                <span class="task-tag"><i class="ph ${training.kind === 'rest' ? 'ph-bed' : 'ph-barbell'}" aria-hidden="true"></i>${escapeHtml(t(training.kind === 'rest' ? 'Rest' : 'Training'))}</span>
                <span class="task-check task-go" aria-hidden="true"><i class="ph ${training.done ? 'ph-check' : 'ph-arrow-right'}"></i></span>
                <span class="task-open">
                    <h3 class="task-title"${training.noTranslate ? ' data-no-translate' : ''}>${escapeHtml(training.title)}</h3>
                    <span class="task-meta">${meta.map((part) => `<span>${escapeHtml(part)}</span>`).join('')}</span>
                </span>`;
        return node;
    }

    function render() {
        const shown = (item) => finishing.has(item.task) ? finishing.get(item.task).from : item.status;
        // Two lists. (The server still knows 'skipped' from before; it is
        // shown as something to do.)
        const lists = { todo: [], done: [] };
        tasks.forEach((item) => lists[shown(item) === 'done' ? 'done' : 'todo'].push(item));
        // The training card sits on top of To-dos until it is done. A rest day
        // is shown there too, but is nothing to do, so it is not counted.
        const trainTab = training.done ? 'done' : 'todo';
        const counted = training.kind === 'training' || training.kind === 'none';
        const count = (key) => lists[key].length + (counted && trainTab === key ? 1 : 0);
        const empty = {
            todo: lists.done.length ? 'All done for today. Nice.' : 'Nothing to do today.',
            done: 'Nothing finished yet today.'
        };
        const showTraining = trainTab === tab;
        const emptyLine = lists[tab].length || (showTraining && (counted || training.kind === 'loading')) ? '' : `<p class="task-empty">${empty[tab]}</p>`;
        const fresh = document.createElement('div');
        fresh.innerHTML = `
            <div class="task-tabs" role="tablist" aria-label="Today's tasks">
                ${[['todo', 'To-dos'], ['done', 'Done']].map(([key, label]) =>
                    `<button type="button" role="tab" data-tab="${key}" aria-selected="${tab === key}" class="${tab === key ? 'on' : ''}"><span>${label}</span><small${bump === key ? ' class="bump"' : ''}>${count(key)}</small></button>`).join('')}
            </div>
            <div class="task-list" role="tabpanel">
                ${showTraining ? '<i data-training-slot></i>' : ''}
                ${lists[tab].map(cardHtml).join('')}
                ${emptyLine}
            </div>`;
        bump = null;

        // Two kinds of card never leave the page: the Training card (see
        // trainingNode) and cards mid-animation, which would restart.
        // Everything around them is rebuilt.
        const keep = new Map();   // key -> live node
        const oldList = body.querySelector('.task-list');
        if (oldList) {
            finishing.forEach((info, id) => {
                const node = oldList.querySelector(`.task-card[data-task="${id}"]`);
                if (node) keep.set(id, node);
            });
        }
        const train = trainingNode();
        const oldTabs = body.querySelector('.task-tabs');
        const freshTabs = fresh.querySelector('.task-tabs');
        const freshList = fresh.querySelector('.task-list');
        if (!oldList) { body.replaceChildren(freshTabs, freshList); } else if (oldTabs) { oldTabs.replaceWith(freshTabs); } else { oldList.before(freshTabs); }
        const list = body.querySelector('.task-list');
        const wanted = [];
        [...freshList.children].forEach((node) => {
            if (node.hasAttribute('data-training-slot')) { wanted.push(train); return; }
            const live = node.dataset && keep.get(node.dataset.task);
            wanted.push(live || node);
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
        // Back to To-dos starts a counted task again from nothing.
        if (status === 'todo' && item.goal) item.progress = 0;
        send(id, before);
        render();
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
    // floats up (when the server will pay it), a light sweeps the card while
    // its bar fills, then the card folds away and the Done count pops. Every
    // task done: confetti and the streak card lights up. With reduced motion
    // the task simply moves to Done.
    const CALM = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false;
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

    // The card has folded away: draw it in Done and say so.
    function commit(id) {
        const info = finishing.get(id);
        if (!info) return;
        finishing.delete(id);
        const item = find(id);
        // The save failed meanwhile: the card is back where it was, and the
        // "could not save" message stays.
        const failed = info.failed || !item || !isDone(item);
        bump = finishing.size || failed ? null : 'done';
        // If the list changes height (the last card leaves and "All done"
        // appears), grow or shrink to it instead of jumping.
        const before = body.querySelector('.task-list');
        const from = before ? before.offsetHeight : 0;
        render();
        const list = body.querySelector('.task-list');
        if (!CALM && list && list.animate && Math.abs(list.offsetHeight - from) > 1) {
            list.animate([{ height: from + 'px', overflow: 'hidden' }, { height: list.offsetHeight + 'px', overflow: 'hidden' }], { duration: 240, easing: 'ease-out' });
        }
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
        // Saved straight away; render() keeps drawing the card where it was.
        const before = snapshot(item);
        const wasCelebrated = celebrated;
        const info = { from: item.status, perfect: false, failed: false };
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

        // Then fold the card away. The end margins leave the cards around it
        // exactly where they will be once it is gone, so nothing jumps.
        setTimeout(() => {
            if (!card.isConnected) { commit(id); return; }
            const style = getComputedStyle(card);
            const gap = parseFloat(getComputedStyle(card.parentElement).rowGap) || 0;
            const prev = card.previousElementSibling;
            const next = card.nextElementSibling;
            const nextTop = next ? parseFloat(getComputedStyle(next).marginTop) || 0 : 0;
            const endBottom = prev ? -gap : (next ? -gap - nextTop : 0);
            try {
                card.animate([
                    { height: card.offsetHeight + 'px', minHeight: style.minHeight, paddingTop: style.paddingTop, paddingBottom: style.paddingBottom, borderTopWidth: style.borderTopWidth, borderBottomWidth: style.borderBottomWidth, marginTop: style.marginTop, marginBottom: '0px', opacity: 1, transform: 'none' },
                    { height: '0px', minHeight: '0px', paddingTop: '0px', paddingBottom: '0px', borderTopWidth: '0px', borderBottomWidth: '0px', marginTop: '0px', marginBottom: endBottom + 'px', opacity: 0, transform: 'translateX(32px) scale(0.96)' }
                ], { duration: 340, easing: 'cubic-bezier(0.5, 0, 0.75, 0)', fill: 'forwards' })
                    .finished.then(() => commit(id), () => commit(id));
            } catch (error) { commit(id); }
        }, 620);
        // Whatever happens to the animation, the card lands in Done.
        setTimeout(() => commit(id), 1500);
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
        const streak = root.querySelector('.tasks-streak');
        if (streak) {
            streak.classList.remove('is-cheer');
            void streak.offsetWidth;
            streak.classList.add('is-cheer');
            setTimeout(() => streak.classList.remove('is-cheer'), 1600);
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
            <div class="task-sheet-art" aria-hidden="true"><span class="task-icon" style="--tone:${look.tone}"><i class="ph ${look.icon}"></i></span></div>
            <h3 id="taskSheetTitle">${look.title}</h3>
            <p class="task-sheet-meta"><span>Every day</span> · <span>+${item.xp} XP</span></p>
            ${item.goal ? `<div class="task-sheet-goal"><b>${goalText(item)}</b><span class="task-bar"><i style="width:${pct}%"></i></span></div>` : ''}
            <div class="sheet-actions task-sheet-actions">
                ${item.status === 'todo' ? `
                    ${item.goal ? `<button type="button" class="btn quiet" data-sheet="add"><i class="ph ph-plus" aria-hidden="true"></i> ${look.add}</button>` : ''}
                    <button type="button" class="btn accent" data-sheet="done"><i class="ph ph-check" aria-hidden="true"></i> Mark done</button>`
                : '<button type="button" class="btn accent" data-sheet="back">Move back to To-dos</button>'}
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
        const tabButton = event.target.closest('[data-tab]');
        if (tabButton) { tab = tabButton.dataset.tab === 'done' ? 'done' : 'todo'; render(); return; }
        const button = event.target.closest('[data-task-act]');
        if (!button) return;
        const card = button.closest('[data-task]');
        if (!card || finishing.has(card.dataset.task)) return;   // on its way to Done
        const id = card.dataset.task;
        if (button.dataset.taskAct === 'check') {
            if (isDone(find(id))) setStatus(id, 'todo');
            else finish(id);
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
        // detail, href, done, noTranslate }.
        setTraining(info) {
            training = { ...info };
            render();
        }
    };

    loadCache();
    render();
    fetchDay().catch(() => { /* stays on this browser's copy */ });
})();
