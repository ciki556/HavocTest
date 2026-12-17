// HAVOC Chats page (html/social.html): the parts the Floodlight II design adds
// around social-feed.js. The hero (the chat waiting for you, or all caught up),
// the list's heading and count, the friend-requests row, the New chat sheet,
// the People hero's line and pull to refresh. Everything real (friends, unread
// counts, requests) comes from social-feed.js through the 'brotein:social'
// event and window.BroteinSocial; nothing here talks to the server itself.
(function () {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const main = $('main');
    if (!main || !$('viewMessages')) return;

    const DESKTOP = '(min-width: 1081px)';
    let last = null;          // the newest detail from social-feed.js
    let pullAttached = false;
    // The hero's kicker and the part under the title are drawn apart, so the
    // title itself never changes (the kit's quiet top title watches it).
    const SPLIT = '<!--soc-split-->';

    function t(text) {
        return window.BroteinI18n ? window.BroteinI18n.t(text) : text;
    }
    function fill(template, values) {
        return t(template).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
    }
    function esc(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function icon(name) {
        return window.FL_ICON ? window.FL_ICON(name) : '';
    }
    function firstName(person) {
        return String(person.name || person.username || '').trim().split(/\s+/)[0] || person.username || '';
    }
    function initials(person) {
        const api = window.BroteinSocial;
        return api && api.initials ? api.initials(person.name, person.username) : String(person.username || '?').charAt(0).toUpperCase();
    }
    // A face avatars.js fills in (drawn face or photo), with the online dot.
    function face(person) {
        const u = esc(person.username);
        return '<span class="presence-avatar" data-presence="' + u + '"><span class="av" data-avatar="' + u +
            '" data-avatar-url="' + esc(person.avatar_url || '') + '">' + esc(initials(person)) + '</span></span>';
    }

    // ---- icons written as <span data-soc-icon="name"> in the markup -----
    function paintIcons(root) {
        if (!window.FL_ICON) return;
        (root || document).querySelectorAll('[data-soc-icon]').forEach((el) => {
            const svg = icon(el.dataset.socIcon);
            if (!svg) return;
            if (el.classList.length) el.innerHTML = svg;       // a styled holder keeps its box
            else el.outerHTML = svg;
        });
    }

    // ---- the hero -----------------------------------------------------
    function heroHtml(d) {
        const friends = d.friends || [];
        if (!d.loaded && d.error) {
            return '<p class="k-kicker">' + esc(t('Not loaded')) + '</p>' +
                SPLIT +
                '<div class="k-banner soc-error" role="alert">' + esc(t('Your chats did not load. Check your connection and try again.')) + '</div>' +
                '<button class="k-cta" type="button" data-soc-retry>' + esc(t('Try again')) + '</button>';
        }
        if (!friends.length) {
            return '<p class="k-kicker">' + esc(t('No chats yet')) + '</p>' +
                SPLIT +
                '<p class="k-hero-line">' + esc(t('Add a friend and your chats with them show up here.')) + '</p>' +
                '<a class="k-cta" href="/html/social.html#people">' + esc(t('Find people')) + '</a>';
        }
        const waiting = friends.find((f) => f.username === d.hero);
        if (waiting) {
            const n = Number(waiting.unread) || 0;
            const api = window.BroteinSocial || {};
            const preview = (api.preview && api.preview(waiting.last_message)) || '';
            const when = api.when && waiting.last_at ? api.when(waiting.last_at) : '';
            return '<p class="k-kicker">' + esc(fill(n === 1 ? '{n} new message' : '{n} new messages', { n })) + '</p>' +
                SPLIT +
                '<div class="soc-quote">' + face(waiting) +
                '<p>' + (preview ? '<q data-no-translate>' + esc(preview) + '</q>' : '') +
                '<small><span data-no-translate>' + esc(waiting.name || waiting.username) + '</span>' + (when ? ', ' + esc(t(when)) : '') + '</small></p></div>' +
                '<button class="k-cta" type="button" data-soc-open="' + esc(waiting.username) + '">' +
                esc(fill('Reply to {name}', { name: firstName(waiting) })) + '</button>';
        }
        const latest = friends.filter((f) => f.last_message && f.last_at)
            .sort((a, b) => (Date.parse(b.last_at) || 0) - (Date.parse(a.last_at) || 0))[0];
        const api = window.BroteinSocial || {};
        const lastLine = latest
            ? fill('Last chat: {name}, {when}', { name: firstName(latest), when: t(api.when ? api.when(latest.last_at) : '') })
            : t('Pick a friend to start a chat.');
        return '<p class="k-kicker">' + esc(t('All caught up')) + '</p>' +
            SPLIT +
            '<p class="k-hero-line">' + esc(t('Nothing new.')) + ' <span class="muted">' + esc(lastLine) + '</span></p>' +
            '<button class="k-cta" type="button" data-k-open="socNewSheet">' + esc(t('New chat')) + '</button>';
    }

    // ---- the list's heading, the requests row, the New chat sheet ---------
    function paintList(d) {
        const friends = d.friends || [];
        const total = friends.length;
        const title = $('socAllTitle');
        if (title) title.textContent = t(d.skipped ? 'Other chats' : 'All chats');
        const count = $('socCount');
        if (count) {
            count.textContent = d.query
                ? fill('{n} of {total} friends', { n: d.shown || 0, total })
                : fill(total === 1 ? '{n} friend' : '{n} friends', { n: total });
        }
        main.classList.toggle('soc-no-friends', Boolean(d.loaded) && !total);
        // The first load failed: the hero says so; an empty list under it would only confuse.
        main.classList.toggle('soc-load-failed', !d.loaded && Boolean(d.error));
        // One friend, already in the hero: nothing left to list or search.
        main.classList.toggle('soc-solo', Boolean(d.skipped) && total === 1 && !d.query);

        const more = $('socMore');
        if (more) {
            const n = Number(d.pendingRequests) || 0;
            more.hidden = !n;
            more.innerHTML = n
                ? '<li><a class="k-row" href="/html/social.html#people"><span class="k-row-icon">' + icon('userPlus') + '</span>' +
                  '<span class="k-row-text"><b>' + esc(t('Friend requests')) + '</b><span>' + esc(t('Answer them on Friends')) + '</span></span>' +
                  '<span class="k-row-end"><span class="soc-count">' + n + '</span>' + icon('caretRight') + '</span></a></li>'
                : '';
        }

        const sheet = $('socNewList');
        if (sheet) {
            sheet.innerHTML = friends.length
                ? friends.map((f) => '<li><button class="k-row soc-new-row" type="button" data-soc-open="' + esc(f.username) + '">' + face(f) +
                    '<span class="k-row-text"><b data-no-translate>' + esc(f.name || f.username) + '</b><span data-no-translate>@' + esc(f.username) + '</span></span>' +
                    icon('caretRight') + '</button></li>').join('')
                : '<li class="soc-new-none"><p class="k-small">' + esc(t('No friends yet. Find people to start a chat.')) + '</p></li>';
        }

        const friendsCount = $('socFriendsCount');
        if (friendsCount) friendsCount.textContent = total ? fill(total === 1 ? '{n} friend' : '{n} friends', { n: total }) : '';

        const kicker = $('socPeopleKicker');
        if (kicker) {
            const n = Number(d.pendingRequests) || 0;
            kicker.textContent = n
                ? fill(n === 1 ? '{n} request waiting' : '{n} requests waiting', { n })
                : total ? fill(total === 1 ? '{n} friend' : '{n} friends', { n: total }) : t('Find your crew');
        }
    }

    function paint(d) {
        last = d;
        const body = $('socHeroBody');
        // Rows redraw every few seconds; the hero only when what it says changes.
        if (body && (d.loaded || d.error)) {
            const html = heroHtml(d);
            if (body.dataset.html !== html) {
                const parts = html.split(SPLIT);
                body.dataset.html = html;
                if ($('socHeroKicker')) $('socHeroKicker').innerHTML = parts[0];
                body.innerHTML = parts[1] || '';
                body.removeAttribute('aria-busy');
            }
        }
        paintList(d);
    }

    document.addEventListener('brotein:social', (event) => paint(event.detail || {}));

    // ---- opening a chat from the hero or the sheet ------------------------
    function openChat(username) {
        if (window.HavocUI) window.HavocUI.closeSheet('socNewSheet');
        if (window.BroteinSocial && window.BroteinSocial.open) window.BroteinSocial.open(username);
        else location.hash = '#messages/' + encodeURIComponent(username);
    }
    document.addEventListener('click', (event) => {
        const open = event.target.closest('[data-soc-open]');
        if (open) {
            event.preventDefault();
            openChat(open.dataset.socOpen);
            return;
        }
        if (event.target.closest('[data-soc-find]')) {
            if (window.HavocUI) window.HavocUI.closeSheet('socNewSheet');
            return;   // the link itself goes to #people
        }
        const retry = event.target.closest('[data-soc-retry]');
        if (retry && window.BroteinSocial) {
            retry.disabled = true;
            window.BroteinSocial.refresh().catch((err) => console.warn('Chats retry failed:', err)).finally(() => { retry.disabled = false; });
        }
    });

    // Turning a phone into a computer layout (or back) changes whether the
    // hero's chat is left out of the list.
    if (window.matchMedia) {
        const query = window.matchMedia(DESKTOP);
        const redraw = () => { if (window.BroteinSocial) window.BroteinSocial.redraw(); };
        if (query.addEventListener) query.addEventListener('change', redraw);
    }

    // Language switched: the hero and the counts again, in the new words.
    // (i18n.js listens on document too; wait a tick so it has switched first.)
    document.addEventListener('languagechange', () => setTimeout(() => {
        if (!last) return;
        const body = $('socHeroBody');
        if (body) body.dataset.html = '';
        paint(last);
    }, 0));

    // ---- pull to refresh on the chat list ---------------------------------
    function attachPull() {
        if (pullAttached || !window.HM || !window.BroteinSocial) return;
        pullAttached = true;
        window.HM.play('pull-refresh', main, {
            load: () => window.BroteinSocial.refresh(),
            rows: '#threadList > .ci',
            when: () => !main.classList.contains('is-chat-open') &&
                !$('viewMessages').hidden &&
                !document.querySelector('.k-overlay:not([hidden])') &&
                !(window.matchMedia && window.matchMedia(DESKTOP).matches)
        });
    }

    // People's own top bar: its small title waits until the big one scrolls away
    // (the kit wires the first bar on the page, which is Chats').
    function wirePeopleTitle() {
        const big = $('socPeopleTitle');
        const bar = $('viewPeople') && $('viewPeople').querySelector('.k-top');
        const small = bar && bar.querySelector('.k-top-title.is-quiet');
        if (!big || !small || !('IntersectionObserver' in window)) return;
        // The bar's own bottom edge is the line (havoc-ui.js): it turns solid as the heading
        // starts to slide under it. People's bar may be hidden now, so Chats' bar (same height) is measured.
        const kit = window.HavocUI || {};
        const margin = kit.barClear ? kit.barClear(document.querySelector('.k-top.is-over')) : '-64px 0px 0px 0px';
        new IntersectionObserver((entries) => {
            const entry = entries[entries.length - 1];
            const under = (kit.isUnderBar ? kit.isUnderBar(entry) : !entry.isIntersecting) && !$('viewPeople').hidden;
            small.classList.toggle('is-on', under && !entry.isIntersecting);
            bar.classList.toggle('is-stuck', under);
        }, { rootMargin: margin, threshold: [0, 1] }).observe(big);
    }

    paintIcons(document);
    wirePeopleTitle();
    // Without a network wait (a fast answer, or the test copy) social-feed.js
    // may have spoken before this script ran: catch up with what it knows.
    if (window.BroteinSocial && window.BroteinSocial.state) {
        const now = window.BroteinSocial.state();
        if (now.loaded || now.error) {
            paint(now);
            attachPull();
        }
    }
    // social-feed.js sets BroteinSocial up synchronously only once signed in
    // data arrives; wait for its first word before attaching the pull.
    document.addEventListener('brotein:social', function first() {
        document.removeEventListener('brotein:social', first);
        attachPull();
    });
})();
