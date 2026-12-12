// Your profile, the dock's Profile tab: your face and name with your rank,
// the streak (the same card as Home's), a calendar of the days you trained,
// three trends measured against your own plan, the achievement you are
// closest to, and a short list of rows (edit profile, the shop, invite
// friends, who sees your lifts, your public page). Everything here is your
// own data, read straight from your own rows; nothing is compared with
// anyone else, apart from your place among the ranked (my_rank).
(function () {
    const db = window.broteinSupabase;
    const $ = (id) => document.getElementById(id);
    const DAY = 86400000;
    // The HAVOC look (css/havoc-profile.css): a letterbox cover with your name,
    // your face beside your handle and rank, the streak as a film reel, your
    // records, then the calendar, trends, achievements and More.

    let user = null;
    let profile = null;
    // What the server answered, kept so the page can be drawn again (a new
    // language, a save) without asking again.
    let streak;                 // my_streak's answer; undefined until it comes, null if it failed
    let rank;                   // my_rank's answer (ranks.js); undefined until it comes, null without one
    let logs = [];              // calendar_logs since 1 January last year, oldest first
    let planRow = null;
    let moves = [];             // sessions moved in the calendar, from today on
    let ratingsCount = null;
    let savedGyms = [];
    let records = null;         // my_records rows; null when the server has no my_records yet
    let liftHistory = [];       // the best lift's sets over the last 56 days
    let workoutsTotal = null;   // every session ever ticked off
    let loaded = false;

    // ---- small helpers ----------------------------------------------------
    // Text this script composes is translated through i18n.js; text it
    // inserts as markup is escaped first.
    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    // Text with numbers in it, translated as a whole (i18n.js matches whole
    // strings, so "660 RP to Platinum" is built from "{n} RP to {rank}").
    function fill(template, values) {
        return t(template).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
    }

    // The same, as markup: the template is escaped, the values are markup
    // already (escape them before passing them in).
    function fillHtml(template, values) {
        return escapeHtml(t(template)).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
    }

    function lang() {
        return window.BroteinI18n ? window.BroteinI18n.getLanguage() : (document.documentElement.lang || undefined);
    }

    // Dates read day/month everywhere: 27/10.
    function dayMonth(date) {
        return String(date.getDate()).padStart(2, '0') + '/' + String(date.getMonth() + 1).padStart(2, '0');
    }

    // 4.3, 82,4 or 80: as many decimals as needed, up to `digits`.
    function num(value, digits = 2) {
        return new Intl.NumberFormat(lang(), { maximumFractionDigits: digits }).format(value);
    }

    function initials(name) {
        const parts = String(name || '').replace(/^@/, '').trim().split(/\s+/).filter(Boolean);
        if (!parts.length) return '–';
        return (parts[0][0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
    }

    function dayKey(date) {
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    }

    function parseDay(key) {
        return new Date(key + 'T00:00:00');
    }

    function today() {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        return d;
    }

    function addDays(date, n) {
        const d = new Date(date);
        d.setDate(d.getDate() + n);
        return d;
    }

    // Monday is 0 here, to match the plan's day layout.
    function weekdayIndex(date) {
        return (date.getDay() + 6) % 7;
    }

    function joinDate() {
        const joined = profile && profile.created_at ? new Date(profile.created_at) : null;
        if (!joined || Number.isNaN(joined.getTime())) return null;
        joined.setHours(0, 0, 0, 0);
        return joined;
    }

    function toast(text, options) {
        if (window.BroteinToast) window.BroteinToast.show(text, options);
    }

    // A HAVOC icon (js/havoc-icons.js); nothing when the kit is missing.
    function icon(name, cls) {
        return window.HavocUI ? window.HavocUI.icon(name, cls) : '';
    }

    // Plays a motion module when the kit has it (js/havoc-motion.js); a page
    // without it simply shows the end state.
    function rise(elements) {
        if (window.HM && elements.length) window.HM.stagger(elements, 'hm-rise', 50);
    }

    // The static icons in the markup ([data-pf-icon]).
    document.querySelectorAll('[data-pf-icon]').forEach((el) => {
        el.insertAdjacentHTML('afterbegin', icon(el.dataset.pfIcon));
    });

    // i18n.js is deferred, so it may not have run yet when the answers come
    // back: wait for it before drawing anything with numbers filled in.
    const ready = new Promise((resolve) => {
        if (document.readyState !== 'loading') resolve();
        else document.addEventListener('DOMContentLoaded', resolve, { once: true });
    });

    function showGuest() {
        $('guestCard').style.display = '';
        $('board').hidden = true;
    }

    // ---- the header: your face, name, handle, rank and the bar to the next one ----
    // The key your faces are drawn from everywhere (avatars.js).
    function faceKey() {
        return profile.username || user.id;
    }

    // Photos need the database update (profiles.avatar_blocked) and the
    // picker; before that the face is a plain drawn one with no camera.
    function photosOn() {
        return 'avatar_blocked' in profile && Boolean(window.BroteinAvatarPicker);
    }

    function hasPhoto() {
        const url = profile.avatar_url;
        if (!url) return false;
        const ok = window.BroteinAvatar && window.BroteinAvatar.photoOk;
        return ok ? ok(url) : true;
    }

    // Drawn once, then only its attributes change, so the face is not
    // redrawn (and does not flicker) when the photo or the name changes.
    function drawFace() {
        const wrap = $('faceWrap');
        const on = photosOn();
        let face = $('opFace');
        if (!face || wrap.dataset.photos !== String(on)) {
            const span = `<span class="avatar pf-face" id="opFace" data-avatar="${escapeHtml(faceKey())}" data-avatar-url="${escapeHtml(profile.avatar_url || '')}">${escapeHtml(initials(profile.name || profile.username))}</span>`;
            wrap.innerHTML = on
                ? `<button type="button" class="pf-face-btn" id="faceBtn">${span}</button>` +
                  `<button type="button" class="pf-cam" tabindex="-1" aria-hidden="true">${icon('camera')}</button>`
                : span;
            wrap.dataset.photos = String(on);
            face = $('opFace');
        }
        if (face.dataset.avatar !== faceKey()) face.dataset.avatar = faceKey();
        if (face.dataset.avatarUrl !== (profile.avatar_url || '')) face.dataset.avatarUrl = profile.avatar_url || '';
        if ($('faceBtn')) $('faceBtn').setAttribute('aria-label', hasPhoto() ? 'Change your photo' : 'Add a photo');
    }

    const whole = (n) => Math.max(0, Math.round(Number(n) || 0)).toLocaleString(lang());

    // Beside the bar. Ranked still locked: "Ranked in 6 days". No rank yet:
    // "2 of 3 workouts". With a rank: what is left to the next one, your place
    // as an Olympian, or nothing with no rank above.
    function barLine(state) {
        if (state.state === 'locked') return [state.title, state.value].filter(Boolean).join(' ');
        if (state.state === 'unplaced') return state.value;
        if (state.rank === 'olympian') return rank.position ? fill('#{n} in the top 100', { n: whole(rank.position) }) : '';
        if (state.to === state.rank || !rank.next) return '';
        return fill('{n} RP to {rank}', { n: whole(rank.next.need), rank: t(window.BroteinRanks.name(state.to)) });
    }

    // Over the bar: what it measures. The lock, the way to a first rank, the
    // rank it fills towards, or with no rank above to fill towards (Olympian,
    // or a Universal kept out of the top 100) the rank you hold, "Olympian
    // rank" (PART2-SPEC D51).
    function barLabel(state) {
        if (state.state === 'locked') return t('Locked');
        if (state.state === 'unplaced') return t('Progress to your first rank');
        const ranks = window.BroteinRanks;
        return state.to === state.rank ? fill('{rank} rank', { rank: t(ranks.name(state.rank)) })
            : fill('Progress to {rank}', { rank: t(ranks.name(state.to)) });
    }

    // The bar under your name, as the Ranked page's: how full it is, the
    // words over it and the line beside it, from ranks.js's status() (the one
    // place that knows the states and the bar's sum). Before your rank comes
    // (loading, no ranks yet, an error) the bar is empty and says nothing.
    function rankProgress() {
        const state = rank && window.BroteinRanks ? window.BroteinRanks.status(rank) : null;
        if (!state) return { value: 0, label: '', meta: '' };
        return { value: state.fill, label: barLabel(state), meta: barLine(state) };
    }

    // "@sam · [badge] Gold" (ranks.js paints the rank, Unranked as the word
    // alone); just "@sam" until the rank is known.
    function handleHtml() {
        const ranks = window.BroteinRanks;
        const known = Boolean(rank && ranks);
        if (known && profile.username) ranks.knowRank(profile.username, rank.rank);
        if (profile.username) {
            return `<span data-no-translate>@${escapeHtml(profile.username)}</span>` +
                (known ? `<span data-rank="${escapeHtml(profile.username)}" data-rank-sep=" · "></span>` : '');
        }
        // No username yet: the rank on its own.
        return known ? `<span class="rank-tag">${ranks.badgeHtml(rank.rank)}<span class="rank-name">${escapeHtml(ranks.name(rank.rank))}</span></span>` : '';
    }

    function drawHeader() {
        drawFace();
        $('opName').textContent = profile.name || (profile.username ? '@' + profile.username : t('Your profile'));
        drawNameFlame();
        $('opHandle').innerHTML = handleHtml();
        const bar = rankProgress();
        const percent = Math.round(bar.value * 100);
        $('xpFill').style.setProperty('--xp', percent + '%');
        $('xpTrack').setAttribute('aria-valuenow', String(percent));
        if (bar.label) $('xpTrack').setAttribute('aria-label', bar.label);
        else $('xpTrack').removeAttribute('aria-label');
        if (bar.meta) $('xpTrack').setAttribute('aria-valuetext', bar.meta);
        else $('xpTrack').removeAttribute('aria-valuetext');
        $('xpMeta').textContent = bar.meta;
        // The link's one name: its line, or the page it opens while there is
        // none (else it was the bar's value and the line read twice, or "0").
        $('opRank').setAttribute('aria-label', bar.meta || t('Ranked'));
        $('opRank').classList.toggle('is-empty', !bar.label && !bar.meta);
        if ($('vpXpLabel')) $('vpXpLabel').textContent = bar.label;
        // See what others see: your public page, once you have a handle.
        const pub = $('pfPublic');
        if (pub) {
            pub.hidden = !profile.username;
            if (profile.username) pub.href = `/html/profile.html?u=${encodeURIComponent(profile.username)}`;
        }
    }

    // ranks.js announces every answer for your rank, and the same one again
    // while Ranked is locked (the time left has moved): the header follows.
    // Before the page has drawn itself, its first draw shows the answer.
    document.addEventListener('brotein:rank', (event) => {
        if (!event.detail || !event.detail.mine) return;
        rank = event.detail.mine;
        if (profile && !$('board').hidden) drawHeader();
    });

    // The picker (avatar-picker.js) saves, removes and puts back; this page
    // only keeps its own copy of the address in step. avatars.js changes
    // every face of yours on the page by itself.
    function openPicker() {
        if (!window.BroteinAvatarPicker) return;
        window.BroteinAvatarPicker.open({
            key: faceKey(),
            url: profile.avatar_url || null,
            blocked: Boolean(profile.avatar_blocked),
            opener: $('faceBtn'),
            onChange: photoChanged
        });
    }

    function photoChanged(url) {
        if (!profile) return;
        profile.avatar_url = url || null;
        drawFace();
    }

    $('faceWrap').addEventListener('click', (event) => {
        if (event.target.closest('.pf-face-btn, .pf-cam')) openPicker();
    });
    document.addEventListener('brotein:photo-changed', (event) => {
        const detail = event.detail || {};
        if (profile && String(detail.key || '').toLowerCase() === String(faceKey()).toLowerCase()) photoChanged(detail.url);
    });
    // A claim anywhere on this page (the edit sheet, the photo picker, the
    // one at load) moves the achievements card. Achievements never move the rank.
    document.addEventListener('brotein:claimed', (event) => {
        const detail = event.detail || {};
        if (!profile) return;
        profile.achievements = detail.achievements;
        drawAchievements();
    });

    // ---- the streak: a reel -------------------------------------------------
    // The number as a title card, then the last ten days as frames of a film
    // strip (today last). The count is the server's (my_streak): today only
    // counts once the workout is finished. A tap opens streak.js's sheet with
    // what each mark means.
    // The ten frames are streak.js's (BroteinStreak.filmHtml), the same as
    // Home's reel, so both pages show the same days the same way.
    const SAVER_DAYS = 7;

    // A saver that covered a miss this past week, said once under the film so
    // it is not a surprise (the same line Home's old chain showed). Within a
    // week the weekday name says which day.
    function saverLine(history) {
        const list = (history || []).slice(-SAVER_DAYS).reverse();
        const saved = list.find((entry) => entry && entry.s === 'shield');
        if (!saved) return '';
        const day = parseDay(saved.d).toLocaleDateString(lang(), { weekday: 'long' });
        return `<p class="pf-saved pf-pad">${icon('shield')}<span>${escapeHtml(fill('A saver covered {day}’s miss.', { day }))}</span></p>`;
    }

    // The flame for your current streak (one of streak.js's five) beside your
    // name, as someone's profile shows it beside theirs. Nothing at zero.
    function drawNameFlame() {
        const name = $('opName');
        if (!name) return;
        const old = name.querySelector('.flame');
        if (old) old.remove();
        if (!streak || !window.BroteinStreak || typeof window.BroteinStreak.tierIcon !== 'function') return;
        const mark = window.BroteinStreak.tierIcon(Number(streak.current) || 0);
        if (mark) name.insertAdjacentHTML('beforeend', mark);
    }

    function drawStreak() {
        if (streak === undefined) return;
        const box = $('streakCard');
        if (!streak) {
            box.innerHTML = `<p class="k-small pf-pad">${escapeHtml(t('Your streak is not available right now.'))}</p>`;
            drawNameFlame();
            return;
        }
        const current = Number(streak.current) || 0;
        const note = window.BroteinStreak && typeof window.BroteinStreak.noteText === 'function' ? window.BroteinStreak.noteText(streak) : '';
        const zeroLine = streak.today === 'pending'
            ? (Number(streak.best) > 0 ? 'Today’s session starts a new streak.' : 'Your first session is today.')
            : (Number(streak.best) > 0 ? 'Your next session starts a new streak.' : 'Your first session starts your streak.');
        const line = current ? note : t(zeroLine);
        const savers = saversText();
        box.innerHTML = `<div class="pf-reel-head">
                <div class="pf-reel-big"><span class="pf-reel-num" data-streak-num>${current}</span>
                    <span class="pf-reel-label"><b>${escapeHtml(t('day streak'))}</b>${line ? `<span>${escapeHtml(line)}</span>` : ''}</span></div>
                ${savers ? `<span class="k-badge pf-savers">${icon('shield')}${escapeHtml(savers)}</span>` : ''}
            </div>
            ${window.BroteinStreak && typeof window.BroteinStreak.filmHtml === 'function'
                ? `<div class="pf-film">${window.BroteinStreak.filmHtml(streak.history)}</div>` : ''}
            ${saverLine(streak.history)}
            ${window.BroteinStreak && typeof window.BroteinStreak.openSheet === 'function'
                ? `<button type="button" class="pf-reel-open" id="streakOpen" aria-haspopup="dialog" aria-label="${escapeHtml(t('Your streak: what each day means'))}"></button>` : ''}`;
        const open = $('streakOpen');
        if (open) open.addEventListener('click', (event) => window.BroteinStreak.openSheet(streak, event.currentTarget));
        drawNameFlame();
    }

    // ---- the rows ---------------------------------------------------------
    function unsaved() {
        return Boolean(window.BroteinAccess && window.BroteinAccess.isUnsaved());
    }

    function rowInner(name, title, note, value, extra) {
        return `<span class="k-row-icon">${icon(name)}</span>
            <span class="k-row-text"><b>${escapeHtml(t(title))}</b>${note ? `<span>${escapeHtml(t(note))}</span>` : ''}</span>
            <span class="k-row-end">${value ? `<span>${escapeHtml(value)}</span>` : ''}${extra || ''}${icon('caretRight')}</span>`;
    }

    function saversText() {
        if (!streak) return '';
        const n = (Number(streak.shields) || 0) + (Number(streak.savers) || 0);
        return n ? fill(n === 1 ? '{n} saver' : '{n} savers', { n }) : '';
    }

    function drawRows() {
        const rows = [];
        if (unsaved()) {
            rows.push(`<a class="k-row pf-save" href="/html/settings.html#save-account">${rowInner('lock', 'Save your account', 'So your plan isn’t lost with this phone', '', '<span class="dot-badge" aria-hidden="true"></span>')}</a>`);
        }
        rows.push(`<a class="k-row" href="/html/shop.html">${rowInner('storefront', 'Shop', '', saversText())}</a>`);
        rows.push(`<a class="k-row" href="/html/referrals.html">${rowInner('userPlus', 'Invite friends', '', '')}</a>`);
        if (profile.username) {
            rows.push(`<a class="k-row" href="/html/profile.html?u=${encodeURIComponent(profile.username)}">${rowInner('eye', 'See what others see', '', '')}</a>`);
        }
        $('opRows').innerHTML = rows.map((row) => `<li>${row}</li>`).join('');
        drawRecords();
    }

    // ---- your records: the best set of each lift (my_records) --------------
    // The lifts you train most first, four of them, then Show all. The switch
    // under them says whether friends see them (profiles.show_records, from
    // the database update; the section waits for it). Without my_records the
    // list is left out and only the switch shows.
    let recordsAll = false;
    const RECORDS_SHOWN = 4;

    // Big lifts first, the same order as your public page (profile-page.js
    // bigLiftsFirst, copied: the two pages load no shared script for it):
    // squat, bench, deadlift, overhead press, barbell row and pull-ups, then
    // other compound moves, then accessories. Within a group, the lifts you
    // train most first.
    const BIG_LIFTS = [
        /squat/i, /bench press/i, /deadlift/i, /(overhead|military|shoulder) press/i,
        /(barbell|bent[- ]over|pendlay).*\brow\b/i, /(pull|chin)[- ]?ups?\b/i
    ];
    const NOT_BIG = /split|goblet|jump|sissy|hack|bulgarian/i;
    const COMPOUND = /press|\brow\b|dip|lunge|thrust|clean|snatch|step[- ]?up|push[- ]?up|pulldown/i;

    function liftRank(name) {
        const big = NOT_BIG.test(name) ? -1 : BIG_LIFTS.findIndex((re) => re.test(name));
        if (big !== -1) return big;
        return COMPOUND.test(name) ? BIG_LIFTS.length : BIG_LIFTS.length + 1;
    }

    function recordsSorted() {
        return (records || []).slice().sort((a, b) => (liftRank(String(a.exercise || '')) - liftRank(String(b.exercise || '')))
            || ((Number(b.sessions) || 0) - (Number(a.sessions) || 0)));
    }

    function drawRecords() {
        const section = $('pfRecords');
        if (!section || !profile) return;
        const hasSwitch = 'show_records' in profile;
        const list = recordsSorted();
        if (!hasSwitch && !list.length) { section.hidden = true; return; }
        section.hidden = false;
        const on = Boolean(profile.show_records);
        $('recAside').textContent = hasSwitch ? t(on ? 'Friends can see these' : 'Only you') : '';
        const shown = recordsAll ? list : list.slice(0, RECORDS_SHOWN);
        const tiles = shown.map((row) => {
            const when = row.achieved_on ? dayMonth(parseDay(row.achieved_on)) : '';
            return `<li class="pf-record"><span data-no-translate>${escapeHtml(row.exercise)}</span><b data-no-translate>${escapeHtml(setText(row.weight_kg, row.reps, true))}</b>${when ? `<span class="pf-num">${escapeHtml(when)}</span>` : ''}</li>`;
        }).join('');
        let body = '';
        if (records === null) body = '';
        else if (!list.length) body = `<p class="pf-empty-note">${escapeHtml(t('Log a set with a weight and your best shows here.'))}</p>`;
        else body = `<ul class="pf-records-grid${shown.length % 2 ? ' is-odd' : ''}">${tiles}</ul>`;
        const more = list.length > RECORDS_SHOWN
            ? `<button type="button" class="k-ghost pf-all" id="recAll" aria-expanded="${recordsAll}">${escapeHtml(recordsAll ? t('Show fewer') : fill('Show all {n} lifts', { n: list.length }))}</button>`
            : '';
        const toggle = hasSwitch
            ? `<div class="pf-toggle"><span class="k-row-text"><b id="recSwitchLabel">${escapeHtml(t('Friends can see my records'))}</b><span>${escapeHtml(t('Your best lifts, on your profile'))}</span></span>
                <button type="button" class="k-switch" id="recordsSwitch" role="switch" aria-checked="${on}" aria-labelledby="recSwitchLabel"></button></div>`
            : '';
        $('recBody').innerHTML = body + more + toggle;
    }

    // The kit (havoc-ui.js) flips a .k-switch by itself and says so with
    // k:change; the save follows that.
    $('pfRecords').addEventListener('k:change', (event) => {
        if (event.target.closest('#recordsSwitch')) toggleRecords();
    });
    $('pfRecords').addEventListener('click', (event) => {
        if (event.target.closest('#recAll')) {
            recordsAll = !recordsAll;
            drawRecords();
            if ($('recAll')) $('recAll').focus({ preventScroll: true });
            if (recordsAll) rise([...document.querySelectorAll('#recBody .pf-record')].slice(RECORDS_SHOWN));
        }
    });

    let savingSwitch = false;
    async function toggleRecords() {
        if (savingSwitch) {
            // A second tap while the first is saving: show what is being saved.
            $('recordsSwitch').setAttribute('aria-checked', String(Boolean(profile.show_records)));
            return;
        }
        const next = !profile.show_records;
        // Flipped at once; put back if the save fails.
        profile.show_records = next;
        $('recordsSwitch').setAttribute('aria-checked', String(next));
        $('recAside').textContent = t(next ? 'Friends can see these' : 'Only you');
        savingSwitch = true;
        const { error } = await db.from('profiles').update({ show_records: next }).eq('id', user.id);
        savingSwitch = false;
        if (!error) return;
        profile.show_records = !next;
        if ($('recordsSwitch')) $('recordsSwitch').setAttribute('aria-checked', String(!next));
        $('recAside').textContent = t(!next ? 'Friends can see these' : 'Only you');
        toast('Couldn’t save. Check your signal and try again.', { tone: 'error' });
    }

    $('editBtn').addEventListener('click', (event) => openEdit(event.currentTarget));
    // Saved from the picker's "Save your account first" sheet: the row goes.
    document.addEventListener('brotein:account-saved', () => { if (profile) drawRows(); });

    // ---- the calendar: a month, or the whole year -------------------------
    const VIEW_KEY = 'brotein_profile_cal';
    const cal = { view: 'month', month: null, year: null };
    try { if (localStorage.getItem(VIEW_KEY) === 'year') cal.view = 'year'; } catch (error) { /* no storage */ }

    // What the calendar needs, worked out once from the rows.
    let days = null;
    function workOutDays() {
        const done = new Set(logs.filter((l) => l.workout_done).map((l) => l.log_date));
        // Past rest days and holidays come from the streak, which knows what
        // the plan asked of each day back then.
        const restPast = new Set(((streak && streak.history) || [])
            .filter((entry) => entry.s === 'rest' || entry.s === 'holiday').map((entry) => entry.d));
        const schedule = planRow && typeof weeklyScheduleFromRow === 'function'
            ? weeklyScheduleFromRow(planRow, Array.isArray(profile.training_day_overrides) ? profile.training_day_overrides : null)
            : null;
        const joined = joinDate();
        days = {
            done,
            restPast,
            schedule,
            movedIn: new Set(moves.map((m) => m.rescheduled_date)),
            movedAway: new Set(moves.map((m) => m.original_date)),
            joinKey: joined ? dayKey(joined) : '',
            todayKey: dayKey(today())
        };
    }

    // From today on: 'plan' for a training day in the plan (after any moves
    // in the calendar), 'rest' for a rest day, '' without a plan.
    function planOn(date, key) {
        if (!days.schedule) return '';
        if (days.movedIn.has(key)) return 'plan';
        const slot = days.schedule[weekdayIndex(date)];
        return slot && slot.type === 'training' && !days.movedAway.has(key) ? 'plan' : 'rest';
    }

    // The first and last month you can go to: back to the month you joined
    // (or January last year, as far as the rows go), on to next month.
    function bounds() {
        const now = today();
        let min = new Date(now.getFullYear() - 1, 0, 1);
        const joined = joinDate();
        if (joined && joined > min) min = new Date(joined.getFullYear(), joined.getMonth(), 1);
        return { min, max: new Date(now.getFullYear(), now.getMonth() + 1, 1) };
    }

    function monthTitle(date) {
        return date.toLocaleDateString(lang(), { month: 'long', year: 'numeric' });
    }

    function sessionsIn(fromKey, toKey) {
        let n = 0;
        days.done.forEach((key) => { if (key >= fromKey && key <= toKey) n += 1; });
        return n;
    }

    // "3 sessions in October", "1 session in October", "No sessions in October".
    function countLine(n, when) {
        if (!n) return fill('No sessions in {when}', { when });
        return fill(n === 1 ? '1 session in {when}' : '{n} sessions in {when}', { n, when });
    }

    function drawMonth() {
        const first = cal.month;
        const { min, max } = bounds();
        const prev = new Date(first.getFullYear(), first.getMonth() - 1, 1);
        const next = new Date(first.getFullYear(), first.getMonth() + 1, 1);
        const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
        const locale = lang();
        const words = { done: t('trained'), plan: t('planned'), rest: t('rest day'), today: t('today') };

        // Monday first, the narrow names from the language (5 Jan 2026 is a Monday).
        const names = [];
        for (let i = 0; i < 7; i++) names.push(new Date(2026, 0, 5 + i).toLocaleDateString(locale, { weekday: 'narrow' }));

        const cells = [];
        for (let i = 0; i < weekdayIndex(first); i++) cells.push('<span class="pf-day is-blank" aria-hidden="true"></span>');
        const shown = new Set();
        for (let d = 1; d <= last; d++) {
            const date = new Date(first.getFullYear(), first.getMonth(), d);
            const key = dayKey(date);
            const classes = ['pf-day'];
            const said = [];
            let button = false;
            if (days.done.has(key)) {
                classes.push('is-done'); said.push(words.done); shown.add('done'); button = true;
            } else if (key < days.joinKey) {
                classes.push('is-before');
            } else if (key >= days.todayKey) {
                const plan = planOn(date, key);
                if (plan === 'plan') { classes.push('is-plan'); said.push(words.plan); shown.add('plan'); }
                else if (plan === 'rest' && key > days.todayKey) { classes.push('is-rest'); said.push(words.rest); shown.add('rest'); }
            } else if (days.restPast.has(key)) {
                classes.push('is-rest'); said.push(words.rest); shown.add('rest');
            }
            if (key === days.todayKey) { classes.push('is-today'); said.unshift(words.today); }
            const label = [`${date.toLocaleDateString(locale, { weekday: 'long' })} ${dayMonth(date)}`].concat(said).join(', ');
            cells.push(button
                ? `<button type="button" class="${classes.join(' ')}" data-day="${key}" aria-label="${escapeHtml(label)}" aria-haspopup="dialog"><b aria-hidden="true">${d}</b></button>`
                : `<span class="${classes.join(' ')}" role="img" aria-label="${escapeHtml(label)}"><b aria-hidden="true">${d}</b></span>`);
        }

        // Under it: the month's sessions and, for someone who has never
        // trained, a Start button on a day the plan trains (the streak card
        // above already says it is their first session).
        const now = today();
        const thisMonth = first.getFullYear() === now.getFullYear() && first.getMonth() === now.getMonth();
        const never = workoutsTotal === 0 || (workoutsTotal === null && !days.done.size);
        const firstToday = never && thisMonth && planOn(now, days.todayKey) === 'plan';
        const monthName = first.toLocaleDateString(locale, { month: 'long' });
        const count = sessionsIn(dayKey(first), dayKey(new Date(first.getFullYear(), first.getMonth(), last)));
        const foot = `<b data-no-translate>${escapeHtml(countLine(count, monthName))}</b>`
            + (firstToday ? `<a class="k-btn pf-start" href="/html/workout.html">${escapeHtml(t('Start workout'))}${icon('caretRight')}</a>` : '');
        const legend = ['<span><i></i>' + escapeHtml(t('Trained')) + '</span>'];
        if (shown.has('plan')) legend.push('<span><i class="p"></i>' + escapeHtml(t('Planned')) + '</span>');
        if (shown.has('rest')) legend.push('<span><i class="r"></i>' + escapeHtml(t('Rest day')) + '</span>');

        $('calCard').setAttribute('aria-label', monthTitle(first));
        $('calCard').innerHTML = `
            <div class="pf-cal-head">
                <button type="button" class="icon-btn pf-arrow" data-cal-go="${dayKey(prev)}" aria-label="${escapeHtml(monthTitle(prev))}"${prev < min ? ' disabled' : ''}>${icon('caretLeft')}</button>
                <h3 data-no-translate>${escapeHtml(monthTitle(first))}</h3>
                <button type="button" class="icon-btn pf-arrow" data-cal-go="${dayKey(next)}" aria-label="${escapeHtml(monthTitle(next))}"${next > max ? ' disabled' : ''}>${icon('caretRight')}</button>
            </div>
            <div class="pf-dow" aria-hidden="true" data-no-translate>${names.map((n) => `<span>${escapeHtml(n)}</span>`).join('')}</div>
            <div class="pf-days">${cells.join('')}</div>
            <div class="pf-cal-foot">${foot}<span class="pf-key" aria-hidden="true" data-no-translate>${legend.join('')}</span></div>`;
    }

    function drawYear() {
        const year = cal.year;
        const now = today();
        const { min, max } = bounds();
        const minYear = min.getFullYear();
        const maxYear = now.getFullYear();
        const locale = lang();
        const months = [];
        for (let m = 0; m < 12; m++) {
            const first = new Date(year, m, 1);
            const last = new Date(year, m + 1, 0).getDate();
            const cells = [];
            for (let i = 0; i < weekdayIndex(first); i++) cells.push('<i class="e"></i>');
            for (let d = 1; d <= last; d++) {
                const key = dayKey(new Date(year, m, d));
                let c = '';
                if (days.done.has(key)) c = 'd';
                else if (key < days.joinKey) c = 'x';
                else if (key > days.todayKey) c = 'f';
                if (key === days.todayKey) c += ' t';
                cells.push(`<i${c ? ` class="${c.trim()}"` : ''}></i>`);
            }
            const count = sessionsIn(dayKey(first), dayKey(new Date(year, m, last)));
            const name = first.toLocaleDateString(locale, { month: 'short' });
            const label = monthTitle(first) + ', ' + fill(count === 1 ? '1 session' : '{n} sessions', { n: count });
            const isNow = year === now.getFullYear() && m === now.getMonth() ? ' is-now' : '';
            // A month the Month view can show is a button that opens it.
            const open = first >= min && first <= max;
            months.push(open
                ? `<button type="button" class="pf-mini${isNow}" data-cal-month="${dayKey(first)}" aria-label="${escapeHtml(label)}"><b aria-hidden="true">${escapeHtml(name)}</b><span class="pf-mini-days" aria-hidden="true">${cells.join('')}</span></button>`
                : `<div class="pf-mini is-off${isNow}" role="img" aria-label="${escapeHtml(label)}"><b aria-hidden="true">${escapeHtml(name)}</b><span class="pf-mini-days" aria-hidden="true">${cells.join('')}</span></div>`);
        }
        const count = sessionsIn(`${year}-01-01`, `${year}-12-31`);
        $('calCard').setAttribute('aria-label', String(year));
        $('calCard').innerHTML = `
            <div class="pf-cal-head">
                <button type="button" class="icon-btn pf-arrow" data-cal-year="${year - 1}" aria-label="${year - 1}"${year - 1 < minYear ? ' disabled' : ''}>${icon('caretLeft')}</button>
                <h3 data-no-translate>${year}</h3>
                <button type="button" class="icon-btn pf-arrow" data-cal-year="${year + 1}" aria-label="${year + 1}"${year + 1 > maxYear ? ' disabled' : ''}>${icon('caretRight')}</button>
            </div>
            <div class="pf-year" data-no-translate>${months.join('')}</div>
            <div class="pf-cal-foot"><b data-no-translate>${escapeHtml(countLine(count, String(year)))}</b></div>`;
    }

    function drawCalendar() {
        if (!loaded) return;
        workOutDays();
        const now = today();
        if (!cal.month) cal.month = new Date(now.getFullYear(), now.getMonth(), 1);
        if (!cal.year) cal.year = now.getFullYear();
        document.querySelectorAll('[data-cal-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.calView === cal.view)));
        if (cal.view === 'year') drawYear(); else drawMonth();
    }

    function setView(view) {
        cal.view = view;
        try { localStorage.setItem(VIEW_KEY, view); } catch (error) { /* no storage */ }
        drawCalendar();
    }

    $('calSeg').addEventListener('click', (event) => {
        const b = event.target.closest('[data-cal-view]');
        if (b && b.dataset.calView !== cal.view) setView(b.dataset.calView);
    });

    $('calCard').addEventListener('click', (event) => {
        const target = event.target.closest('button');
        if (!target || target.disabled) return;
        if (target.dataset.calGo || target.dataset.calYear) {
            const back = target === target.parentElement.firstElementChild;
            if (target.dataset.calGo) cal.month = parseDay(target.dataset.calGo);
            else cal.year = Number(target.dataset.calYear);
            drawCalendar();
            // The arrows are drawn again: the focus goes to the new one.
            const again = $('calCard').querySelector(`.pf-arrow:${back ? 'first-child' : 'last-child'}`);
            if (again && !again.disabled) again.focus();
        } else if (target.dataset.calMonth) {
            cal.month = parseDay(target.dataset.calMonth);
            setView('month');
            $('calCard').querySelector('h3').setAttribute('tabindex', '-1');
            $('calCard').querySelector('h3').focus();
        } else if (target.dataset.day) {
            openDay(target.dataset.day, target);
        }
    });

    // ---- a day you trained: the sets, and a record if there was one -------
    let dayOpener = null;
    let dayAsked = '';

    // 80 kg × 5, or 12 reps for a set without a weight.
    function setText(weight, reps, withUnit) {
        if (weight == null || weight === '') return fill('{n} reps', { n: reps ?? 0 });
        return `${num(Number(weight))}${withUnit ? ' kg' : ''} × ${reps ?? 0}`;
    }

    function sameLift(a, b) {
        return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
    }

    function dayHtml(rows, key) {
        if (!rows.length) return `<p class="op-day-sub">${escapeHtml(t('Ticked off as done. No sets were logged that day.'))}</p>`;
        // One block per exercise, in the order they were logged.
        const groups = [];
        rows.forEach((row) => {
            let group = groups.find((g) => sameLift(g.name, row.exercise));
            if (!group) groups.push(group = { name: row.exercise, sets: [] });
            group.sets.push(row);
        });
        // A record set that day (my_records' achieved_on), when the server has them.
        const wins = (records || []).filter((r) => r.achieved_on === key);
        const winFor = (name) => wins.find((r) => sameLift(r.exercise, name));
        const firstWin = groups.map((g) => winFor(g.name)).find(Boolean);
        const sets = rows.length;
        const sub = [
            fill(groups.length === 1 ? '1 exercise' : '{n} exercises', { n: groups.length }),
            fill(sets === 1 ? '1 set' : '{n} sets', { n: sets }),
            t('weights in kg')
        ].join(' · ');
        const callout = firstWin
            ? `<p class="op-day-rec"><i class="ph ph-trophy" aria-hidden="true"></i><span>${fillHtml('Your heaviest {exercise} yet: {set}.', {
                exercise: `<span data-no-translate>${escapeHtml(firstWin.exercise)}</span>`,
                set: `<span data-no-translate>${escapeHtml(setText(firstWin.weight_kg, firstWin.reps, true))}</span>`
            })}</span></p>`
            : '';
        const blocks = groups.map((group) => {
            const win = winFor(group.name);
            let marked = false;
            const chips = group.sets.map((s) => {
                const isWin = win && !marked && s.weight_kg != null && Number(s.weight_kg) === Number(win.weight_kg) && Number(s.reps) === Number(win.reps);
                if (isWin) marked = true;
                return `<span${isWin ? ' class="is-rec"' : ''}>${escapeHtml(setText(s.weight_kg, s.reps, false))}</span>`;
            }).join('');
            const n = group.sets.length;
            return `<div class="op-ex">
                <div class="op-ex-h"><b><span data-no-translate>${escapeHtml(group.name)}</span>${win ? `<span class="op-rec">${escapeHtml(t('Record'))}</span>` : ''}</b><span>${escapeHtml(fill(n === 1 ? '1 set' : '{n} sets', { n }))}</span></div>
                <div class="op-sets" data-no-translate>${chips}</div>
            </div>`;
        }).join('');
        return `<p class="op-day-sub">${escapeHtml(sub)}</p>${callout}${blocks}`;
    }

    async function openDay(key, opener) {
        dayOpener = opener || null;
        dayAsked = key;
        $('dayTitle').textContent = `${parseDay(key).toLocaleDateString(lang(), { weekday: 'long' })} ${dayMonth(parseDay(key))}`;
        $('dayBody').innerHTML = `<p class="op-day-sub">${escapeHtml(t('Loading'))}</p>`;
        $('daySheet').classList.add('is-open');
        $('daySheet').querySelector('.sheet-card').focus({ preventScroll: true });
        const { data, error } = await db.from('set_logs')
            .select('exercise, set_number, weight_kg, reps, created_at')
            .eq('user_id', user.id).eq('log_date', key).order('created_at');
        // Another day was opened while this one loaded.
        if (dayAsked !== key) return;
        $('dayBody').innerHTML = error
            ? `<p class="op-day-sub is-bad">${escapeHtml(t('Couldn’t load that day. Try again.'))}</p>`
            : dayHtml(data || [], key);
    }

    function closeDay() {
        if (!$('daySheet').classList.contains('is-open')) return;
        $('daySheet').classList.remove('is-open');
        dayAsked = '';
        if (dayOpener && dayOpener.isConnected) dayOpener.focus();
        dayOpener = null;
    }

    $('daySheet').querySelector('.sheet-card').setAttribute('tabindex', '-1');
    $('daySheet').addEventListener('click', (event) => {
        if (event.target === $('daySheet') || event.target.closest('[data-sheet-cancel]')) closeDay();
    });

    // ---- trends: three rows, each against your own plan -------------------
    // A small line: a smoothed trend over pale dots (weigh-ins), or steps (a lift).
    function spark(raw, opts = {}) {
        if (raw.length < 2) return '';
        const W = 92;
        const H = 40;
        const pad = 4;
        let lo = Math.min(...raw);
        let hi = Math.max(...raw);
        if (hi - lo < 0.001) { hi += 1; lo -= 1; }
        const x = (i) => pad + i * (W - 2 * pad) / (raw.length - 1);
        const y = (v) => pad + (hi - v) * (H - 2 * pad) / (hi - lo);
        let line = raw;
        if (opts.smooth) {
            let s = raw[0];
            line = raw.map((v) => (s = s + 0.3 * (v - s)));
        }
        const d = opts.step
            ? raw.map((v, i) => (i ? `H${x(i).toFixed(1)} V` : `M${x(i).toFixed(1)} `) + y(v).toFixed(1)).join(' ')
            : line.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
        const dots = opts.dots ? raw.map((v, i) => `<circle class="raw" cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="2.2"/>`).join('') : '';
        const end = line[line.length - 1];
        return `<svg class="pf-spark" viewBox="0 0 ${W} ${H}" aria-hidden="true">${dots}<path class="line" d="${d}"/><circle class="end" cx="${x(line.length - 1).toFixed(1)}" cy="${y(end).toFixed(1)}" r="4"/></svg>`;
    }

    // An arrow and a few words. In the accent only when the way it moves is
    // good for your goal; otherwise plain. Never red.
    function dir(way, good, text) {
        const path = way === 'up' ? 'M8 13V3M3.5 7.5L8 3l4.5 4.5'
            : way === 'down' ? 'M8 3v10M3.5 8.5L8 13l4.5-4.5'
                : 'M2.5 8h11M9 3.5L13.5 8 9 12.5';
        return `<span class="pf-dir${good ? ' is-good' : ''}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="${path}"/></svg>${escapeHtml(text)}</span>`;
    }

    // One row. `href` makes it a link; `body` is the value line or the empty line.
    function trendRow({ href, label, value, direction, line, sparkline, note, empty, emptyLink }) {
        const tag = href ? 'a' : 'div';
        const main = empty
            ? `<p class="pf-trend-empty">${escapeHtml(t(empty))}${emptyLink || ''}</p>`
            : `<b class="pf-trend-v" data-no-translate>${escapeHtml(value)}</b>${direction || ''}${line ? `<p class="pf-trend-line">${escapeHtml(line)}</p>` : ''}`;
        return `<${tag} class="pf-trend"${href ? ` href="${href}"` : ''}>
            <div class="pf-trend-txt"><div class="pf-trend-k">${label}</div>${main}</div>
            ${sparkline || ''}
            ${note ? `<p class="pf-trend-note">${escapeHtml(t(note))}</p>` : ''}
        </${tag}>`;
    }

    // Sessions in each of the last four weeks as four bars, oldest first, this
    // week's in your colour (the mockup's chart). Heights against the busiest.
    const TREND_WEEKS = 4;
    function weekBars(now) {
        const counts = [];
        for (let w = TREND_WEEKS - 1; w >= 0; w--) {
            counts.push(sessionsIn(dayKey(addDays(now, -7 * w - 6)), dayKey(addDays(now, -7 * w))));
        }
        const top = Math.max(1, ...counts);
        const W = 110;
        const H = 40;
        const MIN_BAR = 4;
        const bar = 20;
        const step = (W - bar) / (TREND_WEEKS - 1);
        const rects = counts.map((n, i) => {
            const h = Math.max(MIN_BAR, Math.round((n / top) * H));
            return `<rect class="${i === TREND_WEEKS - 1 ? 'now' : 'week'}" x="${(i * step).toFixed(1)}" y="${H - h}" width="${bar}" height="${h}"/>`;
        }).join('');
        return `<svg class="pf-spark pf-bars" viewBox="0 0 ${W} ${H}" aria-hidden="true">${rects}</svg>`;
    }

    function sessionsTrend() {
        const now = today();
        const label = escapeHtml(t('Sessions, last 4 weeks'));
        const joined = joinDate();
        if (joined && now - joined < 14 * DAY) return trendRow({ label, empty: 'Shows up after two weeks of training.' });
        const from28 = dayKey(addDays(now, -27));
        const from56 = dayKey(addDays(now, -55));
        const recent = sessionsIn(from28, days.todayKey);
        const before = sessionsIn(from56, dayKey(addDays(now, -28)));
        if (!recent && !before) return trendRow({ label, empty: 'No sessions in the last 8 weeks. Your plan is ready when you are.' });
        // Nothing could be logged before you joined: a newer member's rate is
        // over the days since then, with no earlier 4 weeks to compare with.
        const since = joined ? Math.round((now - joined) / DAY) + 1 : 56;
        const weeks = Math.min(28, since) / 7;
        const rate = (n) => num(n / weeks, 1);
        const value = fill('{n} a week', { n: rate(recent) });
        const bars = weekBars(now);
        if (since < 56) return trendRow({ href: '/html/calendar.html', label, value, sparkline: bars });
        if (recent > before) return trendRow({ href: '/html/calendar.html', label, value, sparkline: bars, direction: dir('up', true, fill('up from {m}', { m: rate(before) })) });
        if (recent < before) {
            return trendRow({ href: '/html/calendar.html', label, value, sparkline: bars, direction: dir('down', false, fill('down from {m}', { m: rate(before) })),
                note: 'A quiet stretch. A short session still counts.' });
        }
        return trendRow({ href: '/html/calendar.html', label, value, sparkline: bars, direction: dir('flat', false, t('same as the 4 weeks before')) });
    }

    function weightTrend() {
        const label = `${escapeHtml(t('Body weight'))} <span class="pf-lock">${icon('lock', 'ic-sm')}${escapeHtml(t('Only you'))}</span>`;
        const ins = logs
            .filter((l) => l.weight_kg != null && Number(l.weight_kg) > 0)
            .map((l) => ({ d: l.log_date, w: Number(l.weight_kg) }));
        if (!ins.length) {
            return trendRow({ label, empty: 'Weigh in once a week to see your line.',
                emptyLink: ` <a href="/html/calendar.html">${escapeHtml(t('Add a weigh-in'))}</a>` });
        }
        const lbs = profile.weight_unit === 'lbs';
        const shown = (kg) => (lbs ? kg * 2.20462 : kg);
        const latest = ins[ins.length - 1];
        const value = `${num(shown(latest.w), 1)} ${lbs ? 'lb' : 'kg'}`;
        const spk = spark(ins.slice(-16).map((i) => i.w), { smooth: true, dots: true });

        // Against a weigh-in at least three weeks older, the one nearest to
        // four weeks before the latest.
        const latestDay = parseDay(latest.d);
        const cutoff = dayKey(addDays(latestDay, -21));
        const aim = addDays(latestDay, -28).getTime();
        const older = ins.filter((i) => i.d <= cutoff)
            .sort((a, b) => Math.abs(parseDay(a.d) - aim) - Math.abs(parseDay(b.d) - aim))[0];
        if (!older) return trendRow({ href: '/html/calendar.html', label, value, line: t('Weigh in again next week to see the trend.'), sparkline: spk });

        const change = latest.w - older.w;
        if (Math.abs(change) < 0.3) return trendRow({ href: '/html/calendar.html', label, value, direction: dir('flat', false, t('steady over 4 weeks')), sparkline: spk });
        const way = change < 0 ? 'down' : 'up';
        const words = way === 'down'
            ? (lbs ? 'down {d} lb in 4 weeks' : 'down {d} kg in 4 weeks')
            : (lbs ? 'up {d} lb in 4 weeks' : 'up {d} kg in 4 weeks');
        const text = fill(words, { d: num(Math.abs(shown(change)), 1) });
        // Good or not depends on the plan's goal; for the rest it is just a number.
        const goal = planRow && planRow.goal;
        const wantDown = goal === 'loss';
        const wantUp = goal === 'gain' || goal === 'muscle';
        const good = (wantDown && way === 'down') || (wantUp && way === 'up');
        let note = '';
        if (wantDown && way === 'up') note = 'Weight moves from day to day. The line over a few weeks is what counts.';
        if (wantUp && way === 'down') note = 'For building muscle, a slow climb works best. Your food plan has the numbers to fuel it.';
        return trendRow({ href: '/html/calendar.html', label, value, direction: dir(way, good, text), sparkline: spk, note });
    }

    // The heaviest set, and the most reps at that weight (workout.js bestSet).
    function bestOf(sets) {
        let best = null;
        sets.forEach((s) => {
            const w = Number(s.weight_kg);
            const r = Number(s.reps) || 0;
            if (!(w > 0)) return;
            if (!best || w > best.w || (w === best.w && r > best.r)) best = { w, r, d: s.log_date };
        });
        return best;
    }

    // The lift you train most these weeks: the one with the most sessions
    // among those trained in the last four weeks, else the most overall.
    function pickLift() {
        if (!records || !records.length) return null;
        const from28 = dayKey(addDays(today(), -27));
        const recent = records.filter((r) => r.last_on && r.last_on >= from28);
        const pool = recent.length ? recent : records;
        return pool.reduce((a, b) => ((Number(b.sessions) || 0) > (Number(a.sessions) || 0) ? b : a));
    }

    function liftTrend() {
        // Before the database update there is no my_records: no row at all.
        if (records === null) return '';
        const lift = pickLift();
        if (!lift) return trendRow({ label: escapeHtml(t('Best lift')), empty: 'Log a set with a weight and your best shows here.' });
        // One piece of text, so the name and ", best set" stay together.
        const label = `<span>${fillHtml('{exercise}, best set', { exercise: `<span data-no-translate>${escapeHtml(lift.exercise)}</span>` })}</span>`;
        const from28 = dayKey(addDays(today(), -27));
        const now = bestOf(liftHistory.filter((s) => s.log_date >= from28));
        const earlier = bestOf(liftHistory.filter((s) => s.log_date < from28));
        // The best set's weight in each session, as steps.
        const perDay = new Map();
        liftHistory.forEach((s) => {
            const w = Number(s.weight_kg);
            if (w > 0) perDay.set(s.log_date, Math.max(perDay.get(s.log_date) || 0, w));
        });
        const spk = spark([...perDay.keys()].sort().map((k) => perDay.get(k)), { step: true });
        if (!now) {
            return trendRow({ label, value: setText(lift.weight_kg, lift.reps, true), line: t('No sets in the last 4 weeks'), sparkline: spk });
        }
        const value = setText(now.w, now.r, true);
        if (!earlier) return trendRow({ label, value, sparkline: spk });
        const month = parseDay(earlier.d).toLocaleDateString(lang(), { month: 'long' });
        let direction;
        if (now.w > earlier.w) direction = dir('up', true, fill('up {d} kg since {month}', { d: num(now.w - earlier.w), month }));
        else if (now.w < earlier.w) direction = dir('down', false, fill('down {d} kg since {month}', { d: num(earlier.w - now.w), month }));
        else if (now.r > earlier.r) direction = dir('up', true, fill('up {d} reps since {month}', { d: now.r - earlier.r, month }));
        else if (now.r < earlier.r) direction = dir('down', false, fill('down {d} reps since {month}', { d: earlier.r - now.r, month }));
        else direction = dir('flat', false, t('same as 4 weeks ago'));
        return trendRow({ label, value, direction, sparkline: spk });
    }

    function drawTrends() {
        if (!loaded) return;
        $('trendsBody').innerHTML = [sessionsTrend(), weightTrend(), liftTrend()].join('');
    }

    // ---- achievements: the next one, and the newest -----------------------
    function drawAchievements() {
        const XP = window.BroteinXP;
        if (!XP || !loaded) return;
        const all = XP.ACHIEVEMENTS;
        const earned = XP.earnedList(profile.achievements);
        $('achCount').textContent = fill('{done} of {total}', { done: earned.length, total: all.length });

        const facts = {
            workouts: workoutsTotal === null ? undefined : workoutsTotal,
            streak: streak ? Number(streak.current) || 0 : undefined,
            ratings: ratingsCount === null ? undefined : ratingsCount
        };
        const next = typeof XP.nextUp === 'function' ? XP.nextUp(profile.achievements, facts) : null;
        let nextHtml;
        if (!next) {
            nextHtml = `<div class="pf-next is-all"><span class="pf-next-ic">${icon('trophy')}</span><span class="k-row-text"><b>${escapeHtml(t('Every achievement earned.'))}</b></span></div>`;
        } else {
            const bar = next.have != null && next.need
                ? `<span class="pf-bar pf-next-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${next.need}" aria-valuenow="${next.have}" aria-label="${escapeHtml(t(next.title))}"><i style="width:${Math.min(100, Math.round(next.have / next.need * 100))}%"></i></span>`
                : '';
            const tally = next.have != null && next.need ? `<span class="pf-tally">${escapeHtml(fill('{done} of {total}', { done: next.have, total: next.need }))}</span>` : '';
            nextHtml = `<div class="pf-next"><span class="pf-next-ic">${icon('trophy')}</span>
                <span class="k-row-text"><b>${escapeHtml(fill('Next up: {title}', { title: t(next.title) }))}</b><span>${escapeHtml(t(next.note))}</span></span>${tally}${bar}</div>`;
        }

        const newest = earned[0];
        let newestHtml;
        if (newest) {
            const when = newest.at ? dayMonth(newest.at) : '';
            newestHtml = `<span class="k-row-icon">${icon('star')}</span><span class="k-row-text"><b>${escapeHtml(t('Newest:'))} <span data-no-translate>${escapeHtml(t(newest.title))}</span></b>${when ? `<span class="pf-num">${escapeHtml(when)}</span>` : ''}</span>
                <span class="k-row-end">${escapeHtml(t('See all'))}${icon('caretRight')}</span>`;
        } else {
            newestHtml = `<span class="k-row-icon">${icon('star')}</span><span class="k-row-text"><b>${escapeHtml(t('None yet'))}</b></span>
                <span class="k-row-end" data-no-translate>${escapeHtml(fill('See all {n}', { n: all.length }))}${icon('caretRight')}</span>`;
        }
        $('achBody').innerHTML = `${nextHtml}<a class="k-row pf-newest" href="/html/achievements.html">${newestHtml}</a>`;
    }

    // ---- editing: name, about line and favourite gym, saved as you type ---
    let editOpener = null;
    let savedAnything = false;
    const timers = {};

    function mark(which, state, message) {
        const tick = $('saved' + which);
        const err = $('err' + which);
        tick.hidden = state !== 'saved';
        err.hidden = state !== 'error';
        if (state === 'error') err.textContent = t(message || 'Couldn’t save. Check your signal and try again.');
    }

    async function saveField(which, patch) {
        const { error } = await db.from('profiles').update(patch).eq('id', user.id);
        if (error) return mark(which, 'error');
        Object.assign(profile, patch);
        savedAnything = true;
        mark(which, 'saved');
        if ('name' in patch) drawHeader();
    }

    function saveName() {
        const name = $('fieldName').value.trim();
        if (!name) return mark('Name', 'error', 'Give yourself a name.');
        if (name === (profile.name || '')) return;
        return saveField('Name', { name });
    }

    function saveBio() {
        const bio = $('fieldBio').value.trim();
        if (bio === (profile.bio || '').trim()) return;
        return saveField('Bio', { bio: bio || null });
    }

    function later(which, fn) {
        clearTimeout(timers[which]);
        timers[which] = setTimeout(() => { delete timers[which]; fn(); }, 600);
    }

    // Sends what is still waiting for the pause; done once those saves are.
    function flush() {
        const sent = [];
        if (timers.Name) { clearTimeout(timers.Name); delete timers.Name; sent.push(saveName()); }
        if (timers.Bio) { clearTimeout(timers.Bio); delete timers.Bio; sent.push(saveBio()); }
        return Promise.all(sent);
    }

    function drawGyms() {
        const chosen = profile.favorite_gym_id || '';
        const gym = (id, name, address) => `<button type="button" class="op-gym" data-gym="${escapeHtml(id)}" aria-pressed="${id === chosen}">
            <span><b${id ? ' data-no-translate' : ''}>${escapeHtml(name)}</b>${address ? `<small data-no-translate>${escapeHtml(address)}</small>` : ''}</span>
        </button>`;
        const list = savedGyms.map((g) => gym(g.gym_osm_id, g.name, g.address || ''));
        $('gymPickList').innerHTML = savedGyms.length || chosen
            ? gym('', t('Don’t show one'), '') + list.join('') +
              (savedGyms.length ? '' : `<p class="op-note">${escapeHtml(t('No saved gyms yet. Star one in the Gym finder.'))}</p>`)
            : `<p class="op-note">${escapeHtml(t('No saved gyms yet. Star one in the Gym finder.'))}</p>`;
    }

    function bioCount() {
        $('bioCount').textContent = `${$('fieldBio').value.length} / 300`;
    }

    function openEdit(opener) {
        editOpener = opener || null;
        savedAnything = false;
        $('fieldName').value = profile.name || '';
        $('fieldBio').value = profile.bio || '';
        ['Name', 'Bio', 'Gym'].forEach((which) => mark(which, ''));
        bioCount();
        drawGyms();
        $('editSheet').classList.add('is-open');
        $('editSheet').querySelector('.sheet-card').focus({ preventScroll: true });
    }

    function closeEdit() {
        if (!$('editSheet').classList.contains('is-open')) return;
        const sent = flush();
        $('editSheet').classList.remove('is-open');
        // Once per visit to the sheet is enough to pay out "All filled in"
        // or "Regular", after the last of its saves has gone through.
        sent.then(() => { if (savedAnything) window.BroteinXP?.claim(); });
        if (editOpener && editOpener.isConnected) editOpener.focus();
        editOpener = null;
    }

    $('editSheet').querySelector('.sheet-card').setAttribute('tabindex', '-1');
    $('fieldName').addEventListener('input', () => {
        mark('Name', '');
        later('Name', saveName);
    });
    $('fieldBio').addEventListener('input', () => {
        mark('Bio', '');
        bioCount();
        later('Bio', saveBio);
    });
    $('gymPickList').addEventListener('click', async (event) => {
        const button = event.target.closest('[data-gym]');
        if (!button) return;
        const id = button.dataset.gym || null;
        if (id === (profile.favorite_gym_id || null)) return;
        const before = profile.favorite_gym_id || null;
        // Picked at once, saved at once; put back if the save fails.
        profile.favorite_gym_id = id;
        drawGyms();
        mark('Gym', '');
        const { error } = await db.from('profiles').update({ favorite_gym_id: id }).eq('id', user.id);
        if (error) {
            profile.favorite_gym_id = before;
            drawGyms();
            return mark('Gym', 'error');
        }
        savedAnything = true;
        mark('Gym', 'saved');
    });
    $('editSheet').addEventListener('click', (event) => {
        if (event.target === $('editSheet') || event.target.closest('[data-sheet-cancel]')) closeEdit();
    });

    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        closeEdit();
        closeDay();
    });

    // ---- a new language: everything with words filled in is drawn again --
    // i18n.js is deferred, so its own languagechange listener (the one that
    // switches the translations) runs after this one: redraw once it has.
    document.addEventListener('languagechange', () => setTimeout(() => {
        if (!profile) return;
        drawHeader();
        drawStreak();
        drawRows();
        drawCalendar();
        drawTrends();
        drawAchievements();
    }));

    // ---- load -------------------------------------------------------------
    async function start() {
        if (!db) return showGuest();

        const { data: { session } } = await db.auth.getSession();
        if (!session) return showGuest();
        user = session.user;
        const uid = user.id;
        const now = today();

        // None of these need the profile row, so they go out alongside it
        // instead of one round trip later.
        const since = `${now.getFullYear() - 1}-01-01`;
        const rest = Promise.all([
            db.from('calendar_logs').select('log_date, workout_done, weight_kg').eq('user_id', uid).gte('log_date', since).order('log_date'),
            db.from('workout_plans').select('*').eq('user_id', uid).maybeSingle(),
            db.from('calendar_reschedules').select('original_date, rescheduled_date').eq('user_id', uid).gte('rescheduled_date', dayKey(now)),
            db.from('gym_ratings').select('gym_osm_id').eq('user_id', uid),
            db.from('favorite_gyms').select('gym_osm_id, name, address').eq('user_id', uid),
            db.from('calendar_logs').select('log_date', { count: 'exact', head: true }).eq('user_id', uid).eq('workout_done', true),
            // Missing before the database update: the best-lift row stays off.
            Promise.resolve(db.rpc('my_records')).catch((error) => ({ data: null, error }))
        ]);
        const streakRequest = window.BroteinStreak ? window.BroteinStreak.mine() : Promise.resolve(null);
        const rankRequest = window.BroteinRanks ? window.BroteinRanks.myRank() : Promise.resolve(null);

        const { data, error } = await db.from('profiles').select('*').eq('id', uid).maybeSingle();
        if (error || !data) return showGuest();
        profile = data;
        await ready;

        $('guestCard').style.display = 'none';
        $('board').hidden = false;
        drawHeader();
        drawRows();

        // Your rank fills in the handle and the bar as soon as it comes. An
        // answer ranks.js has announced since (the listener above) is newer.
        rankRequest.then((r) => {
            if (rank === undefined) rank = r || null;
            drawHeader();
        });

        // The streak card fills in as soon as its answer comes.
        streakRequest.then((s) => {
            streak = s;
            drawStreak();
            drawRows();
            drawCalendar();
            drawAchievements();
        });

        const [logsRes, planRes, movesRes, ratingsRes, gymsRes, countRes, recordsRes] = await rest;
        logs = (logsRes.data || []).slice().sort((a, b) => (a.log_date < b.log_date ? -1 : a.log_date > b.log_date ? 1 : 0));
        planRow = planRes.data || null;
        moves = movesRes.data || [];
        ratingsCount = ratingsRes.error ? null : (ratingsRes.data || []).length;
        savedGyms = gymsRes.data || [];
        workoutsTotal = countRes.error ? null
            : typeof countRes.count === 'number' ? countRes.count
                : Array.isArray(countRes.data) ? countRes.data.length : null;
        records = recordsRes.error || !Array.isArray(recordsRes.data) ? null : recordsRes.data;

        // The lift's last eight weeks, once it is known which lift it is.
        const lift = pickLift();
        if (lift) {
            const history = await db.from('set_logs')
                .select('log_date, weight_kg, reps')
                .eq('user_id', uid).eq('exercise', lift.exercise)
                .gte('log_date', dayKey(addDays(now, -55))).order('log_date');
            liftHistory = history.data || [];
        }

        loaded = true;
        drawRecords();
        drawCalendar();
        drawTrends();
        drawAchievements();
        // The records come in one after another (screen-transitions' rise).
        rise([...document.querySelectorAll('#recBody .pf-record')]);

        // Catches anything earned without visiting a page that claims it
        // (the 'brotein:claimed' listener above redraws the achievements).
        window.BroteinXP?.claim();
    }

    start();
})();
