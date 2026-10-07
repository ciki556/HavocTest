// Personalised workout plan engine.
// Input: the questionnaire answers. Output: a full weekly plan.
//
// answers = {
//   goal: 'muscle' | 'loss' | 'strength' | 'health',
//   experience: 'beginner' | 'intermediate' | 'advanced',
//   days: 2..6,
//   sessionMinutes: 30 | 45 | 60 | 75 (75 is "60+"; plans saved before this used 90),
//   equipment: 'full' | 'basic' | 'home' | 'bodyweight',
//   injuries: ['knee' | 'back' | 'shoulder' | 'elbow'],
//   priorities: ['chest' | 'back' | 'arms' | 'shoulders' | 'glutes' | 'legs' | 'core'],
//   recovery: 'good' | 'average' | 'poor',
//   cardio: 'none' | 'some' | 'lots',
//   name, gender, age, weight (kg), height (cm)
// }

// Which kit each answer to "where do you train" unlocks.
const EQUIPMENT_TIERS = {
    full: ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'band'],
    basic: ['dumbbell', 'machine', 'cable', 'bodyweight', 'band'],
    home: ['dumbbell', 'band', 'bodyweight'],
    bodyweight: ['bodyweight', 'band']
};

// pattern: the movement slot it can fill. muscle: what it mainly trains (used for weekly set counts).
// avoid: injuries that rule it out. beginner: safe/simple enough for a first plan.
// reps: a fixed prescription for timed moves (planks, carries) instead of a rep range.
// `focus` prevents redundant variations of the same target area within one session.
// Within a pattern the order matters: the first available option is the default pick.
const EXERCISES = [
    // Squat pattern
    { name: 'Back Squat', pattern: 'squat', focus: 'quads_bilateral', muscle: 'legs', equip: 'barbell', avoid: ['knee', 'back'], beginner: false },
    { name: 'Front Squat', pattern: 'squat', focus: 'quads_bilateral', muscle: 'legs', equip: 'barbell', avoid: ['knee', 'back', 'elbow'], beginner: false },
    { name: 'Goblet Squat', pattern: 'squat', focus: 'quads_bilateral', muscle: 'legs', equip: 'dumbbell', avoid: ['knee'], beginner: true },
    { name: 'Hack Squat', pattern: 'squat', focus: 'quads_bilateral', muscle: 'legs', equip: 'machine', avoid: ['knee'], beginner: true },
    { name: 'Leg Press', pattern: 'squat', focus: 'quads_bilateral', muscle: 'legs', equip: 'machine', avoid: [], beginner: true },
    { name: 'Box Squat', pattern: 'squat', focus: 'quads_bilateral', muscle: 'legs', equip: 'bodyweight', avoid: [], beginner: true },
    { name: 'Bodyweight Squat', pattern: 'squat', focus: 'quads_bilateral', muscle: 'legs', equip: 'bodyweight', avoid: ['knee'], beginner: true },

    // Hinge pattern
    { name: 'Romanian Deadlift', pattern: 'hinge', focus: 'hamstrings_hip_hinge', muscle: 'glutes', equip: 'barbell', avoid: ['back'], beginner: false },
    { name: 'Dumbbell Romanian Deadlift', pattern: 'hinge', focus: 'hamstrings_hip_hinge', muscle: 'glutes', equip: 'dumbbell', avoid: ['back'], beginner: true },
    { name: 'Hip Thrust', pattern: 'hinge', focus: 'glutes_hip_extension', muscle: 'glutes', equip: 'barbell', avoid: [], beginner: true },
    { name: 'Dumbbell Hip Thrust', pattern: 'hinge', focus: 'glutes_hip_extension', muscle: 'glutes', equip: 'dumbbell', avoid: [], beginner: true },
    { name: 'Glute Bridge', pattern: 'hinge', focus: 'glutes_hip_extension', muscle: 'glutes', equip: 'bodyweight', avoid: [], beginner: true },
    { name: 'Back Extension', pattern: 'hinge', focus: 'glutes_back_extension', muscle: 'glutes', equip: 'bodyweight', avoid: ['back'], beginner: true },
    { name: 'Cable Pull-Through', pattern: 'hinge', focus: 'glutes_hip_extension', muscle: 'glutes', equip: 'cable', avoid: [], beginner: true },

    // Single-leg / quad and hamstring accessories
    { name: 'Walking Lunge', pattern: 'lunge', focus: 'quads_unilateral', muscle: 'legs', equip: 'dumbbell', avoid: ['knee'], beginner: true },
    { name: 'Bulgarian Split Squat', pattern: 'lunge', focus: 'quads_unilateral', muscle: 'legs', equip: 'dumbbell', avoid: ['knee'], beginner: false },
    { name: 'Step-Up', pattern: 'lunge', focus: 'quads_unilateral', muscle: 'legs', equip: 'dumbbell', avoid: ['knee'], beginner: true },
    { name: 'Reverse Lunge', pattern: 'lunge', focus: 'quads_unilateral', muscle: 'legs', equip: 'bodyweight', avoid: ['knee'], beginner: true },
    { name: 'Leg Extension', pattern: 'quad', focus: 'quads_isolation', muscle: 'legs', equip: 'machine', avoid: ['knee'], beginner: true },
    { name: 'Sissy Squat', pattern: 'quad', focus: 'quads_isolation', muscle: 'legs', equip: 'bodyweight', avoid: ['knee'], beginner: false },
    { name: 'Lying Leg Curl', pattern: 'hamstring', focus: 'hamstrings_knee_flexion', muscle: 'legs', equip: 'machine', avoid: [], beginner: true },
    { name: 'Nordic Curl', pattern: 'hamstring', focus: 'hamstrings_knee_flexion', muscle: 'legs', equip: 'bodyweight', avoid: ['knee'], beginner: false },
    { name: 'Band Leg Curl', pattern: 'hamstring', focus: 'hamstrings_knee_flexion', muscle: 'legs', equip: 'band', avoid: [], beginner: true },

    // Horizontal push
    { name: 'Barbell Bench Press', pattern: 'hpush', focus: 'chest_mid_press', muscle: 'chest', equip: 'barbell', avoid: ['shoulder'], beginner: false },
    { name: 'Dumbbell Bench Press', pattern: 'hpush', focus: 'chest_mid_press', muscle: 'chest', equip: 'dumbbell', avoid: ['shoulder'], beginner: true },
    { name: 'Incline Dumbbell Press', pattern: 'hpush', focus: 'chest_upper_press', muscle: 'chest', equip: 'dumbbell', avoid: ['shoulder'], beginner: true },
    { name: 'Incline Barbell Press', pattern: 'hpush', focus: 'chest_upper_press', muscle: 'chest', equip: 'barbell', avoid: ['shoulder'], beginner: false },
    { name: 'Machine Chest Press', pattern: 'hpush', focus: 'chest_mid_press', muscle: 'chest', equip: 'machine', avoid: [], beginner: true },
    { name: 'Push-Up', pattern: 'hpush', focus: 'chest_mid_press', muscle: 'chest', equip: 'bodyweight', avoid: ['shoulder', 'elbow'], beginner: true },
    { name: 'Dumbbell Floor Press', pattern: 'hpush', focus: 'chest_mid_press', muscle: 'chest', equip: 'dumbbell', avoid: [], beginner: true },
    { name: 'Band Chest Press', pattern: 'hpush', focus: 'chest_mid_press', muscle: 'chest', equip: 'band', avoid: [], beginner: true },

    // Vertical push
    { name: 'Standing Overhead Press', pattern: 'vpush', focus: 'shoulders_press', muscle: 'shoulders', equip: 'barbell', avoid: ['shoulder', 'back'], beginner: false },
    { name: 'Seated Dumbbell Shoulder Press', pattern: 'vpush', focus: 'shoulders_press', muscle: 'shoulders', equip: 'dumbbell', avoid: ['shoulder'], beginner: true },
    { name: 'Machine Shoulder Press', pattern: 'vpush', focus: 'shoulders_press', muscle: 'shoulders', equip: 'machine', avoid: ['shoulder'], beginner: true },
    { name: 'Landmine Press', pattern: 'vpush', focus: 'shoulders_press', muscle: 'shoulders', equip: 'barbell', avoid: [], beginner: true },
    { name: 'Pike Push-Up', pattern: 'vpush', focus: 'shoulders_press', muscle: 'shoulders', equip: 'bodyweight', avoid: ['shoulder', 'elbow'], beginner: false },
    { name: 'Band Overhead Press', pattern: 'vpush', focus: 'shoulders_press', muscle: 'shoulders', equip: 'band', avoid: ['shoulder'], beginner: true },

    // Vertical pull
    { name: 'Pull-Up', pattern: 'vpull', focus: 'back_vertical_pull', muscle: 'back', equip: 'bodyweight', avoid: ['elbow', 'shoulder'], beginner: false },
    { name: 'Lat Pulldown', pattern: 'vpull', focus: 'back_vertical_pull', muscle: 'back', equip: 'cable', avoid: [], beginner: true },
    { name: 'Assisted Pull-Up', pattern: 'vpull', focus: 'back_vertical_pull', muscle: 'back', equip: 'machine', avoid: [], beginner: true },
    { name: 'Band Lat Pulldown', pattern: 'vpull', focus: 'back_vertical_pull', muscle: 'back', equip: 'band', avoid: [], beginner: true },

    // Horizontal pull
    { name: 'Barbell Row', pattern: 'hpull', focus: 'back_mid_row', muscle: 'back', equip: 'barbell', avoid: ['back'], beginner: false },
    { name: 'One-Arm Dumbbell Row', pattern: 'hpull', focus: 'back_lat_row', muscle: 'back', equip: 'dumbbell', avoid: [], beginner: true },
    { name: 'Chest-Supported Row', pattern: 'hpull', focus: 'back_mid_row', muscle: 'back', equip: 'machine', avoid: [], beginner: true },
    { name: 'Seated Cable Row', pattern: 'hpull', focus: 'back_mid_row', muscle: 'back', equip: 'cable', avoid: [], beginner: true },
    { name: 'Inverted Row', pattern: 'hpull', focus: 'back_upper_row', muscle: 'back', equip: 'bodyweight', avoid: [], beginner: true },
    { name: 'Band Row', pattern: 'hpull', focus: 'back_upper_row', muscle: 'back', equip: 'band', avoid: [], beginner: true },

    // Shoulders and rear delts
    { name: 'Cable Lateral Raise', pattern: 'lateral', focus: 'shoulders_side_delt', muscle: 'shoulders', equip: 'cable', avoid: ['shoulder'], beginner: true },
    { name: 'Dumbbell Lateral Raise', pattern: 'lateral', focus: 'shoulders_side_delt', muscle: 'shoulders', equip: 'dumbbell', avoid: ['shoulder'], beginner: true },
    { name: 'Band Lateral Raise', pattern: 'lateral', focus: 'shoulders_side_delt', muscle: 'shoulders', equip: 'band', avoid: ['shoulder'], beginner: true },
    { name: 'Face Pull', pattern: 'reardelt', focus: 'shoulders_rear_delt', muscle: 'shoulders', equip: 'cable', avoid: [], beginner: true },
    { name: 'Rear-Delt Dumbbell Fly', pattern: 'reardelt', focus: 'shoulders_rear_delt', muscle: 'shoulders', equip: 'dumbbell', avoid: [], beginner: true },
    { name: 'Band Pull-Apart', pattern: 'reardelt', focus: 'shoulders_rear_delt', muscle: 'shoulders', equip: 'band', avoid: [], beginner: true },

    // Chest isolation
    { name: 'Cable Fly', pattern: 'fly', focus: 'chest_fly', muscle: 'chest', equip: 'cable', avoid: ['shoulder'], beginner: true },
    { name: 'Dumbbell Fly', pattern: 'fly', focus: 'chest_fly', muscle: 'chest', equip: 'dumbbell', avoid: ['shoulder'], beginner: true },
    { name: 'Band Fly', pattern: 'fly', focus: 'chest_fly', muscle: 'chest', equip: 'band', avoid: ['shoulder'], beginner: true },

    // Arms
    { name: 'Barbell Curl', pattern: 'biceps', focus: 'biceps_general', muscle: 'arms', equip: 'barbell', avoid: ['elbow'], beginner: true },
    { name: 'Dumbbell Curl', pattern: 'biceps', focus: 'biceps_general', muscle: 'arms', equip: 'dumbbell', avoid: ['elbow'], beginner: true },
    { name: 'Hammer Curl', pattern: 'biceps', focus: 'biceps_brachialis', muscle: 'arms', equip: 'dumbbell', avoid: [], beginner: true },
    { name: 'Cable Curl', pattern: 'biceps', focus: 'biceps_general', muscle: 'arms', equip: 'cable', avoid: ['elbow'], beginner: true },
    { name: 'Incline Dumbbell Curl', pattern: 'biceps', focus: 'biceps_long_head', muscle: 'arms', equip: 'dumbbell', avoid: ['elbow', 'shoulder'], beginner: true },
    { name: 'Chin-Up', pattern: 'biceps', focus: 'biceps_compound', muscle: 'arms', equip: 'bodyweight', avoid: ['elbow', 'shoulder'], beginner: false },
    { name: 'Band Curl', pattern: 'biceps', focus: 'biceps_general', muscle: 'arms', equip: 'band', avoid: [], beginner: true },
    { name: 'Band Hammer Curl', pattern: 'biceps', focus: 'biceps_brachialis', muscle: 'arms', equip: 'band', avoid: [], beginner: true },
    { name: 'Rope Triceps Pressdown', pattern: 'triceps', focus: 'triceps_lateral_head', muscle: 'arms', equip: 'cable', avoid: [], beginner: true },
    { name: 'Overhead Dumbbell Extension', pattern: 'triceps', focus: 'triceps_long_head', muscle: 'arms', equip: 'dumbbell', avoid: ['elbow', 'shoulder'], beginner: true },
    { name: 'Dumbbell Skull Crusher', pattern: 'triceps', focus: 'triceps_long_head', muscle: 'arms', equip: 'dumbbell', avoid: ['elbow'], beginner: true },
    { name: 'Close-Grip Bench Press', pattern: 'triceps', focus: 'triceps_compound', muscle: 'arms', equip: 'barbell', avoid: ['elbow', 'shoulder'], beginner: false },
    { name: 'Bench Dip', pattern: 'triceps', focus: 'triceps_compound', muscle: 'arms', equip: 'bodyweight', avoid: ['shoulder', 'elbow'], beginner: true },
    { name: 'Band Pressdown', pattern: 'triceps', focus: 'triceps_lateral_head', muscle: 'arms', equip: 'band', avoid: [], beginner: true },
    { name: 'Band Triceps Kickback', pattern: 'triceps', focus: 'triceps_long_head', muscle: 'arms', equip: 'band', avoid: [], beginner: true },

    // Calves and core
    { name: 'Standing Calf Raise', pattern: 'calf', focus: 'calves', muscle: 'legs', equip: 'machine', avoid: [], beginner: true },
    { name: 'Dumbbell Calf Raise', pattern: 'calf', focus: 'calves', muscle: 'legs', equip: 'dumbbell', avoid: [], beginner: true },
    { name: 'Bodyweight Calf Raise', pattern: 'calf', focus: 'calves', muscle: 'legs', equip: 'bodyweight', avoid: [], beginner: true },
    { name: 'Plank', pattern: 'core', focus: 'core_anti_extension', muscle: 'core', equip: 'bodyweight', avoid: [], beginner: true, reps: '30–60 s' },
    { name: 'Dead Bug', pattern: 'core', focus: 'core_anti_extension', muscle: 'core', equip: 'bodyweight', avoid: [], beginner: true },
    { name: 'Hanging Knee Raise', pattern: 'core', focus: 'core_hip_flexion', muscle: 'core', equip: 'bodyweight', avoid: ['shoulder'], beginner: false },
    { name: 'Cable Crunch', pattern: 'core', focus: 'core_trunk_flexion', muscle: 'core', equip: 'cable', avoid: ['back'], beginner: true },
    { name: 'Farmer Carry', pattern: 'core', focus: 'core_stability', muscle: 'core', equip: 'dumbbell', avoid: [], beginner: true, reps: '30–45 s' }
];

