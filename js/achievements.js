// The full achievement list, yours or someone else's. The profile only shows
// the three most recent and links here for the rest.
(function () {
    const db = window.broteinSupabase;
    const $ = (id) => document.getElementById(id);
    const VIOLET = document.documentElement.dataset.look === 'violet';

    // The violet look's medals, by achievement key: the badges the profile's
    // trophy case wears (profile-page.js), so a trophy looks the same on both.
    const MEDALS = {
        streak_7: 'fire', streak_30: 'fire', streak_100: 'fire', streak_365: 'fire',
        workouts_10: 'barbell', workouts_100: 'trophy',
        two_full_weeks: 'calendar-check', perfect_month: 'calendar-check',
        first_workout_plan: 'sparkle', first_food_plan: 'fork-knife', both_plans: 'fork-knife',
        first_weight: 'scales', weight_4_weeks: 'scales', meals_tracked: 'bowl-food',
        rated_5_gyms: 'star', favourite_gym: 'map-pin', variety_3_goals: 'shuffle',
        profile_complete: 'user-circle', supporter: 'heart', one_year: 'cake',
        comeback: 'arrow-counter-clockwise', shield_saved: 'shield-check'
    };
    const REPEAT_ICONS = ['barbell', 'calendar-check', 'check-circle'];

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
        const dayMonth = String(date.getDate()).padStart(2, '0') + '/' + String(date.getMonth() + 1).padStart(2, '0');
        // The violet look writes this year's dates as the profile does (05/10), older ones with the year.
        if (VIOLET && date.getFullYear() === new Date().getFullYear()) return dayMonth;
        return dayMonth + '/' + date.getFullYear();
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

    // ---- the violet look ----
    // Earned: a tile each, the medal in violet, the day it was won and its XP.
    // Still to earn and Earn again: a row each, the medal on a quiet tile.
    function medalHtml(icon, kind) {
        return `<span class="vt-medal${kind ? ` is-${kind}` : ''}" aria-hidden="true"><i class="ph ph-${icon}"></i>${kind === 'locked' ? LOCK : ''}</span>`;
    }

    function violetEarned(item) {
        return `<div class="ach vt-ach is-earned">
            ${medalHtml(MEDALS[item.key] || 'trophy', 'earned')}
            <b>${escapeHtml(item.title)}</b>
            <span class="ach-note">${escapeHtml(item.note)}</span>
            <span class="vt-ach-foot">${item.at ? `<span class="ach-when">${escapeHtml(whenLabel(item.at))}</span>` : ''}<span class="vx-pill is-xp">+${item.xp} XP</span></span>
        </div>`;
    }

    function violetRow(item, icon, kind, note) {
        return `<div class="ach vt-ach-row is-${kind}">
            ${medalHtml(icon, kind)}
            <span class="vt-ach-t"><b>${escapeHtml(item.title)}</b><small>${note}</small></span>
            <em>+${item.xp} XP</em>
        </div>`;
    }

    function violetLists(earned, locked) {
        $('earnedGrid').innerHTML = earned.map(violetEarned).join('');
        $('lockedGrid').innerHTML = locked.map((item) => violetRow(item, MEDALS[item.key] || 'trophy', 'locked', escapeHtml(item.note))).join('');
        $('repeatGrid').innerHTML = catalogue('REPEATABLE').map((item, i) =>
            violetRow(item, REPEAT_ICONS[i] || 'lightning', 'repeat', `${escapeHtml(item.note)}. <span class="vt-every">${escapeHtml(cap(item.every))}</span>`)).join('');
        // The count beside each heading.
        [['earnedHeading', earned.length], ['lockedHeading', locked.length]].forEach(([id, n]) => {
            const heading = $(id);
            heading.querySelector('.vt-count')?.remove();
            if (n) heading.insertAdjacentHTML('beforeend', `<small class="vt-count" data-no-translate>${n}</small>`);
        });
    }

    function cap(text) {
        const s = String(text ?? '');
        return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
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
            $('backLink').setAttribute('href', `/html/profile.html?u=${encodeURIComponent(person.username)}`);
            $('backLink').textContent = 'Back to their profile';
        } else {
            $('pageTitle').textContent = 'Your achievements';
            $('whose').textContent = '';
            $('backLink').setAttribute('href', '/html/dashboard.html');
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

        if (VIOLET) {
            // The tally: the count large beside a violet trophy, the XP under the bar.
            // "of {n}" is translated as a whole (i18n.js matches whole strings);
            // i18n.js is deferred, so a list drawn before it ran is redrawn once it has.
            const tally = () => {
                const ofTotal = window.BroteinI18n ? window.BroteinI18n.t('of {n}') : 'of {n}';
                $('tallyCount').innerHTML = `${earned.length}<small> ${escapeHtml(ofTotal.replace('{n}', all.length))}</small>`;
            };
            tally();
            if (!window.BroteinI18n) document.addEventListener('DOMContentLoaded', tally, { once: true });
            if (!document.querySelector('.tally .vt-medal')) $('tallyCount').parentElement.insertAdjacentHTML('beforebegin', medalHtml('trophy', 'earned'));
            violetLists(earned, locked);
        }

        show('listCard');
    }

    async function start() {
        if (!db) return show('guestCard');

        const { data: { session } } = await db.auth.getSession();
        if (!session) return show('guestCard');

        // Pay out anything newly earned (e.g. one_year) before showing the list.
        if (!wanted) await window.BroteinXP?.claim();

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
