// Admin console. Everything here is gated twice: the page only renders for an
// admin, and every write goes through a security definer function that checks
// is_admin() again on the server, so nothing depends on the browser being honest.
// Layout: HAVOC Floodlight II (short hero, a tab strip, rows and one account sheet).
(function () {
    'use strict';
    const db = window.broteinSupabase;
    const UI = window.HavocUI;

    const PAGE_SIZE = 25;
    // What one Premium account is worth per month. Change this if the price does.
    const PREMIUM_PRICE = 7.99;
    const RATINGS_LIMIT = 25;
    const AUDIT_LIMIT = 30;
    const DAY_MS = 86400000;
    const CHART_W = 1000;
    const CHART_H = 150;
    const TABS = ['overview', 'users', 'ratings', 'photos', 'log'];
    const ACTION_NAMES = {
        set_package: 'Package changed', set_admin: 'Admin changed', clear_username: 'Username cleared',
        delete_user: 'Account deleted', delete_rating: 'Rating removed', keep_picture: 'Photo kept',
        remove_picture: 'Photo removed', ranked_hidden: 'Hidden from Ranked'
    };

    // State is replaced, never changed in place.
    let users = [];
    let ratingRows = [];
    let photoRows = [];
    let me = null;
    let view = { tab: 'overview', sort: 'created_at:desc', filter: 'all', query: '', page: 0, days: 30, openUser: null };
    let detailToken = 0;
    let lastAct = ''; // the account-sheet action last pressed, to focus it again after a redraw

    const $ = (id) => document.getElementById(id);
    const t = (text) => (UI ? UI.t(text) : text);
    const setView = (patch) => { view = Object.assign({}, view, patch); };

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function fmt(n) {
        return UI ? UI.fmt(n) : String(n);
    }

    function icon(name) {
        return UI ? UI.icon(name) : '';
    }

    function toast(text) {
        if (UI) UI.toast(text);
    }

    // 26/10, or 26/10/2026 with the year.
    function dayMonth(date, withYear) {
        const day = String(date.getDate()).padStart(2, '0') + '/' + String(date.getMonth() + 1).padStart(2, '0');
        return withYear ? day + '/' + date.getFullYear() : day;
    }

    function formatDate(value) {
        if (!value) return 'Unknown';
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return 'Unknown';
        return dayMonth(date, true);
    }

    function formatWhen(value) {
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return '';
        return dayMonth(date) + ', ' + String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
    }

    function money(amount) {
        return amount.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
    }

    function isPremium(user) {
        return Boolean(window.BroteinPremium && window.BroteinPremium.isActive(user));
    }

    function who(user) {
        return user.username ? '@' + user.username : (user.name || 'this member');
    }

    // ---- page states: checking, console, error, denied ---------------------
    function showState(state) {
        $('admWait').hidden = state !== 'wait';
        $('adminBody').hidden = state !== 'console';
        $('admError').hidden = state !== 'error';
        $('deniedPanel').hidden = state !== 'denied';
        document.body.dataset.admState = state;
    }

    // kind: 'signed-out' (log in first) or 'denied' (this account is not an admin).
    function deny(message, kind) {
        const signedOut = kind === 'signed-out';
        $('adminIntro').textContent = 'You need an admin account to open this page.';
        $('deniedMessage').textContent = message;
        const login = $('admDeniedLogin');
        const home = $('admDeniedHome');
        // One amber button: Log in when signed out, Back home otherwise.
        login.className = signedOut ? 'k-cta' : 'k-ghost';
        login.textContent = signedOut ? t('Log in') : t('Log in with another account');
        home.className = signedOut ? 'k-ghost' : 'k-cta';
        home.parentNode.insertBefore(signedOut ? login : home, signedOut ? home : login);
        showState('denied');
    }

    // The full-page error, with Try again. `text` replaces the usual wording.
    function failLoad(message, text) {
        $('admErrorText').textContent = text || 'Could not load users: ' + message;
        showState('error');
    }

    // ---- answers from the server --------------------------------------------
    function say(title, message) {
        $('admSayTitle').textContent = t(title);
        $('admSayText').textContent = message;
        if (UI && $('admSay').hidden) UI.openSheet('admSay');
    }

    async function callRpc(name, args) {
        const { error } = await db.rpc(name, args);
        if (error) {
            say('That did not work', error.message);
            return false;
        }
        return true;
    }

    async function confirmIt(opts) {
        if (!UI) return false;
        return UI.confirm(Object.assign({ cancel: 'Cancel' }, opts));
    }

    // Disables the button while a write runs, so a double tap cannot send it twice.
    async function busy(button, run) {
        if (button) button.disabled = true;
        try {
            await run();
        } finally {
            if (button) button.disabled = false;
        }
    }

    // ---- hero and counts ----------------------------------------------------
    function renderHero() {
        const total = users.length;
        const premium = users.filter(isPremium).length;
        const waiting = photoRows.length;
        $('admKicker').textContent = waiting ? waiting + (waiting === 1 ? ' photo waiting' : ' photos waiting') : t('Nothing waiting');
        $('admLine').innerHTML = escapeHtml(fmt(total) + (total === 1 ? ' account, ' : ' accounts, ') + fmt(premium) + ' on Premium.') +
            ' <span class="muted">' + escapeHtml('About ' + money(premium * PREMIUM_PRICE) + ' a month.') + '</span>';
        const cta = $('admCta');
        cta.textContent = waiting ? 'Review ' + waiting + (waiting === 1 ? ' photo' : ' photos') : t('Open users');
        cta.dataset.goto = waiting ? 'photos' : 'users';
        $('railUsers').textContent = fmt(total);
        $('railPhotos').textContent = waiting ? String(waiting) : '';
    }

    // ---- stats and chart ----------------------------------------------------
    function daysAgo(n) {
        const date = new Date();
        date.setHours(0, 0, 0, 0);
        date.setDate(date.getDate() - n);
        return date;
    }

    function renderStats() {
        const premium = users.filter(isPremium).length;
        const week = daysAgo(7);
        const month = daysAgo(30);
        $('statTotal').textContent = fmt(users.length);
        $('statPremium').textContent = fmt(premium);
        $('statConversion').textContent = users.length ? Math.round((premium / users.length) * 100) + '%' : '0%';
        $('statWeek').textContent = fmt(users.filter((u) => new Date(u.created_at) >= week).length);
        $('statMonth').textContent = fmt(users.filter((u) => new Date(u.created_at) >= month).length);
        // Premium accounts times the price. There is no payment data in the
        // database, so this is an estimate, not billed revenue.
        $('statRevenue').textContent = money(premium * PREMIUM_PRICE);
    }

    function signupBuckets(days, start) {
        return users.reduce((buckets, user) => {
            const date = new Date(user.created_at);
            if (Number.isNaN(date.getTime()) || date < start) return buckets;
            const index = Math.floor((date - start) / DAY_MS);
            if (index < 0 || index >= days) return buckets;
            return buckets.map((count, i) => (i === index ? count + 1 : count));
        }, new Array(days).fill(0));
    }

    function renderChart() {
        const days = view.days;
        const start = daysAgo(days - 1);
        const buckets = signupBuckets(days, start);
        const top = Math.max(0, ...buckets);
        const peak = Math.max(1, top); // bar scale only: never divide by zero
        const peakText = top ? `Peak ${top} in a day` : 'None in this range';
        const gap = days > 120 ? 0 : 2;
        const barWidth = CHART_W / days;

        const bars = buckets.map((count, i) => {
            const h = count ? Math.max(6, (count / peak) * (CHART_H - 14)) : 0;
            const day = new Date(start.getTime() + i * DAY_MS);
            return `<rect x="${(i * barWidth).toFixed(2)}" y="${(CHART_H - h).toFixed(2)}" width="${Math.max(0.8, barWidth - gap).toFixed(2)}" height="${h.toFixed(2)}"><title>${dayMonth(day, true)}: ${count}</title></rect>`;
        }).join('');

        const svg = $('signupChart');
        svg.setAttribute('viewBox', `0 0 ${CHART_W} ${CHART_H}`);
        svg.setAttribute('aria-label', `Signups per day over the last ${days} days, ${peakText.toLowerCase()}`);
        svg.innerHTML = bars + `<line x1="0" y1="${CHART_H}" x2="${CHART_W}" y2="${CHART_H}" />`;
        $('chartFrom').textContent = dayMonth(start, days > 90);
        $('chartPeak').textContent = peakText;
    }

    // ---- users --------------------------------------------------------------
    function sortValue(user, key) {
        if (key === 'created_at') return new Date(user.created_at).getTime() || 0;
        if (key === 'package') return isPremium(user) ? 'PREMIUM' : 'FREE';
        return String(user[key] || '').toLowerCase();
    }

    // everyone: skip the search and filter (still sorted the same way).
    function visibleUsers(everyone) {
        const needle = everyone ? '' : view.query.trim().toLowerCase();
        const [key, order] = view.sort.split(':');
        const dir = order === 'asc' ? 1 : -1;
        const list = users.filter((user) => {
            if (everyone) return true;
            if (view.filter === 'admin' && !user.is_admin) return false;
            if (view.filter === 'PREMIUM' && !isPremium(user)) return false;
            if (view.filter === 'FREE' && isPremium(user)) return false;
            if (!needle) return true;
            return [user.name, user.username, user.email]
                .some((field) => String(field || '').toLowerCase().includes(needle));
        });
        return list.slice().sort((a, b) => {
            const x = sortValue(a, key);
            const y = sortValue(b, key);
            if (x < y) return -1 * dir;
            if (x > y) return 1 * dir;
            return 0;
        });
    }

    function avatarOf(user, size) {
        const initial = String(user.name || user.email || '?').charAt(0).toUpperCase();
        const img = photoShown(user.avatar_url) ? photoSrc(user.avatar_url) : '';
        const self = me && user.id === me.id;
        return UI ? UI.avatar(initial, self ? 'you' : '', size, img) : '';
    }

    function userRow(user) {
        const self = me && user.id === me.id;
        const tags = (isPremium(user) ? '<span class="k-badge">Premium</span>' : '<span class="k-badge adm-free">Free</span>') +
            (user.is_admin ? '<span class="k-badge is-you">Admin</span>' : '');
        const sub = (user.username ? '@' + user.username + ', ' : '') + (user.email || 'No email');
        return `<li><button class="k-row adm-user" type="button" data-user="${escapeHtml(user.id)}" aria-haspopup="dialog">${avatarOf(user)}
            <span class="k-row-text"><b>${escapeHtml(user.name || 'Unknown')}${self ? ' <span class="adm-you">(you)</span>' : ''}</b>
            <span class="adm-ellip">${escapeHtml(sub)}</span>
            <span class="adm-tags">${tags}<span class="adm-joined">Joined ${escapeHtml(formatDate(user.created_at))}</span></span></span>
            ${icon('caretRight')}</button></li>`;
    }

    function renderTable() {
        const list = visibleUsers();
        const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
        setView({ page: Math.min(view.page, pages - 1) });
        const slice = list.slice(view.page * PAGE_SIZE, view.page * PAGE_SIZE + PAGE_SIZE);

        $('usersBody').innerHTML = slice.map(userRow).join('');
        $('usersEmpty').hidden = list.length > 0;
        $('admPager').hidden = list.length === 0;
        $('pagerLabel').textContent = list.length
            ? `${view.page * PAGE_SIZE + 1} to ${Math.min(list.length, (view.page + 1) * PAGE_SIZE)} of ${fmt(list.length)}`
            : '';
        $('prevPage').disabled = view.page === 0;
        $('nextPage').disabled = view.page >= pages - 1;
    }

    function findUser(id) {
        return users.find((user) => user.id === id);
    }

    function resetUsers() {
        setView({ query: '', filter: 'all', page: 0 });
        const search = $('userSearch');
        search.value = '';
        search.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelectorAll('#admFilter [data-filter]').forEach((chip) => {
            chip.setAttribute('aria-pressed', chip.dataset.filter === 'all' ? 'true' : 'false');
        });
        renderTable();
    }

    // ---- one account (admin_user_detail) ------------------------------------
    function userActions(user) {
        const self = me && user.id === me.id;
        const id = escapeHtml(user.id);
        return '<div class="adm-actions">' +
            `<button class="k-btn is-block" type="button" data-act="package" data-id="${id}">${isPremium(user) ? 'Make free' : 'Make premium'}</button>` +
            (user.username ? `<button class="k-btn is-block" type="button" data-act="username" data-id="${id}">Clear username</button>` : '') +
            (photoShown(user.avatar_url) ? `<button class="k-btn is-block is-danger" type="button" data-act="photo" data-id="${id}">Remove photo</button>` : '') +
            (self ? '' : `<button class="k-btn is-block is-danger" type="button" data-act="delete" data-id="${id}">Delete account</button>`) +
            '</div>' +
            (self ? '<p class="k-small adm-gap">This is you. Your own account cannot be deleted from here.</p>' : '');
    }

    function detailRows(data) {
        const p = data.profile || {};
        const body = [p.weight && p.weight + ' ' + (p.weight_unit || 'kg'), p.height && p.height + ' cm', p.age && p.age + ' y', p.gender]
            .filter(Boolean).join(', ') || 'None';
        const premiumUntil = p.premium_expires_at && String(p.package).toUpperCase() === 'PREMIUM' ? ', until ' + formatDate(p.premium_expires_at) : '';
        const rows = [
            ['Email', p.email || 'No email'],
            ['Username', p.username ? '@' + p.username : 'None'],
            ['Package', (String(p.package || 'FREE').toUpperCase() === 'PREMIUM' ? 'Premium' : 'Free') + premiumUntil],
            ['Admin', p.is_admin ? 'Yes' : 'No'],
            ['Joined', formatDate(p.created_at)],
            ['Body stats', body],
            ['Workout plan', data.has_workout_plan ? 'Yes' : 'No'],
            ['Food plan', data.has_food_plan ? 'Yes' : 'No'],
            ['Workouts logged', fmt(Number(data.workouts_logged) || 0)],
            ['Last logged', data.last_logged ? formatDate(data.last_logged) : 'Never'],
            ['Saved gyms', fmt(Number(data.favorite_gyms) || 0)],
            ['Ratings given', fmt(Number(data.ratings_given) || 0)]
        ];
        return '<dl class="adm-detail">' + rows.map((r) => `<div><dt>${escapeHtml(r[0])}</dt><dd>${escapeHtml(r[1])}</dd></div>`).join('') + '</dl>';
    }

    async function loadDetail(user) {
        const token = ++detailToken;
        const holder = $('admUserDetail');
        const { data, error } = await db.rpc('admin_user_detail', { target_id: user.id });
        if (token !== detailToken || !holder || !holder.isConnected) return;
        holder.removeAttribute('aria-busy');
        holder.innerHTML = error
            ? `<div class="k-banner" role="alert">${icon('warning')}<span>${escapeHtml(error.message)}</span></div>`
            : detailRows(data || {});
    }

    function openUser(id) {
        const user = findUser(id);
        if (!user) return;
        setView({ openUser: id });
        $('admUserTitle').textContent = user.name || 'User';
        $('admUserBody').innerHTML = '<div class="adm-user-head">' + avatarOf(user, 56) +
            `<span class="k-row-text"><b>${escapeHtml(who(user))}</b><span>${isPremium(user) ? 'Premium' : 'Free'}${user.is_admin ? ', admin' : ''}</span></span></div>` +
            userActions(user) +
            '<div id="admUserDetail" aria-busy="true"><p class="sr-only">Loading…</p>' +
            '<span class="k-skel k-skel-line"></span><span class="k-skel k-skel-line"></span><span class="k-skel k-skel-line"></span><span class="k-skel k-skel-line"></span></div>';
        if (UI && $('admUser').hidden) UI.openSheet('admUser');
        loadDetail(user);
    }

    // After a write: draw the open account again, or close it when it is gone.
    // Focus goes back to the same action (or the sheet title), not the page behind.
    function refreshOpenUser() {
        if (!view.openUser || $('admUser').hidden) return;
        if (!findUser(view.openUser)) {
            if (UI) UI.closeSheet('admUser');
            return;
        }
        openUser(view.openUser);
        const again = lastAct ? $('admUserBody').querySelector(`[data-act="${lastAct}"]`) : null;
        const title = $('admUserTitle');
        lastAct = '';
        if (again) again.focus();
        else if (title) {
            if (!title.hasAttribute('tabindex')) title.setAttribute('tabindex', '-1');
            title.focus();
        }
    }

    async function actPackage(user, button) {
        const next = isPremium(user) ? 'FREE' : 'PREMIUM';
        const yes = await confirmIt({ title: 'Change package', body: `Move ${user.name || user.email} to ${next === 'PREMIUM' ? 'Premium' : 'Free'}?`, confirm: 'Change it' });
        if (!yes) return;
        await busy(button, async () => {
            if (!(await callRpc('admin_set_package', { target_id: user.id, new_package: next }))) return;
            toast('Package changed.');
            await loadUsers();
            await loadAudit();
        });
    }

    async function actUsername(user, button) {
        const yes = await confirmIt({ title: 'Clear username', body: `Remove @${user.username}? They can choose a new one.`, confirm: 'Clear it', danger: true });
        if (!yes) return;
        await busy(button, async () => {
            if (!(await callRpc('admin_clear_username', { target_id: user.id }))) return;
            toast('Username cleared.');
            await loadUsers();
            await loadAudit();
        });
    }

    async function actPhoto(user, button) {
        const yes = await confirmIt({ title: 'Remove photo', body: `This takes down ${who(user)}’s photo and deletes the file. They can add a new one.`, confirm: 'Remove photo', danger: true });
        if (!yes) return;
        await busy(button, async () => {
            if (!(await removePhoto(user.id, user.avatar_url, false))) return;
            await loadUsers();
            await loadPhotos();
            await loadAudit();
        });
    }

    async function actDelete(user, button) {
        const yes = await confirmIt({
            title: 'Delete account',
            body: `This permanently deletes ${user.email || user.name} and everything saved with it, photos included. It cannot be undone.`,
            confirm: 'Delete for good', cancel: 'Keep it', danger: true
        });
        if (!yes) return;
        await busy(button, async () => {
            await removePhotoFiles(user.id);
            if (!(await callRpc('admin_delete_user', { target_id: user.id }))) return;
            toast('Account deleted.');
            await loadUsers();
            await loadAudit();
        });
    }

    const ACTIONS = { package: actPackage, username: actUsername, photo: actPhoto, delete: actDelete };

    // ---- ratings ------------------------------------------------------------
    function stars(n) {
        const count = Math.max(0, Math.min(5, Number(n) || 0));
        const items = [1, 2, 3, 4, 5].map((i) => `<span class="adm-star${i <= count ? ' is-on' : ''}">${icon('star')}</span>`).join('');
        return `<span class="adm-stars" role="img" aria-label="${count} of 5 stars">${items}</span>`;
    }

    function showListError(id, message) {
        const banner = $(id);
        banner.hidden = !message;
        banner.lastElementChild.textContent = message || '';
    }

    async function loadRatings() {
        const { data, error } = await db.rpc('admin_recent_ratings', { limit_count: RATINGS_LIMIT });
        if (error) {
            ratingRows = [];
            $('ratingsList').innerHTML = '';
            $('ratingsEmpty').hidden = true;
            showListError('ratingsError', error.message);
            return;
        }
        ratingRows = data || [];
        showListError('ratingsError', '');
        $('ratingsEmpty').hidden = ratingRows.length > 0;
        $('ratingsList').innerHTML = ratingRows.map((row, i) => `<li><div class="k-row adm-rating"><span class="k-row-text">
            <b class="adm-ellip">${escapeHtml(row.email || 'unknown')}</b>${stars(row.rating)}
            <span class="adm-meta">Gym ${escapeHtml(row.gym_osm_id)}, ${escapeHtml(formatWhen(row.created_at))}</span></span>
            <button class="icon-btn adm-remove" type="button" data-rating="${i}" aria-label="${escapeHtml('Remove ' + (row.email || 'this') + ' rating of gym ' + row.gym_osm_id)}">${icon('trash')}</button></div></li>`).join('');
    }

    async function removeRating(row, button) {
        const yes = await confirmIt({ title: 'Remove rating', body: 'This deletes the rating from the gym’s average.', confirm: 'Remove', danger: true });
        if (!yes) return;
        await busy(button, async () => {
            if (!(await callRpc('admin_delete_rating', { target_gym: row.gym_osm_id, target_user: row.user_id }))) return;
            toast('Rating removed.');
            await loadRatings();
            await loadAudit();
        });
    }

    // ---- audit log ----------------------------------------------------------
    async function loadAudit() {
        const { data, error } = await db
            .from('admin_audit_log')
            .select('actor_email, action, target_id, detail, created_at')
            .order('created_at', { ascending: false })
            .limit(AUDIT_LIMIT);

        if (error) {
            $('auditList').innerHTML = '';
            $('auditEmpty').hidden = true;
            showListError('auditError', error.message);
            return;
        }
        const rows = data || [];
        showListError('auditError', '');
        $('auditEmpty').hidden = rows.length > 0;
        $('auditList').innerHTML = rows.map((row) => {
            const detail = row.detail && typeof row.detail === 'object'
                ? Object.entries(row.detail).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(', ')
                : '';
            return `<li><div class="k-row adm-entry"><span class="k-row-text"><b>${escapeHtml(t(ACTION_NAMES[row.action] || row.action))}</b>
                <span class="adm-ellip">${escapeHtml(row.actor_email || 'unknown')}</span>${detail ? `<span class="adm-meta adm-clamp" title="${escapeHtml(detail)}">${escapeHtml(detail)}</span>` : ''}</span>
                <span class="k-row-end"><span>${escapeHtml(formatWhen(row.created_at))}</span></span></div></li>`;
        }).join('');
    }

    // ---- reported photos ----------------------------------------------------
    // Members report a photo from its owner's profile (photo-report.js).
    // Three reports from saved members hide it until it is kept or removed
    // here. Removing it also deletes the file: SQL cannot delete storage
    // files, so admin_remove_picture() hands back its path for the Storage API.
    function photoShown(url) {
        if (!url) return false;
        return window.BroteinAvatar ? window.BroteinAvatar.photoOk(url)
            : /^https:\/\/hpemrvjavsvvfxrnifgn\.supabase\.co\/storage\/v1\/object\/public\/avatars\//.test(url);
    }

    // Only pictures from the bucket (or the test pages' own) go in an <img>.
    function photoSrc(url) {
        return /^https:\/\//.test(url || '') || /^data:image\//.test(url || '') ? url : '';
    }

    function photoRow(row, i, blocked) {
        const on = blocked && blocked.has(row.user_id) ? 'true' : 'false';
        const count = Number(row.reports) || 0;
        const src = photoSrc(row.picture_url);
        const initial = String(row.name || row.username || '?').charAt(0);
        const pic = src
            ? `<img class="adm-pic" src="${escapeHtml(src)}" alt="" width="72" height="72" loading="lazy" referrerpolicy="no-referrer">`
            : `<span class="adm-pic" aria-hidden="true">${escapeHtml(initial)}</span>`;
        return `<li class="adm-photo"><div class="adm-photo-top">${pic}
            <span class="k-row-text"><b>${row.username ? '@' + escapeHtml(row.username) : 'No username'}</b>${row.name ? `<span>${escapeHtml(row.name)}</span>` : ''}
            <span class="adm-why">${count} ${count === 1 ? 'report' : 'reports'}${(row.reasons || []).length ? ': ' + escapeHtml(row.reasons.join(', ')) : ''}</span>
            ${row.hidden ? `<span class="k-badge adm-hidden">${icon('warning')}Hidden by reports</span>` : ''}</span></div>
            <button class="k-toggle adm-block" type="button" role="switch" aria-checked="${on}" data-photo-block="${i}" data-photo-user="${escapeHtml(row.user_id)}"><span class="k-row-text"><b>Also stop them adding photos</b></span><span class="k-switch" aria-checked="${on}" aria-hidden="true"></span></button>
            <div class="k-btn-row"><button class="k-btn" type="button" data-photo-keep="${i}">Keep</button><button class="k-btn is-danger" type="button" data-photo-remove="${i}">Remove</button></div></li>`;
    }

    // Which "Also stop them adding photos" switches are on, by account, so a redraw keeps them.
    function blockedUsers() {
        return new Set(Array.from(document.querySelectorAll('[data-photo-user][aria-checked="true"]'))
            .map((box) => box.dataset.photoUser));
    }

    async function loadPhotos() {
        const blocked = blockedUsers();
        const { data, error } = await db.rpc('admin_picture_reports');
        if (error) {
            photoRows = [];
            $('photoReports').innerHTML = '';
            $('photosEmpty').hidden = true;
            const missing = /admin_picture_reports|schema cache|PGRST202|does not exist/i.test(error.message + ' ' + (error.code || ''));
            showListError('photosError', missing
                ? 'Photo reports need the database update (supabase/profile-migration.sql).'
                : error.message);
            renderHero();
            return;
        }
        photoRows = data || [];
        showListError('photosError', '');
        $('photosEmpty').hidden = photoRows.length > 0;
        $('photoReports').innerHTML = photoRows.map((row, i) => photoRow(row, i, blocked)).join('');
        renderHero();
    }

    // Takes the photo down, then deletes its file. Returns false when the
    // database said no (the dialog already says why).
    async function removePhoto(userId, url, block) {
        const { data: path, error } = await db.rpc('admin_remove_picture', { target_id: userId, p_url: url, p_block: Boolean(block) });
        if (error) {
            say('That did not work', error.message);
            return false;
        }
        if (path) {
            const gone = await db.storage.from('avatars').remove([path]);
            if (gone && gone.error) {
                say('Photo removed', 'It is off their profile, but its file could not be deleted: ' + gone.error.message);
                return true;
            }
        }
        toast(block ? 'Photo removed. They cannot add photos now.' : 'Photo removed.');
        return true;
    }

    // Everything in someone's photo folder (deleting the account would leave
    // public files behind). Best effort: what stays can go on the Storage page.
    async function removePhotoFiles(userId) {
        try {
            const { data, error } = await db.storage.from('avatars').list(userId);
            if (error) {
                console.warn('[admin] could not list photo files', error.message);
                return;
            }
            const names = (data || []).map((file) => file.name).filter(Boolean);
            if (names.length) await db.storage.from('avatars').remove(names.map((name) => userId + '/' + name));
        } catch (error) {
            console.warn('[admin] could not delete photo files', error);
        }
    }

    async function keepPhoto(row, button) {
        const yes = await confirmIt({ title: 'Keep photo', body: `Close the reports on ${who(row)}’s photo${row.hidden ? ' and show it again' : ''}?`, confirm: 'Keep it' });
        if (!yes) return;
        await busy(button, async () => {
            const { error } = await db.rpc('admin_keep_picture', { target_id: row.user_id, p_url: row.picture_url });
            if (error) return say('That did not work', error.message);
            toast('Photo kept.');
            await loadPhotos();
            await loadAudit();
        });
    }

    async function dropPhoto(row, index, button) {
        const box = document.querySelector(`[data-photo-block="${index}"]`);
        const block = Boolean(box && box.getAttribute('aria-checked') === 'true');
        const yes = await confirmIt({ title: 'Remove photo', body: `Take down ${who(row)}’s photo and delete the file${block ? ', and stop them adding photos' : ''}?`, confirm: 'Remove photo', danger: true });
        if (!yes) return;
        await busy(button, async () => {
            if (!(await removePhoto(row.user_id, row.picture_url, block))) return;
            await loadUsers();
            await loadPhotos();
            await loadAudit();
        });
    }

    // ---- csv ----------------------------------------------------------------
    // all: every account (the hero button); otherwise what the Users tab shows.
    function exportCsv(all) {
        const rows = all === true ? visibleUsers(true) : visibleUsers();
        const head = ['name', 'username', 'email', 'package', 'is_admin', 'created_at'];
        // A leading = + - @ would run as a formula in Excel or Sheets, so it gets a ' in front.
        const escapeCell = (value) => {
            const text = String(value ?? '');
            const safe = /^[=+\-@\t\r]/.test(text) ? "'" + text : text;
            return `"${safe.replace(/"/g, '""')}"`;
        };
        const csv = [head.join(',')]
            .concat(rows.map((user) => head.map((key) => escapeCell(user[key])).join(',')))
            .join('\n');

        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `havoc-users-${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        const filtered = all !== true && rows.length < users.length;
        toast(filtered
            ? `Exported ${fmt(rows.length)} of ${fmt(users.length)} accounts (filtered).`
            : 'Exported ' + fmt(rows.length) + (rows.length === 1 ? ' account.' : ' accounts.'));
    }

    // ---- tabs (the hash keeps the tab across reloads and makes each linkable) --
    function keepTabInView(tab) {
        const track = $('consoleRail');
        const r = track.getBoundingClientRect();
        const b = tab.getBoundingClientRect();
        if (b.right > r.right) track.scrollLeft += b.right - r.right + 16;
        else if (b.left < r.left) track.scrollLeft -= r.left - b.left + 16;
    }

    function showTab(name, focus) {
        const tab = TABS.indexOf(name) === -1 ? 'overview' : name;
        const before = TABS.indexOf(view.tab);
        setView({ tab });
        document.querySelectorAll('#consoleRail [role="tab"]').forEach((button) => {
            const on = button.dataset.tab === tab;
            button.setAttribute('aria-selected', on ? 'true' : 'false');
            button.tabIndex = on ? 0 : -1;
            if (on) {
                if (focus) button.focus();
                keepTabInView(button);
            }
        });
        document.querySelectorAll('[data-panel]').forEach((panel) => { panel.hidden = panel.dataset.panel !== tab; });
        return TABS.indexOf(tab) >= before ? 'forward' : 'back';
    }

    function goTab(name, focus) {
        history.replaceState(null, '', location.pathname + location.search + '#' + name);
        const dir = showTab(name, focus);
        const nav = document.querySelector('.adm-tabs');
        if (nav.getBoundingClientRect().top < 0) nav.scrollIntoView({ block: 'start' });
        const panel = $('panel-' + view.tab);
        if (window.HM && panel) window.HM.play('screen-transitions', panel, { dir });
    }

    // Fonts and counts change label widths, so the open tab is kept in view.
    function watchTabSizes() {
        if (!('ResizeObserver' in window)) return;
        const sizes = new ResizeObserver(() => {
            const on = document.querySelector('#consoleRail [aria-selected="true"]');
            if (on) keepTabInView(on);
        });
        document.querySelectorAll('#consoleRail [role="tab"]').forEach((b) => sizes.observe(b));
    }

    // ---- wiring -------------------------------------------------------------
    function onDocClick(event) {
        const target = event.target;
        const row = target.closest('[data-user]');
        if (row) return openUser(row.dataset.user);

        const act = target.closest('[data-act]');
        if (act) {
            const user = findUser(act.dataset.id);
            lastAct = act.dataset.act;
            if (user && ACTIONS[act.dataset.act]) ACTIONS[act.dataset.act](user, act);
            return;
        }

        const rating = target.closest('[data-rating]');
        if (rating) {
            const entry = ratingRows[Number(rating.dataset.rating)];
            if (entry) removeRating(entry, rating);
            return;
        }

        const keep = target.closest('[data-photo-keep]');
        if (keep) {
            const entry = photoRows[Number(keep.dataset.photoKeep)];
            if (entry) keepPhoto(entry, keep);
            return;
        }

        const drop = target.closest('[data-photo-remove]');
        if (drop) {
            const index = Number(drop.dataset.photoRemove);
            if (photoRows[index]) dropPhoto(photoRows[index], index, drop);
        }
    }

    function onTabKeys(event) {
        const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
        if (!step) return;
        event.preventDefault();
        goTab(TABS[(TABS.indexOf(view.tab) + step + TABS.length) % TABS.length], true);
    }

    function wire() {
        $('consoleRail').addEventListener('click', (event) => {
            const button = event.target.closest('[data-tab]');
            if (button) goTab(button.dataset.tab);
        });
        $('consoleRail').addEventListener('keydown', onTabKeys);
        $('admCta').addEventListener('click', function () { goTab(this.dataset.goto || 'users'); });
        $('admExportHero').addEventListener('click', () => exportCsv(true));
        $('exportCsv').addEventListener('click', () => exportCsv(false));
        $('userSearch').addEventListener('input', function () {
            setView({ query: this.value, page: 0 });
            renderTable();
        });
        $('admFilter').addEventListener('click', (event) => {
            const chip = event.target.closest('[data-filter]');
            if (!chip) return;
            setView({ filter: chip.dataset.filter, page: 0 });
            renderTable();
        });
        $('admSort').addEventListener('change', function () {
            setView({ sort: this.value, page: 0 });
            renderTable();
        });
        $('admRange').addEventListener('click', (event) => {
            const button = event.target.closest('[data-range]');
            if (!button) return;
            setView({ days: Number(button.dataset.range) });
            renderChart();
        });
        $('admReset').addEventListener('click', resetUsers);
        $('prevPage').addEventListener('click', () => { setView({ page: Math.max(0, view.page - 1) }); renderTable(); });
        $('nextPage').addEventListener('click', () => { setView({ page: view.page + 1 }); renderTable(); });
        $('reloadRatings').addEventListener('click', () => busy($('reloadRatings'), loadRatings).then(() => toast('Ratings reloaded.')));
        $('reloadPhotos').addEventListener('click', () => busy($('reloadPhotos'), loadPhotos).then(() => toast('Reports reloaded.')));
        $('reloadLog').addEventListener('click', () => busy($('reloadLog'), loadAudit).then(() => toast('Log reloaded.')));
        $('admRetry').addEventListener('click', () => busy($('admRetry'), boot));
        document.addEventListener('click', onDocClick);
        watchTabSizes();
        watchTabsBack();
    }

    // One Back at a time: the strip's own Back shows once the tab row slides up over the top
    // bar's Back (the two would overlap); from then the top bar's Back is hidden.
    function watchTabsBack() {
        const nav = document.querySelector('.adm-tabs');
        const stripBack = nav && nav.querySelector('.adm-tabs-back');
        const barBack = document.querySelector('.k-top .adm-back');
        if (!stripBack || !barBack) return;
        let queued = false;
        const update = () => {
            queued = false;
            // The tab row, not the strip: the strip's band under the status bar is see-through.
            const row = (nav.querySelector('.adm-tabs-track') || nav).getBoundingClientRect();
            // While the console is hidden (checking, error, no access) the strip has no box.
            const up = row.height > 0 && row.top < barBack.getBoundingClientRect().bottom;
            nav.classList.toggle('is-up', up);
            barBack.classList.toggle('is-tucked', up);
        };
        const queue = () => {
            if (queued) return;
            queued = true;
            requestAnimationFrame(update);
        };
        window.addEventListener('scroll', queue, { passive: true });
        window.addEventListener('resize', queue);
        update();
    }

    function fillIcons() {
        document.querySelectorAll('[data-adm-icon]').forEach((slot) => {
            const svg = icon(slot.dataset.admIcon);
            if (svg) slot.outerHTML = svg;
        });
    }

    // ---- loading ------------------------------------------------------------
    // Returns true when the accounts loaded; otherwise the error state shows.
    async function loadUsers() {
        const { data, error } = await db
            .from('profiles')
            .select('id, name, username, email, package, premium_expires_at, is_admin, created_at, avatar_url')
            .order('created_at', { ascending: false });

        if (error) {
            // After a write the console stays; only the first load swaps to the error state.
            if (document.body.dataset.admState === 'console') say('Could not load users', error.message);
            else failLoad(error.message);
            return false;
        }
        users = data || [];
        renderHero();
        renderStats();
        renderChart();
        renderTable();
        refreshOpenUser();
        return true;
    }

    async function loadConsole() {
        if (!(await loadUsers())) return;
        showState('console');
        if (UI) UI.paintScenes($('adminBody'));
        showTab(location.hash.slice(1));
        await loadRatings();
        await loadPhotos();
        await loadAudit();
    }

    async function start() {
        if (!db) return failLoad('', 'Could not connect to the server. Check your connection and try again.');

        const { data: { session } } = await db.auth.getSession();
        if (!session) return deny('Log in with an admin account to view this page.', 'signed-out');
        me = session.user;

        // Checked on the server, so it cannot be faked from the browser.
        const { data: isAdmin, error } = await db.rpc('is_admin');
        if (error || isAdmin !== true) return deny('This account does not have admin access.', 'denied');

        await loadConsole();
    }

    // Checks the session and admin access every time (also on Try again).
    function boot() {
        return start().catch((error) => {
            console.error('[admin] could not start', error);
            failLoad(error && error.message ? error.message : 'the server did not answer.');
        });
    }

    fillIcons();
    wire();
    showState('wait');
    boot();
})();
