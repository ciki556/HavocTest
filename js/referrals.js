// Invite friends (html/referrals.html): your code, the 30-friend reward, using a
// friend's code, and who joined with yours. Drawn in the HAVOC kit (Floodlight II,
// zz-havoc/concept-11/pages/referrals.*); every call is the same as before:
// profiles.xp, my_referral_info, my_referral_reward_status, BroteinRanks.myRank(),
// create_referral_code, redeem_referral_code, claim_referral_premium_reward.
(function () {
    const db = window.broteinSupabase;
    const $ = (id) => document.getElementById(id);
    // Thirty friends who join with your code unlock thirty days of Premium.
    const REWARD_AT = 30;
    // Before ranks, level 4 opened a code: 150 XP. XP no longer grows, so
    // that only lets in members who had it then; everyone else gets a rank
    // this season (create_referral_code checks the same).
    const OLD_XP_GATE = 150;
    // The Joined list shows the newest few; "Show all" opens the rest.
    const PEOPLE_SHOWN = 5;
    const DAY_MS = 86400000;
    const codeContent = $('codeContent');
    const status = $('referralStatus');
    const redeemStatus = $('redeemStatus');
    const people = $('referralPeople');
    let referralCode = null;
    let currentReward = { referral_count: 0 };   // the last reward status loaded (the ticket redraws from it)
    let canCreateCode = false;
    let lastRank = null;
    let invites = [];                              // people who used your code, newest first
    let showAll = false;
    let leaving = false;                           // sent to the login page: the skeleton stays
    let loaded = false;                            // start() drew the code and the list (a language change redraws them)

    // Text this script composes is translated through i18n.js (keyed by the
    // English); text with numbers in it is translated as a whole, then filled.
    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);
    function fill(template, values) {
        return t(template).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
    }
    const lang = () => (window.BroteinI18n ? window.BroteinI18n.getLanguage() : undefined);
    const num = (n) => Number(n).toLocaleString(lang());
    const icon = (name) => (window.HavocUI ? window.HavocUI.icon(name) : '');

    // A status line with its icon: ok (check) or not (warning).
    function setStatus(message, ok, target = status) {
        const base = target === redeemStatus ? 'ref-redeem' : 'ref-status';
        target.className = base + (message ? (ok ? ' ok' : ' bad') : '');
        if (!message) {
            target.replaceChildren();
            return;
        }
        const words = document.createElement('span');
        words.textContent = message;
        target.innerHTML = icon(ok ? 'check' : 'warning');
        target.appendChild(words);
    }

    function setBusy(button, busy) {
        button.disabled = busy;
        button.setAttribute('aria-busy', String(busy));
    }

    // Dates read day/month everywhere: 27/10.
    function dayMonth(date) {
        return String(date.getDate()).padStart(2, '0') + '/' + String(date.getMonth() + 1).padStart(2, '0');
    }

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // Loading shows the skeleton; once start() has answered (well or not) the page shows.
    function showPage() {
        $('refSkel').hidden = true;
        document.querySelectorAll('[data-ref-main]').forEach((el) => { el.hidden = false; });
        document.querySelector('.ref-page .k-top').classList.add('is-over');
        if (window.HavocUI) window.HavocUI.paintScenes(document.querySelector('.ref-hero'));
    }

    // Why there is no code yet: the workouts still needed for a rank this
    // season, or just that a rank opens it, when the rank is not known or
    // Ranked is still locked (more workouts would not open it then).
    function lockedText(rank) {
        const state = rank && window.BroteinRanks ? window.BroteinRanks.status(rank) : null;
        const waiting = !state || state.state === 'locked';
        const needed = waiting ? 0 : Math.max(0, Math.round(Number(rank.workouts_needed) || 0));
        if (!needed) return t('Get your first rank to create a code.');
        if (needed === 1) return t('Finish 1 more workout this season to get your rank and create a code.');
        return fill('Finish {n} more workouts this season to get your rank and create a code.', { n: num(needed) });
    }

    const joinedCount = () => Math.max(0, Number(currentReward.referral_count) || 0);
    const qualified = (reward) => Number(reward.referral_count) >= REWARD_AT || Boolean(reward.qualified_at);
    // The reward is there to claim: the claim is then the page's one amber button.
    const claimable = () => !$('rewardCard').hidden && !$('claimRewardButton').hidden;

    // The hero's kicker and line: how far your code has got.
    function paintHead() {
        const joined = Math.min(joinedCount(), REWARD_AT);
        // Friends who joined through an old code still count, even with no code now.
        $('refKicker').textContent = referralCode || joinedCount() > 0 ? fill('{n} of {total} friends joined', { n: num(joined), total: REWARD_AT })
            : t('No code yet');
        $('refLine').textContent = !referralCode ? t('Get a code and 30 friends who join with it unlock 30 days of Premium.')
            : qualified(currentReward) ? t('Your friends unlocked a month of Premium.')
                : t('30 friends who join with your code unlock 30 days of Premium.');
    }

    // One 5px bar (the kit's k-progress) from 0 to 30 friends.
    function meter(joined) {
        const percent = Math.round(Math.min(Math.max(joined, 0), REWARD_AT) / REWARD_AT * 100);
        const left = REWARD_AT - joined;
        // The claim deadline is said before 30, so nobody learns it once it has passed.
        const note = left > 0
            ? fill('{n} more to 30 days of Premium.', { n: num(left) }) + ' ' + t('Claim it within 14 days of reaching 30.')
            : fill('You reached {n}.', { n: REWARD_AT });
        return `<div class="ref-meter" role="progressbar" aria-label="${escapeHtml(t('Friends who joined with your code'))}" aria-valuemin="0" aria-valuemax="${REWARD_AT}" aria-valuenow="${joined}" aria-valuetext="${escapeHtml(fill('{n} of {total}', { n: joined, total: REWARD_AT }))}"><span class="k-progress"><i style="width:${percent}%"></i></span></div>
            <p class="ref-meter-note">${escapeHtml(note)}</p>`;
    }

    function registrationUrl() {
        // New people start on the intro, which keeps the code until their
        // account is made at the end of it.
        const url = new URL('/index.html', location.href);
        url.searchParams.set('ref', referralCode);
        return url.href;
    }

    // When copying fails, the link sits in a read-only field that is easy to select by hand.
    function showFallback(on) {
        $('linkFallback').hidden = !on;
        if (on) $('linkFallbackInput').value = registrationUrl();
    }

    function renderCode(code, canCreate, rank) {
        referralCode = code || null;
        canCreateCode = Boolean(canCreate);
        lastRank = rank || null;
        paintHead();
        if (referralCode) {
            const joined = Math.min(joinedCount(), REWARD_AT);
            const linkClass = claimable() ? 'k-btn is-block' : 'k-cta';
            codeContent.innerHTML = `<div class="ref-ticket">
                <label class="sr-only" for="myReferralCode">${escapeHtml(t('Your referral code'))}</label>
                <input class="ref-code" id="myReferralCode" type="text" value="${escapeHtml(referralCode)}" readonly>
                <p class="ref-ticket-note">${escapeHtml(t('Works for as many friends as you like.'))}</p>
                ${meter(joined)}
            </div>
            <div class="ref-acts">
                <button class="k-btn is-block" id="copyCode" type="button">${escapeHtml(t('Copy code'))}</button>
                <button class="${linkClass}" id="copyReferralLink" type="button">${icon('share')}${escapeHtml(t('Copy invite link'))}</button>
            </div>`;
            $('copyCode').addEventListener('click', copyCode);
            $('copyReferralLink').addEventListener('click', copyLink);
            return;
        }
        showFallback(false);
        // Friends who joined through an old code keep their notches on screen.
        const joined = Math.min(joinedCount(), REWARD_AT);
        const progress = joined > 0 ? `<div class="ref-ticket is-progress">${meter(joined)}</div>` : '';
        if (canCreate) {
            codeContent.innerHTML = `${progress}<button class="k-cta" id="createCode" type="button">${escapeHtml(t('Create my code'))}</button>`;
            $('createCode').addEventListener('click', createCode);
        } else {
            codeContent.innerHTML = `${progress}<div class="k-banner is-info ref-locked">${icon('lock')}<span>${escapeHtml(lockedText(rank))}</span></div>
                <a class="k-cta" href="/html/workout.html">${escapeHtml(t('Start a workout'))}</a>`;
        }
    }

    async function copyCode() {
        // A link field left over from a failed link copy would now be the wrong answer.
        showFallback(false);
        try {
            await navigator.clipboard.writeText(referralCode);
            setStatus(t('Referral code copied.'), true);
        } catch (error) {
            $('myReferralCode').focus();
            $('myReferralCode').select();
            setStatus(t('Could not copy automatically. Select and copy your code.'), false);
        }
    }

    async function copyLink() {
        const link = registrationUrl();
        try {
            await navigator.clipboard.writeText(link);
            showFallback(false);
            setStatus(t('Registration link copied.'), true);
        } catch (error) {
            // The link is shown in a field to copy by hand.
            setStatus(t('Could not copy automatically.'), false);
            showFallback(true);
            $('linkFallbackInput').focus();
        }
    }

    function personRow(invite) {
        const person = invite.invitee_username
            ? '@' + invite.invitee_username
            : invite.invitee_name || t('Former member');
        const joined = dayMonth(new Date(invite.redeemed_at));
        // Their first letter on a disc: the list has no photos, and a
        // drawn face could stand in for someone who has one.
        const initial = String(invite.invitee_username || invite.invitee_name || '?').charAt(0).toUpperCase();
        return `<li><div class="k-row"><span class="ref-initial" aria-hidden="true">${escapeHtml(initial)}</span>
            <span class="k-row-text"><b>${escapeHtml(person)}</b></span>
            <span class="k-row-end">${escapeHtml(fill('Joined {date}', { date: joined }))}</span></div></li>`;
    }

    function emptyPeople(text) {
        people.innerHTML = `<li class="ref-none"><p class="k-small">${escapeHtml(text)}</p></li>`;
    }

    function renderPeople(rows) {
        invites = rows.filter((row) => row.redeemed_at)
            .sort((a, b) => new Date(b.redeemed_at) - new Date(a.redeemed_at));
        paintPeople();
    }

    function paintPeople() {
        if (!invites.length) {
            emptyPeople(referralCode ? t('No one has used your code yet. Send the link to a friend and they show up here.')
                : t('No one has used your code yet.'));
            return;
        }
        const shown = showAll ? invites : invites.slice(0, PEOPLE_SHOWN);
        people.innerHTML = shown.map(personRow).join('') + (shown.length < invites.length
            ? `<li><button class="k-row ref-more" type="button" id="showAllPeople">${escapeHtml(fill('Show all {n}', { n: num(invites.length) }))}</button></li>` : '');
        const more = $('showAllPeople');
        if (more) {
            more.addEventListener('click', () => {
                showAll = true;
                paintPeople();
                const next = people.children[PEOPLE_SHOWN];
                if (next) {
                    next.setAttribute('tabindex', '-1');
                    next.focus();
                }
            });
        }
    }

    function renderReward(reward) {
        const isQualified = qualified(reward);
        $('rewardCard').hidden = !isQualified;
        if (!isQualified) return;

        const button = $('claimRewardButton');
        const deadline = reward.claim_deadline ? new Date(reward.claim_deadline) : null;
        const claimed = Boolean(reward.claimed_at);
        $('premiumAlreadyNotice').hidden = !reward.premium_active;

        if (claimed) {
            button.hidden = true;
            $('rewardDescription').textContent = t('Reward claimed.');
            $('rewardCountdown').textContent = '';
            if (reward.reward_pending) {
                $('rewardMessage').textContent =
                    t('Your 30 free days will begin after your current Premium ends. Cancel your current Premium in Settings when you are ready to start them.');
            } else if (reward.reward_expires_at) {
                const startsAt = new Date(reward.reward_started_at);
                const expiresAt = new Date(reward.reward_expires_at);
                $('rewardMessage').textContent = startsAt > new Date()
                    ? fill('Your free 30 days begin {from} and end {to}.', { from: dayMonth(startsAt), to: dayMonth(expiresAt) })
                    : fill('Your free Premium is active until {date}.', { date: dayMonth(expiresAt) });
            } else {
                $('rewardMessage').textContent = t('Your referral reward has been claimed.');
            }
            return;
        }

        $('rewardMessage').textContent = '';
        if (!deadline || Number.isNaN(deadline.getTime()) || Date.now() >= deadline.getTime()) {
            button.hidden = true;
            $('rewardDescription').textContent = t('The 14 days to claim it have passed.');
            $('rewardCountdown').textContent = deadline && !Number.isNaN(deadline.getTime())
                ? fill('This reward expired on {date}.', { date: dayMonth(deadline) })
                : t('This reward offer has expired.');
            return;
        }

        button.hidden = false;
        $('rewardDescription').textContent = t('Claim your 30 days of Premium.');
        const daysLeft = Math.ceil((deadline.getTime() - Date.now()) / DAY_MS);
        $('rewardCountdown').textContent = daysLeft === 1
            ? fill('Claim within 1 day. The offer ends {date}.', { date: dayMonth(deadline) })
            : fill('Claim within {n} days. The offer ends {date}.', { n: num(daysLeft), date: dayMonth(deadline) });
    }

    function savePremiumStatus(reward) {
        try {
            const currentUser = JSON.parse(localStorage.getItem('brotein_current_user') || 'null');
            if (!currentUser) return;
            localStorage.setItem('brotein_current_user', JSON.stringify({
                ...currentUser,
                package: reward.premium_active ? 'PREMIUM' : 'FREE',
                premium_expires_at: reward.premium_expires_at || null
            }));
            return true;
        } catch (error) {
            return false;
        }
    }

    // The reward changed: the card, then the ticket (its link button gives the amber back).
    function redrawReward(reward) {
        currentReward = reward;
        renderReward(reward);
        renderCode(referralCode, canCreateCode, lastRank);
    }

    $('claimRewardButton').addEventListener('click', async function () {
        this.disabled = true;
        setStatus('', true);
        const { error } = await db.rpc('claim_referral_premium_reward');
        this.disabled = false;
        if (error) {
            $('rewardMessage').textContent = error.message;
            return;
        }

        const { data, error: refreshError } = await db.rpc('my_referral_reward_status');
        if (refreshError) {
            this.hidden = true;
            $('rewardMessage').textContent =
                t('Your reward was claimed, but its status could not be refreshed. Reload this page to confirm its dates.');
            setStatus(t('Could not refresh the claimed reward:') + ' ' + refreshError.message, false);
            renderCode(referralCode, canCreateCode, lastRank);
            return;
        }
        const updatedReward = (data || [])[0];
        if (updatedReward) {
            redrawReward(updatedReward);
            const cached = savePremiumStatus(updatedReward);
            setStatus(cached
                ? t('Your referral reward has been claimed.')
                : t('Your referral reward was claimed, but Premium status could not be cached on this device.'),
            cached);
            $('rewardTitle').focus({ preventScroll: true });
            return;
        }
        this.hidden = true;
        $('rewardMessage').textContent =
            t('Your reward was claimed, but its status could not be loaded. Reload this page to confirm its dates.');
        setStatus(t('The reward was claimed, but no reward status was returned.'), false);
        renderCode(referralCode, canCreateCode, lastRank);
    });

    async function createCode(event) {
        const button = event.currentTarget;
        setBusy(button, true);
        setStatus('', true);
        const { data, error } = await db.rpc('create_referral_code');
        if (error) {
            setBusy(button, false);
            setStatus(error.message, false);
            return;
        }
        renderCode(data, true, lastRank);
        paintPeople();
        setStatus(t('Your referral code is ready to share.'), true);
        const link = $('copyReferralLink');
        if (link) link.focus();
    }

    $('linkFallbackInput').addEventListener('focus', (event) => event.target.select());

    $('redeemForm').addEventListener('submit', async (event) => {
        event.preventDefault();
        const button = $('redeemButton');
        const input = $('referralInput');
        const code = input.value.trim();
        input.removeAttribute('aria-invalid');
        // The same two checks redeem_referral_code makes first, said before the round trip.
        if (!code) {
            input.setAttribute('aria-invalid', 'true');
            setStatus(t('Enter a referral code'), false, redeemStatus);
            return;
        }
        if (referralCode && code.toUpperCase() === referralCode.toUpperCase()) {
            input.setAttribute('aria-invalid', 'true');
            setStatus(t('You cannot use your own referral code'), false, redeemStatus);
            return;
        }
        setBusy(button, true);
        setStatus('', true, redeemStatus);
        const { error } = await db.rpc('redeem_referral_code', { p_code: code });
        setBusy(button, false);
        if (error) {
            input.setAttribute('aria-invalid', 'true');
            setStatus(error.message, false, redeemStatus);
            return;
        }
        input.value = '';
        input.disabled = true;
        button.disabled = true;
        setStatus(t('Referral code applied. Thanks for joining through a friend!'), true, redeemStatus);
    });

    // A load that failed: the line says why, and Try again reloads the page.
    function loadFailed(message) {
        setStatus(message, false);
        $('refKicker').textContent = '';
        codeContent.innerHTML = `<button class="k-cta" id="retryLoad" type="button">${escapeHtml(t('Try again'))}</button>`;
        $('retryLoad').addEventListener('click', () => location.reload());
    }

    async function start() {
        if (!db) {
            paintHead();
            codeContent.innerHTML = `<div class="k-banner ref-locked">${icon('warning')}<span>${escapeHtml(t('Referrals are unavailable because the connection is not configured.'))}</span></div>`;
            people.innerHTML = '';
            $('redeemForm').hidden = true;
            return;
        }
        const { data: { session }, error: sessionError } = await db.auth.getSession();
        if (sessionError) {
            loadFailed(t('Could not check your sign-in:') + ' ' + sessionError.message);
            return;
        }
        if (!session) {
            leaving = true;
            location.replace('/html/login.html');
            return;
        }

        const [profileResult, referralResult, rewardResult, rank] = await Promise.all([
            db.from('profiles').select('xp').eq('id', session.user.id).maybeSingle(),
            db.rpc('my_referral_info'),
            db.rpc('my_referral_reward_status'),
            // An error (no ranks yet, offline) counts as no rank.
            window.BroteinRanks ? window.BroteinRanks.myRank() : Promise.resolve(null)
        ]);
        if (profileResult.error || !profileResult.data) {
            loadFailed(t('Could not load your profile:') + ' ' + (profileResult.error?.message || t('Profile not found')));
            emptyPeople(t('Referral history is unavailable.'));
            return;
        }
        if (referralResult.error) {
            loadFailed(t('Could not load referrals:') + ' ' + referralResult.error.message);
            emptyPeople(t('Referral history is unavailable.'));
            return;
        }
        if (rewardResult.error) {
            loadFailed(t('Could not load referral rewards:') + ' ' + rewardResult.error.message);
            $('rewardCard').hidden = true;
            emptyPeople(t('Referral history is unavailable.'));
            return;
        }

        const canCreate = (Number(profileResult.data.xp) || 0) >= OLD_XP_GATE || Boolean(rank && rank.placed === true);
        const rows = referralResult.data || [];
        const reward = (rewardResult.data || [])[0] || { referral_count: 0 };
        currentReward = reward;
        renderReward(reward);
        const ownReferral = rows[0] || {};
        renderCode(ownReferral.referral_code, canCreate, rank);
        renderPeople(rows);
        if (rows.some((row) => row.used_code)) {
            $('referralInput').disabled = true;
            $('redeemButton').disabled = true;
            setStatus(t('You have already used a referral code.'), true, redeemStatus);
        }
        loaded = true;
    }

    // Everything above is drawn by script, so a new language redraws it
    // (after i18n.js has walked the page, hence the timeout).
    function redraw() {
        if (!loaded) return;
        renderReward(currentReward);
        renderCode(referralCode, canCreateCode, lastRank);
        paintPeople();
    }
    document.addEventListener('languagechange', () => setTimeout(redraw, 0));
    // i18n.js is deferred: a fast first draw can come before it, so draw once more when it is in.
    if (!window.BroteinI18n) document.addEventListener('DOMContentLoaded', redraw, { once: true });

    $('refBack').innerHTML = icon('caretLeft');
    start().catch((error) => {
        loadFailed(t('Could not load referrals:') + ' ' + error.message);
        emptyPeople(t('Referral history is unavailable.'));
    }).finally(() => {
        if (!leaving) showPage();
    });
})();
