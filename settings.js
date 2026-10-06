// Settings: account details, body stats, the subscription and deleting the
// account. Theme and accent are handled by ui.js and appearance.js; this
// file only fills in and saves the rest.
(function () {
    const db = window.broteinSupabase;

    // The same list registration uses (login.html), as whole words.
    const $ = (id) => document.getElementById(id);
    const CURRENT_USER_KEY = 'brotein_current_user';

    let user = null;
    let profile = null;
    const choice = { unit: 'kg', gender: 'male' };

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
            ? 'You can change it again on ' + unlocks.toLocaleDateString(undefined, { day: 'numeric', month: 'long' }) + '.'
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
            setStatus('Choose a different username: inappropriate words are not allowed.', 'error');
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
        $('accountEmail').textContent = profile.email || user.email || 'No email';
        renderUsername();
        $('accountSince').textContent = profile.created_at
            ? new Date(profile.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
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
    function renderPlan() {
        const premium = String(profile.package || 'FREE').toUpperCase() === 'PREMIUM';
        $('planChip').textContent = premium ? 'Premium' : 'Free';
        $('planChip').className = 'chip' + (premium ? ' premium' : '');
        $('planPrice').innerHTML = premium
            ? '<span data-local-price data-usd-price="7.99">$7.99</span><small>a month</small>'
            : '$0';
        window.BroteinPrice?.refresh();
        $('planNote').textContent = premium
            ? 'Workout plans, food plans and PDFs are on. Local price is an estimate; all transactions are processed in USD. Cancel any time; you keep Premium to the end of the month you paid for.'
            : 'Everything you need to start. Premium adds a workout plan and a food plan built for you. All transactions are processed in USD.';
        $('goPremium').hidden = premium;
        $('cancelPremium').hidden = !premium;
        mirror({ package: premium ? 'PREMIUM' : 'FREE' });
    }

    $('cancelPremium').addEventListener('click', async function () {
        if (!await window.BroteinUI.confirm('Cancel Premium? Your saved plans stay, but you will not be able to build new ones.', {
            title: 'Cancel Premium', confirmLabel: 'Cancel Premium', danger: true
        })) return;
        this.disabled = true;
        const { error } = await db.rpc('cancel_premium');
        this.disabled = false;
        if (error) {
            status('planStatus', /function .*cancel_premium/i.test(error.message)
                ? 'The server needs the latest database update before this works (supabase/schema.sql).'
                : 'Could not cancel: ' + error.message, 'bad');
            return;
        }
        profile.package = 'FREE';
        renderPlan();
        status('planStatus', 'Premium is off. Thanks for trying it.', 'ok');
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
        const { error } = await db.rpc('delete_my_account');
        if (error) {
            this.disabled = false;
            status('deleteStatus', /function .*delete_my_account/i.test(error.message)
                ? 'The server needs the latest database update before this works (supabase/schema.sql).'
                : 'Could not delete: ' + error.message, 'bad');
            return;
        }
        localStorage.removeItem(CURRENT_USER_KEY);
        await db.auth.signOut().catch(() => {});
        window.location.href = 'index.html';
    });

    // ---- log out, for anyone who came here looking for it -----------------
    $('logoutBtn2').addEventListener('click', () => {
        localStorage.removeItem(CURRENT_USER_KEY);
        (db ? db.auth.signOut() : Promise.resolve()).finally(() => { window.location.href = 'index.html'; });
    });

    // ---- load -------------------------------------------------------------
    async function start() {
        if (!db) return;
        const { data: { session } } = await db.auth.getSession();
        if (!session) return;   // gate.js is already sending them to log in
        user = session.user;
        const { data } = await db.from('profiles').select('*').eq('id', user.id).maybeSingle();
        profile = data || {};
        renderAccount();
        renderPlan();
        if (location.hash) {
            const target = document.querySelector(location.hash);
            if (target) target.scrollIntoView({ block: 'start' });
        }
    }

    start();
})();
