// The hub: who you are, what you are training today, what your plans say and
// how the last few weeks have gone. Everything here is your own data, read
// straight from your own rows.
(function () {
    const db = window.broteinSupabase;
    const $ = (id) => document.getElementById(id);

    let user = null;
    let profile = null;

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

    // Monday is 0 here, to match the week strip and the plan's day layout.
    function weekdayIndex(date) {
        return (date.getDay() + 6) % 7;
    }

    function showGuest() {
        $('guestCard').style.display = '';
        $('board').style.display = 'none';
    }

    // ---- identity ---------------------------------------------------------
    function renderIdentity() {
        const premium = window.BroteinPremium.isActive(profile);
        const name = profile.name || 'Unknown';
        // Your flame sits beside your name; streak.js fills the slot in.
        $('displayName').innerHTML = `<span class="identity-name">${escapeHtml(name)}</span>` +
            (window.BroteinStreak && profile.username ? window.BroteinStreak.badge(profile.username, { large: true }) : '');
        $('handle').textContent = profile.username ? '@' + profile.username : '';
        // Everyone's picture is their blobatar for now (avatars.js draws it).
        $('avatar').textContent = initials(name);
        $('avatar').dataset.avatar = profile.username || user.id;

        const chips = [];
        if (premium) chips.push('<span class="chip premium avatar-premium" id="premiumBadge"><i class="ph ph-star" aria-hidden="true"></i>Premium</span>');
        if (profile.is_admin) chips.push('<span class="chip">Admin</span>');
        chips.push(`<span class="chip level">Level ${levelInfo().level}</span>`);
        $('chips').innerHTML = chips.join('');

        // Without a username there is no public profile to look at.
        $('viewPublic').style.display = profile.username ? '' : 'none';
        if (profile.username) {
            $('viewPublic').setAttribute('href', 'profile.html?u=' + encodeURIComponent(profile.username));
        }
    }

    function levelInfo() {
        const xp = Number(profile && profile.xp) || 0;
        if (window.BroteinXP) return window.BroteinXP.levelInfo(xp);
        return { level: 1, xpIntoLevel: xp, xpForNextLevel: 50, percent: 0 };
    }

    function renderXp() {
        const info = levelInfo();
        $('xpFill').style.setProperty('--xp', info.percent + '%');
        $('xpTrack').setAttribute('aria-valuenow', String(info.percent));
        $('xpMeta').textContent = `${info.xpIntoLevel}/${info.xpForNextLevel} XP`;
    }

    // ---- today's training -------------------------------------------------
    // The exercise lines arrive as "Name — 4 × 6–8", the one shape both the
    // questionnaire plans and the older ones produce.
    function liftRow(line, index) {
        const parts = String(line).split(' — ');
        const name = parts[0] || line;
        const sets = parts[1] || '';
        return `<div class="lift">
            <span class="n">${String(index + 1).padStart(2, '0')}</span>
            <b>${escapeHtml(name)}</b>
            <span class="sets">${escapeHtml(sets)}</span>
        </div>`;
    }

    function renderTraining(planRow, doneToday) {
        if (!planRow) {
            $('trainingBody').innerHTML = `<div class="empty">
                <p>Answer a few questions and the plan builder writes you one.</p>
                <a class="btn accent" href="plan.html">Build a workout plan <i class="ph ph-arrow-right"></i></a>
            </div>`;
            return;
        }

        const goals = { loss: 'Fat loss', maintain: 'Maintenance', gain: 'Weight gain', muscle: 'Muscle gain', strength: 'Strength', health: 'Staying in shape', custom: 'Own plan' };
        $('planSummary').textContent =
            `${planRow.days} days a week, ${goals[planRow.goal] || planRow.goal}`;

        const schedule = weeklyScheduleFromRow(planRow, profile.training_day_overrides);
        const today = schedule[weekdayIndex(new Date())];

        if (!today || today.type !== 'training') {
            $('sessionTag').style.display = '';
            $('sessionTag').className = 'session-tag rest';
            $('sessionTag').textContent = 'Rest day';
            $('trainingBody').innerHTML = `<div class="empty">
                <p>Nothing scheduled today. The next session is waiting in your plan.</p>
                <a class="btn quiet" href="my-plans.html">Open plan</a>
            </div>`;
            return;
        }

        const session = today.session;
        $('sessionTag').style.display = '';
        $('sessionTag').className = 'session-tag';
        $('sessionTag').textContent = `Day ${today.dayNumber}: ${session.title}`;

        $('trainingBody').innerHTML =
            `<div class="lifts">${session.exercises.map(liftRow).join('')}</div>
             <div class="card-foot">
                <span class="meta">${session.exercises.length} exercises${session.minutes ? `, about ${session.minutes} minutes` : ''}</span>
                <span class="acts">
                    <a class="btn quiet sm" href="my-plans.html">Open plan</a>
                    <a class="btn ${doneToday ? 'quiet' : 'accent'} sm" href="workout.html">
                        ${doneToday ? 'Done today' : 'Start workout'} <i class="ph ph-arrow-right"></i>
                    </a>
                </span>
             </div>`;
    }

    // ---- food plan --------------------------------------------------------
    function renderFood(foodRow) {
        if (!foodRow) {
            $('foodBody').innerHTML = `<div class="empty">
                <p>Work out what to eat around your training.</p>
                <a class="btn accent" href="food-plan.html">Build a food plan <i class="ph ph-arrow-right"></i></a>
            </div>`;
            return;
        }

        const goals = { loss: 'Fat loss', maintain: 'Maintenance', gain: 'Weight gain', muscle: 'Muscle gain' };
        $('foodGoal').style.display = '';
        $('foodGoal').textContent = goals[foodRow.goal] || foodRow.goal;
        $('foodSummary').textContent = 'Daily targets';

        const number = (value) => Number(value || 0).toLocaleString();

        $('foodBody').innerHTML = `
            <div class="macros">
                <div class="macro"><b>${number(foodRow.daily_target_calories)}</b><span>kcal a day</span></div>
                <div class="macro"><b>${number(foodRow.protein_target_g)} g</b><span>protein a day</span></div>
                <div class="macro"><b>${number(foodRow.maintenance_calories)}</b><span>kcal maintenance</span></div>
                <div class="macro"><b>${number(foodRow.weekly_target_calories)}</b><span>kcal a week</span></div>
            </div>
            <div class="card-foot">
                <span class="meta">Built ${new Date(foodRow.created_at).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}</span>
                <a class="btn quiet sm" href="food-plan.html">Open plan</a>
            </div>`;
    }

    // ---- the week and the weeks behind it ---------------------------------
    function renderWeek(logs, planRow) {
        const monday = mondayOf(new Date());
        const today = dayKey(new Date());
        const done = new Set(logs.filter((l) => l.workout_done).map((l) => l.log_date));
        const schedule = planRow ? weeklyScheduleFromRow(planRow, profile.training_day_overrides) : [];
        const labels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
        let count = 0;

        const stripHtml = labels.map((label, i) => {
            const day = new Date(monday);
            day.setDate(monday.getDate() + i);
            const key = dayKey(day);
            const isDone = done.has(key);
            const isMissed = !isDone && key < today && schedule[i]?.type === 'training';
            if (isDone) count += 1;
            const classes = [isDone ? 'on' : '', isMissed ? 'missed' : '', key === today ? 'today' : ''].filter(Boolean).join(' ');
            const workout = schedule[i]?.type === 'training'
                ? `<span class="week-workout">${escapeHtml(schedule[i].session.title)}</span>`
                : '';
            return `<i class="${classes}"><span>${label}</span>${workout}</i>`;
        }).join('');
        if ($('weekStrip')) $('weekStrip').innerHTML = stripHtml;

        $('statWeek').textContent = count;
        if (!$('weekNote')) return;

        const target = planRow ? Number(planRow.days) : 0;
        if (target && count < target) {
            $('weekNote').textContent = `${count} done, ${target - count} to go.`;
        } else if (target) {
            $('weekNote').textContent = `${count} done. Week complete.`;
        } else {
            $('weekNote').textContent = count
                ? `${count} session${count === 1 ? '' : 's'} this week.`
                : 'Nothing logged this week yet.';
        }
    }

    function renderWeekBars(logs, planRow) {
        const done = logs.filter((l) => l.workout_done).map((l) => l.log_date);
        const thisMonday = mondayOf(new Date());
        const target = planRow ? Number(planRow.days) : 0;
        const weeks = [];

        for (let back = 5; back >= 0; back--) {
            const start = new Date(thisMonday);
            start.setDate(thisMonday.getDate() - back * 7);
            const end = new Date(start);
            end.setDate(start.getDate() + 7);

            const startKey = dayKey(start);
            const endKey = dayKey(end);
            weeks.push({
                count: done.filter((d) => d >= startKey && d < endKey).length,
                label: `${start.getDate()}/${start.getMonth() + 1}`
            });
        }

        // Scale against the busiest week, or the plan's target if that is higher.
        const peak = Math.max(target, ...weeks.map((w) => w.count), 1);

        $('weekBars').innerHTML = weeks.map((week) => {
            const height = Math.round((week.count / peak) * 100);
            const ghost = week.count === 0 ? ' ghost' : '';
            return `<span class="bar-col">
                <i class="${ghost}" style="height:${Math.max(height, week.count ? 8 : 3)}%"></i>
                <span>${week.label}</span>
            </span>`;
        }).join('');
    }

    // ---- achievements -----------------------------------------------------
    function renderAchievements() {
        const all = (window.BroteinXP && window.BroteinXP.ACHIEVEMENTS) || [];
        const earned = (window.BroteinXP && window.BroteinXP.earnedList)
            ? window.BroteinXP.earnedList(profile.achievements)
            : [];

        $('achCount').textContent = `${earned.length} of ${all.length} earned`;

        const recent = earned.slice(0, 3).map((item) => `
            <div class="ach">
                <span class="ic">${item.icon}</span>
                <b>${escapeHtml(item.title)}</b>
                <span>+${item.xp} XP</span>
            </div>`).join('');

        $('achBody').innerHTML = recent
            ? `<div class="ach-row">${recent}</div>
               <a class="seeall" href="achievements.html">See all achievements</a>`
            : `<p class="sub" style="margin:0;">None yet. <a class="seeall" style="display:inline; margin:0;" href="achievements.html">See all ${all.length}</a></p>`;
    }

    // The streak comes from the server (streak.js asks my_streak()), so the
    // number here and the one on your public profile can never differ.
    // `pending` is that request, started early by start().
    async function renderStreak(pending) {
        if (!window.BroteinStreak) return;
        const streak = await pending;
        window.BroteinStreak.render($('streakCard'), streak);
        $('statStreak').textContent = streak ? Number(streak.current) || 0 : 0;
        if (streak) window.BroteinStreak.know(profile.username, streak.current, profile.is_admin);
        // The mark beside your own name, drawn from your own streak (no username
        // needed): the tier's picture, or the crown for an admin.
        const mark = window.BroteinStreak.tierIcon(streak ? streak.current : 0, { large: true, admin: profile.is_admin });
        const slot = $('displayName').querySelector('.flame');
        if (slot) slot.outerHTML = mark; else if (mark) $('displayName').insertAdjacentHTML('beforeend', mark);
    }

    // ---- editing: the About text and the favourite gym live here now ------
    const AVATAR_BUCKET = 'avatars';
    let savedGyms = [];

    function renderGymPicker() {
        const none = `<button type="button" class="pick ${profile.favorite_gym_id ? '' : 'is-on'}" data-gym="">
            <strong>Don't show one</strong><span>Leave this off your profile</span>
        </button>`;

        $('gymPickList').innerHTML = savedGyms.length
            ? none + savedGyms.map((gym) => `
                <button type="button" class="pick ${gym.gym_osm_id === profile.favorite_gym_id ? 'is-on' : ''}" data-gym="${escapeHtml(gym.gym_osm_id)}">
                    <strong>${escapeHtml(gym.name)}</strong>
                    <span>${escapeHtml(gym.address || '')}</span>
                </button>`).join('')
            : '<p class="sub" style="margin:0;">No saved gyms yet. Star one in the Gym Finder.</p>';
    }

    $('gymPickList').addEventListener('click', function (event) {
        const button = event.target.closest('[data-gym]');
        if (!button) return;
        // Chosen now, saved with the rest of the form.
        profile.favorite_gym_id = button.dataset.gym || null;
        renderGymPicker();
    });

    function openEdit() {
        $('fieldName').value = profile.name || '';
        $('fieldBio').value = profile.bio || '';
        $('editStatus').textContent = '';
        $('editStatus').className = 'status';
        renderGymPicker();
        $('editSheet').classList.add('is-open');
    }

    function closeEdit() { $('editSheet').classList.remove('is-open'); }

    $('editBtn').addEventListener('click', openEdit);
    $('editCancel').addEventListener('click', closeEdit);
    $('editSheet').addEventListener('click', function (event) {
        if (event.target === this) closeEdit();
    });
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') closeEdit();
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
        const { error } = await db.from('profiles').update({
            name,
            bio: bio || null,
            favorite_gym_id: profile.favorite_gym_id || null
        }).eq('id', user.id);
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

    // ---- profile picture --------------------------------------------------
    async function uploadAvatar(file) {
        if (!file || !file.type.startsWith('image/')) return;
        if (file.size > 3 * 1024 * 1024) {
            alert('That picture is over 3 MB. Try a smaller one.');
            return;
        }

        const extension = (file.name.split('.').pop() || 'jpg').toLowerCase();
        const path = `${user.id}/avatar.${extension}`;

        const { error } = await db.storage.from(AVATAR_BUCKET)
            .upload(path, file, { upsert: true, contentType: file.type });

        if (error) return alert('Could not upload the picture: ' + error.message);

        const { data } = db.storage.from(AVATAR_BUCKET).getPublicUrl(path);
        // Cache-bust, or the browser keeps showing the old picture at the same URL.
        const url = data.publicUrl + '?v=' + Date.now();

        const saved = await db.from('profiles').update({ avatar_url: url }).eq('id', user.id);
        if (saved.error) return alert('Uploaded, but could not save it: ' + saved.error.message);

        profile.avatar_url = url;
        renderIdentity();
        await window.BroteinXP?.claim();
    }

    $('avatarEdit').addEventListener('click', () => $('avatarFile').click());
    $('avatarFile').addEventListener('change', function () {
        uploadAvatar(this.files && this.files[0]);
        this.value = '';
    });

    // ---- load -------------------------------------------------------------
    async function start() {
        $('todayLabel').textContent = new Date().toLocaleDateString(undefined, {
            weekday: 'long', day: 'numeric', month: 'long'
        });

        if (!db) return showGuest();

        const { data: { session } } = await db.auth.getSession();
        if (!session) return showGuest();
        user = session.user;

        // None of these need the profile row, so they go out alongside it
        // instead of one round trip later.
        const rest = Promise.all([
            db.from('calendar_logs').select('log_date, workout_done').eq('user_id', user.id),
            db.from('workout_plans').select('*').eq('user_id', user.id).maybeSingle(),
            db.from('food_plans').select('*').eq('user_id', user.id).maybeSingle(),
            db.from('gym_ratings').select('gym_osm_id').eq('user_id', user.id),
            db.from('favorite_gyms').select('gym_osm_id, name, address').eq('user_id', user.id)
        ]);
        const streakRequest = window.BroteinStreak ? window.BroteinStreak.mine() : Promise.resolve(null);

        const { data, error } = await db.from('profiles').select('*').eq('id', user.id).maybeSingle();
        if (error || !data) return showGuest();
        profile = data;

        $('guestCard').style.display = 'none';
        $('board').style.display = '';

        renderIdentity();
        renderXp();
        renderAchievements();
        renderStreak(streakRequest);

        const [logs, plans, food, ratings, gyms] = await rest;

        savedGyms = gyms.data || [];

        const logRows = logs.data || [];
        const planRow = plans.data || null;

        if ($('trainingCard')) renderTraining(planRow, logRows.some(
            (l) => l.log_date === dayKey(new Date()) && l.workout_done
        ));
        if ($('foodCard')) renderFood(food.data || null);
        renderWeek(logRows, planRow);
        renderWeekBars(logRows, planRow);

        const joined = profile.created_at ? new Date(profile.created_at) : null;
        $('statWorkouts').textContent = logRows.filter((l) => l.workout_done).length;
        $('statRatings').textContent = (ratings.data || []).length;
        $('statDays').textContent = joined
            ? Math.max(0, Math.floor((Date.now() - joined) / 86400000)) : 0;

        // Catches anything earned without visiting a page that claims it.
        const won = await (window.BroteinXP?.claim() || Promise.resolve([]));
        if (won.length) {
            const fresh = await db.from('profiles').select('xp, achievements').eq('id', user.id).maybeSingle();
            if (fresh.data) {
                profile.xp = fresh.data.xp;
                profile.achievements = fresh.data.achievements;
                renderIdentity();
                renderXp();
                renderAchievements();
            }
        }
    }

    start();
})();