const GOAL_LABELS = { muscle: 'Build muscle', loss: 'Lose fat', strength: 'Get stronger', health: 'Stay in shape' };
const EXPERIENCE_LABELS = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' };
const EQUIPMENT_LABELS = { full: 'Full gym', basic: 'Basic gym', home: 'Home with dumbbells', bodyweight: 'Bodyweight only' };
const MUSCLE_LABELS = { chest: 'Chest', back: 'Back', shoulders: 'Shoulders', arms: 'Arms', legs: 'Legs', glutes: 'Glutes', core: 'Core' };

// Which muscles a priority answer boosts.
const PRIORITY_MUSCLES = {
    chest: ['chest'], back: ['back'], arms: ['arms'], shoulders: ['shoulders'],
    glutes: ['glutes'], legs: ['legs'], core: ['core']
};

// Sets and reps per goal. Few hard sets: the big lifts get 3 heavy sets, the rest
// 2 sets (3 when there's an hour), all taken close to failure. Nearly everything is
// 6–8; only the small isolation moves (isoReps) go a little higher. rir = reps left in the tank.
const GOAL_PRESCRIPTION = {
    muscle: { mainSets: 3, accessorySets: 2, mainReps: '6–8', accessoryReps: '6–8', isoReps: '8–10', rir: '0–1' },
    strength: { mainSets: 4, accessorySets: 2, mainReps: '3–5', accessoryReps: '6–8', isoReps: '8–10', rir: '1–2' },
    loss: { mainSets: 3, accessorySets: 2, mainReps: '6–8', accessoryReps: '6–8', isoReps: '8–10', rir: '0–1' },
    health: { mainSets: 3, accessorySets: 2, mainReps: '6–8', accessoryReps: '6–8', isoReps: '8–10', rir: '1–2' }
};

