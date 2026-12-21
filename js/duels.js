// Duels: one week, Monday to Sunday, against one friend. The server does the
// work (supabase/duels-migration.sql: the rules, the scoring, the RPCs); this
// file asks, shows and answers. window.BroteinDuels:
//   home(mount, { today })   Home: friends' challenges and the duel card, drawn
//                            into an empty holder after the To-dos; hidden when
//                            there is nothing to show
//   finish(row, { today })   the workout finish card: fills and shows
//                            <a class="zd-done" id="doneDuel" href="/html/duels.html" hidden></a>
//   rpc(name, args)          one RPC: { data, error, missing }
//   html.*                   the same pieces as markup, for other surfaces
//   celebrate(view)          the break for a duel won (blue) or lost (red), once per duel (Home calls it with
//                            duel_overview().result; the page calls it itself)
// The Duels page (html/duels.html) runs by itself when #duelsBody is there:
// the page, the challenge sheet, a friend's lifts and the result screen with
// its share picture. Before the database update (a function is missing) every
// surface stays empty and home() and finish() give null; the page says so.
// Words go through t() and fill() (i18n.js), every string from the database
// is escaped, and buttons carry data-duel-act for one listener (no inline handlers).
// Focus stays put through every repaint, or goes where an action says (focusNext);
// behind a sheet or the result screen everything is inert.
// One file on purpose (about 1,200 lines): the surfaces share the page's state,
// and the brief keeps the share picture here. If Home and Workout should load
// less, the picture (the canvas section) can move to its own file for duels.html.
(function () {
    'use strict';
    const LINK = '/html/duels.html';
    const LOGO = '/photos/havoc-logo.png?v=1';
    const HOME_CARDS = 2;          // challenges shown on Home before "{n} more on Duels"
    const ACCEPTED_MS = 3000;      // how long "Duel on." stays before the card redraws
    const LEVEL = Math.log(1.2);   // bars within 20 % of yours are "about level"
    const RESULTS = ['won', 'lost', 'draw'];
    // The server's own refusals, shown as they are (i18n.js has them).
    const SERVER_WORDS = new Set(['No one goes by that name', 'You cannot duel yourself', 'You can only duel friends',
        'You already have a duel that week', 'They already have a duel that week', 'You already asked someone for that week',
        'They said not this week', 'Too many challenges today. Try again tomorrow.', 'That challenge is gone',
        'That challenge has expired', 'That duel is gone']);
    // Refusals that end a challenge for good: its card goes once the reason has been read.
    const FINAL = new Set(['That challenge is gone', 'That challenge has expired']);
    // Where focus goes once an answer is drawn: the next challenge's Accept, else
    // Home's duel card, or the page's next week or friends list (the first there).
    const AFTER_ANSWER = { home: '[data-duel-act="accept"], .zd-card', page: '[data-duel-act="accept"], #zdNextTitle, #zdFriendsTitle' };
    // The eight big lifts by their short names; everything else keeps its logged name.
    const SHORT = { 'back squat': 'Squat', 'barbell bench press': 'Bench press', 'standing overhead press': 'Overhead press',
        'romanian deadlift': 'Romanian deadlift', 'barbell row': 'Row', 'deadlift': 'Deadlift', 'front squat': 'Front squat', 'pull-up': 'Pull-ups' };

    // ---- words, dates and numbers ---------------------------------------------
    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);
    function fill(template, values) {
        return t(template).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
    }
    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }
    const txt = (template, values) => escapeHtml(fill(template, values || {}));
    // A template as markup with its "+{bar}%" values in bold (the bar captions).
    function marked(template, values) {
        return escapeHtml(t(template))
            .replace(/\+\{(\w+)\}(\s?%)/g, (match, key, end) => (key in values ? '<b>+' + escapeHtml(values[key]) + end + '</b>' : match))
            .replace(/\{(\w+)\}/g, (match, key) => (key in values ? escapeHtml(values[key]) : match));
    }
    function dayKey(date) {
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    }
    function dayBefore(key) {
        const date = new Date(String(key) + 'T00:00:00');
        date.setDate(date.getDate() - 1);
        return dayKey(date);
    }
    // "26/10" from "2026-10-26".
    function ddmm(key) {
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(key || ''));
        return m ? m[3] + '/' + m[2] : '';
    }
    const span = (from, to) => fill('{start} to {end}', { start: ddmm(from), end: ddmm(to) });
    const weekText = (from, to) => fill('Mon {start} to Sun {end}', { start: ddmm(from), end: ddmm(to) });
    const whole = (n) => Math.round(Number(n) || 0);
    // A number in the page's language: "4.4" in English, "4,4" in German.
    function num(value, min, max) {
        const opts = { minimumFractionDigits: min, maximumFractionDigits: max };
        try {
            return new Intl.NumberFormat(document.documentElement.lang || 'en', opts).format(value);
        } catch (error) {
            return new Intl.NumberFormat('en', opts).format(value);   // a language tag Intl does not know
        }
    }
    // A gain kept to 2 decimals, shown to 1, half up: "+4.4%" ("+4,4 %" in German, as the captions).
    function gainText(value) {
        const hundredths = Math.round(Number(value) * 100);
        return Number.isFinite(hundredths) ? fill('+{n}%', { n: num(Math.round(hundredths / 10) / 10, 1, 1) }) : '';
    }
    // A bar without its sign: "2.3" (the templates add + and %).
    const barNum = (value) => (value === null || value === undefined || !Number.isFinite(Number(value)) ? '' : num(Number(value), 1, 1));
    const kgText = (value) => num(Number(value) || 0, 0, 2);
    // "1 point", "17 points".
    const pointWord = (n) => t(whole(n) === 1 ? 'point' : 'points');

    // ---- people and pieces ------------------------------------------------------
    function firstName(person) {
        const p = person || {};
        return String(p.name || '').trim().split(/\s+/)[0] || String(p.username || '');
    }
    function initials(person) {
        const parts = String((person && (person.name || person.username)) || '').trim().split(/\s+/).filter(Boolean);
        return parts.length ? (parts[0][0] + (parts[1] ? parts[1][0] : '')).toUpperCase() : '?';
    }
    // A face: avatars.js draws it in (or the photo); the initials show until then.
    function face(person, extra) {
        const p = person || {};
        return `<span class="av${extra ? ' ' + extra : ''}" data-avatar="${escapeHtml(p.username || '')}" data-avatar-url="${escapeHtml(p.avatar_url || '')}" aria-hidden="true">${escapeHtml(initials(p))}</span>`;
    }
    const pair = (a, b) => `<span class="zd-pair" aria-hidden="true">${face(a)}${face(b)}</span>`;
    function liftName(exercise) {
        const name = String(exercise || '').trim();
        return t(SHORT[name.toLowerCase()] || name);
    }
    // What the set was: "77.5 kg × 7", "12 reps", "+5 kg × 8", "25 kg help × 8".
    function setText(lift) {
        const kg = Number(lift.kg) || 0;
        const reps = whole(lift.reps);
        const kind = lift.kind === 'auto' ? (kg > 0 ? 'loaded' : 'reps') : lift.kind;
        if (kind === 'assisted') return fill('{kg} kg help × {reps}', { kg: kgText(kg), reps });
        if (kind === 'reps') return kg > 0 ? fill('+{kg} kg × {reps}', { kg: kgText(kg), reps }) : fill('{reps} reps', { reps });
        return fill('{kg} kg × {reps}', { kg: kgText(kg), reps });
    }
    function leadText(lead, them) {
        const n = whole(lead);
        if (n > 0) return fill('You lead by {n}', { n });
        if (n < 0) return fill('{name} leads by {n}', { name: firstName(them), n: -n });
        return t('Level');
    }
    const trainText = (workouts) => t(whole(workouts) >= 1 ? 'Train once more by Sunday to count.' : 'Train twice this week to count.');
    // Results are in at Tuesday 00:00 UTC (lock_at): west of UTC that is still Monday.
    const resultOnMonday = (v) => new Date(v && v.lock_at).getDay() === 1;
    const dueOn = (data) => fill('Duel on. Starts Monday {date}.', { date: ddmm(data && data.week_start) });
    // An icon from the orange outline set (havoc-icons.js), by the Phosphor name this file used.
    const ICONS = { lightning: 'bolt', barbell: 'dumbbell', 'calendar-check': 'calendar', scales: 'users', sword: 'swords',
        'share-fat': 'share', 'wifi-slash': 'warning' };
    const ic = (name) => (typeof window.FL_ICON === 'function' ? window.FL_ICON(ICONS[name] || name) : '');
    // A chip; one with RP in it is the points chip (k-points).
    const chip = (icon, words, extra) => `<span class="v-chip${extra || ''}${/is-xp/.test(extra || '') ? ' k-points' : ''}">${ic(icon)}<span data-no-translate>${escapeHtml(words)}</span></span>`;
    // Rank points paid, "+35 RP" ("+35 pts" in Spanish and French): ranks.js's words.
    const paidRp = (n) => (window.BroteinRanks ? window.BroteinRanks.points(n, { plus: true }) : fill('+{n} RP', { n: num(n, 0, 0) }));
    // "From 10 RP if you both finish": the least a duel pays, and only when you
    // both finish (ranked_rules() duel_finish; the whole rule is on the Ranked
    // page). Drawn hidden until the rules come, then filled in wherever it is;
    // hidden for good without ranks.
    let fromRp = null;
    const fromWords = () => (fromRp == null ? '' : fill('From {n} RP if you both finish', { n: num(fromRp, 0, 0) }));
    function fromHtml(asChip) {
        const words = fromWords();
        return asChip
            ? `<span class="v-chip is-xp k-points" data-duel-from${words ? '' : ' hidden'}>${ic('lightning')}<span data-no-translate>${escapeHtml(words)}</span></span>`
            : `<span data-duel-from data-no-translate${words ? '' : ' hidden'}>${escapeHtml(words)}</span>`;
    }
    if (window.BroteinRanks) {
        window.BroteinRanks.rules().then((rules) => {
            const n = Math.round(Number(rules && rules.duel_finish));
            if (!(n > 0)) return;
            fromRp = n;
            document.querySelectorAll('[data-duel-from]').forEach((el) => {
                (el.querySelector('[data-no-translate]') || el).textContent = fromWords();
                el.hidden = false;
            });
        });
    }
    // "Duel won", "{Them} won", "A draw": the banner and Home. A result shows
    // once its week is over, so it never says "this week".
    const resultTitle = (v) => (v.result === 'won' ? t('Duel won') : v.result === 'lost' ? fill('{name} won', { name: firstName(v.them) }) : t('A draw'));
    // The story card says "Good duel" to the one who lost.
    const storyTitle = (v) => t(v.result === 'won' ? 'Duel won' : v.result === 'lost' ? 'Good duel' : 'A draw');

    // ---- the database ---------------------------------------------------------------
    const client = () => window.broteinSupabase || null;
    // The update has not been run: the function is missing (or the stand-in knows nothing of it).
    function isMissing(error, name) {
        const code = String((error && error.code) || '');
        return code === 'PGRST202' || code === '42883' || String((error && error.message) || '').includes(name);
    }
    async function call(name, args) {
        const db = client();
        if (!db) return { data: null, error: { message: 'No connection' }, missing: false };
        try {
            const { data, error } = await db.rpc(name, args || {});
            return error ? { data: null, error, missing: isMissing(error, name) } : { data: data ?? null, error: null, missing: false };
        } catch (error) {
            return { data: null, error: { message: String((error && error.message) || error) }, missing: false };
        }
    }
    // A refusal in the server's words, anything else (no connection) in plain ones.
    function problem(result) {
        if (result.missing || !result.error) return t('Duels need the latest database update.');
        const message = String(result.error.message || '').trim();
        return SERVER_WORDS.has(message) || (result.error.code === 'P0001' && message) ? t(message) : t('Something went wrong. Try again.');
    }
    async function session() {
        const db = client();
        if (!db) return null;
        try {
            const { data } = await db.auth.getSession();
            return (data && data.session) || null;
        } catch (error) {
            return null;
        }
    }
    // Your own face for the pairs the RPCs leave it out of (asked once a page).
    let mine = null;
    function me() {
        if (!mine) {
            mine = (async () => {
                const s = await session();
                if (!s) return {};
                const { data, error } = await client().from('profiles').select('*').eq('id', s.user.id).maybeSingle();
                if (error) console.warn('Duels: could not read your profile.', error.message);
                const p = data || {};
                return { username: p.username || '', name: p.name || '', avatar_url: p.avatar_url || null };
            })().catch(() => ({}));
        }
        return mine;
    }
    // Any set before the duel week: without one, the first weeks are still setting the averages.
    async function setsBefore(userId, weekStart) {
        try {
            const { data, error } = await client().from('set_logs').select('log_date').eq('user_id', userId).lte('log_date', dayBefore(weekStart)).limit(1);
            return error ? true : Array.isArray(data) && data.length > 0;
        } catch (error) {
            return true;
        }
    }
    // i18n.js is deferred: words wait for it.
    const domReady = new Promise((resolve) => {
        if (document.readyState !== 'loading') resolve();
        else document.addEventListener('DOMContentLoaded', resolve, { once: true });
    });
    function toast(words, tone) {
        if (window.BroteinToast) window.BroteinToast.show(words, tone ? { tone } : {});
    }
    // Surfaces drawn with words in them, drawn again when the language changes.
    const redraws = new Map();
    // A spoken line for a change with no toast (declined, cancelled): one region,
    // made at the start outside everything drawn again (.hide clips it, so it
    // stays heard).
    let voice = null;
    domReady.then(() => {
        voice = document.createElement('p');
        voice.className = 'hide';
        voice.setAttribute('role', 'status');
        voice.setAttribute('data-no-translate', '');
        document.body.appendChild(voice);
    });
    function say(words) {
        if (!voice || !voice.isConnected) return;
        voice.textContent = '';
        setTimeout(() => { voice.textContent = words; }, 60);   // emptied first, so the same words twice are heard twice
    }

    // ---- focus: kept through a repaint, or moved where an action says ----------------
    // A disabled or redrawn button drops focus to the page. An action that ends in
    // a repaint names where focus goes (focusNext, a selector inside the holder);
    // otherwise the control that had it takes it back when it is drawn again.
    // Focus somewhere else (another part of the page, a sheet) is left alone.
    let focusNext = null;
    function focusKey(el) {
        const d = (el && el.dataset) || {};
        if (d.duelAct) return [d.duelAct, d.duel || '', d.user || '', d.lift || ''].join('|');
        return el && el.id ? '#' + el.id : '';
    }
    function findKey(holder, key) {
        if (!holder || !key) return null;
        if (key[0] === '#') {
            const el = document.getElementById(key.slice(1));
            return el && holder.contains(el) ? el : null;
        }
        return Array.from(holder.querySelectorAll('[data-duel-act]')).find((el) => focusKey(el) === key) || null;
    }
    // Focus a busy button dropped goes back, unless it has moved on meanwhile.
    // A disabled button keeps focus until the browser lets go of it (its next
    // frame), so focus still on one counts as dropped.
    function regainFocus(el) {
        const at = document.activeElement;
        const dropped = !at || at === document.body || Boolean(at.disabled);
        if (!el || !el.isConnected || !dropped) return false;
        el.focus({ preventScroll: true });
        return document.activeElement === el;
    }
    function repaint(holder, paint) {
        const was = document.activeElement;
        const dropped = !was || was === document.body;
        const inside = !dropped && holder.contains(was);
        const key = inside ? focusKey(was) : '';
        paint();
        if (!dropped && !inside) return;
        const wanted = focusNext ? holder.querySelector(focusNext) : null;
        if (wanted) focusNext = null;
        const target = wanted || findKey(holder, key);
        if (target) target.focus({ preventScroll: true });
    }

    // ---- Home: friends' challenges and the duel card ----------------------------------
    // A friend's challenge. Its title is an h2 on the Duels page (under the h1)
    // and an h3 on Home (under Home's sections). Only the first card's Accept is
    // the accent one, so a screen of challenges still has one obvious action.
    function receivedCard(c, onPage, index) {
        const them = c.them || {};
        const key = String(c.id || '').replace(/[^\w-]/g, '');
        const id = escapeHtml(c.id);
        const level = onPage ? 'h2' : 'h3';
        // East of UTC the week has begun on Monday while the challenge is still open (until 00:00 UTC).
        const begun = Boolean(c.week_start) && String(c.week_start) <= dayKey(new Date());
        const week = begun ? escapeHtml(weekText(c.week_start, c.week_end))
            : txt('Next week, {start} to {end}', { start: ddmm(c.week_start), end: ddmm(c.week_end) });
        return `<div class="requests zd-ask${onPage ? ' du-req' : ''}" role="region" aria-labelledby="zdAsk-${key}" data-duel-card>
            <${level} id="zdAsk-${key}" tabindex="-1" data-no-translate>${txt('{name} wants a duel', { name: firstName(them) })}</${level}>
            <div class="req"><span class="presence-avatar" data-presence="${escapeHtml(them.username || '')}">${face(them)}</span>
                <div class="req-who"><b data-no-translate>${week}</b>${fromHtml(false)}</div></div>
            <div class="zd-ask-acts"><button type="button" class="btn ${index ? 'quiet' : 'accent'} sm" data-duel-act="accept" data-duel="${id}" aria-describedby="zdAsk-${key}">${txt('Accept')}</button><button type="button" class="btn quiet sm" data-duel-act="decline" data-duel="${id}" aria-describedby="zdAsk-${key}">${txt('Not now')}</button></div>
            <p class="status bad zd-err" role="alert" hidden></p>
        </div>`;
    }
    // The two scores, a bar each and one line under them (Home: live and waiting). The card is
    // .dc-score with b.you / b.them and .dc-bars, so duel-bars (home.js playDuel) fills the
    // bars and counts the numbers up. Each bar is its side's score against the leader's: the
    // leader's reaches the middle, the other one stops short (both empty at 0 v 0).
    function scoreBars(mine, theirs) {
        const a = Math.max(0, whole(mine));
        const b = Math.max(0, whole(theirs));
        const top = Math.max(a, b);
        const width = (n) => (top > 0 ? Math.round((100 * n) / top) : 0);
        return `<span class="zd-bar dc-bars du-hc-bars" aria-hidden="true"><span class="du-hc-track"><i class="you" style="width: ${width(a)}%"></i></span>` +
            `<span class="du-hc-track is-them"><i class="them" style="width: ${width(b)}%"></i></span></span>`;
    }
    function scoreCard(v, foot, extra) {
        const mineSide = v.me || {};
        const them = v.them || {};
        const name = firstName(them);
        const mineScore = whole(mineSide.score);
        const theirScore = whole(them.score);
        const label = fill('Duel with {name}. You {me}, {name} {them}. {foot}. Open Duels.',
            { name, me: mineScore, them: theirScore, foot: foot.replace(/\.$/, '') });
        const lead = (n, other) => (n > other ? ' is-lead' : '');
        // The spaces between the pieces only show in the default look (grid and flex drop them).
        return `<a class="zd-card dc-score du-hc" href="${LINK}" aria-label="${escapeHtml(label)}">
            <span class="zd-side">${face(mineSide, 'zd-face')} <span class="zd-who"><small>${txt('You')}</small> <b class="you${lead(mineScore, theirScore)}">${mineScore}</b></span></span>
            <span class="du-hc-vs" aria-hidden="true">VS</span>
            <span class="zd-side is-them">${face(them, 'zd-face')} <span class="zd-who"><small data-no-translate>${escapeHtml(name)}</small> <b class="them${lead(theirScore, mineScore)}">${theirScore}</b></span></span>
            ${scoreBars(mineScore, theirScore)}
            <span class="zd-foot"><b data-no-translate>${escapeHtml(foot)}</b>${extra || ''}</span></a>`;
    }
    // A row card: a pair of faces, two lines, maybe a chip (Home: the result and next week).
    function rowCard(href, people, title, sub, extra) {
        return `<a class="zd-card is-row" href="${href}">${pair(people[0], people[1])}
            <span class="zd-row-t"><b data-no-translate>${escapeHtml(title)}</b> <small data-no-translate>${escapeHtml(sub)}</small></span> ${extra || ''}<span class="v-chev" aria-hidden="true"></span></a>`;
    }
    // Home's duel card: the unseen result, else this week, else last week's
    // waiting for its result, else next week's accepted duel, else nothing.
    function homeCard(o, mePerson) {
        const section = (right, inner) => `<section class="zd-home" aria-labelledby="duelHomeTitle">
            <div class="todo-head"><h2 id="duelHomeTitle">${txt('Duel')}</h2><span class="todo-count" data-no-translate>${escapeHtml(right)}</span></div>${inner}</section>`;
        const r = o.result;
        if (r && RESULTS.includes(r.result)) {
            const xp = whole(r.xp);
            return section(t('Last week'), rowCard(LINK + '#result', [r.me, r.them], resultTitle(r),
                fill('{me} to {them}', { me: whole(r.me && r.me.score), them: whole(r.them && r.them.score) }),
                xp > 0 ? chip('lightning', paidRp(xp), ' is-xp') : ''));
        }
        if (o.live) {
            const v = o.live;
            const foot = whole(v.me && v.me.workouts) < 2 ? trainText(v.me && v.me.workouts) : leadText(v.lead, v.them);
            return section(t(whole(v.days_left) === 0 ? 'Ends today' : 'Ends Sunday'), scoreCard(v, foot, fromHtml(true)));
        }
        if (o.waiting) {
            // The head says when the result is in; the line says who leads.
            return section(t(resultOnMonday(o.waiting) ? 'Result on Monday' : 'Result on Tuesday'),
                scoreCard(o.waiting, leadText(o.waiting.lead, o.waiting.them)));
        }
        const n = o.next;
        if (n && n.status === 'accepted') {
            return section(t('Starts Monday'), rowCard(LINK, [mePerson, n.them], fill('You v {name}', { name: firstName(n.them) }),
                fill('Next week, {start} to {end}', { start: ddmm(n.week_start), end: ddmm(n.week_end) })));
        }
        return '';
    }
    function drawHome(mount, o, mePerson) {
        const incoming = Array.isArray(o.incoming) ? o.incoming : [];
        const more = incoming.length - HOME_CARDS;
        // The duel card heads the section, friends' challenges follow it.
        const html = homeCard(o, mePerson) + incoming.slice(0, HOME_CARDS).map((c, i) => receivedCard(c, false, i)).join('') +
            (more > 0 ? `<a class="zd-more" href="${LINK}" data-no-translate>${txt('{n} more on Duels', { n: more })}</a>` : '');
        repaint(mount, () => {
            mount.innerHTML = html;
            mount.hidden = !html;
        });
        redraws.set(mount, () => drawHome(mount, o, mePerson));
    }
    async function home(mount, options) {
        if (!mount) return null;
        const opts = options || {};
        const token = (mount._duelToken || 0) + 1;
        mount._duelToken = token;
        mount.setAttribute('data-duel-mount', '');
        mount._duelRedraw = () => home(mount, opts);
        const s = await session();
        const res = s ? await call('duel_overview', { p_today: opts.today || dayKey(new Date()) }) : null;
        if (mount._duelToken !== token) return null;
        if (!res || res.error || !res.data) {
            if (res) console.warn('Duels: nothing on Home.', res.error && !res.missing ? res.error.message : 'The duels database update has not been run.');
            mount.hidden = true;
            mount.innerHTML = '';
            focusNext = null;
            return null;
        }
        const o = res.data;
        const needMe = !o.result && !o.live && !o.waiting && o.next && o.next.status === 'accepted';
        const mePerson = needMe ? await me() : null;
        await domReady;
        if (mount._duelToken !== token) return null;
        drawHome(mount, o, mePerson);
        focusNext = null;   // a target not drawn this time is not kept for later
        return o;
    }

    // ---- the workout finish card -------------------------------------------------------
    function finishHtml(f, mePerson) {
        const them = f.them || {};
        const name = firstName(them);
        const points = whole(f.points_today);
        const after = whole(f.after);
        const theirs = whole(f.them_score);
        const top = points > 0 ? `<b><span class="zd-num">+${points}</span> ${txt('duel points')}</b>` : `<b class="is-none">${txt('No duel points today')}</b>`;
        const line = !f.qualified ? trainText(f.workouts)
            : after > theirs ? fill('You lead {name} {me} to {them}', { name, me: after, them: theirs })
                : after < theirs ? fill('{name} leads {them} to {me}', { name, me: after, them: theirs })
                    : fill('Level with {name} at {n}', { name, n: after });
        return `${pair(mePerson, them)} <span class="zd-done-t">${top} <small data-no-translate>${escapeHtml(line)}</small></span><span class="v-chev" aria-hidden="true"></span>`;
    }
    async function finish(row, options) {
        if (!row) return null;
        const opts = options || {};
        const s = await session();
        if (!s) return null;
        const [res, mePerson] = await Promise.all([call('duel_finish', { p_today: opts.today || dayKey(new Date()) }), me()]);
        await domReady;
        if (!row.isConnected) return null;
        if (res.error || !res.data) {
            if (res.error && !res.missing) console.warn('Duels: no duel row on the finish card.', res.error.message);
            row.hidden = true;
            return null;
        }
        row.classList.add('zd-done');
        if (!row.getAttribute('href')) row.setAttribute('href', LINK);
        const draw = () => { row.innerHTML = finishHtml(res.data, mePerson); };
        draw();
        redraws.set(row, draw);
        row.hidden = false;
        return res.data;
    }

    // ---- the Duels page: its sections ----------------------------------------------------
    const page = { token: 0, state: null, why: new Set(), liftsTab: 'you' };
    const pageBody = () => document.getElementById('duelsBody');
    function paintPage(html) {
        const el = pageBody();
        if (el) repaint(el, () => { el.innerHTML = html; });
    }
    const skeleton = () => `<div class="zd-skel" role="status"><p class="sub">${txt('Loading your duels')}</p>
        <span class="v-skel is-card" aria-hidden="true"></span><span class="v-skel is-row" aria-hidden="true"></span><span class="v-skel is-row" aria-hidden="true"></span></div>`;
    // A quiet card with one line; a failure's line is an alert (role), so it is heard.
    const notice = (icon, words, action, role) => `<div class="v-empty empty-card zd-state">${icon ? ic(icon) : ''}<p${role ? ` role="${role}"` : ''}>${escapeHtml(words)}</p>${action || ''}</div>`;
    // A section heading; one with an id is where focus lands when an action changes its section.
    const heading = (title, right, id) => `<div class="v-sec"><h2${id ? ` id="${id}" tabindex="-1"` : ''}>${escapeHtml(title)}</h2>${right ? `<span data-no-translate>${escapeHtml(right)}</span>` : ''}</div>`;

    function resultBanner(v) {
        return `<button type="button" class="v-row is-tint zd-banner" data-duel-act="result">${pair(v.me, v.them)}
            <span class="v-row-t"><b data-no-translate>${escapeHtml(resultTitle(v))}</b><small>${txt('See the result')}</small></span><span class="v-chev" aria-hidden="true"></span></button>`;
    }
    // The split of the poster: the seam leans toward the side that trails
    // (your share of the points; 50/50 at 0 v 0). Same maths as the mockup.
    function splitStyle(mine, theirs) {
        const a = Math.max(0, whole(mine));
        const b = Math.max(0, whole(theirs));
        const centre = 50 + ((a + b > 0 ? a / (a + b) : 0.5) - 0.5) * 80;
        return `--split-top: ${(centre + 7).toFixed(1)}%; --split-mid: ${(centre - 1).toFixed(1)}%; --split-bot: ${(centre - 8).toFixed(1)}%`;
    }
    const trailing = (mine, theirs) => (whole(mine) === whole(theirs) ? '' : whole(mine) > whole(theirs) ? ' is-them-trailing' : ' is-you-trailing');
    // A giant initial lit from its own side: the poster's portrait. Amber on you, blue on them.
    const litInitial = (person, side) => `<span class="lit-initial lit-${side}" aria-hidden="true"><span class="lit-halo"></span><b data-no-translate>${escapeHtml(initials(person).charAt(0))}</b><span class="lit-name" data-no-translate>${escapeHtml(firstName(person))}</span></span>`;
    // The two scores' bars under the numbers (duel-bars animates them).
    function posterBars(mine, theirs) {
        const a = Math.max(0, whole(mine));
        const b = Math.max(0, whole(theirs));
        const share = a + b > 0 ? Math.round((100 * a) / (a + b)) : 50;
        return `<span class="dc-bars du-bars" aria-hidden="true"><i class="you" style="flex-grow: ${share}"></i><i class="them" style="flex-grow: ${100 - share}"></i></span>`;
    }
    function liveCard(v) {
        const mineSide = v.me || {};
        const them = v.them || {};
        const name = firstName(them);
        const days = whole(v.days_left);
        const left = days <= 0 ? t('Last day') : days === 1 ? t('1 day left') : fill('{n} days left', { n: days });
        const lead = whole(v.lead);
        return `<section class="zd-live du-hero" aria-labelledby="duelLiveTitle">
            <div class="poster du-poster${trailing(mineSide.score, them.score)}" style="${splitStyle(mineSide.score, them.score)}">
                <div class="poster-side you">${litInitial(page.state && page.state.me && page.state.me.username ? page.state.me : mineSide, 'you')}</div>
                <div class="poster-side them">${litInitial(them, 'them')}</div>
                <div class="poster-shard" aria-hidden="true"></div>
                <div class="poster-copy">
                    <div class="poster-scores">
                        <div class="poster-score you"><span class="who">${txt('You')}</span><b class="du-num" data-score="you">${whole(mineSide.score)}</b></div>
                        <button type="button" class="poster-score them" data-duel-act="their-lifts" aria-haspopup="dialog"><span class="who" data-no-translate>${escapeHtml(name)}</span><b class="du-num" data-score="them">${whole(them.score)}</b><span class="hide" data-no-translate>${txt("{name}'s 3 best lifts", { name })}</span></button>
                        <p class="poster-unit">${txt('Points this week')}</p>
                        ${posterBars(mineSide.score, them.score)}
                    </div>
                    <div class="poster-foot"><div class="txt">
                        <div class="poster-status"><span class="du-chip">${ic('hourglass')}<span data-no-translate>${escapeHtml(left)}</span></span><span class="du-chip${lead > 0 ? ' is-you' : lead < 0 ? ' is-them' : ''}" data-lead data-no-translate>${escapeHtml(leadText(v.lead, them))}</span></div>
                        <h2 class="du-title" id="duelLiveTitle" data-no-translate>${txt('You v {name}', { name })}</h2>
                        <p class="du-range" data-no-translate>${escapeHtml(weekText(v.week_start, v.week_end))}</p>
                    </div></div>
                </div>
            </div>
        </section>`;
    }
    const pointsHtml = (points) => `<span class="zd-pts"><b>${whole(points)}</b><small>${escapeHtml(pointWord(points))}</small></span>`;
    function liftRow(l) {
        return `<li class="v-row du-credit"><span class="v-row-t"><b>${escapeHtml(liftName(l.exercise))}</b><small data-no-translate><em class="zd-gain">${gainText(l.gain)}</em>, ${escapeHtml(whole(l.points) + ' ' + pointWord(l.points))}</small>${l.capped ? `<small class="zd-capped">${txt('Counts as +10% in your first 4 weeks')}</small>` : ''}</span>` +
            `<span class="du-set" data-no-translate>${escapeHtml(setText(l))}</span></li>`;
    }
    // A lift a guard kept out: the same credit row, muted, 0 points, and why on a tap.
    function flagRow(l, bar, index) {
        const key = String(l.lift || l.exercise || index).toLowerCase();
        const id = 'zdWhy' + index;
        const jump = l.flag === 'jump';
        const why = jump ? txt('Jumps over 10% on your 4-week average are kept out, so a typo or a one-off never decides a duel.')
            : txt('A lift can count at most {bar}% a week above where it was 5 to 8 weeks ago.', { bar: barNum(bar) });
        const open = page.why.has(key);
        return `<li class="zd-flag"><button type="button" class="v-row du-credit" data-duel-act="why" data-lift="${escapeHtml(key)}" aria-expanded="${open}" aria-controls="${id}">
            <span class="v-row-t"><b>${escapeHtml(liftName(l.exercise))}</b><small data-no-translate><em class="zd-gain">${gainText(l.gain)}</em>, ${escapeHtml('0 ' + pointWord(0))}</small><small class="du-flag-why">${txt(jump ? 'Big jump: kept out this week' : 'Too fast to count this week')}</small></span>
            ${ic('info')}</button>
            <p class="v-caption zd-why" id="${id}"${open ? '' : ' hidden'}>${ic('info')}<span data-no-translate>${why}</span></p></li>`;
    }
    // Their counted lifts on the page's second tab: % and points, never their kilos.
    function theirRow(l) {
        return `<li class="v-row du-credit is-them"><span class="v-row-t"><b>${escapeHtml(liftName(l.exercise))}</b><small data-no-translate><em class="zd-gain">${gainText(l.gain)}</em>, ${escapeHtml(whole(l.points) + ' ' + pointWord(l.points))}</small></span>` +
            `<span class="du-set" data-no-translate>${escapeHtml(whole(l.points))}</span></li>`;
    }
    // The two tabs: your lifts or theirs (page.liftsTab keeps the pick through repaints).
    function liftTabs(name) {
        const tab = (who, label) => `<button type="button" role="tab" id="duTab-${who}" aria-controls="duLifts-${who}" aria-selected="${page.liftsTab === who}" tabindex="${page.liftsTab === who ? 0 : -1}" data-duel-act="lifts-tab" data-lifts="${who}" data-no-translate>${escapeHtml(label)}</button>`;
        return `<div class="k-seg du-lift-tabs" role="tablist" aria-label="${escapeHtml(t('Best lifts'))}">${tab('you', t('Your 3 best lifts'))}${tab('them', fill("{name}'s 3 best lifts", { name }))}</div>`;
    }
    const byPoints = (a, b) => (whole(b.points) - whole(a.points)) || (Number(b.gain) - Number(a.gain));
    // Lifts that went up (a gain of 0 or less is left out).
    const risen = (side) => ((side && side.lifts) || []).filter((l) => Number(l.gain) > 0);
    function liftsSection(detail, firstWeeks) {
        const mineSide = detail.me || {};
        const them = detail.them || {};
        const name = firstName(them);
        const lifts = risen(mineSide);
        const clean = lifts.filter((l) => !l.flag);
        // Not counting yet (under 2 days): the 3 that would count.
        const best = mineSide.qualified ? clean.filter((l) => l.counted).sort(byPoints) : clean.slice().sort(byPoints).slice(0, 3);
        const rows = best.map(liftRow).join('') + lifts.filter((l) => l.flag).map((l, i) => flagRow(l, mineSide.bar, i)).join('');
        const note = (icon, html) => `<p class="v-caption zd-note">${ic(icon)}<span data-no-translate>${html}</span></p>`;
        const empty = rows ? '' : note('barbell', txt(firstWeeks ? 'Your first weeks set your averages. Lifts start scoring once they have one.' : 'Your lifts show here once you beat your 4-week average.'));
        const train = mineSide.qualified ? '' : note('calendar-check', escapeHtml(trainText(mineSide.workouts)));
        const bars = barNum(mineSide.bar) && barNum(them.bar) ? note('info', marked('Lifters who are stronger for their size gain slower, so they need smaller jumps. You need +{me}% for 100 points. {name} needs +{them}%.',
            { me: barNum(mineSide.bar), them: barNum(them.bar), name })) : '';
        const total = rows && mineSide.qualified ? `<p class="du-total" data-no-translate>${txt('Your total, {n} points', { n: whole(mineSide.score) })}</p>` : '';
        const theirs = (them.lifts || []).filter((l) => !l.flag).sort(byPoints).slice(0, 3);
        const theirPart = theirs.length
            ? `<ul class="v-list zd-lifts">${theirs.map(theirRow).join('')}</ul><p class="du-total" data-no-translate>${txt("{name}'s total, {n} points", { name, n: whole(them.score) })}</p>`
            : note('barbell', txt('No lifts count yet.'));
        const pane = (who, html) => `<div role="tabpanel" id="duLifts-${who}" aria-labelledby="duTab-${who}"${page.liftsTab === who ? '' : ' hidden'}>${html}</div>`;
        return heading(t('This week\'s best')) + liftTabs(name) +
            pane('you', (rows ? `<ul class="v-list zd-lifts">${rows}</ul>` : '') + total + empty + train) +
            pane('them', theirPart) + bars;
    }
    function pickLiftsTab(button) {
        const who = button.dataset.lifts === 'them' ? 'them' : 'you';
        page.liftsTab = who;
        const list = button.closest('[role="tablist"]');
        if (!list) return;
        list.querySelectorAll('[role="tab"]').forEach((tab) => {
            const on = tab.dataset.lifts === who;
            tab.setAttribute('aria-selected', String(on));
            tab.tabIndex = on ? 0 : -1;
        });
        ['you', 'them'].forEach((side) => {
            const panel = document.getElementById('duLifts-' + side);
            if (panel) panel.hidden = side !== who;
        });
    }
    function scoreHtml(mine, theirs) {
        return `<span class="zd-score du-score" data-no-translate><span class="hide">${txt('{me} to {them}', { me: whole(mine), them: whole(theirs) })}</span>` +
            `<span aria-hidden="true">${whole(mine)}<small>v</small>${whole(theirs)}</span></span>`;
    }
    function waitingRow(v) {
        return `<ul class="v-list zd-past zd-waiting"><li class="v-row">${face(v.them)}<span class="v-row-t"><b data-no-translate>${txt('Last week v {name}', { name: firstName(v.them) })}</b><small>${txt(resultOnMonday(v) ? 'Result on Monday' : 'Result on Tuesday')}</small></span>
            ${scoreHtml(v.me && v.me.score, v.them && v.them.score)}</li></ul>`;
    }
    function nextSection(n) {
        const them = n.them || {};
        const name = firstName(them);
        let title = fill('You v {name}', { name });
        let sub = fill('Starts Mon {date}', { date: ddmm(n.week_start) });
        let action = '';
        if (n.status === 'pending') {
            sub = fill('Waiting for {name}', { name });
            action = `<button type="button" class="btn quiet sm" data-duel-act="cancel" data-duel="${escapeHtml(n.id)}">${txt('Cancel')}</button>`;
        } else if (n.status === 'declined') {
            title = fill('{name}: not this week', { name });
            sub = t('Challenge someone else below.');
        }
        return heading(t('Next week'), span(n.week_start, n.week_end), 'zdNextTitle') +
            `<div data-duel-card><ul class="v-list zd-friends zd-next"><li class="v-row">${face(them)}<span class="v-row-t"><b data-no-translate>${escapeHtml(title)}</b><small data-no-translate>${escapeHtml(sub)}</small></span>${action}</li></ul>
            <p class="status bad zd-err" role="alert" hidden></p></div>`;
    }
    // A friend who cannot be challenged says why. One asking you is answered on
    // their challenge's card at the top, so the row has no second Accept.
    const STATES = { asked: 'Waiting', busy: 'Has a duel', declined: 'Not this week', asking_you: 'Wants a duel' };
    // The list shows only while next week is free (the page folds it away once
    // a challenge is sent or a duel is set), so every other friend can be challenged.
    // The button carries the friend's name for a screen reader.
    function friendRow(f) {
        const action = STATES[f.status] ? `<em class="du-state is-${escapeHtml(f.status)}">${txt(STATES[f.status])}</em>`
            : `<button type="button" class="btn quiet sm" data-duel-act="challenge" data-user="${escapeHtml(f.username)}" aria-haspopup="dialog" aria-label="${txt('Challenge {name}', { name: firstName(f) })}">${txt('Challenge')}</button>`;
        return `<li class="v-row">${face(f)}<span class="v-row-t"><b data-no-translate>${escapeHtml(firstName(f))}</b><small>${txt(f.label || '')}</small></span>${action}</li>`;
    }
    function friendsSection(friends) {
        const head = heading(t('Challenge a friend'), t('For next week'), 'zdFriendsTitle');
        if (friends === undefined) return head + '<div class="zd-skel" aria-hidden="true"><span class="v-skel is-row"></span><span class="v-skel is-row"></span></div>';
        if (friends === null) return head + notice('', t("Couldn't load your friends."), `<button type="button" class="btn quiet sm" data-duel-act="retry-friends">${txt('Try again')}</button>`, 'alert');
        const list = Array.isArray(friends.friends) ? friends.friends : [];
        if (!list.length) return head + notice('user-plus', t('Add a friend to start a duel.'), `<a class="btn quiet sm" href="/html/social.html#people">${txt('Find people')}</a>`);
        return head + `<div data-duel-card><ul class="v-list zd-friends">${list.map(friendRow).join('')}</ul><p class="status bad zd-err" role="alert" hidden></p></div>`;
    }
    const TAGS = { won: ['Won', ' good'], lost: ['Lost', ''], draw: ['Draw', ''], none: ['No result', ''] };
    function pastSection(o) {
        const r = o.record || {};
        const tally = whole(r.drawn) > 0 ? fill('{won} won, {lost} lost, {drawn} drawn', { won: whole(r.won), lost: whole(r.lost), drawn: whole(r.drawn) })
            : fill('{won} won, {lost} lost', { won: whole(r.won), lost: whole(r.lost) });
        const unseen = o.result && RESULTS.includes(o.result.result) ? o.result.id : null;
        const rows = (o.past || []).map((p) => {
            const [word, tone] = TAGS[p.result] || TAGS.none;
            const inner = `${face(p.them)}<span class="v-row-t"><b data-no-translate>${escapeHtml(firstName(p.them))}</b><small data-no-translate>${escapeHtml(span(p.week_start, p.week_end))}</small></span>
                <span class="du-past-end">${scoreHtml(p.me_score, p.them_score)}<span class="tag${tone} du-tag is-${escapeHtml(p.result || 'none')}">${txt(word)}</span></span>`;
            return p.id === unseen ? `<li><button type="button" class="v-row" data-duel-act="result">${inner}</button></li>` : `<li class="v-row">${inner}</li>`;
        }).join('');
        return heading(t('Past duels'), tally) + `<ul class="v-list zd-past">${rows}</ul>`;
    }
    function renderPage() {
        const s = page.state;
        if (!s) return;
        const o = s.overview;
        const incoming = Array.isArray(o.incoming) ? o.incoming : [];
        const parts = [];
        if (o.live) parts.push(liveCard(o.live));
        incoming.forEach((c, i) => parts.push(receivedCard(c, true, i)));
        if (o.result && RESULTS.includes(o.result.result)) parts.push(resultBanner(o.result));
        if (o.live) {
            if (s.detail) parts.push(liftsSection(s.detail, s.firstWeeks));
        } else if (!o.next && !incoming.length) {
            parts.push(`<div class="v-empty empty-card zd-state zd-none">${ic('sword')}<b>${txt('No duel this week.')}</b><p>${txt('Challenge a friend for next week.')}</p></div>`);
        }
        if (o.waiting) parts.push(waitingRow(o.waiting));
        if (o.next) parts.push(nextSection(o.next));
        // Once a challenge is sent or next week's duel is set, the list folds away (the mockup).
        if (!o.next || o.next.status === 'declined') parts.push(friendsSection(s.friends));
        if ((o.past || []).length) parts.push(pastSection(o));
        paintPage(parts.join(''));
    }

    // ---- the Duels page: loading ------------------------------------------------------------
    async function loadPage(quiet) {
        const token = ++page.token;
        if (!quiet || !page.state) paintPage(skeleton());
        const s = await session();
        if (!s) return;   // gate.js is sending them to log in
        const today = dayKey(new Date());
        const [ov, det, mePerson] = await Promise.all([
            call('duel_overview', { p_today: today }), call('duel_detail', { p_duel: null, p_today: today }), me()]);
        await domReady;
        if (token !== page.token) return;
        if (ov.missing || det.missing || (!ov.error && !ov.data)) {
            page.state = null;
            paintPage(notice('sword', t('Duels need the latest database update.'), '', 'alert'));
            focusNext = null;
            return;
        }
        if (ov.error || det.error) {
            console.warn('Duels: could not load the page.', (ov.error || det.error).message);
            page.state = null;
            paintPage(notice('wifi-slash', t("Couldn't load your duels. Check your connection and try again."),
                `<button type="button" class="btn quiet sm" data-duel-act="retry">${txt('Try again')}</button>`, 'alert'));
            focusNext = null;
            return;
        }
        const live = ov.data.live;
        // duel_detail() is the newest started duel: its lifts only belong to this week's.
        const detail = live && det.data && det.data.id === live.id ? det.data : null;
        const firstWeeks = detail && !risen(detail.me).length ? !(await setsBefore(s.user.id, live.week_start)) : false;
        if (token !== page.token) return;
        page.state = { overview: ov.data, detail, me: mePerson, firstWeeks, friends: quiet && page.state ? page.state.friends : undefined };
        renderPage();
        if (location.hash === '#result' && !result.view && ov.data.result) openResult(ov.data.result, null);
        loadFriends(token, today);
    }
    async function loadFriends(token, today) {
        const fr = await call('duel_friends', { p_today: today || dayKey(new Date()) });
        if (token !== page.token || !page.state) return;
        if (fr.error || !fr.data) console.warn('Duels: could not load your friends.', fr.error ? fr.error.message : 'No answer.');
        page.state = { ...page.state, friends: fr.error || !fr.data ? null : fr.data };
        renderPage();
        focusNext = null;   // the last paint of a load: a target not drawn is not kept for later
        paintRematch();
        // The last paint of a load: motion plays on what stays on screen.
        playPoster(page.state.overview.live);
        celebrate(page.state.overview.result);
    }
    function startPage() {
        const el = pageBody();
        if (!el) return;
        el.setAttribute('data-duel-mount', '');
        el._duelRedraw = () => loadPage(true);
        loadPage(false);
        // Back on the page with the Back button (kept in memory, as it was): asked again, as Home does.
        window.addEventListener('pageshow', (event) => { if (event.persisted) loadPage(true); });
    }

    // ---- motion: the poster's bars, and the crack for a duel won ----------------------------
    // The scores this device last showed for a duel, so the bars fill from 0 the
    // first time a duel is seen and slide from the old split when the score has
    // changed since (the lead chip pulses on a swap). Same scores: nothing moves.
    const BARS_KEY = 'brotein_duel_seen';
    function readBars() {
        try {
            const seen = JSON.parse(localStorage.getItem(BARS_KEY) || 'null');
            return seen && typeof seen === 'object' ? seen : null;
        } catch (error) {
            return null;
        }
    }
    function playPoster(live) {
        const HM = window.HM;
        const poster = pageBody() && pageBody().querySelector('.du-poster');
        if (!live || !poster) return;
        const you = Math.max(0, whole(live.me && live.me.score));
        const them = Math.max(0, whole(live.them && live.them.score));
        const was = readBars();
        try {
            localStorage.setItem(BARS_KEY, JSON.stringify({ id: String(live.id || ''), you, them }));
        } catch (error) {
            // No storage: the bars fill from 0 on every visit.
        }
        if (!HM || !HM.get('duel-bars')) return;
        const same = was && was.id === String(live.id || '');
        if (same && was.you === you && was.them === them) return;
        const opts = { you, them, lead: leadText(live.lead, live.them) };
        if (same) Object.assign(opts, { fromYou: Math.max(0, whole(was.you)), fromThem: Math.max(0, whole(was.them)) });
        HM.play('duel-bars', poster, opts);
    }
    // A finished duel: the forge burst, once per duel on this device (key duel:<id>),
    // the first time the result is seen, here or on Home (home.js calls
    // BroteinDuels.celebrate(overview.result)). Won: blue. Lost: the red lava,
    // with kind words and no Share. Never for a draw.
    const PLAYS = { won: ['duel', playWin], lost: ['duel-lost', playLoss] };
    function celebrate(view) {
        const v = view || null;
        const how = v && v.id ? PLAYS[v.result] : null;
        if (!how) return Promise.resolve(false);
        const UI = window.HavocUI;
        if (!window.HavocCrack || !UI) return Promise.resolve(false);
        // Load the files first: the duel is only marked seen once the break can show,
        // so a failed load (offline, first launch) keeps the result for the next visit.
        return window.HavocCrack.load(how[0]).then((ok) => {
            if (!ok || !UI.once('duel:' + v.id)) return false;
            return how[1](v);
        });
    }
    // A loss: honest and kind, the margin as the result screen says it.
    function playLoss(v) {
        const name = firstName(v.them);
        const mine = whole(v.me && v.me.score);
        const theirs = whole(v.them && v.them.score);
        window.HavocCrack.play({
            kind: 'duel-lost',
            kicker: fill('You v {name}', { name }),
            title: t('Good duel'),
            value: mine + ' v ' + theirs,
            line: marginText(v),
            share: false
        });
        return true;
    }
    function playWin(v) {
        const name = firstName(v.them);
        const mine = whole(v.me && v.me.score);
        const theirs = whole(v.them && v.them.score);
        const gap = Math.abs(mine - theirs);
        // A win because they did not finish the week reads as that, not as a margin.
        const forfeit = v.them && v.them.qualified === false;
        const beat = gap ? fill(gap === 1 ? 'You beat {name} by 1 point.' : 'You beat {name} by {n} points.', { name, n: gap }) : '';
        window.HavocCrack.play({
            kind: 'duel',
            kicker: fill('You v {name}', { name }),
            title: t('Duel won'),
            value: mine + ' v ' + theirs,
            line: forfeit ? fill("{name} didn't finish the week.", { name }) : beat,
            shareText: fill('I won my duel on HAVOC: {me} v {them}.', { me: mine, them: theirs })
        });
        return true;
    }

    // ---- answering, challenging, cancelling ------------------------------------------------------
    function errorLine(el) {
        const holder = el && (el.closest('[data-duel-card]') || el.closest('.sheet-card'));
        return holder ? holder.querySelector('.zd-err') : null;
    }
    function sayError(el, words) {
        const line = errorLine(el);
        if (!line) return;
        line.textContent = words;
        line.hidden = !words;
    }
    function redraw(mount) {
        if (mount && typeof mount._duelRedraw === 'function') mount._duelRedraw();
    }
    const isFinal = (res) => FINAL.has(String((res.error && res.error.message) || '').trim());
    // A refusal on a button that is still there: said beside it. A retryable one
    // gives the buttons (and focus) back and the card stays; one that ends the
    // challenge keeps them off, and then() runs once the reason has been read.
    function refused(button, buttons, res, anchor, then) {
        sayError(button, problem(res));
        if (isFinal(res)) {
            regainFocus(anchor);
            setTimeout(then, ACCEPTED_MS);
            return;
        }
        buttons.forEach((b) => { b.disabled = false; });
        regainFocus(button);
    }
    // Accept or Not now on a friend's challenge (Home and the page).
    async function answer(button, accept) {
        const card = button.closest('[data-duel-card]');
        const mount = button.closest('[data-duel-mount]');
        const onPage = Boolean(mount) && mount === pageBody();
        const after = onPage ? AFTER_ANSWER.page : AFTER_ANSWER.home;
        const buttons = card ? Array.from(card.querySelectorAll('button')) : [button];
        buttons.forEach((b) => { b.disabled = true; });
        sayError(button, '');
        const res = await call('duel_respond', { p_duel: button.dataset.duel, p_accept: accept });
        const goOn = () => { focusNext = after; redraw(mount); };
        // Drawn again meanwhile (a language change): the card on screen is a new
        // one, so the answer is a toast and the holder asks the server again.
        if (card && !card.isConnected) {
            if (res.error || !res.data) toast(problem(res), 'error');
            else if (accept && res.data.status === 'accepted') toast(dueOn(res.data));
            redraw(mount);
            return;
        }
        if (res.error || !res.data) {
            refused(button, buttons, res, card && card.querySelector('h2, h3'), goOn);
            return;
        }
        if (accept && res.data.status === 'accepted' && card) {
            // Every other challenge for that week closed with it: only this card
            // stays, saying so, and nothing else can be answered meanwhile.
            if (mount) {
                mount.querySelectorAll('.zd-ask, .zd-more').forEach((el) => { if (el !== card) el.hidden = true; });
                mount.querySelectorAll('.zd-friends [data-duel-act]').forEach((b) => { b.disabled = true; });
            }
            card.innerHTML = `<p class="zd-ask-done" tabindex="-1" data-no-translate>${escapeHtml(dueOn(res.data))}</p>`;
            // Read where focus lands; anyone whose focus has moved on hears it instead.
            if (!regainFocus(card.firstElementChild)) say(dueOn(res.data));
            setTimeout(() => { focusNext = onPage ? '#zdNextTitle, #zdFriendsTitle' : '.zd-card, [data-duel-act]'; redraw(mount); }, ACCEPTED_MS);
            return;
        }
        if (accept && res.data.status === 'closed') {
            // No longer friends: the challenge closed instead.
            sayError(button, t('You can only duel friends'));
            regainFocus(card && card.querySelector('h2, h3'));
            setTimeout(goOn, ACCEPTED_MS);
            return;
        }
        if (!accept) say(t('Challenge declined.'));
        goOn();
    }
    async function cancelChallenge(button) {
        button.disabled = true;
        sayError(button, '');
        const res = await call('duel_cancel', { p_duel: button.dataset.duel });
        const failed = res.error || !res.data;
        if (failed && button.isConnected) {
            // Gone: they answered first. Once read, next week shows what it is now.
            refused(button, [button], res, document.getElementById('zdNextTitle'), () => { focusNext = '#zdNextTitle, #zdFriendsTitle'; loadPage(true); });
            return;
        }
        if (failed) toast(problem(res), 'error');
        else say(t('Challenge cancelled.'));
        focusNext = '#zdFriendsTitle';
        loadPage(true);
    }
    async function sendChallenge(button) {
        button.disabled = true;
        sayError(button, '');
        const res = await call('duel_challenge', { p_username: button.dataset.user, p_today: dayKey(new Date()) });
        if (res.error || !res.data) {
            button.disabled = false;
            sayError(button, problem(res));
            regainFocus(button);
            return;
        }
        focusNext = '#zdNextTitle, #zdFriendsTitle';
        closeSheet(sheets.duelChallenge);
        toast(res.data.status === 'accepted' ? dueOn(res.data) : fill('Challenge sent to {name}.', { name: firstName(res.data.them) }));
        loadPage(true);
    }
    function toggleWhy(button) {
        const reason = document.getElementById(button.getAttribute('aria-controls'));
        if (!reason) return;
        const open = reason.hidden;
        reason.hidden = !open;
        button.setAttribute('aria-expanded', String(open));
        if (open) page.why.add(button.dataset.lift); else page.why.delete(button.dataset.lift);
    }

    // ---- sheets: challenge a friend, a friend's lifts ------------------------------------------------
    const sheets = {};
    function sheetFor(id) {
        if (sheets[id]) return sheets[id];
        const host = document.createElement('div');
        host.className = 'sheet zd-sheet';
        host.id = id;
        host.setAttribute('role', 'dialog');
        host.setAttribute('aria-modal', 'true');
        host.setAttribute('aria-labelledby', id + 'Title');
        host.innerHTML = '<div class="sheet-card" tabindex="-1"></div>';
        document.body.appendChild(host);
        const s = { host, card: host.firstElementChild, opener: null };
        // ui.js's drag down and backdrop tap close it the same way.
        s.card._sheetDismiss = () => closeSheet(s);
        host.addEventListener('click', (event) => { if (event.target === host) closeSheet(s); });
        sheets[id] = s;
        return s;
    }
    // Behind an open sheet or the result screen everything is inert, so Tab and a
    // screen reader stay on what is in front. The toast and the spoken line sit
    // outside (on body) and are still heard.
    function shutBehind() {
        const sheetOpen = Object.values(sheets).some((s) => s.host.classList.contains('is-open'));
        const shell = document.querySelector('.shell');
        const skip = document.querySelector('.skip');
        if (shell) shell.inert = sheetOpen;
        if (skip) skip.inert = sheetOpen || Boolean(result.view);
        if (result.host) result.host.inert = sheetOpen;
    }
    // Where focus goes back to: the opener, or the same control drawn again since.
    const backTo = (opener) => (opener && opener.isConnected ? opener : findKey(document.body, focusKey(opener)));
    function openSheet(id, html, opener) {
        const s = sheetFor(id);
        s.card.innerHTML = `<div class="sheet-top"><span class="sheet-handle" aria-hidden="true"></span><button type="button" class="sheet-x" data-duel-act="close-sheet" aria-label="${escapeHtml(t('Close'))}">${ic('x')}</button></div>` + html;
        s.opener = opener || null;
        s.host.classList.add('is-open');
        shutBehind();
        s.card.scrollTop = 0;
        s.card.focus({ preventScroll: true });
    }
    function closeSheet(s) {
        if (!s || !s.host.classList.contains('is-open')) return;
        s.host.classList.remove('is-open');
        shutBehind();   // first: an inert opener cannot take focus
        const back = backTo(s.opener);
        if (back) back.focus({ preventScroll: true });
        s.opener = null;
    }
    // One button, no inputs: their face and yours, the week, how your bars compare, the reward.
    function openChallenge(friend, opener) {
        const f = page.state && page.state.friends;
        if (!friend || !f) return;
        const name = firstName(friend);
        const mineBar = Number(f.my_bar);
        const theirs = Number(friend.bar);
        const level = mineBar > 0 && theirs > 0 && Math.abs(Math.log(theirs / mineBar)) <= LEVEL;
        const compare = level ? t('You two are about level.') : theirs < mineBar ? fill('{name} is further along, so their gains come slower.', { name })
            : fill('{name} is newer to lifting, so their gains come faster.', { name });
        const needs = fill('{name} needs +{them}% for 100 points, you need +{me}%.', { name, them: barNum(theirs), me: barNum(mineBar) });
        openSheet('duelChallenge', `<div class="zd-pair" aria-hidden="true">${face(page.state.me)}${face(friend)}</div>
            <h3 id="duelChallengeTitle" data-no-translate>${txt('Challenge {name}', { name })}</h3>
            <p class="sheet-lead" data-no-translate>${escapeHtml(weekText(f.week_start, f.week_end))}</p>
            <p class="v-caption zd-compare">${ic('scales')}<span data-no-translate>${escapeHtml(compare + ' ' + needs)}</span></p>
            ${fromHtml(true)}
            <p class="status bad zd-err" role="alert" hidden></p>
            <div class="sheet-actions is-stacked"><button type="button" class="btn accent" data-duel-act="send" data-user="${escapeHtml(friend.username)}">${txt('Send challenge')}</button></div>`, opener);
    }
    const friendOf = (username) => ((page.state && page.state.friends && page.state.friends.friends) || []).find((f) => f.username === username) || null;
    // Their counted lifts as % and points: never their kilos.
    function openTheirLifts(opener) {
        const s = page.state;
        const them = (s && s.detail && s.detail.them) || (s && s.overview.live && s.overview.live.them) || {};
        const lifts = (them.lifts || []).slice(0, 3);
        const rows = lifts.map((l) => `<li class="v-row"><span class="v-row-t"><b>${escapeHtml(liftName(l.exercise))}</b></span><span class="zd-gain">${gainText(l.gain)}</span>${pointsHtml(l.points)}</li>`).join('');
        openSheet('duelLifts', `<h3 id="duelLiftsTitle" data-no-translate>${txt("{name}'s 3 best lifts", { name: firstName(them) })}</h3>` +
            (rows ? `<ul class="v-list zd-lifts">${rows}</ul>` : `<p class="sheet-lead is-quiet">${txt('No lifts count yet.')}</p>`), opener);
    }

    // ---- the result screen ------------------------------------------------------------------------------
    const result = { view: null, host: null, file: null, pushed: false, opener: null, scrollY: 0 };
    // "By 17 points", "{Them} won by 17 points", "Level on points and days".
    // Won or lost on workout days alone (level on points) says nothing more.
    function marginText(v) {
        const gap = Math.abs(whole(v.me && v.me.score) - whole(v.them && v.them.score));
        if (v.result === 'draw') return t('Level on points and days');
        if (!gap) return '';
        const one = gap === 1;
        return v.result === 'won' ? fill(one ? 'By 1 point' : 'By {n} points', { n: gap })
            : fill(one ? '{name} won by 1 point' : '{name} won by {n} points', { name: firstName(v.them), n: gap });
    }
    function storyHtml(v) {
        const mineSide = v.me || {};
        const them = v.them || {};
        const won = v.result === 'won';
        const lost = v.result === 'lost';
        const margin = marginText(v);
        const player = (p, extra) => `<div class="zd-player${extra}">${face(p)}<b>${whole(p.score)}</b><small data-no-translate>${escapeHtml(firstName(p))}</small></div>`;
        return `<figure class="zd-story">
            <img class="zd-logo" src="${LOGO}" alt="HAVOC" width="457" height="185">
            <h1 id="duelResultTitle" data-no-translate>${escapeHtml(storyTitle(v))}</h1>
            <div class="zd-vs">${player(mineSide, lost ? ' is-less' : '')}<span class="zd-v" aria-hidden="true">v</span>${player(them, ' is-them' + (won ? ' is-less' : ''))}</div>
            <p class="zd-week" data-no-translate>${escapeHtml(weekText(v.week_start, v.week_end))}${margin ? `<small>${escapeHtml(margin)}</small>` : ''}</p>
            <p class="zd-site" data-no-translate>brotein.net</p>
        </figure>`;
    }
    // A duel pays rank points only when you both finished (PART2-SPEC D2), and
    // only to a side Ranked was open for by the week's Sunday (the server marks
    // that side, ranked_locked): one that paid nothing says why, the lock
    // first, then their name.
    function unpaidText(v) {
        if (whole(v.xp) > 0) return '';
        if (v.ranked_locked === true) return t('Ranked was not open for you yet, so this duel paid no RP.');
        if (v.them && v.them.qualified === false) return fill("{name} didn't finish, so this duel paid no RP.", { name: firstName(v.them) });
        if (v.me && v.me.qualified === false) return t("You didn't finish, so this duel paid no RP.");
        return '';
    }
    function paintResult() {
        const v = result.view;
        if (!v) return;
        const xp = whole(v.xp);
        const unpaid = unpaidText(v);
        const html = `<div class="zd-share">
            <div class="zd-share-top"><button type="button" class="icon-btn zd-close" data-duel-act="close-result" aria-label="${escapeHtml(t('Close'))}">${ic('x')}</button>${xp > 0 ? chip('lightning', paidRp(xp), ' is-xp') : ''}</div>
            ${storyHtml(v)}
            ${unpaid ? `<p class="v-caption zd-unpaid">${ic('info')}<span data-no-translate>${escapeHtml(unpaid)}</span></p>` : ''}
            <div class="zd-share-acts"><button class="btn accent v-block" type="button" data-duel-act="share">${ic('share-fat')}${txt('Share to your story')}</button>
                <button class="btn quiet v-block" type="button" data-duel-act="rematch" aria-haspopup="dialog" hidden>${txt('Rematch next week')}</button></div>
        </div>`;
        // Rematch is shown before focus comes back to it (a language change while it has focus).
        repaint(result.host, () => {
            result.host.innerHTML = html;
            paintRematch();
        });
    }
    // Lost: a rematch next week, when they are free and so are you.
    function rematchFriend() {
        const v = result.view;
        const fr = page.state && page.state.friends;
        if (!v || v.result !== 'lost' || !fr || fr.busy) return null;
        const f = friendOf(v.them && v.them.username);
        return f && f.status === 'free' ? f : null;
    }
    function paintRematch() {
        const button = result.view && result.host ? result.host.querySelector('[data-duel-act="rematch"]') : null;
        if (!button) return;
        const show = Boolean(rematchFriend());
        // Hidden while it has focus (a rematch just sent): focus moves to Close first.
        if (!show && document.activeElement === button) {
            const close = result.host.querySelector('.zd-close');
            if (close) close.focus({ preventScroll: true });
        }
        button.hidden = !show;
    }
    function openResult(view, opener) {
        if (!view || !RESULTS.includes(view.result)) return;
        if (!result.host) {
            result.host = document.createElement('div');
            result.host.className = 'zd-result';
            result.host.id = 'duelResult';
            result.host.setAttribute('role', 'dialog');
            result.host.setAttribute('aria-modal', 'true');
            result.host.setAttribute('aria-labelledby', 'duelResultTitle');
            document.body.appendChild(result.host);
        }
        result.view = view;
        result.opener = opener;
        result.scrollY = window.scrollY;
        paintResult();
        // A view of its own: the page and the dock step aside (and the skip link with them).
        const shell = document.querySelector('.shell');
        if (shell) shell.hidden = true;
        result.host.hidden = false;
        shutBehind();
        window.scrollTo(0, 0);
        result.pushed = location.hash !== '#result';
        if (result.pushed) history.pushState({ duelResult: true }, '', '#result');
        const close = result.host.querySelector('.zd-close');
        if (close) close.focus({ preventScroll: true });
        // Ready before the tap, so the share sheet opens straight from it.
        result.file = makeFile(view);
        call('duel_seen', { p_duel: view.id }).then((r) => { if (r.error && !r.missing) console.warn('Duels: could not mark the result as seen.', r.error.message); });
    }
    function hideResult() {
        if (!result.view) return;
        result.view = null;
        result.file = null;
        result.host.hidden = true;
        result.host.innerHTML = '';
        const shell = document.querySelector('.shell');
        if (shell) shell.hidden = false;
        shutBehind();
        window.scrollTo(0, result.scrollY);
        // Back where it was opened from; opened by a link (#result), on the result
        // banner, else the page's title.
        const back = backTo(result.opener) || document.querySelector('#duelsBody [data-duel-act="result"]') || document.querySelector('.zd-page h1');
        if (back) back.focus({ preventScroll: true });
        result.opener = null;
    }
    function closeResult() {
        if (!result.view) return;
        if (result.pushed && location.hash === '#result') {
            history.back();   // popstate hides it
            return;
        }
        if (location.hash === '#result') history.replaceState(history.state, '', location.pathname + location.search);
        hideResult();
    }

    // ---- the share picture: the story card on a 1080 x 1920 canvas ------------------------------------------
    // Laid out as the approved card (zz-duels-won.html at 354 px, x 3.05), in
    // HAVOC's colours: black, your amber light from the left, the rival's blue
    // from the right (read from the page's --you-rgb / --them-rgb, so a later
    // colorway follows), General Sans for the title and numbers, Work Sans for the rest
    // (css/fonts/, loaded with document.fonts.load before drawing). Never kilos or reps.
    const STORY = {
        width: 1080, height: 1920, logo: [450, 70, 180, 180],
        title: { y: 840, size: 129, max: 946, min: 64 },
        big: { r: 140, y: 1111, size: 146, scoreY: 1349, color: '#ffffff' },
        small: { r: 110, y: 1190, size: 98, scoreY: 1373, color: 'rgba(255, 255, 255, 0.9)' },
        columns: [284, 796], name: { y: 1463, size: 45, max: 400 }, v: { y: 1234, size: 49 },
        week: { y: 1596, size: 49 }, margin: { y: 1679, size: 42 }, site: { y: 1816, size: 40 },
        ink: '#ffffff', ink2: 'rgba(255, 255, 255, 0.9)', base: '#000000', tile: '#16171b'
    };
    const DISPLAY = '"General Sans"';
    const BODY = '"Work Sans"';
    const FONTS = [`700 129px ${DISPLAY}`, `600 45px ${BODY}`, `500 42px ${BODY}`];
    // "255, 181, 71" from a --*-rgb variable, or the fallback.
    function tokenRgb(name, fallback) {
        const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
        return /^\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}$/.test(value) ? value : fallback;
    }
    async function fontsReady() {
        if (!document.fonts) return;
        try {
            await Promise.all(FONTS.map((f) => document.fonts.load(f)));
            await document.fonts.ready;
        } catch (error) {
            // The fallback fonts draw it.
        }
    }
    function loadImage(src, cors) {
        return new Promise((resolve) => {
            if (!src) {
                resolve(null);
                return;
            }
            const img = new Image();
            if (cors) img.crossOrigin = 'anonymous';
            img.decoding = 'async';
            img.onload = () => resolve(img);
            img.onerror = () => resolve(null);
            img.src = src;
        });
    }
    // The face on the screen: their photo (from storage, CORS), else the drawn face, else null (an initial).
    async function faceImage(person) {
        const p = person || {};
        const el = result.host ? Array.from(result.host.querySelectorAll('.zd-player .av')).find((x) => x.dataset.avatar === p.username) : null;
        const photo = el && el.classList.contains('is-photo') ? el.querySelector('img') : null;
        const src = photo && (photo.currentSrc || photo.src);
        if (src) {
            const img = await loadImage(src, !/^(data|blob):/.test(src));
            if (img) return img;
        }
        const avatars = window.BroteinAvatar;
        if (!avatars || !p.username) return null;
        // The pale tile dimmed as the dark look does ([data-avatar] > svg > path:first-child).
        const svg = String(avatars.svg(p.username)).replace('<svg ', '<svg width="512" height="512" ').replace('<path ', '<path opacity="0.16" ');
        return loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg), false);
    }
    function glow(ctx, cx, cy, rx, ry, stops) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(rx, ry);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        stops.forEach(([at, colour]) => g.addColorStop(at, colour));
        ctx.fillStyle = g;
        ctx.fillRect(-cx / rx, -cy / ry, STORY.width / rx, STORY.height / ry);
        ctx.restore();
    }
    function setFont(ctx, font, stretch) {
        ctx.font = font + ', sans-serif';
        if ('fontStretch' in ctx) ctx.fontStretch = stretch ? 'semi-expanded' : 'normal';
    }
    function fitted(ctx, words, max) {
        let s = String(words);
        if (!max || ctx.measureText(s).width <= max) return s;
        while (s.length > 1 && ctx.measureText(s + '…').width > max) s = s.slice(0, -1);
        return s.trimEnd() + '…';
    }
    function write(ctx, words, x, y, font, colour, max, stretch) {
        setFont(ctx, font, stretch);
        ctx.fillStyle = colour;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(fitted(ctx, words, max), x, y);
    }
    function drawFace(ctx, img, person, cx, cy, r) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.clip();
        ctx.fillStyle = STORY.tile;
        ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r);
        if (img) {
            // Covers the circle, cropped to a square from the middle.
            const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height) || 1;
            const sx = ((img.naturalWidth || img.width) - side) / 2;
            const sy = ((img.naturalHeight || img.height) - side) / 2;
            ctx.drawImage(img, sx, sy, side, side, cx - r, cy - r, 2 * r, 2 * r);
        } else {
            write(ctx, firstName(person).charAt(0).toUpperCase() || '?', cx, cy + r * 0.04, `700 ${Math.round(r * 0.9)}px ${DISPLAY}`, STORY.ink);
        }
        ctx.restore();
    }
    async function drawStory(view, withFaces) {
        await fontsReady();
        const S = STORY;
        const canvas = document.createElement('canvas');
        canvas.width = S.width;
        canvas.height = S.height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = S.base;
        ctx.fillRect(0, 0, S.width, S.height);
        const you = tokenRgb('--you-rgb', '255, 181, 71');
        const rival = tokenRgb('--them-rgb', '110, 139, 255');
        glow(ctx, 0.18 * S.width, 0.08 * S.height, 0.9 * S.width, 0.75 * S.height, [[0, `rgba(${you}, 0.5)`], [0.45, `rgba(${you}, 0.12)`], [1, `rgba(${you}, 0)`]]);
        glow(ctx, 0.82 * S.width, 0.08 * S.height, 0.9 * S.width, 0.75 * S.height, [[0, `rgba(${rival}, 0.45)`], [0.45, `rgba(${rival}, 0.1)`], [1, `rgba(${rival}, 0)`]]);
        const mineSide = view.me || {};
        const them = view.them || {};
        const [logo, mineImg, theirImg] = await Promise.all([loadImage(LOGO, false), withFaces ? faceImage(mineSide) : null, withFaces ? faceImage(them) : null]);
        if (logo) {
            ctx.globalAlpha = 0.95;
            ctx.drawImage(logo, ...S.logo);
            ctx.globalAlpha = 1;
        }
        // The title, made smaller until it fits.
        const title = storyTitle(view).toUpperCase();   // measured as it is drawn
        let size = S.title.size;
        setFont(ctx, `700 ${size}px ${DISPLAY}`, false);
        while (size > S.title.min && ctx.measureText(title).width > S.title.max) {
            size -= 4;
            setFont(ctx, `700 ${size}px ${DISPLAY}`, false);
        }
        write(ctx, title, S.width / 2, S.title.y, `700 ${size}px ${DISPLAY}`, S.ink, 0, false);
        // The winner's face and number are the larger; level, both are.
        const sizes = view.result === 'won' ? [S.big, S.small] : view.result === 'lost' ? [S.small, S.big] : [S.big, S.big];
        [[mineSide, mineImg], [them, theirImg]].forEach(([p, img], i) => {
            const x = S.columns[i];
            const look = sizes[i];
            drawFace(ctx, img, p, x, look.y, look.r);
            write(ctx, String(whole(p.score)), x, look.scoreY, `700 ${look.size}px ${DISPLAY}`, i ? `rgb(${rival})` : `rgb(${you})`, 0, false);
            write(ctx, firstName(p), x, S.name.y, `600 ${S.name.size}px ${BODY}`, S.ink2, S.name.max);
        });
        write(ctx, 'v', S.width / 2, S.v.y, `600 ${S.v.size}px ${BODY}`, S.ink2, 0, false);
        write(ctx, weekText(view.week_start, view.week_end), S.width / 2, S.week.y, `600 ${S.week.size}px ${BODY}`, S.ink, 900);
        const margin = marginText(view);
        if (margin) write(ctx, margin, S.width / 2, S.margin.y, `500 ${S.margin.size}px ${BODY}`, S.ink2, 900);
        write(ctx, 'brotein.net', S.width / 2, S.site.y, `600 ${S.site.size}px ${BODY}`, S.ink2);
        return canvas;
    }
    function canvasBlob(canvas) {
        return new Promise((resolve, reject) => {
            try {
                canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture is empty.'))), 'image/png');
            } catch (error) {
                reject(error);   // a face from elsewhere without CORS marks the canvas: drawn again with initials
            }
        });
    }
    function makeFile(view) {
        const name = 'brotein-duel-' + (ddmm(view.week_start) ? String(view.week_start).slice(0, 10) : dayKey(new Date())) + '.png';
        const made = drawStory(view, true).then(canvasBlob)
            .catch(() => drawStory(view, false).then(canvasBlob))
            .then((blob) => new File([blob], name, { type: 'image/png' }));
        made.catch(() => {});   // awaited when Share is tapped
        return made;
    }
    function download(file) {
        const url = URL.createObjectURL(file);
        const a = document.createElement('a');
        a.href = url;
        a.download = file.name;
        a.hidden = true;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
    }
    async function shareResult(button) {
        const v = result.view;
        if (!v) return;
        button.disabled = true;
        try {
            const file = await (result.file || (result.file = makeFile(v)));
            if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
                try {
                    await navigator.share({ files: [file], title: storyTitle(v) });
                    return;
                } catch (error) {
                    if (error && error.name === 'AbortError') return;
                    if (!(error && error.name === 'NotAllowedError')) throw error;
                }
            }
            download(file);
            toast(t('Picture saved.'));
        } catch (error) {
            console.warn('Duels: could not make the share picture.', error);
            result.file = null;
            toast(t("Couldn't make the picture. Try again."), 'error');
        } finally {
            button.disabled = false;
            regainFocus(button);
        }
    }

    // ---- one listener for every button ----------------------------------------------------------------------
    const ACTIONS = {
        accept: (el) => answer(el, true),
        decline: (el) => answer(el, false),
        challenge: (el) => openChallenge(friendOf(el.dataset.user), el),
        send: sendChallenge,
        cancel: cancelChallenge,
        why: toggleWhy,
        'lifts-tab': pickLiftsTab,
        'their-lifts': openTheirLifts,
        result: (el) => { if (page.state && page.state.overview.result) openResult(page.state.overview.result, el); },
        'close-result': () => closeResult(),
        share: shareResult,
        rematch: (el) => openChallenge(rematchFriend(), el),
        retry: () => {
            focusNext = '[data-duel-act], [tabindex="-1"]';   // the first thing on the page once drawn (Try again if it fails again)
            loadPage(false);
        },
        'retry-friends': () => {
            if (!page.state) return;
            focusNext = '#zdFriendsTitle';
            page.state = { ...page.state, friends: undefined };
            renderPage();
            loadFriends(page.token);
        },
        'close-sheet': (el) => closeSheet(Object.values(sheets).find((s) => s.host.contains(el)))
    };
    document.addEventListener('click', (event) => {
        const el = event.target.closest ? event.target.closest('[data-duel-act]') : null;
        if (!el || el.disabled) return;
        const act = ACTIONS[el.dataset.duelAct];
        if (act) act(el, event);
    });
    document.addEventListener('keydown', (event) => {
        // The lift tabs: arrow keys move between them (the tabs pattern).
        const tab = event.target && event.target.closest ? event.target.closest('[data-duel-act="lifts-tab"]') : null;
        if (tab && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
            const next = tab.parentElement.querySelector(`[data-lifts="${tab.dataset.lifts === 'you' ? 'them' : 'you'}"]`);
            if (next) { event.preventDefault(); pickLiftsTab(next); next.focus(); }
            return;
        }
        if (event.key !== 'Escape') return;
        const open = Object.values(sheets).find((s) => s.host.classList.contains('is-open'));
        if (open) closeSheet(open);
        else if (result.view) closeResult();
    });
    window.addEventListener('popstate', () => { if (result.view && location.hash !== '#result') hideResult(); });
    // After i18n.js has switched its words over.
    document.addEventListener('languagechange', () => setTimeout(() => {
        redraws.forEach((draw, el) => { if (el.isConnected) draw(); else redraws.delete(el); });
        renderPage();
        if (result.view) paintResult();
    }, 0));

    window.BroteinDuels = Object.freeze({
        home,
        finish,
        rpc: call,
        html: Object.freeze({ received: receivedCard, homeCard, finishRow: finishHtml, story: storyHtml }),
        storyFile: makeFile,
        celebrate
    });
    startPage();
})();
