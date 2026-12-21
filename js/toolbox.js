// Tools (html/toolbox.html): the hub the dock's Tools place opens.
// - each row gets its icon and a chevron (data-icon names a FL_ICON)
// - Save your account, Go Premium and Admin panel show when the rail shows
//   them (rail.js decides; this page only follows its links)
// - Log out is the rail's own (BroteinNav.logOut: the same confirm sheets)
// - the hero names the plan: days a week and the goal, from workout_plans
(function () {
    'use strict';

    const UI = window.HavocUI;
    const $ = (id) => document.getElementById(id);
    const t = (text) => (UI ? UI.t(text) : text);

    function paintIcons() {
        if (!window.FL_ICON) return;
        document.querySelectorAll('.tb .k-row[data-icon]').forEach((row) => {
            if (row.querySelector('.k-row-icon')) return;
            const lead = document.createElement('span');
            lead.className = 'k-row-icon tb-bubble';
            lead.innerHTML = window.FL_ICON(row.dataset.icon);
            row.prepend(lead);
            const end = document.createElement('span');
            end.className = 'k-row-end';
            end.innerHTML = window.FL_ICON('chev-right');
            row.append(end);
        });
    }

    // Shows a row of this page while the rail shows its link.
    function follow(rowId, railSelector) {
        const row = $(rowId);
        if (!row) return;
        const sync = () => {
            const link = document.querySelector(railSelector);
            row.hidden = !link || link.hidden;
        };
        sync();
        const rail = document.querySelector('.rail');
        if (rail && 'MutationObserver' in window) {
            new MutationObserver(sync).observe(rail, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
        }
    }

    function wireLogout() {
        const button = $('tbLogout');
        if (!button) return;
        button.addEventListener('click', (event) => {
            if (window.BroteinNav && typeof window.BroteinNav.logOut === 'function') {
                window.BroteinNav.logOut(event);
                return;
            }
            const railButton = $('logoutBtn');
            if (railButton) railButton.click();
        });
    }

    const GOALS = {
        muscle: 'Building muscle',
        loss: 'Losing fat',
        strength: 'Getting stronger',
        health: 'Staying healthy',
        custom: 'Your own plan'
    };

    async function paintPlan() {
        const db = window.broteinSupabase;
        const kicker = $('tbKicker');
        const line = $('tbLine');
        const cta = $('tbPlanCta');
        if (!db || !kicker || !line) return;
        try {
            const { data: auth } = await db.auth.getSession();
            const user = auth && auth.session && auth.session.user;
            if (!user) return;
            const { data, error } = await db.from('workout_plans').select('goal, days').eq('user_id', user.id).maybeSingle();
            if (error) {
                console.warn('Could not load the workout plan for Tools:', error.message);
                return;
            }
            if (!data) {
                kicker.textContent = t('No plan yet');
                line.textContent = t('Answer a few questions and get a training week built around you.');
                if (cta) cta.textContent = t('Build my plan');
                return;
            }
            const days = Number(data.days);
            kicker.textContent = Number.isFinite(days) && days > 0
                ? t('Your plan') + ', ' + days + ' ' + t(days === 1 ? 'day a week' : 'days a week')
                : t('Your plan');
            if (GOALS[data.goal]) line.textContent = t(GOALS[data.goal]) + '.';
        } catch (error) {
            console.warn('Could not load the workout plan for Tools:', error && error.message);
        }
    }

    function start() {
        paintIcons();
        follow('tbSave', '#saveAccountLink');
        follow('tbPremium', '#upgradeLink');
        follow('tbAdmin', '#adminLink');
        wireLogout();
        paintPlan();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