// Patterns where 6–8 doesn't suit the movement: raises, flys, rear delts and calves.
const ISOLATION_PATTERNS = ['lateral', 'reardelt', 'fly', 'calf'];

function repsFor(exercise, role, prescription) {
    if (exercise.reps) return exercise.reps;
    if (ISOLATION_PATTERNS.includes(exercise.pattern)) return prescription.isoReps;
    return role === 'main' ? prescription.mainReps : prescription.accessoryReps;
}

const BASE_VOLUME = { beginner: 8, intermediate: 13, advanced: 17 };
const GOAL_VOLUME_SHIFT = { muscle: 2, loss: -1, strength: -1, health: 0 };
const RECOVERY_SHIFT = { good: 2, average: 0, poor: -3 };

// Day templates: ordered movement slots. "main" slots are the heavy lifts and are
// kept when a session has to be trimmed to fit the time; `trim` says which of the
// others go first (lowest first). `fallback` patterns stand in when an injury or
// the kit rules a slot out. `bonus` slots only appear in 60+ minute sessions.
// Push is chest, shoulders and triceps only; Pull is back, rear delts and biceps.
// Legs live on the Legs day, core goes with legs.
const DAY_TEMPLATES = {
    Push: [
        { pattern: 'hpush', role: 'main' },
        { pattern: 'fly', role: 'accessory', trim: 2, fallback: ['hpush'] },
        { pattern: 'vpush', role: 'main' },
        { pattern: 'lateral', role: 'accessory', trim: 2, fallback: ['reardelt'] },
        { pattern: 'triceps', role: 'accessory', trim: 3 },
        { pattern: 'triceps', role: 'accessory', trim: 1 },
        { pattern: 'hpush', role: 'accessory', trim: 0, bonus: true }
    ],
    Pull: [
        { pattern: 'vpull', role: 'main' },
        { pattern: 'hpull', role: 'main' },
        { pattern: 'hpull', role: 'accessory', trim: 1, fallback: ['vpull'] },
        { pattern: 'reardelt', role: 'accessory', trim: 2 },
        { pattern: 'biceps', role: 'accessory', trim: 3 },
        { pattern: 'biceps', role: 'accessory', trim: 1 },
        { pattern: 'vpull', role: 'accessory', trim: 0, bonus: true }
    ],
    Legs: [
        { pattern: 'squat', role: 'main' },
        { pattern: 'hinge', role: 'main' },
        { pattern: 'lunge', role: 'accessory', trim: 2, fallback: ['quad', 'hinge'] },
        { pattern: 'hamstring', role: 'accessory', trim: 3 },
        { pattern: 'calf', role: 'accessory', trim: 1 },
        { pattern: 'core', role: 'accessory', trim: 1 },
        { pattern: 'quad', role: 'accessory', trim: 0, bonus: true, fallback: ['hinge'] }
    ],
    Arms: [
        { pattern: 'biceps', role: 'main' },
        { pattern: 'triceps', role: 'main' },
        { pattern: 'biceps', role: 'accessory', trim: 2 },
        { pattern: 'triceps', role: 'accessory', trim: 2 },
        { pattern: 'biceps', role: 'accessory', trim: 1 },
        { pattern: 'triceps', role: 'accessory', trim: 1 },
        { pattern: 'lateral', role: 'accessory', trim: 0, bonus: true, fallback: ['reardelt'] }
    ],
    'Chest & Back': [
        { pattern: 'hpush', role: 'main' },
        { pattern: 'vpull', role: 'main' },
        { pattern: 'fly', role: 'accessory', trim: 2, fallback: ['hpush'] },
        { pattern: 'hpull', role: 'accessory', trim: 3 },
        { pattern: 'hpull', role: 'accessory', trim: 1, fallback: ['vpull'] },
        { pattern: 'reardelt', role: 'accessory', trim: 0, bonus: true }
    ],
    'Glutes & Legs': [
        { pattern: 'squat', role: 'main' },
        { pattern: 'hinge', role: 'main' },
        { pattern: 'lunge', role: 'accessory', trim: 2, fallback: ['quad', 'hinge'] },
        { pattern: 'hamstring', role: 'accessory', trim: 3 },
        { pattern: 'core', role: 'accessory', trim: 1 },
        { pattern: 'quad', role: 'accessory', trim: 0, bonus: true, fallback: ['hinge'] }
    ],
    'Back & Core': [
        { pattern: 'vpull', role: 'main' },
        { pattern: 'hpull', role: 'main' },
        { pattern: 'hpull', role: 'accessory', trim: 2, fallback: ['vpull'] },
        { pattern: 'core', role: 'accessory', trim: 2 },
        { pattern: 'core', role: 'accessory', trim: 1 },
        { pattern: 'vpull', role: 'accessory', trim: 0, bonus: true }
    ],
    'Legs & Core': [
        { pattern: 'squat', role: 'main' },
        { pattern: 'hinge', role: 'main' },
        { pattern: 'hamstring', role: 'accessory', trim: 3 },
        { pattern: 'quad', role: 'accessory', trim: 2, fallback: ['hinge'] },
        { pattern: 'core', role: 'accessory', trim: 1 },
        { pattern: 'core', role: 'accessory', trim: 0, bonus: true }
    ],
    'Chest, Back & Core': [
        { pattern: 'hpush', role: 'main' },
        { pattern: 'fly', role: 'accessory', trim: 2, fallback: ['hpush'] },
        { pattern: 'vpull', role: 'main' },
        { pattern: 'hpull', role: 'accessory', trim: 2, fallback: ['vpull'] },
        { pattern: 'core', role: 'accessory', trim: 1 },
        { pattern: 'hinge', role: 'accessory', trim: 0 }
    ],
    Upper: [
        { pattern: 'hpush', role: 'main' },
        { pattern: 'vpull', role: 'main' },
        { pattern: 'vpush', role: 'accessory', trim: 3 },
        { pattern: 'hpull', role: 'accessory', trim: 3 },
        { pattern: 'lateral', role: 'accessory', trim: 1, fallback: ['reardelt'] },
        { pattern: 'biceps', role: 'accessory', trim: 2 },
        { pattern: 'triceps', role: 'accessory', trim: 2 },
        { pattern: 'fly', role: 'accessory', trim: 0, bonus: true, fallback: ['hpush'] }
    ],
    Lower: [
        { pattern: 'squat', role: 'main' },
        { pattern: 'hinge', role: 'main' },
        { pattern: 'lunge', role: 'accessory', trim: 2, fallback: ['quad', 'hinge'] },
        { pattern: 'hamstring', role: 'accessory', trim: 3 },
        { pattern: 'calf', role: 'accessory', trim: 1 },
        { pattern: 'core', role: 'accessory', trim: 1 },
        { pattern: 'quad', role: 'accessory', trim: 0, bonus: true, fallback: ['hinge'] }
    ]
};

