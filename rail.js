// The rail on every member page: log out, the admin link, Go Premium for
// FREE accounts, friend-request and unread-message badges, and your face in
// the top bar where the page has one. On phones the rail is hidden and the
// five links marked data-tab become a bar along the bottom, built here from
// the rail itself so there is one list of pages. One script, so every page's
// navigation does exactly the same thing.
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

    // The phone bar: Home, Tools, Today in the middle, Chats, Profile. It is in
    // the page markup (stamped with the rail) so the page transitions can hold
    // it still; it is only built here on a page that lacks it. Tools opens a
    // menu of every rail link marked data-tool.
    const rail = document.querySelector('.rail');
    const here = location.pathname.split('/').pop() || 'index.html';
    const pageOf = (href) => String(href || '').split('#')[0].split('?')[0];
    // Only a link's own words: a badge may already be sitting in it.
    const labelOf = (link) => Array.from(link.childNodes)
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent).join('').trim();
    const tools = rail ? Array.from(rail.querySelectorAll('a[data-tool]')) : [];
    let bar = document.querySelector('.tabbar');
    if (rail && !bar) {
        bar = document.createElement('nav');
        bar.className = 'tabbar';
        bar.setAttribute('aria-label', 'Menu');
        ['home', 'tools', 'today', 'chats', 'profile'].forEach((key) => {
            if (key === 'tools') {
                if (!tools.length) return;
                const button = document.createElement('button');
                button.type = 'button';
                button.dataset.tab = 'tools';
                button.setAttribute('aria-haspopup', 'dialog');
                button.setAttribute('aria-expanded', 'false');
                button.setAttribute('aria-controls', 'toolsMenu');
                button.innerHTML = '<i class="ph ph-toolbox" aria-hidden="true"></i><span>Tools</span>';
                bar.appendChild(button);
                return;
            }
            const source = rail.querySelector('a[data-tab="' + key + '"]');
            if (!source) return;
            const tab = document.createElement('a');
            tab.href = source.getAttribute('href');
            tab.dataset.tab = key;
            if (key === 'today') tab.classList.add('is-today');
            const icon = source.querySelector('i');
            tab.innerHTML = (icon ? icon.outerHTML : '') + '<span>' + escapeHtml(labelOf(source)) + '</span>';
            bar.appendChild(tab);
        });
        if (bar.children.length) document.body.appendChild(bar);
        else bar = null;
    }

    if (bar) {
        // The Tools menu: a card above the bar, closed by a tap outside it, by
        // Escape, by tapping Tools again, or by dragging it down (ui.js).
        const toolsButton = bar.querySelector('button[data-tab="tools"]');
        if (toolsButton && tools.length && !$('toolsMenu')) {
            if (tools.some((link) => pageOf(link.getAttribute('href')) === here)) toolsButton.classList.add('on');
            const pop = document.createElement('div');
            pop.className = 'tools-pop';
            pop.id = 'toolsMenu';
            pop.innerHTML = '<div class="tools-card" role="dialog" aria-modal="true" aria-labelledby="toolsTitle">' +
                '<h2 id="toolsTitle">Tools</h2>' +
                tools.map((link) => {
                    const href = link.getAttribute('href');
                    const icon = link.querySelector('i');
                    const note = link.dataset.note;
                    const current = pageOf(href) === here;
                    return '<a href="' + escapeHtml(href) + '"' + (current ? ' class="on" aria-current="page"' : '') + '>' +
                        (icon ? icon.outerHTML : '') +
                        '<span><b>' + escapeHtml(labelOf(link)) + '</b>' + (note ? '<small>' + escapeHtml(note) + '</small>' : '') + '</span></a>';
                }).join('') +
                '</div>';
            document.body.appendChild(pop);

            const isOpen = () => pop.classList.contains('is-open');
            const setOpen = (open) => {
                pop.classList.toggle('is-open', open);
                toolsButton.setAttribute('aria-expanded', String(open));
                toolsButton.classList.toggle('is-open', open);
                if (open) pop.querySelector('a')?.focus({ preventScroll: true });
            };
            pop.querySelector('.tools-card')._sheetDismiss = () => setOpen(false);
            toolsButton.addEventListener('click', () => setOpen(!isOpen()));
            pop.addEventListener('click', (event) => {
                if (event.target === pop) {
                    setOpen(false);
                    toolsButton.focus({ preventScroll: true });
                }
            });
            document.addEventListener('keydown', (event) => {
                if (event.key === 'Escape' && isOpen()) {
                    setOpen(false);
                    toolsButton.focus({ preventScroll: true });
                }
            });
            // Coming back with the back button: the menu starts closed.
            window.addEventListener('pageshow', () => setOpen(false));
        }

        // The feed script keeps the unread count on the Chats link itself, so
        // whatever lands there is copied onto the tab.
        const chatsLink = $('messagesLink');
        const chatsTab = bar.querySelector('a[data-tab="chats"]');
        if (chatsLink && chatsTab && typeof MutationObserver === 'function') {
            const mirror = () => {
                const badge = chatsLink.querySelector('.badge');
                setBadge(chatsTab, badge ? Number(badge.textContent) || 0 : 0);
            };
            new MutationObserver(mirror).observe(chatsLink, { childList: true, subtree: true, characterData: true });
            mirror();
        }

        // Arriving from another tab: the new tab's icon fills in with a small
        // pop as the page slides in.
        const popTab = (kind) => {
            if (!/^tab-/.test(kind || '') || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
            const icon = bar.querySelector('.on i');
            if (icon && icon.animate) {
                icon.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.16)' }, { transform: 'scale(1)' }],
                    { duration: 320, delay: 140, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
            }
        };
        // After this script has marked the current tab (further down).
        const arrival = window.BroteinTransition && window.BroteinTransition.kind;
        if (arrival) Promise.resolve().then(() => popTab(arrival));
        else window.addEventListener('brotein-transition', (event) => popTab(event.detail && event.detail.kind), { once: true });
    }

    // Marks the link to the page we are on.
    document.querySelectorAll('.rail a[href]:not(.logo), .tabbar a[href]').forEach((a) => {
        if (pageOf(a.getAttribute('href')) === here) {
            a.classList.add('on');
            a.setAttribute('aria-current', 'page');
        }
    });
    if (here.endsWith('dashboard.html')) {
        document.querySelectorAll('.rail').forEach((rail) => rail.classList.add('profile-menu-open'));
    }

    const main = document.querySelector('main');
    if (main) {
        const copyright = document.createElement('small');
        copyright.className = 'sub page-copyright';
        copyright.textContent = '© 2026 Brotein. All rights reserved.';
        copyright.style.cssText = 'display:block;margin-top:28px;padding-top:14px;border-top:1px solid var(--line)';
        main.appendChild(copyright);
        // On a phone the profile page ends with the More menu, so the line goes under it there.
        const menu = document.querySelector('.rail.profile-menu-open');
        if (menu) {
            const below = copyright.cloneNode(true);
            below.className = 'sub rail-copyright';
            below.style.cssText = '';
            menu.appendChild(below);
        }
    }

    async function decorate() {
        if (!db) return;
        const { data: { session } } = await db.auth.getSession();
        if (!session) return;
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
        // Friend requests live in Chats now (the People tab), so they count on
        // that link with the unread messages. On the hub and the Chats page the
        // feed script keeps this count itself; the phone tab copies the link.
        if (!hasRequestPanel) {
            let incoming = 0;
            if (!requests.error && !messageThreads.error) {
                const acceptedFriendUsernames = new Set((messageThreads.data || []).map(
                    (friend) => normalizedUsername(friend.username)
                ));
                incoming = (requests.data || []).filter((request) => {
                    const username = normalizedUsername(request.username);
                    return request.direction === 'incoming' && username &&
                        !acceptedFriendUsernames.has(username);
                }).length;
            }
            setBadge($('messagesLink'), unreadMessages + incoming);
        }

        const face = $('topAvatar');
        if (face) {
            // avatars.js draws the face in; the initials are the fallback.
            face.textContent = initials(profile.name || session.user.user_metadata?.name);
            face.dataset.avatar = profile.username || session.user.id;
        }
    }

    decorate().catch((error) => console.error('Could not update navigation notifications:', error));
})();
