// The logged-in home: the top bar (greeting, date, bell, face), today's tasks
// (training first, drawn by tasks.js) and your streak, then your friends'
// feed. Social interactions come from social-feed.js, the rail from rail.js;
// this file draws the top bar and works out today's training and the streak.
(function () {
    const db = window.broteinSupabase;
    const $ = (id) => document.getElementById(id);

    function dayKey(date) {
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    }

    // Monday of this week, at midnight.
    function mondayOf(date) {
        const monday = new Date(date);
        monday.setHours(0, 0, 0, 0);
        monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
        return monday;
    }

    // The time of day and your first name, drawn as two lines at the top
    // ("Good morning," small, the name large).
    function greeting(name) {
        const hour = new Date().getHours();
        const part = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
        const first = String(name || '').trim().split(/\s+/)[0];
        return { part, first };
    }

    // A session moved in the calendar is a snapshot from the day it was moved,
    // so exercise swaps saved since then are laid over it (plan-engine.js).
    function withPlanSwaps(session, planRow) {
        // Even with no swaps left, a snapshot taken while one was on goes back
        // to the plan's own lines.
        if (!session || typeof applyExerciseSwaps !== 'function') return session;
        if (typeof liveMovedSession === 'function') return liveMovedSession(session, planRow);
        return applyExerciseSwaps(session, (planRow && planRow.exercise_swaps) || null);
    }

    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);

    // Text with numbers in it, translated as a whole (i18n.js matches whole
    // strings, so "Day 2 of 4" is built from "Day {n} of {total}").
    function fill(template, values) {
        return t(template).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
    }

    function setTraining(info) {
        if (window.BroteinTasks) window.BroteinTasks.setTraining(info);
    }

    // i18n.js is deferred, so it may not have run yet when the plan answers
    // come back (at once, from a cache): wait for it. Redrawn when the
    // language changes, since the text has numbers filled in.
    const ready = new Promise((resolve) => {
        if (document.readyState !== 'loading') resolve();
        else document.addEventListener('DOMContentLoaded', resolve, { once: true });
    });
    let lastTraining = null;
    let lastStreak;
    // i18n.js is deferred, so its own languagechange listener (the one that
    // switches the translations) runs after this one: redraw once it has.
    document.addEventListener('languagechange', () => setTimeout(() => {
        if (lastTraining) renderTraining(...lastTraining);
        if (lastStreak !== undefined) drawStreakBadge();
        drawHello();
        drawCrew();
    }));

    // This week, Monday to Sunday, as the plan lays it out after any moves in
    // the calendar: each day's session (none on a rest day), its number in
    // the plan, and whether a workout was logged that day. A plan made this
    // week asked nothing of the days before it was made, so one of those
    // without a workout has no session (a dot, not a missed day).
    function weekOf(planRow, overrides, doneDays, moves) {
        const schedule = weeklyScheduleFromRow(planRow, overrides);
        const monday = mondayOf(new Date());
        const todayKey = dayKey(new Date());
        const made = new Date(planRow.created_at);
        const madeKey = Number.isNaN(made.getTime()) ? '' : dayKey(made);
        return schedule.map((slot, i) => {
            const date = new Date(monday);
            date.setDate(monday.getDate() + i);
            const key = dayKey(date);
            const day = { date, today: key === todayKey, past: key < todayKey, done: doneDays.has(key), session: null, number: null, moved: false };
            if (key < madeKey && !day.done) return day;
            // A session moved in the calendar lands on a rest day, and the day
            // it came from is free. It keeps its number from the plan.
            const movedIn = moves.find((m) => m.rescheduled_date === key && m.session_data);
            if (movedIn) {
                const movedTitle = movedIn.session_data.baseTitle || movedIn.session_data.title;
                const same = schedule.find((s) => s.type === 'training' && (s.session.baseTitle || s.session.title) === movedTitle);
                return { ...day, session: withPlanSwaps(movedIn.session_data, planRow), number: same ? same.dayNumber : null, moved: true };
            }
            if (slot.type !== 'training' || moves.some((m) => m.original_date === key)) return day;
            return { ...day, session: slot.session, number: slot.dayNumber };
        });
    }

    // What today asks of you, as the first task: the session, a rest day or
    // "build a plan", with this week's days under it.
    function renderTraining(planRow, overrides, doneDays, moves) {
        lastTraining = [planRow, overrides, doneDays, moves];
        if (!planRow) {
            setTraining({ kind: 'none', title: 'No plan yet', detail: 'Answer nine questions and your week is built for you.', href: '/html/plan.html', done: false });
            return;
        }
        // Day titles stay English: some ('Legs', 'Arms', 'Back') match words
        // i18n.js translates elsewhere, and a half-translated week reads worse.
        const named = (session) => String(session.title || '');
        const lang = window.BroteinI18n ? window.BroteinI18n.getLanguage() : undefined;
        const weekday = (date) => date.toLocaleDateString(lang, { weekday: 'long' });
        const days = weekOf(planRow, overrides, doneDays, moves);
        const index = days.findIndex((day) => day.today);
        const today = days[index];
        // The row of days on the card (drawn by tasks.js). A session without
        // a number (moved from an older plan) shows its first letter.
        const week = days.map((day) => ({
            short: day.date.toLocaleDateString(lang, { weekday: 'short' }),
            long: weekday(day.date),
            label: day.session ? String(day.number || named(day.session).charAt(0).toUpperCase()) : '',
            title: day.session ? named(day.session) : '',
            session: Boolean(day.session),
            done: day.done,
            today: day.today,
            past: day.past
        }));
        if (!today.session) {
            const next = days.slice(index + 1).find((day) => day.session);
            setTraining({
                kind: 'rest',
                title: 'Rest day',
                detail: next ? fill('Next: {session}, {day}', { session: named(next.session), day: weekday(next.date) }) : 'Recovery is part of the plan.',
                href: '/html/calendar.html',
                done: false,
                week
            });
            return;
        }
        const session = today.session;
        setTraining({
            kind: 'training',
            title: session.title,
            exercises: (session.exercises || []).map((line) => parseExerciseLine(line).name),
            noTranslate: true,
            kicker: today.moved ? 'Moved here' : fill('Day {n} of {total}', { n: today.number, total: planRow.days }),
            detail: today.done ? 'Workout done'
                : session.minutes ? fill('{n} exercises, {m} min', { n: session.exercises.length, m: session.minutes })
                : fill('{n} exercises', { n: session.exercises.length }),
            href: '/html/workout.html',
            done: today.done,
            week
        });
    }

    // ---- the top of Home ---------------------------------------------------
    // The greeting in two lines (the time of day small, your first name
    // large), today's date in a pill that opens the Calendar, the bell and
    // your face. Once the name has gone under the top edge a compact bar
    // drops in: the name, the date, your streak, the bell and a small face.
    const bar = $('helloBar');
    let helloName;   // undefined until the profile has answered
    // appearance.js sets the page's language before paint; i18n.js keeps it.
    const locale = () => document.documentElement.lang || undefined;

    function drawGreeting() {
        const { part, first } = greeting(helloName);
        // i18n.js translates the small line by itself; a name never is.
        // Without a name the time of day is the big line.
        $('helloSmall').textContent = `${part},`;
        $('helloSmall').hidden = !first && helloName !== undefined;
        $('helloName').textContent = first || (helloName === undefined ? '' : t(part));
        $('barName').textContent = $('helloName').textContent;
        fitName();
    }

    // A long name steps down a size, then two, so it stays on one line.
    function fitName() {
        const big = $('helloName');
        const over = () => big.scrollWidth > big.clientWidth + 1;
        big.classList.remove('is-long', 'is-longer');
        if (over()) big.classList.add('is-long');
        if (over()) big.classList.add('is-longer');
    }

    function drawDate() {
        const now = new Date();
        const long = `${now.toLocaleDateString(locale(), { weekday: 'long' })} ${dayMonth(now)}`;
        $('helloDateText').textContent = long;
        $('helloDate').setAttribute('aria-label', `${long}. ${t('Open the calendar')}`);
        $('barDate').textContent = `${now.toLocaleDateString(locale(), { weekday: 'short' })} ${dayMonth(now)}`;
    }

    // Dates read day/month everywhere: 27/10.
    function dayMonth(date) {
        return String(date.getDate()).padStart(2, '0') + '/' + String(date.getMonth() + 1).padStart(2, '0');
    }

    // Your streak in the compact bar, the flame and the count, from the same
    // answer as the streak card. Tapping it opens the card's sheet.
    function drawStreakChip() {
        const chip = $('barStreak');
        const current = Number(lastStreak && lastStreak.current) || 0;
        chip.hidden = !current;
        if (!current) return;
        $('barFlame').innerHTML = window.BroteinStreak.tierIcon(current);
        $('barCount').textContent = String(current);
        chip.setAttribute('aria-label', fill('{n}-day streak. What each day means', { n: current }));
    }
    $('barStreak').addEventListener('click', (event) => {
        if (lastStreak) window.BroteinStreak.openSheet(lastStreak, event.currentTarget);
    });

    function drawHello() {
        drawDate();
        drawGreeting();
        drawStreakChip();
        // rail.js puts data-avatar on the face, and i18n.js leaves those
        // alone, so its label is translated here.
        $('topAvatar').setAttribute('aria-label', t('Your profile'));
        $('topAvatar').title = t('Your profile');
    }

    // The small face copies the big one, which rail.js fills in and
    // avatars.js draws (the initials stay until it has).
    function copyFace() {
        const face = $('topAvatar');
        const small = $('barAvatar');
        if (!face.dataset.avatar || small.dataset.avatar === face.dataset.avatar) return;
        if (!face.querySelector('svg')) small.textContent = face.textContent;
        small.dataset.avatar = face.dataset.avatar;
    }
    new MutationObserver(copyFace).observe($('topAvatar'), { attributes: true, attributeFilter: ['data-avatar'] });

    // The compact bar is in once the big name has gone under it. While the
    // page is still opening it comes in without the slide, so a page that
    // opens scrolled has it there on the first frame.
    let barInset = 0;   // the bar's own padding for the notch
    function measureBar() {
        barInset = parseFloat(getComputedStyle(bar).paddingTop) || 0;
    }
    function compact() {
        const on = $('helloName').getBoundingClientRect().bottom < barInset + 40;
        if (on === bar.classList.contains('is-on')) return;
        bar.classList.toggle('is-on', on);
        bar.setAttribute('aria-hidden', String(!on));
    }
    // Scroll events come once a frame, so the bar is right in the frame that
    // first shows the new position.
    window.addEventListener('scroll', () => {
        compact();
        if (isBellOpen()) placeBell();
    }, { passive: true });
    window.addEventListener('resize', () => {
        measureBar();
        fitName();
        compact();
        if (isBellOpen()) placeBell();
    });
    // A moment after load, once the browser has put back where you were.
    window.addEventListener('load', () => setTimeout(() => bar.classList.remove('is-instant'), 250));
    if (document.fonts) document.fonts.ready.then(() => { fitName(); compact(); });
    $('helloTop').addEventListener('click', () => {
        const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        window.scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' });
    });

    // ---- the bell -----------------------------------------------------------
    // social-feed.js fills #notificationsList and keeps polling it; the bell
    // shows it in a panel that drops from whichever top bar is showing. The
    // dot is on while the newest notification is newer than the newest one
    // there was when you last opened the panel. That is kept per member in
    // this browser only; the server knows nothing about it.
    const pop = $('bellPop');
    const list = $('notificationsList');
    const bells = Array.from(document.querySelectorAll('.hello-bell'));
    let seenKey = '';    // set once the session is known
    let seenBefore = 0;  // the newest you had seen when the panel last opened
    let dotShown = false;
    let opener = null;

    const isBellOpen = () => pop.classList.contains('is-open');
    function readSeen() {
        try { return Number(localStorage.getItem(seenKey)) || 0; } catch (error) { return 0; }
    }
    function writeSeen(at) {
        try { localStorage.setItem(seenKey, String(at)); } catch (error) { /* private mode: the dot comes back next visit */ }
    }
    function sentAt(row) {
        const time = row.querySelector('time[datetime]');
        return time ? Date.parse(time.getAttribute('datetime')) || 0 : 0;
    }

    function drawDot() {
        if (!seenKey) return;
        const rows = Array.from(list.querySelectorAll('.notification-item'));
        const newest = rows.reduce((max, row) => Math.max(max, sentAt(row)), 0);
        // Open, you are looking at them: they count as seen as they arrive.
        if (isBellOpen() && newest > readSeen()) writeSeen(newest);
        // In the panel, a dot on each one that came since you last looked.
        rows.forEach((row) => row.classList.toggle('is-new', sentAt(row) > seenBefore));
        const fresh = !isBellOpen() && newest > readSeen();
        if (fresh === dotShown) return;
        dotShown = fresh;
        bells.forEach((bell) => {
            bell.querySelector('.bell-dot').hidden = !fresh;
            bell.setAttribute('aria-label', fresh ? 'New notifications' : 'Notifications');
        });
    }
    new MutationObserver(drawDot).observe(list, { childList: true });

    // The panel hangs from the bottom of the top bar (a little below the date
    // when the big greeting shows) and stops above the phone's bottom bar,
    // when there is one.
    function placeBell() {
        const compactOn = bar.classList.contains('is-on');
        // (Under the compact bar it tucks 1 px up, so the two hairlines are one.)
        const edge = (compactOn ? bar : $('hello')).getBoundingClientRect().bottom + (compactOn ? -1 : 12);
        const nav = document.querySelector('.shell > nav');
        const box = nav ? nav.getBoundingClientRect() : null;
        pop.style.setProperty('--bell-top', `${Math.max(0, Math.round(edge))}px`);
        pop.style.setProperty('--bell-below', `${box && box.height ? Math.max(0, Math.round(window.innerHeight - box.top)) : 0}px`);
    }

    function setBell(open) {
        if (open === isBellOpen()) return;
        if (open) {
            placeBell();
            seenBefore = seenKey ? readSeen() : 0;
        }
        pop.classList.toggle('is-open', open);
        document.documentElement.classList.toggle('bell-open', open);
        bells.forEach((bell) => bell.setAttribute('aria-expanded', String(open)));
        drawDot();
        if (open) $('notificationPanel').focus({ preventScroll: true });
    }

    bells.forEach((bell) => bell.addEventListener('click', () => {
        opener = bell;
        setBell(!isBellOpen());
    }));
    // A tap outside the panel closes it, and so does following a link in it.
    // It listens on the way down: on a computer page-transition.js stops a
    // click on a link to another page before it gets back up to the document.
    document.addEventListener('click', (event) => {
        if (!isBellOpen() || event.target.closest('.hello-bell')) return;
        if (!event.target.closest('.bell-card') || event.target.closest('a')) setBell(false);
    }, { capture: true });
    // An iPhone only sends a tap's click to something that listens for it
    // itself, so the dimmed page gets its own, as rail.js does for Tools.
    pop.addEventListener('click', (event) => {
        if (event.target === pop) setBell(false);
    });
    // Coming back with the Back button: the panel is shut.
    window.addEventListener('pageshow', () => setBell(false));
    // Mark all read: the dots on the rows go too. (Opening the panel already
    // counted them as seen, so the bell's own dot is off by now.)
    $('bellMark').addEventListener('click', () => {
        seenBefore = readSeen();
        drawDot();
    });
    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || !isBellOpen()) return;
        setBell(false);
        if (opener) opener.focus({ preventScroll: true });
    });

    drawHello();
    copyFace();
    measureBar();
    compact();
    // i18n.js is deferred: once it has run, the bits drawn with t() again.
    ready.then(drawHello);

    // ---- friends who trained today (top bar) --------------------------------
    // Their faces and a count beside the bell, from friends_trained_today
    // (supabase/friends-trained-migration.sql). Nothing shows until one has
    // trained, or before that update. Tapping it opens a sheet naming them.
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const firstName = (person) => String(person.name || '').trim().split(/\s+/)[0] || person.username;
    const initialsOf = (person) => {
        const parts = String(person.name || person.username || '').trim().split(/\s+/).filter(Boolean);
        return parts.length ? (parts[0][0] + (parts[1] ? parts[1][0] : '')).toUpperCase() : '?';
    };
    const crewFace = (person) => `<span class="av" data-avatar="${escapeHtml(person.username)}" data-avatar-url="${escapeHtml(person.avatar_url || '')}" aria-hidden="true">${escapeHtml(initialsOf(person))}</span>`;
    let crew = [];

    async function loadCrew() {
        const { data, error } = await db.rpc('friends_trained_today', { p_today: dayKey(new Date()) });
        if (error) {
            if (error.code !== 'PGRST202') console.warn('Could not load who trained today:', error.message);
            return;
        }
        crew = Array.isArray(data) ? data : [];
        drawCrew();
    }

    function drawCrew() {
        const chip = $('helloCrew');
        if (!chip) return;
        chip.hidden = !crew.length;
        $('hello').classList.toggle('has-crew', crew.length > 0);
        if (!crew.length) return;
        const said = crew.length === 1
            ? fill('{name} trained today', { name: firstName(crew[0]) })
            : fill('{n} friends trained today', { n: crew.length });
        const [lead, ...rest] = said.split(' ');
        chip.innerHTML = `<span class="crew-faces">${crew.slice(0, 3).map(crewFace).join('')}</span><span data-no-translate><b>${escapeHtml(lead)}${crew.length > 1 ? ' ' + escapeHtml(rest.shift()) : ''}</b> ${escapeHtml(rest.join(' '))}</span>`;
        chip.setAttribute('aria-label', said);
    }

    let crewSheet = null;
    let crewOpener = null;
    function closeCrew() {
        if (!crewSheet || !crewSheet.classList.contains('is-open')) return;
        crewSheet.classList.remove('is-open');
        if (crewOpener && crewOpener.isConnected) crewOpener.focus();
        crewOpener = null;
    }
    function openCrew(opener) {
        if (!crewSheet) {
            crewSheet = document.createElement('div');
            crewSheet.className = 'sheet crew-sheet';
            crewSheet.setAttribute('role', 'dialog');
            crewSheet.setAttribute('aria-modal', 'true');
            crewSheet.setAttribute('aria-labelledby', 'crewTitle');
            crewSheet.innerHTML = '<div class="sheet-card" tabindex="-1"></div>';
            document.body.appendChild(crewSheet);
            // ui.js's drag down closes it the same way.
            crewSheet.querySelector('.sheet-card')._sheetDismiss = closeCrew;
            crewSheet.addEventListener('click', (event) => {
                if (event.target === crewSheet || event.target.closest('[data-sheet="close"]')) closeCrew();
            });
            document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeCrew(); });
        }
        const rows = crew.map((person) => `<li><a href="/html/profile.html?u=${encodeURIComponent(person.username)}">${crewFace(person)}<span><b data-no-translate>${escapeHtml(person.name || person.username)}</b><small data-no-translate>@${escapeHtml(person.username)}</small></span><i class="ph ph-caret-right" aria-hidden="true"></i></a></li>`).join('');
        const card = crewSheet.querySelector('.sheet-card');
        card.innerHTML = `<h2 id="crewTitle">Trained today</h2><p class="sub">Friends with a workout logged today.</p><ul class="crew-list">${rows}</ul><button type="button" class="btn quiet wide" data-sheet="close">Close</button>`;
        crewOpener = opener;
        crewSheet.classList.add('is-open');
        card.scrollTop = 0;
        card.focus({ preventScroll: true });
    }
    $('helloCrew').addEventListener('click', (event) => openCrew(event.currentTarget));

    async function start() {
        if (!db) return;
        const { data: { session } } = await db.auth.getSession();
        if (!session) return;   // gate.js is already sending them to log in
        const user = session.user;
        seenKey = `brotein-bell-seen:${user.id}`;
        drawDot();
        renderStreak();   // needs nothing below; asked for alongside it
        ready.then(loadCrew);   // the words need i18n.js

        const monday = mondayOf(new Date());
        const sunday = new Date(monday);
        sunday.setDate(monday.getDate() + 6);
        const [profileRes, planRes, logsRes, movesRes] = await Promise.all([
            db.from('profiles').select('name, training_day_overrides').eq('id', user.id).maybeSingle(),
            db.from('workout_plans').select('*').eq('user_id', user.id).maybeSingle(),
            // This week's workouts, for the row of days on the training card.
            db.from('calendar_logs').select('log_date, workout_done').eq('user_id', user.id)
                .gte('log_date', dayKey(monday)).lte('log_date', dayKey(sunday)),
            // Moves that land this week or later; one that left a day of this
            // week is among them.
            db.from('calendar_reschedules').select('original_date, rescheduled_date, session_data')
                .eq('user_id', user.id).gte('rescheduled_date', dayKey(monday))
        ]);

        const profile = profileRes.data || {};
        helloName = profile.name || user.user_metadata?.name || '';

        const doneDays = new Set((logsRes.data || []).filter((l) => l.workout_done).map((l) => l.log_date));
        const planRow = planRes.data || null;
        const overrides = Array.isArray(profile.training_day_overrides) ? profile.training_day_overrides : null;
        await ready;
        drawGreeting();
        compact();
        renderTraining(planRow, overrides, doneDays, movesRes.data || []);
    }

    // The streak, worked out on the server, on today's training card
    // (tasks.js draws it): the flame, the count and the savers, with what to
    // do about today as its tooltip. Tapping it opens the sheet that says
    // what each day was.
    async function renderStreak() {
        if (!window.BroteinStreak) return;
        const streak = await window.BroteinStreak.mine();
        // The numbers in the text need i18n.js.
        await ready;
        lastStreak = streak;
        drawStreakBadge();
        drawStreakChip();
    }

    function drawStreakBadge() {
        if (!window.BroteinTasks || !window.BroteinTasks.setStreak) return;
        const s = lastStreak;
        const open = s && (s.today === 'pending' || s.today === 'holiday');
        window.BroteinTasks.setStreak(s ? {
            current: Number(s.current) || 0,
            savers: (Number(s.shields) || 0) + (Number(s.savers) || 0),
            atRisk: s.today === 'pending' && Boolean(s.at_risk),
            risk: open ? window.BroteinStreak.riskText(s) : ''
        } : null);
    }

    // The streak on the training card opens the streak sheet, not the workout
    // the card links to. On the document in the capture phase, added before
    // page-transition.js adds its own there (on DOMContentLoaded), so it runs
    // first and that one never starts the move to the workout.
    document.addEventListener('click', (event) => {
        const mark = event.target.closest('#tasks [data-streak-open]');
        if (!mark) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (lastStreak) window.BroteinStreak.openSheet(lastStreak, $('trainingTask'));
    }, true);

    start();
})();
