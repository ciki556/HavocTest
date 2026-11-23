(function () {
    const db = window.broteinSupabase;
    const $ = (id) => document.getElementById(id);
    // The violet look (css/violet.css, section 8): first letters on the people who joined,
    // how far your code has got, dates as day/month.
    const VIOLET = document.documentElement.dataset.look === 'violet';
    // Thirty friends who join with your code unlock thirty days of Premium.
    const REWARD_AT = 30;
    // Before ranks, level 4 opened a code: 150 XP. XP no longer grows, so
    // that only lets in members who had it then; everyone else gets a rank
    // this season (create_referral_code checks the same).
    const OLD_XP_GATE = 150;
    const codeContent = $('codeContent');
    const status = $('referralStatus');
    const redeemStatus = $('redeemStatus');
    const people = $('referralPeople');
    let referralCode = null;
    let currentReward = { referral_count: 0 };   // the last reward status loaded (the progress bar redraws from it)

    function setStatus(message, ok, target = status) {
        target.textContent = message || '';
        target.className = 'status ' + (ok ? 'ok' : 'bad');
    }

    function setBusy(button, busy) {
        button.disabled = busy;
        button.setAttribute('aria-busy', String(busy));
    }

    // Violet look only. Dates read day/month everywhere: 27/10.
    function dayMonth(date) {
        return String(date.getDate()).padStart(2, '0') + '/' + String(date.getMonth() + 1).padStart(2, '0');
    }

    // The default look writes dates the browser's way; the violet look day/month.
    function shortDate(date) {
        return VIOLET ? dayMonth(date) : date.toLocaleDateString();
    }

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // Text this script composes is translated through i18n.js (keyed by the
    // English); text with numbers in it is translated as a whole, then filled.
    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);
    function fill(template, values) {
        return t(template).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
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
        return fill('Finish {n} more workouts this season to get your rank and create a code.',
            { n: needed.toLocaleString(window.BroteinI18n ? window.BroteinI18n.getLanguage() : undefined) });
    }

    function renderCode(code, canCreate, rank) {
        referralCode = code || null;
        if (referralCode) {
            // New people start on the intro, which keeps the code until their
            // account is made at the end of it.
            const registrationUrl = new URL('/index.html', location.href);
            registrationUrl.searchParams.set('ref', referralCode);
            // The code and its two copy buttons on one row; the link itself
            // isn't shown, its button copies it.
            codeContent.innerHTML = `<div class="referral-code">
                <input class="inp" id="myReferralCode" type="text" value="${referralCode}" aria-label="Your referral code" readonly>
                <button class="btn quiet sm" id="copyCode" type="button" aria-label="Copy referral code" title="Copy referral code"><i class="ph ph-copy" aria-hidden="true"></i> Copy</button>
                <button class="btn ${VIOLET ? 'accent' : 'quiet'} sm" id="copyReferralLink" type="button" aria-label="Copy registration link" title="Copy registration link"><i class="ph ph-link" aria-hidden="true"></i> Copy link</button>
            </div>`;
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
                    // No box to select it in now, so the link is shown to copy by hand.
                    setStatus(`Could not copy automatically. Copy this link: ${registrationUrl.href}`, false);
                }
            });
            return;
        }

        if (canCreate) {
            codeContent.innerHTML = '<button class="btn accent" id="createCode" type="button">Create my code</button>';
            $('createCode').addEventListener('click', createCode);
        } else {
            codeContent.innerHTML = `<p class="referral-empty">${escapeHtml(lockedText(rank))}</p>`;
        }
    }

    function renderPeople(rows) {
        const invites = rows.filter((row) => row.redeemed_at);
        people.innerHTML = invites.length
            ? invites.map((invite) => {
                const person = invite.invitee_username
                    ? '@' + invite.invitee_username
                    : invite.invitee_name || 'Former member';
                const joined = shortDate(new Date(invite.redeemed_at));
                if (VIOLET) {
                    // Their first letter on a disc: the list has no photos, and a
                    // drawn face could stand in for someone who has one.
                    const initial = String(invite.invitee_username || invite.invitee_name || '?').charAt(0).toUpperCase();
                    return `<div class="referral-person"><span class="ref-initial" aria-hidden="true">${escapeHtml(initial)}</span>
                    <b>${escapeHtml(person)}</b>
                    <span>Joined ${escapeHtml(joined)}</span>
                </div>`;
                }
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
                    ? `Your free 30 days begin ${shortDate(startsAt)} and end ${shortDate(expiresAt)}.`
                    : `Your free Premium is active until ${shortDate(expiresAt)}.`;
            } else {
                $('rewardMessage').textContent = 'Your referral reward has been claimed.';
            }
            return;
        }

        $('rewardMessage').textContent = '';
        if (!deadline || Number.isNaN(deadline.getTime()) || Date.now() >= deadline.getTime()) {
            button.hidden = true;
            $('rewardCountdown').textContent = deadline && !Number.isNaN(deadline.getTime())
                ? `This reward expired on ${shortDate(deadline)}.`
                : 'This reward offer has expired.';
            return;
        }

        button.hidden = false;
        const daysLeft = Math.ceil((deadline.getTime() - Date.now()) / 86400000);
        // The violet look's copy: no dash, the date as day/month.
        $('rewardCountdown').textContent = VIOLET
            ? `Claim within ${daysLeft} day${daysLeft === 1 ? '' : 's'}. The offer ends ${dayMonth(deadline)}.`
            : `Claim within ${daysLeft} day${daysLeft === 1 ? '' : 's'} — this offer expires ${deadline.toLocaleDateString()}.`;
    }

    // Violet look only: how many friends joined with your code, out of the
    // thirty that unlock the reward, as a bar that fills violet into white.
    // Shown once there is a code (or someone joined with an old one); left
    // empty it isn't shown. The reward card under it owns the claim deadline.
    function renderProgress(reward) {
        const box = $('referralProgress');
        if (!VIOLET || !box) return;
        const joined = Math.max(0, Number(reward?.referral_count) || 0);
        if (!referralCode && !joined) {
            box.innerHTML = '';
            return;
        }
        const shown = Math.min(joined, REWARD_AT);
        const claimable = !$('rewardCard').hidden && !$('claimRewardButton').hidden;
        const note = shown < REWARD_AT
            ? `${REWARD_AT} friends unlock 30 days of Premium.`
            : claimable ? `You reached ${REWARD_AT}. Claim your Premium below.` : `You reached ${REWARD_AT}.`;
        box.innerHTML = `<div class="ref-progress-top"><b>Friends who joined</b><span>${shown} of ${REWARD_AT}</span></div>
            <div class="ref-track" role="progressbar" aria-label="Friends who joined with your code" aria-valuemin="0" aria-valuemax="${REWARD_AT}" aria-valuenow="${shown}">${shown ? `<i style="width:${(shown / REWARD_AT) * 100}%"></i>` : ''}</div>
            <p class="referral-note">${note}</p>`;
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
            renderProgress(updatedReward);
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
        renderCode(data, true);
        renderProgress(currentReward);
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

        const [profileResult, referralResult, rewardResult, rank] = await Promise.all([
            db.from('profiles').select('xp').eq('id', session.user.id).maybeSingle(),
            db.rpc('my_referral_info'),
            db.rpc('my_referral_reward_status'),
            // An error (no ranks yet, offline) counts as no rank.
            window.BroteinRanks ? window.BroteinRanks.myRank() : Promise.resolve(null)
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

        const canCreate = (Number(profileResult.data.xp) || 0) >= OLD_XP_GATE || Boolean(rank && rank.placed === true);
        const rows = referralResult.data || [];
        const reward = (rewardResult.data || [])[0] || { referral_count: 0 };
        currentReward = reward;
        renderReward(reward);
        const ownReferral = rows[0] || {};
        renderCode(ownReferral.referral_code, canCreate, rank);
        renderProgress(reward);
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
