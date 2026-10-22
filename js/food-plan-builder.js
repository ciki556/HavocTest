function convertWeightToKg(weight, unit) {
    return unit === 'lbs' ? weight / 2.20462 : weight;
}

function calculateFoodPlanTargets(age, weightKg, height, goal, gender, trainingDays) {
    const sexAdjustment = gender === 'female' ? -161 : 5;
    const bmr = (10 * weightKg) + (6.25 * height) - (5 * age) + sexAdjustment;
    const days = Number(trainingDays) || 4;
    const activityMultiplier = days >= 6 ? 1.725 : days >= 4 ? 1.55 : 1.375;
    const maintenance = Math.max(0, bmr * activityMultiplier);

    const goalConfig = {
        loss: { label: 'Weight loss', multiplier: 0.8, proteinMultiplier: 1.8 },
        maintain: { label: 'Maintain', multiplier: 1, proteinMultiplier: 1.6 },
        gain: { label: 'Weight gain', multiplier: 1.1, proteinMultiplier: 2 },
        muscle: { label: 'Muscle gain', multiplier: 1.1, proteinMultiplier: 2 }
    };

    const goalData = goalConfig[goal] || goalConfig.maintain;
    const dailyTarget = Math.round(maintenance * goalData.multiplier);

    return {
        maintenance,
        dailyTarget,
        weeklyTarget: dailyTarget * 7,
        proteinTarget: Math.round(weightKg * goalData.proteinMultiplier),
        goalLabel: goalData.label,
        multiplier: goalData.multiplier,
        activityMultiplier
    };
}

// USDA FoodData Central SR Legacy generic-food values per 100 g.
const FOOD_NUTRIENTS = {
    oats: { name: 'Rolled oats (dry)', calories: 379, protein: 13.2, carbs: 67.7, fat: 6.52 },
    milk: { name: 'Whole milk', calories: 61, protein: 3.15, carbs: 4.8, fat: 3.25 },
    banana: { name: 'Banana', calories: 89, protein: 1.09, carbs: 22.8, fat: 0.33 },
    egg: { name: 'Whole egg', calories: 143, protein: 12.56, carbs: 0.72, fat: 9.51 },
    greekYogurt: { name: 'Plain nonfat Greek yogurt', calories: 59, protein: 10.19, carbs: 3.6, fat: 0.39 },
    wholeWheatBread: { name: 'Whole-grain bread', calories: 252, protein: 12.45, carbs: 43.1, fat: 3.5 },
    avocado: { name: 'Avocado', calories: 160, protein: 2, carbs: 8.5, fat: 14.7 },
    tomato: { name: 'Tomato', calories: 18, protein: 0.88, carbs: 3.89, fat: 0.2 },
    spinach: { name: 'Spinach', calories: 23, protein: 2.86, carbs: 3.63, fat: 0.39 },
    oliveOil: { name: 'Olive oil', calories: 884, protein: 0, carbs: 0, fat: 100 },
    chicken: { name: 'Chicken breast (cooked, skinless)', calories: 165, protein: 31.02, carbs: 0, fat: 3.57 },
    rice: { name: 'White rice (cooked)', calories: 130, protein: 2.69, carbs: 28.17, fat: 0.28 },
    broccoli: { name: 'Broccoli (cooked)', calories: 35, protein: 2.38, carbs: 7.18, fat: 0.41 },
    salmon: { name: 'Atlantic salmon (cooked)', calories: 206, protein: 22.1, carbs: 0, fat: 12.35 },
    potato: { name: 'Potato (baked)', calories: 93, protein: 2.5, carbs: 21.2, fat: 0.13 },
    pasta: { name: 'Whole-wheat pasta (cooked)', calories: 149, protein: 5.8, carbs: 30.9, fat: 1.7 },
    tomatoSauce: { name: 'Tomato pasta sauce', calories: 29, protein: 1.3, carbs: 6.5, fat: 0.2 },
    apple: { name: 'Apple', calories: 52, protein: 0.26, carbs: 13.81, fat: 0.17 },
    almonds: { name: 'Almonds', calories: 579, protein: 21.15, carbs: 21.55, fat: 49.93 },
    peanutButter: { name: 'Peanut butter', calories: 588, protein: 25.09, carbs: 20, fat: 50.39 }
};

