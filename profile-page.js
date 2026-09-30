// The profile card, in two modes. Without ?u= it is yours and editable, read
// straight from your own rows. With ?u=handle it is someone else's, read
// through public_profile() because RLS keeps one person out of another's
// tables, and nothing on it can be changed.
(function () {
    const db = window.broteinSupabase;
    const $ = (id) => document.getElementById(id);

    const AVATAR_BUCKET = 'avatars';

    // The handle in the address bar, if there is one.
    const wanted = (new URLSearchParams(location.search).get('u') || '')
        .trim().replace(/^@/, '');

    let user = null;
    let profile = null;
    let savedGyms = [];
    let readonly = false;
    let publicGym = null;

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
        const shift = (d.getDay() + 6) % 7;
        d.setDate(d.getDate() - shift);
        return d;
    }

    function showGuest() {
        $('guestCard').style.display = '';
        $('profileCard').style.display = 'none';
        $('missingCard').style.display = 'none';
    }

    function showMissing(note) {
        $('missingCard').style.display = '';
        $('guestCard').style.display = 'none';
        $('profileCard').style.display = 'none';
        if (note) $('missingNote').textContent = note;
    }

    // ---- rendering --------------------------------------------------------
    function renderIdentity() {
        const isPremium = String(profile.package || 'FREE').toUpperCase() === 'PREMIUM';
        const name = profile.name || 'Unknown';

        $('displayName').textContent = name;
        $('handle').textContent = profile.username ? '@' + profile.username : '';
        $('avatarInitials').textContent = initials(name);
        $('avatarWrap').classList.toggle('is-premium', isPremium);

        if (profile.avatar_url) {
            $('avatarImg').src = profile.avatar_url;
            $('avatarImg').style.display = '';
            $('avatarInitials').style.display = 'none';
        } else {
            $('avatarImg').style.display = 'none';
            $('avatarInitials').style.display = '';
        }

        const level = xpInfo().level;
        const badges = [`<span class="badge level">Level ${level}</span>`];
        badges.push(`<span class="badge ${isPremium ? 'premium' : ''}">${isPremium ? 'Premium' : 'Free'}</span>`);
        if (profile.is_admin) badges.push('<span class="badge">Admin</span>');
        $('badges').innerHTML = badges.join('');

        const joined = profile.created_at ? new Date(profile.created_at) : null;
        $('memberSince').textContent = joined
            ? 'Member since ' + joined.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
            : '';

        $('bioText').textContent = profile.bio ? profile.bio : 'Nothing here yet.';
        $('bioText').classList.toggle('muted', !profile.bio);
    }

    // xp-system.js owns the level curve; fall back to its first level if the
    // script hasn't loaded so the card still renders.
    function xpInfo() {
        const xp = Number(profile && profile.xp) || 0;
        if (window.BroteinXP) return window.BroteinXP.levelInfo(xp);
        return { level: 1, xpIntoLevel: xp, xpForNextLevel: 50, xpRemaining: 50 - xp, percent: 0 };
    }

    function renderXp() {
        const info = xpInfo();
        $('xpFill').style.width = info.percent + '%';
        $('xpTrack').setAttribute('aria-valuenow', String(info.percent));
        $('xpMeta').textContent =
            `${info.xpIntoLevel} / ${info.xpForNextLevel} XP towards level ${info.level + 1}`;
    }

    // The catalogue lives in xp-system.js so the cards and the toasts agree.
    function catalogue(name, fallback) {
        return (window.BroteinXP && window.BroteinXP[name]) || fallback;
    }

    // Only the three most recent live on the profile; the rest are a click away.
    function renderAchievements() {
        const all = catalogue('ACHIEVEMENTS', []);
        const earned = (window.BroteinXP && window.BroteinXP.earnedList)
            ? window.BroteinXP.earnedList(profile && profile.achievements)
            : [];

        const recent = earned.slice(0, 3).map((item) => `
            <div class="ach is-earned">
                <span class="ach-icon">${item.icon}</span>
                <b>${escapeHtml(item.title)}</b>
                <span class="ach-xp">+${item.xp} XP</span>
            </div>`).join('');

        const link = readonly
            ? `achievements.html?u=${encodeURIComponent(profile.username)}`
            : 'achievements.html';

        if (!recent) {
            $('achievementsBox').innerHTML =
                `<p class="muted">${readonly ? 'None earned yet.' : 'None yet.'}
                 <a class="ach-link" href="${link}">See all ${all.length}</a></p>`;
            return;
        }

        $('achievementsBox').innerHTML =
            `<div class="ach-grid is-recent">${recent}</div>` +
            `<a class="ach-more" href="${link}">See all achievements &middot; ${earned.length} of ${all.length}</a>`;
    }

    function renderBody() {
        const rows = [
            ['Weight', profile.weight ? `${profile.weight} ${profile.weight_unit || 'kg'}` : null],
            ['Height', profile.height ? `${profile.height} cm` : null],
            ['Age', profile.age || null],
            ['Gender', profile.gender ? profile.gender[0].toUpperCase() + profile.gender.slice(1) : null]
        ].filter(([, value]) => value);

        $('bodyBox').innerHTML = rows.length
            ? rows.map(([k, v]) => `<div class="row"><span>${k}</span><strong>${escapeHtml(v)}</strong></div>`).join('')
            : '<p class="muted">No stats saved yet. The calculators fill these in.</p>';
    }

    // Monday to Sunday, one flag a day. Your own view works these out from the
    // calendar rows; a visitor is handed them already worked out.
    function renderWeekFlags(flags) {
        const monday = mondayOf(new Date());
        const today = dayKey(new Date());
        const labels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
        let count = 0;

        $('weekStrip').innerHTML = labels.map((label, i) => {
            const day = new Date(monday);
            day.setDate(monday.getDate() + i);
            const isDone = Boolean(flags[i]);
            if (isDone) count += 1;
            const classes = [isDone ? 'done' : '', dayKey(day) === today ? 'today' : ''].filter(Boolean).join(' ');
            return `<i class="${classes}">${label}</i>`;
        }).join('');

        if (count) {
            $('weekNote').textContent = `${count} session${count === 1 ? '' : 's'} this week.`;
        } else {
            $('weekNote').textContent = readonly
                ? 'Nothing this week.'
                : 'Nothing logged this week yet.';
        }
    }

    function renderWeek(logs) {
        const monday = mondayOf(new Date());
        const done = new Set(logs.filter((l) => l.workout_done).map((l) => l.log_date));
        const flags = [];

        for (let i = 0; i < 7; i++) {
            const day = new Date(monday);
            day.setDate(monday.getDate() + i);
            flags.push(done.has(dayKey(day)));
        }
        renderWeekFlags(flags);
    }

    // One gym on show, chosen from the ones you saved. Null means show none.
    function renderFavouriteGym() {
        const box = $('gymBox');

        if (readonly) {
            box.innerHTML = publicGym
                ? `<h3>${escapeHtml(publicGym.name)}</h3>` +
                  (publicGym.address ? `<p>${escapeHtml(publicGym.address)}</p>` : '')
                : '<p class="muted">Not showing one.</p>';
            return;
        }

        const chosen = savedGyms.find((gym) => gym.gym_osm_id === profile.favorite_gym_id);

        if (chosen) {
            box.innerHTML = `<h3>${escapeHtml(chosen.name)}</h3>` +
                (chosen.address ? `<p>${escapeHtml(chosen.address)}</p>` : '');
        } else if (!savedGyms.length) {
            box.innerHTML = '<p class="muted">No saved gyms yet. Star one in the Gym Finder.</p>';
        } else {
            box.innerHTML = '<p class="muted">None chosen.</p>';
        }

        $('gymPick').style.display = savedGyms.length ? '' : 'none';
    }

    function renderGymPicker() {
        const none = `<button type="button" class="pick ${profile.favorite_gym_id ? '' : 'is-on'}" data-gym="">
            <strong>Don't show one</strong><span>Leave this off your profile</span>
        </button>`;

        $('gymPickList').innerHTML = none + savedGyms.map((gym) => `
            <button type="button" class="pick ${gym.gym_osm_id === profile.favorite_gym_id ? 'is-on' : ''}" data-gym="${escapeHtml(gym.gym_osm_id)}">
                <strong>${escapeHtml(gym.name)}</strong>
                <span>${escapeHtml(gym.address || '')}</span>
            </button>`).join('');
    }

    async function chooseGym(gymId) {
        const value = gymId || null;
        const { error } = await db.from('profiles').update({ favorite_gym_id: value }).eq('id', user.id);
        if (error) {
            alert('Could not save that: ' + error.message);
            return;
        }
        profile.favorite_gym_id = value;
        renderFavouriteGym();
        renderGymPicker();
        await window.BroteinXP?.claim();
        $('gymSheet').classList.remove('is-open');
    }

    $('gymPick').addEventListener('click', function () {
        renderGymPicker();
        $('gymSheet').classList.add('is-open');
    });

    $('gymCancel').addEventListener('click', () => $('gymSheet').classList.remove('is-open'));
    $('gymSheet').addEventListener('click', function (event) {
        if (event.target === this) this.classList.remove('is-open');
    });

    $('gymPickList').addEventListener('click', function (event) {
        const button = event.target.closest('[data-gym]');
        if (button) chooseGym(button.dataset.gym);
    });

    // Weeks in a row, counting back from this one, with at least one session.
    function weekStreak(logs) {
        const done = new Set(logs.filter((l) => l.workout_done).map((l) => l.log_date));
        let streak = 0;
        let monday = mondayOf(new Date());

        for (let week = 0; week < 260; week++) {
            let any = false;
            for (let i = 0; i < 7; i++) {
                const day = new Date(monday);
                day.setDate(monday.getDate() + i);
                if (done.has(dayKey(day))) { any = true; break; }
            }
            if (any) streak += 1;
            else if (week > 0) break;
            else if (streak === 0 && week === 0) { /* this week may still be empty */ }
            monday = new Date(monday.setDate(monday.getDate() - 7));
        }
        return streak;
    }

    // ---- avatar -----------------------------------------------------------
    async function uploadAvatar(file) {
        if (!file) return;
        if (!file.type.startsWith('image/')) return;
        if (file.size > 3 * 1024 * 1024) {
            alert('That picture is over 3 MB. Try a smaller one.');
            return;
        }

        const extension = (file.name.split('.').pop() || 'jpg').toLowerCase();
        const path = `${user.id}/avatar.${extension}`;

        const { error } = await db.storage.from(AVATAR_BUCKET)
            .upload(path, file, { upsert: true, contentType: file.type });

        if (error) {
            alert('Could not upload the picture: ' + error.message);
            return;
        }

        const { data } = db.storage.from(AVATAR_BUCKET).getPublicUrl(path);
        // Cache-bust, or the browser keeps showing the old picture at the same URL.
        const url = data.publicUrl + '?v=' + Date.now();

        const saved = await db.from('profiles').update({ avatar_url: url }).eq('id', user.id);
        if (saved.error) {
            alert('Uploaded, but could not save it: ' + saved.error.message);
            return;
        }
        profile.avatar_url = url;
        renderIdentity();
        await window.BroteinXP?.claim();
    }

    $('avatarEdit').addEventListener('click', () => $('avatarFile').click());
    $('avatarFile').addEventListener('change', function () {
        uploadAvatar(this.files && this.files[0]);
        this.value = '';
    });

    // ---- edit sheet -------------------------------------------------------
    function openEdit() {
        $('fieldName').value = profile.name || '';
        $('fieldBio').value = profile.bio || '';
        $('editStatus').textContent = '';
        $('editStatus').className = 'status';
        $('editSheet').classList.add('is-open');
    }

    function closeEdit() {
        $('editSheet').classList.remove('is-open');
    }

    $('editBtn').addEventListener('click', openEdit);
    $('editCancel').addEventListener('click', closeEdit);
    $('editSheet').addEventListener('click', function (event) {
        if (event.target === this) closeEdit();
    });
    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        closeEdit();
        $('gymSheet').classList.remove('is-open');
    });

    $('editSave').addEventListener('click', async function () {
        const name = $('fieldName').value.trim();
        const bio = $('fieldBio').value.trim();
        const status = $('editStatus');

        if (!name) {
            status.textContent = 'Give yourself a name.';
            status.className = 'status bad';
            return;
        }

        this.disabled = true;
        const { error } = await db.from('profiles').update({ name, bio: bio || null }).eq('id', user.id);
        this.disabled = false;

        if (error) {
            status.textContent = error.message;
            status.className = 'status bad';
            return;
        }

        profile.name = name;
        profile.bio = bio;
        renderIdentity();
        window.BroteinXP?.claim();
        status.textContent = 'Saved.';
        status.className = 'status ok';
        setTimeout(closeEdit, 600);
    });

    // ---- someone else's profile -------------------------------------------
    const FRIEND_ACTION = {
        none: '<button class="mini solid" type="button" data-friend="add">Add friend</button>',
        sent: '<button class="mini" type="button" disabled>Request sent</button>',
        incoming: '<button class="mini solid" type="button" data-friend="accept">Accept request</button>',
        friend: null // filled in below, it needs the handle
    };

    function renderFriendAction(relation, handle) {
        if (relation === 'friend') {
            $('friendAction').innerHTML =
                `<a class="mini solid" href="chat.html?u=${encodeURIComponent(handle)}">Message</a>`;
            return;
        }
        $('friendAction').innerHTML = FRIEND_ACTION[relation] || FRIEND_ACTION.none;
    }

    $('friendAction').addEventListener('click', async function (event) {
        const button = event.target.closest('[data-friend]');
        if (!button) return;

        button.disabled = true;
        const call = button.dataset.friend === 'accept'
            ? db.rpc('respond_friend_request', { p_username: profile.username, p_accept: true })
            : db.rpc('send_friend_request', { p_username: profile.username });

        const { error } = await call;
        button.disabled = false;

        if (error) {
            alert(error.message);
            return;
        }

        // Ask again rather than guessing: sending to someone who already asked
        // you makes you friends outright.
        const { data } = await db.rpc('public_profile', { p_username: profile.username });
        renderFriendAction((data && data.relation) || 'sent', profile.username);
    });

    // Strips the page back to what a visitor is allowed to see and do.
    function enterReadonly() {
        readonly = true;
        $('ownActions').style.display = 'none';
        $('viewerActions').style.display = '';
        $('avatarEdit').style.display = 'none';
        $('gymPick').style.display = 'none';
        // Taken out rather than hidden, so Favourite gym becomes the first
        // heading in its column and lines up with "This week".
        $('bodySection').remove();
    }

    async function showSomeoneElse() {
        const { data, error } = await db.rpc('public_profile', { p_username: wanted });

        if (error) return showMissing('Could not load that profile: ' + error.message);
        if (!data) return showMissing(`Nobody goes by @${wanted}.`);

        // Your own handle in the address bar is just your profile.
        if (data.is_self) return showOwn();

        enterReadonly();
        profile = data;
        publicGym = data.favorite_gym || null;

        document.title = `Brotein | ${data.name || '@' + data.username}`;
        $('guestCard').style.display = 'none';
        $('missingCard').style.display = 'none';
        $('profileCard').style.display = '';

        renderIdentity();
        renderXp();
        renderAchievements();
        renderWeekFlags(data.week || []);
        renderFavouriteGym();
        renderFriendAction(data.relation, data.username);

        const joined = data.created_at ? new Date(data.created_at) : null;
        $('statWorkouts').textContent = data.workouts || 0;
        $('statStreak').textContent = data.week_streak || 0;
        $('statGyms').textContent = data.gyms || 0;
        $('statRatings').textContent = data.ratings || 0;
        $('statDays').textContent = joined ? Math.max(0, Math.floor((Date.now() - joined) / 86400000)) : 0;
    }

    // ---- load -------------------------------------------------------------
    async function start() {
        if (!db) return showGuest();

        const { data: { session } } = await db.auth.getSession();
        if (!session) return showGuest();
        user = session.user;

        if (wanted) return showSomeoneElse();
        return showOwn();
    }

    async function showOwn() {
        const { data, error } = await db.from('profiles').select('*').eq('id', user.id).maybeSingle();
        if (error || !data) return showGuest();
        profile = data;

        readonly = false;
        $('ownActions').style.display = '';
        $('viewerActions').style.display = 'none';
        $('guestCard').style.display = 'none';
        $('missingCard').style.display = 'none';
        $('profileCard').style.display = '';

        renderIdentity();
        renderXp();
        renderAchievements();
        renderBody();

        // The workout plan is not read here on purpose: this page is headed for
        // public profiles, and what someone is training is theirs to share on
        // the My plans page, not something to put on show.
        const [logs, gyms, ratings] = await Promise.all([
            db.from('calendar_logs').select('log_date, workout_done').eq('user_id', user.id),
            db.from('favorite_gyms').select('gym_osm_id, name, address').eq('user_id', user.id),
            db.from('gym_ratings').select('gym_osm_id').eq('user_id', user.id)
        ]);

        const logRows = logs.data || [];
        const gymRows = gyms.data || [];

        savedGyms = gymRows;
        renderWeek(logRows);
        renderFavouriteGym();

        const joined = profile.created_at ? new Date(profile.created_at) : null;
        $('statWorkouts').textContent = logRows.filter((l) => l.workout_done).length;
        $('statStreak').textContent = weekStreak(logRows);
        $('statGyms').textContent = gymRows.length;
        $('statRatings').textContent = (ratings.data || []).length;
        $('statDays').textContent = joined ? Math.max(0, Math.floor((Date.now() - joined) / 86400000)) : 0;

        // Catches anything earned without visiting a page that claims, such as
        // a year passing or going Premium.
        const won = await (window.BroteinXP?.claim() || Promise.resolve([]));
        if (won.length) {
            const { data } = await db.from('profiles').select('xp, achievements').eq('id', user.id).maybeSingle();
            if (data) {
                profile.xp = data.xp;
                profile.achievements = data.achievements;
                renderIdentity();
                renderXp();
                renderAchievements();
            }
        }
    }

    start();
})();
