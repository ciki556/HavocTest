// The full achievement list, yours or someone else's (?u=<handle>). The profile
// only shows the newest and the next one, and links here for the rest.
// HAVOC layout (Floodlight II): your own list opens on the one you are closest
// to, then the tally, Earned (newest first) and Still to earn (grouped). Every
// row opens a sheet. ?new=<key> (the achievement toast links here) plays the
// unlock on that row once.
(function () {
    const db = window.broteinSupabase;
    const UI = window.HavocUI || null;
    const $ = (id) => document.getElementById(id);

    const TICKS_MAX = 30;   // up to this many steps, progress is drawn as one frame per step
    const SKELETON_ROWS = 6;
    const WORKOUT = ['Start today’s workout', '/html/workout.html'];

    const GROUPS = [
        { id: 'streak', title: 'Streak' },
        { id: 'training', title: 'Training' },
        { id: 'plans', title: 'Plans' },
        { id: 'body', title: 'Food and body' },
        { id: 'gyms', title: 'Gyms' },
        { id: 'account', title: 'Your account' }
    ];

    // The catalogue itself (titles, notes) comes from xp-system.js; this adds the
    // medal, the group it is listed under, what can be counted and where to go.
    const META = {
        first_workout_plan: { icon: 'barbell', group: 'plans', go: ['Build a plan', '/html/workout-builder.html'] },
        first_food_plan: { icon: 'forkKnife', group: 'plans', go: ['Build my food plan', '/html/food-plan.html'] },
        both_plans: { icon: 'target', group: 'plans', go: ['Build my food plan', '/html/food-plan.html'] },
        workouts_10: { icon: 'barbell', group: 'training', count: ['workouts', 10], go: WORKOUT },
        workouts_100: { icon: 'trophy', group: 'training', count: ['workouts', 100], go: WORKOUT },
        two_full_weeks: { icon: 'calendar', group: 'training', go: ['Open my plan', '/html/my-plans.html'] },
        perfect_month: { icon: 'calendarStar', group: 'training', go: ['Open my plan', '/html/my-plans.html'] },
        comeback: { icon: 'swap', group: 'training' },
        first_weight: { icon: 'trendUp', group: 'body', go: ['Weigh in', '/html/calendar.html'] },
        weight_4_weeks: { icon: 'trendUp', group: 'body', go: ['Weigh in', '/html/calendar.html'] },
        meals_tracked: { icon: 'forkKnife', group: 'body', go: ['Open my food plan', '/html/food-plan.html'] },
        rated_5_gyms: { icon: 'star', group: 'gyms', count: ['ratings', 5], go: ['Find gyms to rate', '/html/gym-finder.html'] },
        favourite_gym: { icon: 'mapPin', group: 'gyms', go: ['Pick my gym', '/html/gym-finder.html'] },
        variety_3_goals: { icon: 'star', group: 'plans', go: ['Build a plan', '/html/workout-builder.html'] },
        profile_complete: { icon: 'user', group: 'account', go: ['Fill in my profile', '/html/settings.html'] },
        supporter: { icon: 'heart', group: 'account', go: ['See Premium', '/html/upgrade.html'] },
        one_year: { icon: 'hourglass', group: 'account' },
        streak_7: { icon: 'flame', group: 'streak', count: ['streak', 7], go: WORKOUT },
        streak_30: { icon: 'flame', group: 'streak', count: ['streak', 30], go: WORKOUT },
        streak_100: { icon: 'flame', group: 'streak', count: ['streak', 100], go: WORKOUT },
        streak_365: { icon: 'flame', group: 'streak', count: ['streak', 365], go: WORKOUT },
        shield_saved: { icon: 'shield', group: 'streak', go: ['Get a streak saver', '/html/shop.html'] }
    };
    const metaOf = (key) => META[key] || { icon: 'medal', group: 'account' };

    const params = new URLSearchParams(location.search);
    // The handle in the address bar, if there is one.
    const wanted = (params.get('u') || '').trim().replace(/^@/, '');
    // ?new=<key>: an achievement just earned.
    const freshKey = (params.get('new') || '').trim();

    // ---- helpers ------------------------------------------------------------
    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);
    function fill(template, values) {
        return t(template).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
    }
    function esc(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }
    const icon = (name) => (window.FL_ICON ? window.FL_ICON(name) : '');
    const num = (n) => (UI ? UI.fmt(n) : String(n));

    function catalogue() {
        return (window.BroteinXP && window.BroteinXP.ACHIEVEMENTS) || [];
    }

    // DD/MM this year, DD/MM/YYYY otherwise (or always with the year).
    function when(date, withYear) {
        if (!(date instanceof Date) || isNaN(date.getTime())) return '';
        const dayMonth = String(date.getDate()).padStart(2, '0') + '/' + String(date.getMonth() + 1).padStart(2, '0');
        if (!withYear && date.getFullYear() === new Date().getFullYear()) return dayMonth;
        return dayMonth + '/' + date.getFullYear();
    }

    // How far you are towards a countable one, or null when it cannot be counted.
    function have(key, facts) {
        const rule = metaOf(key).count;
        if (!rule || !facts) return null;
        const fact = facts[rule[0]];
        if (typeof fact !== 'number' || !Number.isFinite(fact)) return null;
        return Math.min(Math.max(0, fact), rule[1]);
    }

    function medal(key, kind) {
        return `<span class="ach-medal is-${kind}" aria-hidden="true">${icon(metaOf(key).icon)}${kind === 'locked' ? `<i class="ach-lock">${icon('lock')}</i>` : ''}</span>`;
    }

    // Progress: a frame per step (a film strip) up to 30, a bar above that.
    function progress(item, got, need) {
        const text = fill('{done} of {total}', { done: num(got), total: num(need) });
        const aria = ` role="progressbar" aria-label="${esc(fill('Progress to {title}', { title: t(item.title) }))}" aria-valuemin="0" aria-valuemax="${need}" aria-valuenow="${got}" aria-valuetext="${esc(text)}"`;
        if (need > TICKS_MAX) {
            return `<div class="ach-prog"><div class="ach-bar"${aria}><i style="width:${Math.round(got / need * 100)}%"></i></div><p class="ach-prog-text" data-no-translate>${esc(text)}</p></div>`;
        }
        let cells = '';
        for (let i = 0; i < need; i += 1) {
            cells += `<i class="${i < got ? 'is-on' : i === got ? 'is-next' : ''}"></i>`;
        }
        return `<div class="ach-prog"><div class="ach-ticks" style="--n:${need}"${aria}>${cells}</div><p class="ach-prog-text" data-no-translate>${esc(text)}</p></div>`;
    }

    // ---- states -------------------------------------------------------------
    const STATES = ['achLoading', 'guestCard', 'missingCard', 'errorCard'];
    const LIST_PARTS = ['achHero', 'achWho', 'achTitle', 'achTally', 'achLists'];

    function show(which) {
        STATES.forEach((id) => { $(id).hidden = id !== which; });
        if (which !== 'list') {
            LIST_PARTS.forEach((id) => { $(id).hidden = true; });
            $('achTop').classList.remove('is-over');
            if (which !== 'achLoading') watchTitle();
        }
    }

    // The small top title shows once the big heading on screen scrolls away.
    // havoc-ui.js wires this once at load, when every heading here is still
    // hidden, so the page watches whichever heading the current state shows.
    let titleWatch = null;
    function watchTitle() {
        const small = $('achTopTitle');
        if (titleWatch) titleWatch.disconnect();
        // havoc-ui.js's own watcher (wired to a heading that is still hidden at
        // load) also toggles is-on, so this page shows the title by ach-on only.
        small.classList.remove('ach-on');
        const big = ['achNextTitle', 'achWhoName', 'pageTitle', 'achGuestH', 'achMissingH']
            .map($).find((el) => el && el.getClientRects().length > 0)
            || document.querySelector('#errorCard:not([hidden]) h1');
        if (!big || !('IntersectionObserver' in window)) return;
        const bar = $('achTop');
        // The bar's own bottom edge is the line (havoc-ui.js): it turns solid as the heading
        // starts to slide under it.
        const kit = window.HavocUI || {};
        const margin = kit.barClear ? kit.barClear(bar) : '-64px 0px 0px 0px';
        titleWatch = new IntersectionObserver((entries) => {
            const entry = entries[entries.length - 1];
            const under = kit.isUnderBar ? kit.isUnderBar(entry) : !entry.isIntersecting;
            small.classList.toggle('ach-on', under && !entry.isIntersecting);
            bar.classList.toggle('is-stuck', under && bar.classList.contains('is-over'));
        }, { rootMargin: margin, threshold: [0, 1] });
        titleWatch.observe(big);
    }

    // ---- the page -----------------------------------------------------------
    let view = null;   // { map, earned, facts, own, tone }

    function earnedRow(item) {
        const date = when(item.at);
        return `<li><button class="k-row ach-row" type="button" data-ach="${esc(item.key)}">${medal(item.key, view.tone)}
            <span class="k-row-text"><b>${esc(t(item.title))}</b><span>${esc(t(item.note))}</span></span>
            <span class="k-row-end">${date ? `<span class="ach-date ${view.tone === 'you' ? 'is-you' : 'is-them'}" data-no-translate>${esc(date)}</span>` : ''}</span></button></li>`;
    }

    function lockedRow(item) {
        const meta = metaOf(item.key);
        const got = view.own ? have(item.key, view.facts) : null;
        // Goal reached but not stamped yet (claim failed): no "7 of 7" on a locked row.
        const end = got && got < meta.count[1] ? `<span class="ach-date" data-no-translate>${esc(fill('{done} of {total}', { done: num(got), total: num(meta.count[1]) }))}</span>` : '';
        return `<li><button class="k-row ach-row is-locked" type="button" data-ach="${esc(item.key)}">${medal(item.key, 'locked')}
            <span class="k-row-text"><b>${esc(t(item.title))}</b><span>${esc(t(item.note))}</span></span>
            <span class="k-row-end">${end}</span></button></li>`;
    }

    function renderLists() {
        const earned = view.earned;
        const earnedKeys = new Set(earned.map((item) => item.key));
        const locked = catalogue().filter((item) => !earnedKeys.has(item.key));

        let html = `<section class="k-section" aria-labelledby="earnedHeading">
            <div class="k-section-head"><h2 id="earnedHeading">Earned</h2><span class="k-aside" data-no-translate>${earned.length}</span></div>
            ${earned.length
                ? `<ul class="k-list">${earned.map(earnedRow).join('')}</ul>`
                : `<p class="k-small ach-none">${esc(view.own ? t('Nothing yet. They unlock as you train.') : t('Nothing earned yet.'))}</p>`}
        </section>`;

        if (locked.length) {
            // Grouped; anything the groups do not know goes under the last one.
            const known = new Set(GROUPS.map((g) => g.id));
            const groupOf = (item) => (known.has(metaOf(item.key).group) ? metaOf(item.key).group : 'account');
            html += `<section class="k-section" aria-labelledby="lockedHeading">
                <div class="k-section-head"><h2 id="lockedHeading">Still to earn</h2><span class="k-aside" data-no-translate>${locked.length}</span></div>
                ${GROUPS.map((g) => {
                    const rows = locked.filter((item) => groupOf(item) === g.id);
                    if (!rows.length) return '';
                    return `<h3 class="ach-group">${esc(t(g.title))}</h3><ul class="k-list">${rows.map(lockedRow).join('')}</ul>`;
                }).join('')}
            </section>`;
        }
        $('achLists').innerHTML = html;
        $('achLists').hidden = false;
    }

    function renderTally() {
        const all = catalogue().length;
        const n = view.earned.length;
        const percent = all ? Math.round((n / all) * 100) : 0;
        $('tallyCount').textContent = String(n);
        $('tallyOf').textContent = ' ' + fill('of {n}', { n: all });
        $('tallyFill').style.width = percent + '%';
        $('tallyTrack').setAttribute('aria-valuenow', String(percent));
        $('tallyTrack').classList.toggle('is-them', view.tone === 'them');
        $('achTally').hidden = false;
    }

    function renderHero() {
        const XP = window.BroteinXP;
        const next = XP && typeof XP.nextUp === 'function' ? XP.nextUp(view.map, view.facts) : null;
        if (!next) {
            // Everything earned: a plain title instead.
            $('achTitle').hidden = false;
            return;
        }
        const item = catalogue().find((a) => a.key === next.key) || next;
        const meta = metaOf(next.key);
        const counted = next.have != null && next.need;
        const left = counted ? next.need - next.have : 0;
        let line = esc(t(item.note)) + '.';
        if (counted && meta.count && meta.count[0] === 'streak' && left === 1) {
            line += ` <span class="muted">${esc(t('Train today and it is yours.'))}</span>`;
        } else if (counted && left > 0) {
            line += ` <span class="muted">${esc(fill('{n} to go.', { n: num(left) }))}</span>`;
        }
        $('achNextTitle').textContent = t(item.title);
        $('achNextLine').innerHTML = line;
        $('achNextProgress').innerHTML = counted && next.have > 0 ? progress(item, next.have, next.need) : '';
        const go = meta.go || WORKOUT;
        $('achNextCta').textContent = t(go[0]);
        $('achNextCta').setAttribute('href', go[1]);
        $('achHero').hidden = false;
        $('achTop').classList.add('is-over');
        if (UI) UI.paintScenes($('achHero'));
    }

    function renderWho(person) {
        const name = String(person.name || '').trim();
        const shown = name || '@' + person.username;
        const streakRaw = person.streak_current != null ? person.streak_current : (person.streak && person.streak.current);
        const streak = Number(streakRaw) || 0;
        document.title = `HAVOC | ${shown}'s achievements`;
        // avatars.js paints this face: only our own photos, not reported ones, the drawn face otherwise.
        const initial = shown.replace(/^@/, '').charAt(0) || '?';
        $('achWhoAv').innerHTML = `<span class="k-av is-them" style="--av:64px" data-avatar="${esc(person.username || '')}" data-avatar-url="${esc(person.avatar_url || '')}" aria-hidden="true">${esc(initial)}</span>`;
        $('achWhoName').textContent = shown;
        // With no name the heading already shows the @handle: the small line keeps only the streak.
        const streakText = streak ? fill('{n} day streak', { n: num(streak) }) : '';
        $('whose').textContent = name ? '@' + person.username + (streakText ? ', ' + streakText : '') : streakText;
        $('whose').hidden = !$('whose').textContent;
        $('achTopTitle').textContent = shown;
        $('achBack').setAttribute('href', `/html/profile.html?u=${encodeURIComponent(person.username)}`);
        $('achBack').setAttribute('aria-label', t('Back to their profile'));
        $('achWho').hidden = false;
    }

    function render(achievements, person, facts) {
        const XP = window.BroteinXP;
        const map = achievements || {};
        view = {
            map,
            earned: XP ? XP.earnedList(map) : [],
            facts: facts || {},
            own: !person,
            tone: person ? 'them' : 'you'
        };
        show('list');
        $('achLoading').hidden = true;

        if (person) {
            renderWho(person);
        } else {
            document.title = 'HAVOC | Achievements';
            $('achTopTitle').textContent = t('Your achievements');
            $('achBack').setAttribute('href', '/html/dashboard.html');
            $('achBack').setAttribute('aria-label', t('Back to profile'));
            renderHero();
        }
        renderTally();
        renderLists();
        watchTitle();
        playFresh();
    }

    // The unlock on the row ?new= names: once per device, only when it is
    // really earned (the toast that links here comes after the server stamped it).
    function playFresh() {
        if (!view.own || !freshKey || !view.map[freshKey]) return;
        const row = document.querySelector(`[data-ach="${CSS.escape(freshKey)}"]`);
        if (!row || !window.HM || !UI || !UI.once('ach-new:' + freshKey)) return;
        window.HM.play('achievement-unlock', row);
    }

    // ---- the sheet ----------------------------------------------------------
    function openDetail(key) {
        const item = catalogue().find((a) => a.key === key);
        if (!item || !view) return;
        const meta = metaOf(key);
        const earnedItem = view.earned.find((e) => e.key === key);
        const kind = earnedItem ? view.tone : 'locked';
        let status;
        if (earnedItem) {
            const date = when(earnedItem.at, true);
            status = `<p class="ach-sheet-status ${view.tone === 'you' ? 'is-you' : 'is-them'}">${esc(date ? fill('Earned on {date}', { date }) : t('Earned'))}</p>`;
        } else if (view.own && meta.count && have(key, view.facts) != null && have(key, view.facts) >= meta.count[1]) {
            // Goal reached but the server has not stamped it yet (claim failed).
            status = `<p class="ach-sheet-status">${esc(t('Almost there. It unlocks on your next visit.'))}</p>`;
        } else if (view.own && meta.count && have(key, view.facts) != null) {
            status = progress(item, have(key, view.facts), meta.count[1]);
        } else {
            status = `<p class="ach-sheet-status">${esc(t('Not earned yet.'))}</p>`;
        }
        const action = !earnedItem && view.own && meta.go
            ? `<a class="k-cta" href="${esc(meta.go[1])}">${esc(t(meta.go[0]))}</a>`
            : `<button class="k-btn is-block" type="button" data-k-close="sheetAch">${esc(t('Close'))}</button>`;
        $('sheetAchBody').innerHTML = `${medal(key, kind)}
            <h2 class="ach-sheet-title" id="sheetAchTitle">${esc(t(item.title))}</h2>
            <p class="ach-sheet-note">${esc(t(item.note))}.</p>${status}${action}`;
        if (UI) UI.openSheet('sheetAch');
    }

    document.addEventListener('click', (event) => {
        const row = event.target.closest('[data-ach]');
        if (row) openDetail(row.getAttribute('data-ach'));
    });

    // ---- loading ------------------------------------------------------------
    // What the hero can count from: every read is optional; a failure leaves the
    // fact out and the hero falls back to the first one not earned.
    async function readFacts(uid) {
        // Each read is started inside settle(), so even one that throws straight
        // away (not just one that rejects) only leaves its fact out.
        const settle = (makeRequest) => Promise.resolve().then(makeRequest).catch((error) => ({ data: null, error }));
        const [countRes, ratingsRes, streakRes] = await Promise.all([
            settle(() => db.from('calendar_logs').select('log_date', { count: 'exact', head: true }).eq('user_id', uid).eq('workout_done', true)),
            settle(() => db.from('gym_ratings').select('gym_osm_id').eq('user_id', uid)),
            settle(() => (window.BroteinStreak ? window.BroteinStreak.mine() : null))
        ]);
        const streak = streakRes && !streakRes.error ? streakRes : null;
        const facts = {};
        if (countRes && !countRes.error) {
            if (typeof countRes.count === 'number') facts.workouts = countRes.count;
            else if (Array.isArray(countRes.data)) facts.workouts = countRes.data.length;
        }
        if (ratingsRes && !ratingsRes.error && Array.isArray(ratingsRes.data)) facts.ratings = ratingsRes.data.length;
        if (streak) facts.streak = Number(streak.current) || 0;
        return facts;
    }

    function showError(message) {
        const text = wanted ? t('Could not load that profile.') : t('Could not load your achievements.');
        $('achErrorBanner').innerHTML = `${icon('warning')}<span>${esc(text)} ${esc(t('Check your connection and try again.'))}</span>`;
        if (message) console.error('Achievements failed to load:', message);
        show('errorCard');
    }

    async function load() {
        show('achLoading');
        if (!db) return show('guestCard');

        const { data: { session } } = await db.auth.getSession();
        if (!session) return show('guestCard');

        if (wanted) {
            const { data, error } = await db.rpc('public_profile', { p_username: wanted });
            if (error) {
                show('missingCard');
                $('missingNote').textContent = fill('Could not load that profile: {message}', { message: error.message });
                return;
            }
            if (!data) {
                show('missingCard');
                $('missingNote').textContent = fill('Nobody goes by @{name}.', { name: wanted });
                return;
            }
            // Your own handle in the address bar is just your own list.
            if (!data.is_self) return render(data.achievements, data, null);
        }

        // Stamp anything newly earned (e.g. one_year) before showing the list.
        await window.BroteinXP?.claim();

        const uid = session.user.id;
        const factsRequest = readFacts(uid);
        const { data, error } = await db.from('profiles')
            .select('achievements').eq('id', uid).maybeSingle();
        if (error) return showError(error.message);
        if (!data) return show('guestCard');
        render(data.achievements, null, await factsRequest);
    }

    let loading = false;
    async function start() {
        if (loading) return;
        loading = true;
        const retry = $('achRetry');
        retry.disabled = true;
        retry.setAttribute('aria-busy', 'true');
        try {
            await load();
        } catch (error) {
            showError(error && error.message ? error.message : String(error));
        } finally {
            loading = false;
            retry.disabled = false;
            retry.removeAttribute('aria-busy');
        }
    }

    // ---- boot ---------------------------------------------------------------
    $('achBack').innerHTML = icon('caretLeft');
    $('sheetAchX').innerHTML = icon('x');
    $('achGuestIcon').innerHTML = icon('medal');
    $('achMissingIcon').innerHTML = icon('user');
    let skel = '';
    for (let i = 0; i < SKELETON_ROWS; i += 1) {
        skel += `<div class="k-skel-row"><span class="k-skel k-skel-disc"></span><span class="k-skel-text">
            <span class="k-skel k-skel-line" style="width:${36 + (i * 7) % 24}%"></span>
            <span class="k-skel k-skel-line" style="width:${58 + (i * 11) % 30}%"></span></span></div>`;
    }
    $('achSkel').innerHTML = skel;
    $('achRetry').addEventListener('click', start);

    // i18n.js is deferred: wait for it so composed text is drawn translated.
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start, { once: true });
    } else {
        start();
    }
})();
