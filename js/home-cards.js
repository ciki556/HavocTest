// Home's orange cards (HAVOC orange, B1): the rank card under the greeting
// and its chip in the compact bar, the streak card (gray until today is done,
// then fire, then orange) with its lines, and the private "Your month".
// home.js owns the data and asks; this file only draws. Load after ranks.js,
// streak.js and month-calendar.js, before home.js.
//
//   HomeCards.rank(card, chip, status, rank)   draws both from
//            BroteinRanks.status(); returns the state drawn ('' for none)
//   HomeCards.rankCountUp(card, from, to, status)   the RP count after a workout
//   HomeCards.streak(holder, s, {planned, lines})   the streak card and its
//            lines; returns the .sf-card
//   HomeCards.streakChip(chip, s, lit)        the compact bar's flame chip
//   HomeCards.month(el, opts)                 BroteinMonth.mount once, update after
(function () {
    'use strict';

    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);
    const fill = (template, values) => t(template).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const icon = (name, cls) => (window.FL_ICON ? window.FL_ICON(name, cls) : '');
    const lang = () => (window.BroteinI18n ? window.BroteinI18n.getLanguage() : undefined);
    const fmtNum = (n) => Math.max(0, Math.round(Number(n) || 0)).toLocaleString(lang());
    // "8 RP" never breaks between the number and RP (no lone "RP." on a line).
    const keepRp = (text) => text.replace(/(\d) RP\b/g, '$1\u00A0RP');
    const PERCENT = 100;
    const MIN_BAR = 0.04;   // a bar with a sliver of fill still shows it

    // ---- the rank card -------------------------------------------------------
    // Placed: the badge, "Gold II", your RP on a chip, "260 RP to Gold I" and
    // a bar over the division band. Locked: a lock, "Ranked", when it opens.
    // Unplaced: "Unranked", the placement workouts done and still to do.
    function rankSub(status, rank) {
        if (status.state === 'locked') return status.value ? fill('Opens {when}', { when: status.value }) : t('The lifts you log now set your first rank.');
        if (status.state === 'unplaced') {
            const needed = Math.round(Number(rank && rank.rules && rank.rules.placement)) || 0;
            return needed ? fill('After {n} workouts your first rank is set from your lifts.', { n: needed }) : '';
        }
        if (status.need > 0 && status.nextLabel) return keepRp(fill('{n} RP to {next}', { n: fmtNum(status.need), next: status.nextLabel }));
        const perWorkout = Math.round(Number(rank && rank.rules && rank.rules.workout_sets)) || 0;
        return perWorkout ? keepRp(fill('Every logged workout adds {n} RP.', { n: perWorkout })) : '';
    }
    function rankArt(status) {
        const ranks = window.BroteinRanks;
        if (status.state === 'placed' && ranks && status.rank !== 'unranked') {
            return `<img class="k-rank-art" src="${escapeHtml(ranks.badgeUrl(status.rank, true))}" alt="" width="46" height="46" decoding="async">`;
        }
        return `<span class="k-bubble hb-rank-mark" aria-hidden="true">${icon(status.state === 'locked' ? 'lock' : 'chart')}</span>`;
    }
    function rankPoints(status) {
        if (status.state === 'placed') {
            const html = String(status.valueHtml || escapeHtml(status.value || '')).replace('<b>', '<b data-rp-num>');
            return `<span class="k-points hb-rank-rp" id="rkRp">${icon('star')}<span>${html}</span></span>`;
        }
        return status.state === 'unplaced' && status.value ? `<span class="k-points hb-rank-rp">${escapeHtml(status.value)}</span>` : '';
    }
    function rankCardHtml(status, rank) {
        const share = Math.min(1, Math.max(status.state === 'placed' ? MIN_BAR : 0, Number(status.fill) || 0));
        const pct = Math.round(share * PERCENT);
        const name = status.state === 'placed' ? String(status.labelHtml || escapeHtml(status.title)) : escapeHtml(status.title);
        const sub = rankSub(status, rank);
        const toward = status.state === 'placed' && status.nextLabel ? fill('Progress to {next}', { next: status.nextLabel }) : t('Progress');
        return rankArt(status)
            + '<span class="k-rank-main">'
            + `<span class="k-rank-top"><span class="k-rank-name">${name}</span>${rankPoints(status)}</span>`
            + (sub ? `<span class="k-rank-sub" id="rkToNext">${escapeHtml(sub)}</span>` : '')
            + `<span class="k-progress is-thin bar" id="rkBar" role="progressbar" aria-label="${escapeHtml(toward)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${(share * PERCENT).toFixed(3)}%"></i></span>`
            + '</span>';
    }
    function rankChipHtml(status) {
        const ranks = window.BroteinRanks;
        const mark = status.state === 'placed' && ranks
            ? ranks.badgeHtml(status.rank, { width: 22, height: 22, cls: 'hb-chip-badge' })
            : icon(status.state === 'locked' ? 'lock' : 'chart');
        const words = status.state === 'placed' ? String(status.label || status.title) : String(status.title);
        return `${mark}<span>${escapeHtml(words)}</span>`;
    }

    let rankDrawn = '';
    function rank(card, chip, status, mine) {
        const ok = status && ['placed', 'locked', 'unplaced'].includes(status.state);
        const html = ok ? rankCardHtml(status, mine) : '';
        const label = ok ? `${[status.state === 'placed' ? status.label : status.title, status.value].filter(Boolean).join(', ')}. ${t('Open Ranked')}` : '';
        const key = [html, label].join('\n');
        if (key === rankDrawn) return ok ? status.state : '';
        rankDrawn = key;
        [card, chip].forEach((el) => {
            if (!el) return;
            el.hidden = !ok;
            if (!ok) return;
            el.classList.remove('is-placed', 'is-locked', 'is-unplaced');
            el.classList.add(`is-${status.state}`);
            el.setAttribute('aria-label', label);
        });
        if (ok) {
            card.innerHTML = html;
            if (chip) chip.innerHTML = rankChipHtml(status);
        }
        return ok ? status.state : '';
    }

    // After a finished workout: the RP counts up on the card and the bar
    // fills across the division band (rp-countup).
    function rankCountUp(card, from, to, status) {
        if (!window.HM || !card) return;
        const band = status && status.band;
        const floor = band ? Number(band.from) : Math.min(from, to);
        const ceil = band ? Math.max(Number(band.to), to) : Math.max(from, to);
        window.HM.play('rp-countup', card, {
            from, to, floor, ceil, step: 0,
            num: card.querySelector('[data-rp-num]'), bar: card.querySelector('#rkBar'), label: card.querySelector('#rkToNext')
        });
    }

    // ---- the streak card -------------------------------------------------------
    // BroteinStreak.cardHtml draws the card; under it the lines Home has always
    // had: what today asks (a risk), how a streak starts, and the RP line.
    function linesHtml(lines) {
        const list = (lines || []).filter((line) => line && line.text);
        if (!list.length) return '';
        return '<ul class="hb-streak-lines" role="list">' + list.map((line) => {
            const body = `${icon(line.icon, 'ic-sm')}<span>${line.lead ? `<b>${escapeHtml(line.lead)}</b>${line.text !== line.lead ? '. ' + escapeHtml(line.text) : ''}` : escapeHtml(line.text)}</span>`;
            return line.href
                ? `<li><a class="hb-streak-line${line.quiet ? ' is-quiet' : ''}" href="${escapeHtml(line.href)}" data-no-translate>${body}</a></li>`
                : `<li><p class="hb-streak-line${line.quiet ? ' is-quiet' : ''}" data-no-translate>${body}</p></li>`;
        }).join('') + '</ul>';
    }
    function streak(holder, s, { planned, lines } = {}) {
        if (!holder || !window.BroteinStreak || typeof window.BroteinStreak.cardHtml !== 'function') return null;
        holder.innerHTML = window.BroteinStreak.cardHtml(s, { planned }) + linesHtml(lines);
        holder.hidden = false;
        const card = holder.querySelector('.sf-card');
        if (!card) return null;
        // The card opens the streak sheet: one button over it.
        card.setAttribute('role', 'group');
        card.setAttribute('aria-label', t('Your streak'));
        card.insertAdjacentHTML('beforeend', `<button type="button" class="hb-streak-open" data-streak-open aria-haspopup="dialog" aria-label="${escapeHtml(fill('{n} day streak', { n: Number(s.current) || 0 }) + '. ' + t('What each day means'))}"></button>`);
        if (window.StreakFire) {
            const current = Number(s.current) || 0;
            if (s.today === 'done') window.StreakFire.lit(card, { num: current });
            else window.StreakFire.gray(card, { num: current });
        }
        return card;
    }

    // The compact bar's chip: gray in the morning, orange once today is kept.
    function streakChip(chip, s, lit, n) {
        if (!chip) return;
        const current = n != null ? n : Number(s && s.current) || 0;
        chip.hidden = !s || (!current && !lit);
        chip.classList.toggle('is-gray', !lit);
        chip.classList.toggle('is-lit', Boolean(lit));
        const flame = chip.querySelector('#barFlame');
        if (flame && !flame.innerHTML) flame.innerHTML = icon('flame');
        const count = chip.querySelector('#barCount');
        if (count) count.textContent = String(current);
        chip.setAttribute('aria-label', fill('{n}-day streak. What each day means', { n: current }));
    }

    // ---- your month ----------------------------------------------------------------
    let monthView = null;
    function month(el, opts) {
        if (!el || !window.BroteinMonth) return null;
        if (monthView) monthView.update(opts);
        else monthView = window.BroteinMonth.mount(el, opts);
        return monthView;
    }

    window.HomeCards = Object.freeze({ rank, rankCountUp, streak, streakChip, month });
})();
