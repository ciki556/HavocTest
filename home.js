// The logged-in home: your friends' feed first, with today's session, your
// week and your chats beside it. The feed and the chats come from
// social-feed.js; this file does the rest.
(function () {
    const db = window.broteinSupabase;
    const $ = (id) => document.getElementById(id);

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

    // What today asks of you, in one line with one button.
    function renderPrompt(planRow, overrides, doneToday) {
        const title = $('promptTitle'), text = $('promptText'), btn = $('promptBtn');
        if (!planRow) {
            title.textContent = 'No plan yet';
            text.textContent = 'Answer nine questions and your week is built for you.';
            btn.textContent = 'Build my plan';
            btn.href = 'plan.html';
            return;
        }
        const slot = weeklyScheduleFromRow(planRow, overrides)[(new Date().getDay() + 6) % 7];
        if (!slot || slot.type !== 'training') {
            title.textContent = 'Rest day';
            text.textContent = 'Nothing scheduled. Recovery is part of the plan.';
            btn.textContent = 'See the week';
            btn.href = 'calendar.html';
            return;
        }
        const session = slot.session;
        title.textContent = `Day ${slot.dayNumber} · ${session.title}`;
        text.textContent = `${session.exercises.length} exercises${session.minutes ? ` · about ${session.minutes} minutes` : ''}`;
        if (doneToday) {
            title.textContent += ' · done';
            text.textContent = 'Nice work. Your sets are saved.';
            btn.textContent = 'See your sets';
            btn.className = 'btn edge sm';
        } else {
            btn.textContent = 'Start workout';
        }
        btn.href = 'workout.html';
    }

    function renderWeek(logs, planRow) {
        const monday = mondayOf(new Date());
        const today = dayKey(new Date());
        const done = new Set(logs.filter((l) => l.workout_done).map((l) => l.log_date));
        let count = 0;
        $('weekStrip').innerHTML = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((label, i) => {
            const day = new Date(monday);
            day.setDate(monday.getDate() + i);
            const key = dayKey(day);
            if (done.has(key)) count += 1;
            return `<i class="${[done.has(key) ? 'on' : '', key === today ? 'today' : ''].filter(Boolean).join(' ')}">${label}</i>`;
        }).join('');
        const target = planRow ? Number(planRow.days) : 0;
        $('weekNote').textContent = target
            ? (count < target ? `${count} of ${target} sessions done` : `${count} done. Week complete.`)
            : (count ? `${count} session${count === 1 ? '' : 's'} this week` : 'Nothing logged yet this week');
    }

    $('logoutBtn').addEventListener('click', function () {
        localStorage.removeItem('brotein_current_user');
        const done = db ? db.auth.signOut() : Promise.resolve();
        done.finally(() => { window.location.href = 'index.html'; });
    });

    async function start() {
        $('todayLabel').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
        if (!db) return;
        const { data: { session } } = await db.auth.getSession();
        if (!session) return;   // gate.js is already sending them to log in
        const user = session.user;

        const since = mondayOf(new Date());
        const [profileRes, planRes, logsRes, requests] = await Promise.all([
            db.from('profiles').select('name, avatar_url, is_admin, package, training_day_overrides').eq('id', user.id).maybeSingle(),
            db.from('workout_plans').select('*').eq('user_id', user.id).maybeSingle(),
            db.from('calendar_logs').select('log_date, workout_done').eq('user_id', user.id).gte('log_date', dayKey(since)),
            db.rpc('my_friend_requests')
        ]);

        const profile = profileRes.data || {};
        const face = profile.avatar_url
            ? `<img src="${escapeHtml(profile.avatar_url)}" alt="" />`
            : escapeHtml(initials(profile.name || user.user_metadata?.name));
        $('topAvatar').innerHTML = face;
        $('meAvatar').innerHTML = face;
        if (profile.is_admin) $('adminLink').style.display = '';
        if (String(profile.package || 'FREE').toUpperCase() !== 'PREMIUM') document.getElementById('upgradeLink').style.display = '';

        const logs = logsRes.data || [];
        const planRow = planRes.data || null;
        const overrides = Array.isArray(profile.training_day_overrides) ? profile.training_day_overrides : null;
        renderPrompt(planRow, overrides, logs.some((l) => l.log_date === dayKey(new Date()) && l.workout_done));
        renderWeek(logs, planRow);

        const incoming = (requests.data || []).filter((r) => r.direction === 'incoming').length;
        if (incoming) {
            $('bell').classList.add('has-new');
            $('messagesLink').insertAdjacentHTML('beforeend', `<span class="tag">${incoming}</span>`);
        }
    }

    start();
})();
