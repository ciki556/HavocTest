// Accounts without a sign-up form. A new person gets a Supabase anonymous
// account the moment they start the free trial at the end of the intro
// (intro.js). Until it is saved with Google or an email it lives on this
// phone only, so this file also has the way to save it: the Save your
// account form the intro ends with and Settings shows until it is done.
//
// window.BroteinAccount:
//   isAnonymous(user?)     the user given, or the session on this device
//   state(user)            'anonymous', 'email-pending' (a code was sent),
//                          'needs-password' (email confirmed) or 'saved'
//   startAnonymous({...})  makes the account (the intro's Start my free trial)
//   mirror(user)           the copy of the member in brotein_current_user
//   sendEmailCode, confirmEmailCode, setPassword, saveWithGoogle
//   readReturn()           what came back from Google or the email link
//   mountSaveForm(el, { context, onDone })
// When an account is saved, document gets a brotein:account-saved event
// with detail.kind 'email' or 'google'.
(function () {
    const db = window.broteinSupabase;
    const CURRENT_USER_KEY = 'brotein_current_user';
    // Tells gate.js this device has a saved account, so it offers log in.
    const RETURNING_KEY = 'brotein_returning';

    // Text this script composes is translated through i18n.js.
    const t = (text) => window.BroteinI18n ? window.BroteinI18n.t(text) : text;
    // The violet look: the form opens with Google's own G and the words of
    // the approved sign-up (css/violet.css draws it in the intro (section 12)
    // and in Settings (section 11)).
    const VIOLET = document.documentElement.dataset.look === 'violet';
    const GOOGLE_G = '<svg width="20" height="20" viewBox="0 0 18 18" focusable="false"><path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"/><path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.83.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z"/><path fill="#FBBC05" d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3.01-2.33z"/><path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z"/></svg>';

    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    }

    function access() {
        return window.BroteinAccess || null;
    }

    function hasGoogle(user) {
        return (user?.identities || []).some((identity) => identity.provider === 'google');
    }

    function isAnonymous(user) {
        if (user) return Boolean(user.is_anonymous);
        return Boolean(access() && access().isAnonymous());
    }

    // Where an account stands. Accounts made with the old sign-up form have
    // a password already, so only intro accounts (brotein_intro in their
    // metadata) are ever asked for one.
    function state(user) {
        if (!user) return 'saved';
        if (user.is_anonymous && !user.new_email) return 'anonymous';
        if ((user.is_anonymous || !user.email) && user.new_email) return 'email-pending';
        if (!user.is_anonymous && user.email && !hasGoogle(user) &&
            !user.user_metadata?.password_set && user.user_metadata?.brotein_intro === true) return 'needs-password';
        return 'saved';
    }

    // The intro's Start my free trial makes the account. The name and gender
    // reach handle_new_user() in schema.sql, the consent is recorded in the
    // same shape the old Google sign-up used.
    async function startAnonymous({ name, gender, captchaToken, consentAt } = {}) {
        if (!db) return { session: null, error: new Error('Could not connect to the server. Please try again later.') };
        const at = consentAt || new Date().toISOString();
        const data = {
            brotein_intro: true,
            brotein_legal_consent: { age_confirmed: true, terms_accepted_at: at, privacy_accepted_at: at }
        };
        const cleanName = String(name || '').trim().slice(0, 40);
        if (cleanName) data.name = cleanName;
        if (gender === 'male' || gender === 'female') data.gender = gender;
        const options = { data };
        if (captchaToken) options.captchaToken = captchaToken;
        try {
            const { data: result, error } = await db.auth.signInAnonymously({ options });
            if (error) return { session: null, error };
            const session = result?.session || (await db.auth.getSession()).data.session;
            if (!session) return { session: null, error: new Error('The account was made but no session came back.') };
            return { session, error: null };
        } catch (error) {
            return { session: null, error };
        }
    }

    // The member as the other pages read them from brotein_current_user,
    // written as login.html writes it, plus whether the account is unsaved.
    async function mirror(authUser) {
        if (!db || !authUser) return;
        let profile = null;
        try {
            const { data } = await db
                .from('profiles')
                .select('name, username, email, package, premium_expires_at, is_admin, weight, weight_unit, height, age, gender')
                .eq('id', authUser.id)
                .maybeSingle();
            profile = data;
        } catch (error) {
            // Offline: keep what the copy already had.
        }
        let existing = {};
        try {
            const raw = JSON.parse(localStorage.getItem(CURRENT_USER_KEY) || 'null');
            if (raw && raw.loggedIn) existing = raw;
        } catch (error) {
            existing = {};
        }
        try {
            localStorage.setItem(CURRENT_USER_KEY, JSON.stringify({
                name: profile?.name || authUser.user_metadata?.name || existing.name || 'User',
                username: profile?.username || existing.username || authUser.user_metadata?.username || '',
                email: authUser.email || '',
                package: profile?.package || existing.package || 'FREE',
                premium_expires_at: profile?.premium_expires_at ?? existing.premium_expires_at ?? null,
                profile: {
                    weight: profile?.weight ?? existing.profile?.weight ?? '',
                    weightUnit: profile?.weight_unit ?? existing.profile?.weightUnit ?? 'kg',
                    height: profile?.height ?? existing.profile?.height ?? '',
                    age: profile?.age ?? existing.profile?.age ?? '',
                    gender: profile?.gender ?? existing.profile?.gender ?? 'male'
                },
                isAdmin: Boolean(profile?.is_admin),
                anonymous: Boolean(authUser.is_anonymous),
                guest: false,
                loggedIn: true
            }));
        } catch (error) {
            // No storage.
        }
    }

    // Saved: this device offers log in from now on, the copy shows the
    // email, and the pages that care (Settings, the menu) hear about it.
    async function finishSave(kind) {
        try { localStorage.setItem(RETURNING_KEY, '1'); } catch (error) { /* no storage */ }
        try {
            const { data } = await db.auth.getUser();
            if (data?.user) await mirror(data.user);
        } catch (error) {
            // The copy catches up on the next login.
        }
        document.dispatchEvent(new CustomEvent('brotein:account-saved', { detail: { kind } }));
    }

    function couldNotSave(error) {
        return t('Could not save: {message}').replace('{message}', error?.message || String(error || ''));
    }

    // ---- saving with an email: a code typed in the app, then a password ----
    // The code is typed rather than the link tapped because on an iPhone the
    // link opens Safari, which keeps its own storage apart from the app.

    async function sendEmailCode(email) {
        const address = String(email || '').trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return { error: { code: 'email_address_invalid', message: t('Enter a valid email.') } };
        if (!db) return { error: { message: t('Could not connect to the server. Please try again later.') } };
        // Tapping the link instead brings a new session back; it keeps the code.
        if (access()) access().carry();
        try {
            const { error } = await db.auth.updateUser({ email: address }, { emailRedirectTo: new URL('/html/settings.html?saved=email', location.href).href });
            if (!error) return { error: null };
            if (error.code === 'email_exists' || /already been registered/i.test(error.message)) {
                return { error: { code: 'email_exists', message: t('That email already belongs to a Brotein account. Use a different email.') } };
            }
            if (error.code === 'email_address_invalid' || /invalid format|validate email/i.test(error.message)) {
                return { error: { code: 'email_address_invalid', message: t('Enter a valid email.') } };
            }
            return { error: { code: error.code, message: t('Could not send the code: {message}').replace('{message}', error.message) } };
        } catch (error) {
            return { error: { message: t('Could not send the code: {message}').replace('{message}', error.message) } };
        }
    }

    async function confirmEmailCode(email, code) {
        const wrong = { error: { code: 'otp_expired', message: t('That code is not right or has expired. Send a new one.') } };
        const token = String(code || '').replace(/\s+/g, '');
        if (!/^\d{6,10}$/.test(token)) return wrong;
        if (!db) return { error: { message: t('Could not connect to the server. Please try again later.') } };
        // Confirming starts a new session; the access code moves onto it.
        if (access()) access().carry();
        try {
            const { data, error } = await db.auth.verifyOtp({ email: String(email || '').trim(), token, type: 'email_change' });
            if (error) {
                return error.code === 'otp_expired' || /invalid|expired/i.test(error.message) ? wrong : { error: { code: error.code, message: couldNotSave(error) } };
            }
            if (data?.session && access()) access().accept(data.session);
            return { error: null };
        } catch (error) {
            return { error: { message: couldNotSave(error) } };
        }
    }

    async function setPassword(password) {
        if (String(password || '').length < 12) return { error: { code: 'weak_password', message: t('Password must be at least 12 characters.') } };
        if (!db) return { error: { message: t('Could not connect to the server. Please try again later.') } };
        try {
            const { error } = await db.auth.updateUser({ password, data: { password_set: true } });
            if (error) return { error: { code: error.code, message: couldNotSave(error) } };
        } catch (error) {
            return { error: { message: couldNotSave(error) } };
        }
        await finishSave('email');
        return { error: null };
    }

    // ---- saving with Google -------------------------------------------------
    // Google comes back to Settings (a member page that reads the result;
    // the intro would send a member on to Home and lose it).
    async function saveWithGoogle() {
        if (!db) return { error: { message: t('Could not connect to the server. Please try again later.') } };
        if (access()) access().carry();
        try {
            const { error } = await db.auth.linkIdentity({
                provider: 'google',
                options: {
                    redirectTo: new URL('/html/settings.html?saved=google', location.href).href,
                    queryParams: { prompt: 'select_account' }
                }
            });
            if (!error) return { error: null };   // on its way to Google
            if (error.code === 'manual_linking_disabled' || /manual linking/i.test(error.message)) {
                return { error: { code: error.code, message: t('Saving with Google is switched off on the server right now. Use your email.') } };
            }
            return { error: { code: error.code, message: couldNotSave(error) } };
        } catch (error) {
            return { error: { message: couldNotSave(error) } };
        }
    }

    // Back on settings.html?saved=google or ?saved=email: what happened, once.
    // The parameters are taken out of the address so a reload does not say
    // it again. Supabase reads the new session from the address itself.
    function readReturn() {
        const query = new URLSearchParams(location.search);
        const kind = query.get('saved');
        if (kind !== 'google' && kind !== 'email') return null;
        const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
        const code = hash.get('error_code') || query.get('error_code') || hash.get('error') || query.get('error') || '';
        const description = hash.get('error_description') || query.get('error_description') || '';
        let result;
        if (!code && !description) {
            // The session in storage may still be the old one for a moment:
            // the new one keeps the access code.
            if (access()) access().carry();
            result = { kind, ok: true, message: kind === 'google' ? t('Account saved. Log in with Google on any device.') : t('Your email is confirmed.') };
            if (kind === 'google') finishSave('google');
        } else if (/identity_already_exists/i.test(code) || /already linked/i.test(description)) {
            result = { kind, ok: false, message: t('That Google account already belongs to a Brotein account. Use a different Google account or your email.') };
        } else if (/manual_linking/i.test(code) || /manual linking/i.test(description)) {
            result = { kind, ok: false, message: t('Saving with Google is switched off on the server right now. Use your email.') };
        } else {
            result = { kind, ok: false, message: couldNotSave({ message: description || code }) };
        }
        ['saved', 'error', 'error_code', 'error_description'].forEach((name) => query.delete(name));
        // An error in the address is done with; tokens are left for Supabase.
        let rest = location.hash;
        if (code || description) {
            ['error', 'error_code', 'error_description', 'sb'].forEach((name) => hash.delete(name));
            rest = hash.toString() ? '#' + hash.toString() : '';
        }
        try {
            history.replaceState(history.state, '', location.pathname + (query.toString() ? '?' + query.toString() : '') + rest);
        } catch (error) {
            // The address keeps them; harmless.
        }
        return result;
    }

    // ---- the Save your account form -----------------------------------------
    let formCount = 0;

    function mountSaveForm(container, options = {}) {
        if (!container) return;
        const onDone = typeof options.onDone === 'function' ? options.onDone : () => {};
        const id = 'saveAcct' + (++formCount);
        let moved = false;          // a step was taken here, so the done line shows
        let pendingEmail = '';
        let watching = false;

        function setStatus(text, type) {
            const line = container.querySelector('.save-acct-status');
            if (!line) return;
            line.textContent = text || '';
            line.className = 'status save-acct-status' + (type ? ' ' + type : '');
        }

        // A step's markup may say where its status line goes (right under its
        // main button, so an error shows next to what was tapped); otherwise
        // it comes last.
        function paint(markup, focusSelector) {
            const status = '<p class="status save-acct-status" role="status" aria-live="polite"></p>';
            const body = markup.includes('<!--status-->') ? markup.replace('<!--status-->', status) : markup + status;
            container.innerHTML = `<div class="save-acct" data-context="${escapeHtml(options.context || '')}">${body}</div>`;
            const first = focusSelector && container.querySelector(focusSelector);
            if (first && moved) first.focus({ preventScroll: false });
        }

        // The link in the email tapped instead of typing the code: once the
        // server has the email, carry on with the password.
        async function checkLinkTapped() {
            if (document.hidden) return;
            try {
                const { data } = await db.auth.getUser();
                const user = data?.user;
                if (!user || !user.email || user.new_email) return;
                stopWatching();
                // A fresh token, so this device knows the account is saved.
                await db.auth.refreshSession().catch(() => {});
                const fresh = (await db.auth.getUser()).data?.user || user;
                moved = true;
                show(fresh);
            } catch (error) {
                // Offline: try again next time the app comes back.
            }
        }
        function watchForLink() {
            if (watching) return;
            watching = true;
            document.addEventListener('visibilitychange', checkLinkTapped);
            window.addEventListener('focus', checkLinkTapped);
        }
        function stopWatching() {
            if (!watching) return;
            watching = false;
            document.removeEventListener('visibilitychange', checkLinkTapped);
            window.removeEventListener('focus', checkLinkTapped);
        }

        function renderStart() {
            paint(VIOLET
                ? `<button type="button" class="btn quiet wide save-acct-google" data-act="google">
                    <span class="save-acct-g is-logo" aria-hidden="true">${GOOGLE_G}</span><span>Continue with Google</span>
                </button>
                <button type="button" class="btn quiet wide" data-act="email">
                    <i class="ph ph-envelope-simple" aria-hidden="true"></i><span>Continue with email</span>
                </button>`
                : `<button type="button" class="btn quiet wide save-acct-google" data-act="google">
                    <span class="save-acct-g" aria-hidden="true">G</span><span>Continue with Google</span>
                </button>
                <button type="button" class="btn quiet wide" data-act="email">
                    <i class="ph ph-envelope-simple" aria-hidden="true"></i><span>Use my email</span>
                </button>`, '[data-act="google"]');
            container.querySelector('[data-act="google"]').addEventListener('click', async (event) => {
                const button = event.currentTarget;
                button.disabled = true;
                setStatus('');
                const { error } = await saveWithGoogle();
                if (error) {
                    button.disabled = false;
                    setStatus(error.message, 'error');
                }
            });
            container.querySelector('[data-act="email"]').addEventListener('click', () => {
                moved = true;
                renderEmail('');
            });
        }

        function renderEmail(value) {
            paint(`<form class="save-acct-form" novalidate>
                    <div class="field">
                        <label for="${id}Email">Email</label>
                        <input id="${id}Email" type="email" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false"
                            placeholder="you@example.com" value="${escapeHtml(value)}" required>
                    </div>
                    <p class="save-acct-note">We'll send you a code to confirm it's yours.</p>
                    <button type="submit" class="btn accent wide">Send code</button>
                    <!--status-->
                    <button type="button" class="link save-acct-text" data-act="back">Back</button>
                </form>`, 'input');
            const form = container.querySelector('form');
            form.querySelector('[data-act="back"]').addEventListener('click', renderStart);
            form.addEventListener('submit', async (event) => {
                event.preventDefault();
                const button = form.querySelector('[type="submit"]');
                const email = form.querySelector('input').value.trim();
                button.disabled = true;
                setStatus('');
                const { error } = await sendEmailCode(email);
                button.disabled = false;
                if (error) {
                    setStatus(error.message, 'error');
                    form.querySelector('input').focus();
                    return;
                }
                pendingEmail = email;
                moved = true;
                renderCode();
            });
        }

        function renderCode() {
            paint(`<h3>Check your email</h3>
                <p class="save-acct-lead">${escapeHtml(t('Enter the code we sent to {email}.')).replace('{email}', '<b>' + escapeHtml(pendingEmail) + '</b>')}</p>
                <form class="save-acct-form" novalidate>
                    <div class="field save-acct-code">
                        <label for="${id}Code">Code</label>
                        <input id="${id}Code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="10" pattern="[0-9]*" required>
                    </div>
                    <button type="submit" class="btn accent wide">Confirm</button>
                    <!--status-->
                    <p class="save-acct-note">Or tap the link in the email, then come back here.</p>
                    <div class="save-acct-links">
                        <button type="button" class="link save-acct-text" data-act="resend">Send a new code</button>
                        <button type="button" class="link save-acct-text" data-act="other">Use a different email</button>
                    </div>
                </form>`, 'input');
            watchForLink();
            const form = container.querySelector('form');
            form.querySelector('[data-act="other"]').addEventListener('click', () => {
                stopWatching();
                renderEmail('');
            });
            form.querySelector('[data-act="resend"]').addEventListener('click', async (event) => {
                const button = event.currentTarget;
                button.disabled = true;
                const { error } = await sendEmailCode(pendingEmail);
                button.disabled = false;
                setStatus(error ? error.message : t('A new code is on its way.'), error ? 'error' : 'success');
            });
            form.addEventListener('submit', async (event) => {
                event.preventDefault();
                const button = form.querySelector('[type="submit"]');
                const input = form.querySelector('input');
                button.disabled = true;
                setStatus('');
                const { error } = await confirmEmailCode(pendingEmail, input.value);
                if (error) {
                    button.disabled = false;
                    setStatus(error.message, 'error');
                    input.focus();
                    return;
                }
                stopWatching();
                moved = true;
                let user = null;
                try { user = (await db.auth.getUser()).data?.user || null; } catch (e) { user = null; }
                if (user) await mirror(user);
                show(user || { email: pendingEmail, user_metadata: { brotein_intro: true } });
            });
        }

        function renderPassword(email) {
            paint(`<h3>Choose a password</h3>
                <p class="save-acct-lead">${escapeHtml(t('For logging in with {email} on other devices.')).replace('{email}', '<b>' + escapeHtml(email) + '</b>')}</p>
                <form class="save-acct-form" novalidate>
                    <input class="save-acct-username" type="text" name="username" autocomplete="username" value="${escapeHtml(email)}" readonly tabindex="-1" aria-hidden="true">
                    <div class="field">
                        <label for="${id}Password">Password</label>
                        <input id="${id}Password" type="password" autocomplete="new-password" minlength="12" placeholder="At least 12 characters" required>
                    </div>
                    <div class="field">
                        <label for="${id}Repeat">Confirm password</label>
                        <input id="${id}Repeat" type="password" autocomplete="new-password" minlength="12" placeholder="Repeat it" required>
                    </div>
                    <button type="submit" class="btn accent wide">Save password</button>
                </form>`, `#${id}Password`);
            const form = container.querySelector('form');
            form.addEventListener('submit', async (event) => {
                event.preventDefault();
                const password = form.querySelector(`#${id}Password`).value;
                const repeat = form.querySelector(`#${id}Repeat`).value;
                if (password.length < 12) { setStatus(t('Password must be at least 12 characters.'), 'error'); return; }
                if (password !== repeat) { setStatus(t('Passwords do not match.'), 'error'); return; }
                const button = form.querySelector('[type="submit"]');
                button.disabled = true;
                setStatus('');
                const { error } = await setPassword(password);
                if (error) {
                    button.disabled = false;
                    setStatus(error.message, 'error');
                    return;
                }
                moved = true;
                showDone(t('Account saved. Log in with {email} on any device.').replace('{email}', email));
            });
        }

        function showDone(message) {
            stopWatching();
            container.innerHTML = `<div class="save-acct" data-context="${escapeHtml(options.context || '')}">
                <p class="save-acct-done" role="status"><i class="ph ph-check" aria-hidden="true"></i><span>${escapeHtml(message)}</span></p></div>`;
            onDone('saved');
        }

        function show(user) {
            const step = state(user);
            if (step === 'anonymous') renderStart();
            else if (step === 'email-pending') { pendingEmail = user.new_email; renderCode(); }
            else if (step === 'needs-password') renderPassword(user.email);
            else if (moved) showDone(hasGoogle(user) ? t('Account saved. Log in with Google on any device.') : t('Account saved. Log in with {email} on any device.').replace('{email}', user?.email || ''));
            else {
                // Saved already: nothing to show.
                container.innerHTML = '';
                onDone('saved');
            }
        }

        (async () => {
            let user = null;
            try {
                const { data } = await db.auth.getUser();
                user = data?.user || null;
            } catch (error) {
                user = null;
            }
            if (!user) {
                try { user = (await db.auth.getSession()).data.session?.user || null; } catch (error) { user = null; }
            }
            show(user);
        })();
    }

    window.BroteinAccount = {
        isAnonymous, state, startAnonymous, mirror,
        sendEmailCode, confirmEmailCode, setPassword, saveWithGoogle,
        readReturn, mountSaveForm
    };
})();
