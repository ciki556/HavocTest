// The plan's week as a row of day circles (plan.html's built week, my-plans.html's This week).
// A training day is a white circle with its session number, a rest day a card circle with a
// dash; today gets an orange ring. Decorative: the day cards under it say the same in words,
// so the row is aria-hidden. Styles: css/havoc-plans.css (.pl-weekrow).
//
//   BroteinPlanWeek.html(days) -> markup
//   days = [{ letter: 'M', session: 2 | 0 (rest), today: bool, date: '26' (optional) }]
(function () {
    'use strict';

    function esc(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    // One narrow weekday letter in the page's language, Monday first.
    function letter(index, lang) {
        const monday = new Date(2024, 0, 1 + index);   // 1 January 2024 was a Monday
        const code = !lang || lang === 'en' ? 'en-GB' : lang;
        return new Intl.DateTimeFormat(code, { weekday: 'narrow' }).format(monday);
    }

    function dayHtml(day) {
        const session = Number(day.session) || 0;
        const classes = ['k-week-day', session ? 'is-session' : 'is-rest'];
        if (day.today) classes.push('is-today');
        const inner = session ? esc(session) : '<i class="k-day-dash"></i>';
        return `<li class="${classes.join(' ')}">` +
            (day.date ? `<span class="k-week-num">${esc(day.date)}</span>` : '') +
            `<span class="k-day">${inner}</span><span class="k-week-let">${esc(day.letter)}</span></li>`;
    }

    function html(days) {
        if (!Array.isArray(days) || !days.length) return '';
        return `<ol class="k-week pl-weekrow" aria-hidden="true" data-no-translate>${days.map(dayHtml).join('')}</ol>`;
    }

    window.BroteinPlanWeek = { html, letter };
})();