function foodItem(food, grams, minGrams = grams, maxGrams = grams) {
    const portionGrams = Math.round(grams / 10) * 10;
    return {
        food,
        grams: portionGrams,
        minGrams: Math.min(portionGrams, Math.round(minGrams / 10) * 10),
        maxGrams: Math.max(portionGrams, Math.round(maxGrams / 10) * 10)
    };
}

const FOOD_RECIPES = {
    breakfast: [
        {
            name: 'Banana, peanut-butter and Greek-yogurt oatmeal',
            ingredients: [
                foodItem('oats', 60, 30, 75),
                foodItem('milk', 200),
                foodItem('banana', 100),
                foodItem('greekYogurt', 100, 75, 150),
                foodItem('peanutButter', 10, 0, 25)
            ]
        },
        {
            name: 'Spinach and tomato eggs with whole-grain toast',
            ingredients: [
                foodItem('egg', 100),
                foodItem('wholeWheatBread', 70, 35, 140),
                foodItem('spinach', 40),
                foodItem('tomato', 100),
                foodItem('oliveOil', 5, 2, 10),
                foodItem('avocado', 30, 0, 120)
            ]
        },
        {
            name: 'Apple, almond and Greek-yogurt oats',
            ingredients: [
                foodItem('greekYogurt', 100),
                foodItem('oats', 40, 20, 90),
                foodItem('apple', 100),
                foodItem('almonds', 10, 5, 45)
            ]
        }
    ],
    lunch: [
        {
            name: 'Chicken, rice, broccoli and avocado bowl',
            ingredients: [
                foodItem('chicken', 250),
                foodItem('rice', 160, 100, 300),
                foodItem('broccoli', 150),
                foodItem('oliveOil', 5, 2, 15),
                foodItem('avocado', 40, 0, 75)
            ]
        },
        {
            name: 'Chicken, baked potato, broccoli and avocado plate',
            ingredients: [
                foodItem('chicken', 250),
                foodItem('potato', 180, 100, 220),
                foodItem('broccoli', 150),
                foodItem('oliveOil', 5, 2, 15),
                foodItem('avocado', 40, 0, 75)
            ]
        }
    ],
    dinner: [
        {
            name: 'Salmon, potatoes, broccoli and avocado',
            ingredients: [
                foodItem('salmon', 150),
                foodItem('potato', 150, 100, 220),
                foodItem('broccoli', 160),
                foodItem('oliveOil', 5, 2, 20),
                foodItem('avocado', 40, 0, 75)
            ]
        },
        {
            name: 'Tomato chicken whole-wheat pasta',
            ingredients: [
                foodItem('chicken', 75),
                foodItem('pasta', 150, 80, 300),
                foodItem('tomatoSauce', 120, 80, 220),
                foodItem('spinach', 50),
                foodItem('oliveOil', 3, 1, 15)
            ]
        }
    ],
    snack: [
        {
            name: 'Apple, almond and Greek-yogurt oats',
            ingredients: [
                foodItem('greekYogurt', 100),
                foodItem('apple', 120, 80, 200),
                foodItem('almonds', 10, 5, 45),
                foodItem('oats', 20, 0, 100)
            ]
        },
        {
            name: 'Banana and Greek-yogurt oats',
            ingredients: [
                foodItem('greekYogurt', 100),
                foodItem('banana', 100, 70, 180),
                foodItem('oats', 20, 0, 100),
                foodItem('almonds', 10, 5, 45)
            ]
        }
    ]
};

