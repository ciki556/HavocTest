// The workout plan questions, shared by plan.html and the intro (index.html,
// intro.js) so both ask the same thing in the same words. Load after
// plan-builder.js and plan-engine.js: building and saving use their
// buildWorkoutPlan, planToRow and weeklyScheduleFromRow.
//
// The answers come in as the pages collect them (numbers may still be text,
// plan.html keeps *_touched keys) and go out in the shape plan-engine.js
// describes at its top: weight in kg, height in cm.
(function () {
    // The engine's nine questions, in the order plan.html asks them. Text is
    // English; i18n.js translates it where it is shown. ("At home", not
    // "Home": i18n.js already has "Home" for the Home page.)
    const QUESTIONS = [
        {
            id: 'goal', title: "What's your main goal?",
            hint: 'This sets how heavy, how many sets and whether cardio is included.',
            options: [
                { value: 'muscle', label: 'Build muscle', note: 'Hard sets of 6–8, close to failure' },
                { value: 'loss', label: 'Lose fat', note: 'Keep muscle, add cardio' },
                { value: 'strength', label: 'Get stronger', note: 'Heavier, lower reps' },
                { value: 'health', label: 'Stay in shape', note: 'Balanced and sustainable' }
            ]
        },
        {
            id: 'experience', title: 'How long have you trained consistently?',
            hint: 'Beginners progress faster on less work, with simpler lifts.',
            options: [
                { value: 'beginner', label: 'Never or under 6 months' },
                { value: 'intermediate', label: '6 months to 2 years' },
                { value: 'advanced', label: 'Over 2 years' }
            ]
        },
        {
            id: 'days', title: 'How many days per week can you train?',
            hint: 'Your split is built around this.',
            options: [
                { value: '2', label: '2 days' }, { value: '3', label: '3 days' },
                { value: '4', label: '4 days' }, { value: '5', label: '5 days' }, { value: '6', label: '6 days' }
            ]
        },
        {
            id: 'sessionMinutes', title: 'How long is one session?',
            hint: "Sessions are trimmed to fit, so you're never handed a workout you can't finish.",
            options: [
                { value: '30', label: '30 minutes' }, { value: '45', label: '45 minutes' },
                { value: '60', label: '60 minutes' }, { value: '75', label: '60+ minutes' }
            ]
        },
        {
            id: 'equipment', title: 'Where do you train?',
            hint: 'Only exercises you can actually do will appear.',
            options: [
                { value: 'full', label: 'Full gym', note: 'Barbells, machines, cables' },
                { value: 'basic', label: 'Basic gym', note: 'Machines and dumbbells' },
                { value: 'home', label: 'At home', note: 'Dumbbells and bands' },
                { value: 'bodyweight', label: 'Bodyweight only' }
            ]
        },
        {
            id: 'injuries', title: 'Any pain or injuries to work around?', multi: true, optional: true,
            hint: 'Pick any that apply. Risky exercises get swapped for safer ones.',
            options: [
                { value: 'back', label: 'Lower back' }, { value: 'knee', label: 'Knees' },
                { value: 'shoulder', label: 'Shoulders' }, { value: 'elbow', label: 'Elbows or wrists' }
            ],
            noneLabel: 'No injuries'
        },
        {
            id: 'priorities', title: 'Anything you want to prioritise?', multi: true, optional: true, max: 2,
            hint: 'Up to 2. These muscles get extra sets and an extra exercise.',
            options: [
                { value: 'chest', label: 'Chest' }, { value: 'back', label: 'Back' },
                { value: 'arms', label: 'Arms' }, { value: 'shoulders', label: 'Shoulders' },
                { value: 'glutes', label: 'Glutes' }, { value: 'legs', label: 'Legs' },
                { value: 'core', label: 'Core' }
            ],
            noneLabel: 'Nothing specific'
        },
        {
            id: 'recovery', title: "How's your sleep and stress?",
            hint: 'Recovery decides how much training you can actually absorb.',
            options: [
                { value: 'good', label: 'Good', note: '7–9h sleep, low stress' },
                { value: 'average', label: 'Average' },
                { value: 'poor', label: 'Poor', note: 'Under 6h or high stress' }
            ]
        },
        {
            id: 'cardio', title: 'Do you want cardio in the plan?',
            options: [
                { value: 'none', label: 'No cardio' },
                { value: 'some', label: 'A little', note: '2 sessions per week' },
                { value: 'lots', label: 'A lot', note: '3–4 sessions per week' }
            ]
        }
    ];

    const NUMBERS = ['days', 'sessionMinutes', 'age', 'weight', 'height'];

    function byId(id) {
        return QUESTIONS.find((question) => question.id === id) || null;
    }

    // What the intro does not ask, filled in only where it is missing: no
    // injuries or priorities, average recovery, and a little cardio for
    // "Lose fat" (none otherwise). plan.html can change any of them later.
    function withDefaults(answers) {
        const filled = { ...(answers || {}) };
        if (!Array.isArray(filled.injuries)) filled.injuries = [];
        if (!Array.isArray(filled.priorities)) filled.priorities = [];
        if (!filled.recovery) filled.recovery = 'average';
        if (!filled.cardio) filled.cardio = filled.goal === 'loss' ? 'some' : 'none';
        return filled;
    }

    // The answers as they are saved: numbers as numbers, the name trimmed,
    // the lists as lists, without the pages' bookkeeping keys or swaps (a
    // saved plan keeps its swaps in their own column).
    function clean(answers) {
        const saved = {};
        Object.keys(answers || {}).forEach((key) => {
            if (key.endsWith('_touched') || key === 'swaps') return;
            const value = answers[key];
            if (NUMBERS.includes(key)) saved[key] = Number(value);
            else if (key === 'name') saved[key] = String(value || '').trim();
            else if (key === 'injuries' || key === 'priorities') saved[key] = Array.isArray(value) ? value.slice() : [];
            else saved[key] = value;
        });
        return saved;
    }

    function build(answers) {
        return buildWorkoutPlan(clean(withDefaults(answers)));
    }

    // The week as Calendar and Today lay it out: seven entries from Monday,
    // { type: 'training', dayNumber, session } or { type: 'rest' }.
    function weekOf(answers) {
        return weeklyScheduleFromRow(planToRow(clean(withDefaults(answers)), null));
    }

    // Builds the plan and saves it as the member's workout_plans row. The
    // error is passed back as Supabase gives it (23505: a plan is already
    // there; 42501: saving needs Premium), for each page to word its own way.
    async function save(db, userId, answers) {
        const saved = clean(withDefaults(answers));
        const plan = buildWorkoutPlan(saved);
        const { error } = await db.from('workout_plans').insert(planToRow(saved, userId));
        // The menu's Workout plan now opens this plan (rail.js).
        if (!error && window.BroteinNav && window.BroteinNav.setHasPlan) window.BroteinNav.setHasPlan(true);
        return { plan, saved, error: error || null };
    }

    window.BroteinPlanQuestions = Object.freeze({ QUESTIONS, byId, withDefaults, clean, build, weekOf, save });
})();