// Days that share muscles with Push and Pull start their picks one option along,
// so the week doesn't repeat the same bench press and curl three times.
const TEMPLATE_VARIANT = { 'Chest & Back': 1, 'Back & Core': 1, 'Glutes & Legs': 1, 'Legs & Core': 1, Arms: 1 };

// Weekly split by training days. Push / Pull / Legs is the backbone; extra days add
// an arms day and a chest-and-back day rather than more legs. Same split at every
// experience level — beginners get simpler exercises, not a different week.
function getSplit(days, gender = 'male', priorities = []) {
    if (String(gender).toLowerCase() === 'female') {
        const chestPriority = priorities.includes('chest');
        const femaleSplits = chestPriority
            ? {
                2: ['Glutes & Legs', 'Chest, Back & Core'],
                3: ['Glutes & Legs', 'Back & Core', 'Push'],
                4: ['Glutes & Legs', 'Back & Core', 'Push', 'Glutes & Legs'],
                5: ['Glutes & Legs', 'Back & Core', 'Push', 'Legs & Core', 'Glutes & Legs'],
                6: ['Glutes & Legs', 'Back & Core', 'Push', 'Glutes & Legs', 'Legs & Core', 'Back & Core']
            }
            : {
                2: ['Glutes & Legs', 'Back & Core'],
                3: ['Glutes & Legs', 'Back & Core', 'Glutes & Legs'],
                4: ['Glutes & Legs', 'Back & Core', 'Glutes & Legs', 'Back & Core'],
                5: ['Glutes & Legs', 'Back & Core', 'Legs & Core', 'Glutes & Legs', 'Back & Core'],
                6: ['Glutes & Legs', 'Back & Core', 'Legs & Core', 'Glutes & Legs', 'Back & Core', 'Legs & Core']
            };
        return femaleSplits[Number(days)] || femaleSplits[2];
    }

    switch (Number(days)) {
        case 2: return ['Upper', 'Lower'];
        case 3: return ['Push', 'Pull', 'Legs'];
        case 4: return ['Push', 'Pull', 'Legs', 'Arms'];
        case 5: return ['Push', 'Pull', 'Legs', 'Chest & Back', 'Arms'];
        case 6: return ['Push', 'Pull', 'Legs', 'Push', 'Pull', 'Legs'];
        default: return ['Upper', 'Lower'];
    }
}

