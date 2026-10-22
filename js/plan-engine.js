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
//
// Plans picked by hand in workout-builder.html come in as
// { kind: 'custom', goal: 'custom', days, sessionMinutes, custom: [...], name, gender, age, weight, height }
// and go to buildCustomPlan (further down). Swaps saved on the Today page
// (workout_plans.exercise_swaps) arrive as answers.swaps through rowToAnswers.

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

const GOAL_LABELS = { muscle: 'Build muscle', loss: 'Lose fat', strength: 'Get stronger', health: 'Stay in shape', custom: 'Your own plan' };
const EXPERIENCE_LABELS = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' };
const EQUIPMENT_LABELS = { full: 'Full gym', basic: 'Basic gym', home: 'Home with dumbbells', bodyweight: 'Bodyweight only' };
const MUSCLE_LABELS = { chest: 'Chest', back: 'Back', shoulders: 'Shoulders', arms: 'Arms', legs: 'Legs', glutes: 'Glutes', core: 'Core' };

// Which muscles a priority answer boosts.
const PRIORITY_MUSCLES = {
    chest: ['chest'], back: ['back'], arms: ['arms'], shoulders: ['shoulders'],
    glutes: ['glutes'], legs: ['legs'], core: ['core']
};

// All exercises start at two sets; goal-specific rep ranges and effort still vary.
// rir = reps left in the tank.
const GOAL_PRESCRIPTION = {
    muscle: { mainSets: 2, accessorySets: 2, mainReps: '6–8', accessoryReps: '6–8', isoReps: '8–10', rir: '0–1' },
    strength: { mainSets: 2, accessorySets: 2, mainReps: '3–5', accessoryReps: '6–8', isoReps: '8–10', rir: '1–2' },
    loss: { mainSets: 2, accessorySets: 2, mainReps: '6–8', accessoryReps: '6–8', isoReps: '8–10', rir: '0–1' },
    health: { mainSets: 2, accessorySets: 2, mainReps: '6–8', accessoryReps: '6–8', isoReps: '8–10', rir: '1–2' }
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

// Builds the whole plan from the questionnaire answers (or a hand-picked plan,
// see buildCustomPlan). Saved swaps in answers.swaps replace exercises at the end.
function buildWorkoutPlan(answers) {
    if (answers && answers.kind === 'custom') return buildCustomPlan(answers);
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
    const bonus = minutes > 60;          // and "60+" adds one more exercise
    const seenTypes = {};

    const days = split.map((type, index) => {
        seenTypes[type] = (seenTypes[type] ?? -1) + 1;
        const variant = seenTypes[type] + (TEMPLATE_VARIANT[type] || 0);
        const template = DAY_TEMPLATES[type] || DAY_TEMPLATES.Upper;
        const used = new Set();
        const usedFocus = new Set();

        const toEntry = (slot, exercise, role, extra) => ({
            name: exercise.name,
            muscle: exercise.muscle,
            pattern: exercise.pattern,
            focus: exerciseFocus(exercise),
            role,
            trim: slot.trim ?? 2,
            sets: 2,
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

    swapPlanExercises(days, answers.swaps);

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

// ---- Plans picked by hand (workout-builder.html) ----
//
// answers.custom = [{ title, exercises: [{ name, id, sets, reps, part? }] }], one
// entry per training day, so answers.days (and the row's days) is custom.length.
// The exercises stay exactly as picked; this only adds what my-plans.html, the
// PDF and sessionsFromRow read, in the same shape buildWorkoutPlan returns.

// Body parts from exercise-index.json as plain words: used for day titles
// and the weekly set counts on My plans.
const BODY_PART_WORDS = {
    chest: 'chest', back: 'back', shoulders: 'shoulders', neck: 'neck', cardio: 'cardio', waist: 'core',
    'upper arms': 'arms', 'lower arms': 'forearms', 'upper legs': 'legs', 'lower legs': 'calves'
};

const CUSTOM_PROGRESSION = [
    'Stop each set about 1–2 reps short of failure: heavy, but with a little left in the tank.',
    'Hit the top of the range on every set of an exercise? Next time add a little weight, or a few seconds on the timed ones.',
    'Adding weight every 1–2 weeks on the big lifts is good going.',
    'Every 6th week, do half the sets at the same weights to freshen up.',
    'Log your weight and reps in each workout. The numbers tell you exactly when to add.'
];

const CUSTOM_RECOVERY = [
    'Warm up 5–10 minutes and do 1–2 light sets before your first heavy exercise.',
    'Rest 1–2 minutes between sets, a little longer on the heavy lifts.',
    'Sleep 7–9 hours. That does more for progress than any exercise swap.'
];

// Names end up in "Name — 2 × 8–12" lines, which parseExerciseLine splits on
// ' — ', ' or ' and ' / ', and in set_logs.exercise (at most 120 characters).
function cleanExerciseName(value) {
    if (typeof value !== 'string') return '';
    return value.replace(/\s+(—|or|\/)\s+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
}

function cleanExerciseTarget(value) {
    if (typeof value !== 'string' && typeof value !== 'number') return '';
    return String(value).replace(/\s+—\s+/g, ' ').trim().slice(0, 24);
}

// The dataset body part of a picked exercise: stored with it, or looked up in
// exercise-library.js when that page has it loaded. Null when unknown.
function customExercisePart(item) {
    if (typeof item.part === 'string' && item.part) return item.part;
    try {
        const library = typeof window !== 'undefined' ? window.BroteinExercises : null;
        const found = library && item.id ? library.byId(String(item.id)) : null;
        return found && found.part ? found.part : null;
    } catch (error) {
        return null;   // the library's data isn't loaded yet
    }
}

// A day's title from the body parts of its exercises: the two most common
// ("Chest and shoulders"), a single one ("Back"), or "Full body" when three or
// more parts share the top spot. Ties go to the part picked first. Takes part
// strings or exercises with a `part`.
function customDayTitle(parts) {
    const counts = new Map();
    (Array.isArray(parts) ? parts : []).forEach((entry) => {
        const word = BODY_PART_WORDS[typeof entry === 'string' ? entry : entry && entry.part];
        if (word) counts.set(word, (counts.get(word) || 0) + 1);
    });
    const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);   // stable, so ties keep their order
    if (!ranked.length) return 'Workout';
    if (ranked.filter(([, count]) => count === ranked[0][1]).length >= 3) return 'Full body';
    const text = ranked.slice(0, 2).map(([word]) => word).join(' and ');
    return text.charAt(0).toUpperCase() + text.slice(1);
}

// One picked exercise as a plan entry. Sets 1-10 (the builder offers 1-6),
// reps default to 8–12. Never a "main" lift, so the minutes come out at about
// two a set plus the warm-up.
function customPlanEntry(item) {
    if (!item || typeof item !== 'object') return null;
    const name = cleanExerciseName(item.name);
    if (!name) return null;
    const part = customExercisePart(item);
    const known = EXERCISES.find((exercise) => exercise.name === name);
    return {
        name,
        id: item.id != null && item.id !== '' ? String(item.id) : null,
        part,
        muscle: BODY_PART_WORDS[part] || (known ? known.muscle : null),
        pattern: known ? known.pattern : null,
        focus: known ? exerciseFocus(known) : null,
        role: 'accessory',
        trim: 2,
        sets: Math.min(10, Math.max(1, Math.round(Number(item.sets)) || 3)),
        reps: cleanExerciseTarget(item.reps) || '8–12',
        priority: false
    };
}

function buildCustomPlan(answers) {
    const custom = Array.isArray(answers.custom) ? answers.custom : [];
    const days = custom.map((day, index) => {
        const exercises = (day && Array.isArray(day.exercises) ? day.exercises : []).map(customPlanEntry).filter(Boolean);
        const title = typeof day?.title === 'string' ? day.title.trim().slice(0, 60) : '';
        return {
            day: `Day ${index + 1}`,
            title: title || customDayTitle(exercises),
            exercises,
            minutes: estimateMinutes(exercises),
            trimmed: 0
        };
    });

    swapPlanExercises(days, answers.swaps);

    // Only exercises whose body part is known count towards the weekly sets.
    const weeklySets = {};
    days.forEach((day) => day.exercises.forEach((exercise) => {
        if (exercise.muscle) weeklySets[exercise.muscle] = (weeklySets[exercise.muscle] || 0) + exercise.sets;
    }));

    return {
        answers,
        split: days.map(() => 'Custom'),
        days,
        budget: null,
        prescription: null,
        priorityMuscles: [],
        weeklySets,
        cardio: null,
        progression: CUSTOM_PROGRESSION.slice(),
        recovery: CUSTOM_RECOVERY.slice(),
        sessionMinutes: days.length ? Math.max(...days.map((day) => day.minutes)) : (Number(answers.sessionMinutes) || 0)
    };
}

// The plan's days as builder days ({ title, exercises: [{ name, id, sets, reps }] }),
// swaps included, for any kind of plan: lets workout-builder.html start from
// the plan someone has now without losing what they swapped on the Today page.
function customDaysFromRow(row) {
    if (!row) return [];
    if (row.answers) {
        return buildWorkoutPlan(rowToAnswers(row)).days.map((day) => ({
            title: day.title,
            exercises: day.exercises.map((exercise) => ({
                name: exercise.name, id: exercise.id || null, sets: exercise.sets, reps: exercise.reps
            }))
        }));
    }
    return sessionsFromRow(row).map((session) => ({
        title: session.title,
        exercises: session.exercises.map((line) => {
            const exercise = parseExerciseLine(line);
            return { name: exercise.name, id: null, sets: exercise.sets, reps: exercise.target };
        })
    }));
}

// ---- Exercise swaps (workout_plans.exercise_swaps) ----
//
// { "<the plan's own exercise name>": { name: "<new name>", id: "<dataset id or null>", reps?: "<new target>" } }
// Keyed by the plan's own name, so one swap covers every day with that exercise.
// `reps` is only there when the swap changed the target (a plank for a row).

function isExerciseSwapMap(swaps) {
    return Boolean(swaps) && typeof swaps === 'object' && !Array.isArray(swaps);
}

// One stored swap, tidied up; null when it can't be used.
function readExerciseSwap(entry) {
    if (!entry || typeof entry !== 'object') return null;
    const name = cleanExerciseName(entry.name);
    if (!name) return null;
    const swap = { name, id: entry.id != null && entry.id !== '' ? String(entry.id) : null };
    const reps = cleanExerciseTarget(entry.reps);
    if (reps) swap.reps = reps;
    return swap;
}

function exerciseSwapFor(swaps, name) {
    return isExerciseSwapMap(swaps) && Object.prototype.hasOwnProperty.call(swaps, name) ? readExerciseSwap(swaps[name]) : null;
}

function sameExerciseName(a, b) {
    return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
}

// The swap for each exercise of one day, null where none applies. A swap can
// come from another day, so it may name an exercise this day already has;
// two cards with one name would log into the same set rows on the Today
// page, so such a swap is left out on this day (the later one when two land
// on the same name). Repeats until no swapped name clashes.
function swapsForDay(names, swaps) {
    const picked = names.map((name) => exerciseSwapFor(swaps, name));
    for (;;) {
        const shown = names.map((name, index) => String(picked[index] ? picked[index].name : name).trim().toLowerCase());
        let clash = -1;
        for (let index = shown.length - 1; index >= 0 && clash < 0; index--) {
            if (picked[index] && shown.some((other, at) => at !== index && other === shown[index])) clash = index;
        }
        if (clash < 0) return picked;
        picked[clash] = null;
    }
}

// Swaps in a built plan's exercise objects (sets stay; reps change when the swap says so).
function swapPlanExercises(days, swaps) {
    if (!isExerciseSwapMap(swaps)) return;
    days.forEach((day) => {
        const picked = swapsForDay(day.exercises.map((exercise) => exercise.name), swaps);
        day.exercises.forEach((exercise, index) => {
            const swap = picked[index];
            if (!swap) return;
            exercise.swappedFrom = exercise.name;
            exercise.name = swap.name;
            exercise.id = swap.id;
            if (swap.reps) exercise.reps = swap.reps;
            // A custom plan counts weekly sets by body part, so follow the new
            // exercise's when the exercise list knows it (most swaps keep the part).
            const part = 'part' in exercise ? customExercisePart({ id: swap.id, name: swap.name }) : null;
            if (part) {
                exercise.part = part;
                exercise.muscle = BODY_PART_WORDS[part] || exercise.muscle;
            }
        });
    });
}

// The name a session line is logged under (what parseExerciseLine calls name).
function exerciseLineName(line) {
    const text = String(line);
    const cut = text.indexOf(' — ');
    return (cut < 0 ? text : text.slice(0, cut)).split(' or ')[0].trim();
}

// One session line with its swap applied: the name changes, alternates go
// ("A or B / C — 2 x 8–10" becomes "New — 2 x 8–10"), the sets stay.
function swapExerciseLine(line, swap) {
    const text = String(line);
    if (!swap) return text;
    const cut = text.indexOf(' — ');
    const right = cut < 0 ? '' : text.slice(cut + 3);
    let target = right;
    if (swap.reps) {
        const match = right.match(/^(\s*\d+\s*[x×]\s*)(.+)$/);
        target = match ? match[1] + swap.reps : swap.reps;
    }
    return target ? `${swap.name} — ${target}` : swap.name;
}

// A session ({ title, minutes, exercises: [lines] }) with the saved swaps laid
// over it. Returns a new session; the input is left alone. The plan's own lines
// ride along as `baseExercises`, so a session copied into calendar_reschedules
// still knows them: applying the swaps again later starts from those, which
// keeps a moved session right when a swap changes or is undone after the move.
// Pages apply this to moved sessions themselves; sessionsFromRow already does.
function applyExerciseSwaps(session, swaps) {
    if (!session || !Array.isArray(session.exercises)) return session;
    const saved = session.baseExercises;
    const base = Array.isArray(saved) && saved.length === session.exercises.length && saved.every((line) => typeof line === 'string')
        ? saved
        : session.exercises.map(String);
    const picked = swapsForDay(base.map(exerciseLineName), swaps);
    return { ...session, exercises: base.map((line, index) => swapExerciseLine(line, picked[index])), baseExercises: base.slice() };
}

// ---- Exercise edits (workout_plans.exercise_edits) ----
//
// { "<session index>|<session title>": { removed: ["<plan's own exercise name>"], added: ["Name — 3 × 8–12"] } }
// Exercises taken out of, or put into, one training day of the plan. Applied to
// the plan's own lines before swaps, so baseExercises stay in step with the card list.

function exerciseEditKey(index, title) {
    return `${index}|${title}`;
}

function readExerciseEdit(edits, index, title) {
    if (!isExerciseSwapMap(edits)) return null;
    const entry = edits[exerciseEditKey(index, title)];
    if (!entry || typeof entry !== 'object') return null;
    const lines = (list) => (Array.isArray(list) ? list.filter((line) => typeof line === 'string' && line.trim()) : []);
    return { removed: lines(entry.removed), added: lines(entry.added), name: typeof entry.name === 'string' ? entry.name.trim().slice(0, 30) : '' };
}

// A new session with the day's edits applied; it also carries planIndex, the
// day's place in the plan, which the edits are keyed by, and baseTitle, the
// plan's own title (title becomes the name the member gave the day).
function applyExerciseEdits(session, edits, index) {
    if (!session || !Array.isArray(session.exercises)) return session;
    const withIndex = { ...session, planIndex: index, baseTitle: session.title };
    const edit = readExerciseEdit(edits, index, session.title);
    if (!edit) return withIndex;
    if (edit.name) withIndex.title = edit.name;
    if (!edit.removed.length && !edit.added.length) return withIndex;
    const lines = session.exercises.map(String)
        .filter((line) => !edit.removed.some((name) => sameExerciseName(name, exerciseLineName(line))));
    edit.added.forEach((line) => {
        if (!lines.some((other) => sameExerciseName(exerciseLineName(other), exerciseLineName(line)))) lines.push(line);
    });
    return lines.length ? { ...withIndex, exercises: lines } : withIndex;
}

// Names done for time rather than reps. Whole words only, so a crunch isn't a
// run and a hanging knee raise isn't a hang.
const TIMED_EXERCISE_NAME = /\b(planks?|holds?|dead hang|bar hang|wall sit|carry|carries|farmers?|walk|walks|run|running|bike|jump rope)\b/i;

function isTimedExerciseTarget(target) {
    return /\d\s*(s|sec|secs|seconds)\b/i.test(String(target || ''));
}

// The target for an exercise swapped in where `oldTarget` was: timed moves get
// 30–60 s, a rep exercise replacing a timed one gets 8–12, otherwise the old
// target stays. Use it for the Today card so it matches what gets saved.
function swapTarget(newName, oldTarget) {
    const name = String(newName || '');
    if (TIMED_EXERCISE_NAME.test(name) && !/\bair bike\b/i.test(name)) return '30–60 s';
    if (isTimedExerciseTarget(oldTarget)) return '8–12';
    return cleanExerciseTarget(oldTarget) || '8–12';
}

// The plan's own name behind what a card shows: the key whose swap shows that
// name, else the name itself.
function swapKeyFor(swaps, currentName) {
    if (!isExerciseSwapMap(swaps)) return currentName;
    const key = Object.keys(swaps).find((name) => {
        const swap = readExerciseSwap(swaps[name]);
        return swap && sameExerciseName(swap.name, currentName);
    });
    return key || currentName;
}

// The exercise_swaps object to save after the card showing `currentName`
// (target `currentTarget`, e.g. '8–12' or '30–60 s') is swapped for `newItem`
// (a BroteinExercises item { name, id }, or just a name).
//   - Saved under the plan's own name, so swapping a swap (A to B, then B to C)
//     saves A to C, and picking the plan's own exercise again removes the key.
//   - `baseLine` is optional: the plan's own line for this card, which is
//     session.baseExercises[index] (sessionsFromRow and applyExerciseSwaps set
//     it). Pass it when you have it: it names the right key even when the same
//     exercise is in the plan on one day and a swap result on another.
//   - `reps` is stored only when the target differs from the plan's own one.
// Returns a new object (the one passed in is never changed), {} when nothing
// is swapped any more. The card's new target is swapTarget(newName, currentTarget).
function nextExerciseSwaps(swaps, currentName, newItem, currentTarget, baseLine) {
    const next = {};
    if (isExerciseSwapMap(swaps)) {
        Object.keys(swaps).forEach((key) => {
            const swap = readExerciseSwap(swaps[key]);
            if (swap) next[key] = swap;
        });
    }
    const base = baseLine ? parseExerciseLine(baseLine) : null;
    const key = (base && base.name) || swapKeyFor(next, cleanExerciseName(String(currentName || '')) || currentName);
    const picked = typeof newItem === 'string' ? { name: newItem } : (newItem || {});
    const name = cleanExerciseName(picked.name);
    if (!key || !name) return next;

    if (sameExerciseName(name, key)) {
        delete next[key];
        return next;
    }

    const previous = next[key] || null;
    const target = swapTarget(name, currentTarget);
    // Without the plan's line: if the old swap stored reps, the plan's own target
    // is unknown, so keep storing them; otherwise the card's target is the plan's.
    const planTarget = base ? base.target : (previous && previous.reps ? null : cleanExerciseTarget(currentTarget));
    const entry = { name, id: picked.id != null && picked.id !== '' ? String(picked.id) : null };
    if (target && target !== planTarget) entry.reps = target;
    next[key] = entry;
    return next;
}

function describeExercise(exercise) {
    return `${exercise.name} — ${exercise.sets} × ${exercise.reps}`;
}

function planSummaryChips(plan) {
    const answers = plan.answers;
    if (answers.kind === 'custom') {
        const count = plan.days.reduce((total, day) => total + day.exercises.length, 0);
        return [
            GOAL_LABELS.custom,
            `${plan.days.length} days / week`,
            `${plan.sessionMinutes} min a session`,
            `${count} exercises`
        ];
    }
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
    // Swaps have their own column; rowToAnswers adds them for building only, so
    // answers passed back in from a saved plan must not carry them into the new one.
    const { swaps, ...stored } = answers;
    return {
        user_id: userId,
        name: answers.name || '',
        gender: answers.gender,
        weight_kg: Number(Number(answers.weight).toFixed(1)),
        height_cm: answers.height,
        age: answers.age,
        days: Number(answers.days),
        goal: answers.goal,
        answers: stored
    };
}

// The answers to build a saved plan from, with its saved swaps as `swaps`.
function rowToAnswers(row) {
    const swaps = isExerciseSwapMap(row.exercise_swaps) ? row.exercise_swaps : null;
    if (row.answers) return { ...row.answers, swaps };
    // Plans saved before the questionnaire: fill in sensible defaults.
    return {
        swaps,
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

// Sessions in one shape for every plan format: questionnaire and hand-picked
// plans come from the engine, older plans from plan-builder.js. Saved swaps are
// applied to all of them (each session also keeps its own lines as baseExercises).
function sessionsFromRow(row) {
    let sessions = [];
    if (row && row.answers) {
        sessions = buildWorkoutPlan({ ...rowToAnswers(row), swaps: null }).days.map((day) => ({
            title: day.title,
            minutes: day.minutes,
            exercises: day.exercises.map(describeExercise)
        }));
    } else if (typeof getPlanSessions === 'function' && typeof rowToPlan === 'function') {
        sessions = getPlanSessions(rowToPlan(row));
    }
    const swaps = row ? row.exercise_swaps : null;
    const edits = row ? row.exercise_edits : null;
    return sessions.map((session, index) => applyExerciseSwaps(applyExerciseEdits(session, edits, index), swaps));
}

// A session moved in the calendar is a frozen copy from the day it was moved.
// This gives the plan's current version of that day (name, swaps, added and
// removed exercises), found by its plan index and own title; a copy that
// can't be found keeps its own lines with the swaps laid over it.
function liveMovedSession(snapshot, row) {
    if (!snapshot || !row) return snapshot;
    const title = snapshot.baseTitle || snapshot.title;
    const live = sessionsFromRow(row);
    const same = (session) => session && (session.baseTitle || session.title) === title;
    const found = typeof snapshot.planIndex === 'number' && same(live[snapshot.planIndex])
        ? live[snapshot.planIndex]
        : live.find(same);
    return found ? { ...found } : applyExerciseSwaps(snapshot, row.exercise_swaps || null);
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

// Training days spread across the week, with rest days in between, each
// holding the session the saved order gives it (getWeeklySessionOrder in
// plan-builder.js).
function weeklyScheduleFromRow(row, overrides) {
    const sessions = sessionsFromRow(row);
    const order = typeof getWeeklySessionOrder === 'function'
        ? getWeeklySessionOrder(Number(row.days), overrides)
        : sessions.map((s, i) => i);

    return order.map((index) => {
        if (index >= 0 && index < sessions.length) {
            return { type: 'training', dayNumber: index + 1, session: sessions[index] };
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
    // A hand-picked plan has no level or kit, so it shows its size instead.
    const stats = answers.kind === 'custom'
        ? [
            ['DAYS / WEEK', String(plan.days.length)],
            ['PER SESSION', `${plan.sessionMinutes} MIN`],
            ['EXERCISES', String(plan.days.reduce((total, day) => total + day.exercises.length, 0))],
            ['SETS / WEEK', String(plan.days.reduce((total, day) => total + day.exercises.reduce((sum, exercise) => sum + exercise.sets, 0), 0))]
        ]
        : [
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
            // Long exercise names (picked or swapped in) are cut short so the sets still fit the card.
            const tail = `  ${exercise.sets} x ${exercise.reps}`;
            const room = leftWidth - 24 - doc.getTextWidth(tail);
            let name = exercise.name;
            if (doc.getTextWidth(name) > room) {
                while (name.length > 4 && doc.getTextWidth(name + '...') > room) name = name.slice(0, -1);
                name = name.trimEnd() + '...';
            }
            doc.text(name + tail, margin + 12, lineY);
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
