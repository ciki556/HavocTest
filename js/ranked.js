// The Ranked page (html/ranked.html): your rank this season, this week's RP,
// the ranks, how RP works and the top 100. Everything is worked out in the
// database (my_rank and ranked_leaderboard in supabase/ranked-migration.sql),
// so this page only shows it, with nothing stored. Your rank comes through
// ranks.js, which also tells its state (Ranked still locked, no rank yet, a
// rank) and counts the lock down: the page draws again when ranks.js
// announces an answer ('brotein:rank') and never polls. Back on the page
// (the Back button, or the app shown again after a while) it loads again.
// Every value from the database is checked, and escaped before it goes into
// markup.
(function () {
    'use strict';

    const db = window.broteinSupabase;
    const $ = (id) => document.getElementById(id);
    // Text this script composes is translated through i18n.js (keyed by the
    // English); templates are translated whole, then filled.
    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);

    // ---- the ranks ------------------------------------------------------------
    // The 11 ranks in order, their English names and their badges: js/ranks.js,
    // loaded just before this script. Without it the page shows its error state.
    const RANKS = window.BroteinRanks;

    const BOARD_SIZE = 100;
    const TOP_MARKED = 3;               // places on the podium (js/ranked-board.js)
    const PLACE_SHOWN = 0.5;            // the hero shows your place while it is in this top share of the list
    const FACES_AHEAD = '600px 0px';    // faces are drawn this far before they scroll into view
    const PIN_ROOM = 34;                // px of list above your pinned row before it pins
    const STALE_MS = 60 * 1000;         // shown again after this long, the page loads again
    const FAIL = 'Could not load ranks. Check your connection and try again.';
    // Every number the copy uses comes from my_rank() (its rules and its
    // ladder), never from here.
    const RULE_KEYS = ['workout_sets', 'workout_tick', 'kept_rp', 'kept_days', 'kept_set_days', 'idle_skips', 'lock_days',
        'placement', 'olympians', 'duel_finish', 'duel_per', 'duel_bonus_wins'];
    // A row of this week's list: its icon and title, by kind. "place" is the
    // RP your first rank's placement added.
    const KINDS = {
        workout: { icon: 'dumbbell', title: 'Workout' },
        tick: { icon: 'check', title: 'Workout ticked off' },
        week: { icon: 'calendar', title: 'Week kept' },
        duel: { icon: 'swords', title: 'Duel' },
        run: { icon: 'pulse', title: 'Run' },
        event: { icon: 'star', title: 'Event' },
        place: { icon: 'trophy', title: 'Placement' },
        skip: { icon: 'x', title: 'Skipped day' }
    };
    // The orange outline icons (js/havoc-icons.js); nothing when it did not load.
    const icon = (name) => (window.FL_ICON ? window.FL_ICON(name) : '');
    // A week with no training is charged on its Sunday as extra skipped days
    // (note "inactive"): they show as one row with this title.
    const IDLE_TITLE = 'Week without training';
    // Rows that are a day of training, and those with sets logged (a run
    // counts as a logged workout day, RANKED-SPEC 2.8).
    const TRAINED = ['workout', 'tick', 'run'];
    const LOGGED = ['workout', 'run'];

    // ---- small helpers --------------------------------------------------------
    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    // A number keeps its short unit on its line: "20 RP", "8 pts".
    const UNIT_GAP = /(\d)(<\/b>)? (?=[A-Za-z\u00C0-\u024F]{1,3}(?![A-Za-z\u00C0-\u024F]))/g;

    // Text with numbers in it, translated as a whole ("{n} RP to {rank}").
    function fill(template, values) {
        return t(template).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match))
            .replace(UNIT_GAP, (match, digit, close) => digit + (close || '') + '\u00a0');
    }

    // The same, as markup: the template is escaped, the values are markup
    // already (escape them before passing them in).
    function fillHtml(template, values) {
        return escapeHtml(t(template)).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match))
            .replace(UNIT_GAP, (match, digit, close) => digit + (close || '') + '&nbsp;');
    }

    function lang() {
        return window.BroteinI18n ? window.BroteinI18n.getLanguage() : (document.documentElement.lang || undefined);
    }

    const num = (value) => Number(value).toLocaleString(lang());
    const two = (value) => String(value).padStart(2, '0');

    function dayKey(date) {
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    }

    function parseDay(key) {
        return new Date(key + 'T00:00:00');
    }

    function addDays(key, n) {
        const date = parseDay(key);
        date.setDate(date.getDate() + n);
        return dayKey(date);
    }

    // Dates read day/month everywhere: 27/10.
    function dayMonth(key) {
        const date = parseDay(key);
        return String(date.getDate()).padStart(2, '0') + '/' + String(date.getMonth() + 1).padStart(2, '0');
    }

    // The same with the year when it is not this year: 02/01/2028.
    function dayMonthYear(key, today) {
        return key.slice(0, 4) === today.slice(0, 4) ? dayMonth(key) : dayMonth(key) + '/' + key.slice(0, 4);
    }

    // Monday 1 to Sunday 7.
    const isoWeekday = (key) => ((parseDay(key).getDay() + 6) % 7) + 1;

    // "Today", "Yesterday", or "Monday 10/05".
    function dayLabel(key, today) {
        if (key === today) return t('Today');
        if (key === addDays(today, -1)) return t('Yesterday');
        const weekday = parseDay(key).toLocaleDateString(lang(), { weekday: 'long' });
        return weekday.charAt(0).toLocaleUpperCase(lang()) + weekday.slice(1) + ' ' + dayMonth(key);
    }

    function initials(name) {
        const clean = String(name || '').replace(/^@/, '').replace(/[^\p{L}\p{N}]/gu, '');
        return clean ? clean.slice(0, 2).toUpperCase() : '';
    }

    // ---- checking what the database sent ----------------------------------------
    const isNum = (value) => value !== null && value !== '' && typeof value !== 'boolean' && Number.isFinite(Number(value));
    const int = (value) => (isNum(value) ? Math.round(Number(value)) : 0);
    const intOrNull = (value) => (isNum(value) ? Math.round(Number(value)) : null);
    const rankKey = (value) => (RANKS.KEYS.includes(value) ? value : 'unranked');
    // A rank someone can hold, or null.
    const heldRank = (value) => (RANKS.KEYS.includes(value) && value !== 'unranked' ? value : null);
    const dateKey = (value) => (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null);
    // A moment the database sent ("2026-11-20T03:40:00+00:00") as a Date, or null.
    function momentOrNull(value) {
        const ms = typeof value === 'string' ? Date.parse(value) : NaN;
        return Number.isFinite(ms) ? new Date(ms) : null;
    }

    function cleanSeason(season) {
        if (!season || !isNum(season.year) || !dateKey(season.ends_on)) return null;
        return { year: int(season.year), name: String(season.name || ''), endsOn: season.ends_on };
    }

    function cleanRules(rules) {
        if (!rules || typeof rules !== 'object') return null;
        const out = {};
        for (const key of RULE_KEYS) {
            if (!isNum(rules[key])) return null;
            out[key] = int(rules[key]);
        }
        return out.placement > 0 ? out : null;
    }

    function cleanWeek(week) {
        const items = week && Array.isArray(week.items) ? week.items : [];
        return {
            workouts: Math.max(0, int(week && week.workouts)),
            kept: Boolean(week && week.kept === true),
            items: items.filter((item) => item && KINDS[item.kind] && dateKey(item.d) && isNum(item.rp))
                .map((item) => ({ d: item.d, kind: item.kind, rp: int(item.rp), note: typeof item.note === 'string' ? item.note : null }))
        };
    }

    function cleanLadder(ladder) {
        return (Array.isArray(ladder) ? ladder : [])
            .filter((step) => step && RANKS.KEYS.includes(step.rank) && isNum(step.from) && isNum(step.skip))
            .map((step) => ({ rank: step.rank, from: int(step.from), skip: int(step.skip) }));
    }

    function cleanLast(last) {
        const season = last && cleanSeason(last);
        return season ? Object.assign(season, { rank: rankKey(last.rank), position: intOrNull(last.position) }) : null;
    }

    // The rank your season started at and the RP that added, or null.
    function cleanPlacement(placement) {
        const rank = placement ? heldRank(placement.rank) : null;
        return rank ? { rank, rp: Math.max(0, int(placement.rp)) } : null;
    }

    // my_rank(): the shape in the Part 3 contract, section 3.7. Which state it
    // is (Ranked still locked, no rank yet, a rank) is ranks.js's to tell; the
    // answer itself is kept for its status().
    function cleanMine(data) {
        const state = RANKS.status(data);
        const season = state && cleanSeason(data.season);
        const rules = state && cleanRules(data.rules);
        if (!season || !rules) return null;
        const next = data.next && RANKS.KEYS.includes(data.next.rank) && isNum(data.next.at)
            ? { rank: data.next.rank, at: int(data.next.at), need: Math.max(0, int(data.next.need)) } : null;
        return {
            raw: data, season, rules, next,
            locked: state.state === 'locked',
            placed: state.state === 'placed',
            rank: state.rank,
            best: rankKey(data.best),
            rp: Math.max(0, int(data.rp)),
            line: intOrNull(data.line),
            position: intOrNull(data.position),
            total: Math.max(0, int(data.total)),
            opensAt: momentOrNull(data.unlocks_at),
            placeTop: heldRank(data.place_top),
            placeEachSeason: data.rules.place_each_season === true,
            placement: cleanPlacement(data.placement),
            week: cleanWeek(data.week),
            ladder: cleanLadder(data.ladder),
            last: cleanLast(data.last_season)
        };
    }

    // ranked_leaderboard(): rows in place order, and where you are.
    function cleanBoard(data) {
        if (!data || typeof data !== 'object' || !Array.isArray(data.rows)) return null;
        const rows = data.rows
            .filter((row) => row && typeof row.username === 'string' && row.username && isNum(row.position))
            .slice(0, BOARD_SIZE)
            .map((row) => ({
                position: int(row.position), username: row.username,
                avatarUrl: typeof row.avatar_url === 'string' ? row.avatar_url : '',
                rank: rankKey(row.rank), rp: Math.max(0, int(row.rp)), me: row.me === true
            }));
        const me = data.me && typeof data.me === 'object' ? data.me : {};
        return {
            rows,
            total: Math.max(0, int(data.total)),
            me: { position: intOrNull(me.position), rank: rankKey(me.rank), rp: Math.max(0, int(me.rp)), placed: me.placed === true }
        };
    }

    // Not on yet (RANKED-SPEC 5.3): before ranked-migration.sql has run,
    // PostgREST answers PGRST202; with part of it run, "... does not exist".
    // load() logs which, as the page only says "coming soon".
    function isMissing(error) {
        if (!error) return false;
        return error.code === 'PGRST202' || /Could not find the function|does not exist/i.test(String(error.message || ''));
    }

    // ---- your rank ----------------------------------------------------------------
    function seasonName(season) {
        return season.name === 'Preseason' ? t('Preseason') : fill('Season {year}', { year: String(season.year) });
    }

    function rankName(key) {
        return t(RANKS.name(key));
    }

    function signedRp(n) {
        if (n > 0) return fill('+{n} RP', { n: num(n) });
        if (n < 0) return fill('-{n} RP', { n: num(-n) });
        return fill('{n} RP', { n: num(0) });
    }

    // Under the rank: your RP, or while Ranked is locked when it opens
    // ("Ranked opens in 6 days."; nothing when the time is not known).
    function rpHtml(m, state) {
        if (!m.locked) return `<span class="k-points rk-points">${icon('star')}<span>${fillHtml('{n} RP', { n: '<b>' + escapeHtml(num(m.rp)) + '</b>' })}</span></span>`;
        return state.value ? escapeHtml(fill('Ranked opens {when}.', { when: state.value })) : '';
    }

    // The moment Ranked opens, in your own time zone, as day/month and the
    // 24-hour clock: "Opens 18/11 at 14:30". Nothing without the moment.
    function opensText(m) {
        const at = m.opensAt;
        if (!at) return '';
        return fill('Opens {date} at {time}', {
            date: two(at.getDate()) + '/' + two(at.getMonth() + 1),
            time: two(at.getHours()) + ':' + two(at.getMinutes())
        });
    }

    // Under the bar on the left: what is next.
    function nextHtml(m, state) {
        if (m.locked) return escapeHtml(opensText(m));
        if (!m.placed) return escapeHtml(state.value);
        if (m.rank === 'olympian') return m.position ? escapeHtml(fill('#{n} in the top 100', { n: num(m.position) })) : '';
        if (state.nextLabel && state.need != null) return fillHtml('{n} RP to {rank}', { n: '<b>' + escapeHtml(num(state.need)) + '</b>', rank: escapeHtml(state.nextLabel) });
        if (!m.next) return '';
        return fillHtml('{n} RP to {rank}', { n: '<b>' + escapeHtml(num(m.next.need)) + '</b>', rank: escapeHtml(rankName(m.next.rank)) });
    }

    // What the bar measures: the lock, the way to a first rank, the next rank,
    // or (full, with no rank above: Olympian, or a Universal kept out of the
    // top 100) the rank you hold (PART2-SPEC D51).
    function barLabel(m, state) {
        if (m.locked) return t('Locked');
        if (!m.placed) return t('Progress to your first rank');
        if (state.nextLabel) return fill('Progress to {rank}', { rank: state.nextLabel });
        return state.to === m.rank ? fill('{rank} rank', { rank: rankName(m.rank) })
            : fill('Progress to {rank}', { rank: rankName(state.to) });
    }

    // Under the bar on the right: your place, while it is in the top half.
    // Lower down, the top 100's pinned row still shows it.
    function placeText(m) {
        if (m.rank === 'unranked' || m.rank === 'olympian' || m.position == null) return '';
        if (m.position > m.total * PLACE_SHOWN) return '';
        return fill('#{n} of {m}', { n: num(m.position), m: num(m.total) });
    }

    // Your rank's step on the ladder (an Olympian is on Universal's).
    function ownStep(m) {
        const key = m.rank === 'olympian' ? 'universal' : m.rank;
        return m.ladder.find((step) => step.rank === key) || null;
    }

    const trainedOn = (items, day) => items.some((item) => item.d === day && TRAINED.includes(item.kind));

    // Days you can still train on this week: the rest of it, and today
    // unless you have trained today.
    function daysOpen(week, today) {
        return 7 - isoWeekday(today) + (trainedOn(week.items, today) ? 0 : 1);
    }

    // The rank one skipped training day would leave you at: the step below
    // yours while your RP is less than your rank's price above its line. null
    // on the first step, without a rank, or with more RP than that.
    function rankAfterSkip(m) {
        const own = m.placed ? ownStep(m) : null;
        const at = own ? m.ladder.indexOf(own) : -1;
        if (at < 1 || m.line == null) return null;
        return m.rp - m.line < own.skip ? m.ladder[at - 1].rank : null;
    }

    // How a first rank is given: from the lifts you have logged, up to the
    // highest rank a placement can give; or, with placement by strength off,
    // by workouts alone.
    function firstRankText(m) {
        if (!m.placeTop) return fill('Your rank shows after {n} workouts.', { n: num(m.rules.placement) });
        return fill('After {placement} workouts your first rank is set from the lifts you have logged, up to {rank}.',
            { placement: num(m.rules.placement), rank: rankName(m.placeTop) });
    }

    // The one line on how to earn RP next: the first that applies. A week
    // that can no longer be kept (too few days left) gets the kept week's line.
    function earnText(m, today) {
        const rules = m.rules;
        const week = m.week;
        const left = rules.kept_days - week.workouts;
        if (week.kept || left > daysOpen(week, today)) return fill('Every logged workout adds {n} RP.', { n: num(rules.workout_sets) });
        if (left > 1) return fill('Train on {n} days this week for {rp} RP more.', { n: num(left), rp: num(rules.kept_rp) });
        if (left === 1 && week.items.some((item) => LOGGED.includes(item.kind))) {
            return fill('One more day of training this week: {rp} RP more.', { rp: num(rules.kept_rp) });
        }
        // Enough days, but none with sets logged yet (ticked off only).
        return fill('Log your sets in your next workout to keep the week: {rp} RP.', { rp: num(rules.kept_rp) });
    }

    // The one line under the bar. Locked: train as usual. Within one skipped
    // day of your rank's line: what that day would do. Else how to earn next.
    function hintText(m, today) {
        if (m.locked) return m.placeTop ? t('Train as usual. The lifts you log now set your first rank.') : firstRankText(m);
        const lower = rankAfterSkip(m);
        if (lower) return fill('One skipped training day would drop you to {rank}.', { rank: rankName(lower) });
        return earnText(m, today);
    }

    // Last season's result, once you had a rank in it: "Preseason: Gold", with
    // your place when it was in the top 100. Nothing without one.
    function lastSeasonText(m) {
        if (!m.last || m.last.rank === 'unranked') return '';
        const values = { season: seasonName(m.last), rank: rankName(m.last.rank), n: m.last.position == null ? '' : num(m.last.position) };
        return m.last.position != null && m.last.position <= m.rules.olympians
            ? fill('{season}: {rank}, #{n}', values) : fill('{season}: {rank}', values);
    }

    // The note under it. No rank yet: how the first one is given. With a rank:
    // last season's result, else the start your lifts gave you when it added
    // RP. Nothing while Ranked is locked.
    function lastText(m) {
        if (m.locked) return '';
        if (!m.placed) return firstRankText(m);
        const started = m.placement && m.placement.rp > 0
            ? fill('You started at {rank} from your lifts.', { rank: rankName(m.placement.rank) }) : '';
        return lastSeasonText(m) || started;
    }

    function note(id, text) {
        const el = $(id);
        el.querySelector('span').textContent = text || '';
        el.hidden = !text;
    }

    // The big badge fades in once it has loaded, over its skeleton. Drawn
    // again with the same rank, it stays as it is.
    function showBadge(key) {
        const img = $('rkBadge');
        const skeleton = $('rkBadgeSkel');
        const url = RANKS.badgeUrl(key, false);
        const art = img.parentElement;
        art.classList.toggle('is-metal', key === 'gold');
        art.style.setProperty('--rk-mask', `url("${url}")`);
        art.classList.toggle('is-locked', key === 'unranked');
        if (img.getAttribute('src') === url) return;
        const done = () => {
            skeleton.hidden = true;
            img.hidden = false;
            img.classList.add('is-in');
        };
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', () => { skeleton.hidden = true; }, { once: true });
        img.src = url;
    }

    // Your RP (or when Ranked opens), the bar and the line under it: the part
    // that moves while Ranked is locked, so it is drawn again whenever
    // ranks.js announces the same answer.
    // state: renderHero's status(), worked out once for the whole card. The
    // locked refresh asks again, since the time left moves.
    function renderProgress(m, state = RANKS.status(m.raw)) {
        $('rkRp').innerHTML = rpHtml(m, state);
        $('rkNext').innerHTML = nextHtml(m, state);
        const bar = $('rkBar');
        const words = (m.locked ? $('rkRp') : $('rkNext')).textContent;
        bar.setAttribute('aria-valuenow', String(Math.round(state.fill * 100)));
        bar.setAttribute('aria-label', barLabel(m, state));
        // Locked: the title already says so, so the line under it stays empty.
        $('rkBarLabel').textContent = m.locked ? '' : barLabel(m, state);
        $('rkBarPct').textContent = m.locked ? '' : Math.round(state.fill * 100) + '%';
        if (words) bar.setAttribute('aria-valuetext', words);
        else bar.removeAttribute('aria-valuetext');
        // Drawn empty first, so the fill slides to its place.
        requestAnimationFrame(() => requestAnimationFrame(() => bar.style.setProperty('--p', String(state.fill))));
    }

    function renderHero(m, today) {
        $('rkHero').classList.toggle('is-locked-card', m.locked);
        showBadge(m.rank);
        const state = RANKS.status(m.raw);
        if (m.locked || !state.labelHtml) $('rkRank').textContent = m.locked ? t('Locked') : rankName(m.rank);
        else $('rkRank').innerHTML = state.labelHtml;
        $('rkPlace').textContent = placeText(m);
        renderProgress(m, state);
        note('rkHint', hintText(m, today));
        note('rkLast', lastText(m));
    }

    function renderSeason(m, today) {
        $('rkSeason').textContent = fill('{season}, ends {date}', { season: seasonName(m.season), date: dayMonthYear(m.season.endsOn, today) });
    }

    // ---- this week ------------------------------------------------------------------
    const isIdle = (item) => item.kind === 'skip' && item.note === 'inactive';

    // The list as rows: a Sunday's "inactive" charges become one row with
    // their sum, so a week without training is not two identical lines.
    function weekRows(items) {
        return items.reduce((rows, item) => {
            const last = rows[rows.length - 1];
            if (last && isIdle(last) && isIdle(item) && last.d === item.d) {
                return rows.slice(0, -1).concat(Object.assign({}, last, { rp: last.rp + item.rp }));
            }
            return rows.concat(item);
        }, []);
    }

    // RP gained in violet, RP lost in red; a row that moved nothing ("0 RP":
    // a skipped day with no RP left to take) in plain ink.
    const rpTone = (rp) => (rp > 0 ? ' class="is-up"' : rp < 0 ? ' class="is-down"' : '');

    function weekRow(item, today) {
        const kind = KINDS[item.kind];
        const title = isIdle(item) ? IDLE_TITLE : kind.title;
        return `<li class="v-row"><span class="v-tile k-bubble${item.kind === 'skip' ? ' is-skip' : ''}${item.kind === 'week' ? ' is-kept' : ''}">${icon(kind.icon)}</span>` +
            `<span class="v-row-t"><b>${escapeHtml(t(title))}</b><small>${escapeHtml(dayLabel(item.d, today))}</small></span>` +
            `<em${rpTone(item.rp)}>${escapeHtml(signedRp(item.rp))}</em></li>`;
    }

    // The one line of a week with nothing in it.
    function emptyWeekText(m) {
        if (m.locked) return t('RP starts when Ranked opens.');
        return fill('Nothing yet this week. A logged workout is {n} RP.', { n: num(m.rules.workout_sets) });
    }

    // While Ranked is locked nothing earns or costs RP: no rows and no total.
    function renderWeek(m, today) {
        const items = m.locked ? [] : m.week.items;
        $('rkWeekRp').textContent = m.locked ? '' : signedRp(items.reduce((sum, item) => sum + item.rp, 0));
        $('rkWeek').innerHTML = items.length
            ? weekRows(items).map((item) => weekRow(item, today)).join('')
            : '<li class="rk-none">' + escapeHtml(emptyWeekText(m)) + '</li>';
        // Trained today: nothing left to do here.
        $('rkTrain').hidden = trainedOn(items, today);
    }

    // ---- the ranks ---------------------------------------------------------------------
    // A small badge: the 96px file, or the 256px one on screens dense enough
    // to need it (sizes is the box's width; every box is at least as wide as tall).
    function badgeImg(key, width, height, cls, lazy) {
        const small = escapeHtml(RANKS.badgeUrl(key, true));
        const large = escapeHtml(RANKS.badgeUrl(key, false));
        return `<img${cls ? ` class="${cls}"` : ''} src="${small}" srcset="${small} 96w, ${large} 256w" sizes="${width}px" alt=""` +
            ` width="${width}" height="${height}" decoding="async"${lazy ? ' loading="lazy"' : ''}>`;
    }

    // Beside each badge: where that rank starts, from the ladder the database sent.
    function stepNote(key, starts, rules) {
        if (key === 'unranked') return t('Before your first rank');
        if (key === 'olympian') return fill('Best {n} Universals', { n: num(rules.olympians) });
        return starts.has(key) ? fill('From {n} RP', { n: num(starts.get(key)) }) : '';
    }

    // All the ranks as an end-credits roll (the mockup): the line on the left,
    // the badge on the centre axis, the name on the right, highest rank first,
    // so the season reads upwards. Your own rank is lit.
    function renderLadder(m) {
        const starts = new Map(m.ladder.map((step) => [step.rank, step.from]));
        const current = m.locked ? -1 : RANKS.index(m.rank);
        const reached = Math.max(current, RANKS.index(m.best));
        $('rkRollSeason').textContent = seasonName(m.season);
        $('rkRollEnd').textContent = fill('{n} ranks. Everyone starts again at 0 each season.', { n: num(RANKS.KEYS.length) });
        $('rkLadder').innerHTML = RANKS.KEYS.map((key, i) => {
            const cls = 'rk-step' + (i === current ? ' is-me' : '') + (i > reached ? ' is-ahead' : '');
            const you = i === current ? `<small class="rk-step-you">${escapeHtml(fill('You, {n} RP', { n: num(m.rp) }))}</small>` : '';
            const cuts = i === current ? RANKS.divisionLines(key, m.ladder) : null;
            // Each cut stays on one line; the dot goes with the cut after it, so no line starts with one.
            const divs = cuts ? `<small class="rk-step-div" data-no-translate>${cuts.map((cut, k) =>
                `<span class="rk-div-cut">${k ? '· ' : ''}${escapeHtml(RANKS.DIVISIONS[k] + ' ' + num(cut))}</span>`).join(' ')}</small>` : '';
            return `<li class="${cls}"${i === current ? ' aria-current="step"' : ''}>${badgeImg(key, 44, 44, '', true)}` +
                `<span class="rk-step-name"><b>${escapeHtml(rankName(key))}</b>${you}</span><span class="rk-step-line">${escapeHtml(stepNote(key, starts, m.rules))}${divs}</span></li>`;
        }).reverse().join('');
    }

    // ---- how RP works --------------------------------------------------------------------
    // What a skipped training day costs, from the ladder's own prices. One
    // price for the first ranks and another from some rank up reads as both;
    // any other spread reads as your own rank's price (Bronze's while you
    // have none). Nothing when the ladder did not come.
    function priceText(m) {
        const steps = m.ladder;
        if (!steps.length) return '';
        const turn = steps.findIndex((step) => step.skip !== steps[0].skip);
        const twoPrices = turn > 0 && steps.slice(turn).every((step) => step.skip === steps[turn].skip);
        if (twoPrices) {
            return fill('Once you have a rank, every skipped training day costs {low} RP below {rank} and {high} RP from {rank} up. Rest days never count.',
                { low: num(steps[0].skip), high: num(steps[turn].skip), rank: rankName(steps[turn].rank) });
        }
        const own = ownStep(m) || steps[0];
        return fill('Once you have a rank, every skipped training day costs {cost} RP. Rest days never count.', { cost: num(own.skip) });
    }

    // Whatever the plan says, a week with no training counts as at least this many skipped days.
    function idleText(m) {
        return m.rules.idle_skips > 0 ? fill('A week with no training counts as at least {n} skipped days.', { n: num(m.rules.idle_skips) }) : '';
    }

    // When Ranked opens for a new member (left out with the lock off) and how
    // the first rank is given.
    function startRule(m) {
        const opens = m.rules.lock_days > 0 ? fill('Ranked opens {days} days after you join.', { days: num(m.rules.lock_days) }) : '';
        return [opens, firstRankText(m)].filter(Boolean).join(' ');
    }

    // A new season starts everyone at 0; where placement by strength repeats
    // each season, it says so.
    function seasonRule(m) {
        const again = m.placeEachSeason && Boolean(m.placeTop);
        if (m.season.name !== 'Preseason') {
            return t(again ? 'A season is a year. Everyone starts the next one at 0 and is placed again from their lifts.'
                : 'A season is a year. Everyone starts the next one at 0.');
        }
        return fill(again ? 'A season is a year. Season {year} starts {date}. Everyone starts it at 0 and is placed again from their lifts.'
            : 'A season is a year. Season {year} starts {date}, and everyone starts it at 0.',
            { year: String(m.season.year + 1), date: dayMonth(addDays(m.season.endsOn, 1)) });
    }

    function renderRules(m) {
        const r = m.rules;
        const lines = [
            ['dumbbell', fill('Log a workout: {sets} RP. Only ticked off: {tick} RP. Once a day.', { sets: num(r.workout_sets), tick: num(r.workout_tick) })],
            ['calendar', fill('Train on {days} days in a week, with sets logged on at least one, to keep the week: {kept} RP.',
                { days: num(r.kept_days), kept: num(r.kept_rp) })],
            ['swords', fill('Duels: when you both finish with 2 workouts, you each get {finish} RP, plus 1 for every {per} duel points you score. Win and add 1 for every {per} duel points your friend scores, up to {wins} wins a season against the same friend.',
                { finish: num(r.duel_finish), per: num(r.duel_per), wins: num(r.duel_bonus_wins) })],
            ['x', [priceText(m), idleText(m)].filter(Boolean).join(' ')],
            // Without a plan the walk counts every third day of a gap as a skipped training day.
            ['clock', t('Without a plan, every third day in a row without a workout counts as a skipped day.')],
            ['shield', t("If your RP falls below your rank's start, you drop a rank. RP never goes below 0. A saved week from the shop covers its 7 days. Savers keep your streak only.")],
            ['chart', startRule(m)],
            ['trophy', fill('Olympian is the best {olympians} Universals.', { olympians: num(r.olympians) })],
            ['trend-up', seasonRule(m)]
        ];
        $('rkRules').innerHTML = lines.filter(([, text]) => text)
            .map(([name, text]) => `<li>${icon(name)}<span>${escapeHtml(text)}</span></li>`).join('');
    }

    // ---- the top 100 -----------------------------------------------------------------------
    let myFace = { key: '', url: '' };
    let faceWatch = null;
    let pinWatch = null;

    // A face is a placeholder (the initials) until it nears the screen; then
    // avatars.js draws it, or puts the photo in.
    function faceHtml(key, url) {
        return `<span class="av" data-rk-face="${escapeHtml(key)}" data-rk-url="${escapeHtml(url || '')}" aria-hidden="true" data-no-translate>` +
            `${escapeHtml(initials(key))}</span>`;
    }

    function wakeFace(el) {
        if (!el.dataset.rkFace) return;
        el.setAttribute('data-avatar-url', el.dataset.rkUrl || '');
        el.setAttribute('data-avatar', el.dataset.rkFace);
    }

    function watchFaces(root) {
        const faces = root.querySelectorAll('[data-rk-face]');
        if (!('IntersectionObserver' in window)) {
            faces.forEach(wakeFace);
            return;
        }
        if (!faceWatch) {
            faceWatch = new IntersectionObserver((entries) => {
                entries.forEach((entry) => {
                    if (!entry.isIntersecting) return;
                    faceWatch.unobserve(entry.target);
                    wakeFace(entry.target);
                });
            }, { rootMargin: FACES_AHEAD });
        }
        faces.forEach((face) => faceWatch.observe(face));
    }

    // A row shows its RP as a bare number, so names keep the room; its label says "RP".
    // "Gold II" from a row's rank and RP (the ladder of the my_rank() answer on the page).
    let ladder = null;
    const divOf = (key, rp) => { const div = RANKS.division(key, rp, ladder); return div ? div.label : ''; };

    function tierHtml(key, rp) {
        return `<span class="rk-tier${key === 'olympian' ? ' is-olympian' : ''}">${badgeImg(key, 18, 18, 'rank-ico', true)}${RANKS.divisionHtml(key, divOf(key, rp))}</span>`;
    }

    function rowInner(place, face, name, key, rp) {
        return `<span class="rk-pos">${escapeHtml(num(place))}</span>${faceHtml(face.key, face.url)}` +
            `<span class="rk-who"><span class="rk-name" data-no-translate>${escapeHtml(name)}</span>${tierHtml(key, rp)}</span>` +
            `<span class="rk-pts">${escapeHtml(num(rp))}</span>`;
    }

    function rowLabel(place, name, key, rp) {
        return fill('#{n} {name}, {rank}, {rp}', { n: num(place), name, rank: RANKS.divisionLabel(key, divOf(key, rp)), rp: fill('{n} RP', { n: num(rp) }) });
    }

    const rowName = (row) => (row.me ? t('You') : '@' + row.username);
    const rowHref = (row) => (row.me ? '/html/dashboard.html' : '/html/profile.html?u=' + encodeURIComponent(row.username));
    // The podium (js/ranked-board.js) draws its three with these.
    const PODIUM = {
        esc: escapeHtml, num, t, name: rowName, href: rowHref,
        face: (row) => faceHtml(row.username, row.avatarUrl),
        tier: (row) => tierHtml(row.rank, row.rp),
        label: (row) => rowLabel(row.position, rowName(row), row.rank, row.rp)
    };

    function rowHtml(row) {
        const name = rowName(row);
        const href = rowHref(row);
        const cls = 'rk-row' + (row.position <= TOP_MARKED ? ' is-top' : '') + (row.me ? ' is-me' : '');
        return `<li${row.me ? ' class="is-me"' : ''}><a class="${cls}" href="${escapeHtml(href)}" aria-label="${escapeHtml(rowLabel(row.position, name, row.rank, row.rp))}">` +
            `${rowInner(row.position, { key: row.username, url: row.avatarUrl }, name, row.rank, row.rp)}</a></li>`;
    }

    // The pinned row sticks above the dock only while the list fills the
    // screen under it, so it never covers the first places as the list
    // scrolls into view; otherwise it rests after the list.
    function watchPin(link) {
        if (pinWatch) pinWatch.disconnect();
        if (!('IntersectionObserver' in window)) {
            link.classList.add('is-stuck');
            return;
        }
        const dock = window.HavocDock && window.HavocDock.height ? window.HavocDock.height() : 0;
        const room = Math.round(dock + link.offsetHeight + PIN_ROOM);
        pinWatch = new IntersectionObserver(([entry]) => link.classList.toggle('is-stuck', entry.isIntersecting),
            { rootMargin: `0px 0px -${room}px 0px` });
        pinWatch.observe($('rkBoard'));
    }

    // Below the top 100: your own row, after the list and pinned while it scrolls.
    function renderPinned(board) {
        const me = board.me;
        const listed = board.rows.some((row) => row.me);
        const pin = !listed && me.placed && me.position != null && board.rows.length > 0 && me.position > board.rows.length;
        const link = $('rkMe');
        $('rkGap').hidden = !pin;
        link.hidden = !pin;
        if (pinWatch) pinWatch.disconnect();
        if (!pin) return;
        const name = t('You');
        link.setAttribute('aria-label', rowLabel(me.position, name, me.rank, me.rp));
        link.innerHTML = rowInner(me.position, myFace, name, me.rank, me.rp);
        watchFaces(link);
        watchPin(link);
    }

    function renderBoard(board) {
        $('rkTotal').textContent = board.total ? fill('{n} ranked', { n: num(board.total) }) : '';
        const list = $('rkBoard');
        const podium = $('rkPodium');
        const drawsPodium = Boolean(window.BroteinRankedBoard) && board.rows.length > 0;
        if (faceWatch) faceWatch.disconnect();
        podium.innerHTML = drawsPodium ? window.BroteinRankedBoard.podium(board.rows, PODIUM) : '';
        podium.hidden = !drawsPodium;
        const rest = drawsPodium ? board.rows.slice(TOP_MARKED) : board.rows;
        list.innerHTML = board.rows.length
            ? rest.map(rowHtml).join('')
            : '<li class="rk-none">' + escapeHtml(t('Nobody has a rank yet this season.')) + '</li>';
        watchFaces(podium);
        watchFaces(list);
        renderPinned(board);
    }

    // ---- motion: what changed since the last visit ------------------------------------------
    // The page remembers the rank and RP it last showed (this device only). On
    // the next visit in the same season: RP that went up counts up (rp-countup),
    // but only on a day with a finished workout (other days it just shows the
    // new number, and the remembered RP still moves on so it never replays),
    // and a higher rank plays the opening credits (rank-up) once per rank. The
    // moment of the rank up itself is the workout's crack; this is the credits.
    // Nothing plays on a first visit, while Ranked is locked, or with motion off
    // (the modules show their end state then).
    const SEEN_KEY = 'brotein_ranked_seen';

    function readSeen() {
        try {
            const seen = JSON.parse(localStorage.getItem(SEEN_KEY) || 'null');
            return seen && typeof seen === 'object' && isNum(seen.season) && isNum(seen.rp) ? seen : null;
        } catch (error) {
            return null;
        }
    }

    function writeSeen(seen) {
        try {
            localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
        } catch (error) {
            // No storage: nothing is remembered, so nothing plays next time.
        }
    }

    // workout.js leaves sessionStorage['brotein_workout_finished'] = JSON
    // { date: 'YYYY-MM-DD' (local), ... } when a workout is finished.
    const FINISHED_KEY = 'brotein_workout_finished';

    function finishedToday() {
        try {
            const info = JSON.parse(sessionStorage.getItem(FINISHED_KEY) || 'null');
            return !!info && typeof info === 'object' && String(info.date || '').slice(0, 10) === dayKey(new Date());
        } catch (error) {
            return false;
        }
    }

    function countUp(m, from) {
        const number = $('rkRp').querySelector('b');
        if (!number) return;
        const band = m.placed ? RANKS.status(m.raw).band : null;
        const withBar = Boolean(band) && band.to > band.from;
        window.HM.play('rp-countup', $('rkHero'), withBar
            ? { from, to: m.rp, num: number, bar: $('rkBar'), floor: band.from, ceil: band.to, step: 0 }
            : { from, to: m.rp, num: number, bar: document.createElement('span') })
            // The module writes English digits: the page's own format comes back at the end.
            .then(() => { if (number.isConnected) number.textContent = num(m.rp); });
    }

    function playChanges(m) {
        if (m.locked) return;
        const was = readSeen();
        writeSeen({ season: m.season.year, rank: m.rank, rp: m.rp });
        const HM = window.HM;
        if (!was || was.season !== m.season.year || !HM) return;
        if (m.rp > was.rp && finishedToday() && HM.get('rp-countup')) countUp(m, int(was.rp));
        const rose = m.placed && RANKS.KEYS.includes(was.rank) && RANKS.index(m.rank) > RANKS.index(was.rank);
        const UI = window.HavocUI;
        if (!rose || !HM.get('rank-up') || !UI || !UI.once(`credits:${m.season.year}:${m.rank}`)) return;
        HM.play('rank-up', null, {
            rank: m.rank,
            name: rankName(m.rank),
            from: was.rank === 'unranked' ? '' : rankName(was.rank),
            line: fill('{n} RP', { n: num(m.line != null ? m.line : m.rp) })
        });
    }

    // ---- loading ---------------------------------------------------------------------------
    // i18n.js is deferred: wait for it before drawing anything with words in.
    const ready = new Promise((resolve) => {
        if (document.readyState !== 'loading') resolve();
        else document.addEventListener('DOMContentLoaded', resolve, { once: true });
    });

    let spoken = null;      // the language the page's words were last put together in

    // loading (skeletons), page, closed (not on yet) or fail (Try again).
    function show(state) {
        spoken = lang();
        $('main').setAttribute('aria-busy', String(state === 'loading'));
        $('rkBody').hidden = state === 'closed' || state === 'fail';
        $('rkClosed').hidden = state !== 'closed';
        $('rkFail').hidden = state !== 'fail';
        $('rkSeason').hidden = state === 'closed' || state === 'fail';
        if (state === 'fail') $('rkError').textContent = t(FAIL);
    }

    async function call(name, args) {
        try {
            return await db.rpc(name, args);
        } catch (error) {
            return { data: null, error };
        }
    }

    async function currentSession() {
        try {
            const { data } = await db.auth.getSession();
            return (data && data.session) || null;
        } catch (error) {
            return null;
        }
    }

    // Your face for the pinned row: the key and photo every page draws you with.
    async function myProfile(session) {
        const fallback = { key: session.user.id, url: '' };
        try {
            const { data, error } = await db.from('profiles').select('username, avatar_url').eq('id', session.user.id).maybeSingle();
            if (error || !data) return fallback;
            return { key: data.username || session.user.id, url: typeof data.avatar_url === 'string' ? data.avatar_url : '' };
        } catch (error) {
            return fallback;
        }
    }

    function render(m, board, today) {
        renderSeason(m, today);
        renderHero(m, today);
        renderWeek(m, today);
        renderLadder(m);
        renderRules(m);
        ladder = m.ladder;
        renderBoard(board);
    }

    let busy = false;
    let shown = null;       // what the page shows once it is drawn: your rank (m) and the top 100 (b)
    let latest = null;      // the newest answer ranks.js announced
    let loadedAt = 0;       // when the page last began to load, by the device's clock

    // What a load brought, checked. On a page already drawn, what did not
    // come again stays as it was (offline on the way back); an answer that
    // came and cannot be read is an error, as on the first load.
    function readLoad(mine, board, was) {
        return {
            m: mine ? cleanMine(mine) : (was && was.m),
            b: board.error ? (was && was.b) : cleanBoard(board.data),
            missed: board.error ? board.error.message : (mine ? '' : 'no answer for your rank')
        };
    }

    // Draws what a load brought; without your rank or the top 100, the fail state.
    function drawLoad(got, face, today) {
        if (!got.m || !got.b) {
            console.warn('Could not load ranks:', got.missed || 'unexpected answer');
            show('fail');
            return;
        }
        if (got.missed) console.warn('Could not load ranks again:', got.missed);
        myFace = face;
        shown = { m: got.m, b: got.b };
        render(got.m, got.b, today);
        show('page');
        playChanges(got.m);
    }

    // announced: an answer ranks.js has just announced. The page is drawn
    // around it and only the top 100 is asked for again; without one, your
    // rank is asked for too.
    async function load(announced) {
        if (busy) return;
        busy = true;
        loadedAt = Date.now();
        const was = shown;
        shown = null;
        // Try again hides while it loads: focus goes back to it, or to the page.
        const refocus = document.activeElement === $('rkRetry');
        let mine = null;
        try {
            // Signed out, gate.js has already sent the visitor away; no
            // Supabase (or no ranks.js) at all means a script could not be fetched.
            const session = db && RANKS ? await currentSession() : null;
            if (!session) {
                await ready;
                show('fail');
                return;
            }
            show('loading');
            const today = dayKey(new Date());
            const [answer, board, face] = await Promise.all([
                announced || RANKS.myRank({ fresh: true }),
                call('ranked_leaderboard', { p_limit: BOARD_SIZE, p_today: today }),
                myProfile(session)
            ]);
            mine = answer;
            await ready;
            // A database without ranks has no top 100 either (ranks.js answers
            // nothing for your rank then, as it does for any error).
            if (isMissing(board.error)) {
                console.warn('Ranked is not on yet:', board.error.message);
                show('closed');
                return;
            }
            drawLoad(readLoad(mine, board, was), face, today);
        } finally {
            busy = false;
            if (refocus) ($('rkFail').hidden ? $('main') : $('rkRetry')).focus();
            // A newer answer came while this one loaded: the page follows it.
            if (mine && latest && latest !== mine) load(latest);
        }
    }

    // ranks.js announces every answer for your rank. The one on the page,
    // again, while Ranked is locked: the time left has moved. A new one (the
    // lock ended, or another script asked): the page is loaded around it.
    document.addEventListener('brotein:rank', (event) => {
        latest = (event.detail && event.detail.mine) || latest;
        if (busy || !shown || !latest) return;
        if (latest !== shown.m.raw) load(latest);
        else if (shown.m.locked) renderProgress(shown.m);
    });

    // A new language: the words this script puts together are made again,
    // once i18n.js has switched over (it is deferred, so its own listener
    // runs after this one). A theme change is announced the same way, so the
    // page is drawn again only when the language is another one.
    document.addEventListener('languagechange', () => setTimeout(() => {
        if (lang() === spoken) return;
        spoken = lang();
        if (!$('rkFail').hidden) $('rkError').textContent = t(FAIL);
        if (shown && !busy) render(shown.m, shown.b, dayKey(new Date()));
    }));

    // RP changes on other pages and on the server (a workout, a duel that
    // ended, a skipped day), so the page loads again on the ways back to it:
    // the Back button (the browser keeps the page as it was), and the app or
    // tab shown again after a while. By the device's clock on purpose: a
    // phone that slept counts. Both can fire together; load() runs once.
    window.addEventListener('pageshow', (event) => { if (event.persisted) load(); });
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && Date.now() - loadedAt > STALE_MS) load();
    });

    // From 1081px your side sticks by its height (.rk-mine in css/violet.css, section 14).
    function watchSide() {
        const side = document.querySelector('.rk-mine');
        if (!side || !('ResizeObserver' in window)) return;
        new ResizeObserver(() => side.style.setProperty('--rk-mine-h', side.offsetHeight + 'px')).observe(side);
    }

    $('rkRetry').addEventListener('click', () => load());

    // Back (#rkBack, data-k-back) is handled by js/havoc-ui.js.

    watchSide();
    load();
})();