// Weekly set budget per muscle, before priorities.
function getVolumeBudget(answers) {
    const base = BASE_VOLUME[answers.experience] ?? BASE_VOLUME.beginner;
    const total = base + (GOAL_VOLUME_SHIFT[answers.goal] ?? 0) + (RECOVERY_SHIFT[answers.recovery] ?? 0);
    return Math.max(6, total);
}

function isAvailable(exercise, answers, { ignoreLevel = false } = {}) {
    const kit = EQUIPMENT_TIERS[answers.equipment] || EQUIPMENT_TIERS.full;
    if (!kit.includes(exercise.equip)) return false;
    if ((answers.injuries || []).some((injury) => exercise.avoid.includes(injury))) return false;
    if (!ignoreLevel && answers.experience === 'beginner' && !exercise.beginner) return false;
    return true;
}

// Picks an exercise for a slot, trying its fallback patterns when the first has
// nothing left. `variant` shifts the choice so a repeated day (the second Push of
// a 6-day week) doesn't come out identical to the first. An exercise is never
// repeated within a day: a slot with nothing new to offer is dropped instead.
// Injuries are never overridden — if they rule everything out, the slot goes.
function exerciseFocus(exercise) {
    return exercise.focus || `${exercise.muscle}:${exercise.pattern}`;
}

function pickExercise(slot, answers, used, variant, usedFocus = null) {
    const patterns = [slot.pattern, ...(slot.fallback || [])];
    for (const pattern of patterns) {
        const candidates = EXERCISES.filter((exercise) => exercise.pattern === pattern
            && !used.has(exercise.name)
            && (!usedFocus || !usedFocus.has(exerciseFocus(exercise))));
        let pool = candidates.filter((exercise) => isAvailable(exercise, answers));
        // Beginners may have nothing simple left for a slot; allow the harder options before dropping it.
        if (!pool.length) pool = candidates.filter((exercise) => isAvailable(exercise, answers, { ignoreLevel: true }));
        if (!pool.length) continue;
        const focusPool = usedFocus
            ? pool.filter((exercise) => exerciseFocus(exercise) === exerciseFocus(pool[0]))
            : pool;
        const choice = focusPool[variant % focusPool.length];
        used.add(choice.name);
        if (usedFocus) usedFocus.add(exerciseFocus(choice));
        return choice;
    }
    return null;
}

function pickPriorityExercise(muscles, answers, used, usedFocus, variant) {
    const patterns = [...new Set(EXERCISES
        .filter((exercise) => muscles.includes(exercise.muscle))
        .map((exercise) => exercise.pattern))];
    for (const pattern of patterns) {
        const exercise = pickExercise({ pattern }, answers, used, variant, usedFocus);
        if (exercise) return exercise;
    }
    return null;
}

function setsForSlot(slot, prescription, priorityMuscles, exercise, longSession, gender) {
    if (String(gender || 'male').toLowerCase() !== 'female') return 2;
    let sets = slot.role === 'main' ? prescription.mainSets : prescription.accessorySets;
    if (slot.role !== 'main' && longSession) sets += 1;
    if (exercise && priorityMuscles.includes(exercise.muscle)) sets += 1;
    return Math.max(2, sets);
}

function estimateMinutes(exercises) {
    // Heavy sets need longer rests than accessories. Plus a warm-up.
    const minutes = exercises.reduce((total, exercise) => total + exercise.sets * (exercise.role === 'main' ? 3 : 2), 0);
    return Math.round(minutes + 8);
}

// Cuts a session down to the time available: drop the exercises marked to go first
// (never a main lift or a priority muscle's work), then shave sets, never going
// below 3 exercises or 2 sets.
function fitToTime(exercises, sessionMinutes) {
    const target = Number(sessionMinutes) || 60;
    let trimmed = 0;

    while (estimateMinutes(exercises) > target && exercises.length > 3) {
        const droppable = exercises
            .map((exercise, index) => ({ exercise, index }))
            .filter(({ exercise }) => exercise.role !== 'main' && !exercise.priority);
        if (!droppable.length) break;
        // Lowest trim rank first; among equals, the one later in the session.
        droppable.sort((a, b) => (a.exercise.trim - b.exercise.trim) || (b.index - a.index));
        exercises.splice(droppable[0].index, 1);
        trimmed += 1;
    }

    while (estimateMinutes(exercises) > target) {
        const reducible = exercises.filter((exercise) => exercise.sets > 2);
        if (!reducible.length) break;
        const accessories = reducible.filter((exercise) => exercise.role !== 'main');
        const pool = accessories.length ? accessories : reducible;
        pool.sort((a, b) => b.sets - a.sets)[0].sets -= 1;
    }

    return trimmed;
}

function cardioPlan(answers) {
    if (answers.cardio === 'none') return null;
    const sessions = answers.cardio === 'lots' ? '3–4' : '2';
    if (answers.goal === 'loss') {
        return {
            title: 'Cardio',
            sessions,
            detail: `${sessions} sessions per week: 20–30 minutes of intervals (30s hard / 60s easy) or a brisk incline walk on rest days.`
        };
    }
    return {
        title: 'Cardio',
        sessions,
        detail: `${sessions} easy sessions per week of 20–30 minutes (walk, bike or row), kept easy so it doesn't eat into recovery.`
    };
}

