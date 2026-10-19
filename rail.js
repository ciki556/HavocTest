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

    // What the menu showed on the last page (admin and Premium links, your
    // face, the Chats count), kept for this browser session so the next page
    // paints it at once. Refreshed from the database at most every 30 s, and
    // only ever used for the account that is signed in.
    const NAV_KEY = 'brotein_nav';
    const NAV_FRESH_MS = 30000;

    function signedInUserId() {
        try {
            for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i);
                if (/^sb-.+-auth-token$/.test(key)) {
                    const stored = JSON.parse(localStorage.getItem(key) || 'null');
                    return (stored && stored.user && stored.user.id) || null;
                }
            }
        } catch (error) {
            // No storage: nothing is reused.
        }
        return null;
    }

    function readNav() {
        try {
            const nav = JSON.parse(sessionStorage.getItem(NAV_KEY) || 'null');
            const uid = signedInUserId();
            return nav && uid && nav.uid === uid ? nav : null;
        } catch (error) {
            return null;
        }
    }

    function writeNav(patch) {
        const uid = signedInUserId();
        if (!uid) return;
        const current = readNav() || { uid };
        try {
            sessionStorage.setItem(NAV_KEY, JSON.stringify(Object.assign(current, patch, { uid })));
        } catch (error) {
            // Private mode: the next page asks again.
        }
    }

    function forgetNav() {
        try { sessionStorage.removeItem(NAV_KEY); } catch (error) { /* nothing kept */ }
    }

    function paintNav(nav) {
        if (!nav) return;
        if (nav.isAdmin && $('adminLink')) $('adminLink').hidden = false;
        if (typeof nav.premium === 'boolean' && $('upgradeLink')) $('upgradeLink').hidden = nav.premium;
        if (Number.isFinite(nav.badge)) setBadge($('messagesLink'), nav.badge);
        const face = $('topAvatar');
        if (face && nav.face) {
            face.textContent = nav.face.initials;
            face.dataset.avatar = nav.face.avatar;
        }
    }

    // The feed script keeps the Chats count on the hub and the Chats page.
    // Settings tells it when the plan changes.
    window.BroteinNav = {
        rememberBadge: (count) => writeNav({ badge: Math.max(0, Number(count) || 0) }),
        setPremium: (premium) => {
            writeNav({ premium: Boolean(premium) });
            if ($('upgradeLink')) $('upgradeLink').hidden = Boolean(premium);
        },
        forget: forgetNav
    };
    paintNav(readNav());

    const logout = $('logoutBtn');
    if (logout) {
        function signOut() {
            localStorage.removeItem('brotein_current_user');
            // The access code is asked again at the next login (gate.js).
            localStorage.removeItem('brotein_access_ok');
            forgetNav();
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

    // The phone bar, a floating dock: Home and Tools, Today in the middle, then
    // Chats and Profile. It is in the page markup (stamped with the rail) so the
    // page transitions can hold it still; it is only built here on a page that
    // lacks it. Tools opens a menu of every rail link marked data-tool.
    const rail = document.querySelector('.rail');
    // The live site serves pages without .html (/home), the local server with
    // it (home.html); both are compared as home.html.
    const pageName = (path) => {
        const last = String(path || '').split('/').pop();
        if (!last) return 'index.html';
        return last.includes('.') ? last : last + '.html';
    };
    const here = pageName(location.pathname);
    const pageOf = (href) => pageName(String(href || '').split('#')[0].split('?')[0]);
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
        const tabFor = (key) => {
            if (key === 'tools') {
                if (!tools.length) return null;
                const button = document.createElement('button');
                button.type = 'button';
                button.dataset.tab = 'tools';
                button.setAttribute('aria-haspopup', 'dialog');
                button.setAttribute('aria-expanded', 'false');
                button.setAttribute('aria-controls', 'toolsMenu');
                button.innerHTML = '<i class="ph ph-toolbox" aria-hidden="true"></i><span>Tools</span>';
                return button;
            }
            const source = rail.querySelector('a[data-tab="' + key + '"]');
            if (!source) return null;
            const tab = document.createElement('a');
            tab.href = source.getAttribute('href');
            tab.dataset.tab = key;
            if (key === 'today') tab.classList.add('is-today');
            const icon = source.querySelector('i');
            tab.innerHTML = (icon ? icon.outerHTML : '') + '<span>' + escapeHtml(labelOf(source)) + '</span>';
            return tab;
        };
        // Two tabs on each side of Today, the same markup the stamp writes.
        const side = (keys) => {
            const group = document.createElement('div');
            group.className = 'tabbar-side';
            keys.map(tabFor).filter(Boolean).forEach((tab) => group.appendChild(tab));
            return group;
        };
        const today = tabFor('today');
        bar.appendChild(side(['home', 'tools']));
        if (today) bar.appendChild(today);
        bar.appendChild(side(['chats', 'profile']));
        if (bar.querySelector('a, button')) document.body.appendChild(bar);
        else bar = null;
    }

    if (bar) {
        // The Tools menu: a panel that grows up out of the dock, closed by its
        // close button, a tap outside it, Escape, tapping Tools again, or by
        // dragging its heading down (ui.js). The heading row is the sheet's top
        // bar, so ui.js adds no handle of its own.
        const toolsButton = bar.querySelector('button[data-tab="tools"]');
        if (toolsButton && tools.length && !$('toolsMenu')) {
            if (tools.some((link) => pageOf(link.getAttribute('href')) === here)) toolsButton.classList.add('on');
            const pop = document.createElement('div');
            pop.className = 'tools-pop';
            pop.id = 'toolsMenu';
            pop.innerHTML = '<div class="tools-card" role="dialog" aria-modal="true" aria-labelledby="toolsTitle">' +
                '<div class="sheet-top"><h2 id="toolsTitle">Tools</h2>' +
                '<button type="button" class="sheet-x" aria-label="Close"><i class="ph ph-x" aria-hidden="true"></i></button></div>' +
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
                // While it is open Tools is the only tab picked (brotein.css).
                bar.classList.toggle('menu-open', open);
                if (open) pop.querySelector('a')?.focus({ preventScroll: true });
            };
            pop.querySelector('.tools-card')._sheetDismiss = () => setOpen(false);
            toolsButton.addEventListener('click', () => setOpen(!isOpen()));
            pop.querySelector('.sheet-x').addEventListener('click', () => {
                setOpen(false);
                toolsButton.focus({ preventScroll: true });
            });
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

        // Both halves of the dock are the same width, so Today stays in the
        // middle. When the picked tab's name does not fit in its half (a long
        // translation, a narrow phone), the dock is marked tight and that pill
        // shows only its icon; the name is still read out (brotein.css). It is
        // measured again whenever a tab or a half changes size: a translation,
        // a badge, Tools opening, the fonts arriving, the phone turning.
        const sides = Array.from(bar.querySelectorAll('.tabbar-side'));
        if (sides.length && typeof ResizeObserver === 'function') {
            const fit = () => {
                bar.classList.remove('is-tight');
                const tight = sides.some((side) => Array.from(side.children)
                    .reduce((sum, tab) => sum + tab.getBoundingClientRect().width, 0) > side.getBoundingClientRect().width + 0.5);
                bar.classList.toggle('is-tight', tight);
            };
            const watch = new ResizeObserver(fit);
            sides.forEach((side) => {
                watch.observe(side);
                Array.from(side.children).forEach((tab) => watch.observe(tab));
            });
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
    // A page a step inside a tab (Settings under Profile, My plans under
    // Tools) picks that tab too, so the dock still shows where you are. It
    // is not the tab's own page, so it gets no aria-current. Someone else's
    // profile has no tab (page-transition.js) and stays unpicked.
    if (bar && !bar.querySelector('.on')) {
        const spot = window.BroteinTransition && window.BroteinTransition.place(location.href);
        const key = spot ? ['home', 'tools', 'today', 'chats', 'profile'][spot.tab] : null;
        const parent = key ? bar.querySelector('[data-tab="' + key + '"]') : null;
        if (parent) parent.classList.add('on');
    }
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
        if (!session) {
            forgetNav();
            return;
        }
        const cached = readNav();
        if (cached && cached.at && Date.now() - cached.at < NAV_FRESH_MS) return;
        // On the hub and the Chats page the feed script counts messages and
        // requests itself, so only the profile is needed there.
        const hasRequestPanel = Boolean($('requestsCard'));
        const none = Promise.resolve({ data: null, error: null });
        const [me, requests, messageThreads] = await Promise.all([
            db.from('profiles').select('name, username, is_admin, package, premium_expires_at').eq('id', session.user.id).maybeSingle(),
            hasRequestPanel ? none : db.rpc('my_friend_requests'),
            hasRequestPanel ? none : db.rpc('my_friends')
        ]);
        if (me.error) console.warn('Could not load the navigation profile:', me.error.message);
        if (requests.error) console.warn('Could not load friend-request notifications:', requests.error.message);
        if (messageThreads.error) console.warn('Could not load message notifications:', messageThreads.error.message);
        const profile = me.data || {};
        if (profile.is_admin && $('adminLink')) $('adminLink').hidden = false;
        if (!me.error && $('upgradeLink')) $('upgradeLink').hidden = window.BroteinPremium.isActive(profile);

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
            if (!requests.error && !messageThreads.error) writeNav({ badge: unreadMessages + incoming });
        }

        // avatars.js draws the face in; the initials are the fallback.
        const face = { initials: initials(profile.name || session.user.user_metadata?.name), avatar: profile.username || session.user.id };
        if ($('topAvatar')) {
            $('topAvatar').textContent = face.initials;
            $('topAvatar').dataset.avatar = face.avatar;
        }
        if (!me.error) {
            writeNav({
                at: Date.now(),
                isAdmin: Boolean(profile.is_admin),
                premium: window.BroteinPremium.isActive(profile),
                face
            });
        }
    }

    decorate().catch((error) => console.error('Could not update navigation notifications:', error));
})();