const WEEKLY_RECIPE_ROTATION = [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [2, 0, 1, 0],
    [0, 1, 0, 1],
    [1, 0, 1, 0],
    [2, 1, 0, 1],
    [0, 0, 0, 0]
];

const MEAL_CALORIE_SHARES = [0.24, 0.3, 0.29, 0.17];
const MEAL_NAMES = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];
const WEEKLY_CALORIE_FACTORS = [0.96, 0.98, 1.02, 1.04, 0.97, 1.03, 1];

function nutritionForIngredients(ingredients) {
    return ingredients.reduce((total, item) => {
        const food = FOOD_NUTRIENTS[item.food];
        const factor = item.grams / 100;
        total.calories += food.calories * factor;
        total.protein += food.protein * factor;
        total.carbs += food.carbs * factor;
        total.fat += food.fat * factor;
        return total;
    }, { calories: 0, protein: 0, carbs: 0, fat: 0 });
}

function adjustIngredientsToCalories(ingredients, calorieDelta) {
    let remaining = calorieDelta;
    while (Math.abs(remaining) > 0.01) {
        const direction = Math.sign(remaining);
        let bestItem = null;
        let bestAmount = 0;
        let bestRemainder = Math.abs(remaining);

        ingredients.forEach((item) => {
            const food = FOOD_NUTRIENTS[item.food];
            const availableSteps = Math.floor((direction > 0
                ? item.maxGrams - item.grams
                : item.grams - item.minGrams) / 10);
            if (availableSteps < 1) return;

            const caloriesPerGram = food.calories / 100;
            const amount = Math.min(availableSteps,
                Math.max(1, Math.round(Math.abs(remaining) / (caloriesPerGram * 10)))) * 10;
            const remainder = Math.abs(remaining - direction * amount * caloriesPerGram);
            if (remainder < bestRemainder) {
                bestItem = item;
                bestAmount = amount;
                bestRemainder = remainder;
            }
        });

        if (!bestItem) break;
        bestItem.grams += direction * bestAmount;
        remaining -= direction * bestAmount * FOOD_NUTRIENTS[bestItem.food].calories / 100;
    }

    return remaining;
}

function balanceMealsToTargets(meals, mealTargets) {
    meals.forEach((meal, index) => {
        adjustIngredientsToCalories(meal.ingredients,
            mealTargets[index] - nutritionForIngredients(meal.ingredients).calories);
    });
}

function balanceMealsToTarget(meals, targetCalories) {
    const mealTargets = MEAL_CALORIE_SHARES.slice(0, meals.length)
        .map((share) => Math.round(targetCalories * share));
    if (meals.length === MEAL_CALORIE_SHARES.length) {
        mealTargets[mealTargets.length - 1] += targetCalories -
            mealTargets.reduce((sum, calories) => sum + calories, 0);
    }
    balanceMealsToTargets(meals, mealTargets);

    if (meals.length === MEAL_CALORIE_SHARES.length) {
        const remaining = targetCalories - meals.reduce((sum, meal) =>
            sum + nutritionForIngredients(meal.ingredients).calories, 0);
        adjustIngredientsToCalories(meals.flatMap((meal) => meal.ingredients), remaining);
    }
}

function formatFoodGrams(grams) {
    return Math.round(grams / 10) * 10 + ' g';
}

