// The rail on every member page: log out, the admin link, Go Premium for
// FREE accounts, friend-request and unread-message badges, and your face in
// the top bar where the page has one. One script, so every page's rail does
// exactly the same thing.
(function () {
    const db = window.broteinSupabase;
    const $ = (id) => document.getElementById(id);

    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    }

    function initials(name) {
        const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
        return parts.length ? (parts[0][0] + (parts[1] ? parts[1][0] : '')).toUpperCase() : '?';
    }

    function normalizedUsername(value) {
        return String(value || '').trim().toLowerCase();
    }

    function setBadge(link, count) {
        if (!link) return;
        let badge = link.querySelector('.badge');
        if (count > 0) {
            if (!badge) {
                badge = document.createElement('span');
                badge.className = 'badge';
                link.appendChild(badge);
            }
            badge.textContent = String(count);
        } else if (badge) {
            badge.remove();
        }
    }

    function startPresenceHeartbeat() {
        async function heartbeat() {
            if (!db || document.hidden) return;
            try {
                const { error } = await db.rpc('heartbeat_presence');
                if (error) console.warn('Could not update online presence:', error.message);
            } catch (error) {
                console.error('Could not update online presence:', error);
            }
        }

        heartbeat();
        setInterval(heartbeat, 30000);
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) heartbeat();
        });
    }

    const logout = $('logoutBtn');
    if (logout) {
        function signOut() {
            localStorage.removeItem('brotein_current_user');
            const done = db ? db.auth.signOut() : Promise.resolve();
            done.finally(() => { window.location.href = 'index.html'; });
        }

        logout.addEventListener('click', function () {
            let sheet = $('logoutConfirm');
            if (!sheet) {
                sheet = document.createElement('div');
                sheet.id = 'logoutConfirm';
                sheet.className = 'sheet';
                sheet.setAttribute('role', 'dialog');
                sheet.setAttribute('aria-modal', 'true');
                sheet.setAttribute('aria-labelledby', 'logoutConfirmTitle');
                sheet.innerHTML = `<div class="sheet-card">
                    <h3 id="logoutConfirmTitle">Are you sure you want to log-out?</h3>
                    <div class="sheet-actions">
                        <button type="button" class="btn quiet sm" data-action="cancel">Cancel</button>
                        <button type="button" class="btn danger sm" data-action="logout">Log out</button>
                    </div>
                </div>`;
                document.body.appendChild(sheet);
                sheet.addEventListener('click', (event) => {
                    if (event.target === sheet || event.target.closest('[data-action="cancel"]')) {
                        sheet.classList.remove('is-open');
                        logout.focus();
                    } else if (event.target.closest('[data-action="logout"]')) {
                        signOut();
                    }
                });
                sheet._escapeHandler = (event) => {
                    if (event.key === 'Escape' && sheet.classList.contains('is-open')) {
                        sheet.classList.remove('is-open');
                        logout.focus();
                    }
                };
                document.addEventListener('keydown', sheet._escapeHandler);
            }
            sheet.classList.add('is-open');
            sheet.querySelector('[data-action="cancel"]').focus();
        });
    }

    // Marks the link to the page we are on.
    const here = location.pathname.split('/').pop() || 'index.html';
    document.querySelectorAll('.rail a[href]:not(.logo)').forEach((a) => {
        if ((a.getAttribute('href') || '').split('#')[0].split('?')[0] === here) {
            a.classList.add('on');
            a.setAttribute('aria-current', 'page');
        }
    });
    if (here === 'dashboard.html') {
        document.querySelectorAll('.rail').forEach((rail) => rail.classList.add('profile-menu-open'));
    }

    const main = document.querySelector('main');
    if (main) {
        const copyright = document.createElement('small');
        copyright.className = 'sub';
        copyright.textContent = '© 2026 Brotein. All rights reserved.';
        copyright.style.cssText = 'display:block;margin-top:28px;padding-top:14px;border-top:1px solid var(--line)';
        main.appendChild(copyright);
    }

    async function decorate() {
        if (!db) return;
        const { data: { session } } = await db.auth.getSession();
        if (!session) return;
        startPresenceHeartbeat();
        const hasRequestPanel = Boolean($('requestsCard'));
        const [me, requests, messageThreads] = await Promise.all([
            db.from('profiles').select('name, username, is_admin, package').eq('id', session.user.id).maybeSingle(),
            hasRequestPanel ? Promise.resolve({ data: null, error: null }) : db.rpc('my_friend_requests'),
            db.rpc('my_friends')
        ]);
        if (me.error) console.warn('Could not load the navigation profile:', me.error.message);
        if (requests.error) console.warn('Could not load friend-request notifications:', requests.error.message);
        if (messageThreads.error) console.warn('Could not load message notifications:', messageThreads.error.message);
        const profile = me.data || {};
        if (profile.is_admin && $('adminLink')) $('adminLink').hidden = false;
        if (String(profile.package || 'FREE').toUpperCase() !== 'PREMIUM' && $('upgradeLink')) $('upgradeLink').hidden = false;

        const unreadMessages = messageThreads.error ? 0 : (messageThreads.data || []).reduce(
            (total, friend) => total + Math.max(0, Number(friend.unread) || 0), 0
        );
        if (!hasRequestPanel) {
            const friendsLink = document.querySelector('.rail a[href="friends.html"]');
            if (requests.error || messageThreads.error) {
                setBadge(friendsLink, 0);
            } else {
                const acceptedFriendUsernames = new Set((messageThreads.data || []).map(
                    (friend) => normalizedUsername(friend.username)
                ));
                const incoming = (requests.data || []).filter((request) => {
                    const username = normalizedUsername(request.username);
                    return request.direction === 'incoming' && username &&
                        !acceptedFriendUsernames.has(username);
                }).length;
                setBadge(friendsLink, incoming);
            }
        }
        setBadge($('messagesLink'), unreadMessages);

        const face = $('topAvatar');
        if (face) {
            // avatars.js draws the face in; the initials are the fallback.
            face.textContent = initials(profile.name || session.user.user_metadata?.name);
            face.dataset.avatar = profile.username || session.user.id;
        }
    }

    decorate().catch((error) => console.error('Could not update navigation notifications:', error));
})();
