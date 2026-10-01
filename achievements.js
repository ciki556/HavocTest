// The full achievement list, yours or someone else's. The profile only shows
// the three most recent and links here for the rest.
(function () {
    const db = window.broteinSupabase;
    const $ = (id) => document.getElementById(id);

    // The handle in the address bar, if there is one.
    const wanted = (new URLSearchParams(location.search).get('u') || '')
        .trim().replace(/^@/, '');

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function catalogue(name) {
        return (window.BroteinXP && window.BroteinXP[name]) || [];
    }

    function show(which) {
        ['guestCard', 'missingCard', 'listCard'].forEach((id) => {
            $(id).style.display = id === which ? '' : 'none';
        });
    }

    function whenLabel(date) {
        if (!date) return '';
        return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    }

    function earnedCard(item) {
        return `<div class="ach is-earned">
            <span class="ach-icon">${item.icon}</span>
            <b>${escapeHtml(item.title)}</b>
            <span class="ach-note">${escapeHtml(item.note)}</span>
            <span class="ach-xp">+${item.xp} XP</span>
            ${item.at ? `<span class="ach-when">${escapeHtml(whenLabel(item.at))}</span>` : ''}
        </div>`;
    }

    // The locked card shows the achievement's own mark, dimmed, with a small
    // padlock in the corner. Drawn, not an emoji, so it matches the rest.
    const LOCK = '<i class="lock" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></i>';

    function lockedCard(item) {
        return `<div class="ach is-locked">
            <span class="ach-icon">${item.icon}${LOCK}</span>
            <b>${escapeHtml(item.title)}</b>
            <span class="ach-note">${escapeHtml(item.note)}</span>
            <span class="ach-xp">+${item.xp} XP</span>
        </div>`;
    }

    function repeatCard(item) {
        return `<div class="ach is-repeat">
            <span class="ach-icon">${item.icon}</span>
            <b>${escapeHtml(item.title)}</b>
            <span class="ach-note">${escapeHtml(item.note)} &middot; ${escapeHtml(item.every)}</span>
            <span class="ach-xp">+${item.xp} XP</span>
        </div>`;
    }

    // `person` is null when it is your own list.
    function render(achievements, person) {
        const all = catalogue('ACHIEVEMENTS');
        const earned = window.BroteinXP.earnedList(achievements);
        const earnedKeys = new Set(earned.map((item) => item.key));
        const locked = all.filter((item) => !earnedKeys.has(item.key));

        if (person) {
            const shown = person.name || '@' + person.username;
            document.title = `Brotein | ${shown}'s achievements`;
            $('pageTitle').textContent = 'Achievements';
            $('whose').textContent = person.name
                ? person.name + ' · @' + person.username
                : '@' + person.username;
            $('backLink').setAttribute('href', `profile.html?u=${encodeURIComponent(person.username)}`);
            $('backLink').textContent = 'Back to their profile';
        } else {
            $('pageTitle').textContent = 'Your achievements';
            $('whose').textContent = '';
            $('backLink').setAttribute('href', 'dashboard.html');
            $('backLink').textContent = 'Back to profile';
        }

        const xpEarned = earned.reduce((total, item) => total + item.xp, 0);
        const xpTotal = all.reduce((total, item) => total + item.xp, 0);
        const percent = all.length ? Math.round((earned.length / all.length) * 100) : 0;

        $('tallyCount').textContent = `${earned.length} of ${all.length}`;
        $('tallyXp').textContent = `${xpEarned} of ${xpTotal} XP from achievements`;
        $('tallyFill').style.width = percent + '%';
        $('tallyTrack').setAttribute('aria-valuenow', String(percent));

        $('earnedGrid').innerHTML = earned.map(earnedCard).join('');
        $('earnedGrid').style.display = earned.length ? '' : 'none';
        $('earnedNote').style.display = earned.length ? 'none' : '';
        $('earnedNote').textContent = person
            ? 'Nothing earned yet.'
            : 'Nothing yet. They unlock as you train.';

        $('lockedGrid').innerHTML = locked.map(lockedCard).join('');
        $('lockedHeading').style.display = locked.length ? '' : 'none';
        $('lockedGrid').style.display = locked.length ? '' : 'none';

        $('repeatGrid').innerHTML = catalogue('REPEATABLE').map(repeatCard).join('');

        show('listCard');
    }

    // The rail and top bar, as on the other profile-site pages.
    function initials(name) {
        const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
        return parts.length ? (parts[0][0] + (parts[1] ? parts[1][0] : '')).toUpperCase() : '–';
    }

    async function renderRail(session) {
        const { data: me } = await db.from('profiles').select('name, avatar_url, is_admin, package').eq('id', session.user.id).maybeSingle();
        if (!me) return;
        $('topAvatar').innerHTML = me.avatar_url
            ? `<img src="${escapeHtml(me.avatar_url)}" alt="" />`
            : escapeHtml(initials(me.name || session.user.user_metadata?.name));
        if (me.is_admin) $('adminLink').style.display = '';
        if (String(me.package || 'FREE').toUpperCase() !== 'PREMIUM') document.getElementById('upgradeLink').style.display = '';
    }

    $('logoutBtn').addEventListener('click', function () {
        localStorage.removeItem('brotein_current_user');
        const done = db ? db.auth.signOut() : Promise.resolve();
        done.finally(() => { window.location.href = 'index.html'; });
    });

    async function start() {
        if (!db) return show('guestCard');

        const { data: { session } } = await db.auth.getSession();
        if (!session) return show('guestCard');
        renderRail(session);

        if (wanted) {
            const { data, error } = await db.rpc('public_profile', { p_username: wanted });

            if (error) {
                show('missingCard');
                $('missingNote').textContent = 'Could not load that profile: ' + error.message;
                return;
            }
            if (!data) {
                show('missingCard');
                $('missingNote').textContent = `Nobody goes by @${wanted}.`;
                return;
            }

            // Your own handle in the address bar is just your own list.
            return data.is_self
                ? render(data.achievements, null)
                : render(data.achievements, data);
        }

        const { data, error } = await db.from('profiles')
            .select('achievements').eq('id', session.user.id).maybeSingle();

        if (error || !data) return show('guestCard');
        render(data.achievements, null);
    }

    start();
})();
