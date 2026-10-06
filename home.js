// The logged-in home: your friends' feed first, with today's session, your
// week and your notifications beside it. Social interactions come from
// social-feed.js, the rail from rail.js; this file does the rest.
(function () {
    const db = window.broteinSupabase;
    const $ = (id) => document.getElementById(id);

    function dayKey(date) {
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    }

    function mondayOf(date) {
        const d = new Date(date);
        d.setHours(0, 0, 0, 0);
        d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
        return d;
    }

    function greeting(name) {
        const hour = new Date().getHours();
        const part = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
        const first = String(name || '').trim().split(/\s+/)[0];
        return first ? `${part}, ${first}` : part;
    }

    function promptIcon(title) {
        const name = String(title || '').toLowerCase();
        if (/\b(leg|legs|lower)\b/.test(name)) return 'ph-person-simple-run';
        if (/\b(chest|push|upper)\b/.test(name)) return 'ph-barbell';
        if (/\b(pull|back)\b/.test(name)) return 'ph-hand-grabbing';
        if (/\b(arm|arms|biceps|triceps)\b/.test(name)) return 'ph-hand-fist';
        return 'ph-barbell';
    }

    function setPromptIcon(icon) {
        $('promptIcon').className = 'day-icon ph ' + icon;
    }

    function setHeroModel(model) {
        const stage = $('stage3d');
        if (!stage) return;
        stage.dataset.model = model;
        stage.setAttribute('aria-label', model === 'beach-chair' ? 'A beach chair, slowly turning' : 'A dumbbell, slowly turning');
        stage.dispatchEvent(new Event('modelready'));
    }

    // What today asks of you: the session's name big, one button under it.
    function renderPrompt(planRow, overrides, doneToday) {
        const kicker = $('promptKicker'), title = $('promptTitle'), text = $('promptText'), btn = $('promptBtn');
        $('promptCard').classList.remove('is-complete');
        if (!planRow) {
            setHeroModel('dumbbell');
            kicker.textContent = 'Today';
            setPromptIcon('ph-calendar-blank');
            title.textContent = 'No plan yet';
            text.textContent = 'Answer nine questions and your week is built for you.';
            btn.innerHTML = 'Build my plan <i class="ph ph-arrow-right"></i>';
            btn.href = 'plan.html';
            return;
        }
        const slot = weeklyScheduleFromRow(planRow, overrides)[(new Date().getDay() + 6) % 7];
        if (!slot || slot.type !== 'training') {
            setHeroModel('beach-chair');
            kicker.textContent = 'Today';
            setPromptIcon('ph-bed');
            title.textContent = 'Rest day';
            text.textContent = 'Nothing scheduled. Recovery is part of the plan.';
            btn.innerHTML = 'See the week <i class="ph ph-arrow-right"></i>';
            btn.href = 'calendar.html';
            btn.className = 'btn quiet';
            return;
        }
        setHeroModel('dumbbell');
        const session = slot.session;
        setPromptIcon(promptIcon(session.title));
        kicker.textContent = `Today, day ${slot.dayNumber} of ${planRow.days}`;
        title.textContent = session.title;
        text.textContent = `${session.exercises.length} exercises${session.minutes ? `, about ${session.minutes} minutes` : ''}`;
        if (doneToday) {
            $('promptCard').classList.add('is-complete');
            text.innerHTML = '<i class="ph ph-check" aria-hidden="true"></i> Workout done';
            btn.innerHTML = 'See your sets <i class="ph ph-arrow-right"></i>';
            btn.className = 'btn quiet';
        } else {
            btn.innerHTML = 'Start workout <i class="ph ph-arrow-right"></i>';
        }
        btn.href = 'workout.html';
    }

    function renderWeek(logs, planRow, overrides) {
        const monday = mondayOf(new Date());
        const today = dayKey(new Date());
        const done = new Set(logs.filter((l) => l.workout_done).map((l) => l.log_date));
        const schedule = planRow ? weeklyScheduleFromRow(planRow, overrides) : [];
        const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
        let count = 0;
        $('weekStrip').innerHTML = dayNames.map((dayName, i) => {
            const day = new Date(monday);
            day.setDate(monday.getDate() + i);
            const key = dayKey(day);
            const isDone = done.has(key);
            const isRest = !isDone && schedule[i]?.type === 'rest';
            const isMissed = !isDone && !isRest && schedule[i]?.type === 'training' && key < today;
            const isScheduled = !isDone && !isRest && !isMissed && schedule[i]?.type === 'training';
            if (isDone) count += 1;

            const icon = isDone ? 'check' : isRest ? 'bed' : isMissed ? 'x' : isScheduled ? 'barbell' : '';
            const status = isDone ? 'workout complete' : isRest ? 'rest day' : isMissed ? 'missed workout'
                : schedule[i]?.type === 'training' ? 'workout scheduled' : 'no workout scheduled';
            const classes = [isDone ? 'on' : '', isRest ? 'rest' : '', isMissed ? 'missed' : '', isScheduled ? 'scheduled' : '', key === today ? 'today' : '']
                .filter(Boolean).join(' ');
            const marker = icon ? `<span class="week-status"><i class="ph ph-${icon}" aria-hidden="true"></i></span>` : '';
            return `<i class="${classes}" role="img" title="${dayName} — ${status}" aria-label="${dayName}: ${status}">${marker}</i>`;
        }).join('');
        const target = planRow ? Number(planRow.days) : 0;
        $('weekNote').textContent = target
            ? (count < target ? `${count} of ${target} sessions done` : `${count} done. Week complete.`)
            : (count ? `${count} session${count === 1 ? '' : 's'} this week` : 'Nothing logged yet this week');

        $('weekRingText').textContent = target ? `${count}/${target}` : String(count);
        $('weekRing').setAttribute('aria-label', target ? `${count} of ${target} sessions this week` : `${count} sessions this week`);
        const pct = target ? Math.min(100, Math.round(count / target * 100)) : (count ? 100 : 0);
        if (window.BroteinUI) window.BroteinUI.ring($('weekRingFill'), pct);
    }

    async function start() {
        $('todayLabel').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
        if (!db) return;
        const { data: { session } } = await db.auth.getSession();
        if (!session) return;   // gate.js is already sending them to log in
        const user = session.user;

        const since = mondayOf(new Date());
        const [profileRes, planRes, logsRes] = await Promise.all([
            db.from('profiles').select('name, training_day_overrides').eq('id', user.id).maybeSingle(),
            db.from('workout_plans').select('*').eq('user_id', user.id).maybeSingle(),
            db.from('calendar_logs').select('log_date, workout_done').eq('user_id', user.id).gte('log_date', dayKey(since))
        ]);

        const profile = profileRes.data || {};
        $('greeting').textContent = greeting(profile.name || user.user_metadata?.name);

        const logs = logsRes.data || [];
        const planRow = planRes.data || null;
        const overrides = Array.isArray(profile.training_day_overrides) ? profile.training_day_overrides : null;
        renderPrompt(planRow, overrides, logs.some((l) => l.log_date === dayKey(new Date()) && l.workout_done));
        renderWeek(logs, planRow, overrides);
    }

    start();
})();