function progressionPlan(answers) {
    const prescription = GOAL_PRESCRIPTION[answers.goal] || GOAL_PRESCRIPTION.muscle;
    const top = prescription.mainReps.split('–').pop();
    const effort = prescription.rir === '0–1'
        ? 'Take every set close to failure: stop when you could do at most one more clean rep. Few sets, all of them hard.'
        : `Stop each set about ${prescription.rir} reps short of failure: heavy, but with a little left in the tank.`;
    const bump = answers.experience === 'beginner'
        ? 'Expect to add weight most weeks at first. It slows down later; that is normal.'
        : answers.experience === 'intermediate'
            ? 'Adding weight every 1–2 weeks on the big lifts is good going.'
            : 'Adding weight every 2–3 weeks is good going. If a lift is stuck, add one set to it instead.';

    return [
        effort,
        `Hit ${top} reps on every set of an exercise? Add 2.5–5 kg next time and work back up from the bottom of the range.`,
        bump,
        answers.experience === 'beginner'
            ? 'Take an easier week whenever sessions start feeling heavy, usually around week 8.'
            : 'Every 6th week, do half the sets at the same weights to freshen up.',
        'Log your weight and reps in each workout. The numbers tell you exactly when to add.'
    ];
}

// What each injury answer takes out of the plan, and what does the job instead.
// Keep these in step with the `avoid` lists above.
const INJURY_NOTES = {
    knee: 'Knees: no squats to depth, lunges or leg extensions. Leg press, hip thrusts and leg curls do the leg work instead.',
    back: 'Lower back: nothing heavy on the spine, so no barbell squats, deadlifts, bent-over rows or standing presses. Supported and machine versions instead.',
    shoulder: 'Shoulders: no free-weight bench pressing, overhead pressing, flys, dips or lateral raises. Machine and floor presses, landmine presses and face pulls instead.',
    elbow: 'Elbows or wrists: no pull-ups, push-ups, regular curls or skull-crushers. Hammer curls, band curls and pressdowns instead.'
};

function recoveryNotes(answers) {
    const notes = ['Warm up 5–10 minutes and do 1–2 light sets before your first heavy exercise.'];
    if (answers.recovery === 'poor') {
        notes.push('Your plan is deliberately shorter because of low sleep and high stress. Build the habit first, then add volume.');
    }
    (answers.injuries || []).forEach((injury) => {
        if (INJURY_NOTES[injury]) notes.push(INJURY_NOTES[injury]);
    });
    if ((answers.injuries || []).length) {
        notes.push('If something still hurts, skip that exercise. Pain is not part of the plan.');
    }
    if (answers.goal === 'loss') {
        notes.push('Keep protein high while in a deficit so you keep the muscle you already have.');
    }
    if (answers.goal === 'muscle') {
        notes.push('Eat slightly above maintenance and aim for 1.6–2.2g protein per kg of bodyweight.');
    }
    notes.push('Sleep 7–9 hours. That does more for progress than any exercise swap.');
    return notes;
}

// Builds the whole plan from the questionnaire answers.
function buildWorkoutPlan(answers) {
    const prescription = GOAL_PRESCRIPTION[answers.goal] || GOAL_PRESCRIPTION.muscle;
    const isFemale = String(answers.gender || '').toLowerCase() === 'female';
    const priorities = Array.isArray(answers.priorities) ? answers.priorities : [];
    const split = getSplit(answers.days, answers.gender, priorities);
    const budget = getVolumeBudget(answers);
    const supportedPriorities = isFemale
        ? priorities.filter((key) => ['chest', 'back', 'glutes', 'legs', 'core'].includes(key))
        : priorities;
    const priorityMuscles = supportedPriorities.flatMap((key) => PRIORITY_MUSCLES[key] || []);
    const minutes = Number(answers.sessionMinutes) || 60;
    const longSession = minutes >= 60;   // an hour buys a third set on the smaller lifts
    const bonus = minutes > 60;          // and "60+" adds one more exercise
    const seenTypes = {};

    const days = split.map((type, index) => {
        seenTypes[type] = (seenTypes[type] ?? -1) + 1;
        const variant = seenTypes[type] + (TEMPLATE_VARIANT[type] || 0);
        const template = DAY_TEMPLATES[type] || DAY_TEMPLATES.Upper;
        const used = new Set();
        const usedFocus = isFemale ? null : new Set();

        const toEntry = (slot, exercise, role, extra) => ({
            name: exercise.name,
            muscle: exercise.muscle,
            pattern: exercise.pattern,
            focus: exerciseFocus(exercise),
            role,
            trim: slot.trim ?? 2,
            sets: setsForSlot({ role }, prescription, priorityMuscles, exercise, longSession, answers.gender),
            reps: repsFor(exercise, role, prescription),
            priority: extra || priorityMuscles.includes(exercise.muscle)
        });

        const exercises = template
            .filter((slot) => !slot.bonus || bonus)
            .map((slot) => {
                const exercise = pickExercise(slot, answers, used, variant, usedFocus);
                return exercise ? toEntry(slot, exercise, slot.role, false) : null;
            })
            .filter(Boolean);

        // A priority muscle that's trained today gets one more exercise of the same
        // kind — another fly on chest day, another curl on pull day. Never on a day
        // that doesn't train it, so Push stays Push.
        supportedPriorities.forEach((key) => {
            const muscles = PRIORITY_MUSCLES[key] || [];
            const match = exercises.find((exercise) => exercise.role !== 'main' && muscles.includes(exercise.muscle))
                || exercises.find((exercise) => muscles.includes(exercise.muscle));
            if (!match) return;
            const exercise = usedFocus
                ? pickPriorityExercise(muscles, answers, used, usedFocus, variant)
                : pickExercise({ pattern: match.pattern }, answers, used, variant);
            if (exercise) exercises.push(toEntry({ trim: 9 }, exercise, 'accessory', true));
        });

        if (exercises.length > 6) {
            while (exercises.length > 6) {
                const removable = exercises
                    .map((exercise, exerciseIndex) => ({ exercise, exerciseIndex }))
                    .filter(({ exercise }) => exercise.role !== 'main' && !exercise.priority)
                    .sort((a, b) => (a.exercise.trim - b.exercise.trim) || (b.exerciseIndex - a.exerciseIndex));
                const fallback = exercises
                    .map((exercise, exerciseIndex) => ({ exercise, exerciseIndex }))
                    .filter(({ exercise }) => exercise.role !== 'main')
                    .sort((a, b) => Number(a.exercise.priority) - Number(b.exercise.priority)
                        || (a.exercise.trim - b.exercise.trim) || (b.exerciseIndex - a.exerciseIndex));
                const remove = removable[0] || fallback[0] || { exerciseIndex: exercises.length - 1 };
                exercises.splice(remove.exerciseIndex, 1);
            }
        }

        // The heavy lifts open the day, then the priority muscles while there's still
        // energy for them, then the rest. The sort is stable, so each group keeps
        // its template order.
        const rank = (exercise) => (exercise.role === 'main' ? 0 : exercise.priority ? 1 : 2);
        exercises.sort((a, b) => rank(a) - rank(b));

        // Trim to fit the time available.
        const trimmed = fitToTime(exercises, minutes);

        return {
            day: `Day ${index + 1}`,
            title: type,
            exercises,
            minutes: estimateMinutes(exercises),
            trimmed
        };
    });

    // Weekly sets per muscle, so the user can see where the work actually goes.
    const weeklySets = {};
    days.forEach((day) => day.exercises.forEach((exercise) => {
        weeklySets[exercise.muscle] = (weeklySets[exercise.muscle] || 0) + exercise.sets;
    }));

    return {
        answers,
        split,
        days,
        budget,
        prescription,
        priorityMuscles,
        weeklySets,
        cardio: cardioPlan(answers),
        progression: progressionPlan(answers),
        recovery: recoveryNotes(answers),
        sessionMinutes: Math.max(...days.map((day) => day.minutes))
    };
}

