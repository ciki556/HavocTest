// The food plan engine (food-plan.html, my-plans.html): the recipes, the
// member's daily targets, and the week of meals their answers make. No page
// code and no database: everything is worked out from its inputs, so the same
// answers on the same week always give the same meals.
//
// The data is fetched the first time it is needed, never with a <script> tag:
//   recipe-index.json         every recipe and food, with the allergen, contains
//                             and diet tags the build worked out
//   recipe-text-<lang>.json   names, ingredient notes and steps per language
// Test pages set window.__FOOD_DATA = 'fixture' to load zz-food-fixture-*.json.
//
// window.BroteinFoodEngine
//   ready()                         Promise: loads the index once; a failed load rejects
//                                   and the next call tries again
//   loadText(lang)                  Promise: the text in that language (and English) once;
//                                   another language that fails falls back to English
//   targets({ age, heightCm, weightKg, gender, goal, days, meals })
//                                   { bmr, maintenance, activity, kcal, protein, floor, teen,
//                                   goal, perSlot }
//   slotsFor(answers)               the meal slots of a plan, in order
//   fits(recipe, answers)           { ok, why }: diet, allergies and foods never eaten
//   pool(answers, targets)          the recipes each slot can use, with notes and a status
//   week({ uid, answers, targets, start, record, last, today, createdOn })
//                                   { week, record, dirty, changed }: the stored record
//                                   checked against the answers, every open meal filled
//   options(ctx, day, slot)         up to three picker options for next week
//   pick / surprise / shuffle / fill / applySwap / setCook2
//                                   new WeekRecords (the one passed in is never changed)
//   swaps(week, day, slot, answers) every other recipe for that meal, sized to its kcal
//   closeGap(week, day, answers, eaten)
//                                   the one same-calorie swap that best fixes a short day
//   lines, amount, portionWords, stepHtml, steps, text, food, photo, credit, buyNotes,
//   shopping, dayTotals, mondayOf, addDays, rebuildFrom, recipe, labels
//
// Meals are chosen, traded between days and sized so each day's protein lands
// from the target to a fifth above it, as far as the member's recipes allow.
// A day's `short` is { p: grams under the protein target } or null. A Meal of a
// dinner that feeds the next lunch has cook2: true and `batch`, the servings of
// both meals cooked in one pot.
//
// Safety: a recipe is only ever offered when every rule of the answers passes,
// with the tags worked out again here from its foods (a line whose food carries
// an allergen the recipe does not list still counts). A recipe whose diets
// disagree with the ones the build wrote is left out altogether.
(function () {
    const DATA_VERSION = 4;

    const SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'];
    const MAINS = ['lunch', 'dinner'];
    const SHARES = { 4: [0.25, 0.30, 0.30, 0.15], 3: [0.30, 0.35, 0.35] };
    // Servings a meal may be sized to, so a portion stays a believable plate.
    const CLAMP = { breakfast: [0.6, 2.5], snack: [0.6, 2.5], lunch: [0.6, 3.0], dinner: [0.6, 3.0] };
    // [hands-on, start to plate] minutes per meal, and the hands-on minutes that
    // lunch and dinner may take together, for each answer to the time question.
    const TIME_CAPS = {
        15: { breakfast: [5, 10], snack: [5, 10], lunch: [15, 30], dinner: [15, 30], day: 20 },
        30: { breakfast: [10, 20], snack: [5, 15], lunch: [25, 45], dinner: [25, 45], day: 35 },
        60: { breakfast: [15, 30], snack: [10, 30], lunch: [45, 90], dinner: [45, 90], day: 65 }
    };
    const LEFTOVER_LIMIT = { 15: 3, 30: 3, 60: 2, 0: 2 };
    // Tuna is the fish here highest in mercury. FDA/EPA advice: 2 to 3 servings
    // (113 g) of light tuna a week, or 1 of tuna steak, so a gram of steak counts
    // three times against one weekly budget that the meals Brotein chooses keep to.
    const TUNA = { 'tuna-tinned': 1, 'tuna-steak': 3 };
    const TUNA_WEEK_G = 340;
    const LEFTOVER_DAYS = [0, 2, 4, 1, 3, 5];          // Monday, Wednesday, Friday first; never Sunday
    const HOWS = ['e', 'p', 's', 'w', 'l', '-'];
    // A day's protein lands from the target to a fifth above it: enough, without
    // a pile of extra that pushes out the carbs and fat. Meals are chosen for a
    // tenth above, so the small misses of real recipes stay inside.
    const PROTEIN_BAND = 1.2;
    const PROTEIN_AIM = 1.1;
    // A meal may give or take this share of its calories to steer the day's protein.
    const PROTEIN_SHIFT = 0.35;

    // ---- the rule table (the build applies the same one) ----

    const MEAT = ['pork', 'beef', 'lamb', 'poultry', 'game', 'meat-unknown'];
    const VEGETARIAN_OUT = MEAT.concat(['fish', 'fish-nonkosher', 'crustaceans', 'molluscs', 'gelatin', 'rennet-animal']);
    const DIET_OUT = {
        vegetarian: VEGETARIAN_OUT,
        vegan: VEGETARIAN_OUT.concat(['eggs', 'milk', 'honey']),
        pescatarian: MEAT.concat(['gelatin', 'rennet-animal']),
        halal: ['pork', 'alcohol', 'grape', 'gelatin', 'rennet-animal', 'meat-unknown'],
        // Kosher also never mixes meat with milk or with fish (dietOk below).
        kosher: ['pork', 'crustaceans', 'molluscs', 'fish-nonkosher', 'game', 'meat-unknown', 'gelatin', 'grape', 'alcohol']
    };
    const DIETS = Object.keys(DIET_OUT);
    const ALLERGY_OUT = {
        gluten: ['gluten'], milk: ['milk'], eggs: ['eggs'], peanuts: ['peanuts'], nuts: ['nuts', 'coconut'],
        fish: ['fish', 'fish-nonkosher'], shellfish: ['crustaceans', 'molluscs'], soy: ['soy'], sesame: ['sesame'],
        mustard: ['mustard'], celery: ['celery'], sulphites: ['sulphites'], lupin: ['lupin']
    };
    // Older or hand-made answers may use the tag names; they mean the same answer.
    const ALLERGY_ALIASES = { egg: 'eggs', crustaceans: 'shellfish', molluscs: 'shellfish', 'tree-nuts': 'nuts', coconut: 'nuts', sulfites: 'sulphites', peanut: 'peanuts' };
    const AVOID_OUT = {
        pork: ['pork', 'meat-unknown'], beef: ['beef', 'meat-unknown'], lamb: ['lamb', 'meat-unknown'],
        poultry: ['poultry', 'meat-unknown'], fish: ['fish', 'fish-nonkosher'], shellfish: ['crustaceans', 'molluscs'],
        mushrooms: ['mushroom'], coriander: ['coriander']
        // spicy: recipe.spicy >= 2 (mild dishes stay)
    };
    const MAIN_PROTEINS = ['poultry', 'beef', 'pork', 'lamb', 'game', 'fish', 'crustaceans', 'molluscs'];

    // English labels keyed by value; pages translate them with BroteinI18n.t().
    const labels = Object.freeze({
        slot: { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack' },
        slotLower: { breakfast: 'breakfast', lunch: 'lunch', dinner: 'dinner', snack: 'snack' },
        diet: { everything: 'I eat everything', vegetarian: 'Vegetarian', vegan: 'Vegan', pescatarian: 'Pescatarian', halal: 'Halal', kosher: 'Kosher' },
        dietNote: { everything: '', vegetarian: 'No meat or fish', vegan: 'Nothing from animals', pescatarian: 'Fish and seafood, no meat', halal: 'No pork or alcohol', kosher: 'No pork or shellfish, no meat with dairy' },
        allergy: { gluten: 'Gluten', milk: 'Milk', eggs: 'Eggs', peanuts: 'Peanuts', nuts: 'Tree nuts', fish: 'Fish', shellfish: 'Shellfish', soy: 'Soy', sesame: 'Sesame', mustard: 'Mustard', celery: 'Celery', sulphites: 'Sulphites', lupin: 'Lupin' },
        allergyNote: { gluten: 'Wheat, rye, barley, oats', milk: 'Lactose too', nuts: 'And coconut', shellfish: 'Prawns, crab, mussels, squid', sulphites: 'Wine, vinegar, dried fruit', lupin: 'A flour in some breads' },
        avoid: { pork: 'Pork', beef: 'Beef', lamb: 'Lamb', poultry: 'Poultry', fish: 'Fish', shellfish: 'Shellfish', mushrooms: 'Mushrooms', spicy: 'Spicy food', coriander: 'Coriander' },
        avoidNote: { poultry: 'Chicken and turkey, stock too' },
        time: { 15: 'About 15 minutes', 30: 'About 30 minutes', 60: 'An hour or more', 0: 'It changes. Show me every meal' },
        timeNote: { 15: 'Quick breakfasts and snacks, a simple dinner', 30: 'One proper meal a day', 60: 'Room for slower dishes', 0: 'Any recipe, each with its time on it' },
        meals: { 4: 'Three meals and a snack', 3: 'Three meals' },
        goal: { muscle: 'Build muscle', loss: 'Lose fat', maintain: 'Keep my weight', gain: 'Gain weight' },
        aisle: { produce: 'Fruit and veg', 'meat-fish': 'Meat and fish', 'dairy-eggs': 'Dairy, eggs and tofu', bakery: 'Bread', frozen: 'Frozen', pantry: 'Cupboard' }
    });
    const AISLES = ['produce', 'meat-fish', 'dairy-eggs', 'bakery', 'frozen', 'pantry'];

    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);
    const language = () => (window.BroteinI18n ? window.BroteinI18n.getLanguage() : document.documentElement.lang || 'en');
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fillIn = (text, values) => Object.keys(values).reduce((out, key) => out.split(`{${key}}`).join(values[key]), t(text));

    // ---- data ----

    let loading = null;
    let foods = {};
    let retired = {};
    const recipes = new Map();      // id -> the index recipe
    const infos = new Map();        // id -> what the engine worked out for it (tags, nutrition)
    const bySlot = { breakfast: [], lunch: [], dinner: [], snack: [] };
    const texts = {};               // language -> the text file
    const textLoads = {};           // language -> Promise
    const pools = new Map();        // answers and targets -> Pool
    const bases = new Map();        // picker context -> the options of every day

    function prefix() {
        return window.__FOOD_DATA === 'fixture' ? '/data/zz-food-fixture-' : '/data/recipe-';
    }

    function fetchJson(path) {
        return fetch(path, { credentials: 'same-origin' }).then((response) => {
            if (!response.ok) throw new Error(`Could not load ${path} (${response.status})`);
            return response.json();
        });
    }

    function ready() {
        if (!loading) {
            loading = fetchJson(`${prefix()}index.json?v=${DATA_VERSION}`).then(take).catch((error) => {
                loading = null;
                throw error;
            });
        }
        return loading;
    }

    function textFile(lang) {
        if (!textLoads[lang]) {
            textLoads[lang] = fetchJson(`${prefix()}text-${lang}.json?v=${DATA_VERSION}`).then((data) => {
                texts[lang] = data;
            }).catch((error) => {
                delete textLoads[lang];
                throw error;
            });
        }
        return textLoads[lang];
    }

    function loadText(lang) {
        const wanted = lang || language();
        const english = textFile('en');
        if (wanted === 'en') return english;
        // Another language that fails to load leaves the English text in place.
        return Promise.all([english, textFile(wanted).catch(() => null)]).then(() => undefined);
    }

    // The scale rule of a line: how much of it a portion of s servings needs.
    function factor(scale, s) {
        if (scale === 'fixed') return 1;
        if (scale === 'damp') return 1 + (s - 1) * 0.5;
        return s;
    }

    // kcal(s) = A + B·s for every nutrient: damp lines count half fixed, half
    // per serving; fixed lines (a bay leaf, a pinch) don't grow at all.
    function nutritionOf(recipe) {
        const A = { kcal: 0, p: 0, c: 0, f: 0 };
        const B = { kcal: 0, p: 0, c: 0, f: 0 };
        for (const line of recipe.lines || []) {
            const food = foods[line.food];
            if (!food) return null;
            const grams = Number(line.g) || 0;
            ['kcal', 'p', 'c', 'f'].forEach((key) => {
                const value = grams * (Number(food[key]) || 0) / 100;
                if (line.scale === 'fixed') A[key] += value;
                else if (line.scale === 'damp') { A[key] += value / 2; B[key] += value / 2; }
                else B[key] += value;
            });
        }
        return B.kcal > 0 ? { A, B } : null;
    }

    function tagsOf(recipe) {
        const tags = new Set([].concat(recipe.allergens || [], recipe.contains || []));
        (recipe.lines || []).forEach((line) => {
            const food = foods[line.food];
            if (!food) return;
            (food.al || []).forEach((tag) => tags.add(tag));
            (food.has || []).forEach((tag) => tags.add(tag));
        });
        return tags;
    }

    function dietOk(diet, tags) {
        if (diet === 'everything') return true;
        const out = DIET_OUT[diet];
        // A diet we don't know can't be checked, so nothing fits it.
        if (!out) return false;
        if (out.some((tag) => tags.has(tag))) return false;
        if (diet === 'kosher' && MEAT.some((tag) => tags.has(tag)) && (tags.has('milk') || tags.has('fish'))) return false;
        return true;
    }

    function take(data) {
        foods = data.foods || {};
        retired = data.retired || {};
        recipes.clear();
        infos.clear();
        pools.clear();
        bases.clear();
        SLOTS.forEach((slot) => { bySlot[slot] = []; });
        (data.recipes || []).forEach((recipe) => {
            const nut = nutritionOf(recipe);
            if (!recipe.id || !nut || !Array.isArray(recipe.meals) || !recipe.meals.length) {
                console.warn('Food plan: left out a recipe with missing data', recipe.id);
                return;
            }
            const tags = tagsOf(recipe);
            const listed = new Set([].concat(recipe.allergens || [], recipe.contains || []));
            if (tags.size !== listed.size) console.warn('Food plan: a food in', recipe.id, 'carries tags the recipe does not list; they count');
            const computed = DIETS.filter((diet) => dietOk(diet, tags)).sort().join(',');
            const written = (recipe.fits || []).filter((diet) => diet !== 'everything').slice().sort().join(',');
            if (computed !== written) {
                console.warn('Food plan: left out', recipe.id, 'because its diets disagree:', written, 'vs', computed);
                return;
            }
            const at1 = { kcal: nut.A.kcal + nut.B.kcal, p: nut.A.p + nut.B.p };
            const main = MAIN_PROTEINS.find((tag) => tags.has(tag)) || 'veg';
            recipes.set(recipe.id, recipe);
            infos.set(recipe.id, {
                id: recipe.id,
                recipe,
                tags,
                nut,
                pd: at1.p / at1.kcal * 100,
                main,
                src: recipe.src || '',
                active: Number(recipe.active) || 0,
                total: Number(recipe.total) || 0,
                keeps: Number(recipe.keeps) || 0,
                spicy: Number(recipe.spicy) || 0,
                meals: recipe.meals,
                tuna: (recipe.lines || []).filter((line) => TUNA[line.food])
            });
            recipe.meals.forEach((slot) => { if (bySlot[slot]) bySlot[slot].push(recipe.id); });
        });
        SLOTS.forEach((slot) => bySlot[slot].sort());
    }

    function recipe(id) {
        return recipes.get(id) || null;
    }

    // ---- answers ----

    function norm(answers) {
        const a = answers || {};
        // Only a missing list means "none"; any other value is checked, so one
        // we can't read rules every recipe out instead of meaning no allergies.
        const list = (value) => (value == null ? [] : Array.isArray(value) ? value : [value]).map(String);
        const allergies = Array.from(new Set(list(a.allergies).map((value) => ALLERGY_ALIASES[value] || value)));
        const avoid = Array.from(new Set(list(a.avoid)));
        const time = [15, 30, 60].includes(Number(a.time)) ? Number(a.time) : 0;
        return {
            diet: a.diet == null ? 'everything' : String(a.diet),
            allergies,
            avoid,
            time,
            meals: Number(a.meals) === 3 ? 3 : 4,
            leftovers: a.leftovers !== false
        };
    }

    function answersKey(a) {
        return [a.diet, a.allergies.slice().sort().join('+'), a.avoid.slice().sort().join('+'), a.time, a.meals, a.leftovers ? 1 : 0].join('|');
    }

    function slotsFor(answers) {
        return norm(answers).meals === 3 ? SLOTS.slice(0, 3) : SLOTS.slice();
    }

    // Every rule of the answers this recipe breaks (time is not one of them).
    function whyNot(info, a) {
        const why = [];
        if (!dietOk(a.diet, info.tags)) why.push('diet:' + a.diet);
        a.allergies.forEach((value) => {
            // An allergy we don't know can't be checked, so it rules the recipe out.
            const out = ALLERGY_OUT[value];
            if (!out || out.some((tag) => info.tags.has(tag))) why.push('allergy:' + value);
        });
        a.avoid.forEach((value) => {
            const out = AVOID_OUT[value];
            const hit = value === 'spicy' ? info.spicy >= 2 : !out || out.some((tag) => info.tags.has(tag));
            if (hit) why.push('avoid:' + value);
        });
        return why;
    }

    function fits(recipeOrId, answers) {
        const id = typeof recipeOrId === 'string' ? recipeOrId : recipeOrId && recipeOrId.id;
        const info = infos.get(id);
        // Not in the index (or left out of it): never offered.
        if (!info) return { ok: false, why: ['missing'] };
        const why = whyNot(info, norm(answers));
        return { ok: why.length === 0, why };
    }

    const fitsOk = (info, a) => whyNot(info, a).length === 0;

    function timeOk(info, time, slot) {
        const caps = TIME_CAPS[time];
        if (!caps) return true;
        const cap = caps[slot];
        return info.active <= cap[0] && info.total <= cap[1];
    }

    // ---- targets ----

    const round10 = (value) => Math.round(value / 10) * 10;
    const round5 = (value) => Math.round(value / 5) * 5;
    const round05 = (value) => Math.round(value * 20) / 20;

    function targets(input) {
        const v = input || {};
        const female = v.gender === 'female';
        // What isn't known yet (the questions ask for it later) is a typical adult.
        const age = Number(v.age) || 30;
        const cm = Number(v.heightCm) || (female ? 163 : 177);
        const kg = Number(v.weightKg) || (female ? 63 : 78);
        const days = v.days === null || v.days === undefined || v.days === '' ? 3 : Number(v.days) || 0;
        const goal = ['loss', 'maintain', 'gain', 'muscle'].includes(v.goal) ? v.goal : 'maintain';
        const teen = age < 18;
        const bmr = 10 * kg + 6.25 * cm - 5 * age + (female ? -161 : 5);
        const activity = days >= 6 ? 1.725 : days >= 4 ? 1.55 : days >= 2 ? 1.375 : 1.2;
        const maintenance = bmr * activity;
        const mult = { loss: teen ? 0.9 : 0.8, maintain: 1, gain: 1.1, muscle: 1.1 }[goal];
        const gkg = { loss: 1.8, maintain: 1.6, gain: 2.0, muscle: 2.0 }[goal];
        const floorKcal = Math.max(Math.round(bmr * 1.1), female ? 1200 : 1500);
        const wanted = maintenance * mult;
        const kcal = round10(Math.max(wanted, floorKcal));
        const heightM = cm / 100;
        const refKg = kg / (heightM * heightM) > 30 ? 30 * heightM * heightM : kg;
        const protein = round5(Math.min(refKg * gkg, 220, kcal * 0.35 / 4));
        const result = {
            bmr: Math.round(bmr),
            maintenance: Math.round(maintenance),
            activity,
            kcal,
            protein,
            floor: wanted < floorKcal,
            teen,
            goal,
            perSlot: {}
        };
        const slots = Number(v.meals) === 3 ? SLOTS.slice(0, 3) : SLOTS;
        slots.forEach((slot, i) => { result.perSlot[slot] = Math.round(kcal * SHARES[slots.length][i]); });
        return result;
    }

    // ---- sizing ----

    function at(nut, s) {
        return {
            kcal: nut.A.kcal + nut.B.kcal * s,
            p: nut.A.p + nut.B.p * s,
            c: nut.A.c + nut.B.c * s,
            f: nut.A.f + nut.B.f * s
        };
    }

    function rawServings(nut, kcal) {
        return (kcal - nut.A.kcal) / nut.B.kcal;
    }

    function servingsFor(nut, kcal, slot) {
        const [low, high] = CLAMP[slot];
        return Math.min(high, Math.max(low, round05(rawServings(nut, kcal))));
    }

    function inClamp(nut, kcal, slot) {
        const raw = rawServings(nut, kcal);
        const [low, high] = CLAMP[slot];
        return raw >= low - 0.025 && raw <= high + 0.025;
    }

    // ---- the pool ----

    function slotPool(a, slot, kcal) {
        return bySlot[slot].filter((id) => {
            const info = infos.get(id);
            return fitsOk(info, a) && timeOk(info, a.time, slot) && inClamp(info.nut, kcal, slot);
        });
    }

    // Each slot's share of the day; a breakfast or snack with no recipe at all
    // hands its share to the other meals in proportion.
    function slotKcal(kcal, slots, empty) {
        const shares = SHARES[slots.length];
        const kept = slots.filter((slot) => !empty.includes(slot));
        const sum = slots.reduce((total, slot, i) => total + (empty.includes(slot) ? 0 : shares[i]), 0) || 1;
        const per = {};
        slots.forEach((slot, i) => { per[slot] = kept.includes(slot) ? Math.round(kcal * shares[i] / sum) : 0; });
        return per;
    }

    function poolSlots(a, kcal) {
        const slots = a.meals === 3 ? SLOTS.slice(0, 3) : SLOTS.slice();
        let empty = [];
        let per = slotKcal(kcal, slots, empty);
        let lists = {};
        for (let round = 0; round < 3; round += 1) {
            lists = {};
            slots.forEach((slot) => { lists[slot] = slotPool(a, slot, per[slot]); });
            // Lunch and dinner share their recipes when one of them has none of its own.
            if (!lists.lunch.length && lists.dinner.length) lists.lunch = slotPool(a, 'dinner', per.lunch);
            if (!lists.dinner.length && lists.lunch.length) lists.dinner = slotPool(a, 'lunch', per.dinner);
            const nowEmpty = slots.filter((slot) => !MAINS.includes(slot) && !lists[slot].length);
            if (nowEmpty.join() === empty.join()) break;
            empty = nowEmpty;
            per = slotKcal(kcal, slots, empty);
        }
        return { slots, per, lists };
    }

    function countFor(a, slot, kcal) {
        if (slot === 'main') {
            const both = new Set(slotPool(a, 'lunch', kcal.lunch).concat(slotPool(a, 'dinner', kcal.dinner)));
            return both.size;
        }
        return slotPool(a, slot, kcal[slot]).length;
    }

    // The one answer whose removal brings back the most recipes for that slot.
    function causeOf(a, slot, kcal, count) {
        const tries = [];
        if (a.diet !== 'everything') tries.push({ kind: 'diet', value: a.diet, without: { ...a, diet: 'everything' } });
        a.allergies.forEach((value) => tries.push({ kind: 'allergy', value, without: { ...a, allergies: a.allergies.filter((v) => v !== value) } }));
        a.avoid.forEach((value) => tries.push({ kind: 'avoid', value, without: { ...a, avoid: a.avoid.filter((v) => v !== value) } }));
        if (a.time) tries.push({ kind: 'time', value: a.time, without: { ...a, time: 0 } });
        let best = null;
        let gain = 0;
        tries.forEach((option) => {
            const more = countFor(option.without, slot, kcal) - count;
            if (more > gain) { gain = more; best = option; }
        });
        return best ? { kind: best.kind, value: best.value } : null;
    }

    function poolFor(a, goal) {
        const kcal = Number(goal.kcal) || 2000;
        const protein = Number(goal.protein) || 0;
        const key = [answersKey(a), kcal, protein, goal.floor ? 1 : 0, goal.teen && goal.goal === 'loss' ? 1 : 0].join('#');
        if (pools.has(key)) return pools.get(key);
        const { slots, per, lists } = poolSlots(a, kcal);
        const notes = [];
        const level = (n) => (n === 0 ? 'none' : n <= 2 ? 'thin' : n <= 6 ? 'repeats' : null);
        let status = 'ok';
        const worse = (next) => {
            const order = ['ok', 'repeats', 'thin', 'blocked'];
            if (order.indexOf(next) > order.indexOf(status)) status = next;
        };
        slots.filter((slot) => !MAINS.includes(slot)).forEach((slot) => {
            const n = lists[slot].length;
            const kind = level(n);
            if (!kind) return;
            const note = { kind, slot, count: n };
            const cause = causeOf(a, slot, per, n);
            if (cause) note.cause = cause;
            notes.push(note);
            worse(kind === 'repeats' ? 'repeats' : 'thin');
        });
        // Lunch and dinner draw on one shared set of mains: one note for both.
        const mains = new Set(lists.lunch.concat(lists.dinner)).size;
        const mainKind = level(mains);
        if (mainKind) {
            const note = { kind: mainKind, slot: 'dinner', main: true, count: mains };
            const cause = causeOf(a, 'main', per, mains);
            if (cause) note.cause = cause;
            notes.unshift(note);
            worse(mainKind === 'none' ? 'blocked' : mainKind);
        }
        // A sample week of these recipes, built as a real one is (variety rules
        // and all): when half its days or more come out short, the note gives
        // their average shortfall.
        if (protein && mains) {
            const c = {
                a, goal: { kcal, protein }, slots, per, start: '2026-10-19', uid: '', todayIndex: 0, createdIndex: null,
                pool: { breakfast: lists.breakfast || [], lunch: lists.lunch, dinner: lists.dinner, snack: lists.snack || [] }
            };
            const { rec, newly } = build(c, null, null);
            proteinPass(c, rec, newly);
            const shorts = [0, 1, 2, 3, 4, 5, 6].map((d) => dayOf(c, rec, d).short).filter(Boolean);
            if (shorts.length >= 4) notes.push({ kind: 'protein', short: Math.max(5, round5(shorts.reduce((sum, s) => sum + s.p, 0) / shorts.length)) });
        }
        if (goal.floor) notes.push({ kind: 'floor', kcal });
        if (goal.teen && goal.goal === 'loss') notes.push({ kind: 'teen' });
        const result = Object.freeze({
            breakfast: Object.freeze(lists.breakfast || []),
            lunch: Object.freeze(lists.lunch || []),
            dinner: Object.freeze(lists.dinner || []),
            snack: Object.freeze(lists.snack || []),
            notes: Object.freeze(notes),
            status,
            slots: Object.freeze(slots),
            perSlot: Object.freeze(per)
        });
        if (pools.size > 400) pools.clear();
        pools.set(key, result);
        return result;
    }

    function pool(answers, goal) {
        return poolFor(norm(answers), goal || {});
    }

    // ---- dates ----

    const pad = (n) => String(n).padStart(2, '0');
    const isoOf = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

    function parseDay(value) {
        if (value instanceof Date) return new Date(value.getFullYear(), value.getMonth(), value.getDate());
        const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ''));
        if (match) return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
        const date = value ? new Date(value) : new Date();
        return new Date(date.getFullYear(), date.getMonth(), date.getDate());
    }

    function mondayOf(value) {
        const date = parseDay(value);
        date.setDate(date.getDate() - (date.getDay() + 6) % 7);
        return isoOf(date);
    }

    function addDays(value, n) {
        const date = parseDay(value);
        date.setDate(date.getDate() + n);
        return isoOf(date);
    }

    const daysBetween = (from, to) => Math.round((parseDay(to) - parseDay(from)) / 86400000);

    // ---- seeded randomness: FNV-1a into mulberry32 ----

    function fnv(text) {
        let hash = 0x811c9dc5;
        for (let i = 0; i < text.length; i += 1) {
            hash ^= text.charCodeAt(i);
            hash = Math.imul(hash, 0x01000193) >>> 0;
        }
        return hash >>> 0;
    }

    function mulberry32(seed) {
        let a = seed >>> 0;
        return function () {
            a = (a + 0x6D2B79F5) >>> 0;
            let x = Math.imul(a ^ (a >>> 15), 1 | a);
            x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
            return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
        };
    }

    // ---- records ----

    function emptyRecord() {
        return { v: 1, meals: Array.from({ length: 7 }, () => [null, null, null, null]), how: Array.from({ length: 7 }, () => ['e', 'e', 'e', 'e']), n: 0, saved: null };
    }

    // A clean copy: seven days of four slots; a 3-meal plan keeps no snack.
    function copyRecord(record, slots) {
        const ok = record && Array.isArray(record.meals) && record.meals.length === 7 && Array.isArray(record.how) && record.how.length === 7;
        const rec = emptyRecord();
        if (ok) {
            rec.n = Number(record.n) || 0;
            rec.saved = record.saved || null;
        }
        for (let d = 0; d < 7; d += 1) {
            for (let s = 0; s < 4; s += 1) {
                let id = ok && Array.isArray(record.meals[d]) ? record.meals[d][s] : null;
                let how = ok && Array.isArray(record.how[d]) ? record.how[d][s] : 'e';
                if (typeof id !== 'string' || !id) id = null;
                if (!HOWS.includes(how)) how = 'e';
                if (slots && !slots.includes(SLOTS[s])) { id = null; how = '-'; }
                else if (slots && how === '-') how = 'e';
                if (id === null && how !== '-') how = 'e';
                rec.meals[d][s] = id;
                rec.how[d][s] = how;
            }
        }
        return rec;
    }

    function rebuildFrom(record, day) {
        const rec = copyRecord(record, null);
        for (let d = Math.max(0, day); d < 7; d += 1) {
            for (let s = 0; s < 4; s += 1) {
                if (rec.how[d][s] === '-') continue;
                rec.meals[d][s] = null;
                rec.how[d][s] = 'e';
            }
        }
        return rec;
    }

    // ---- building a week ----

    function contextOf(ctx) {
        const a = norm(ctx.answers);
        const goal = ctx.targets || {};
        const p = poolFor(a, goal);
        const start = mondayOf(ctx.start || new Date());
        return {
            a,
            goal,
            pool: p,
            slots: p.slots,
            per: p.perSlot,
            start,
            uid: String(ctx.uid || ''),
            todayIndex: daysBetween(start, ctx.today || new Date()),
            createdIndex: ctx.createdOn ? daysBetween(start, ctx.createdOn) : null
        };
    }

    const SI = { breakfast: 0, lunch: 1, dinner: 2, snack: 3 };

    function countIn(record, slots, skipLeftovers) {
        const counts = new Map();
        if (!record || !Array.isArray(record.meals)) return counts;
        record.meals.forEach((row, d) => {
            slots.forEach((slot) => {
                const id = row && row[SI[slot]];
                if (!id) return;
                if (skipLeftovers && slot === 'lunch' && record.how && record.how[d] && record.how[d][1] === 'l') return;
                counts.set(id, (counts.get(id) || 0) + 1);
            });
        });
        return counts;
    }

    function leftoverCount(rec) {
        return rec.how.reduce((n, row) => n + (row[1] === 'l' ? 1 : 0), 0);
    }

    // A recipe's nutrition at the size its slot plans for it.
    function planned(c, slot, id) {
        const info = infos.get(id);
        return at(info.nut, servingsFor(info.nut, c.per[slot], slot));
    }

    // The protein this meal should bring so its day lands a tenth over the
    // target: what the day still needs after the meals already in it, shared
    // out by the calories of the meals still open. null without a target.
    function proteinWant(c, rec, d, slot) {
        const target = Number(c.goal.protein) || 0;
        if (!target) return null;
        let have = 0;
        let open = 0;
        c.slots.forEach((other) => {
            const id = other === slot ? null : rec.meals[d][SI[other]];
            if (id && infos.get(id)) have += planned(c, other, id).p;
            else open += c.per[other] || 0;
        });
        return open ? (target * PROTEIN_AIM - have) * (c.per[slot] || 0) / open : null;
    }

    // How well a recipe brings the protein its meal should: within a tenth of
    // it scores 0, each gram short costs a point and each gram over half a
    // point. Without a target, protein per 100 kcal ranks, the more the better.
    function proteinScore(c, slot, id, want) {
        const info = infos.get(id);
        if (want === null) return info.pd * 3;
        const p = planned(c, slot, id).p;
        const room = Math.max(3, Math.abs(want) * 0.1);
        return -Math.max(0, want - room - p) - 0.5 * Math.max(0, p - want - room);
    }

    // Picks one recipe for one meal. Hard rules: never twice in a day, and no
    // main on two days running (leftovers aside). Both give way only when the
    // pool is too small to keep them, and the second also when nothing else is
    // left (unless opts.lastResort is false): a meal beats an empty slot.
    // opts.keep rules never give way. opts.soft rules come most important first
    // and are dropped from the end until something is left; 'variety' (at most
    // ceil(meals / recipes) a week) sits where the caller puts it. The score:
    // how near the recipe brings the protein the day still needs (proteinScore),
    // a little seeded jitter, penalties for repeats.
    function chooser(c, rec, last, rng) {
        return function choose(d, slot, extra) {
            const list = c.pool[slot];
            if (!list.length) return null;
            const opts = extra || {};
            const mains = MAINS.includes(slot);
            const group = mains ? MAINS : [slot];
            const used = countIn(rec, group, true);
            const lastUsed = countIn(last, group, true);
            const poolSize = mains ? new Set(c.pool.lunch.concat(c.pool.dinner)).size : list.length;
            const need = mains ? 14 - (c.a.leftovers ? LEFTOVER_LIMIT[c.a.time] : 0) : 7;
            const cap = Math.max(1, Math.ceil(need / poolSize));
            const today = new Set(rec.meals[d].filter(Boolean));
            const near = new Set();
            if (mains) {
                [d - 1, d + 1].forEach((n) => {
                    if (n < 0 || n > 6) return;
                    MAINS.forEach((m) => { if (rec.meals[n][SI[m]]) near.add(rec.meals[n][SI[m]]); });
                });
            }
            const other = slot === 'dinner' ? rec.meals[d][1] : slot === 'lunch' ? rec.meals[d][2] : null;
            const otherInfo = other ? infos.get(other) : null;
            const variety = (id) => (used.get(id) || 0) < cap;
            const soft = (opts.soft || ['variety']).filter(Boolean).map((rule) => (rule === 'variety' ? variety : rule));
            // The week's tuna budget is a rule that never gives way.
            const keep = [(id) => tunaOk(c, rec, d, slot, id)].concat((opts.keep || []).filter(Boolean));
            const notToday = (id) => !today.has(id);
            const notNear = (id) => !near.has(id);
            const tries = [];
            for (let k = soft.length; k >= 0; k -= 1) tries.push([notToday, notNear].concat(keep, soft.slice(0, k)));
            // A pool too small for the hard rules: first two days running, then
            // (one recipe only) twice in a day.
            if (mains && (poolSize < 3 || opts.lastResort !== false)) tries.push([notToday].concat(keep));
            if (list.length < 2) tries.push(keep.slice());
            let candidates = [];
            for (const rules of tries) {
                candidates = list.filter((id) => rules.every((rule) => rule(id)));
                if (candidates.length) break;
            }
            if (!candidates.length) return null;
            const want = proteinWant(c, rec, d, slot);
            const scored = candidates.map((id) => {
                const info = infos.get(id);
                let score = proteinScore(c, slot, id, want) + rng() * 4 - 60 * (used.get(id) || 0) - 6 * (lastUsed.get(id) || 0);
                if (otherInfo && otherInfo.main === info.main) score -= 4;
                if (otherInfo && otherInfo.src === info.src) score -= 1;
                return { id, score, active: info.active };
            });
            if (opts.quickest) scored.sort((x, y) => x.active - y.active || y.score - x.score || (x.id < y.id ? -1 : 1));
            else scored.sort((x, y) => y.score - x.score || (x.id < y.id ? -1 : 1));
            return scored[0].id;
        };
    }

    const activeOf = (id) => (id && infos.get(id) ? infos.get(id).active : 0);

    // The weighted tuna grams of one meal at its planned size, and of the week.
    function tunaOf(c, slot, id) {
        const info = id ? infos.get(id) : null;
        if (!info || !info.tuna.length) return 0;
        const servings = servingsFor(info.nut, c.per[slot], slot);
        return info.tuna.reduce((g, line) => g + TUNA[line.food] * (Number(line.g) || 0) * factor(line.scale, servings), 0);
    }

    function tunaWeek(c, rec) {
        let g = 0;
        for (let d = 0; d < 7; d += 1) c.slots.forEach((slot) => { g += tunaOf(c, slot, rec.meals[d][SI[slot]]); });
        return g;
    }

    // Can recipe x take this meal (and tomorrow's leftover lunch of it) and keep
    // the week within the tuna budget? A recipe without tuna always can.
    function tunaOk(c, rec, d, slot, x) {
        if (!tunaOf(c, slot, x)) return true;
        const s = SI[slot];
        const feeds = slot === 'dinner' && d < 6 && rec.how[d + 1][1] === 'l';
        const was = rec.meals[d][s];
        const lunch = feeds ? rec.meals[d + 1][1] : null;
        rec.meals[d][s] = x;
        if (feeds) rec.meals[d + 1][1] = x;
        const ok = tunaWeek(c, rec) <= TUNA_WEEK_G;
        rec.meals[d][s] = was;
        if (feeds) rec.meals[d + 1][1] = lunch;
        return ok;
    }

    // The record checked against the answers, then every open meal filled.
    // opts.only: [[day, slotIndex], ...] fills just those; opts.noLeftovers
    // plans no new leftover lunches.
    function build(c, record, last, opts) {
        const flags = opts || {};
        const rec = copyRecord(record, c.slots);
        const rng = mulberry32(fnv(`${c.uid}|${c.start}|${record ? Number(record.n) || 0 : 0}`));
        const changed = [];
        const newly = new Set();
        const only = flags.only ? new Set(flags.only.map(([d, s]) => `${d}:${s}`)) : null;
        const open = (d, s) => rec.meals[d][s] === null && rec.how[d][s] !== '-' && (!only || only.has(`${d}:${s}`));

        // 1. Every stored meal that no longer fits is replaced, past days too.
        for (let d = 0; d < 7; d += 1) {
            c.slots.forEach((slot) => {
                const s = SI[slot];
                const id = rec.meals[d][s];
                if (!id) return;
                let next = id;
                if (Object.prototype.hasOwnProperty.call(retired, id)) next = retired[id] || null;
                const info = next ? infos.get(next) : null;
                const how = rec.how[d][s];
                let ok = !!info && fitsOk(info, c.a) && (info.meals.includes(slot) || (MAINS.includes(slot) && info.meals.some((m) => MAINS.includes(m))));
                // Time is re-checked from today on, and only for meals Brotein chose.
                if (ok && d >= c.todayIndex && (how === 'e' || how === 's') && !timeOk(info, c.a.time, slot)) ok = false;
                if (ok && next === id) return;
                if (ok) {
                    rec.meals[d][s] = next;
                    changed.push({ day: d, slot, from: id, to: next });
                    return;
                }
                rec.meals[d][s] = null;
                rec.how[d][s] = 'e';
                changed.push({ day: d, slot, from: id, to: null });
            });
        }
        // A leftover lunch is only a leftover of the dinner the night before.
        for (let d = 0; d < 7; d += 1) {
            if (rec.how[d][1] !== 'l') continue;
            if (d === 0 || !rec.meals[d][1] || rec.meals[d][1] !== rec.meals[d - 1][2]) rec.how[d][1] = 'e';
        }

        const choose = chooser(c, rec, last, rng);
        const caps = TIME_CAPS[c.a.time];
        const limit = LEFTOVER_LIMIT[c.a.time];
        const leftoversOn = c.a.leftovers && !flags.noLeftovers;
        // Tomorrow's mains never repeat a leftover either.
        const clearAfter = (d, id) => d >= 6 || ![1, 2].some((s) => rec.meals[d + 1][s] === id);
        const canLeftover = (d) => leftoversOn && d >= 1 && rec.meals[d - 1][2] &&
            infos.get(rec.meals[d - 1][2]).keeps >= 1 && leftoverCount(rec) < limit &&
            !rec.meals[d].includes(rec.meals[d - 1][2]) && clearAfter(d, rec.meals[d - 1][2]) &&
            tunaOk(c, rec, d, 'lunch', rec.meals[d - 1][2]);
        const makeLeftover = (d) => {
            rec.meals[d][1] = rec.meals[d - 1][2];
            rec.how[d][1] = 'l';
            newly.add(`${d}:1`);
        };
        // A small breakfast or snack pool can't spare its recipes: the meals
        // chosen before it (mains, then breakfast) leave them be where they can.
        const thinIds = (slots) => new Set(slots.filter((s) => c.slots.includes(s) && c.pool[s].length <= 7).flatMap((s) => c.pool[s]));
        const later = { lunch: thinIds(['breakfast', 'snack']), dinner: thinIds(['breakfast', 'snack']), breakfast: thinIds(['snack']), snack: new Set() };
        const spare = (slot) => (id) => !later[slot].has(id);
        // The lunches expected to be leftovers (Tuesday, Thursday, Saturday first),
        // so the dinners before them can keep and the others leave room for a lunch.
        const expected = new Set();
        if (leftoversOn) {
            let count = leftoverCount(rec);
            for (const d of LEFTOVER_DAYS) {
                if (count >= limit) break;
                if (rec.how[d + 1][1] === 'l' || open(d + 1, 1)) { expected.add(d + 1); if (rec.how[d + 1][1] !== 'l') count += 1; }
            }
        }
        const lunchTimes = c.pool.lunch.map(activeOf).sort((x, y) => x - y);
        const lunchRoom = lunchTimes.length ? lunchTimes[Math.min(2, lunchTimes.length - 1)] : 0;
        const slowSoFar = () => rec.meals.some((row) => MAINS.some((m) => row[SI[m]] && infos.get(row[SI[m]]).total > 45));

        // 2. Dinners first, leaving room in the day for a fresh lunch.
        for (let d = 0; d < 7; d += 1) {
            if (!c.slots.includes('dinner') || !open(d, 2)) continue;
            let room = null;
            if (caps) {
                const lunch = rec.meals[d][1];
                if (lunch && rec.how[d][1] !== 'l') room = (id) => activeOf(id) + activeOf(lunch) <= caps.day;
                else if (!lunch && !expected.has(d)) room = (id) => activeOf(id) + lunchRoom <= caps.day;
            }
            const keeps = expected.has(d + 1) && open(d + 1, 1) ? (id) => infos.get(id).keeps >= 1 : null;
            // "Show me every meal": the weekend brings one slower dish when none came yet.
            const slow = !caps && d >= 5 && !slowSoFar() ? (id) => infos.get(id).total > 45 : null;
            const id = choose(d, 'dinner', { soft: [room, 'variety', spare('dinner'), keeps, slow] });
            if (id) { rec.meals[d][2] = id; rec.how[d][2] = 'e'; newly.add(`${d}:2`); }
        }

        // 3. Leftovers, planned on purpose: cook once, eat twice.
        if (leftoversOn) {
            for (const d of LEFTOVER_DAYS) {
                if (leftoverCount(rec) >= limit) break;
                const dinner = rec.meals[d][2];
                if (!dinner || infos.get(dinner).keeps < 1) continue;
                const lunch = rec.meals[d + 1][1];
                if (only && !only.has(`${d + 1}:1`)) continue;
                // An existing lunch only gives way to a dinner chosen just now.
                if (lunch !== null && !(rec.how[d + 1][1] === 'e' && newly.has(`${d}:2`))) continue;
                if (lunch === null && rec.how[d + 1][1] === '-') continue;
                if (rec.meals[d + 1].some((id, s) => s !== 1 && id === dinner) || !clearAfter(d + 1, dinner)) continue;
                // A leftover lunch eats the dinner's tuna a second time.
                if (!tunaOk(c, rec, d + 1, 'lunch', dinner)) continue;
                makeLeftover(d + 1);
            }
        }

        // 4. Lunches: the hands-on minutes of lunch and dinner fit the day, or the
        // lunch becomes a leftover, or the quickest one that's left.
        for (let d = 0; d < 7; d += 1) {
            if (!open(d, 1)) continue;
            const dinner = rec.meals[d][2];
            const fit = caps && dinner ? (id) => activeOf(id) + activeOf(dinner) <= caps.day : null;
            let id = choose(d, 'lunch', { keep: [fit], soft: ['variety', spare('lunch')], lastResort: false });
            if (!id && canLeftover(d)) { makeLeftover(d); continue; }
            if (!id) id = choose(d, 'lunch', { quickest: !!fit, soft: ['variety', spare('lunch')], lastResort: false });
            if (!id) id = choose(d, 'lunch', { quickest: !!fit, soft: ['variety', spare('lunch')] });
            if (id) { rec.meals[d][1] = id; rec.how[d][1] = 'e'; newly.add(`${d}:1`); }
        }

        // 5. Breakfasts, then snacks.
        ['breakfast', 'snack'].forEach((slot) => {
            if (!c.slots.includes(slot)) return;
            for (let d = 0; d < 7; d += 1) {
                if (!open(d, SI[slot])) continue;
                const id = choose(d, slot, { soft: ['variety', spare(slot)] });
                if (id) { rec.meals[d][SI[slot]] = id; rec.how[d][SI[slot]] = 'e'; newly.add(`${d}:${SI[slot]}`); }
            }
        });

        if (!only) repair(c, rec, newly);
        changed.forEach((change) => { change.to = rec.meals[change.day][SI[change.slot]]; });
        return { rec, changed, newly };
    }

    // Can recipe x take this meal (now `was`) without breaking a hard rule or
    // making the day's cooking time worse than the day allows?
    function fitsAt(c, rec, d, slot, x, was) {
        const s = SI[slot];
        if (!c.pool[slot].includes(x)) return false;
        if (rec.meals[d].some((id, i) => i !== s && id === x)) return false;
        if (MAINS.includes(slot)) {
            for (const n of [d - 1, d + 1]) {
                if (n < 0 || n > 6) continue;
                if (MAINS.some((m) => rec.meals[n][SI[m]] === x)) return false;
            }
            const caps = TIME_CAPS[c.a.time];
            if (caps) {
                const other = slot === 'lunch' ? rec.meals[d][2] : rec.how[d][1] === 'l' ? null : rec.meals[d][1];
                const now = activeOf(was) + activeOf(other);
                if (activeOf(x) + activeOf(other) > Math.max(caps.day, now)) return false;
            }
        }
        return true;
    }

    // 6. Variety, after the meals are chosen: a recipe that shows up more often
    // than the pool needs gives one of its meals (one Brotein just chose) to a
    // recipe used less, straight or by trading places with another day's meal.
    function repair(c, rec, newly) {
        const groups = [MAINS, ['breakfast'], ['snack']].filter((group) => group.every((slot) => c.slots.includes(slot)));
        groups.forEach((group) => {
            const ids = Array.from(new Set(group.flatMap((slot) => c.pool[slot]))).sort();
            if (ids.length < 3) return;
            const movable = (d, slot) => {
                const s = SI[slot];
                if (rec.how[d][s] !== 'e' || !newly.has(`${d}:${s}`)) return false;
                // A dinner that feeds tomorrow's lunch stays with it.
                return !(slot === 'dinner' && d < 6 && rec.how[d + 1][1] === 'l');
            };
            // A main eaten two days running (the last resort of chooser) moves
            // when another recipe or a trade with another day makes room.
            if (group === MAINS) {
                const stuck = new Set();
                for (let round = 0; round < 14; round += 1) {
                    let spot = null;
                    for (let d = 0; d < 7 && !spot; d += 1) {
                        for (const slot of MAINS) {
                            const id = rec.meals[d][SI[slot]];
                            if (!id || stuck.has(`${d}:${slot}`) || !movable(d, slot)) continue;
                            if ([d - 1, d + 1].some((n) => n >= 0 && n <= 6 && MAINS.some((m) => rec.meals[n][SI[m]] === id))) { spot = [d, slot, id]; break; }
                        }
                    }
                    if (!spot) break;
                    const [d, slot, id] = spot;
                    const s = SI[slot];
                    const used = countIn(rec, MAINS, true);
                    const want = proteinWant(c, rec, d, slot);
                    const choices = ids.filter((x) => x !== id && fitsAt(c, rec, d, slot, x, id) && tunaOk(c, rec, d, slot, x))
                        .sort((x, y) => (used.get(x) || 0) - (used.get(y) || 0) || proteinScore(c, slot, y, want) - proteinScore(c, slot, x, want) || (x < y ? -1 : 1));
                    if (choices.length) { rec.meals[d][s] = choices[0]; continue; }
                    let traded = false;
                    for (let e = 0; e < 7 && !traded; e += 1) {
                        for (const other of MAINS) {
                            const t = SI[other];
                            const z = rec.meals[e][t];
                            if ((e === d && other === slot) || !z || z === id || !movable(e, other)) continue;
                            rec.meals[d][s] = z;
                            rec.meals[e][t] = id;
                            if (fitsAt(c, rec, d, slot, z, id) && fitsAt(c, rec, e, other, id, z)) { traded = true; break; }
                            rec.meals[d][s] = id;
                            rec.meals[e][t] = z;
                        }
                    }
                    // Or a main next to it (or that day's other main) takes another
                    // recipe, which leaves one free to come here.
                    const byUse = ids.slice().sort((x, y) => (used.get(x) || 0) - (used.get(y) || 0) || (x < y ? -1 : 1));
                    for (const n of [d - 1, d, d + 1]) {
                        if (traded || n < 0 || n > 6) continue;
                        for (const other of MAINS) {
                            const t = SI[other];
                            const y = rec.meals[n][t];
                            if ((n === d && other === slot) || !y || !movable(n, other)) continue;
                            for (const w of byUse) {
                                if (w === y || w === id || !fitsAt(c, rec, n, other, w, y) || !tunaOk(c, rec, n, other, w)) continue;
                                rec.meals[n][t] = w;
                                const here = byUse.find((x) => x !== id && fitsAt(c, rec, d, slot, x, id) && tunaOk(c, rec, d, slot, x));
                                if (here) { rec.meals[d][s] = here; traded = true; break; }
                                rec.meals[n][t] = y;
                            }
                            if (traded) break;
                        }
                    }
                    if (!traded) stuck.add(`${d}:${slot}`);
                }
            }
            for (let round = 0; round < 12; round += 1) {
                const used = countIn(rec, group, true);
                const need = group === MAINS ? 14 - leftoverCount(rec) : 7;
                const cap = Math.max(1, Math.ceil(need / ids.length));
                const over = ids.filter((id) => (used.get(id) || 0) > cap);
                if (!over.length) return;
                const unused = ids.filter((id) => (used.get(id) || 0) < cap);
                let moved = false;
                for (const id of over) {
                    const spots = [];
                    for (let d = 6; d >= 0; d -= 1) group.forEach((slot) => { if (rec.meals[d][SI[slot]] === id && movable(d, slot)) spots.push([d, slot]); });
                    for (const [d, slot] of spots) {
                        const s = SI[slot];
                        // The spare recipes that best bring this day's protein first.
                        const want = proteinWant(c, rec, d, slot);
                        const spare = unused.map((x) => ({ x, score: proteinScore(c, slot, x, want) }))
                            .sort((a, b) => b.score - a.score || (a.x < b.x ? -1 : 1)).map((a) => a.x);
                        const straight = spare.find((x) => fitsAt(c, rec, d, slot, x, id) && tunaOk(c, rec, d, slot, x));
                        if (straight) { rec.meals[d][s] = straight; moved = true; break; }
                        // Trade: the spare recipe takes another meal of the group, and
                        // that meal's recipe comes here. It comes in for `id`, so it
                        // must fit the tuna budget in its place.
                        for (const x of spare) {
                            if (!tunaOk(c, rec, d, slot, x)) continue;
                            for (let e = 0; e < 7 && !moved; e += 1) {
                                for (const other of group) {
                                    const t = SI[other];
                                    const z = rec.meals[e][t];
                                    if ((e === d && other === slot) || !z || z === id || !movable(e, other)) continue;
                                    rec.meals[d][s] = z;
                                    rec.meals[e][t] = x;
                                    if (fitsAt(c, rec, d, slot, z, id) && fitsAt(c, rec, e, other, x, z)) { moved = true; break; }
                                    rec.meals[d][s] = id;
                                    rec.meals[e][t] = z;
                                }
                            }
                            if (moved) break;
                        }
                        if (moved) break;
                    }
                    if (moved) break;
                }
                if (!moved) return;
            }
        });
    }

    // ---- days ----

    function mealOf(c, rec, d, slot) {
        const s = SI[slot];
        const id = rec.meals[d][s];
        const how = rec.how[d][s];
        const info = id ? infos.get(id) : null;
        if (!info) {
            return { slot, id: null, recipe: null, servings: 0, kcal: 0, p: 0, c: 0, f: 0, minutes: { active: 0, total: 0 }, how, leftover: null, cook2: false, batch: 0 };
        }
        const servings = servingsFor(info.nut, c.per[slot], slot);
        const meal = { slot, id, recipe: info.recipe, servings, kcal: 0, p: 0, c: 0, f: 0, minutes: { active: info.active, total: info.total }, how, leftover: how === 'l' && d > 0 ? { from: d - 1 } : null, cook2: false, batch: servings };
        return sized(meal, info, servings);
    }

    function sized(meal, info, servings) {
        const value = at(info.nut, servings);
        meal.servings = servings;
        meal.kcal = Math.round(value.kcal);
        meal.p = Math.round(value.p);
        meal.c = Math.round(value.c);
        meal.f = Math.round(value.f);
        return meal;
    }

    function dayTotals(meals) {
        return (meals || []).reduce((sum, meal) => ({
            kcal: sum.kcal + (meal.kcal || 0), p: sum.p + (meal.p || 0), c: sum.c + (meal.c || 0), f: sum.f + (meal.f || 0)
        }), { kcal: 0, p: 0, c: 0, f: 0 });
    }

    // Snack, then breakfast, then dinner, then lunch take the rest of the day's
    // calories, a twentieth of a serving at a time, until the day is within 1.5%.
    function balance(meals, kcal) {
        const exact = () => meals.reduce((sum, meal) => sum + (meal.id ? at(infos.get(meal.id).nut, meal.servings).kcal : 0), 0);
        let total = exact();
        ['snack', 'breakfast', 'dinner', 'lunch'].forEach((slot) => {
            const meal = meals.find((m) => m.slot === slot && m.id);
            if (!meal) return;
            const info = infos.get(meal.id);
            const [low, high] = CLAMP[slot];
            for (let step = 0; step < 60 && Math.abs(total - kcal) > kcal * 0.015; step += 1) {
                // A meal with tuna never grows past the size its weekly budget was checked at.
                if (info.tuna.length && total < kcal) break;
                const next = round05(meal.servings + (total < kcal ? 0.05 : -0.05));
                if (next < low - 1e-9 || next > high + 1e-9) break;
                const moved = total + info.nut.B.kcal * (next - meal.servings);
                if (Math.abs(moved - kcal) >= Math.abs(total - kcal)) break;
                meal.servings = next;
                total = moved;
            }
            sized(meal, info, meal.servings);
        });
    }

    // Portions lean on protein too. A day over its band moves calories from
    // the meal that gains the most protein per extra serving to one that gains
    // at least a gram per 100 kcal less, a twentieth of a serving at a time; a
    // day under its target moves them the other way. Every step must move the
    // protein the right way. Each meal stays within its plate clamp and
    // PROTEIN_SHIFT of its share, the day within 1.5% of its calories (or no
    // further off than it was), and a meal with tuna never grows.
    function split(meals, per, kcal, protein) {
        const plates = meals.filter((meal) => meal.id);
        if (!protein || plates.length < 2) return;
        const nutOf = (meal) => infos.get(meal.id).nut;
        const value = (meal, s) => at(nutOf(meal), s);
        const rich = (meal) => nutOf(meal).B.p / nutOf(meal).B.kcal;
        const allowed = (meal, s) => {
            const [low, high] = CLAMP[meal.slot];
            const k = value(meal, s).kcal;
            return s >= low - 1e-9 && s <= high + 1e-9 && k >= per[meal.slot] * (1 - PROTEIN_SHIFT) && k <= per[meal.slot] * (1 + PROTEIN_SHIFT);
        };
        const grams = () => plates.reduce((sum, meal) => sum + Math.round(value(meal, meal.servings).p), 0);
        let total = plates.reduce((sum, meal) => sum + value(meal, meal.servings).kcal, 0);
        let exact = plates.reduce((sum, meal) => sum + value(meal, meal.servings).p, 0);
        const order = plates.slice().sort((x, y) => rich(y) - rich(x) || SI[x.slot] - SI[y.slot]);
        for (let step = 0; step < 80; step += 1) {
            const p = grams();
            const down = p > protein * PROTEIN_BAND;
            if (!down && p >= protein) break;
            // down: the richest meal gives, the leanest takes; up: the other way.
            const givers = down ? order : order.slice().reverse();
            let moved = false;
            for (const from of givers) {
                const less = round05(from.servings - 0.05);
                if (!allowed(from, less)) continue;
                const freed = value(from, from.servings).kcal - value(from, less).kcal;
                const lost = value(from, from.servings).p - value(from, less).p;
                for (const to of givers.slice().reverse()) {
                    if (to === from || (down ? rich(from) - rich(to) : rich(to) - rich(from)) < 0.01) continue;
                    if (infos.get(to.id).tuna.length) continue;
                    const more = round05(to.servings + 0.05 * Math.max(1, Math.round(freed / (nutOf(to).B.kcal * 0.05))));
                    if (!allowed(to, more)) continue;
                    const next = total - freed + value(to, more).kcal - value(to, to.servings).kcal;
                    if (Math.abs(next - kcal) > Math.max(kcal * 0.015, Math.abs(total - kcal))) continue;
                    const nextP = exact - lost + value(to, more).p - value(to, to.servings).p;
                    if (down ? nextP >= exact : nextP <= exact) continue;
                    from.servings = less;
                    to.servings = more;
                    total = next;
                    exact = nextP;
                    moved = true;
                    break;
                }
                if (moved) break;
            }
            if (!moved) break;
        }
        plates.forEach((meal) => sized(meal, infos.get(meal.id), meal.servings));
    }

    function dayOf(c, rec, d) {
        const meals = c.slots.map((slot) => mealOf(c, rec, d, slot));
        const kcal = Number(c.goal.kcal) || 0;
        const protein = Number(c.goal.protein) || 0;
        if (meals.some((meal) => meal.id)) {
            balance(meals, kcal);
            split(meals, c.per, kcal, protein);
        }
        const totals = dayTotals(meals);
        const lunch = meals.find((m) => m.slot === 'lunch');
        const dinner = meals.find((m) => m.slot === 'dinner');
        const caps = TIME_CAPS[c.a.time];
        const mainMinutes = (lunch && lunch.id && !lunch.leftover ? lunch.minutes.active : 0) + (dinner && dinner.id ? dinner.minutes.active : 0);
        const short = totals.p < protein - 2 ? { p: Math.round(protein - totals.p) } : null;
        return {
            date: addDays(c.start, d),
            index: d,
            meals,
            kcal: totals.kcal,
            p: totals.p,
            c: totals.c,
            f: totals.f,
            target: { kcal, p: protein },
            hit: totals.kcal >= kcal * 0.97 && totals.p >= protein,
            short,
            offKcal: Math.abs(totals.kcal - kcal) > kcal * 0.03,
            overTime: !!caps && mainMinutes > caps.day,
            // Lunch and dinner, as the time answer counts them (breakfasts and snacks stay quick).
            cookMin: mainMinutes,
            before: c.createdIndex !== null && d < c.createdIndex
        };
    }

    // Protein, once the meals are chosen. The day furthest out of its band
    // (under the target, or more than a fifth over it) changes one meal Brotein
    // just chose: for a recipe the week doesn't use yet, or by trading places
    // with that meal on another day, whichever brings the days it touches
    // nearest their band (a gram short counts double), then nearest a tenth
    // over. A day nothing helps is left as it is (a short one gets Close the
    // gap). Meals stored before, the member's own and a dinner that feeds
    // tomorrow's lunch never change for it; variety, time and tuna rules hold.
    function proteinPass(c, rec, newly) {
        const target = Number(c.goal.protein) || 0;
        if (!target) return;
        const high = target * PROTEIN_BAND;
        const aim = target * PROTEIN_AIM;
        const miss = (p) => (p < target ? 2 * (target - p) : p > high ? p - high : 0);
        const days = [0, 1, 2, 3, 4, 5, 6].map((d) => dayOf(c, rec, d));
        const movable = (d, slot) => {
            const s = SI[slot];
            if (!rec.meals[d][s] || rec.how[d][s] !== 'e' || !newly.has(`${d}:${s}`)) return false;
            return !(slot === 'dinner' && d < 6 && rec.how[d + 1][1] === 'l');
        };
        const stuck = new Set();
        for (let round = 0; round < 21; round += 1) {
            const order = days.map((day, d) => ({ d, miss: miss(day.p) })).filter((x) => x.miss > 0 && !stuck.has(x.d))
                .sort((x, y) => y.miss - x.miss || x.d - y.d);
            if (!order.length) return;
            const d = order[0].d;
            const day = days[d];
            const moves = [];
            day.meals.forEach((meal) => {
                const slot = meal.slot;
                const s = SI[slot];
                if (!movable(d, slot)) return;
                const group = MAINS.includes(slot) ? MAINS : [slot];
                const used = countIn(rec, group, true);
                // A recipe the week doesn't use yet.
                c.pool[slot].forEach((x) => {
                    if ((used.get(x) || 0) > 0 || !fitsAt(c, rec, d, slot, x, meal.id) || !tunaOk(c, rec, d, slot, x)) return;
                    const p = day.p - meal.p + planned(c, slot, x).p;
                    moves.push({ cells: [[d, s, x]], gain: miss(day.p) - miss(p), near: Math.abs(p - aim) });
                });
                // Trading places with the same meal on another day.
                for (let e = 0; e < 7; e += 1) {
                    if (e === d) continue;
                    group.forEach((other) => {
                        const t = SI[other];
                        const z = rec.meals[e][t];
                        if (!z || z === meal.id || !movable(e, other)) return;
                        const mealE = days[e].meals.find((m) => m.slot === other);
                        rec.meals[d][s] = z;
                        rec.meals[e][t] = meal.id;
                        const ok = fitsAt(c, rec, d, slot, z, meal.id) && fitsAt(c, rec, e, other, meal.id, z) && tunaWeek(c, rec) <= TUNA_WEEK_G;
                        rec.meals[d][s] = meal.id;
                        rec.meals[e][t] = z;
                        if (!ok) return;
                        const p = day.p - meal.p + planned(c, slot, z).p;
                        const pE = days[e].p - mealE.p + planned(c, other, meal.id).p;
                        moves.push({ cells: [[d, s, z], [e, t, meal.id]], gain: miss(day.p) + miss(days[e].p) - miss(p) - miss(pE), near: Math.abs(p - aim) });
                    });
                }
            });
            // The best few by the estimate, each checked with the day sized for real.
            const ranked = moves.filter((m) => m.gain > 0.5).sort((x, y) => y.gain - x.gain || x.near - y.near);
            let done = false;
            for (const move of ranked.slice(0, 6)) {
                const was = move.cells.map(([dd, ss]) => rec.meals[dd][ss]);
                const before = move.cells.reduce((sum, [dd]) => sum + miss(days[dd].p), 0);
                move.cells.forEach(([dd, ss, id]) => { rec.meals[dd][ss] = id; });
                const after = move.cells.map(([dd]) => dayOf(c, rec, dd));
                if (before - after.reduce((sum, x) => sum + miss(x.p), 0) > 0.5) {
                    move.cells.forEach(([dd], i) => { days[dd] = after[i]; stuck.delete(dd); });
                    done = true;
                    break;
                }
                move.cells.forEach(([dd, ss], i) => { rec.meals[dd][ss] = was[i]; });
            }
            if (!done) stuck.add(d);
        }
    }

    function weekOf(c, rec, changed) {
        const days = [];
        for (let d = 0; d < 7; d += 1) days.push(dayOf(c, rec, d));
        // A dinner that feeds the next lunch is cooked for both in one pot.
        for (let d = 0; d < 6; d += 1) {
            const dinner = days[d].meals.find((m) => m.slot === 'dinner');
            const lunch = days[d + 1].meals.find((m) => m.slot === 'lunch');
            if (dinner && dinner.id && lunch && lunch.leftover && lunch.id === dinner.id) {
                dinner.cook2 = true;
                dinner.batch = round05(dinner.servings + lunch.servings);
            }
        }
        const counted = days.filter((day) => day.meals.some((m) => m.id));
        const average = (key) => (counted.length ? Math.round(counted.reduce((sum, day) => sum + day[key], 0) / counted.length) : 0);
        return {
            start: c.start,
            days,
            avg: { kcal: average('kcal'), p: average('p'), c: average('c'), f: average('f') },
            hitDays: days.filter((day) => day.hit).length,
            notes: c.pool.notes.slice(),
            changed: changed.slice(),
            status: c.pool.status,
            slots: c.slots.slice(),
            perSlot: { ...c.per }
        };
    }

    function week(ctx) {
        const c = contextOf(ctx);
        const { rec, changed, newly } = build(c, ctx.record, ctx.last || null);
        proteinPass(c, rec, newly);
        const before = ctx.record ? JSON.stringify(copyRecord(ctx.record, null)) : null;
        return {
            week: weekOf(c, rec, changed),
            record: rec,
            dirty: before === null || before !== JSON.stringify(rec),
            changed
        };
    }

    function fillRecord(ctx, record) {
        const c = contextOf(ctx);
        const { rec, newly } = build(c, record || null, ctx.last || null);
        proteinPass(c, rec, newly);
        return rec;
    }

    // ---- the picker ----

    function baseOptions(ctx) {
        const c = contextOf(ctx);
        const key = [c.uid, c.start, answersKey(c.a), c.goal.kcal, c.goal.protein].join('#');
        if (bases.has(key)) return bases.get(key);
        // The first options make a week whose days keep their protein band.
        const { rec: plan, newly } = build(c, null, ctx.last || null, { noLeftovers: true });
        proteinPass(c, plan, newly);
        const table = [];
        const seen = {};
        for (let d = 0; d < 7; d += 1) {
            table.push({});
            c.slots.forEach((slot) => {
                const rng = mulberry32(fnv(`${c.uid}|${c.start}|${d}|${slot}`));
                const first = plan.meals[d][SI[slot]];
                const offered = seen[slot] || (seen[slot] = { ids: new Map(), sets: new Map() });
                // Ranked like the chooser ranks them for the rest of that day's plan.
                const want = proteinWant(c, plan, d, slot);
                const ranked = c.pool[slot].filter((id) => id !== first && !plan.meals[d].includes(id)).map((id) => ({
                    id,
                    score: proteinScore(c, slot, id, want) + rng() * 4 - 8 * (offered.ids.get(id) || 0)
                })).sort((x, y) => y.score - x.score || (x.id < y.id ? -1 : 1)).map((x) => x.id);
                const list = first ? [first] : [];
                // The other two differ in main protein where they can.
                while (list.length < 3 && ranked.length) {
                    const mainsTaken = new Set(list.map((id) => infos.get(id).main));
                    let i = ranked.findIndex((id) => !mainsTaken.has(infos.get(id).main));
                    if (i < 0) i = 0;
                    list.push(ranked.splice(i, 1)[0]);
                }
                // The same three never show up more than three times a week for a slot.
                const setKey = list.slice().sort().join('+');
                if (list.length === 3 && (offered.sets.get(setKey) || 0) >= 3 && ranked.length) list[2] = ranked.shift();
                const finalKey = list.slice().sort().join('+');
                offered.sets.set(finalKey, (offered.sets.get(finalKey) || 0) + 1);
                list.forEach((id) => offered.ids.set(id, (offered.ids.get(id) || 0) + 1));
                table[d][slot] = list.concat(ranked.slice(0, 3));
            });
        }
        if (bases.size > 50) bases.clear();
        bases.set(key, table);
        return table;
    }

    function options(ctx, day, slot) {
        const c = contextOf(ctx);
        if (!c.slots.includes(slot) || day < 0 || day > 6) return [];
        const rec = ctx.record ? copyRecord(ctx.record, c.slots) : emptyRecord();
        const base = baseOptions(ctx);
        const elsewhere = new Set(rec.meals[day].filter((id, s) => id && s !== SI[slot]));
        if (MAINS.includes(slot)) {
            [day - 1, day + 1].forEach((n) => {
                if (n < 0 || n > 6) return;
                MAINS.forEach((m) => {
                    const id = rec.meals[n][SI[m]];
                    // Tomorrow's leftover lunch is this very dinner, not a repeat.
                    if (slot === 'dinner' && n === day + 1 && m === 'lunch' && rec.how[n][1] === 'l') return;
                    // Yesterday's dinner is only offered as a leftover.
                    if (id) elsewhere.add(id);
                });
            });
        }
        const ok = (id) => { const info = infos.get(id); return info && fitsOk(info, c.a); };
        const list = base[day][slot].filter((id) => !elsewhere.has(id) && ok(id));
        const result = [];
        if (slot === 'lunch' && c.a.leftovers && day >= 1 && c.slots.includes('dinner')) {
            const dinner = rec.meals[day - 1][2] || base[day - 1].dinner[0];
            const info = dinner ? infos.get(dinner) : null;
            if (info && info.keeps >= 1 && ok(dinner) && !rec.meals[day].some((id, s) => s !== 1 && id === dinner)) {
                result.push({ id: dinner, leftover: true });
            }
        }
        list.forEach((id) => {
            if (result.length < 3 && !result.some((o) => o.id === id)) result.push({ id, leftover: false });
        });
        // What the member already picked here always stays one of the three.
        const current = rec.meals[day][SI[slot]];
        if (current && rec.how[day][SI[slot]] !== 'l' && ok(current) && !result.some((o) => o.id === current)) {
            if (result.length >= 3) result.pop();
            result.push({ id: current, leftover: false });
        }
        return result;
    }

    function pick(record, day, slot, id, leftover) {
        const rec = copyRecord(record || emptyRecord(), null);
        const s = SI[slot];
        if (s === undefined || day < 0 || day > 6) return rec;
        const clearLunchAfter = () => {
            if (slot === 'dinner' && day < 6 && rec.how[day + 1][1] === 'l' && rec.meals[day + 1][1] !== rec.meals[day][2]) {
                rec.meals[day + 1][1] = null;
                rec.how[day + 1][1] = 'e';
            }
        };
        if (!id) {
            rec.meals[day][s] = null;
            rec.how[day][s] = 'e';
            clearLunchAfter();
            return rec;
        }
        rec.meals[day][s] = id;
        rec.how[day][s] = leftover && slot === 'lunch' && day >= 1 ? 'l' : 'p';
        // Eating Monday's dinner on Tuesday settles Monday's dinner too.
        if (rec.how[day][s] === 'l' && rec.meals[day - 1][2] !== id) {
            rec.meals[day - 1][2] = id;
            rec.how[day - 1][2] = 'p';
        }
        clearLunchAfter();
        return rec;
    }

    function surprise(ctx, record) {
        const c = contextOf(ctx);
        const rec = copyRecord(record || emptyRecord(), c.slots);
        rec.n += 1;
        const rng = mulberry32(fnv(`${c.uid}|${c.start}|surprise|${rec.n}`));
        for (let d = 0; d < 7; d += 1) {
            c.slots.forEach((slot) => {
                const s = SI[slot];
                if (rec.meals[d][s] !== null || rec.how[d][s] === '-') return;
                const choices = options({ ...ctx, record: rec }, d, slot).filter((o) => !o.leftover && tunaOk(c, rec, d, slot, o.id));
                if (!choices.length) return;
                rec.meals[d][s] = choices[Math.floor(rng() * choices.length)].id;
                rec.how[d][s] = 's';
            });
        }
        return rec;
    }

    function shuffle(ctx, record) {
        const c = contextOf(ctx);
        const rec = copyRecord(record || emptyRecord(), c.slots);
        rec.n += 1;
        const rng = mulberry32(fnv(`${c.uid}|${c.start}|shuffle|${rec.n}`));
        for (let d = 0; d < 7; d += 1) {
            c.slots.forEach((slot) => {
                const s = SI[slot];
                if (rec.how[d][s] !== 's') return;
                const current = rec.meals[d][s];
                const choices = options({ ...ctx, record: rec }, d, slot).filter((o) => !o.leftover && o.id !== current && tunaOk(c, rec, d, slot, o.id));
                if (!choices.length) return;
                rec.meals[d][s] = choices[Math.floor(rng() * choices.length)].id;
            });
        }
        return rec;
    }

    // ---- swaps ----

    function swaps(weekValue, day, slot, answers) {
        const d = weekValue && weekValue.days && weekValue.days[day];
        if (!d) return [];
        const meal = d.meals.find((m) => m.slot === slot);
        if (!meal) return [];
        const a = norm(answers);
        const p = poolFor(a, { kcal: d.target.kcal, protein: d.target.p });
        const inDay = new Set(d.meals.map((m) => m.id).filter(Boolean));
        const kcal = meal.kcal || (weekValue.perSlot && weekValue.perSlot[slot]) || p.perSlot[slot];
        return p[slot].filter((id) => !inDay.has(id)).map((id) => {
            const info = infos.get(id);
            const servings = servingsFor(info.nut, kcal, slot);
            const value = at(info.nut, servings);
            const pr = Math.round(value.p);
            return {
                id,
                servings,
                kcal: Math.round(value.kcal),
                p: pr,
                c: Math.round(value.c),
                f: Math.round(value.f),
                minutes: { active: info.active, total: info.total },
                dp: pr - (meal.p || 0),
                recipe: info.recipe
            };
        }).sort((x, y) => y.p - x.p || (x.id < y.id ? -1 : 1));
    }

    function applySwap(ctx, record, day, slot, id) {
        const c = contextOf(ctx);
        let rec = copyRecord(record || emptyRecord(), c.slots);
        const s = SI[slot];
        if (s === undefined || !id) return { record: rec, lunchChanged: false };
        rec.meals[day][s] = id;
        rec.how[day][s] = 'w';
        let lunchChanged = false;
        if (slot === 'dinner' && day < 6 && rec.how[day + 1][1] === 'l') {
            rec.meals[day + 1][1] = null;
            rec.how[day + 1][1] = 'e';
            rec = build(c, rec, ctx.last || null, { only: [[day + 1, 1]], noLeftovers: true }).rec;
            lunchChanged = true;
        }
        return { record: rec, lunchChanged };
    }

    function setCook2(ctx, record, day, on) {
        const c = contextOf(ctx);
        const rec = copyRecord(record || emptyRecord(), c.slots);
        if (day < 0 || day >= 6 || !c.slots.includes('lunch')) return rec;
        const dinner = rec.meals[day][2];
        const how = rec.how[day + 1][1];
        if (on) {
            const info = dinner ? infos.get(dinner) : null;
            if (!info || info.keeps < 1 || how === 'p' || how === 'w' || !fitsOk(info, c.a)) return rec;
            rec.meals[day + 1][1] = dinner;
            rec.how[day + 1][1] = 'l';
            return rec;
        }
        if (how !== 'l') return rec;
        rec.meals[day + 1][1] = null;
        rec.how[day + 1][1] = 'e';
        return build(c, rec, ctx.last || null, { only: [[day + 1, 1]], noLeftovers: true }).rec;
    }

    // The single same-calorie swap that does most for a short day; eaten meals
    // (slot keys) are left alone. Null when nothing adds at least 5 g.
    function closeGap(weekValue, day, answers, eaten) {
        const d = weekValue && weekValue.days && weekValue.days[day];
        if (!d || !d.short) return null;
        const gap = d.target.p - d.p;
        const done = new Set(eaten || []);
        const found = [];
        d.meals.forEach((meal) => {
            if (!meal.id || done.has(meal.slot)) return;
            const room = Math.max(15, meal.kcal * 0.03);
            swaps(weekValue, day, meal.slot, answers).forEach((candidate) => {
                if (candidate.dp >= 5 && candidate.kcal - meal.kcal <= room) found.push({ slot: meal.slot, candidate, change: Math.abs(candidate.kcal - meal.kcal) });
            });
        });
        if (!found.length) return null;
        const enough = found.filter((x) => x.candidate.dp >= gap);
        const best = (enough.length ? enough.sort((x, y) => x.change - y.change || y.candidate.dp - x.candidate.dp || (x.candidate.id < y.candidate.id ? -1 : 1))
            : found.sort((x, y) => y.candidate.dp - x.candidate.dp || x.change - y.change || (x.candidate.id < y.candidate.id ? -1 : 1)))[0];
        return { slot: best.slot, candidate: best.candidate, endsAt: d.p + best.candidate.dp };
    }

    // ---- amounts ----

    const GLYPHS = { 0: '', 0.25: '¼', 0.5: '½', 0.75: '¾' };

    function number(value) {
        return new Intl.NumberFormat(language()).format(value);
    }

    // 1¼, ½, 3: whole numbers in the language's digits, quarters as glyphs.
    function quarters(value) {
        const q = Math.round(value * 4) / 4;
        const whole = Math.floor(q);
        const glyph = GLYPHS[Math.round((q - whole) * 100) / 100];
        return (whole ? number(whole) : (glyph ? '' : '0')) + glyph;
    }

    function roundMass(x) {
        if (x < 20) return Math.max(1, Math.round(x));
        if (x < 100) return Math.round(x / 5) * 5;
        if (x < 1000) return Math.round(x / 10) * 10;
        return Math.round(x / 50) * 50;
    }

    const halfUp = (x) => Math.max(1, Math.floor(x + 0.5));
    const WORDS = { clove: ['clove', 'cloves'], slice: ['slice', 'slices'], sprig: ['sprig', 'sprigs'] };

    function amount(line, servings) {
        const food = foods[line.food] || {};
        const unit = line.unit;
        if (unit === 'taste' || line.q === null || line.q === undefined) return { v: '', u: 'To taste', sub: '', taste: true, n: null };
        let x = Number(line.q) * factor(line.scale, servings);
        if (unit === 'kg' || unit === 'l') x *= 1000;
        if (unit === 'g' || unit === 'kg') return { v: number(roundMass(x)), u: 'g', sub: '', taste: false, n: null };
        if (unit === 'ml' || unit === 'l') return { v: number(roundMass(x)), u: 'ml', sub: '', taste: false, n: null };
        if (unit === 'tsp' || unit === 'tbsp') {
            const tsp = unit === 'tbsp' ? x * 3 : x;
            if (Math.round(tsp * 4) / 4 >= 3) return { v: quarters(Math.max(0.25, tsp / 3)), u: 'tbsp', sub: '', taste: false, n: null };
            return { v: quarters(Math.max(0.25, tsp)), u: 'tsp', sub: '', taste: false, n: null };
        }
        if (unit === 'piece') {
            if (food.count) {
                const n = halfUp(x);
                return { v: number(n), u: '', sub: '', taste: false, n };
            }
            const each = food.per && food.per.piece;
            const grams = each ? x * each : (Number(line.g) || 0) * factor(line.scale, servings);
            const n = Math.max(0.5, Math.round(x * 2) / 2);
            return { v: number(roundMass(grams)), u: 'g', sub: fillIn('about {n}', { n: quarters(n) }), taste: false, n };
        }
        if (WORDS[unit]) {
            const n = halfUp(x);
            return { v: number(n), u: WORDS[unit][n > 1 ? 1 : 0], sub: '', taste: false, n };
        }
        if (unit === 'pinch') return { v: number(1), u: 'pinch', sub: '', taste: false, n: 1 };
        return { v: number(roundMass(x)), u: unit || '', sub: '', taste: false, n: null };
    }

    function lines(meal, opts) {
        const r = meal && (meal.recipe || recipe(meal.id));
        if (!r) return [];
        let servings = Number(meal.servings) || 1;
        if (opts && Number(opts.batch) === 2) servings = meal.cook2 && meal.batch ? meal.batch : servings * 2;
        const tx = text(r.id);
        return r.lines.map((line, i) => {
            const value = amount(line, servings);
            const named = food(line.food);
            // "Bay leaf 1", not "Bay leaves 1".
            const single = value.n !== null && value.n <= 1;
            return { food: line.food, name: single ? named.one : named.name, one: named.one, amount: value, note: tx.lines[i] || '', taste: value.taste };
        });
    }

    function portionWords(servings) {
        const q = Math.max(0.25, Math.round(servings * 4) / 4);
        const about = Math.abs(q - servings) > 0.001;
        if (q === 1) return t(about ? 'about one portion of the original' : 'one portion of the original');
        if (q < 1) return fillIn(about ? 'about {n} of an original portion' : '{n} of an original portion', { n: quarters(q) });
        return fillIn(about ? 'about {n} portions of the original' : '{n} portions of the original', { n: quarters(q) });
    }

    // ---- text ----

    function text(id) {
        const lang = language();
        const r = recipe(id);
        const en = texts.en && texts.en.recipes && texts.en.recipes[id];
        const own = lang !== 'en' && texts[lang] && texts[lang].recipes && texts[lang].recipes[id];
        const stepsWanted = r ? (r.steps || []).length : null;
        const linesWanted = r ? (r.lines || []).length : null;
        const fresh = own && (!own.from || !en || !en.from || own.from === en.from) &&
            (stepsWanted === null || (own.steps || []).length === stepsWanted) &&
            (linesWanted === null || (own.lines || []).length === linesWanted);
        const entry = fresh ? own : en;
        if (!entry) return { name: id, summary: '', lines: [], steps: [], changed: '', warn: null, checked: false, fallback: true };
        return {
            name: entry.name || id,
            summary: entry.summary || '',
            lines: entry.lines || [],
            steps: entry.steps || [],
            changed: entry.changed || '',
            warn: entry.warn || null,
            checked: fresh ? own.checked === true : true,
            fallback: lang !== 'en' && !fresh
        };
    }

    function food(key) {
        const lang = language();
        const own = texts[lang] && texts[lang].foods && texts[lang].foods[key];
        const en = texts.en && texts.en.foods && texts.en.foods[key];
        const entry = own || en;
        if (!entry) return { name: key, one: key };
        return { name: entry.name || key, one: entry.one || entry.name || key };
    }

    function steps(meal) {
        const r = typeof meal === 'string' ? recipe(meal) : meal && (meal.recipe || recipe(meal.id));
        if (!r) return [];
        const tx = text(r.id);
        return (r.steps || []).map((step, i) => ({
            text: tx.steps[i] || '',
            min: step.min ?? null,
            max: step.max ?? null,
            timer: !!step.timer,
            uses: step.uses || []
        }));
    }

    // Escaped step text; the one [[time phrase]] becomes a <mark> or plain text.
    function stepHtml(value, opts) {
        const html = escapeHtml(value);
        return html.replace(/\[\[(.+?)\]\]/g, (all, phrase) => (opts && opts.mark ? `<mark>${phrase}</mark>` : phrase));
    }

    // ---- photos, credits, notes ----

    function photo(r, w, h) {
        const p = r && r.photo;
        if (!p || !p.thumb) return '';
        const file = p.thumb.split('/').pop();
        const source = `thumb.wikimedia.org/wikipedia/commons/thumb/${p.thumb}/${p.w || 960}px-${file}`;
        const focus = Array.isArray(p.focus) ? p.focus : [50, 50];
        return `https://wsrv.nl/?url=${encodeURIComponent(source)}&w=${Math.round(w)}&h=${Math.round(h)}&fit=cover&a=focal&fpx=${focus[0] / 100}&fpy=${focus[1] / 100}&output=webp&q=72&v=1`;
    }

    function credit(r) {
        if (!r) return { photo: null, unitools: false, changed: '' };
        const p = r.photo;
        return {
            photo: p && p.thumb ? { by: p.by || '', lic: p.lic || '', licUrl: p.licUrl || '', page: p.page || '' } : null,
            unitools: r.src === 'unitools',
            changed: text(r.id).changed
        };
    }

    // What to look for in the shop for this member's diet (English; pages translate).
    function buyNotes(r, answers) {
        const info = r && infos.get(r.id);
        if (!info) return [];
        const a = norm(answers);
        const buy = new Set(r.buy || []);
        (r.lines || []).forEach((line) => ((foods[line.food] || {}).buy || []).forEach((key) => buy.add(key)));
        const meat = MEAT.some((tag) => info.tags.has(tag));
        const cheese = info.tags.has('cheese');
        const notes = [];
        if (a.diet === 'halal') {
            if (meat || buy.has('halal-meat')) notes.push('Buy halal meat.');
            if (cheese) notes.push('Use cheese made with vegetarian rennet.');
            // Brewed soy sauce holds a little alcohol, and many smoked tofus are marinated in it.
            if (buy.has('halal-soy')) notes.push('Buy soy sauce marked halal.');
            if (buy.has('halal-tofu')) notes.push('Use smoked tofu made without soy sauce.');
        } else if (a.diet === 'kosher') {
            if (meat || buy.has('kosher-meat')) notes.push('Buy kosher meat.');
            if (cheese || buy.has('kosher-cheese')) notes.push('Buy kosher cheese.');
        } else if ((a.diet === 'vegetarian' || a.diet === 'pescatarian') && cheese) {
            notes.push('Use cheese made with vegetarian rennet.');
        }
        // The dairy-free breads and wraps only keep out milk and egg if the label says so.
        const noMilkOrEgg = a.diet === 'vegan' || a.allergies.includes('milk') || a.allergies.includes('eggs');
        if (noMilkOrEgg && (buy.has('vegan-bread') || buy.has('bread-vegan'))) {
            notes.push('Use bread made without milk or egg.');
        }
        // Some yogurts and sour creams are set with gelatin (vegans never get them: milk).
        const noGelatin = ['vegetarian', 'pescatarian', 'halal', 'kosher'].includes(a.diet);
        if (noGelatin && buy.has('no-gelatin')) notes.push('Use yogurt and sour cream made without gelatin.');
        // Whey powder comes from cheese making, and its label rarely says which rennet.
        if (buy.has('whey')) {
            if (a.diet === 'halal') notes.push('Buy whey protein marked halal.');
            else if (a.diet === 'kosher') notes.push('Buy whey protein marked kosher.');
            else if (a.diet === 'vegetarian' || a.diet === 'pescatarian') notes.push('Buy whey protein marked vegetarian.');
        }
        return notes;
    }

    // ---- shopping ----

    function gramsPer(f, unit) {
        if (unit === 'g') return 1;
        if (unit === 'kg') return 1000;
        if (unit === 'ml') return f.ml || 1;
        if (unit === 'l') return 1000 * (f.ml || 1);
        return (f.per && f.per[unit]) || null;
    }

    function shopping(weekValue, opts) {
        const flags = opts || {};
        const all = [0, 1, 2, 3, 4, 5, 6];
        const chosen = [];
        if (weekValue && weekValue.days) (flags.days || all).forEach((d) => chosen.push([weekValue, d]));
        // extra: a second Week (every day of it), or { week, days }.
        const extra = flags.extra && flags.extra.week ? flags.extra.week : flags.extra;
        const extraDays = flags.extra && flags.extra.week && Array.isArray(flags.extra.days) ? flags.extra.days : all;
        if (extra && extra.days) extraDays.forEach((d) => chosen.push([extra, d]));
        const items = new Map();
        const spices = new Map();
        let meals = 0;
        chosen.forEach(([w, d]) => {
            const day = w.days[d];
            if (!day) return;
            day.meals.forEach((meal) => {
                const r = meal.id && (meal.recipe || recipe(meal.id));
                // A leftover lunch was bought with the dinner it came from.
                if (!r || meal.leftover) return;
                meals += meal.cook2 ? 2 : 1;
                const servings = meal.cook2 && meal.batch ? meal.batch : meal.servings;
                r.lines.forEach((line) => {
                    const f = foods[line.food];
                    if (!f || f.list === false || line.unit === 'taste' || line.q === null || line.q === undefined) return;
                    if (f.aisle === 'spices') {
                        spices.set(line.food, food(line.food).name);
                        return;
                    }
                    const qty = Number(line.q) * factor(line.scale, servings);
                    const item = items.get(line.food) || { food: line.food, f, grams: 0, count: 0, piece: false, ml: false, recipes: [] };
                    if (f.count) {
                        const each = (f.per && f.per.piece) || null;
                        item.count += line.unit === 'piece' ? qty : each ? qty * (gramsPer(f, line.unit) || 0) / each : 0;
                    } else {
                        const per = gramsPer(f, line.unit);
                        item.grams += per ? qty * per : (Number(line.g) || 0) * factor(line.scale, servings);
                        if (line.unit === 'piece') item.piece = true;
                        if (line.unit === 'ml' || line.unit === 'l') item.ml = true;
                    }
                    if (!item.recipes.includes(r.id)) item.recipes.push(r.id);
                    items.set(line.food, item);
                });
            });
        });
        const collator = new Intl.Collator(language());
        const aisles = AISLES.map((key) => ({
            key,
            items: Array.from(items.values()).filter((item) => (AISLES.includes(item.f.aisle) ? item.f.aisle : 'pantry') === key).map((item) => {
                const named = food(item.food);
                let value;
                if (item.f.count) {
                    const n = Math.max(1, Math.ceil(item.count - 1e-6));
                    value = { v: number(n), u: '', sub: '', n };
                } else {
                    // Millilitres for what a recipe pours (milk, stock) and for bottles
                    // in the cupboard (oil, soy sauce); yogurt by the spoon stays in grams.
                    const liquid = !!item.f.ml && !item.piece && (item.ml || item.f.aisle === 'pantry');
                    const x = liquid ? item.grams / item.f.ml : item.grams;
                    const rounded = x > 500 ? Math.ceil(x / 50 - 1e-6) * 50 : Math.max(10, Math.ceil(x / 10 - 1e-6) * 10);
                    const each = item.piece && item.f.per && item.f.per.piece;
                    const n = each ? Math.max(0.5, Math.ceil(item.grams / each * 2 - 1e-6) / 2) : null;
                    value = { v: number(rounded), u: liquid ? 'ml' : 'g', sub: n ? fillIn('about {n}', { n: quarters(n) }) : '', n };
                }
                return { food: item.food, name: value.n !== null && value.n <= 1 ? named.one : named.name, amount: value, recipes: item.recipes };
            }).sort((x, y) => collator.compare(x.name, y.name))
        })).filter((aisle) => aisle.items.length);
        return {
            meals,
            items: aisles.reduce((n, aisle) => n + aisle.items.length, 0),
            aisles,
            spices: Array.from(spices.values()).sort(collator.compare)
        };
    }

    window.BroteinFoodEngine = Object.freeze({
        DATA_VERSION,
        ready,
        loadText,
        targets,
        slotsFor,
        fits,
        pool,
        week,
        options,
        pick,
        surprise,
        shuffle,
        fill: fillRecord,
        swaps,
        applySwap,
        setCook2,
        closeGap,
        lines,
        amount,
        portionWords,
        stepHtml,
        steps,
        text,
        food,
        photo,
        credit,
        buyNotes,
        shopping,
        dayTotals,
        mondayOf,
        addDays,
        rebuildFrom,
        recipe,
        labels
    });
})();
