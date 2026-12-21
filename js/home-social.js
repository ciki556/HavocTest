// Home's social glue (HAVOC orange, B1): the bell (the panel that drops from
// whichever top bar is showing, with its "N new" pill) and the friends who
// trained today beside it, with their sheet. Moved out of home.js; load it
// before home.js, which calls:
//
//   HomeSocial.start(user)   once the session is known: the bell's per-member
//                            "seen" mark and the crew (once i18n.js has run)
//   HomeSocial.loadCrew()    ask friends_trained_today again (pull to refresh)
//   HomeSocial.redraw()      the words again after a language change
//   HomeSocial.isBellOpen()  pull to refresh waits while the panel is open
(function () {
    'use strict';

    const db = window.broteinSupabase;
    const $ = (id) => document.getElementById(id);
    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);
    const fill = (template, values) => t(template).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const dayKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    const bar = $('helloBar');
    // i18n.js is deferred: the crew's words wait for it.
    const ready = new Promise((resolve) => {
        if (document.readyState !== 'loading') resolve();
        else document.addEventListener('DOMContentLoaded', resolve, { once: true });
    });

    // ---- the bell -----------------------------------------------------------
    // social-feed.js fills #notificationsList and keeps polling it; the bell
    // shows it in a panel that drops from whichever top bar is showing. The
    // dot is on while the newest notification is newer than the newest one
    // there was when you last opened the panel. That is kept per member in
    // this browser only; the server knows nothing about it.
    const pop = $('bellPop');
    const list = $('notificationsList');
    const bells = Array.from(document.querySelectorAll('.hello-bell'));
    let seenKey = '';    // set once the session is known
    let seenBefore = 0;  // the newest you had seen when the panel last opened
    let dotShown = 0;   // how many the bell's pill says (0: hidden)
    let opener = null;

    const isBellOpen = () => pop.classList.contains('is-open');
    function readSeen() {
        try { return Number(localStorage.getItem(seenKey)) || 0; } catch (error) { return 0; }
    }
    function writeSeen(at) {
        try { localStorage.setItem(seenKey, String(at)); } catch (error) { /* private mode: the dot comes back next visit */ }
    }
    function sentAt(row) {
        const time = row.querySelector('time[datetime]');
        return time ? Date.parse(time.getAttribute('datetime')) || 0 : 0;
    }

    function drawDot() {
        if (!seenKey) return;
        const rows = Array.from(list.querySelectorAll('.notification-item'));
        const newest = rows.reduce((max, row) => Math.max(max, sentAt(row)), 0);
        // Open, you are looking at them: they count as seen as they arrive.
        if (isBellOpen() && newest > readSeen()) writeSeen(newest);
        // In the panel, a dot on each one that came since you last looked.
        rows.forEach((row) => row.classList.toggle('is-new', sentAt(row) > seenBefore));
        // On the bell, "N new" for the ones since you last opened the panel (the mockup's pill).
        const seen = readSeen();
        const count = isBellOpen() ? 0 : rows.filter((row) => sentAt(row) > seen).length;
        if (count === dotShown) return;
        dotShown = count;
        bells.forEach((bell) => {
            const dot = bell.querySelector('.bell-dot');
            dot.hidden = !count;
            dot.textContent = count ? fill('{n} new', { n: count }) : '';
            bell.setAttribute('aria-label', count ? fill('Notifications, {n} new', { n: count }) : t('Notifications'));
        });
    }
    new MutationObserver(drawDot).observe(list, { childList: true });

    // The panel hangs from the bottom of the top bar (a little below it while
    // the top of the page shows) and stops above the phone's bottom bar, when
    // there is one.
    function placeBell() {
        const compactOn = bar.classList.contains('is-on');
        // (Under the compact bar it tucks 1 px up, so the two hairlines are one.)
        const edge = (compactOn ? bar : $('hello')).getBoundingClientRect().bottom + (compactOn ? -1 : 12);
        // The room the menu bar takes at the bottom (havoc-dock.js), so the panel stops above it.
        const below = window.HavocDock && typeof window.HavocDock.height === 'function' ? window.HavocDock.height() : 0;
        pop.style.setProperty('--bell-top', `${Math.max(0, Math.round(edge))}px`);
        pop.style.setProperty('--bell-below', `${Math.max(0, Math.round(below))}px`);
    }

    function setBell(open) {
        if (open === isBellOpen()) return;
        if (open) {
            placeBell();
            seenBefore = seenKey ? readSeen() : 0;
        }
        pop.classList.toggle('is-open', open);
        document.documentElement.classList.toggle('bell-open', open);
        bells.forEach((bell) => bell.setAttribute('aria-expanded', String(open)));
        drawDot();
        if (open) $('notificationPanel').focus({ preventScroll: true });
    }

    bells.forEach((bell) => bell.addEventListener('click', () => {
        opener = bell;
        setBell(!isBellOpen());
    }));
    // A tap outside the panel closes it, and so does following a link in it.
    // It listens on the way down: on a computer page-transition.js stops a
    // click on a link to another page before it gets back up to the document.
    document.addEventListener('click', (event) => {
        if (!isBellOpen() || event.target.closest('.hello-bell')) return;
        if (!event.target.closest('.bell-card') || event.target.closest('a')) setBell(false);
    }, { capture: true });
    // An iPhone only sends a tap's click to something that listens for it
    // itself, so the dimmed page gets its own, as rail.js does for Tools.
    pop.addEventListener('click', (event) => {
        if (event.target === pop) setBell(false);
    });
    // Coming back with the Back button: the panel is shut.
    window.addEventListener('pageshow', () => setBell(false));
    // Mark all read: the dots on the rows go too. (Opening the panel already
    // counted them as seen, so the bell's own dot is off by now.)
    $('bellMark').addEventListener('click', () => {
        seenBefore = readSeen();
        drawDot();
    });
    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || !isBellOpen()) return;
        setBell(false);
        if (opener) opener.focus({ preventScroll: true });
    });

    // ---- friends who trained today (top bar) --------------------------------
    // Their faces and a count beside the bell, from friends_trained_today
    // (supabase/friends-trained-migration.sql). Nothing shows until one has
    // trained, or before that update. Tapping it opens a sheet naming them.
    const firstName = (person) => String(person.name || '').trim().split(/\s+/)[0] || person.username;
    const initialsOf = (person) => {
        const parts = String(person.name || person.username || '').trim().split(/\s+/).filter(Boolean);
        return parts.length ? (parts[0][0] + (parts[1] ? parts[1][0] : '')).toUpperCase() : '?';
    };
    const crewFace = (person) => `<span class="av" data-avatar="${escapeHtml(person.username)}" data-avatar-url="${escapeHtml(person.avatar_url || '')}" aria-hidden="true">${escapeHtml(initialsOf(person))}</span>`;
    let crew = [];

    async function loadCrew() {
        const { data, error } = await db.rpc('friends_trained_today', { p_today: dayKey(new Date()) });
        if (error) {
            if (error.code !== 'PGRST202') console.warn('Could not load who trained today:', error.message);
            return;
        }
        crew = Array.isArray(data) ? data : [];
        drawCrew();
    }

    function drawCrew() {
        const chip = $('helloCrew');
        if (!chip) return;
        chip.hidden = !crew.length;
        $('hello').classList.toggle('has-crew', crew.length > 0);
        if (!crew.length) return;
        const said = crew.length === 1
            ? fill('{name} trained today', { name: firstName(crew[0]) })
            : fill('{n} friends trained today', { n: crew.length });
        const [lead, ...rest] = said.split(' ');
        chip.innerHTML = `<span class="crew-faces">${crew.slice(0, 3).map(crewFace).join('')}</span><span data-no-translate><b>${escapeHtml(lead)}${crew.length > 1 ? ' ' + escapeHtml(rest.shift()) : ''}</b> ${escapeHtml(rest.join(' '))}</span>`;
        chip.setAttribute('aria-label', said);
    }

    let crewSheet = null;
    let crewOpener = null;
    function closeCrew() {
        if (!crewSheet || !crewSheet.classList.contains('is-open')) return;
        crewSheet.classList.remove('is-open');
        if (crewOpener && crewOpener.isConnected) crewOpener.focus();
        crewOpener = null;
    }
    function openCrew(opener) {
        if (!crewSheet) {
            crewSheet = document.createElement('div');
            crewSheet.className = 'sheet crew-sheet';
            crewSheet.setAttribute('role', 'dialog');
            crewSheet.setAttribute('aria-modal', 'true');
            crewSheet.setAttribute('aria-labelledby', 'crewTitle');
            crewSheet.innerHTML = '<div class="sheet-card" tabindex="-1"></div>';
            document.body.appendChild(crewSheet);
            // ui.js's drag down closes it the same way.
            crewSheet.querySelector('.sheet-card')._sheetDismiss = closeCrew;
            crewSheet.addEventListener('click', (event) => {
                if (event.target === crewSheet || event.target.closest('[data-sheet="close"]')) closeCrew();
            });
            document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeCrew(); });
        }
        const rows = crew.map((person) => `<li><a href="/html/profile.html?u=${encodeURIComponent(person.username)}">${crewFace(person)}<span><b data-no-translate>${escapeHtml(person.name || person.username)}</b><small data-no-translate>@${escapeHtml(person.username)}</small></span><i class="ph ph-caret-right" aria-hidden="true"></i></a></li>`).join('');
        const card = crewSheet.querySelector('.sheet-card');
        card.innerHTML = `<h2 id="crewTitle">Trained today</h2><p class="sub">Friends with a workout logged today.</p><ul class="crew-list">${rows}</ul><button type="button" class="btn quiet wide" data-sheet="close">Close</button>`;
        crewOpener = opener;
        crewSheet.classList.add('is-open');
        card.scrollTop = 0;
        card.focus({ preventScroll: true });
    }
    $('helloCrew').addEventListener('click', (event) => openCrew(event.currentTarget));

    // The panel follows the top bar as the page scrolls.
    window.addEventListener('scroll', () => { if (isBellOpen()) placeBell(); }, { passive: true });
    window.addEventListener('resize', () => { if (isBellOpen()) placeBell(); });

    function start(user) {
        seenKey = `brotein-bell-seen:${user.id}`;
        drawDot();
        ready.then(loadCrew);   // the words need i18n.js
    }
    function redraw() {
        drawCrew();
        dotShown = -1;   // the bell's "N new" in the new language
        drawDot();
    }

    window.HomeSocial = Object.freeze({ start, loadCrew, redraw, isBellOpen });
})();
