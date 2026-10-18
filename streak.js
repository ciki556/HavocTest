// The streak. streak_for() on the server does all the counting from the logs;
// this only asks for the result and draws it. Load after supabase-client.js.
//
//   render()       the number, shields and eight weeks of days (profiles)
//   renderChain()  the number and the last fourteen days as a chain (the hub)
//   badge()        the flame beside someone's name: any element carrying
//                  data-tier="<username>" is filled in with that person's
//                  flame, the way avatars.js fills in faces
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
        { from: 365, level: 5, name: 'Eternal', img: 'streak-eternal.png' },
        { from: 100, level: 4, name: 'Inferno', img: 'streak-inferno.png' },
        { from: 30, level: 3, name: 'Blaze', img: 'streak-blaze.png' },
        { from: 7, level: 2, name: 'Flame', img: 'streak-flame.png' },
        { from: 1, level: 1, name: 'Ember', img: 'streak-ember.png' },
        { from: 0, level: 0, name: 'No streak yet', img: 'streak-ember.png' }
    ];
    const ADMIN = { level: 'admin', name: 'Admin', img: 'streak-admin.png' };
    const pic = (stage) => `<img src="${stage.img}?${PICS}" alt="" decoding="async">`;

    const STATE_LABEL = {
        done: 'Session done',
        rest: 'Rest day',
        missed: 'Missed',
        shield: 'Saved by a streak saver',
        holiday: 'On holiday',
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
                const title = label ? `${date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}: ${label}` : '';
                cells.push(`<i class="${state}"${title ? ` title="${escapeHtml(title)}"` : ''}></i>`);
            }
        }
        const holiday = (history || []).some((entry) => entry.s === 'holiday');
        return `<div class="streak-grid" role="img" aria-label="The last eight weeks, a column a week">${cells.join('')}</div>
            <ul class="streak-key" aria-hidden="true">
                <li><i></i>Trained</li><li><i class="rest"></i>Rest day</li><li><i class="shield"></i>Saved</li><li><i class="missed"></i>Missed</li>${holiday ? '<li><i class="holiday"></i>Holiday</li>' : ''}
            </ul>`;
    }

    // Streak savers held: the free ones earned every ten sessions plus the
    // ones bought in the shop. Nothing at all when there are none; your own
    // count links to the shop.
    function saversHtml(s, link) {
        const n = (Number(s.shields) || 0) + (Number(s.savers) || 0);
        if (!n) return '';
        const title = `${n === 1 ? 'One streak saver' : n + ' streak savers'}: a missed day is covered automatically`;
        const inner = `<i class="ph ph-shield-check" aria-hidden="true"></i>${n}`;
        return link
            ? `<a class="streak-savers" href="shop.html" title="${title}" aria-label="${title}">${inner}</a>`
            : `<span class="streak-savers" title="${title}" aria-label="${title}">${inner}</span>`;
    }

    function holidayEnd(s) {
        if (!s.holiday || !s.holiday.to) return '';
        return parseDay(s.holiday.to).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
    }

    // One line under the number: your best, and how far the next milestone is.
    function noteText(s) {
        const current = Number(s.current) || 0;
        const best = Number(s.best) || 0;
        const parts = [];
        if (best > current) parts.push(`Best ${best}`);
        if (s.next_milestone) {
            const left = s.next_milestone - current;
            parts.push(current ? `${left} day${left === 1 ? '' : 's'} to ${s.next_milestone}` : `First stop: ${s.next_milestone} days`);
        }
        return parts.join(' · ');
    }

    // What to do about today, if anything.
    function riskText(s) {
        // Sessions are ticked off against a plan, so without one there is
        // nothing to train "today" yet.
        if (s.today === 'holiday') return holidayEnd(s) ? `On holiday until ${holidayEnd(s)}. Your streak waits for you.` : 'On holiday. Your streak waits for you.';
        if (!s.has_plan) return 'Build a workout plan to start a streak.';
        if (s.today === 'pending' && s.at_risk) return `Train today to keep your ${s.current}-day streak.`;
        if (s.today === 'pending') return 'Train today to start a streak.';
        if (s.today === 'done') return 'Today is in the bag.';
        return '';
    }

    // Draws the module into `el`. opts.compact is just the number, the flame
    // and the shields; opts.quiet leaves out the "train today" line (someone else's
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
                    ${saversHtml(s, !opts.quiet)}
                </div>
                ${opts.compact ? '' : `<p class="streak-tier">${escapeHtml(stage.name)}${noteText(s) ? ' · ' + escapeHtml(noteText(s)) : ''}</p>`}
                ${opts.compact ? '' : gridHtml(s.history)}
                ${!opts.compact && risk ? `<p class="streak-risk">${escapeHtml(risk)}</p>` : ''}
            </div>`;
    }

    // ---- the chain: the hub's version -------------------------------------
    // The last ten days as links: filled for a session, hollow for a rest
    // day, red and struck through for a miss, an open link for today. The
    // date of each is in its tooltip, so there are no letters underneath.
    const CHAIN_DAYS = 10;

    function chainHtml(history) {
        const byDay = Object.create(null);
        (history || []).forEach((entry) => { byDay[entry.d] = entry.s; });
        const last = history && history.length ? parseDay(history[history.length - 1].d) : new Date();
        const links = [];
        for (let back = CHAIN_DAYS - 1; back >= 0; back--) {
            const date = new Date(last);
            date.setDate(last.getDate() - back);
            const state = byDay[dayKey(date)] || 'none';
            const label = STATE_LABEL[state];
            const title = label ? `${date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}: ${label}` : '';
            links.push(`<i class="${state}"${title ? ` title="${escapeHtml(title)}"` : ''}>${state === 'done' ? '<span class="chain-flame ph ph-flame" aria-hidden="true"></span>' : ''}</i>`);
        }
        return `<div class="chain" role="img" aria-label="The last ${CHAIN_DAYS} days">${links.join('')}</div>`;
    }

    // Just the flame, the number and the chain. The today card above it
    // already says what today asks for.
    function renderChain(el, s) {
        if (!el) return;
        if (!s) {
            el.innerHTML = '<p class="sub">Your streak is not available right now.</p>';
            return;
        }
        const current = Number(s.current) || 0;
        // Nothing to chain yet: one line, no row of empty links.
        if (!current) {
            const line = s.today === 'pending' ? "Day 1 is today's session." : 'Day 1 starts with your next session.';
            el.innerHTML = `<p class="streak-zero">${pic(TIERS[TIERS.length - 1])}${line}</p>`;
            return;
        }
        const stage = tier(current);
        el.innerHTML = `
            <div class="streak streak-chain${current > 0 ? ' is-lit' : ''}${s.at_risk ? ' is-risk' : ''}">
                <div class="streak-top">
                    <div class="streak-count">
                        <b><span class="streak-flame" aria-hidden="true" title="${escapeHtml(stage.name)}">${pic(stage)}</span>${current}</b>
                        <span>day streak</span>
                    </div>
                    ${s.at_risk ? saversHtml(s, true) : ''}
                </div>
                ${chainHtml(s.history)}
            </div>`;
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
        return markHtml(stage, `${stage.name}: ${n}-day streak`, opts.large);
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
            const title = admin ? 'Admin' : `${stage.name}: ${n}-day streak`;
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

    window.BroteinStreak = { mine, render, renderChain, tier, tierIcon, badge, know, gridHtml, noteText, riskText, dayKey };
})();
