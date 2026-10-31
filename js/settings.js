// Settings: saving an account the intro made, account details, body stats,
// the subscription (with the free trial) and deleting the account. Theme and
// accent are handled by ui.js and appearance.js; this file only fills in and
// saves the rest.
(function () {
    const db = window.broteinSupabase;
    // The violet look writes dates as DD/MM and puts Appearance (only the
    // language works there) after the subscription; the default look keeps its own.
    const VIOLET = document.documentElement.dataset.look === 'violet';

    // The same list registration uses (login.html), as whole words.
    const $ = (id) => document.getElementById(id);
    // Moved in the page, not only on screen, so Tab follows what is seen.
    if (VIOLET && $('appearance') && $('subscription')) $('subscription').after($('appearance'));
    const CURRENT_USER_KEY = 'brotein_current_user';

    let user = null;
    let profile = null;
    let referralRewardPending = false;
    let customAccentReady = false;
    let customAccentBeforeOpen = null;
    const choice = { unit: 'kg', gender: 'male' };
    const appearance = window.BroteinAppearance;

    async function saveCustomAccent() {
        if (!hasPremium()) return;
        const current = appearance.get();
        const saved = await appearance.set({ accent: 'custom', customAccent: current.customAccent });
        status('customAccentStatus', saved
            ? 'Custom accent saved to your account.'
            : 'Custom accent is active on this device but could not be saved to your account.',
        saved ? 'ok' : 'bad');
    }

    function hasPremium() {
        return Boolean(profile && window.BroteinPremium.isActive(profile));
    }

    // Text this script composes is translated through i18n.js; text it
    // inserts as markup is escaped first.
    function t(text) {
        return window.BroteinI18n ? window.BroteinI18n.t(text) : text;
    }

    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    }

    // 26/10, or 26/10/2026 with the year.
    function dayMonth(date, withYear) {
        const day = String(date.getDate()).padStart(2, '0') + '/' + String(date.getMonth() + 1).padStart(2, '0');
        return withYear ? day + '/' + date.getFullYear() : day;
    }

    function shortDate(value) {
        if (VIOLET) return dayMonth(new Date(value));
        return new Date(value).toLocaleDateString(window.BroteinI18n?.getLanguage() || 'en', { month: 'short', day: 'numeric' });
    }

    // A sentence with the date in it. Some languages end a short date with a
    // full stop (26. Okt.), so a sentence that ends on it would get two.
    function withDate(text, value) {
        return t(text).replace('{date}', shortDate(value)).replace('..', '.');
    }

    function reflectCustomAccent() {
        if (!customAccentReady || !appearance) return;
        const premium = hasPremium();
        const current = appearance.get();
        if (!premium && current.accent === 'custom') {
            appearance.set({ accent: 'orange' });
        }
        const selected = appearance.get();
        $('customAccentColor').disabled = !premium;
        $('customAccentSelect').setAttribute('aria-disabled', String(!premium));
        $('customAccentSelect').setAttribute('aria-pressed', String(selected.accent === 'custom'));
        $('customAccentSelect').style.setProperty('--sw', selected.customAccent);
        if ($('customAccentColor').value.toLowerCase() !== selected.customAccent.toLowerCase()) {
            $('customAccentColor').value = selected.customAccent;
        }
        $('customAccentLock').hidden = premium;
        $('customAccentNote').hidden = premium;
    }

    function closeCustomAccentPicker() {
        $('customAccentPicker').hidden = true;
        $('customAccentSelect').setAttribute('aria-expanded', 'false');
    }

    $('customAccentSelect').addEventListener('click', function () {
        if (!hasPremium()) {
            $('customAccentNote').hidden = false;
            return;
        }
        if ($('customAccentPicker').hidden) customAccentBeforeOpen = appearance.get().customAccent;
        $('customAccentPicker').hidden = false;
        this.setAttribute('aria-expanded', 'true');
        appearance.previewCustomAccent(appearance.get().customAccent);
        status('customAccentStatus', 'Choose a colour, then close the picker to save it to your account.');
    });
    $('customAccentClose').addEventListener('click', async function () {
        closeCustomAccentPicker();
        customAccentBeforeOpen = null;
        $('customAccentSelect').focus();
        await saveCustomAccent();
    });
    document.addEventListener('click', function (event) {
        if (!event.target.closest('[data-accent-pick]')) return;
        if (!$('customAccentPicker').hidden && customAccentBeforeOpen) {
            appearance.previewCustomAccent(customAccentBeforeOpen);
        }
        customAccentBeforeOpen = null;
        closeCustomAccentPicker();
    });
    $('customAccentColor').addEventListener('input', function () {
        if (!hasPremium()) return;
        appearance.previewCustomAccent(this.value);
        status('customAccentStatus', '');
    });
    document.addEventListener('themechange', reflectCustomAccent);

    // ---- language (moved here from the profile page) -----------------------
    const languagePreference = $('languagePreference');
    if (languagePreference && window.BroteinAppearance) {
        const reflectLanguage = () => {
            languagePreference.value = window.BroteinAppearance.get().language;
        };
        languagePreference.addEventListener('change', async () => {
            const saved = await window.BroteinAppearance.set({ language: languagePreference.value });
            const status = $('languageStatus');
            status.textContent = saved ? 'Language saved.' : 'Language saved on this device only.';
            status.className = 'status ' + (saved ? 'ok' : 'bad');
        });
        document.addEventListener('languagechange', reflectLanguage);
        reflectLanguage();
    }

    function status(id, message, kind) {
        const el = $(id);
        el.textContent = message || '';
        el.className = 'status' + (kind ? ' ' + kind : '');
        if (id === 'statsStatus') el.style.margin = '0';
    }

    function setChoice(group, key, value) {
        choice[key] = value;
        document.querySelectorAll('#' + group + ' [data-v]').forEach((b) => {
            const on = b.dataset.v === value;
            b.classList.toggle('on', on);
            b.setAttribute('aria-checked', on ? 'true' : 'false');
        });
    }
    $('statWeightUnit').addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) setChoice('statWeightUnit', 'unit', b.dataset.v); });
    $('statGender').addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) setChoice('statGender', 'gender', b.dataset.v); });

    // The localStorage mirror the tools read their prefilled stats from.
    function mirror(patch) {
        try {
            const current = JSON.parse(localStorage.getItem(CURRENT_USER_KEY) || 'null') || {};
            localStorage.setItem(CURRENT_USER_KEY, JSON.stringify({ ...current, ...patch, profile: { ...(current.profile || {}), ...(patch.profile || {}) }, loggedIn: true, guest: false }));
        } catch (error) {
            // Storage blocked: the database copy is the one that matters.
        }
    }

    // ---- account ----------------------------------------------------------
    const COOLDOWN_DAYS = 14;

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
            ? 'You can change it again on ' + (VIOLET ? dayMonth(unlocks) : unlocks.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })) + '.'
            : (profile.username ? 'This is how people find you.' : 'Pick one so people can find you.');
        $('usernameEdit').disabled = Boolean(unlocks);
        $('usernameEdit').textContent = profile.username ? 'Change' : 'Choose one';
    }

    $('usernameEdit').addEventListener('click', () => {
        $('usernameForm').hidden = false;
        $('usernameEdit').hidden = true;
        $('usernameInput').value = profile.username || '';
        $('usernameInput').focus();
        status('usernameStatus', '');
    });
    $('usernameCancel').addEventListener('click', () => {
        $('usernameForm').hidden = true;
        $('usernameEdit').hidden = false;
    });
    $('usernameForm').addEventListener('submit', async function (event) {
        event.preventDefault();
        const wanted = $('usernameInput').value.trim();
        if (containsProfanity(wanted)) {
            status('usernameStatus', 'Choose a different username: inappropriate words are not allowed.', 'bad');
            return;
        }
        if (!/^[A-Za-z0-9_]{3,30}$/.test(wanted)) {
            status('usernameStatus', 'Use 3 to 30 letters, numbers or underscores.', 'bad');
            return;
        }
        if (profile.username && wanted.toLowerCase() === profile.username.toLowerCase()) {
            status('usernameStatus', 'That is already your username.', 'bad');
            return;
        }
        const button = this.querySelector('button[type="submit"]');
        button.disabled = true;
        const { data, error } = await db.rpc('change_username', { p_username: wanted });
        button.disabled = false;
        if (error) {
            status('usernameStatus', /function .*change_username/i.test(error.message)
                ? 'The server needs the latest database update before this works (supabase/schema.sql).'
                : error.message, 'bad');
            return;
        }
        profile.username = (data && data.username) || wanted;
        profile.username_changed_at = (data && data.changed_at) || new Date().toISOString();
        mirror({ username: profile.username });
        renderUsername();
        $('usernameForm').hidden = true;
        $('usernameEdit').hidden = false;
        status('statsStatus', '');
        window.BroteinXP?.claim();
    });

    function renderAccount() {
        if (user.is_anonymous) {
            $('accountEmail').innerHTML = 'Not saved yet <a class="save-it" href="#save-account">Save it</a>';
        } else {
            $('accountEmail').textContent = profile.email || user.email || 'No email';
        }
        renderUsername();
        $('accountSince').textContent = profile.created_at
            ? (VIOLET ? dayMonth(new Date(profile.created_at), true) : new Date(profile.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }))
            : 'Unknown';

        $('statWeight').value = profile.weight ?? '';
        $('statHeight').value = profile.height ?? '';
        $('statAge').value = profile.age ?? '';
        setChoice('statWeightUnit', 'unit', profile.weight_unit || 'kg');
        setChoice('statGender', 'gender', profile.gender || 'male');
    }

    $('statsForm').addEventListener('submit', async function (event) {
        event.preventDefault();
        const number = (id) => { const v = $(id).value; return v === '' ? null : Number(v); };
        const payload = { weight: number('statWeight'), weight_unit: choice.unit, height: number('statHeight'), age: number('statAge'), gender: choice.gender };
        if ([payload.weight, payload.height, payload.age].some((n) => n !== null && !(n >= 0))) {
            status('statsStatus', 'Numbers only, please.', 'bad');
            return;
        }
        const button = this.querySelector('button[type="submit"]');
        button.disabled = true;
        const { error } = await db.from('profiles').update(payload).eq('id', user.id);
        button.disabled = false;
        if (error) { status('statsStatus', error.message, 'bad'); return; }
        Object.assign(profile, payload);
        mirror({ profile: { weight: payload.weight ?? '', weightUnit: payload.weight_unit, height: payload.height ?? '', age: payload.age ?? '', gender: payload.gender } });
        status('statsStatus', 'Saved.', 'ok');
        setTimeout(() => status('statsStatus', ''), 2500);
        window.BroteinXP?.claim();
    });

    // ---- subscription -----------------------------------------------------
    // BroteinPremium.state says which of four it is: 'trial' (the free week
    // the intro starts), 'premium', 'trial-over' (the free week has ended)
    // or 'free'. The price shown is the plan they picked, monthly or yearly.
    function renderPlan() {
        const state = window.BroteinPremium.state(profile);
        const premium = state === 'trial' || state === 'premium';
        const yearly = profile.premium_plan === 'yearly';
        const expiry = profile.premium_expires_at ? new Date(profile.premium_expires_at) : null;
        $('planChip').textContent = state === 'trial' ? 'Free trial' : premium ? 'Premium' : 'Free';
        $('planChip').className = 'chip' + (premium ? ' premium' : '');
        $('planPrice').innerHTML = !premium
            ? '$0'
            : yearly
                ? '<span data-local-price data-usd-price="59.99">$59.99</span><small>a year</small>'
                : '<span data-local-price data-usd-price="7.99">$7.99</span><small>a month</small>';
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
                        ? `Workout plans, food plans and PDFs are on. Premium access ends ${VIOLET ? dayMonth(expiry, true) : expiry.toLocaleDateString()}.`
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

    $('cancelPremium').addEventListener('click', async function () {
        const trial = window.BroteinPremium.state(profile) === 'trial';
        const confirmMessage = trial
            ? 'End your free trial now? Premium switches off and the trial cannot be started again. Your plan stays.'
            : referralRewardPending
                ? 'End your current Premium access? Your claimed 30 free days will start immediately. Saved plans stay.'
                : 'Cancel Premium? Your saved plans stay, but you will not be able to build new ones.';
        if (!await window.BroteinUI.confirm(confirmMessage, trial
            ? { title: 'Cancel trial', confirmLabel: 'End trial', danger: true }
            : { title: 'Cancel Premium', confirmLabel: 'Cancel Premium', danger: true })) return;
        this.disabled = true;
        const { error } = await db.rpc('cancel_premium');
        this.disabled = false;
        if (error) {
            status('planStatus', /function .*cancel_premium/i.test(error.message)
                ? 'The server needs the latest database update before this works (supabase/schema.sql).'
                : 'Could not cancel: ' + error.message, 'bad');
            return;
        }
        const { data: refreshedProfile, error: refreshError } = await db.from('profiles')
            .select('package, premium_expires_at').eq('id', user.id).maybeSingle();
        if (refreshError || !refreshedProfile) {
            status('planStatus', 'Premium was updated, but its status could not be refreshed: ' + (refreshError?.message || 'Profile not found'), 'bad');
            return;
        }
        profile.package = refreshedProfile.package;
        profile.premium_expires_at = refreshedProfile.premium_expires_at;
        const startedReferralReward = referralRewardPending && window.BroteinPremium.isActive(profile);
        referralRewardPending = false;
        // They ended the trial themselves, so Home need not tell them it is over (rail.js).
        if (trial) {
            try { localStorage.setItem('brotein_trial_over_seen:' + user.id, '1'); } catch (error) { /* no storage */ }
        }
        reflectCustomAccent();
        renderPlan();
        status('planStatus', startedReferralReward
            ? 'Your current Premium ended. Your free 30-day Premium reward is now active.'
            : trial ? 'Your trial has ended. Your plan stays.' : 'Premium is off. Thanks for trying it.', 'ok');
    });

    // ---- deleting the account ---------------------------------------------
    $('deleteStart').addEventListener('click', () => {
        $('deleteConfirm').hidden = false;
        $('deleteStart').hidden = true;
        $('deleteWord').focus();
    });
    $('deleteCancel').addEventListener('click', () => {
        $('deleteConfirm').hidden = true;
        $('deleteStart').hidden = false;
        $('deleteWord').value = '';
        $('deleteGo').disabled = true;
        status('deleteStatus', '');
    });
    $('deleteWord').addEventListener('input', function () {
        $('deleteGo').disabled = this.value.trim() !== 'DELETE';
    });
    $('deleteGo').addEventListener('click', async function () {
        if ($('deleteWord').value.trim() !== 'DELETE') return;
        this.disabled = true;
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
            this.disabled = false;
            status('deleteStatus', /function .*delete_my_account/i.test(error.message)
                ? 'The server needs the latest database update before this works (supabase/schema.sql).'
                : 'Could not delete: ' + error.message, 'bad');
            return;
        }
        localStorage.removeItem(CURRENT_USER_KEY);
        localStorage.removeItem('brotein_access_ok');
        await db.auth.signOut().catch(() => {});
        window.location.href = '/index.html';
    });

    // ---- log out, for anyone who came here looking for it -----------------
    // The menu's Log out (rail.js, loaded after this file): it asks first, and
    // warns an account that is not saved yet.
    $('logoutBtn2').addEventListener('click', (event) => window.BroteinNav.logOut(event));

    // ---- saving an account the intro made ---------------------------------
    // Until Google or an email is added, the account lives on this phone only,
    // so the card offering it comes first (the form is account.js's). Back from
    // Google or the email link, how it went shows at the top of that card, or,
    // once the account is saved and the card is gone, under the page heading,
    // where it is seen without scrolling (readReturn() also takes the result
    // out of the address).
    function renderSaveAccount() {
        const account = window.BroteinAccount;
        if (!account) return;
        const unsaved = account.state(user) !== 'saved';
        $('save-account').hidden = !unsaved;
        if (unsaved) account.mountSaveForm($('saveAccountForm'), { context: 'settings', onDone: accountSaved });
        const back = account.readReturn();
        if (!back) return;
        const line = $('saveReturn');
        line.className = 'status save-return ' + (back.ok ? 'ok' : 'bad');
        line.hidden = false;
        if (unsaved) {
            line.textContent = t(back.message);
            $('saveAccountTitle').after(line);
        } else {
            line.innerHTML = '<i class="ph ' + (back.ok ? 'ph-check' : 'ph-warning-circle') + '" aria-hidden="true"></i><span>' + escapeHtml(t(back.message)) + '</span>';
        }
    }

    // Saved: the email row shows the address now. The card keeps its done
    // line until the next visit, when it is not drawn at all.
    async function accountSaved() {
        const { data } = await db.auth.getUser();
        if (data && data.user) user = data.user;
        if (profile) renderAccount();
    }

    // ---- load -------------------------------------------------------------
    const domReady = new Promise((resolve) => {
        if (document.readyState !== 'loading') resolve();
        else document.addEventListener('DOMContentLoaded', resolve, { once: true });
    });
    // The subscription line has a date in it: drawn again in a new language,
    // after i18n.js's own languagechange listener has switched the words.
    document.addEventListener('languagechange', () => setTimeout(() => { if (profile) renderPlan(); }));

    async function start() {
        if (!db) return;
        const { data: { session } } = await db.auth.getSession();
        if (!session) return;   // gate.js is already sending them to log in
        user = session.user;
        // i18n.js is deferred and some lines here have a date or a message
        // filled in, so nothing is drawn before it has run (it runs before
        // DOMContentLoaded).
        await domReady;
        renderSaveAccount();
        // Doesn't need the profile, so ask now instead of after it.
        const rewardRequest = db.rpc('my_referral_reward_status').then((r) => r);
        const { data } = await db.from('profiles').select('*').eq('id', user.id).maybeSingle();
        profile = data || {};
        // The way into the admin panel, now that the profile page's menu is gone.
        $('adminCard').hidden = !profile.is_admin;
        customAccentReady = true;
        reflectCustomAccent();
        renderAccount();
        const { data: rewardData, error: rewardError } = await rewardRequest;
        if (rewardError) {
            status('planStatus', 'Could not load referral reward status: ' + rewardError.message, 'bad');
        } else {
            referralRewardPending = Boolean((rewardData || [])[0]?.reward_pending);
        }
        renderPlan();
        if (location.hash) {
            const target = document.querySelector(location.hash);
            if (target) target.scrollIntoView({ block: 'start' });
        }
    }

    start();
})();
