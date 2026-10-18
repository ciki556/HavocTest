// Someone else's public profile. RLS keeps one person out of another's tables,
// so the whole card comes back from public_profile() in one call; body stats,
// email and the workout plan are not among the fields it returns.
//
// Your own hub is dashboard.html, so profile.html with no ?u= goes there.
// profile.html?u=<your own handle> stays here on purpose: that is the preview
// of how other people see you.
(function () {
    const db = window.broteinSupabase;
    const $ = (id) => document.getElementById(id);

    const wanted = (new URLSearchParams(location.search).get('u') || '')
        .trim().replace(/^@/, '');

    let person = null;

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function initials(name) {
        const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
        if (!parts.length) return '–';
        return (parts[0][0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
    }

    function dayKey(date) {
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    }

    function mondayOf(date) {
        const d = new Date(date);
        d.setHours(0, 0, 0, 0);
        d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
        return d;
    }

    function show(which) {
        ['guestCard', 'missingCard', 'profileCard'].forEach((id) => {
            $(id).style.display = id === which ? '' : 'none';
        });
    }

    function missing(note) {
        show('missingCard');
        if (note) $('missingNote').textContent = note;
    }

    // ---- rendering --------------------------------------------------------
    function renderIdentity() {
        const premium = window.BroteinPremium.isActive(person);
        const name = person.name || 'Unknown';

        // Their flame sits beside the name; the streak came with the card.
        // Admins wear the crown whatever their streak, so the flag goes along.
        if (window.BroteinStreak) window.BroteinStreak.know(person.username, person.streak ? person.streak.current : 0, person.is_admin);
        $('displayName').innerHTML = `<span class="identity-name">${escapeHtml(name)}</span>` +
            (window.BroteinStreak ? window.BroteinStreak.badge(person.username, { large: true }) : '');
        $('handle').textContent = '@' + person.username;
        $('avatar').textContent = initials(name);
        $('avatar').dataset.avatar = person.username;

        const chips = [`<span class="chip level">Level ${levelInfo().level}</span>`];
        chips.push(premium
            ? '<span class="chip premium">Premium</span>'
            : '<span class="chip">Free</span>');
        if (person.is_admin) chips.push('<span class="chip">Admin</span>');
        $('chips').innerHTML = chips.join('');

        const joined = person.created_at ? new Date(person.created_at) : null;
        $('memberSince').textContent = joined
            ? 'Member since ' + joined.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
            : '';

        $('bioText').textContent = person.bio || 'Nothing here yet.';
    }

    function levelInfo() {
        const xp = Number(person && person.xp) || 0;
        if (window.BroteinXP) return window.BroteinXP.levelInfo(xp);
        return { level: 1, xpIntoLevel: xp, xpForNextLevel: 50, percent: 0 };
    }

    function renderXp() {
        const info = levelInfo();
        $('xpFill').style.setProperty('--xp', info.percent + '%');
        $('xpTrack').setAttribute('aria-valuenow', String(info.percent));
        $('xpMeta').textContent =
            `${info.xpIntoLevel} / ${info.xpForNextLevel} XP towards level ${info.level + 1}`;
    }

    // Monday to Sunday, one flag a day, worked out server side.
    function renderWeek(flags) {
        const monday = mondayOf(new Date());
        const today = dayKey(new Date());
        const labels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
        let count = 0;

        $('weekStrip').innerHTML = labels.map((label, i) => {
            const day = new Date(monday);
            day.setDate(monday.getDate() + i);
            const isDone = Boolean(flags[i]);
            if (isDone) count += 1;
            const classes = [isDone ? 'on' : '', dayKey(day) === today ? 'today' : ''].filter(Boolean).join(' ');
            return `<i class="${classes}">${label}</i>`;
        }).join('');

        $('weekNote').textContent = count
            ? `${count} session${count === 1 ? '' : 's'} this week.`
            : 'Nothing this week.';
    }

    function renderGym() {
        $('gymBox').innerHTML = person.favorite_gym
            ? `<h3>${escapeHtml(person.favorite_gym.name)}</h3>` +
              (person.favorite_gym.address ? `<p>${escapeHtml(person.favorite_gym.address)}</p>` : '')
            : '<p>Not showing one.</p>';
    }

    function renderAchievements() {
        const all = (window.BroteinXP && window.BroteinXP.ACHIEVEMENTS) || [];
        const earned = (window.BroteinXP && window.BroteinXP.earnedList)
            ? window.BroteinXP.earnedList(person.achievements)
            : [];

        const link = `achievements.html?u=${encodeURIComponent(person.username)}`;
        const recent = earned.slice(0, 3).map((item) => `
            <div class="ach">
                <span class="ic">${item.icon}</span>
                <b>${escapeHtml(item.title)}</b>
                <span>+${item.xp} XP</span>
            </div>`).join('');

        $('achBox').innerHTML = recent
            ? `<div class="ach-row">${recent}</div>
               <a class="seeall" href="${link}">See all achievements, ${earned.length} of ${all.length}</a>`
            : `<p>None earned yet. <a class="seeall" style="display:inline;" href="${link}">See all ${all.length}</a></p>`;
    }

    // ---- the buttons in the top right -------------------------------------
    function renderActions(relation) {
        // Your own profile here is a preview, so there is nothing to act on.
        if (relation === 'self') {
            $('topActions').innerHTML =
                `<span class="chip">This is what others see</span>
                 <a class="btn quiet sm" href="dashboard.html">Back to my profile</a>`;
            return;
        }

        const buttons = {
            none: '<button class="btn accent sm" type="button" data-friend="add">Add friend</button>',
            sent: '<button class="btn quiet sm" type="button" disabled>Request sent</button>',
            incoming: '<button class="btn accent sm" type="button" data-friend="accept">Accept request</button>',
            friend: `<a class="btn accent sm" href="social.html#messages/${encodeURIComponent(person.username)}">Message</a>`
        };

        $('topActions').innerHTML = (buttons[relation] || buttons.none) +
            '<a class="btn quiet sm" href="social.html#people">People</a>';
    }

    $('topActions').addEventListener('click', async function (event) {
        const button = event.target.closest('[data-friend]');
        if (!button) return;

        button.disabled = true;
        const call = button.dataset.friend === 'accept'
            ? db.rpc('respond_friend_request', { p_username: person.username, p_accept: true })
            : db.rpc('send_friend_request', { p_username: person.username });

        const { error } = await call;
        button.disabled = false;
        if (error) return alert(error.message);

        // Ask again rather than guessing: adding someone who already asked you
        // makes you friends outright.
        const { data } = await db.rpc('public_profile', { p_username: person.username });
        renderActions((data && data.relation) || 'sent');
    });

    // ---- load -------------------------------------------------------------
    async function start() {
        try {
            if (!db) return show('guestCard');

            const { data: { session } } = await db.auth.getSession();
            if (!session) return show('guestCard');

            // No handle asked for: your own hub is the page you wanted.
            if (!wanted) {
                window.location.replace('dashboard.html');
                return;
            }

            const { data, error } = await db.rpc('public_profile', { p_username: wanted });
            if (error) return missing('Could not load that profile: ' + error.message);
            if (!data) return missing(`Nobody goes by @${wanted}.`);

            person = data;
            document.title = `Brotein | ${data.name || '@' + data.username}`;
            show('profileCard');

            renderIdentity();
            renderXp();
            renderWeek(data.week || []);
            renderGym();
            renderAchievements();
            renderActions(data.is_self ? 'self' : data.relation);

            // The streak is worked out server side too, with the rest of the card.
            const streak = data.streak || null;
            if (window.BroteinStreak) {
                window.BroteinStreak.render($('streakBox'), streak, { quiet: true });
            }

            const joined = data.created_at ? new Date(data.created_at) : null;
            $('statWorkouts').textContent = data.workouts || 0;
            $('statStreak').textContent = streak ? Number(streak.current) || 0 : (data.week_streak || 0);
            $('statGyms').textContent = data.gyms || 0;
            $('statRatings').textContent = data.ratings || 0;
            $('statDays').textContent = joined
                ? Math.max(0, Math.floor((Date.now() - joined) / 86400000)) : 0;
        } catch (error) {
            missing('Could not load that profile: ' + (error instanceof Error ? error.message : String(error)));
        }
    }

    start();
})();