function createRecipeMeals(dayIndex, proteinTarget, goal, chickenServingGrams) {
    const rotation = WEEKLY_RECIPE_ROTATION[dayIndex % WEEKLY_RECIPE_ROTATION.length];
    const mainChickenGrams = chickenServingGrams || Math.min(250,
        Math.round((proteinTarget * 0.6 / FOOD_NUTRIENTS.chicken.protein) * 10) * 10);
    const mealTypes = goal === 'loss'
        ? ['breakfast', 'lunch', 'dinner']
        : ['breakfast', 'lunch', 'dinner', 'snack'];
    const recipeGroups = mealTypes.map((mealType) => FOOD_RECIPES[mealType]);
    const meals = recipeGroups.map((recipes, index) => {
        const recipe = recipes[rotation[index]];
        const chickenGrams = index === 1 ? mainChickenGrams
            : index === 2 && recipe.ingredients.some((item) => item.food === 'chicken')
                ? Math.round(mainChickenGrams / 2)
                : null;
        return {
            name: MEAL_NAMES[index],
            recipeName: recipe.name,
            ingredients: recipe.ingredients.map((item) => ({
                ...item,
                grams: item.food === 'chicken' && chickenGrams !== null ? chickenGrams : item.grams,
                minGrams: item.food === 'chicken' && chickenGrams !== null ? chickenGrams : item.minGrams,
                maxGrams: item.food === 'chicken' && chickenGrams !== null ? chickenGrams : item.maxGrams
            }))
        };
    });
    return meals;
}

function addWeightLossPortions(meals, dayIndex) {
    const rotation = WEEKLY_RECIPE_ROTATION[dayIndex % WEEKLY_RECIPE_ROTATION.length];
    const addGrams = (meal, food, grams) => {
        const ingredient = meal.ingredients.find((item) => item.food === food);
        if (!ingredient) throw new Error(`Missing ${food} ingredient in ${meal.recipeName}`);
        ingredient.grams += grams;
    };

    if (rotation[0] === 0) {
        addGrams(meals[0], 'peanutButter', 10);
        addGrams(meals[0], 'banana', 10);
    } else if (rotation[0] === 1) {
        addGrams(meals[0], 'wholeWheatBread', 20);
        addGrams(meals[0], 'avocado', 10);
    } else {
        addGrams(meals[0], 'almonds', 10);
        addGrams(meals[0], 'apple', 10);
    }

    if (rotation[1] === 0) {
        addGrams(meals[1], 'rice', 50);
    } else {
        addGrams(meals[1], 'avocado', 40);
    }

    if (rotation[2] === 0) {
        addGrams(meals[2], 'avocado', 40);
    } else {
        addGrams(meals[2], 'pasta', 40);
    }
}

function buildMealsForCalories(totalCalories, dayIndex, proteinTarget, goal) {
    let meals = createRecipeMeals(dayIndex, proteinTarget, goal, goal === 'loss' ? 250 : null);
    if (goal === 'loss') {
        const baselineMeals = createRecipeMeals(dayIndex, proteinTarget, 'maintain', 250);
        balanceMealsToTarget(baselineMeals, totalCalories);
        meals = baselineMeals.slice(0, 3).map((meal) => ({
            ...meal,
            ingredients: meal.ingredients.map((ingredient) => ({ ...ingredient }))
        }));
        addWeightLossPortions(meals, dayIndex);
    } else {
        balanceMealsToTarget(meals, totalCalories);
    }

    const exactCalories = meals.map((meal) => nutritionForIngredients(meal.ingredients).calories);
    const calorieRoundingCorrection = Math.round(exactCalories.reduce((sum, calories) => sum + calories, 0)) -
        exactCalories.reduce((sum, calories) => sum + Math.round(calories), 0);

    return meals.map((meal, index) => {
        const nutrients = nutritionForIngredients(meal.ingredients);
        const ingredients = meal.ingredients
            .filter((item) => item.grams > 0.05)
            .map((item) => FOOD_NUTRIENTS[item.food].name + ' ' + formatFoodGrams(item.grams))
            .join(' • ');
        return {
            name: meal.name,
            calories: Math.round(exactCalories[index]) + (index === meals.length - 1 ? calorieRoundingCorrection : 0),
            protein: Math.round(nutrients.protein),
            carbs: Math.round(nutrients.carbs),
            fats: Math.round(nutrients.fat),
            detail: meal.recipeName + ': ' + ingredients
        };
    });
}

