// Admin console. Everything here is gated twice: the page only renders for an
// admin, and every write goes through a security definer function that checks
// is_admin() again on the server, so nothing depends on the browser being honest.
(function () {
    const db = window.broteinSupabase;
    // The violet look writes dates as DD/MM and no dashes in the copy.
    const VIOLET = document.documentElement.dataset.look === 'violet';

    const PAGE_SIZE = 25;
    // What one Premium account is worth per month. Change this if the price does.
    const PREMIUM_PRICE = 7.99;

    let users = [];
    let me = null;
    let sort = { key: 'created_at', dir: 'desc' };
    let filter = 'all';
    let query = '';
    let page = 0;
    let chartDays = 30;

    const $ = (id) => document.getElementById(id);

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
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
        if (VIOLET) return dayMonth(date, true);
        return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    }

    function formatWhen(value) {
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return '';
        if (VIOLET) return dayMonth(date) + ', ' + String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
        return date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    }

    function deny(message) {
        $('adminIntro').textContent = 'You need an admin account to open this page.';
        $('deniedMessage').textContent = message;
        $('deniedPanel').style.display = '';
        $('adminBody').style.display = 'none';
    }

    // ---- dialog -----------------------------------------------------------
    // Replaces confirm()/alert(), which looked out of place against the rest.
    function closeSheet() {
        $('sheet').classList.remove('is-open');
    }

    function openSheet(title, bodyHtml, actions) {
        $('sheetTitle').textContent = title;
        $('sheetBody').innerHTML = bodyHtml;
        const holder = $('sheetActions');
        holder.innerHTML = '';
        (actions || []).forEach((action) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'mini-btn' + (action.danger ? ' danger' : '');
            button.textContent = action.label;
            button.addEventListener('click', async function () {
                if (action.run) {
                    button.disabled = true;
                    try {
                        await action.run();
                    } finally {
                        button.disabled = false;
                    }
                }
                if (action.keepOpen !== true) closeSheet();
            });
            holder.appendChild(button);
        });
        $('sheet').classList.add('is-open');
    }

    $('sheet').addEventListener('click', function (event) {
        if (event.target === this) closeSheet();
    });
    document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') closeSheet();
    });

    function say(title, message) {
        openSheet(title, `<p>${escapeHtml(message)}</p>`, [{ label: 'Close' }]);
    }

    async function callRpc(name, args, successTitle) {
        const { error } = await db.rpc(name, args);
        if (error) {
            say('That did not work', error.message);
            return false;
        }
        if (successTitle) say('Done', successTitle);
        return true;
    }

    // ---- stats and chart --------------------------------------------------
    function daysAgo(n) {
        const date = new Date();
        date.setHours(0, 0, 0, 0);
        date.setDate(date.getDate() - n);
        return date;
    }

    function renderStats() {
        const premium = users.filter((u) => window.BroteinPremium.isActive(u)).length;
        const week = daysAgo(7);
        const month = daysAgo(30);
        $('statTotal').textContent = users.length;
        $('statPremium').textContent = premium;
        $('statConversion').textContent = users.length ? Math.round((premium / users.length) * 100) + '%' : '0%';
        $('statWeek').textContent = users.filter((u) => new Date(u.created_at) >= week).length;
        $('statMonth').textContent = users.filter((u) => new Date(u.created_at) >= month).length;
        // Premium accounts times the price. There is no payment data in the
        // database, so this is an estimate, not billed revenue.
        $('statRevenue').textContent = (premium * PREMIUM_PRICE).toLocaleString(undefined, {
            style: 'currency', currency: 'USD', maximumFractionDigits: 2
        });
    }

    function renderChart() {
        const svg = $('signupChart');
        const start = daysAgo(chartDays - 1);
        const buckets = new Array(chartDays).fill(0);

        users.forEach((user) => {
            const date = new Date(user.created_at);
            if (Number.isNaN(date.getTime()) || date < start) return;
            const index = Math.floor((date - start) / 86400000);
            if (index >= 0 && index < chartDays) buckets[index] += 1;
        });

        const peak = Math.max(1, ...buckets);
        const width = 1000;
        const height = 150;
        const gap = chartDays > 120 ? 0 : 1.5;
        const barWidth = width / chartDays;

        const bars = buckets.map((count, i) => {
            const h = (count / peak) * (height - 14);
            const x = (i * barWidth).toFixed(2);
            const w = Math.max(0.6, barWidth - gap).toFixed(2);
            const y = (height - h).toFixed(2);
            const day = new Date(start.getTime() + i * 86400000);
            return `<rect x="${x}" y="${y}" width="${w}" height="${h.toFixed(2)}"><title>${VIOLET ? dayMonth(day, true) : day.toDateString()}: ${count}</title></rect>`;
        }).join('');

        svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
        svg.innerHTML = bars + `<line class="base" x1="0" y1="${height}" x2="${width}" y2="${height}" />`;
        $('chartFrom').textContent = VIOLET ? dayMonth(start) : start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
        $('chartTo').textContent = `today · peak ${peak} in a day`;
    }

    // ---- table ------------------------------------------------------------
    function visibleUsers() {
        const needle = query.trim().toLowerCase();
        let list = users.filter((user) => {
            if (filter === 'admin' && !user.is_admin) return false;
            if (filter === 'PREMIUM' && !window.BroteinPremium.isActive(user)) return false;
            if (filter === 'FREE' && window.BroteinPremium.isActive(user)) return false;
            if (!needle) return true;
            return [user.name, user.username, user.email]
                .some((field) => String(field || '').toLowerCase().includes(needle));
        });

        const dir = sort.dir === 'asc' ? 1 : -1;
        list = list.slice().sort((a, b) => {
            let x = a[sort.key];
            let y = b[sort.key];
            if (sort.key === 'created_at') {
                x = new Date(x).getTime() || 0;
                y = new Date(y).getTime() || 0;
            } else {
                x = String(x || '').toLowerCase();
                y = String(y || '').toLowerCase();
            }
            if (x < y) return -1 * dir;
            if (x > y) return 1 * dir;
            return 0;
        });

        return list;
    }

    function renderTable() {
        const list = visibleUsers();
        const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
        page = Math.min(page, pages - 1);
        const slice = list.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);

        $('usersBody').innerHTML = slice.map((user) => {
            const isPremium = window.BroteinPremium.isActive(user);
            const self = user.id === (me && me.id);
            return `<tr>
                <td>
                    <span class="cell-name">${escapeHtml(user.name || 'Unknown')}</span>
                    ${user.username ? `<span class="cell-sub">@${escapeHtml(user.username)}</span>` : ''}
                </td>
                <td>${escapeHtml(user.email || 'No email')}</td>
                <td>
                    <span class="tag-pill ${isPremium ? 'premium' : ''}">${isPremium ? 'Premium' : 'Free'}</span>
                    ${user.is_admin ? '<span class="tag-pill admin">Admin</span>' : ''}
                </td>
                <td>${formatDate(user.created_at)}</td>
                <td>
                    <div class="row-actions">
                        <button type="button" class="mini-btn" data-act="view" data-id="${user.id}">View</button>
                        <button type="button" class="mini-btn" data-act="package" data-id="${user.id}">${isPremium ? 'Make free' : 'Make premium'}</button>
                        ${user.username ? `<button type="button" class="mini-btn" data-act="username" data-id="${user.id}">Clear name</button>` : ''}
                        ${self ? '' : `<button type="button" class="mini-btn danger" data-act="delete" data-id="${user.id}">Delete</button>`}
                    </div>
                </td>
            </tr>`;
        }).join('');

        $('usersEmpty').style.display = list.length ? 'none' : '';
        $('pagerLabel').textContent = list.length
            ? `${page * PAGE_SIZE + 1}${VIOLET ? ' to ' : '–'}${Math.min(list.length, (page + 1) * PAGE_SIZE)} of ${list.length}`
            : '';
        $('prevPage').disabled = page === 0;
        $('nextPage').disabled = page >= pages - 1;

        document.querySelectorAll('th[data-sort]').forEach((th) => {
            const on = th.dataset.sort === sort.key;
            th.classList.toggle('is-sorted', on);
            th.querySelector('.arrow').textContent = sort.dir === 'asc' ? '↑' : '↓';
        });
    }

    function findUser(id) {
        return users.find((user) => user.id === id);
    }

    // ---- row actions ------------------------------------------------------
    async function showDetail(user) {
        // A photo in the shape set_my_avatar() makes can be taken down from here.
        const actions = [{ label: 'Close' }];
        if (photoShown(user.avatar_url)) {
            actions.unshift({ label: 'Remove photo', danger: true, keepOpen: true, run: () => confirmRemovePhoto(user) });
        }
        openSheet(user.name || 'User', '<p>Loading…</p>', actions);
        const { data, error } = await db.rpc('admin_user_detail', { target_id: user.id });
        if (error) {
            $('sheetBody').innerHTML = `<p>${escapeHtml(error.message)}</p>`;
            return;
        }
        const p = data.profile || {};
        const row = (k, v) => `<div><span class="k">${k}</span><span>${escapeHtml(v)}</span></div>`;
        $('sheetBody').innerHTML = `<div class="detail-rows">
            ${row('Email', p.email || 'No email')}
            ${row('Username', p.username ? '@' + p.username : 'None')}
            ${row('Package', p.package || 'FREE')}
            ${row('Admin', p.is_admin ? 'yes' : 'no')}
            ${row('Joined', formatDate(p.created_at))}
            ${row('Body stats', [p.weight && p.weight + (p.weight_unit || 'kg'), p.height && p.height + 'cm', p.age && p.age + 'y', p.gender].filter(Boolean).join(' · ') || (VIOLET ? 'None' : '—'))}
            ${row('Workout plan', data.has_workout_plan ? 'yes' : 'no')}
            ${row('Food plan', data.has_food_plan ? 'yes' : 'no')}
            ${row('Workouts logged', data.workouts_logged)}
            ${row('Last logged', formatDate(data.last_logged))}
            ${row('Saved gyms', data.favorite_gyms)}
            ${row('Ratings given', data.ratings_given)}
        </div>`;
    }

    function confirmThen(title, message, label, run) {
        openSheet(title, `<p>${escapeHtml(message)}</p>`, [
            { label: 'Cancel' },
            { label, danger: true, run }
        ]);
    }

    document.addEventListener('click', async function (event) {
        const button = event.target.closest('[data-act]');
        if (!button) return;
        const user = findUser(button.dataset.id);
        if (!user) return;
        const isPremium = window.BroteinPremium.isActive(user);

        if (button.dataset.act === 'view') return showDetail(user);

        if (button.dataset.act === 'package') {
            const next = isPremium ? 'FREE' : 'PREMIUM';
            return confirmThen(
                'Change package',
                `Move ${user.name || user.email} to ${next}?`,
                'Change it',
                async () => {
                    if (await callRpc('admin_set_package', { target_id: user.id, new_package: next })) await loadUsers();
                }
            );
        }

        if (button.dataset.act === 'username') {
            return confirmThen(
                'Clear username',
                `Remove @${user.username}? They can choose a new one.`,
                'Clear it',
                async () => {
                    if (await callRpc('admin_clear_username', { target_id: user.id })) await loadUsers();
                }
            );
        }

        if (button.dataset.act === 'delete') {
            return confirmThen(
                'Delete account',
                `This permanently deletes ${user.email || user.name} and everything saved with it. It cannot be undone.`,
                'Delete for good',
                async () => {
                    await removePhotoFiles(user.id);
                    if (await callRpc('admin_delete_user', { target_id: user.id })) await loadUsers();
                }
            );
        }
    });

    // ---- ratings and audit log -------------------------------------------
    async function loadRatings() {
        const { data, error } = await db.rpc('admin_recent_ratings', { limit_count: 25 });
        const list = $('ratingsList');
        if (error) {
            list.innerHTML = `<li>${escapeHtml(error.message)}</li>`;
            return;
        }
        $('ratingsEmpty').style.display = (data || []).length ? 'none' : '';
        list.innerHTML = (data || []).map((row) => `<li>
            <span>${'★'.repeat(row.rating)}${'☆'.repeat(5 - row.rating)} &middot; ${escapeHtml(row.email || 'unknown')} &middot; <span class="when">${escapeHtml(row.gym_osm_id)}</span></span>
            <span class="row-actions">
                <span class="when">${formatWhen(row.created_at)}</span>
                <button type="button" class="mini-btn danger" data-rating="${escapeHtml(row.gym_osm_id)}" data-user="${row.user_id}">Remove</button>
            </span>
        </li>`).join('');
    }

    document.addEventListener('click', function (event) {
        const button = event.target.closest('[data-rating]');
        if (!button) return;
        confirmThen('Remove rating', 'This deletes the rating from the gym’s average.', 'Remove', async () => {
            if (await callRpc('admin_delete_rating', { target_gym: button.dataset.rating, target_user: button.dataset.user })) {
                await loadRatings();
                await loadAudit();
            }
        });
    });

    async function loadAudit() {
        const { data, error } = await db
            .from('admin_audit_log')
            .select('actor_email, action, target_id, detail, created_at')
            .order('created_at', { ascending: false })
            .limit(30);

        const list = $('auditList');
        if (error) {
            list.innerHTML = `<li>${escapeHtml(error.message)}</li>`;
            return;
        }
        $('auditEmpty').style.display = (data || []).length ? 'none' : '';
        list.innerHTML = (data || []).map((row) => {
            const detail = row.detail ? Object.entries(row.detail).map(([k, v]) => `${k}: ${v}`).join(', ') : '';
            return `<li>
                <span><strong>${escapeHtml(row.action)}</strong> &middot; ${escapeHtml(row.actor_email || 'unknown')}${detail ? ' &middot; ' + escapeHtml(detail) : ''}</span>
                <span class="when">${formatWhen(row.created_at)}</span>
            </li>`;
        }).join('');
    }

    // ---- reported photos -------------------------------------------------
    // Members report a photo from its owner's profile (photo-report.js).
    // Three reports from saved members hide it until it is kept or removed
    // here. Removing it also deletes the file: SQL cannot delete storage
    // files, so admin_remove_picture() hands back its path for the Storage API.
    let photoRows = [];

    function photoShown(url) {
        if (!url) return false;
        return window.BroteinAvatar ? window.BroteinAvatar.photoOk(url)
            : /^https:\/\/hpemrvjavsvvfxrnifgn\.supabase\.co\/storage\/v1\/object\/public\/avatars\//.test(url);
    }

    // Only pictures from the bucket (or the test pages' own) go in an <img>.
    function photoSrc(url) {
        return /^https:\/\//.test(url || '') || /^data:image\//.test(url || '') ? url : '';
    }

    async function loadPhotos() {
        const list = $('photoReports');
        const { data, error } = await db.rpc('admin_picture_reports');
        if (error) {
            photoRows = [];
            $('railPhotos').textContent = '';
            $('photosEmpty').style.display = 'none';
            const missing = /admin_picture_reports|schema cache|PGRST202|does not exist/i.test(error.message + ' ' + (error.code || ''));
            list.innerHTML = `<li class="pic-admin-note">${escapeHtml(missing
                ? 'Photo reports need the database update (supabase/profile-migration.sql).'
                : error.message)}</li>`;
            return;
        }
        photoRows = data || [];
        $('railPhotos').textContent = photoRows.length ? String(photoRows.length) : '';
        $('photosEmpty').style.display = photoRows.length ? 'none' : '';
        list.innerHTML = photoRows.map((row, i) => {
            const count = Number(row.reports) || 0;
            const src = photoSrc(row.picture_url);
            return `<li class="pic-admin-row">
                ${src ? `<img class="pic-admin-photo" src="${escapeHtml(src)}" alt="" width="72" height="72" loading="lazy" referrerpolicy="no-referrer">` : '<span class="pic-admin-photo"></span>'}
                <div class="pic-admin-who">
                    <b>${row.username ? '@' + escapeHtml(row.username) : 'No username'}</b>
                    ${row.name ? `<span>${escapeHtml(row.name)}</span>` : ''}
                    <span class="pic-admin-why">${count} ${count === 1 ? 'report' : 'reports'} &middot; ${escapeHtml((row.reasons || []).join(', '))}</span>
                    ${row.hidden ? '<span class="tag-pill pic-admin-hidden">Hidden by reports</span>' : ''}
                </div>
                <div class="pic-admin-acts">
                    <label class="pic-admin-block"><input type="checkbox" data-photo-block="${i}"> Also stop them adding photos</label>
                    <div class="row-actions">
                        <button type="button" class="mini-btn" data-photo-keep="${i}">Keep</button>
                        <button type="button" class="mini-btn danger" data-photo-remove="${i}">Remove</button>
                    </div>
                </div>
            </li>`;
        }).join('');
    }

    // Takes the photo down, then deletes its file. Returns false when the
    // database said no (the sheet already says why).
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
        say('Done', 'Photo removed.');
        return true;
    }

    // Everything in someone's photo folder (deleting the account would leave
    // public files behind). Best effort.
    async function removePhotoFiles(userId) {
        try {
            const { data } = await db.storage.from('avatars').list(userId);
            const names = (data || []).map((file) => file.name).filter(Boolean);
            if (names.length) await db.storage.from('avatars').remove(names.map((name) => userId + '/' + name));
        } catch (error) {
            // The files stay; they can go on the Storage page.
        }
    }

    // Like confirmThen, but the sheet stays for the answer that follows.
    function confirmPhoto(title, message, label, run, danger = true) {
        openSheet(title, `<p>${escapeHtml(message)}</p>`, [
            { label: 'Cancel' },
            { label, danger, keepOpen: true, run }
        ]);
    }

    function confirmRemovePhoto(user) {
        confirmPhoto('Remove photo', `This takes down ${user.username ? '@' + user.username : user.name || 'this member'}’s photo and deletes the file. They can add a new one.`, 'Remove photo', async () => {
            if (await removePhoto(user.id, user.avatar_url, false)) {
                await loadUsers();
                await loadPhotos();
                await loadAudit();
            }
        });
    }

    document.addEventListener('click', async function (event) {
        const keep = event.target.closest('[data-photo-keep]');
        const drop = event.target.closest('[data-photo-remove]');
        if (!keep && !drop) return;
        const row = photoRows[Number((keep || drop).dataset.photoKeep ?? (keep || drop).dataset.photoRemove)];
        if (!row) return;
        const who = row.username ? '@' + row.username : row.name || 'this member';
        if (keep) {
            return confirmPhoto('Keep photo', `Close the reports on ${who}’s photo${row.hidden ? ' and show it again' : ''}?`, 'Keep it', async () => {
                const { error } = await db.rpc('admin_keep_picture', { target_id: row.user_id, p_url: row.picture_url });
                if (error) return say('That did not work', error.message);
                say('Done', 'Photo kept.');
                await loadPhotos();
                await loadAudit();
            }, false);
        }
        const box = document.querySelector(`[data-photo-block="${photoRows.indexOf(row)}"]`);
        const block = Boolean(box && box.checked);
        confirmPhoto('Remove photo', `Take down ${who}’s photo and delete the file${block ? ', and stop them adding photos' : ''}?`, 'Remove photo', async () => {
            if (await removePhoto(row.user_id, row.picture_url, block)) {
                await loadPhotos();
                await loadAudit();
            }
        });
    });

    // ---- csv --------------------------------------------------------------
    function exportCsv() {
        const rows = visibleUsers();
        const head = ['name', 'username', 'email', 'package', 'is_admin', 'created_at'];
        const escapeCell = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
        const csv = [head.join(',')]
            .concat(rows.map((user) => head.map((key) => escapeCell(user[key])).join(',')))
            .join('\n');

        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `brotein-users-${new Date().toISOString().slice(0, 10)}.csv`;
        link.click();
        URL.revokeObjectURL(url);
    }

    // ---- wiring -----------------------------------------------------------
    $('userSearch').addEventListener('input', function () {
        query = this.value;
        page = 0;
        renderTable();
    });

    document.querySelectorAll('[data-filter]').forEach((chip) => {
        chip.addEventListener('click', function () {
            document.querySelectorAll('[data-filter]').forEach((c) => c.classList.toggle('is-on', c === this));
            filter = this.dataset.filter;
            page = 0;
            renderTable();
        });
    });

    document.querySelectorAll('[data-range]').forEach((chip) => {
        chip.addEventListener('click', function () {
            document.querySelectorAll('[data-range]').forEach((c) => c.classList.toggle('is-on', c === this));
            chartDays = Number(this.dataset.range);
            renderChart();
        });
    });

    document.querySelectorAll('th[data-sort]').forEach((th) => {
        th.addEventListener('click', function () {
            const key = this.dataset.sort;
            sort = { key, dir: sort.key === key && sort.dir === 'desc' ? 'asc' : 'desc' };
            renderTable();
        });
    });

    $('prevPage').addEventListener('click', () => { page = Math.max(0, page - 1); renderTable(); });
    $('nextPage').addEventListener('click', () => { page += 1; renderTable(); });
    $('exportCsv').addEventListener('click', exportCsv);
    $('reloadRatings').addEventListener('click', loadRatings);
    $('reloadLog').addEventListener('click', loadAudit);
    $('reloadPhotos').addEventListener('click', loadPhotos);

    async function loadUsers() {
        const { data, error } = await db
            .from('profiles')
            .select('id, name, username, email, package, premium_expires_at, is_admin, created_at, avatar_url')
            .order('created_at', { ascending: false });

        if (error) {
            deny('Could not load users: ' + error.message);
            return;
        }
        users = data || [];
        renderStats();
        renderChart();
        renderTable();
    }

    async function start() {
        if (!db) return deny('Could not connect to the server.');

        const { data: { session } } = await db.auth.getSession();
        if (!session) return deny('Log in with an admin account to view this page.');
        me = session.user;

        // Checked on the server, so it cannot be faked from the browser.
        const { data: isAdmin, error } = await db.rpc('is_admin');
        if (error || isAdmin !== true) return deny('This account does not have admin access.');

        $('deniedPanel').style.display = 'none';
        $('adminBody').style.display = '';
        $('adminIntro').textContent = 'Accounts, packages, content and the trail of what has been changed.';

        await loadUsers();
        await loadRatings();
        await loadPhotos();
        await loadAudit();
    }

    start();
})();
