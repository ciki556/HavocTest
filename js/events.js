// Events: what is on (events, challenges, competitions, announcements), drawn
// as rows into a section a page provides. The heading and the row that says
// nothing is on are the page's own markup; this script only adds rows:
//
//   <section class="events" id="events" aria-labelledby="eventsTitle">
//       <div class="todo-head"><h2 id="eventsTitle">Events</h2></div>
//       <ul class="events-list" role="list">
//           <li data-events-none>...the row for "nothing on"...</li>
//       </ul>
//   </section>
//
//   KINDS                               the kinds of row, in order
//   load({ today })                     the list, as a promise: THE one place
//                                       events come from (nothing is on yet)
//   render(section, events, { today })  checks the list, draws its rows in front
//                                       of the "nothing on" row and hides that
//                                       row when it drew one; returns how many.
//                                       The list is kept and drawn again when
//                                       the language changes
//   mount(section, { today })           load(), then render(). A failed load is
//                                       the caller's to log.
//
// today is the member's date, 'YYYY-MM-DD'. One event:
//   id         1 to 80 characters: the row's key (a second row with the same
//              id is left out)
//   kind       one of KINDS: picks the icon
//   title      1 to 80 characters, plain text
//   text       up to 160 characters, plain text, or null
//   starts_on, ends_on   'YYYY-MM-DD' or null; an event that has ended is left out
//   link       a page of ours by name ('duels.html', with ? or # after it), or null
//   image      a picture of ours under photos/ by its path there, one folder
//              deep at most ('events/picture.webp'), or null
// Links and pictures are names, never addresses: the published site keeps its
// pages and pictures somewhere else than this folder does, and only an
// address built here is right on both. Titles and text arrive in the member's
// language and are never translated here.
(function () {
    'use strict';

    const ICONS = Object.freeze({
        event: 'ph-calendar-star',
        challenge: 'ph-flag-checkered',
        competition: 'ph-trophy',
        announcement: 'ph-megaphone-simple'
    });
    const KINDS = Object.freeze(Object.keys(ICONS));
    const ID_MAX = 80;
    const TITLE_MAX = 80;
    const TEXT_MAX = 160;
    const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
    const PAGE = /^[a-z0-9-]+\.html(\?[^#\s]*)?(#\S*)?$/i;
    const PICTURE = /^(?:[a-z0-9_-]+\/)?[a-z0-9][a-z0-9_.-]*\.(?:webp|png|jpe?g|svg)$/i;

    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    function fill(template, values) {
        return t(template).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
    }

    function dayKey(date) {
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    }

    // 'YYYY-MM-DD' for a day the calendar has, else null.
    function dayOf(value) {
        const parts = DAY.exec(typeof value === 'string' ? value : '');
        if (!parts) return null;
        const [year, month, date] = parts.slice(1).map(Number);
        const day = new Date(Date.UTC(year, month - 1, date));
        const exists = day.getUTCFullYear() === year && day.getUTCMonth() === month - 1 && day.getUTCDate() === date;
        return exists ? value : null;
    }

    // Dates read day/month everywhere: 24/11.
    const dayMonth = (key) => key.slice(8) + '/' + key.slice(5, 7);

    // A string of 1 to max characters, else null.
    function words(value, max) {
        if (typeof value !== 'string') return null;
        const text = value.trim();
        return text.length >= 1 && text.length <= max ? text : null;
    }

    const matching = (value, pattern) => (typeof value === 'string' && pattern.test(value) ? value : null);

    // One event as its row draws it, or null when it cannot be shown: no id,
    // kind or title, a date that is not a date, an end before its start, or
    // over before today. A text, link or picture that is not what it should
    // be is left out, and the row is drawn without it.
    function clean(event, today) {
        if (!event || typeof event !== 'object') return null;
        const id = words(event.id, ID_MAX);
        const title = words(event.title, TITLE_MAX);
        if (!id || !title || !KINDS.includes(event.kind)) return null;
        const starts = event.starts_on == null ? null : dayOf(event.starts_on);
        const ends = event.ends_on == null ? null : dayOf(event.ends_on);
        if ((event.starts_on != null && !starts) || (event.ends_on != null && !ends)) return null;
        if (starts && ends && ends < starts) return null;
        if (ends && ends < today) return null;
        return {
            id, kind: event.kind, title, text: words(event.text, TEXT_MAX), starts, ends,
            link: matching(event.link, PAGE), image: matching(event.image, PICTURE)
        };
    }

    // The events to draw, in the order given, each id once.
    function shown(events, today) {
        const seen = new Set();
        return (Array.isArray(events) ? events : []).map((event) => clean(event, today)).filter((event) => {
            if (!event || seen.has(event.id)) return false;
            seen.add(event.id);
            return true;
        });
    }

    // "24/11 to 30/11", or one date when there is one (or both are the same).
    function whenText(event) {
        if (!event.starts && !event.ends) return '';
        if (!event.starts || !event.ends || event.starts === event.ends) return dayMonth(event.starts || event.ends);
        return fill('{from} to {to}', { from: dayMonth(event.starts), to: dayMonth(event.ends) });
    }

    // HAVOC's own icons where the page has them (havoc-icons.js), else Phosphor.
    const HAVOC_ICONS = Object.freeze({ event: 'calendarStar', challenge: 'flag', competition: 'trophy', announcement: 'info' });
    const iconHtml = (kind) => (window.FL_ICON ? window.FL_ICON(HAVOC_ICONS[kind]) : `<i class="ph ${ICONS[kind]}"></i>`);
    const chevron = () => (window.FL_ICON ? `<span class="events-chev" aria-hidden="true">${window.FL_ICON('caretRight')}</span>` : '<span class="v-chev" aria-hidden="true"></span>');

    // The kind's word on the card's tag.
    const KIND_WORDS = Object.freeze({ event: 'Event', challenge: 'Challenge', competition: 'Competition', announcement: 'News' });

    // One event as an orange photo card: its own picture (or the events
    // photo), a tag with the kind, the title and the dates with the sentence.
    function rowHtml(event) {
        const photo = event.image
            ? `<img class="k-pc-img" src="${escapeHtml('/photos/' + event.image)}" alt="" loading="lazy" decoding="async">`
            : '';
        const scene = event.image ? '' : ' data-scene="events" data-photo="event"';
        const when = whenText(event);
        const inside = `<span class="k-pc-photo events-art" aria-hidden="true"${scene}>${photo}</span>`
            + `<span class="k-tag is-gold events-kind">${iconHtml(event.kind)}${escapeHtml(t(KIND_WORDS[event.kind]))}</span>`
            + `<span class="events-t"><b class="k-pc-title">${escapeHtml(event.title)}</b>`
            + (when ? `<span class="k-meta events-when">${window.FL_ICON ? window.FL_ICON('calendar') : ''}${escapeHtml(when)}</span>` : '')
            + (event.text ? `<small>${escapeHtml(event.text)}</small>` : '') + '</span>';
        if (!event.link) return `<div class="events-row k-photo-card" data-no-translate>${inside}</div>`;
        return `<a class="events-row k-photo-card" href="${escapeHtml('/html/' + event.link)}" data-no-translate>${inside}${chevron()}</a>`;
    }

    function rowNode(event) {
        const item = document.createElement('li');
        item.dataset.event = event.id;
        item.innerHTML = rowHtml(event);
        const art = item.querySelector('.events-art');
        const picture = art ? art.querySelector('img') : null;
        // A picture that does not load gives way to the events photo.
        if (picture) {
            picture.addEventListener('error', () => {
                art.setAttribute('data-scene', 'events');
                art.setAttribute('data-photo', 'event');
                if (window.HavocUI && window.HavocUI.paintScenes) window.HavocUI.paintScenes(item);
            }, { once: true });
        } else if (window.HavocUI && typeof window.HavocUI.paintScenes === 'function') {
            window.HavocUI.paintScenes(item);
        }
        return item;
    }

    // What each section was last given, so a new language can draw it again.
    const drawn = new Map();        // section -> { events, today }

    function render(section, events, { today } = {}) {
        const list = section && section.querySelector ? section.querySelector('.events-list') : null;
        if (!list) return 0;
        drawn.set(section, { events: Array.isArray(events) ? events.slice() : [], today });
        const rows = shown(events, dayOf(today) || dayKey(new Date()));
        const none = list.querySelector('[data-events-none]');
        list.querySelectorAll('[data-event]').forEach((item) => item.remove());
        const items = rows.map(rowNode);
        if (none) none.before(...items);
        else list.append(...items);
        if (none) none.hidden = rows.length > 0;
        return rows.length;
    }

    // THE one place events come from. Nothing is on yet, so the list is empty.
    // When events live in the database this becomes one call there with the
    // member's date (it is handed { today }), answering the list described
    // above, and nothing else in this file or on the page changes.
    function load() {
        return Promise.resolve([]);
    }

    // The words a row composes go through i18n.js, which is deferred: nothing
    // is drawn before the page has been read.
    const ready = new Promise((resolve) => {
        if (document.readyState !== 'loading') resolve();
        else document.addEventListener('DOMContentLoaded', resolve, { once: true });
    });

    async function mount(section, { today } = {}) {
        const [events] = await Promise.all([load({ today }), ready]);
        return render(section, events, { today });
    }

    // A new language: every list again, for the dates' words. After i18n.js's
    // own listener, which runs later (it is deferred).
    document.addEventListener('languagechange', () => setTimeout(() => {
        drawn.forEach((list, section) => render(section, list.events, { today: list.today }));
    }));

    window.BroteinEvents = Object.freeze({ KINDS, load, render, mount });
})();