function getWeeklyCaloriesBreakdown(plan) {
    const targets = calculateFoodPlanTargets(plan.age, plan.weight, plan.height, plan.goal, plan.gender, plan.days);
    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const dailyTargets = WEEKLY_CALORIE_FACTORS.map((factor) => Math.round(targets.dailyTarget * factor));
    dailyTargets[dailyTargets.length - 1] += targets.weeklyTarget -
        dailyTargets.reduce((sum, dailyTarget) => sum + dailyTarget, 0);

    return days.map((day, index) => {
        const meals = buildMealsForCalories(dailyTargets[index], index, targets.proteinTarget, plan.goal);
        return {
            day,
            calories: meals.reduce((sum, meal) => sum + meal.calories, 0),
            protein: meals.reduce((sum, meal) => sum + meal.protein, 0),
            carbs: meals.reduce((sum, meal) => sum + meal.carbs, 0),
            fats: meals.reduce((sum, meal) => sum + meal.fats, 0),
            meals
        };
    });
}

function getFoodPlanSummary(plan) {
    const targets = calculateFoodPlanTargets(plan.age, plan.weight, plan.height, plan.goal, plan.gender, plan.days);
    const days = getWeeklyCaloriesBreakdown(plan);
    const average = (key) => days.reduce((sum, day) => sum + day[key], 0) / days.length;
    const weeklyTotal = days.reduce((sum, day) => sum + day.calories, 0);
    const weeklyAverage = Math.round(weeklyTotal / days.length);

    return {
        ...targets,
        recommendedDailyTarget: targets.dailyTarget,
        dailyTarget: weeklyAverage,
        weeklyTarget: weeklyTotal,
        days,
        weeklyAverage,
        weeklyTotal,
        averageMacros: {
            protein: Math.round(average('protein')),
            carbs: Math.round(average('carbs')),
            fat: Math.round(average('fats'))
        }
    };
}

function foodPlanToRow(plan, userId) {
    const summary = getFoodPlanSummary(plan);
    return {
        user_id: userId,
        name: plan.name,
        gender: plan.gender,
        weight_kg: Number(plan.weight.toFixed(1)),
        height_cm: plan.height,
        age: plan.age,
        days: plan.days,
        goal: plan.goal,
        maintenance_calories: Math.round(summary.maintenance),
        daily_target_calories: summary.dailyTarget,
        weekly_target_calories: summary.weeklyTotal,
        protein_target_g: summary.proteinTarget
    };
}

function rowToFoodPlan(row) {
    return {
        name: row.name || '',
        gender: row.gender,
        weight: Number(row.weight_kg),
        height: Number(row.height_cm),
        age: Number(row.age),
        days: Number(row.days),
        goal: row.goal,
        maintenance_calories: Number(row.maintenance_calories),
        daily_target_calories: Number(row.daily_target_calories),
        weekly_target_calories: Number(row.weekly_target_calories),
        protein_target_g: Number(row.protein_target_g || 0),
        // The questionnaire and the stored weeks (food-plan-engine.js); null on
        // plans made before them, or before food-plan-migration.sql has run.
        answers: row.answers || null,
        weeks: row.weeks || null
    };
}

function formatCalories(value) {
    return `${new Intl.NumberFormat('en-US').format(value)} kcal`;
}

