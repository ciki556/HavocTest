(function () {
    const db = window.broteinSupabase;
    const $ = (id) => document.getElementById(id);
    const codeContent = $('codeContent');
    const status = $('referralStatus');
    const redeemStatus = $('redeemStatus');
    const people = $('referralPeople');
    let referralCode = null;

    function setStatus(message, ok, target = status) {
        target.textContent = message || '';
        target.className = 'status ' + (ok ? 'ok' : 'bad');
    }

    function setBusy(button, busy) {
        button.disabled = busy;
        button.setAttribute('aria-busy', String(busy));
    }

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function renderCode(code, level) {
        referralCode = code || null;
        if (referralCode) {
            // New people start on the intro, which keeps the code until their
            // account is made at the end of it.
            const registrationUrl = new URL('/index.html', location.href);
            registrationUrl.searchParams.set('ref', referralCode);
            codeContent.innerHTML = `<div class="referral-code">
                <input class="inp" id="myReferralCode" type="text" value="${referralCode}" aria-label="Your referral code" readonly>
                <button class="btn quiet" id="copyCode" type="button"><i class="ph ph-copy"></i> Copy code</button>
            </div>`;
            codeContent.insertAdjacentHTML('beforeend', `<div class="referral-code referral-link">
                <input class="inp referral-link-input" id="myReferralLink" type="url" value="${registrationUrl.href}" aria-label="Registration link" readonly>
                <button class="btn quiet" id="copyReferralLink" type="button" aria-label="Copy registration link" title="Copy registration link"><i class="ph ph-copy"></i> Copy link</button>
            </div>`);
            $('copyCode').addEventListener('click', async () => {
                try {
                    await navigator.clipboard.writeText(referralCode);
                    setStatus('Referral code copied.', true);
                } catch (error) {
                    $('myReferralCode').focus();
                    $('myReferralCode').select();
                    setStatus('Could not copy automatically. Select and copy your code.', false);
                }
            });
            $('copyReferralLink').addEventListener('click', async () => {
                try {
                    await navigator.clipboard.writeText(registrationUrl.href);
                    setStatus('Registration link copied.', true);
                } catch (error) {
                    $('myReferralLink').focus();
                    $('myReferralLink').select();
                    setStatus('Could not copy automatically. Select and copy the registration link.', false);
                }
            });
            return;
        }

        if (level >= 4) {
            codeContent.innerHTML = '<button class="btn accent" id="createCode" type="button">Create my code</button>';
            $('createCode').addEventListener('click', createCode);
        } else {
            codeContent.innerHTML = `<p class="referral-empty">You are level ${level}. Reach level 4 to create a referral code.</p>`;
        }
    }

    function renderPeople(rows) {
        const invites = rows.filter((row) => row.redeemed_at);
        people.innerHTML = invites.length
            ? invites.map((invite) => {
                const person = invite.invitee_username
                    ? '@' + invite.invitee_username
                    : invite.invitee_name || 'Former member';
                const joined = new Date(invite.redeemed_at).toLocaleDateString();
                return `<div class="referral-person">
                    <b>${escapeHtml(person)}</b>
                    <span>Joined ${escapeHtml(joined)}</span>
                </div>`;
            }).join('')
            : '<p class="referral-empty">No one has used your code yet.</p>';
    }

    function renderReward(reward) {
        const qualified = Number(reward.referral_count) >= 30 || Boolean(reward.qualified_at);
        $('rewardCard').hidden = !qualified;
        if (!qualified) return;

        $('premiumAlreadyNotice').hidden = !reward.premium_active;
        const button = $('claimRewardButton');
        const deadline = reward.claim_deadline ? new Date(reward.claim_deadline) : null;
        const claimed = Boolean(reward.claimed_at);

        if (claimed) {
            button.hidden = true;
            $('rewardCountdown').textContent = '';
            if (reward.reward_pending) {
                $('rewardMessage').textContent =
                    'Your 30 free days will begin after your current Premium ends. Cancel your current Premium in Settings when you are ready to start them.';
            } else if (reward.reward_expires_at) {
                const startsAt = new Date(reward.reward_started_at);
                const expiresAt = new Date(reward.reward_expires_at);
                $('rewardMessage').textContent = startsAt > new Date()
                    ? `Your free 30 days begin ${startsAt.toLocaleDateString()} and end ${expiresAt.toLocaleDateString()}.`
                    : `Your free Premium is active until ${expiresAt.toLocaleDateString()}.`;
            } else {
                $('rewardMessage').textContent = 'Your referral reward has been claimed.';
            }
            return;
        }

        $('rewardMessage').textContent = '';
        if (!deadline || Number.isNaN(deadline.getTime()) || Date.now() >= deadline.getTime()) {
            button.hidden = true;
            $('rewardCountdown').textContent = deadline && !Number.isNaN(deadline.getTime())
                ? `This reward expired on ${deadline.toLocaleDateString()}.`
                : 'This reward offer has expired.';
            return;
        }

        button.hidden = false;
        const daysLeft = Math.ceil((deadline.getTime() - Date.now()) / 86400000);
        $('rewardCountdown').textContent =
            `Claim within ${daysLeft} day${daysLeft === 1 ? '' : 's'} — this offer expires ${deadline.toLocaleDateString()}.`;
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
                'Your reward was claimed, but its status could not be refreshed. Reload this page to confirm its dates.';
            setStatus('Could not refresh the claimed reward: ' + refreshError.message, false);
            return;
        }
        const updatedReward = (data || [])[0];
        if (updatedReward) {
            renderReward(updatedReward);
            const cached = savePremiumStatus(updatedReward);
            setStatus(cached
                ? 'Your referral reward has been claimed.'
                : 'Your referral reward was claimed, but Premium status could not be cached on this device.',
            cached);
            return;
        }
        this.hidden = true;
        $('rewardMessage').textContent =
            'Your reward was claimed, but its status could not be loaded. Reload this page to confirm its dates.';
        setStatus('The reward was claimed, but no reward status was returned.', false);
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
        renderCode(data, 4);
        setStatus('Your referral code is ready to share.', true);
    }

    $('redeemForm').addEventListener('submit', async (event) => {
        event.preventDefault();
        const button = $('redeemButton');
        const code = $('referralInput').value.trim();
        if (!code) return;
        setBusy(button, true);
        setStatus('', true, redeemStatus);
        const { error } = await db.rpc('redeem_referral_code', { p_code: code });
        setBusy(button, false);
        if (error) {
            setStatus(error.message, false, redeemStatus);
            return;
        }
        $('referralInput').value = '';
        $('referralInput').disabled = true;
        button.disabled = true;
        setStatus('Referral code applied. Thanks for joining through a friend!', true, redeemStatus);
    });

    async function start() {
        if (!db) {
            codeContent.innerHTML = '<p class="referral-empty">Referrals are unavailable because the connection is not configured.</p>';
            people.innerHTML = '';
            $('redeemForm').hidden = true;
            return;
        }
        const { data: { session }, error: sessionError } = await db.auth.getSession();
        if (sessionError) {
            setStatus('Could not check your sign-in: ' + sessionError.message, false);
            return;
        }
        if (!session) {
            location.replace('/html/login.html');
            return;
        }

        const [profileResult, referralResult, rewardResult] = await Promise.all([
            db.from('profiles').select('xp').eq('id', session.user.id).maybeSingle(),
            db.rpc('my_referral_info'),
            db.rpc('my_referral_reward_status')
        ]);
        if (profileResult.error || !profileResult.data) {
            setStatus('Could not load your profile: ' + (profileResult.error?.message || 'Profile not found'), false);
            return;
        }
        if (referralResult.error) {
            setStatus('Could not load referrals: ' + referralResult.error.message, false);
            people.innerHTML = '<p class="referral-empty">Referral history is unavailable.</p>';
            return;
        }
        if (rewardResult.error) {
            setStatus('Could not load referral rewards: ' + rewardResult.error.message, false);
            $('rewardCard').hidden = true;
            return;
        }

        const level = window.BroteinXP.levelInfo(profileResult.data.xp || 0).level;
        const rows = referralResult.data || [];
        renderReward((rewardResult.data || [])[0] || { referral_count: 0 });
        const ownReferral = rows[0] || {};
        renderCode(ownReferral.referral_code, level);
        renderPeople(rows);
        if (rows.some((row) => row.used_code)) {
            $('referralInput').disabled = true;
            $('redeemButton').disabled = true;
            setStatus('You have already used a referral code.', true, redeemStatus);
        }
    }

    start().catch((error) => {
        setStatus('Could not load referrals: ' + error.message, false);
        people.innerHTML = '<p class="referral-empty">Referral history is unavailable.</p>';
    });
})();
