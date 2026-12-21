// The orange profile's shared parts (B2), drawn by dashboard.js (your own
// profile) and profile-page.js (someone's, and "See what others see"): the
// rank frame on the face, the linked accounts, the three tiles, the year in
// months, the Activity rows, the records split into Big lifts / Bodyweight,
// and the Activity | Records tabs. Markup only; the pages own the data.
// Load after havoc-icons.js / havoc-ui.js, ranks.js and profile-extras.js.
//
//   PfOrange.frameHtml(rankKey)            the small rank badge on the face, or ''
//   PfOrange.linksHtml(links)              round buttons, only the linked ones, or ''
//   PfOrange.tilesHtml(tiles)              [{icon, label}] as k-tiles
//   PfOrange.yearHtml(opts)                the "Your year" card (see yearHtml)
//   PfOrange.activityItems(sources)        Activity rows from data the page has
//   PfOrange.activityHtml(items)           those rows as k-xrow expand rows
//   PfOrange.recordGroupsHtml(rows, opts)  Big lifts / Bodyweight rows
//   PfOrange.roughDate(value)              "17 Dec": no weekday, no year, no time
//   PfOrange.wireTabs(root) / wireRows(root)  the tabs and the expand rows
(function () {
    'use strict';

    const MONTHS = 12;
    const ACTIVITY_MAX = 6;            // rows in Activity, newest first
    const RECORD_DAYS = 60;            // a record set this recently is an Activity row
    const DUELS_SHOWN = 3;             // past duels in Activity
    const RECORDS_SHOWN = 2;           // newest records in Activity
    const BAR_MAX = 48;                // px: the busiest month's bar
    const BAR_MIN = 6;                 // px: a month with one workout still shows
    const DAY_MS = 86400000;
    const KEPT = ['done', 'rest', 'shield', 'holiday'];
    const KIND_TITLES = {
        workout: 'Workout', tick: 'Workout ticked off', week: 'Week kept', duel: 'Duel', run: 'Run',
        event: 'Event', place: 'Placement', skip: 'Skipped day'
    };

    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);
    const fill = (template, values) => t(template).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
    const lang = () => (window.BroteinI18n ? window.BroteinI18n.getLanguage() : (document.documentElement.lang || undefined));

    function escapeHtml(value) {
        return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function icon(name, cls) {
        return window.HavocUI ? window.HavocUI.icon(name, cls) : '';
    }
    function toDate(value) {
        if (!value) return null;
        if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
        const day = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
        const date = day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(value);
        return Number.isNaN(date.getTime()) ? null : date;
    }
    const number = (n, digits = 2) => new Intl.NumberFormat(lang(), { maximumFractionDigits: digits }).format(Number(n) || 0);

    // "17 Dec": a rough date, never the weekday or the time.
    function roughDate(value) {
        const date = toDate(value);
        if (!date) return '';
        // Day first in every language ("17 Dec", "17 dic"), so English is not "Dec 17".
        const month = date.toLocaleDateString(lang(), { month: 'short' }).replace(/\.$/, '');
        return `${date.getDate()} ${month}`;
    }

    // ---- the face's rank frame, the links, the tiles ---------------------------
    function frameHtml(rankKey) {
        const ranks = window.BroteinRanks;
        if (!ranks || !rankKey || rankKey === 'unranked' || !ranks.KEYS.includes(rankKey)) return '';
        const url = ranks.badgeUrl(rankKey, true);
        if (!url) return '';
        return `<span class="pf-frame"><img src="${escapeHtml(url)}" alt="${escapeHtml(t(ranks.name(rankKey)))}" width="32" height="32" decoding="async"></span>`;
    }

    function linksHtml(links) {
        const extras = window.BroteinExtras;
        if (!extras || !links) return '';
        const buttons = extras.SITES.filter((site) => links[site]).map((site) => {
            const url = extras.linkUrl(site, links[site]);
            if (!url) return '';
            const name = extras.NAMES[site];
            return `<a href="${escapeHtml(url)}" ${extras.LINK_ATTRS} aria-label="${escapeHtml(fill('{site}: @{handle}', { site: name, handle: links[site] }))}">${icon(site)}</a>`;
        }).filter(Boolean);
        return buttons.length ? `<div class="k-links pf-links" aria-label="${escapeHtml(t('Linked accounts'))}">${buttons.join('')}</div>` : '';
    }

    function tilesHtml(tiles) {
        const list = (tiles || []).filter((tile) => tile && tile.label);
        if (!list.length) return '';
        return `<div class="k-tiles pf-tiles">${list.map((tile) =>
            `<div class="k-tile">${icon(tile.icon)}<span class="k-tile-label k-num"${tile.raw ? ' data-no-translate' : ''}>${escapeHtml(tile.label)}</span></div>`).join('')}</div>`;
    }

    // ---- the year: workouts per month, no days ----------------------------------
    // opts: {year: {year, months[12] (null = not shown), total} | null, hidden,
    //   title, sub, hiddenText, note: 'settings' | 'soon' | ''}.
    // hidden draws the lock card instead; no year and not hidden draws nothing.
    function yearHtml(opts) {
        const o = opts || {};
        if (o.hidden) {
            const link = o.note === 'settings'
                ? ` <a class="pf-yr-link" href="/html/settings.html#privacy">${escapeHtml(t('Settings'))}</a>` : '';
            return `<div class="pf-year-hidden" id="yearHidden">${icon('lock')}<span>${escapeHtml(t(o.hiddenText || 'Their year is private'))}${link}</span></div>`;
        }
        const year = o.year;
        if (!year || !Array.isArray(year.months)) return '';
        const months = year.months.slice(0, MONTHS);
        const top = Math.max(1, ...months.map((m) => m || 0));
        const names = new Intl.DateTimeFormat(lang(), { month: 'narrow' });
        const long = new Intl.DateTimeFormat(lang(), { month: 'long' });
        const bars = months.map((count, i) => {
            const date = new Date(year.year || new Date().getFullYear(), i, 1);
            const n = count || 0;
            const empty = !n;
            const height = empty ? 0 : Math.max(BAR_MIN, Math.round(n / top * BAR_MAX));
            const said = count === null ? long.format(date) : `${long.format(date)}: ${number(n)}`;
            return `<div class="pf-yr-m${empty ? ' is-empty' : ''}${count === null ? ' is-off' : ''}" aria-label="${escapeHtml(said)}">
                <div class="pf-yr-col">${empty ? '' : `<b>${escapeHtml(number(n))}</b>`}<span class="pf-yr-bar"${empty ? '' : ` style="height:${height}px"`}></span></div>
                <span class="pf-yr-l" aria-hidden="true">${escapeHtml(names.format(date))}</span>
            </div>`;
        }).join('');
        let note = '';
        if (o.note === 'settings') note = `<p class="pf-yr-note">${escapeHtml(t('Want it hidden?'))} <a class="pf-yr-link" href="/html/settings.html#privacy">${escapeHtml(t('Change it in Settings'))}</a></p>`;
        else if (o.note === 'soon') note = `<p class="pf-yr-note">${escapeHtml(t('Privacy setting coming soon'))}</p>`;
        return `<div class="pf-year-card" id="yearCard">
            <div class="pf-yr-head"><b data-no-translate>${escapeHtml(o.title || String(year.year))}</b><span>${escapeHtml(o.sub || '')}</span></div>
            <div class="pf-yr-bars" role="img" aria-label="${escapeHtml(fill('Workouts per month in {year}', { year: year.year }))}" data-no-translate>${bars}</div>
            ${note}
        </div>`;
    }

    // ---- Activity: from what the page already loaded ----------------------------
    // sources: {rank (my_rank answer), records (my_records rows), past
    // (duel_overview().past), history (my_streak().history), today (Date)}.
    // Each item: {at: Date, icon, tone: 'up'|'down'|'gold'|'you', title, kv: [[k, v, cls]]}.
    function rpItems(rank) {
        const items = rank && rank.week && Array.isArray(rank.week.items) ? rank.week.items : [];
        const byDay = new Map();
        items.forEach((item) => {
            if (!item || !KIND_TITLES[item.kind] || !toDate(item.d)) return;
            const rp = Math.round(Number(item.rp) || 0);
            if (!byDay.has(item.d)) byDay.set(item.d, []);
            byDay.get(item.d).push({ kind: item.kind, rp });
        });
        const points = (n) => (window.BroteinRanks ? window.BroteinRanks.points(n, { plus: true }) : String(n));
        return [...byDay.entries()].map(([d, list]) => {
            const total = list.reduce((sum, item) => sum + item.rp, 0);
            return {
                at: toDate(d),
                icon: total >= 0 ? 'trend-up' : 'trend-down',
                tone: total >= 0 ? 'up' : 'down',
                title: total >= 0 ? fill('{rp} earned', { rp: points(total) }) : fill('{rp} lost', { rp: points(total) }),
                kv: list.map((item) => [t(KIND_TITLES[item.kind]), points(item.rp), item.rp < 0 ? 'is-down' : 'is-you'])
            };
        });
    }

    function setText(weight, reps) {
        if (weight == null || weight === '' || !(Number(weight) > 0)) return fill('{n} reps', { n: number(reps) });
        return `${number(weight)} kg × ${number(reps)}`;
    }

    function recordItems(records, today) {
        const from = new Date(today.getTime() - RECORD_DAYS * DAY_MS);
        return (records || []).filter((row) => row && toDate(row.achieved_on) && toDate(row.achieved_on) >= from)
            .sort((a, b) => toDate(b.achieved_on) - toDate(a.achieved_on)).slice(0, RECORDS_SHOWN).map((row) => ({
            at: toDate(row.achieved_on),
            icon: 'trend-up',
            tone: 'up',
            title: fill('New record: {exercise}', { exercise: row.exercise }),
            raw: true,
            kv: [[t('Best set'), setText(row.weight_kg, row.reps), '']]
        }));
    }

    function firstName(person) {
        const name = String((person && person.name) || '').trim();
        return name ? name.split(/\s+/)[0] : (person && person.username ? '@' + person.username : '');
    }

    function duelItems(past) {
        const words = { won: 'Duel won vs {name}', lost: 'Duel lost vs {name}', draw: 'Duel drawn vs {name}' };
        const looks = { won: ['crown', 'gold'], lost: ['trend-down', 'down'], draw: ['swords', 'you'] };
        return (Array.isArray(past) ? past : []).filter((p) => p && words[p.result] && toDate(p.week_end)).slice(0, DUELS_SHOWN).map((p) => {
            const them = firstName(p.them);
            return {
                at: toDate(p.week_end),
                icon: looks[p.result][0],
                tone: looks[p.result][1],
                title: fill(words[p.result], { name: them }),
                raw: true,
                kv: [
                    [t('Your points'), number(p.me_score, 0), p.result === 'won' ? 'is-up' : ''],
                    [them, number(p.them_score, 0), ''],
                    [t('Week'), fill('{from} to {to}', { from: roughDate(p.week_start), to: roughDate(p.week_end) }), '']
                ]
            };
        });
    }

    // Saved days and ended streaks from the streak's history (oldest first).
    // A run that started before the history did has no length to say.
    function streakItems(history) {
        const list = Array.isArray(history) ? history.filter((h) => h && toDate(h.d)) : [];
        const items = [];
        let run = 0;
        let known = false;
        list.forEach((entry, i) => {
            if (KEPT.includes(entry.s)) {
                if (run === 0) known = i > 0;
                run += 1;
                if (entry.s === 'shield') {
                    items.push({ at: toDate(entry.d), icon: 'flame', tone: 'you', title: t('Streak saved'),
                        kv: known ? [[t('Streak kept'), fill(run === 1 ? '{n} day' : '{n} days', { n: number(run) }), '']] : [] });
                }
                return;
            }
            if (entry.s === 'missed' && run > 0) {
                items.push({ at: toDate(entry.d), icon: 'trend-down', tone: 'down', title: t('Streak ended'),
                    kv: known ? [[t('Streak was'), fill(run === 1 ? '{n} day' : '{n} days', { n: number(run) }), '']] : [] });
            }
            run = 0;
        });
        return items;
    }

    function activityItems(sources) {
        const s = sources || {};
        const today = s.today || new Date();
        return [].concat(rpItems(s.rank), recordItems(s.records, today), duelItems(s.past), streakItems(s.history))
            .filter((item) => item.at)
            .sort((a, b) => b.at - a.at)
            .slice(0, ACTIVITY_MAX);
    }

    function activityHtml(items) {
        if (!items || !items.length) {
            return `<p class="pf-empty-note">${escapeHtml(t('Nothing here yet. Finish a workout and it shows up here.'))}</p>`;
        }
        return items.map((item, i) => {
            const body = item.kv && item.kv.length
                ? `<div class="k-xrow-body" id="pfAct${i}">${item.kv.map(([k, v, cls]) =>
                    `<div><span class="k-kv-k" data-no-translate>${escapeHtml(k)}</span><span class="k-kv-v ${cls || ''}" data-no-translate>${cls === 'is-you' ? icon('star') : ''}${escapeHtml(v)}</span></div>`).join('')}</div>`
                : '';
            const head = `${icon(item.icon, 'k-ic-' + item.tone)}
                <span class="k-xrow-main"><span class="k-xrow-title"${item.raw ? ' data-no-translate' : ''}>${escapeHtml(item.title)}</span><span class="k-xrow-sub" data-no-translate>${escapeHtml(roughDate(item.at))}</span></span>`;
            return body
                ? `<div class="k-xrow"><button type="button" class="k-xrow-head" aria-expanded="false" aria-controls="pfAct${i}">${head}${icon('chev-down', 'k-xrow-chev')}</button>${body}</div>`
                : `<div class="k-xrow"><div class="k-xrow-head">${head}</div></div>`;
        }).join('');
    }

    // ---- records: Big lifts, then Bodyweight ----------------------------------
    // rows: already in order (big lifts first). opts.dates: show the day
    // a record was set, as roughDate words it (the same style as Activity) (own profile only; others' records have no date).
    function recordRow(row, opts) {
        const weighted = Number(row.weight_kg) > 0;
        const when = opts.dates ? roughDate(row.achieved_on) : '';
        const extra = opts.extra ? opts.extra(row) : '';
        const value = weighted
            ? `${escapeHtml(number(row.weight_kg))}<small>kg</small>`
            : `${escapeHtml(number(row.reps))}<small>${escapeHtml(t('reps'))}</small>`;
        const sub = weighted ? fill('{n} reps', { n: number(row.reps) }) : '';
        const line = [when, sub].filter(Boolean).join(' · ');
        return `<li class="pf-record">
            <span class="k-bubble">${icon(weighted ? 'dumbbell' : 'core')}</span>
            <span class="pf-record-main"><b data-no-translate>${escapeHtml(row.exercise)}</b>${line ? `<span class="pf-num" data-no-translate>${escapeHtml(line)}</span>` : ''}${extra}</span>
            <span class="pf-record-end" data-no-translate>${value}</span>
        </li>`;
    }

    function recordGroupsHtml(rows, opts = {}) {
        const big = rows.filter((row) => Number(row.weight_kg) > 0);
        const body = rows.filter((row) => !(Number(row.weight_kg) > 0));
        const group = (title, list) => (list.length
            ? `<h3 class="pf-rec-h">${escapeHtml(t(title))}</h3><ul class="pf-records-list">${list.map((row) => recordRow(row, opts)).join('')}</ul>` : '');
        return group('Big lifts', big) + group('Bodyweight', body);
    }

    // ---- wiring ----------------------------------------------------------------
    // Tabs: [role=tab][aria-controls] inside [data-pf-tabs]; the panel of the
    // chosen one shows. onChange(id) after a switch.
    function wireTabs(root, onChange) {
        const box = root && root.querySelector('[data-pf-tabs]');
        if (!box || box.dataset.wired) return;
        box.dataset.wired = '1';
        box.addEventListener('click', (event) => {
            const tab = event.target.closest('[role="tab"]');
            if (!tab || tab.getAttribute('aria-selected') === 'true') return;
            box.querySelectorAll('[role="tab"]').forEach((b) => {
                const on = b === tab;
                b.setAttribute('aria-selected', String(on));
                b.tabIndex = on ? 0 : -1;
                const panel = document.getElementById(b.getAttribute('aria-controls'));
                if (panel) panel.hidden = !on;
            });
            if (onChange) onChange(tab.id);
        });
        // Arrow keys, Home and End move along the tabs (roving tabindex);
        // the click path above flips aria-selected, tabIndex and the panels.
        box.addEventListener('keydown', (event) => {
            const tabs = [...box.querySelectorAll('[role="tab"]')];
            const i = tabs.indexOf(document.activeElement);
            if (i < 0) return;
            const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
            const next = event.key === 'Home' ? tabs[0]
                : event.key === 'End' ? tabs[tabs.length - 1]
                : step ? tabs[(i + step + tabs.length) % tabs.length] : null;
            if (!next) return;
            event.preventDefault();
            next.focus();
            next.click();
        });
    }

    function wireRows(root) {
        if (!root || root.dataset.pfRows) return;
        root.dataset.pfRows = '1';
        root.addEventListener('click', (event) => {
            const head = event.target.closest('button.k-xrow-head');
            if (!head || !root.contains(head)) return;
            const row = head.closest('.k-xrow');
            const open = row.classList.toggle('is-open');
            head.setAttribute('aria-expanded', String(open));
        });
    }

    window.PfOrange = Object.freeze({
        frameHtml, linksHtml, tilesHtml, yearHtml, activityItems, activityHtml,
        recordGroupsHtml, roughDate, wireTabs, wireRows, setText
    });
})();