function createFoodPlanPdf(plan) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 52;
    const width = pageWidth - (margin * 2);
    const summary = getFoodPlanSummary(plan);
    let y = 52;

    function paintPageBackground() {
        doc.setFillColor(8, 8, 8);
        doc.rect(0, 0, pageWidth, pageHeight, 'F');
    }

    paintPageBackground();

    doc.setFillColor(18, 18, 18);
    doc.roundedRect(margin, 28, width, 48, 12, 12, 'F');
    doc.setTextColor(212, 248, 94);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(20);
    doc.text('BROTEIN', margin + 16, 52);
    doc.setTextColor(180, 180, 180);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text('FOOD PLAN', margin + 110, 52);

    y += 24;
    doc.setTextColor(245, 245, 245);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.text(`${plan.name || 'Athlete'} nutrition plan`, margin, y);
    y += 20;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    doc.setTextColor(178, 178, 173);
    doc.text(`${plan.goal ? plan.goal.charAt(0).toUpperCase() + plan.goal.slice(1) : 'Maintain'} goal`, margin, y);

    y += 22;
    doc.setDrawColor(67, 68, 70);
    doc.setFillColor(16, 16, 16);
    doc.roundedRect(margin, y, width, 92, 12, 12, 'FD');
    doc.setTextColor(245, 245, 245);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.text('TARGETS', margin + 16, y + 18);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    doc.text(`Daily target: ${formatCalories(summary.dailyTarget)}`, margin + 16, y + 38);
    doc.text(`Weekly target: ${formatCalories(summary.weeklyTotal)}`, margin + 260, y + 38);
    doc.text(`Maintenance: ${formatCalories(summary.maintenance)}`, margin + 16, y + 56);
    doc.text(`Protein target: ${summary.proteinTarget} g/day`, margin + 260, y + 56);
    doc.text(`Goal: ${summary.goalLabel}`, margin + 16, y + 74);

    y += 116;
    summary.days.forEach((dayPlan) => {
        const mealLines = [
            `${dayPlan.day} — ${formatCalories(dayPlan.calories)}`,
            `Protein: ${dayPlan.protein}g | Carbs: ${dayPlan.carbs}g | Fats: ${dayPlan.fats}g`,
            ...dayPlan.meals.map((meal) => {
                const detail = typeof meal.detail === 'string' ? { main: meal.detail, alt: '' } : meal.detail;
                const altText = detail.alt ? ` | Alt: ${detail.alt}` : '';
                return `- ${meal.name}: ${meal.calories} kcal • ${meal.protein}g protein | ${detail.main}${altText}`;
            })
        ];

        // Measure the real height first: every line can wrap onto several lines.
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        const wrappedLines = mealLines.slice(1).map((line) => doc.splitTextToSize(line, width - 36));
        const bodyHeight = wrappedLines.reduce((total, wrapped) => total + wrapped.length * 11 + 6, 0);
        const blockHeight = 32 + bodyHeight + 10;

        if (y + blockHeight > pageHeight - 40) {
            doc.addPage();
            paintPageBackground();
            y = 52;
        }

        doc.setDrawColor(89, 90, 93);
        doc.setFillColor(16, 16, 16);
        doc.roundedRect(margin, y, width, blockHeight, 8, 8, 'F');
        doc.setTextColor(245, 245, 245);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.text(dayPlan.day.toUpperCase(), margin + 16, y + 18);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(225, 225, 225);
        let lineY = y + 32;
        wrappedLines.forEach((wrapped) => {
            doc.text(wrapped, margin + 18, lineY);
            lineY += wrapped.length * 11 + 6;
        });

        y += blockHeight + 12;
    });

    return doc;
}

