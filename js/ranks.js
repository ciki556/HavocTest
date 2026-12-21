// The ranks, for every page that shows one (PART2-SPEC 5.1, RANKED-SPEC 7.1):
// the 11 ranks in order with their English names (i18n.js translates them)
// and their badges, your own rank, the rules, rank points in words, and the
// rank beside a member's name. Load right after supabase-client.js.
//
//   KEYS, name(key), index(key), badgeUrl(key, small), badgeHtml(key, opts)
//   myRank({fresh})      your my_rank(): one call a page (fresh asks again, or
//                        joins a call that is still out); null on any error, a
//                        database without ranks included
//   status(mine)         what to show for a my_rank() answer right now, or null
//                        without one: {state, rank, title, value, valueHtml,
//                        left, fill, to}. state is 'locked' (Ranked opens a week
//                        after you join), 'unplaced' (no rank yet) or 'placed';
//                        no other script works these out
//   rules()              ranked_rules(): one call a page; null on any error
//   points(n, {plus})    "8 RP" or "+8 RP" ("8 pts" in Spanish and French)
//   knowRank(username, rank, division)  a rank the page already knows, shown
//                        without asking (division: 'III' | 'II' | 'I', optional)
//
// Divisions (the orange design): Bronze to Grandmaster each split their band
// (their line to the next rank's) into thirds, III at the bottom and I at the
// top, the cut points rounded to 10 RP. Universal, Olympian and Unranked have
// none. The rule is the one ranked_division_for() in
// supabase/orange-migration.sql uses, so both always agree.
//   DIVISIONS            ['III', 'II', 'I']: Roman numerals, never translated
//   divisionLines(rank, ladder)   [iii, ii, i] or null
//   division(rank, rp, ladder)    {index, label, from, to, next: {rank, label}}
//                        or null; ladder is my_rank()'s ladder (or the rules
//                        with lines), the copy of ranked_rules() here without one
//   divisionLabel(rank, label)    "Gold II" (the rank translated, the numeral not)
//   divisionHtml(rank, label)     the same as markup, the numeral data-no-translate
//   status() for a rank also gives division, label, labelHtml, next {rank,
//   label}, nextLabel ("Gold I", "Platinum III", "Universal"), need (RP to the
//   next division or rank) and band {from, to}; fill is over the division band
//   rankDivisions(usernames)  rank_divisions() rows {username, rank, division
//                        ('III'|'II'|'I'|null), place}; before
//                        orange-migration.sql has run, rank_badges() rows with
//                        no division (asked once a visit, then never again)
//   isMissing(error)     a function or column the database does not have yet
//
// Every answer that arrives is announced: 'brotein:rank' on document, the
// answer in detail.mine. While that answer is locked it is announced again
// every 30 seconds (status() then gives the new time left), and when the time
// is up, or the page is shown again after the device slept, your rank is asked
// for again from here. Pages draw in a listener and never poll; a call that
// fails announces nothing, so they keep what they show.
//
// Any element with data-rank="<username>" is filled in with that member's
// badge and rank name (and division, once the database sends it), the way
// streak.js fills in flames: the names that appear together are asked for in
// one rank_divisions() call (60 at most; rank_badges() before the orange
// migration has run).
// data-rank-sep (" · ") goes in front once there is a rank to show, so a name
// never ends on a dangling dot while it loads or when ranks are off. Nothing
// is kept in browser storage.
(function () {
    'use strict';

    const KEYS = ['unranked', 'bronze', 'silver', 'gold', 'platinum', 'emerald', 'diamond', 'master',
        'grandmaster', 'universal', 'olympian'];
    const NAMES = { unranked: 'Unranked', bronze: 'Bronze', silver: 'Silver', gold: 'Gold', platinum: 'Platinum',
        emerald: 'Emerald', diamond: 'Diamond', master: 'Master', grandmaster: 'Grandmaster', universal: 'Universal',
        olympian: 'Olympian' };
    const BATCH_MS = 60;        // names that appear together are asked for together
    const BATCH_MAX = 60;       // rank_badges() reads at most 60 names a call
    const MINUTE_MS = 60 * 1000;
    const HOUR_MS = 60 * MINUTE_MS;
    const DAY_MS = 24 * HOUR_MS;
    const LOCK_TICK_MS = 30 * 1000;     // while Ranked is locked, the time left is announced again this often
    const LOCK_RETRY_MS = 1000;         // when the time is up: the least between two asks
    const MIN_FILL = 0.03;              // a ranked member's bar always shows a start

    // ---- divisions ------------------------------------------------------------------
    const DIVISIONS = ['III', 'II', 'I'];
    // The ladder and its lines as ranked_rules() has them (supabase/ranked-migration.sql),
    // used only when an answer brings no ladder of its own.
    const LADDER = ['bronze', 'silver', 'gold', 'platinum', 'emerald', 'diamond', 'master', 'grandmaster', 'universal'];
    const LINES = [0, 400, 900, 1800, 2450, 3000, 3350, 3750, 4000];
    const DIVISION_STEP = 10;           // cut points are rounded to this many RP
    // ranked_division_for() answers 3 for III and 1 for I.
    const SERVER_DIVISION = { 3: 'III', 2: 'II', 1: 'I' };

    const keyOf = (key) => (KEYS.includes(key) ? key : 'unranked');
    // Text this script composes goes through i18n.js at the time it is drawn
    // (i18n.js is deferred, so it may not be there yet when this loads).
    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);
    // A number keeps its short unit on its line: "+8 RP", "8 pts".
    const UNIT_GAP = /(\d) (?=[A-Za-z]{1,3}(?![A-Za-z]))/g;

    function fill(template, values) {
        return t(template).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match))
            .replace(UNIT_GAP, '$1\u00a0');
    }

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function lang() {
        return window.BroteinI18n ? window.BroteinI18n.getLanguage() : (document.documentElement.lang || undefined);
    }

    function dayKey(date) {
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    }

    // ---- the badges -------------------------------------------------------------
    // After a rebuild of the badges, bump this ?v= by hand together with the
    // ones in html/ranked.html (RANKED-SPEC 6): publish.js does not look into
    // photos/ranks/.
    function badgeUrl(key, small) {
        return '/photos/ranks/' + keyOf(key) + (small ? '-sm' : '') + '.png?v=1';
    }

    // Beside a name: a 32x24 window on the badge (violet.css .rank-ico-name),
    // the 256 file only on screens dense enough to need it. Decorative: the
    // rank's name is always in the text or the label next to it. Unranked
    // shows no badge (its dark emblem is lost that small).
    function badgeHtml(key, { width = 32, height = 24, cls = 'rank-ico-name' } = {}) {
        if (keyOf(key) === 'unranked') return '';
        const small = badgeUrl(key, true);
        const large = badgeUrl(key, false);
        return '<img class="' + escapeHtml(cls) + '" src="' + small + '" srcset="' + small + ' 96w, ' + large + ' 256w" sizes="' +
            Number(width) + 'px" alt="" width="' + Number(width) + '" height="' + Number(height) + '" decoding="async">';
    }

    // ---- rank points in words ------------------------------------------------------
    function points(n, { plus = false } = {}) {
        const value = Math.round(Number(n) || 0);
        if (value < 0) return fill('-{n} RP', { n: (-value).toLocaleString(lang()) });
        return fill(plus ? '+{n} RP' : '{n} RP', { n: value.toLocaleString(lang()) });
    }

    // ---- what to show for an answer ------------------------------------------------------
    // Every value the database sent is checked before it is used: a number
    // that is not one counts as 0, a rank that is not a key as Unranked.
    const isNum = (value) => (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) &&
        Number.isFinite(Number(value));
    const int = (value) => (isNum(value) ? Math.round(Number(value)) : 0);
    const count = (value) => Math.max(0, int(value)).toLocaleString(lang());
    const clamp01 = (value) => Math.min(1, Math.max(0, value));
    const moment = (value) => (typeof value === 'string' ? Date.parse(value) : NaN);

    // When each answer came (performance.now()), kept beside the answers and
    // never written into them. An answer this script did not hand out counts
    // as arriving the first time it is asked about.
    const arrivals = new WeakMap();
    function arrivalOf(mine) {
        if (!arrivals.has(mine)) arrivals.set(mine, performance.now());
        return arrivals.get(mine);
    }

    // ms until Ranked opens, by the server's clock: its two timestamps and the
    // time since the answer came, so a phone with a wrong date still counts
    // down right. Never below 0; null when the dates do not parse.
    function lockLeft(mine) {
        const opens = moment(mine.unlocks_at);
        const asked = moment(mine.now);
        if (!Number.isFinite(opens) || !Number.isFinite(asked)) return null;
        const came = arrivalOf(mine);
        return Math.max(0, opens - asked - (performance.now() - came));
    }

    // "in 6 days", "in 23 hours", "in 12 min": rounded up, so it never
    // promises sooner than true. Nothing without a time to count.
    function countdown(left) {
        if (left == null) return '';
        if (left > DAY_MS) return fill('in {n} days', { n: count(Math.ceil(left / DAY_MS)) });
        if (left > HOUR_MS) return fill('in {n} hours', { n: count(Math.ceil(left / HOUR_MS)) });
        return fill('in {n} min', { n: count(Math.max(1, Math.ceil(left / MINUTE_MS))) });
    }

    // The division fields of a status without a rank: the title alone.
    function noDivision(title) {
        return { division: null, label: title, labelHtml: escapeHtml(title), next: null, nextLabel: '', need: null, band: null };
    }

    // Ranked opens a week after you join: "Ranked" and the time left, the bar
    // the share of the lock already gone.
    function lockedStatus(mine) {
        const left = lockLeft(mine);
        const span = int(mine.rules && mine.rules.lock_days) * DAY_MS;
        const value = countdown(left);
        return Object.assign(noDivision(t('Ranked')), {
            state: 'locked', rank: 'unranked', title: t('Ranked'), value, valueHtml: escapeHtml(value), left,
            fill: left == null || span <= 0 ? 0 : clamp01(1 - left / span), to: null
        });
    }

    // No rank yet: "Unranked" and the workouts done of those a rank needs.
    function unplacedStatus(mine) {
        const needed = Math.max(0, int(mine.rules && mine.rules.placement));
        const done = Math.min(Math.max(0, int(mine.workouts)), needed);
        const value = needed ? fill('{n} of {m} workouts', { n: count(done), m: count(needed) }) : '';
        return Object.assign(noDivision(t('Unranked')), {
            state: 'unplaced', rank: 'unranked', title: t('Unranked'), value, valueHtml: escapeHtml(value), left: null,
            fill: needed ? done / needed : 0, to: null
        });
    }

    // "1,240 RP" as markup, split around its number so a page can set the
    // number apart or leave the unit out: <b>1,240</b><small> RP</small>.
    function pointsHtml(rp) {
        const number = count(rp);
        const words = points(Math.max(0, int(rp)));
        const at = words.indexOf(number);
        if (at < 0) return escapeHtml(words);
        const unit = (text) => (text ? '<small>' + escapeHtml(text) + '</small>' : '');
        return unit(words.slice(0, at)) + '<b>' + escapeHtml(number) + '</b>' + unit(words.slice(at + number.length));
    }

    // ---- divisions ------------------------------------------------------------------
    // Each ladder rank's line, from my_rank()'s ladder ([{rank, from}]), from
    // rules with ladder + lines, or from the copy above for any rank missing.
    function lineMap(source) {
        const lines = {};
        LADDER.forEach((rank, i) => { lines[rank] = LINES[i]; });
        if (Array.isArray(source)) {
            source.forEach((step) => {
                if (step && LADDER.includes(step.rank) && isNum(step.from)) lines[step.rank] = int(step.from);
            });
        } else if (source && Array.isArray(source.ladder) && Array.isArray(source.lines)) {
            source.ladder.forEach((rank, i) => {
                if (LADDER.includes(rank) && isNum(source.lines[i])) lines[rank] = int(source.lines[i]);
            });
        }
        return lines;
    }

    // [III, II, I]: where each division starts. null for a rank without
    // divisions (Universal, Olympian, Unranked, anything unknown).
    function divisionLines(rank, ladder) {
        const at = LADDER.indexOf(rank);
        if (at < 0 || at >= LADDER.length - 1) return null;
        const lines = lineMap(ladder);
        const line = lines[rank];
        const span = lines[LADDER[at + 1]] - line;
        if (!(span > 0)) return null;
        return DIVISIONS.map((label, k) => line + Math.round(span * k / (DIVISIONS.length * DIVISION_STEP)) * DIVISION_STEP);
    }

    // The division `rp` sits in within `rank`: its index (0 is III), label,
    // band (from its line to the next division's, or to the next rank's for
    // I) and what comes next ({rank, label}: label '' for a rank without
    // divisions, as Universal after Grandmaster I). null without divisions.
    function division(rank, rp, ladder) {
        const cuts = divisionLines(rank, ladder);
        if (!cuts) return null;
        const held = Math.max(0, int(rp));
        let index = 0;
        cuts.forEach((cut, k) => { if (held >= cut) index = k; });
        const lines = lineMap(ladder);
        const above = LADDER[LADDER.indexOf(rank) + 1];
        const last = index === DIVISIONS.length - 1;
        const next = !last ? { rank, label: DIVISIONS[index + 1] }
            : { rank: above, label: divisionLines(above, ladder) ? DIVISIONS[0] : '' };
        return { index, label: DIVISIONS[index], from: cuts[index], to: last ? lines[above] : cuts[index + 1], next };
    }

    // "Gold II": the rank's name translated, the numeral as it is.
    function divisionLabel(rank, label) {
        const name = t(NAMES[keyOf(rank)]);
        return label ? fill('{rank} {division}', { rank: name, division: label }) : name;
    }

    // The same as markup, so i18n.js can translate the name on its own and
    // never touches the numeral.
    function divisionHtml(rank, label) {
        const name = '<span class="rank-name">' + escapeHtml(NAMES[keyOf(rank)]) + '</span>';
        if (!label) return name;
        const numeral = '<span class="rank-div" data-no-translate>' + escapeHtml(label) + '</span>';
        return escapeHtml(t('{rank} {division}')).replace('{rank}', name).replace('{division}', numeral);
    }

    // How far into your rank's band you are and the rank the bar fills
    // towards; full, on the rank you hold, for an Olympian or with no rank above.
    // With divisions the bar is the division's band (Gold II: 1,200 to 1,500).
    function placedBar(mine, rank, div) {
        const next = mine.next;
        const rp = Math.max(0, int(mine.rp));
        if (div) {
            const span = div.to - div.from;
            const share = span > 0 ? clamp01((rp - div.from) / span) : 1;
            return { fill: Math.max(share, MIN_FILL), to: next && KEYS.includes(next.rank) ? next.rank : div.next.rank,
                band: { from: div.from, to: div.to }, need: Math.max(0, div.to - rp) };
        }
        if (rank === 'olympian' || !next || !KEYS.includes(next.rank) || !isNum(next.at)) {
            return { fill: 1, to: rank, band: null, need: null };
        }
        const line = int(mine.line);
        const span = int(next.at) - line;
        const share = span > 0 ? clamp01((rp - line) / span) : 1;
        return { fill: Math.max(share, MIN_FILL), to: next.rank, band: { from: line, to: int(next.at) }, need: Math.max(0, int(next.at) - rp) };
    }

    // A rank: its name (with the division) and your RP.
    function placedStatus(mine) {
        const rank = keyOf(mine.rank);
        const div = division(rank, mine.rp, mine.ladder || mine.rules);
        const bar = placedBar(mine, rank, div);
        const next = div ? div.next : (bar.to && bar.to !== rank ? { rank: bar.to, label: '' } : null);
        return {
            state: 'placed', rank, title: t(NAMES[rank]), value: points(Math.max(0, int(mine.rp))), valueHtml: pointsHtml(mine.rp),
            left: null, fill: bar.fill, to: bar.to,
            division: div,
            label: divisionLabel(rank, div ? div.label : ''),
            labelHtml: divisionHtml(rank, div ? div.label : ''),
            next,
            nextLabel: next ? divisionLabel(next.rank, next.label) : '',
            need: bar.need,
            band: bar.band
        };
    }

    // What to show for a my_rank() answer at the moment it is asked: the one
    // place that knows the three states, their words, the time left on the
    // lock and how full a bar is. It reads the answer, the clock and when the
    // answer came, and changes nothing. null when there is no answer.
    function status(mine) {
        if (!mine || typeof mine !== 'object') return null;
        if (mine.locked === true) return lockedStatus(mine);
        if (mine.placed !== true || keyOf(mine.rank) === 'unranked') return unplacedStatus(mine);
        return placedStatus(mine);
    }

    // ---- your rank and the rules ------------------------------------------------------
    // Before ranked-migration.sql (or orange-migration.sql) has run the
    // database answers PGRST202 for a function, 42703 or PGRST204 for a
    // column, 42883 or "... does not exist": pages then simply show less,
    // quietly. Never remembered past the page: the SQL can run at any moment.
    const MISSING_CODES = ['PGRST202', 'PGRST204', '42703', '42883'];
    function isMissing(error) {
        return Boolean(error) && (MISSING_CODES.includes(error.code)
            || /Could not find the (function|.+ column)|does not exist/i.test(String(error.message || '')));
    }

    // For a ranked function call: only "this function is not there yet" is
    // quiet. A 42703 / 42883 raised inside a function that is there is a real
    // bug, so it is warned about (once per function) even though the page
    // still shows less.
    const FUNCTION_MISSING = /Could not find the function|function .* does not exist/i;
    const warnedInside = new Set();
    function isMissingFunction(error) {
        if (!error) return false;
        if (error.code === 'PGRST202' || FUNCTION_MISSING.test(String(error.message || ''))) return true;
        if (!isMissing(error)) return false;
        if (!warnedInside.has(error.code + ':' + error.message)) {
            warnedInside.add(error.code + ':' + error.message);
            console.warn('A ranked function answered ' + error.code + ':', error.message);
        }
        return true;
    }

    async function ask(name, args) {
        const db = window.broteinSupabase;
        if (!db) return null;
        try {
            const { data, error } = await db.rpc(name, args);
            if (error) {
                if (!isMissingFunction(error)) console.warn('Could not load ' + name + ':', error.message);
                return null;
            }
            return data && typeof data === 'object' ? data : null;
        } catch (error) {
            console.warn('Could not load ' + name + ':', error && error.message);
            return null;
        }
    }

    let mine = null;            // the newest my_rank() call
    let underWay = false;       // ... while it is still out
    let askedAt = -Infinity;    // ... and when it went out (performance.now())
    let newest = null;          // the newest answer that came
    let newestClock = 0;        // ... and the device's clock when it came (Date.now())
    let lockTimer = null;       // the site's one timer: it runs only while that answer is locked
    let endWaits = 0;           // waits for the lock's end in a row

    function announce(answer) {
        document.dispatchEvent(new CustomEvent('brotein:rank', { detail: { mine: answer } }));
    }

    // While the newest answer is locked it is announced again every
    // LOCK_TICK_MS, as the time left moves. The last stretch is one wait for
    // the lock's end: your rank is then asked for again, no sooner than
    // LOCK_RETRY_MS after the last ask. An answer that still says locked is
    // waited on twice as long as the one before, up to the tick's pace, so a
    // lock that does not open on time is never asked about every second. The
    // first answer that is not locked stops the timer.
    function watchLock() {
        clearTimeout(lockTimer);
        lockTimer = null;
        const left = newest && newest.locked === true ? lockLeft(newest) : null;
        if (left == null || left > LOCK_TICK_MS) endWaits = 0;
        if (left == null) return;
        if (left > LOCK_TICK_MS) {
            lockTimer = setTimeout(lockTick, LOCK_TICK_MS);
            return;
        }
        const pace = Math.min(LOCK_TICK_MS, LOCK_RETRY_MS * 2 ** endWaits);
        const sinceAsked = performance.now() - askedAt;
        endWaits += 1;
        lockTimer = setTimeout(lockOver, Math.ceil(Math.max(left, pace - sinceAsked)));
    }

    function lockTick() {
        announce(newest);
        watchLock();
    }

    // An ask that fails is tried again at the tick's pace.
    function lockOver() {
        lockTimer = null;
        myRank({ fresh: true }).then((answer) => {
            if (!answer && !lockTimer) lockTimer = setTimeout(lockOver, LOCK_TICK_MS);
        });
    }

    function arrived(answer) {
        arrivals.set(answer, performance.now());
        newest = answer;
        newestClock = Date.now();
        announce(answer);
        watchLock();
    }

    // A phone that slept: performance.now() stood still while the server's
    // clock ran on, so the lock would count down late. The device's own clock
    // shows the gap (it is only compared with itself, so a wrong date does no
    // harm). Shown again with more than a tick of it, your rank is asked for
    // again and the server's clock decides.
    function sleptWhileLocked() {
        if (!newest || newest.locked !== true) return false;
        const awake = performance.now() - arrivalOf(newest);
        return Date.now() - newestClock - awake > LOCK_TICK_MS;
    }
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && sleptWhileLocked()) myRank({ fresh: true });
    });

    function myRank({ fresh = false } = {}) {
        if (mine && (underWay || !fresh)) return mine;
        underWay = true;
        askedAt = performance.now();
        mine = ask('my_rank', { p_today: dayKey(new Date()) }).then((data) => {
            underWay = false;
            const answer = data && KEYS.includes(data.rank) ? data : null;
            if (answer) arrived(answer);
            return answer;
        });
        return mine;
    }

    let rulesAsked = null;
    function rules() {
        if (!rulesAsked) rulesAsked = ask('ranked_rules', {});
        return rulesAsked;
    }

    // ---- the rank beside a name ----------------------------------------------------------
    const ranksOf = new Map();      // username (lower case) -> a rank key, or '' for no such member
    const divisionsOf = new Map();  // username (lower case) -> 'III' | 'II' | 'I' (none: no division)
    let waiting = new Set();
    let asking = null;
    let stopped = false;            // after one error (no ranks yet, offline) nothing more is asked this visit
    let noDivisions = false;        // rank_divisions() is not there yet: rank_badges() for this visit

    // The separator, the badge and the rank's name (its own text node, for
    // i18n.js), the last two kept on one line; Unranked is the word alone.
    function paint(el) {
        const user = String(el.dataset.rank || '').toLowerCase();
        if (!ranksOf.has(user)) return false;
        const rank = ranksOf.get(user);
        el.dataset.rankDone = '1';
        if (!rank) {
            el.textContent = '';
            el.removeAttribute('title');
            return true;
        }
        // The space before the dot does not break, so a line never starts with
        // it; the separator is its own span, so a page can leave it out (the
        // chat header does on a narrow phone, where it shows the rank alone).
        const sep = String(el.dataset.rankSep || '').replace(/^ /, '\u00a0');
        el.innerHTML = (sep ? '<span class="rank-sep">' + escapeHtml(sep) + '</span>' : '') + '<span class="rank-tag">' + badgeHtml(rank) +
            divisionHtml(rank, divisionsOf.get(user) || '') + '</span>';
        // "Gold rank" on hover; "Unranked" needs no more words.
        if (rank === 'unranked') el.removeAttribute('title');
        else el.title = fill('{rank} rank', { rank: t(NAMES[rank]) });
        return true;
    }

    async function call(name, names) {
        try {
            return await window.broteinSupabase.rpc(name, { p_usernames: names, p_today: dayKey(new Date()) });
        } catch (error) {
            return { data: null, error };
        }
    }

    // The ranks (and divisions) of up to BATCH_MAX names: rank_divisions(),
    // or rank_badges() once that is missing. Rows {username, rank, division,
    // place}; null when neither answers.
    async function fetchRanks(names) {
        if (!window.broteinSupabase || stopped || !names.length) return null;
        if (!noDivisions) {
            const answer = await call('rank_divisions', names);
            if (!answer.error) return cleanRows(answer.data, true);
            if (!isMissingFunction(answer.error)) {
                console.warn('Could not load ranks:', answer.error.message);
                stopped = true;
                return null;
            }
            noDivisions = true;
        }
        const answer = await call('rank_badges', names);
        if (!answer.error) return cleanRows(answer.data, false);
        stopped = true;
        if (!isMissingFunction(answer.error)) console.warn('Could not load ranks:', answer.error.message);
        return null;
    }

    function cleanRows(data, withDivisions) {
        return (Array.isArray(data) ? data : []).filter((row) => row && typeof row.username === 'string').map((row) => ({
            username: row.username,
            rank: keyOf(row.rank),
            division: withDivisions && divisionLines(keyOf(row.rank)) ? SERVER_DIVISION[row.division] || null : null,
            place: isNum(row.place) ? int(row.place) : null
        }));
    }

    function remember(names, rows) {
        names.forEach((name) => { if (!ranksOf.has(name)) ranksOf.set(name, ''); });
        rows.forEach((row) => {
            const user = row.username.toLowerCase();
            ranksOf.set(user, row.rank);
            if (row.division) divisionsOf.set(user, row.division);
            else divisionsOf.delete(user);
        });
    }

    async function askBadges() {
        asking = null;
        const names = [...waiting].slice(0, BATCH_MAX);
        waiting = new Set([...waiting].slice(BATCH_MAX));
        const rows = await fetchRanks(names);
        if (!rows) {
            waiting = new Set();
            return;
        }
        remember(names, rows);
        document.querySelectorAll('[data-rank]:not([data-rank-done])').forEach(paint);
        if (waiting.size) asking = setTimeout(askBadges, 0);
    }

    // For a page that wants the rows themselves (a header that shows the
    // division beside a name): the same calls and fallback as the labels.
    async function rankDivisions(usernames) {
        const names = [...new Set([].concat(usernames || []).filter((u) => typeof u === 'string' && u)
            .map((u) => u.replace(/^@/, '').toLowerCase()))].slice(0, BATCH_MAX);
        const rows = await fetchRanks(names);
        if (!rows) return [];
        remember(names, rows);
        return rows;
    }

    function scan(root) {
        if (!root || !root.querySelectorAll) return;
        const slots = root.matches && root.matches('[data-rank]:not([data-rank-done])') ? [root] : [];
        root.querySelectorAll('[data-rank]:not([data-rank-done])').forEach((el) => slots.push(el));
        slots.forEach((el) => {
            if (paint(el) || stopped) return;
            const user = String(el.dataset.rank || '').toLowerCase();
            if (user) waiting.add(user);
        });
        if (waiting.size && !asking && !stopped) asking = setTimeout(askBadges, BATCH_MS);
    }

    // A rank the page already knows (your own, from my_rank): painted at once,
    // never asked for. Call it before the name goes on the page.
    function knowRank(username, rank, label) {
        if (!username) return;
        const user = String(username).toLowerCase();
        ranksOf.set(user, keyOf(rank));
        if (DIVISIONS.includes(label) && divisionLines(keyOf(rank))) divisionsOf.set(user, label);
        else divisionsOf.delete(user);
        document.querySelectorAll('[data-rank]').forEach((el) => {
            if (String(el.dataset.rank).toLowerCase() === user) paint(el);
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

    // A new language: the labels are made again (i18n.js translates the names
    // itself). After i18n.js's own listener, which runs later (it is deferred).
    document.addEventListener('languagechange', () => setTimeout(() => {
        document.querySelectorAll('[data-rank][data-rank-done]').forEach(paint);
    }));

    window.BroteinRanks = Object.freeze({
        KEYS: Object.freeze(KEYS.slice()),
        name: (key) => NAMES[keyOf(key)],
        index: (key) => KEYS.indexOf(keyOf(key)),
        badgeUrl,
        badgeHtml,
        myRank,
        status,
        rules,
        points,
        knowRank,
        DIVISIONS: Object.freeze(DIVISIONS.slice()),
        LINES: Object.freeze(LINES.slice()),
        division,
        divisionLines,
        divisionLabel,
        divisionHtml,
        rankDivisions,
        isMissing
    });
})();