function describeExercise(exercise) {
    return `${exercise.name} — ${exercise.sets} × ${exercise.reps}`;
}

function planSummaryChips(plan) {
    const answers = plan.answers;
    const chips = [
        GOAL_LABELS[answers.goal] || answers.goal,
        EXPERIENCE_LABELS[answers.experience] || answers.experience,
        `${answers.days} days / week`,
        `${plan.sessionMinutes} min a session`,
        EQUIPMENT_LABELS[answers.equipment] || answers.equipment
    ];
    if ((answers.priorities || []).length) {
        chips.push('Focus: ' + answers.priorities.map((key) => MUSCLE_LABELS[key] || key).join(', '));
    }
    if ((answers.injuries || []).length) {
        chips.push('Working around: ' + answers.injuries.join(', '));
    }
    return chips;
}

// ---- Database helpers ----

function planToRow(answers, userId) {
    return {
        user_id: userId,
        name: answers.name || '',
        gender: answers.gender,
        weight_kg: Number(Number(answers.weight).toFixed(1)),
        height_cm: answers.height,
        age: answers.age,
        days: Number(answers.days),
        goal: answers.goal,
        answers
    };
}

function rowToAnswers(row) {
    if (row.answers) return row.answers;
    // Plans saved before the questionnaire: fill in sensible defaults.
    return {
        goal: row.goal === 'gain' ? 'muscle' : row.goal === 'maintain' ? 'health' : row.goal,
        experience: 'intermediate',
        days: Number(row.days),
        sessionMinutes: 60,
        equipment: 'full',
        injuries: [],
        priorities: [],
        recovery: 'average',
        cardio: 'none',
        name: row.name || '',
        gender: row.gender,
        age: Number(row.age),
        weight: Number(row.weight_kg),
        height: Number(row.height_cm)
    };
}

// ---- Week layout (shared with calendar.html and my-plans.html) ----

// Sessions in one shape for both plan formats: questionnaire plans come from the
// engine, older plans from plan-builder.js.
function sessionsFromRow(row) {
    if (row && row.answers) {
        return buildWorkoutPlan(rowToAnswers(row)).days.map((day) => ({
            title: day.title,
            minutes: day.minutes,
            exercises: day.exercises.map((exercise) => `${exercise.name} — ${exercise.sets} × ${exercise.reps}`)
        }));
    }
    if (typeof getPlanSessions === 'function' && typeof rowToPlan === 'function') {
        return getPlanSessions(rowToPlan(row));
    }
    return [];
}

// One exercise line from a session ("Barbell Bench Press — 4 × 6–8", or from
// older plans "Lat Pulldown or Assisted Pull-Up / Machine Pull-Up — 3 x 8–10")
// split into what the workout logger needs. Sets are logged under `name`.
function parseExerciseLine(line) {
    const [left, right = ''] = String(line).split(' — ');
    const [name, alternates] = left.split(' or ');
    const match = right.match(/^\s*(\d+)\s*[x×]\s*(.+)$/);
    const target = match ? match[2].trim() : right.trim();
    const low = parseInt(target, 10);
    return {
        name: name.trim(),
        alternates: alternates ? alternates.split(' / ').map((a) => a.trim()) : [],
        sets: match ? Math.min(10, Math.max(1, Number(match[1]))) : 3,
        target,
        timed: /\d\s*(s|sec|secs|seconds)\b/i.test(target),
        lowReps: Number.isNaN(low) ? null : low
    };
}

// Training days spread across the week, with rest days in between.
function weeklyScheduleFromRow(row, overrides) {
    const sessions = sessionsFromRow(row);
    const layout = typeof getWeeklyTrainingLayout === 'function'
        ? getWeeklyTrainingLayout(Number(row.days), overrides)
        : sessions.map(() => true);
    let dayNumber = 0;

    return layout.map((isTraining) => {
        if (isTraining && dayNumber < sessions.length) {
            dayNumber += 1;
            return { type: 'training', dayNumber, session: sessions[dayNumber - 1] };
        }
        return { type: 'rest' };
    });
}

// ---- PDF ----

// One-page PDF: black space-style background, lime accents, days down the left
// and the coaching notes on the right.
const PDF = {
    bg: [8, 8, 8],
    panel: [20, 20, 20],
    line: [48, 48, 48],
    accent: [197, 242, 63],
    text: [245, 245, 245],
    muted: [168, 168, 168]
};