// The week of a plan made from the questions (food-plan-engine.js), in the same
// dark style: the targets, every day with its meals and their ingredients, then
// the week's shopping list. Text is in the page's language. jsPDF's standard
// fonts only cover Latin-1, so a few signs are written plainly.
function createFoodWeekPdf({ row, week, lang }) {
    const engine = window.BroteinFoodEngine;
    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);
    const say = (text, values) => Object.keys(values).reduce((out, key) => out.split(`{${key}}`).join(values[key]), t(text));
    // Soft hyphens (in German "Mittagessen", for the narrow week grid) would print as real ones.
    const plain = (text) => String(text ?? '')
        .replace(/\u00ad/g, '')
        .replace(/[   ]/g, ' ')
        .replace(/[−‐-―]/g, '-')
        .replace(/[‘’]/g, '\'').replace(/[“”]/g, '"')
        .replace(/…/g, '...').replace(/œ/g, 'oe').replace(/Œ/g, 'OE')
        .replace(/[^\x00-\xff]/g, '');
    const language = lang || 'en';
    const locale = language === 'en' ? 'en-GB' : language;
    const number = (value) => new Intl.NumberFormat(language).format(value);
    const dateOf = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
    const longDate = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' });
    const weekdayName = (iso) => new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(dateOf(iso));
    const labels = engine.labels;
    const answers = row.answers || {};

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 52;
    const width = pageWidth - (margin * 2);
    let y = 52;

    function paintPageBackground() {
        doc.setFillColor(8, 8, 8);
        doc.rect(0, 0, pageWidth, pageHeight, 'F');
    }

    function newPageIfNeeded(height) {
        if (y + height <= pageHeight - 40) return;
        doc.addPage();
        paintPageBackground();
        y = 52;
    }

    // A rounded block with a bold title and wrapped lines; [text, grey] pairs.
    function block(title, lines) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        const wrapped = lines.filter(([text]) => text).map(([text, grey]) => [doc.splitTextToSize(plain(text), width - 36), grey]);
        const bodyHeight = wrapped.reduce((total, [parts]) => total + parts.length * 11 + 5, 0);
        const blockHeight = 32 + bodyHeight + 8;
        newPageIfNeeded(blockHeight);
        doc.setFillColor(16, 16, 16);
        doc.roundedRect(margin, y, width, blockHeight, 8, 8, 'F');
        doc.setTextColor(245, 245, 245);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.text(plain(title), margin + 16, y + 18);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        let lineY = y + 32;
        wrapped.forEach(([parts, grey]) => {
            if (grey) doc.setTextColor(165, 165, 160);
            else doc.setTextColor(225, 225, 225);
            doc.text(parts, margin + 18, lineY);
            lineY += parts.length * 11 + 5;
        });
        y += blockHeight + 12;
    }

    const amountText = (amount) => `${amount.v}${amount.u ? ' ' + t(amount.u) : ''}${amount.sub ? ` (${amount.sub})` : ''}`;
    // UniTools recipes are marked with * and credited at the end (CC BY-SA 4.0).
    const dishName = (meal) => engine.text(meal.id).name + (meal.recipe && meal.recipe.src === 'unitools' ? ' *' : '');
    // Allergen tags as the answers name them, lower case as the recipe sheet shows them
    // (German keeps its capitals; shellfish and molluscs are one answer).
    const allergenWords = (tags) => [...new Set((tags || []).map((tag) => (tag === 'crustaceans' || tag === 'molluscs' ? 'shellfish' : tag))
        .map((tag) => (tag === 'coconut' ? t('Coconut') : t(labels.allergy[tag] || tag))))]
        .map((word) => (language === 'de' ? word : word.toLocaleLowerCase(language)));

    paintPageBackground();
    doc.setFillColor(18, 18, 18);
    doc.roundedRect(margin, 28, width, 48, 12, 12, 'F');
    doc.setTextColor(212, 248, 94);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(20);
    doc.text('BROTEIN', margin + 16, 52);
    doc.setTextColor(180, 180, 180);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text(plain(t('Food plan')).toUpperCase(), margin + 110, 52);

    const first = dateOf(week.days[0].date);
    const last = dateOf(week.days[6].date);
    const sameMonth = first.getMonth() === last.getMonth();
    const from = new Intl.DateTimeFormat(locale, sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'long' }).format(first);
    const to = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(last);
    y += 44;
    doc.setTextColor(245, 245, 245);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.text(plain(say('{a} to {b}', { a: from, b: to })), margin, y);
    y += 20;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    doc.setTextColor(178, 178, 173);
    doc.text(plain([t(labels.goal[row.goal] || ''), t(labels.diet[answers.diet] || '')].filter(Boolean).join(' · ')), margin, y);
    y += 22;

    const allergies = (answers.allergies || []).map((value) => t(labels.allergy[value] || value));
    const listFormat = typeof Intl.ListFormat === 'function' ? new Intl.ListFormat(language, { type: 'conjunction' }) : null;
    block(t('Your daily targets'), [
        [say('Daily target: {kcal} kcal', { kcal: number(Number(row.daily_target_calories) || week.days[0].target.kcal) })],
        [say('Protein target: {p} g a day', { p: number(Number(row.protein_target_g) || week.days[0].target.p) })],
        [row.maintenance_calories ? say('Maintenance: {kcal} kcal', { kcal: number(Math.round(Number(row.maintenance_calories))) }) : ''],
        [allergies.length ? say('Allergies: {list}', { list: listFormat ? listFormat.format(allergies) : allergies.join(', ') }) : '']
    ]);

    week.days.forEach((day, d) => {
        const lines = [[say('Protein {p} g · carbs {c} g · fat {f} g', { p: number(day.p), c: number(day.c), f: number(day.f) })]];
        day.meals.forEach((meal) => {
            const slot = t(labels.slot[meal.slot]);
            if (!meal.id) {
                lines.push([`${slot}: ${say('No {slot} fits your answers yet.', { slot: t(labels.slotLower[meal.slot]) })}`]);
                return;
            }
            lines.push([say('{slot}: {name}, {kcal} kcal, {p} g protein', { slot, name: dishName(meal), kcal: number(meal.kcal), p: number(meal.p) })]);
            // The recipe's safety note and allergens, as on the recipe sheet.
            const warn = engine.text(meal.id).warn;
            if (warn) lines.push([warn]);
            const contains = allergenWords(meal.recipe && meal.recipe.allergens);
            if (contains.length) lines.push([say('Contains: {allergens}. Check labels if an allergy is severe.', { allergens: listFormat ? listFormat.format(contains) : contains.join(', ') }), true]);
            if (meal.leftover) {
                lines.push([say('Left over from {weekday}', { weekday: weekdayName(week.days[meal.leftover.from].date) }), true]);
                return;
            }
            if (meal.cook2 && d < 6) lines.push([say('Dinner on {weekday} and lunch on {next} in one pot.', { weekday: weekdayName(day.date), next: weekdayName(week.days[d + 1].date) }), true]);
            // Salt, pepper and the like go together at the end: "To taste: Salt, Black pepper".
            const all = engine.lines(meal, { batch: meal.cook2 ? 2 : 1 });
            const measured = all.filter((line) => !line.taste).map((line) => `${line.name} ${amountText(line.amount)}`);
            const taste = all.filter((line) => line.taste).map((line) => line.name);
            lines.push([measured.join(', ') + (taste.length ? `. ${t('To taste')}: ${taste.join(', ')}` : ''), true]);
        });
        block(`${longDate.format(dateOf(day.date))} · ${number(day.kcal)} kcal`, lines);
    });

    const list = engine.shopping(week, { days: [0, 1, 2, 3, 4, 5, 6] });
    const shopLines = list.aisles.map((aisle) => [`${t(labels.aisle[aisle.key] || aisle.key)}: ` +
        aisle.items.map((item) => `${item.name} ${amountText(item.amount)}`).join(', ')]);
    if (list.spices.length) shopLines.push([`${t('Spices to check you have')}: ${list.spices.join(', ')}`, true]);
    block(t('Shopping list'), shopLines);

    const credits = [[t('Plans are for information, not medical advice. Talk to a doctor before you start a new routine.'), true]];
    if (week.days.some((day) => day.meals.some((meal) => meal.recipe && meal.recipe.src === 'unitools'))) {
        credits.push([t('Recipes marked * are adapted from UniTools (theunitools.com/en/data), CC BY-SA 4.0. The rest are by Brotein.'), true]);
    }
    credits.push([t('Calories and macros worked out from USDA FoodData Central.'), true]);
    block('Brotein', credits);

    return doc;
}

function getFoodPlanFilename(plan) {
    return `${(plan.name || 'athlete').replace(/\s+/g, '_').toLowerCase()}_brotein_food_plan.pdf`;
}
