// Settings: saving an account the intro made, account details, body stats,
// the subscription (with the free trial), the language and deleting the
// account, linked accounts (Instagram, YouTube, TikTok) and "Show my year
// on my profile" (js/profile-extras.js). Drawn in the HAVOC kit (css/havoc-settings.css): rows, a short
// hero for an account that is not saved yet, and sheets for the username and
// deleting. Light mode and accent colours are "coming soon": nothing here
// writes the saved theme or accent, so they are kept for later.
(function () {
    const db = window.broteinSupabase;
    const UI = window.HavocUI;
    const $ = (id) => document.getElementById(id);
    const CURRENT_USER_KEY = 'brotein_current_user';
    const COOLDOWN_DAYS = 14;
    const SAVED_MS = 2500;          // how long "Saved" stays by Body stats
    const STATS_DEBOUNCE_MS = 600;  // a burst of changes is saved once
    const LBS_PER_KG = 2.20462;
    const MAX_AGE = 120;

    let user = null;
    let profile = null;
    let referralRewardPending = false;
    const choice = { unit: 'kg', gender: 'male' };

    // ---- small helpers -----------------------------------------------------
    // Text this script composes is translated through i18n.js; text it
    // inserts as markup is escaped first.
    function t(text) {
        return window.BroteinI18n ? window.BroteinI18n.t(text) : text;
    }

    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    // Icons the shared set does not have.
    const LOCAL_ICONS = {
        at: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3.6"/><path d="M15.6 12v1.4a2.6 2.6 0 0 0 5.2 0V12a8.8 8.8 0 1 0-3.6 7.1"/></g></svg>',
        globe: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 3.5 5.3 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.3-3.5-8.5s1.1-6.1 3.5-8.5z"/></g></svg>'
    };
    function icon(name) {
        if (LOCAL_ICONS[name]) return LOCAL_ICONS[name];
        return UI ? UI.icon(name) : '';
    }
    function paintIcons(root) {
        (root || document).querySelectorAll('[data-set-icon]').forEach((el) => {
            el.innerHTML = icon(el.dataset.setIcon);
            el.removeAttribute('data-set-icon');
        });
    }

    // 26/10, or 26/10/2026 with the year.
    function dayMonth(date, withYear) {
        const day = String(date.getDate()).padStart(2, '0') + '/' + String(date.getMonth() + 1).padStart(2, '0');
        return withYear ? day + '/' + date.getFullYear() : day;
    }

    // A sentence with the date in it. Some languages end a short date with a
    // full stop (26. Okt.), so a sentence that ends on it would get two.
    function withDate(text, value) {
        return t(text).replace('{date}', dayMonth(new Date(value))).replace('..', '.');
    }

    // A one-line status: text and ok / bad.
    function status(id, message, kind) {
        const el = $(id);
        if (!el) return;
        el.textContent = message || '';
        el.classList.toggle('is-ok', kind === 'ok');
        el.classList.toggle('is-bad', kind === 'bad');
    }

    // A field error under its field (an icon and the words), or none.
    function fieldError(id, message) {
        const el = $(id);
        if (!el) return;
        const input = el.closest('.k-field')?.querySelector('.k-input');
        if (!message) {
            el.hidden = true;
            el.innerHTML = '';
            if (input) input.removeAttribute('aria-invalid');
            return;
        }
        el.innerHTML = icon('warning') + '<span>' + escapeHtml(t(message)) + '</span>';
        el.hidden = false;
        if (input) input.setAttribute('aria-invalid', 'true');
    }

    // HavocUI.toast runs t() itself; the fallback needs it done here.
    function toast(text) {
        if (UI) UI.toast(text);
        else if (window.BroteinToast) window.BroteinToast.show(t(text));
    }

    function openSheet(id) { if (UI) UI.openSheet(id); else $(id).hidden = false; }
    function closeSheet(id) { if (UI) UI.closeSheet(id); else $(id).hidden = true; }

    function pressSeg(id, value) {
        $(id).querySelectorAll('[data-value]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.value === value)));
    }

    // The localStorage mirror the tools read their prefilled stats from.
    function mirror(patch) {
        try {
            const current = JSON.parse(localStorage.getItem(CURRENT_USER_KEY) || 'null') || {};
            localStorage.setItem(CURRENT_USER_KEY, JSON.stringify({ ...current, ...patch, profile: { ...(current.profile || {}), ...(patch.profile || {}) }, loggedIn: true, guest: false }));
        } catch (error) {
            // Storage blocked: the database copy is the one that matters.
        }
    }

    function schemaOr(error, prefix, fnName) {
        return new RegExp('function .*' + fnName, 'i').test(error.message)
            ? 'The server needs the latest database update before this works (supabase/schema.sql).'
            : (prefix ? t(prefix) + error.message : error.message);
    }

    // ---- page states -------------------------------------------------------
    function showState(name) {
        $('set-loading').hidden = name !== 'loading';
        $('set-error').hidden = name !== 'error';
        $('set-body').hidden = name !== 'ready';
        $('set-me').hidden = name !== 'ready';
    }

    // ---- who you are -------------------------------------------------------
    function renderMe() {
        $('set-me-name').textContent = profile.name || user.user_metadata?.name || t('Athlete');
        $('set-me-handle').textContent = profile.username ? '@' + profile.username : '';
        // ranks.js only fills elements that are newly added to the page, and
        // marks the ones it has done; a fresh span makes it look (again).
        const fresh = document.createElement('span');
        fresh.id = 'set-me-rank';
        if (profile.username && window.BroteinRanks) {
            fresh.dataset.rank = profile.username;
            fresh.dataset.rankSep = ' · ';
        }
        $('set-me-rank').replaceWith(fresh);
    }

    // ---- account -----------------------------------------------------------
    // When the username may change again, or null if it may change now.
    function usernameUnlocksAt() {
        if (!profile.username || !profile.username_changed_at) return null;
        const at = new Date(profile.username_changed_at);
        if (Number.isNaN(at.getTime())) return null;
        at.setDate(at.getDate() + COOLDOWN_DAYS);
        return at > new Date() ? at : null;
    }

    function renderUsername() {
        const unlocks = usernameUnlocksAt();
        $('accountUsername').textContent = profile.username ? '@' + profile.username : 'No username yet';
        $('usernameNote').textContent = unlocks
            ? t('You can change it again on {date}.').replace('{date}', dayMonth(unlocks))
            : (profile.username ? 'This is how people find you.' : 'Pick one so people can find you.');
        $('usernameNote').classList.toggle('is-locked', Boolean(unlocks));
        $('usernameEdit').disabled = Boolean(unlocks);
        $('usernameEdit').textContent = profile.username ? 'Change' : 'Choose one';
    }

    function renderAccount() {
        const anonymous = Boolean(user.is_anonymous);
        $('accountEmail').textContent = anonymous ? 'Not saved yet' : (profile.email || user.email || 'No email');
        $('accountEmailEnd').hidden = !anonymous;
        renderUsername();
        $('accountSince').textContent = profile.created_at ? dayMonth(new Date(profile.created_at), true) : 'Unknown';
        renderMe();
        fillStats();
        renderExtras();
    }

    $('saveIt').addEventListener('click', (event) => {
        event.preventDefault();
        const hero = $('save-account');
        if (hero.hidden) return;
        hero.scrollIntoView({ block: 'start', behavior: UI && UI.reduced() ? 'auto' : 'smooth' });
        const first = hero.querySelector('[data-act="google"], .save-acct button, .save-acct input');
        if (first) setTimeout(() => first.focus({ preventScroll: true }), 300);
    });

    // ---- the username sheet -------------------------------------------------
    $('usernameEdit').addEventListener('click', () => {
        if (!profile) return;
        $('usernameInput').value = profile.username || '';
        fieldError('usernameStatus', '');
        openSheet('sheet-username');
        setTimeout(() => $('usernameInput').focus(), 60);
    });

    function usernameProblem(wanted) {
        if (typeof window.containsProfanity === 'function' && window.containsProfanity(wanted)) {
            return 'Choose a different username: inappropriate words are not allowed.';
        }
        if (!/^[A-Za-z0-9_]{3,30}$/.test(wanted)) return 'Use 3 to 30 letters, numbers or underscores.';
        if (profile.username && wanted.toLowerCase() === profile.username.toLowerCase()) return 'That is already your username.';
        return '';
    }

    $('usernameForm').addEventListener('submit', async function (event) {
        event.preventDefault();
        const wanted = $('usernameInput').value.trim().replace(/^@/, '');
        const problem = usernameProblem(wanted);
        fieldError('usernameStatus', problem);
        if (problem) { $('usernameInput').focus(); return; }
        const button = this.querySelector('button[type="submit"]');
        button.disabled = true;
        const { data, error } = await db.rpc('change_username', { p_username: wanted });
        button.disabled = false;
        if (error) {
            fieldError('usernameStatus', schemaOr(error, '', 'change_username'));
            return;
        }
        profile.username = (data && data.username) || wanted;
        profile.username_changed_at = (data && data.changed_at) || new Date().toISOString();
        mirror({ username: profile.username });
        renderUsername();
        renderMe();
        closeSheet('sheet-username');
        toast('Username saved.');
        window.BroteinXP?.claim();
    });

    // ---- body stats: each change saves itself -------------------------------
    function fillStats() {
        $('statWeight').value = profile.weight ?? '';
        $('statHeight').value = profile.height ?? '';
        $('statAge').value = profile.age ?? '';
        choice.unit = profile.weight_unit === 'lbs' ? 'lbs' : 'kg';
        choice.gender = profile.gender === 'female' ? 'female' : 'male';
        $('statWeightUnitLabel').textContent = choice.unit;
        pressSeg('statWeightUnit', choice.unit);
        pressSeg('statGender', choice.gender);
    }

    // A number field: empty is null, "80,5" is 80.5, anything else is an error.
    function readNumber(id, max) {
        const raw = $(id).value.trim();
        if (raw === '') return { value: null };
        if (!/^\d+([.,]\d+)?$/.test(raw)) return { error: 'Numbers only, please.' };
        const n = Number(raw.replace(',', '.'));
        if (!(n >= 0) || (max && n > max)) return { error: 'Numbers only, please.' };
        return { value: n };
    }

    const STAT_FIELDS = [
        { id: 'statWeight', err: 'statWeightErr' },
        { id: 'statHeight', err: 'statHeightErr' },
        { id: 'statAge', err: 'statAgeErr', max: MAX_AGE }
    ];

    // Every field checked; the payload only when all are good.
    function readStats() {
        let ok = true;
        const values = STAT_FIELDS.map((f) => {
            const r = readNumber(f.id, f.max);
            fieldError(f.err, r.error || '');
            if (r.error) ok = false;
            return r.value;
        });
        if (!ok) return null;
        return { weight: values[0], weight_unit: choice.unit, height: values[1], age: values[2], gender: choice.gender };
    }

    let statsTimer = null;
    let savedTimer = null;
    let statsQueue = Promise.resolve();

    function queueStatsSave() {
        clearTimeout(statsTimer);
        statsTimer = setTimeout(() => {
            statsTimer = null;
            const payload = readStats();
            if (!payload) { status('statsStatus', ''); return; }
            statsQueue = statsQueue.then(() => saveStats(payload));
        }, STATS_DEBOUNCE_MS);
    }

    async function saveStats(payload) {
        fieldError('statsErr', '');
        status('statsStatus', 'Saving');
        let error = null;
        try {
            ({ error } = await db.from('profiles').update(payload).eq('id', user.id));
        } catch (thrown) {
            error = thrown;
        }
        if (error) {
            status('statsStatus', '');
            fieldError('statsErr', error.message || 'Could not save. Check your connection, then try again.');
            return;
        }
        profile = { ...profile, ...payload };
        mirror({ profile: { weight: payload.weight ?? '', weightUnit: payload.weight_unit, height: payload.height ?? '', age: payload.age ?? '', gender: payload.gender } });
        status('statsStatus', 'Saved', 'ok');
        clearTimeout(savedTimer);
        savedTimer = setTimeout(() => status('statsStatus', ''), SAVED_MS);
        window.BroteinXP?.claim();
    }

    // A change still waiting when the page is left or the app is put away is
    // saved at once instead of being lost with the timer.
    function flushStatsSave() {
        if (statsTimer === null || !user) return;
        clearTimeout(statsTimer);
        statsTimer = null;
        const payload = readStats();
        if (payload) statsQueue = statsQueue.then(() => saveStats(payload));
    }

    $('statsForm').addEventListener('submit', (event) => { event.preventDefault(); queueStatsSave(); });
    window.addEventListener('pagehide', flushStatsSave);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') flushStatsSave();
    });
    STAT_FIELDS.forEach((f) => {
        // Typing saves after a short pause; leaving the field saves too.
        $(f.id).addEventListener('input', queueStatsSave);
        $(f.id).addEventListener('change', queueStatsSave);
        // A fixed field loses its error as soon as it reads right.
        $(f.id).addEventListener('input', () => {
            if (!$(f.err).hidden && !readNumber(f.id, f.max).error) fieldError(f.err, '');
        });
    });

    // kg <-> lbs turns the number in the field too, one decimal.
    $('statWeightUnit').addEventListener('k:change', (event) => {
        const unit = event.detail.value === 'lbs' ? 'lbs' : 'kg';
        if (unit === choice.unit) return;
        const r = readNumber('statWeight');
        if (!r.error && r.value !== null) {
            const next = unit === 'lbs' ? r.value * LBS_PER_KG : r.value / LBS_PER_KG;
            $('statWeight').value = String(Math.round(next * 10) / 10);
        }
        choice.unit = unit;
        $('statWeightUnitLabel').textContent = unit;
        queueStatsSave();
    });
    $('statGender').addEventListener('k:change', (event) => {
        choice.gender = event.detail.value === 'female' ? 'female' : 'male';
        queueStatsSave();
    });

    // The whole field is the tap target, not only the small label.
    ['statWeight', 'statHeight', 'statAge', 'languagePreference'].forEach((id) => {
        const field = $(id).closest('.k-field');
        field.addEventListener('click', (event) => {
            if (event.target.closest('input, select, button, a, label')) return;
            $(id).focus();
        });
    });

    // ---- subscription ------------------------------------------------------
    // BroteinPremium.state says which of four it is: 'trial' (the free week
    // the intro starts), 'premium', 'trial-over' (the free week has ended)
    // or 'free'. The price shown is the plan they picked, monthly or yearly.
    function renderPlan() {
        const state = window.BroteinPremium.state(profile);
        const premium = state === 'trial' || state === 'premium';
        const yearly = profile.premium_plan === 'yearly';
        const expiry = profile.premium_expires_at ? new Date(profile.premium_expires_at) : null;
        $('planChip').textContent = state === 'trial' ? 'Free trial' : premium ? 'Premium' : 'Free';
        $('planChip').classList.toggle('is-you', premium);
        $('set-plan').classList.toggle('is-lit', premium);
        $('planPrice').innerHTML = !premium
            ? '<b class="set-price is-free">$0</b>'
            : yearly
                ? '<b class="set-price"><span data-local-price data-usd-price="59.99">$59.99</span></b><span class="set-per">' + escapeHtml(t('a year')) + '</span>'
                : '<b class="set-price"><span data-local-price data-usd-price="7.99">$7.99</span></b><span class="set-per">' + escapeHtml(t('a month')) + '</span>';
        window.BroteinPrice?.refresh();
        if (state === 'trial') {
            const chose = yearly ? 'Free trial, ends {date}. You chose yearly.' : 'Free trial, ends {date}. You chose monthly.';
            $('planNote').innerHTML = escapeHtml(withDate(chose, window.BroteinPremium.trialEndsAt(profile))) +
                '<span class="plan-note-line">' + escapeHtml(t('Nothing is charged in this test build.')) + '</span>';
        } else if (state === 'trial-over') {
            // Ended early from here, the trial has no end date left to show.
            const ended = window.BroteinPremium.trialEndsAt(profile);
            $('planNote').textContent = ended
                ? withDate('Your free trial ended on {date}. Go Premium to build plans again.', ended)
                : 'Your free trial has ended. Go Premium to build plans again.';
        } else {
            $('planNote').textContent = premium
                ? referralRewardPending
                    ? 'Your current Premium is active. Your claimed 30-day referral reward will start when you end this Premium access.'
                    : expiry
                        ? t('Workout plans, food plans and PDFs are on. Premium access ends {date}.').replace('{date}', dayMonth(expiry, true))
                        : 'Workout plans, food plans and PDFs are on. Local price is an estimate; all transactions are processed in USD. Cancel any time.'
                : 'Everything you need to start. Premium adds a workout plan and a food plan built for you. All transactions are processed in USD.';
        }
        $('goPremium').hidden = premium;
        $('cancelPremium').hidden = !premium;
        $('cancelPremium').textContent = state === 'trial' ? 'Cancel trial' : 'Cancel Premium';
        window.BroteinNav?.setPremium(premium);
        mirror({
            package: premium ? 'PREMIUM' : 'FREE',
            premium_expires_at: profile.premium_expires_at || null
        });
    }

    async function askConfirm(message, opts) {
        if (window.BroteinUI && window.BroteinUI.confirm) return window.BroteinUI.confirm(message, opts);
        if (UI) return UI.confirm({ title: opts.title, body: message, confirm: opts.confirmLabel, cancel: 'Cancel', danger: opts.danger });
        return false;
    }

    $('cancelPremium').addEventListener('click', async function () {
        const trial = window.BroteinPremium.state(profile) === 'trial';
        const confirmMessage = trial
            ? 'End your free trial now? Premium switches off and the trial cannot be started again. Your plan stays.'
            : referralRewardPending
                ? 'End your current Premium access? Your claimed 30 free days will start immediately. Saved plans stay.'
                : 'Cancel Premium? Your saved plans stay, but you will not be able to build new ones.';
        if (!await askConfirm(confirmMessage, trial
            ? { title: 'Cancel trial', confirmLabel: 'End trial', danger: true }
            : { title: 'Cancel Premium', confirmLabel: 'Cancel Premium', danger: true })) return;
        this.disabled = true;
        const { error } = await db.rpc('cancel_premium');
        this.disabled = false;
        if (error) {
            status('planStatus', schemaOr(error, 'Could not cancel: ', 'cancel_premium'), 'bad');
            return;
        }
        const { data: refreshedProfile, error: refreshError } = await db.from('profiles')
            .select('package, premium_expires_at').eq('id', user.id).maybeSingle();
        if (refreshError || !refreshedProfile) {
            status('planStatus', t('Premium was updated, but its status could not be refreshed: ') + (refreshError?.message || t('Profile not found')), 'bad');
            return;
        }
        profile = { ...profile, package: refreshedProfile.package, premium_expires_at: refreshedProfile.premium_expires_at };
        const startedReferralReward = referralRewardPending && window.BroteinPremium.isActive(profile);
        referralRewardPending = false;
        // They ended the trial themselves, so Home need not tell them it is over (rail.js).
        if (trial) {
            try { localStorage.setItem('brotein_trial_over_seen:' + user.id, '1'); } catch (e) { /* no storage */ }
        }
        renderPlan();
        status('planStatus', startedReferralReward
            ? 'Your current Premium ended. Your free 30-day Premium reward is now active.'
            : trial ? 'Your trial has ended. Your plan stays.' : 'Premium is off. Thanks for trying it.', 'ok');
    });

    // ---- linked accounts and "Show my year" (js/profile-extras.js) ---------
    // Both need supabase/orange-migration.sql: before it the profile row has
    // no show_year, BroteinExtras.mine() says ready: false, and the rows say
    // "Coming soon" with their buttons off. An account that is not saved yet
    // cannot link (set_my_link refuses it), so it is told to save first.
    const Extras = window.BroteinExtras;
    let extras = { ready: false, links: {}, showYear: true };
    let linkSite = null;

    function siteName(site) {
        return (Extras && Extras.NAMES[site]) || site;
    }

    function accountUnsaved() {
        const account = window.BroteinAccount;
        return account ? account.state(user) !== 'saved' : Boolean(user && user.is_anonymous);
    }

    function renderLinkRow(row) {
        const site = row.dataset.site;
        const handle = extras.links[site] || '';
        const sub = row.querySelector('.set-link-sub');
        const button = row.querySelector('.set-link-btn');
        const unsaved = accountUnsaved();
        sub.textContent = !extras.ready ? t('Coming soon')
            : handle ? '@' + handle
                : unsaved ? t('Save your account first') : t('Not linked');
        sub.classList.toggle('is-linked', extras.ready && Boolean(handle));
        row.classList.toggle('is-soon', !extras.ready);
        button.disabled = !extras.ready || (!handle && unsaved);
        button.textContent = handle ? t('Unlink') : t('Link');
        button.classList.toggle('is-primary', !handle && !button.disabled);
        button.setAttribute('aria-label', t(handle ? 'Unlink {site}' : 'Link {site}').replace('{site}', siteName(site)));
    }

    function renderShowYear() {
        const toggle = $('showYear');
        toggle.disabled = !extras.ready;
        toggle.setAttribute('aria-checked', String(extras.ready ? extras.showYear : true));
        $('showYearSub').textContent = extras.ready
            ? t('Others see workouts per month, never your days or times.')
            : t('Coming soon');
        toggle.closest('.k-row').classList.toggle('is-soon', !extras.ready);
    }

    function renderExtras() {
        extras = Extras ? Extras.mine(profile) : { ready: false, links: {}, showYear: true };
        document.querySelectorAll('#linkList [data-site]').forEach(renderLinkRow);
        renderShowYear();
    }

    function openLinkSheet(site) {
        linkSite = site;
        $('sheet-link-title').textContent = t('Link {site}').replace('{site}', siteName(site));
        $('linkLabel').textContent = t('Your {site} handle').replace('{site}', siteName(site));
        $('linkInput').value = '';
        fieldError('linkStatus', '');
        openSheet('sheet-link');
        setTimeout(() => $('linkInput').focus(), 60);
    }

    async function saveLink(site, handle) {
        const result = await Extras.setLink(site, handle);
        if (!result.ok) {
            if (result.code === 'missing') { profile = withoutExtras(profile); renderExtras(); }
            return result;
        }
        profile = { ...profile, ['link_' + site]: result.handle };
        renderExtras();
        return result;
    }

    // The SQL was there at load but is gone now (rolled back): back to "Coming soon".
    function withoutExtras(row) {
        const copy = { ...row };
        ['show_year', 'link_instagram', 'link_youtube', 'link_tiktok'].forEach((key) => { delete copy[key]; });
        return copy;
    }

    async function unlink(site, button) {
        button.disabled = true;
        const result = await saveLink(site, '');
        if (!result.ok) {
            renderExtras();
            toast(result.code === 'missing' ? 'Coming soon' : result.message);
            return;
        }
        toast(t('{site} unlinked.').replace('{site}', siteName(site)));
    }

    $('linkList').addEventListener('click', (event) => {
        const button = event.target.closest('.set-link-btn');
        if (!button || button.disabled || !Extras || !profile) return;
        const site = button.closest('[data-site]').dataset.site;
        if (extras.links[site]) unlink(site, button);
        else openLinkSheet(site);
    });

    $('linkInput').addEventListener('input', () => {
        if (!$('linkStatus').hidden) fieldError('linkStatus', '');
    });

    $('linkForm').addEventListener('submit', async function (event) {
        event.preventDefault();
        if (!linkSite || !Extras) return;
        const value = $('linkInput').value;
        const early = Extras.check(linkSite, value);
        const problem = early.message || (early.handle ? '' : 'Enter your handle');
        fieldError('linkStatus', problem);
        if (problem) { $('linkInput').focus(); return; }
        const button = $('linkSave');
        button.disabled = true;
        const site = linkSite;
        const result = await saveLink(site, early.handle);
        button.disabled = false;
        if (!result.ok) {
            fieldError('linkStatus', result.message);
            return;
        }
        closeSheet('sheet-link');
        toast(t('{site} linked.').replace('{site}', siteName(site)));
    });

    // havoc-ui.js flips the switch and sends k:change; this saves it, and puts it back on a failure.
    $('showYear').addEventListener('k:change', async function (event) {
        if (!extras.ready || !Extras) { renderShowYear(); return; }
        const on = Boolean(event.detail && event.detail.on);
        this.disabled = true;
        const result = await Extras.setShowYear(on);
        this.disabled = false;
        if (!result.ok) {
            if (result.code === 'missing') profile = withoutExtras(profile);
            renderExtras();
            toast(result.code === 'missing' ? 'Coming soon' : 'Couldn’t save. Check your signal and try again.');
            return;
        }
        profile = { ...profile, show_year: on };
        extras = Extras.mine(profile);
        toast(on ? 'Your year shows on your profile.' : 'Your year is hidden from others.');
    });

    // ---- language ----------------------------------------------------------
    const languagePreference = $('languagePreference');
    if (window.BroteinAppearance) {
        const reflectLanguage = () => {
            languagePreference.value = window.BroteinAppearance.get().language;
        };
        languagePreference.addEventListener('change', async () => {
            const saved = await window.BroteinAppearance.set({ language: languagePreference.value });
            status('languageStatus', saved ? 'Language saved.' : 'Language saved on this device only.', saved ? 'ok' : 'bad');
        });
        document.addEventListener('languagechange', reflectLanguage);
        reflectLanguage();
    }

    // ---- deleting the account ----------------------------------------------
    function resetDelete() {
        $('deleteWord').value = '';
        $('deleteGo').disabled = true;
        status('deleteStatus', '');
    }
    $('deleteStart').addEventListener('click', () => {
        resetDelete();
        openSheet('sheet-delete');
        setTimeout(() => $('deleteWord').focus(), 60);
    });
    $('deleteCancel').addEventListener('click', () => {
        resetDelete();
        closeSheet('sheet-delete');
    });
    $('deleteWord').addEventListener('input', function () {
        $('deleteGo').disabled = this.value.trim() !== 'DELETE';
    });
    $('deleteConfirm').addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!user || $('deleteWord').value.trim() !== 'DELETE') return;
        const button = $('deleteGo');
        button.disabled = true;
        status('deleteStatus', 'Deleting your account');
        // Your photos are public files: remove them before the account goes.
        // Best effort: the account is deleted even if this fails.
        try {
            const { data: files } = await db.storage.from('avatars').list(user.id);
            if (files && files.length) await db.storage.from('avatars').remove(files.map((f) => `${user.id}/${f.name}`));
        } catch (error) {
            // Nothing to tidy, or no storage: carry on.
        }
        const { error } = await db.rpc('delete_my_account');
        if (error) {
            button.disabled = false;
            status('deleteStatus', schemaOr(error, 'Could not delete: ', 'delete_my_account'), 'bad');
            return;
        }
        try {
            localStorage.removeItem(CURRENT_USER_KEY);
            localStorage.removeItem('brotein_access_ok');
        } catch (e) { /* no storage */ }
        await db.auth.signOut().catch(() => {});
        window.location.href = '/index.html';
    });

    // ---- log out, for anyone who came here looking for it -------------------
    // The menu's Log out (rail.js, loaded after this file): it asks first, and
    // warns an account that is not saved yet.
    $('logoutBtn2').addEventListener('click', (event) => window.BroteinNav?.logOut(event));

    // ---- saving an account the intro made -----------------------------------
    // Until Google or an email is added, the account lives on this phone only,
    // so the short hero offering it comes first (the form is account.js's).
    // Back from Google or the email link, how it went shows at the top of the
    // hero, or, once the account is saved, under the page heading.
    function renderSaveAccount() {
        const account = window.BroteinAccount;
        if (!account) return;
        const unsaved = account.state(user) !== 'saved';
        $('save-account').hidden = !unsaved;
        document.body.classList.toggle('set-unsaved', unsaved);
        if (unsaved) {
            account.mountSaveForm($('saveAccountForm'), { context: 'settings', onDone: accountSaved });
            if (UI) UI.paintScenes($('save-account'));
        }
        const back = account.readReturn();
        if (!back) return;
        if (unsaved) {
            const line = document.createElement('p');
            line.className = 'set-return ' + (back.ok ? 'is-ok' : 'is-bad');
            line.setAttribute('role', 'status');
            line.innerHTML = icon(back.ok ? 'check' : 'warning') + '<span>' + escapeHtml(t(back.message)) + '</span>';
            $('saveAccountForm').before(line);
        } else {
            const banner = $('saveReturn');
            banner.classList.toggle('is-bad', !back.ok);
            banner.innerHTML = icon(back.ok ? 'check' : 'warning') + '<span>' + escapeHtml(t(back.message)) + '</span>';
            $('saveReturnWrap').hidden = false;
            setTimeout(() => banner.focus({ preventScroll: true }), 360);
        }
    }

    // Saved: the email row shows the address now. The hero keeps its done
    // line until the next visit, when it is not drawn at all.
    async function accountSaved() {
        const { data } = await db.auth.getUser();
        if (data && data.user) user = data.user;
        if (profile) renderAccount();
    }

    // ---- load --------------------------------------------------------------
    const domReady = new Promise((resolve) => {
        if (document.readyState !== 'loading') resolve();
        else document.addEventListener('DOMContentLoaded', resolve, { once: true });
    });
    // The subscription line and the username note have a date in them: drawn
    // again in a new language, after i18n.js's own languagechange listener.
    document.addEventListener('languagechange', () => setTimeout(() => {
        if (!profile) return;
        renderPlan();
        renderUsername();
        renderExtras();
    }));

    async function loadProfile() {
        showState('loading');
        // Doesn't need the profile, so ask now instead of after it.
        const rewardRequest = db.rpc('my_referral_reward_status').then((r) => r, (error) => ({ error }));
        let data = null;
        let error = null;
        try {
            ({ data, error } = await db.from('profiles').select('*').eq('id', user.id).maybeSingle());
        } catch (thrown) {
            error = thrown;
        }
        if (error) {
            console.warn('Could not load the settings profile:', error.message || error);
            showState('error');
            return;
        }
        profile = data || {};
        // The way into the admin panel, now that the profile page's menu is gone.
        $('adminCard').hidden = !profile.is_admin;
        renderAccount();
        status('planStatus', '');
        const { data: rewardData, error: rewardError } = await rewardRequest;
        if (rewardError) {
            status('planStatus', t('Could not load referral reward status: ') + rewardError.message, 'bad');
        } else {
            referralRewardPending = Boolean((rewardData || [])[0]?.reward_pending);
        }
        renderPlan();
        showState('ready');
        if (location.hash) {
            let target = null;
            try { target = document.querySelector(location.hash); } catch (e) { target = null; }
            if (target && !target.hidden) target.scrollIntoView({ block: 'start' });
        }
    }

    $('set-retry').addEventListener('click', () => { if (user) loadProfile(); });

    async function start() {
        paintIcons(document);
        if (!db) return;
        const { data: { session } } = await db.auth.getSession();
        if (!session) return;   // gate.js is already sending them to log in
        user = session.user;
        // i18n.js is deferred and some lines here have a date or a message
        // filled in, so nothing is drawn before it has run (it runs before
        // DOMContentLoaded).
        await domReady;
        renderSaveAccount();
        await loadProfile();
    }

    start();
})();