function createWorkoutPdf(plan, date = new Date()) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 34;
    const width = pageWidth - margin * 2;
    const answers = plan.answers;

    const fill = (colour) => doc.setFillColor(colour[0], colour[1], colour[2]);
    const stroke = (colour) => doc.setDrawColor(colour[0], colour[1], colour[2]);
    const ink = (colour) => doc.setTextColor(colour[0], colour[1], colour[2]);
    const opacity = (value) => doc.setGState(new doc.GState({ opacity: value }));

    // ---- Background: glow rising from the bottom, with a black hole over the middle ----
    fill(PDF.bg);
    doc.rect(0, 0, pageWidth, pageHeight, 'F');

    const glowLayers = [
        { colour: [38, 74, 58], rx: 520, ry: 330, alpha: 0.75 },
        { colour: [72, 132, 92], rx: 430, ry: 268, alpha: 0.7 },
        { colour: [126, 186, 98], rx: 330, ry: 198, alpha: 0.65 },
        { colour: PDF.accent, rx: 232, ry: 130, alpha: 0.6 },
        { colour: [238, 255, 200], rx: 130, ry: 66, alpha: 0.5 }
    ];
    glowLayers.forEach((layer) => {
        opacity(layer.alpha);
        fill(layer.colour);
        doc.ellipse(pageWidth / 2, pageHeight + 52, layer.rx, layer.ry, 'F');
    });

    // The "black hole": soft black ellipses eating the middle, leaving a glowing rim.
    for (let i = 0; i < 12; i++) {
        opacity(0.4);
        fill(PDF.bg);
        doc.ellipse(pageWidth / 2, pageHeight - 78, 268 - i * 7, 172 - i * 6, 'F');
    }

    // Stars.
    const starSeed = [17, 61, 94, 131, 172, 203, 241, 287, 319, 352, 401, 444, 478, 512, 549];
    starSeed.forEach((value, index) => {
        opacity(0.15 + ((index * 7) % 5) / 10);
        fill([255, 255, 255]);
        const x = (value * 7) % (pageWidth - 60) + 30;
        const y = (value * 13) % (pageHeight - 260) + 130;
        doc.circle(x, y, index % 4 === 0 ? 1.1 : 0.6, 'F');
    });
    opacity(1);

    // ---- Header ----
    fill(PDF.accent);
    doc.rect(margin, 34, 16, 16, 'F');
    ink(PDF.text);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('BROTEIN', margin + 24, 46);
    ink(PDF.muted);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(`${(answers.name || 'ATHLETE').toUpperCase()}  •  ${date.toLocaleDateString()}`, pageWidth - margin, 46, { align: 'right' });

    stroke(PDF.line);
    doc.setLineWidth(0.6);
    doc.line(margin, 58, pageWidth - margin, 58);

    ink(PDF.text);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(27);
    doc.text('YOUR TRAINING', margin, 88);
    ink(PDF.accent);
    doc.text((GOAL_LABELS[answers.goal] || 'PLAN').toUpperCase(), margin, 114);

    // ---- Stat strip ----
    const stats = [
        ['DAYS / WEEK', String(answers.days)],
        ['PER SESSION', `${plan.sessionMinutes} MIN`],
        ['LEVEL', (EXPERIENCE_LABELS[answers.experience] || '').toUpperCase()],
        ['TRAINING AT', (EQUIPMENT_LABELS[answers.equipment] || '').toUpperCase()]
    ];
    const statWidth = (width - 3 * 8) / 4;
    stats.forEach(([label, value], index) => {
        const x = margin + index * (statWidth + 8);
        fill(PDF.panel);
        doc.rect(x, 126, statWidth, 34, 'F');
        fill(PDF.accent);
        doc.rect(x, 126, 2, 34, 'F');
        ink(PDF.muted);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6);
        doc.text(label, x + 9, 139);
        ink(PDF.text);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.text(value, x + 9, 152);
    });

    // ---- Two columns: days on the left, notes on the right ----
    const top = 174;
    const bottom = pageHeight - 34;
    const gap = 12;
    const leftWidth = Math.round(width * 0.62);
    const rightWidth = width - leftWidth - gap;
    const rightX = margin + leftWidth + gap;

    // Day cards stacked down the left, shrunk until the week fits the page.
    let fontSize = 8;
    let lineHeight = 10.5;
    const heights = () => plan.days.map((day) => 30 + day.exercises.length * lineHeight + 10);
    const total = () => heights().reduce((sum, height) => sum + height + 8, -8);

    while (total() > bottom - top && fontSize > 5.4) {
        fontSize -= 0.25;
        lineHeight -= 0.4;
    }

    // Share out any spare height so the column fills the page.
    const cardHeights = heights();
    const spare = (bottom - top) - total();
    const bonus = spare > 0 ? spare / plan.days.length : 0;

    let y = top;
    plan.days.forEach((day, index) => {
        const height = cardHeights[index] + bonus;

        fill(PDF.panel);
        doc.rect(margin, y, leftWidth, height, 'F');
        stroke(PDF.line);
        doc.setLineWidth(0.5);
        doc.rect(margin, y, leftWidth, height, 'S');
        fill(PDF.accent);
        doc.rect(margin, y, 3, height, 'F');

        ink(PDF.accent);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(12);
        doc.text(String(index + 1).padStart(2, '0'), margin + 12, y + 20);
        ink(PDF.text);
        doc.setFontSize(10);
        doc.text(day.title.toUpperCase(), margin + 34, y + 20);
        ink(PDF.muted);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        doc.text(`~${day.minutes} MIN`, margin + leftWidth - 12, y + 20, { align: 'right' });

        stroke(PDF.line);
        doc.setLineWidth(0.4);
        doc.line(margin + 12, y + 26, margin + leftWidth - 12, y + 26);

        doc.setFontSize(fontSize);
        let lineY = y + 38;
        day.exercises.forEach((exercise) => {
            ink(exercise.priority ? PDF.accent : PDF.muted);
            doc.text(`${exercise.name}  ${exercise.sets} x ${exercise.reps}`, margin + 12, lineY);
            lineY += lineHeight;
        });

        y += height + 8;
    });

    // Notes down the right.
    const notes = [
        ['HOW TO PROGRESS', plan.progression.slice(0, 4)],
        ['CARDIO', [plan.cardio ? plan.cardio.detail : 'No cardio in this plan. Walk when you can.']],
        ['RECOVERY', plan.recovery.slice(0, 3)]
    ];

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    const noteGap = 8;
    const noteBlocks = notes.map(([title, lines]) => {
        const wrapped = lines.filter(Boolean).map((line) => doc.splitTextToSize(`• ${line}`, rightWidth - 22));
        return { title, wrapped, needed: 26 + wrapped.reduce((sum, block) => sum + block.length * 8.4 + 4, 0) + 8 };
    });
    const noteSpare = (bottom - top) - noteGap * (notes.length - 1) - noteBlocks.reduce((sum, block) => sum + block.needed, 0);
    const noteBonus = noteSpare > 0 ? noteSpare / noteBlocks.length : 0;

    let noteY = top;
    noteBlocks.forEach(({ title, wrapped, needed }) => {
        const height = needed + noteBonus;

        fill(PDF.panel);
        doc.rect(rightX, noteY, rightWidth, height, 'F');
        fill(PDF.accent);
        doc.rect(rightX, noteY, rightWidth, 2, 'F');
        ink(PDF.text);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.text(title, rightX + 11, noteY + 18);

        ink(PDF.muted);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        let lineY = noteY + 31;
        wrapped.forEach((block) => {
            doc.text(block, rightX + 11, lineY);
            lineY += block.length * 8.4 + 4;
        });

        noteY += height + noteGap;
    });

    return doc;
}

function getWorkoutPdfFilename(answers) {
    return `${(answers.name || 'athlete').replace(/\s+/g, '_').toLowerCase()}_brotein_plan.pdf`;
}
