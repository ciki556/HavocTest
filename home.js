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

    // A session moved in the calendar is a snapshot from the day it was moved,
    // so exercise swaps saved since then are laid over it (plan-engine.js).
    function withPlanSwaps(session, planRow) {
        // Even with no swaps left, a snapshot taken while one was on goes back
        // to the plan's own lines.
        if (!session || typeof applyExerciseSwaps !== 'function') return session;
        return applyExerciseSwaps(session, (planRow && planRow.exercise_swaps) || null);
    }

    function setHeroModel(model) {
        const stage = $('stage3d');
        if (!stage) return;
        stage.dataset.model = model;
        stage.setAttribute('aria-label', model === 'beach-chair' ? 'A beach chair, slowly turning' : 'A dumbbell, slowly turning');
        stage.dispatchEvent(new Event('modelready'));
    }

    // What today asks of you: the session's name big, one button under it.
    function renderPrompt(planRow, overrides, doneToday, moves) {
        const kicker = $('promptKicker'), title = $('promptTitle'), text = $('promptText'), btn = $('promptBtn');
        $('promptCard').classList.remove('is-complete');
        if (!planRow) {
            setHeroModel('dumbbell');
            kicker.textContent = 'Today';
            setPromptIcon('ph-calendar-blank');
            title.textContent = 'No plan yet';
            text.textContent = 'Answer nine questions and your week is built for you, or pick your own exercises.';
            btn.innerHTML = 'Build my plan <i class="ph ph-arrow-right"></i>';
            btn.href = 'plan.html';
            return;
        }
        let slot = weeklyScheduleFromRow(planRow, overrides)[(new Date().getDay() + 6) % 7];
        // A session moved in the calendar lands on a rest day, and the day it
        // came from is free: today follows the move, not just the weekly plan.
        const todayKey = dayKey(new Date());
        const movedIn = (moves || []).find((m) => m.rescheduled_date === todayKey && m.session_data);
        if (movedIn) slot = { type: 'training', session: withPlanSwaps(movedIn.session_data, planRow), moved: true };
        else if ((moves || []).some((m) => m.original_date === todayKey)) slot = { type: 'rest' };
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
        kicker.textContent = slot.moved ? 'Today, a session you moved here' : `Today, day ${slot.dayNumber} of ${planRow.days}`;
        // Hand-picked plans name their days after body parts ("Back"), which
        // the translator would otherwise read as the navigation word.
        title.toggleAttribute('data-no-translate', planRow.answers?.kind === 'custom');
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

    // The ring in the today card: sessions done this week against the plan.
    function renderWeek(logs, planRow) {
        const monday = mondayOf(new Date());
        const done = new Set(logs.filter((l) => l.workout_done).map((l) => l.log_date));
        let count = 0;
        for (let i = 0; i < 7; i++) {
            const day = new Date(monday);
            day.setDate(monday.getDate() + i);
            if (done.has(dayKey(day))) count += 1;
        }
        const target = planRow ? Number(planRow.days) : 0;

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
        renderStreak();   // needs nothing below; asked for alongside it

        const since = mondayOf(new Date());
        const [profileRes, planRes, logsRes, movesRes] = await Promise.all([
            db.from('profiles').select('name, training_day_overrides').eq('id', user.id).maybeSingle(),
            db.from('workout_plans').select('*').eq('user_id', user.id).maybeSingle(),
            db.from('calendar_logs').select('log_date, workout_done').eq('user_id', user.id).gte('log_date', dayKey(since)),
            // Moves that land today or later; one that left today is among them.
            db.from('calendar_reschedules').select('original_date, rescheduled_date, session_data')
                .eq('user_id', user.id).gte('rescheduled_date', dayKey(new Date()))
        ]);

        const profile = profileRes.data || {};
        $('greeting').textContent = greeting(profile.name || user.user_metadata?.name);

        const logs = logsRes.data || [];
        const planRow = planRes.data || null;
        const overrides = Array.isArray(profile.training_day_overrides) ? profile.training_day_overrides : null;
        renderPrompt(planRow, overrides, logs.some((l) => l.log_date === dayKey(new Date()) && l.workout_done), movesRes.data || []);
        renderWeek(logs, planRow);
    }

    // The streak as a chain of the last fourteen days, under today's session.
    // Worked out on the server, so this only draws the answer.
    async function renderStreak() {
        if (!window.BroteinStreak) return;
        const streak = await window.BroteinStreak.mine();
        window.BroteinStreak.renderChain($('streakCard'), streak);
        if (!streak) return;

        const risk = window.BroteinStreak.riskText(streak);
        const line = $('promptStreak');
        if (risk && (streak.today === 'pending' || streak.today === 'holiday')) {
            line.textContent = risk;
            line.style.display = 'block';
        }
    }

    start();
})();
