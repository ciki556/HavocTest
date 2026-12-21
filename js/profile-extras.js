// Linked accounts (Instagram, YouTube, TikTok) and "Show my year on my
// profile", from supabase/orange-migration.sql. Load after supabase-client.js
// and ranks.js (for isMissing); profanity.js, when the page has it, also
// checks a handle before it is sent.
//
//   BroteinExtras.mine(profileRow)    {ready, links, showYear} from your own
//                                     profiles row (select('*')): ready is
//                                     false until the SQL has run (the row has
//                                     no show_year then), so pages say "Coming soon"
//   BroteinExtras.of(username, year)  profile_extras(): {version, is_self,
//                                     links, show_year, year_hidden, year:
//                                     {year, first_year, months[12], total} |
//                                     null}; null when the SQL has not run, on
//                                     any error, or for no such member
//   BroteinExtras.asOthers(extras, {showYear, today})  your own answer as
//                                     others get it ("See what others see"):
//                                     the running month taken out, nothing
//                                     when your year is hidden
//   BroteinExtras.setLink(site, handle)  set_my_link(): {ok, handle} or {ok:
//                                     false, code: 'missing' | 'invalid' |
//                                     'anon' | 'error', message}. '' or null unlinks
//   BroteinExtras.setShowYear(on)     your profiles.show_year: {ok} or {ok:
//                                     false, code: 'missing' | 'error'}
//   BroteinExtras.check(site, handle) the browser's early check: {handle,
//                                     message} (the server checks again)
//   BroteinExtras.linkUrl(site, handle)  https://www.instagram.com/<h>/,
//                                     https://www.youtube.com/@<h>,
//                                     https://www.tiktok.com/@<h>
//   BroteinExtras.LINK_ATTRS          target and rel for those links
//
// "Not run yet" is never remembered: Andrija may run the SQL at any moment.
(function () {
    'use strict';

    const SITES = ['instagram', 'youtube', 'tiktok'];
    const NAMES = { instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok' };
    // The same rules as set_my_link() and the CHECK constraints (ASCII only).
    const RULES = {
        instagram: { min: 1, max: 30, re: /^[a-z0-9_]+(\.[a-z0-9_]+)*$/ },
        youtube: { min: 3, max: 30, re: /^[a-z0-9_]([a-z0-9_.-]*[a-z0-9_])?$/ },
        tiktok: { min: 2, max: 24, re: /^[a-z0-9_.]*[a-z0-9_]$/ }
    };
    const URLS = {
        instagram: (h) => `https://www.instagram.com/${h}/`,
        youtube: (h) => `https://www.youtube.com/@${h}`,
        tiktok: (h) => `https://www.tiktok.com/@${h}`
    };
    const LINK_ATTRS = 'target="_blank" rel="noopener noreferrer"';
    // The same test as set_my_link(): a slash, colon or space, a www./http
    // start, or a site ending. Dots inside (the.comedian) are fine.
    const LOOKS_LIKE_LINK = /[/:\s]|^(www\.|https?)|\.(com|net|org|be|tv)$/;

    // The messages set_my_link() raises, in its own words (i18n.js keys).
    const MSG = {
        link: 'Enter just your handle, not a link',
        anon: 'Save your account first',
        bad: { instagram: 'That is not an Instagram handle', youtube: 'That is not a YouTube handle', tiktok: 'That is not a TikTok handle' },
        rude: 'Pick a handle without rude words'
    };

    function isMissing(error) {
        if (window.BroteinRanks && window.BroteinRanks.isMissing) return window.BroteinRanks.isMissing(error);
        return Boolean(error) && (['PGRST202', 'PGRST204', '42703', '42883'].includes(error.code)
            || /Could not find the (function|.+ column)|does not exist/i.test(String(error.message || '')));
    }

    const siteOf = (site) => (SITES.includes(String(site || '').toLowerCase()) ? String(site).toLowerCase() : null);

    // As set_my_link() reads it: trimmed, one leading @ off, lower case.
    function normalise(handle) {
        let h = String(handle ?? '').trim().toLowerCase();
        if (h.startsWith('@')) h = h.slice(1).trim();
        return h;
    }

    function check(site, handle) {
        const s = siteOf(site);
        if (!s) return { handle: null, message: MSG.bad.instagram };
        const h = normalise(handle);
        if (!h) return { handle: null, message: null };
        if (LOOKS_LIKE_LINK.test(h)) return { handle: null, message: MSG.link };
        const rule = RULES[s];
        if (h.length < rule.min || h.length > rule.max || !rule.re.test(h)) return { handle: null, message: MSG.bad[s] };
        if (typeof window.containsProfanity === 'function' && window.containsProfanity(h)) return { handle: null, message: MSG.rude };
        return { handle: h, message: null };
    }

    function cleanHandle(site, value) {
        const h = typeof value === 'string' ? value : '';
        return h && RULES[site].re.test(h) ? h : null;
    }

    function linkUrl(site, handle) {
        const s = siteOf(site);
        const h = s ? cleanHandle(s, normalise(handle)) : null;
        return h ? URLS[s](h) : '';
    }

    function linksFrom(source, prefix) {
        const links = {};
        SITES.forEach((site) => {
            const h = source ? cleanHandle(site, source[prefix + site]) : null;
            if (h) links[site] = h;
        });
        return links;
    }

    function mine(row) {
        const ready = Boolean(row && typeof row === 'object' && 'show_year' in row);
        return { ready, links: ready ? linksFrom(row, 'link_') : {}, showYear: ready ? row.show_year !== false : true };
    }

    function cleanYear(year) {
        if (!year || typeof year !== 'object' || !Array.isArray(year.months)) return null;
        const months = year.months.slice(0, 12).map((m) => (m === null || m === undefined ? null : Math.max(0, Math.round(Number(m)) || 0)));
        while (months.length < 12) months.push(null);
        return { year: Number(year.year) || null, first_year: Number(year.first_year) || null, months,
            total: months.reduce((sum, m) => sum + (m || 0), 0) };
    }

    async function of(username, year) {
        const db = window.broteinSupabase;
        if (!db) return null;
        const args = { p_username: username ? String(username).replace(/^@/, '') : null };
        if (Number.isInteger(year)) args.p_year = year;
        try {
            const { data, error } = await db.rpc('profile_extras', args);
            if (error) {
                if (!isMissing(error)) console.warn('Could not load the profile extras:', error.message);
                return null;
            }
            if (!data || typeof data !== 'object') return null;
            return {
                version: Number(data.version) || 1,
                is_self: data.is_self === true,
                links: linksFrom(data.links || {}, ''),
                show_year: data.is_self === true ? data.show_year !== false : null,
                year_hidden: data.year_hidden === true,
                year: cleanYear(data.year)
            };
        } catch (error) {
            console.warn('Could not load the profile extras:', error && error.message);
            return null;
        }
    }

    // What others get of your own answer: no running month, and nothing at
    // all while your year is hidden (profile_extras does this on the server
    // for everyone but you).
    function asOthers(extras, { showYear, today } = {}) {
        if (!extras) return null;
        const hidden = showYear === false || extras.show_year === false;
        if (hidden) return Object.assign({}, extras, { is_self: false, show_year: null, year_hidden: true, year: null });
        const now = today ? new Date(today) : new Date();
        const year = extras.year ? Object.assign({}, extras.year) : null;
        if (year && year.year === now.getFullYear()) {
            const months = year.months.map((m, i) => (i >= now.getMonth() ? null : m));
            Object.assign(year, { months, total: months.reduce((sum, m) => sum + (m || 0), 0) });
        }
        return Object.assign({}, extras, { is_self: false, show_year: null, year_hidden: false, year });
    }

    // The server's words, or the closest of ours.
    function messageOf(site, error) {
        const text = String((error && error.message) || '');
        if (text.includes(MSG.anon)) return { code: 'anon', message: MSG.anon };
        if (text.includes(MSG.link)) return { code: 'invalid', message: MSG.link };
        const bad = Object.values(MSG.bad).find((m) => text.includes(m));
        if (bad || /check constraint|violates/i.test(text)) return { code: 'invalid', message: bad || MSG.bad[site] };
        return { code: 'error', message: 'Couldn’t save. Check your signal and try again.' };
    }

    async function setLink(site, handle) {
        const s = siteOf(site);
        if (!s) return { ok: false, code: 'invalid', message: MSG.bad.instagram };
        const early = check(s, handle);
        if (early.message) return { ok: false, code: 'invalid', message: early.message };
        const db = window.broteinSupabase;
        if (!db) return { ok: false, code: 'error', message: messageOf(s, null).message };
        try {
            const { data, error } = await db.rpc('set_my_link', { p_site: s, p_handle: early.handle || '' });
            if (error) {
                if (isMissing(error)) return { ok: false, code: 'missing', message: 'Coming soon' };
                return Object.assign({ ok: false }, messageOf(s, error));
            }
            return { ok: true, handle: typeof data === 'string' && data ? data : null };
        } catch (error) {
            return Object.assign({ ok: false }, messageOf(s, error));
        }
    }

    async function setShowYear(on) {
        const db = window.broteinSupabase;
        if (!db) return { ok: false, code: 'error' };
        try {
            const { data: { session } } = await db.auth.getSession();
            if (!session) return { ok: false, code: 'error' };
            const { error } = await db.from('profiles').update({ show_year: Boolean(on) }).eq('id', session.user.id);
            if (!error) return { ok: true };
            return { ok: false, code: isMissing(error) ? 'missing' : 'error' };
        } catch (error) {
            return { ok: false, code: 'error' };
        }
    }

    window.BroteinExtras = Object.freeze({
        SITES: Object.freeze(SITES.slice()),
        NAMES: Object.freeze(Object.assign({}, NAMES)),
        LINK_ATTRS,
        mine,
        of,
        asOthers,
        setLink,
        setShowYear,
        check,
        linkUrl
    });
})();
