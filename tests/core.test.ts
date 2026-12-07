import { describe, expect, test } from 'bun:test';
import { FOODS } from '../src/data/foods';
import { addDays, daysBetween, fromKey, toKey } from '../src/lib/date';
import { formatPortion, kgToLb, lbToKg } from '../src/lib/format';
import { autoTargets, exerciseBurn, scaleFood, scaleSnapshot, type Profile } from '../src/lib/nutrition';
import { recipeFood, recipeNutrition } from '../src/lib/recipes';
import { searchFoods, buildIndex } from '../src/lib/search';
import { flush } from '../src/lib/db';
import { getState, hydrate, migrate, updateEntry, updateRecipe } from '../src/lib/store';
import { weightTrend } from '../src/lib/trend';

const profile: Profile = {
  sex: 'male',
  age: 30,
  heightCm: 175,
  weightKg: 75,
  activity: 'moderate',
  goal: 'maintain',
  rateKgPerWeek: 0.5,
  units: 'metric',
};

describe('date keys', () => {
  test('round-trip in local time', () => {
    for (const key of ['2026-01-01', '2026-02-28', '2024-02-29', '2026-12-31']) {
      expect(toKey(fromKey(key))).toBe(key);
    }
  });

  test('arithmetic crosses month, year and leap boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(daysBetween('2026-01-01', '2026-03-01')).toBe(59);
  });
});

describe('targets', () => {
  test('macros reconcile with the calorie target', () => {
    const targets = autoTargets(profile);
    const fromMacros = targets.protein * 4 + targets.carbs * 4 + targets.fat * 9;
    expect(Math.abs(fromMacros - targets.kcal)).toBeLessThan(40);
  });

  test('cutting lowers intake and raises protein', () => {
    const maintain = autoTargets(profile);
    const cut = autoTargets({ ...profile, goal: 'lose', rateKgPerWeek: 0.5 });
    expect(cut.kcal).toBeLessThan(maintain.kcal);
    expect(cut.protein).toBeGreaterThanOrEqual(maintain.protein);
  });

  test('never goes below the intake floor', () => {
    const small = autoTargets({
      sex: 'female',
      age: 70,
      heightCm: 150,
      weightKg: 45,
      activity: 'sedentary',
      goal: 'lose',
      rateKgPerWeek: 1,
      units: 'metric',
    });
    expect(small.kcal).toBeGreaterThanOrEqual(1200);
  });

  test('MET burn matches the standard equation', () => {
    expect(exerciseBurn(9.8, 75, 35)).toBe(450);
  });

  test('portion scaling is proportional', () => {
    expect(scaleFood({ kcal: 120, p: 22.5, c: 0, f: 2.6, fiber: 0 }, 150)).toEqual({
      kcal: 180,
      p: 33.8,
      c: 0,
      f: 3.9,
      fiber: 0,
    });
  });
});

describe('units', () => {
  test('portion labels follow the unit system', () => {
    expect(formatPortion(150, 'metric')).toBe('150 g');
    expect(formatPortion(28.349523125, 'imperial')).toBe('1.0 oz');
  });

  test('kg and lb round-trip', () => {
    expect(lbToKg(kgToLb(75))).toBeCloseTo(75, 6);
  });
});

describe('weight trend', () => {
  const today = '2026-12-01';

  test('two weigh-ins produce a net change and a weekly rate', () => {
    const trend = weightTrend(
      [
        { date: '2026-11-24', kg: 75 },
        { date: today, kg: 74.5 },
      ],
      7,
      today
    );
    expect(trend.spanDays).toBe(7);
    expect(trend.change).toBeCloseTo(-0.5);
    expect(trend.perWeek).toBeCloseTo(-0.5);
  });

  test('one weigh-in is not a trend', () => {
    const trend = weightTrend([{ date: today, kg: 75 }], 7, today);
    expect(trend.change).toBeNull();
    expect(trend.perWeek).toBeNull();
  });

  test('duplicate dates keep the latest reading only', () => {
    const trend = weightTrend(
      [
        { date: '2026-11-30', kg: 75 },
        { date: '2026-11-30', kg: 76 },
        { date: today, kg: 74.9 },
      ],
      7,
      today
    );
    expect(trend.points.length).toBe(2);
    expect(trend.points[0].kg).toBe(76);
  });
});

describe('recipes', () => {
  const lookup = (id: string) => FOODS.find((food) => food.id === id);
  const recipe = {
    id: 'recipe-bowl',
    name: 'Chicken rice bowl',
    servings: 2,
    ingredients: [
      { foodId: 'chicken-breast-raw', grams: 200 },
      { foodId: 'white-rice-cooked', grams: 300 },
    ],
    createdAt: 0,
  };

  test('nutrition is derived from the ingredients', () => {
    const nutrition = recipeNutrition(recipe, lookup);
    expect(nutrition).not.toBeNull();
    expect(nutrition!.grams).toBe(500);
    expect(nutrition!.total.kcal).toBeCloseTo(630, 5);
    expect(nutrition!.per100.kcal).toBeCloseTo(126, 5);
    const food = recipeFood(recipe, lookup);
    expect(food).not.toBeNull();
    expect(scaleFood(food!, food!.sg).kcal).toBe(315);
    // The Plan picker labels this "1 serving"; its protein must be the serving,
    // not the per-100 g value stored on the recipe's synthetic Food.
    expect(scaleFood(food!, food!.sg).p).toBeCloseTo(26.6, 5);
  });

  test('per-serving grams become the default portion', () => {
    const food = recipeFood(recipe, lookup);
    expect(food?.sg).toBe(250);
    expect(food?.sl).toBe('1 serving');
    expect(food?.cat).toBe('recipes');
  });

  test('a missing ingredient fails closed and an empty recipe is not loggable', () => {
    const withMissing = recipeNutrition(
      { ...recipe, ingredients: [...recipe.ingredients, { foodId: 'gone', grams: 100 }] },
      lookup
    );
    expect(withMissing).toBeNull();
    expect(
      recipeFood(
        { ...recipe, ingredients: [...recipe.ingredients, { foodId: 'gone', grams: 100 }] },
        lookup
      )
    ).toBeNull();
    expect(recipeNutrition({ ...recipe, ingredients: [] }, lookup)).toBeNull();
    expect(
      recipeFood({ ...recipe, ingredients: [{ foodId: 'gone', grams: 100 }] }, lookup)
    ).toBeNull();
  });

  test('a single-serving recipe is one batch', () => {
    expect(recipeFood({ ...recipe, servings: 1 }, lookup)?.sl).toBe('1 batch');
  });
});

describe('logged entry portions', () => {
  const snapshot = { kcal: 293, p: 10.4, c: 40.2, f: 6.1, fiber: 4.2 };

  test('a new portion scales the entry snapshot', () => {
    expect(scaleSnapshot(snapshot, 180, 90)).toEqual({
      kcal: 147,
      p: 5.2,
      c: 20.1,
      f: 3.1,
      fiber: 2.1,
    });
    expect(scaleSnapshot(snapshot, 180, 360)).toEqual({
      kcal: 586,
      p: 20.8,
      c: 80.4,
      f: 12.2,
      fiber: 8.4,
    });
  });

  test('the same or an invalid portion keeps the snapshot exactly', () => {
    expect(scaleSnapshot(snapshot, 180, 180)).toEqual(snapshot);
    expect(scaleSnapshot(snapshot, 0, 90)).toEqual(snapshot);
  });
});

describe('import safety', () => {
  test('rejects malformed entries and clamps a hostile profile', () => {
    const state = migrate({
      version: 1,
      entries: [
        { id: 'a', date: '2026-12-01', meal: 'lunch', name: 'Test', kcal: 500, p: 20, c: 40, f: 10, fiber: 2, at: 1 },
        { id: 'b', date: 'not-a-date', meal: 'lunch', name: 'Bad date', kcal: 100 },
        { id: 'c', date: '2026-12-01', meal: 'brunch', name: 'Bad meal', kcal: 100 },
        { id: 'd', date: '2026-12-01', meal: 'lunch', name: '', kcal: 100 },
      ],
      weights: [
        { date: '2026-12-01', kg: 70 },
        { date: '2026-12-01', kg: 71 },
        { date: 'nope', kg: 70 },
      ],
      settings: { profile: { age: 999, sex: 'x', units: 'stones', goal: 'recomp' } },
      onboarded: true,
    });

    expect(state.entries.length).toBe(1);
    expect(state.entries[0].name).toBe('Test');
    expect(state.weights.length).toBe(1);
    expect(state.weights[0].kg).toBe(71);
    expect(state.settings.profile.age).toBe(100);
    expect(state.settings.profile.sex).toBe('male');
    expect(state.settings.profile.units).toBe('metric');
    expect(state.settings.profile.goal).toBe('maintain');
    expect(state.settings.profile.rateKgPerWeek).toBeGreaterThanOrEqual(0.1);
  });

  test('an empty or non-object import never throws', () => {
    expect(migrate(null).entries).toEqual([]);
    expect(migrate('nonsense').entries).toEqual([]);
    expect(migrate({ entries: 'nope' }).entries).toEqual([]);
    expect(migrate({}).recipes).toEqual([]);
  });

  test('recipes survive import with duplicates merged and unresolved ingredients kept', () => {
    const state = migrate({
      recipes: [
        {
          id: 'r1',
          name: '  Bowl  ',
          servings: 0,
          ingredients: [
            { foodId: 'banana', grams: 100 },
            { foodId: 'banana', grams: 50 },
            { foodId: 'missing', grams: 0 },
          ],
          createdAt: 5,
        },
        { id: 'bad', name: '   ', servings: 2, ingredients: [] },
        {
          id: 'r2',
          name: 'Empty',
          servings: 2,
          ingredients: [{ foodId: 'missing', grams: 100 }],
        },
      ],
    });
    expect(state.recipes.length).toBe(2);
    expect(state.recipes[0].id).toBe('recipe-r1');
    expect(state.recipes[0].name).toBe('Bowl');
    expect(state.recipes[0].servings).toBe(1);
    expect(state.recipes[0].ingredients).toEqual([{ foodId: 'banana', grams: 150 }]);
    const unresolved = state.recipes.find((recipe) => recipe.id === 'recipe-r2');
    expect(unresolved?.ingredients).toEqual([{ foodId: 'missing', grams: 100 }]);
    expect(unresolved?.restrictionTrust).toBe('unknown');
  });
});

describe('food search', () => {
  const index = buildIndex(FOODS);

  test('exact names rank first', () => {
    expect(searchFoods(index, 'banana')[0]?.id).toBe('banana');
    expect(searchFoods(index, 'chicken breast')[0]?.id).toBe('chicken-breast-raw');
    expect(searchFoods(index, 'greek yogurt nonfat')[0]?.id).toBe('greek-yogurt-nonfat');
  });

  test('no match returns nothing rather than noise', () => {
    expect(searchFoods(index, 'zzzzqqq').length).toBe(0);
    expect(searchFoods(index, '').length).toBe(0);
  });

  test('result limit is respected', () => {
    expect(searchFoods(index, 'a', new Map(), 5).length).toBeLessThanOrEqual(5);
  });

  test('a mid-word fuzzy query falls back to a full scan', () => {
    expect(searchFoods(index, 'hknbr').some((food) => food.id === 'chicken-breast-raw')).toBe(true);
  });

  test('a thin bucket is widened so mid-word matches survive', () => {
    const ananas = { ...FOODS[0], id: 'ananas', name: 'Ananas' };
    const withAnanas = buildIndex([...FOODS, ananas]);
    const ids = searchFoods(withAnanas, 'ana').map((food) => food.id);
    expect(ids).toContain('ananas');
    expect(ids).toContain('banana');
  });

  test('recipes are searchable alongside foods', () => {
    const recipe = recipeFood(
      {
        id: 'recipe-bowl',
        name: 'Chicken rice bowl',
        servings: 2,
        ingredients: [
          { foodId: 'chicken-breast-raw', grams: 200 },
          { foodId: 'white-rice-cooked', grams: 300 },
        ],
        createdAt: 0,
      },
      (id) => FOODS.find((food) => food.id === id)
    );
    expect(recipe).not.toBeNull();
    const withRecipe = buildIndex([...FOODS, recipe!]);
    expect(searchFoods(withRecipe, 'chicken rice')[0]?.id).toBe('recipe-bowl');
  });
});

describe('logged entry snapshots', () => {
  // The seeded recipe is banana (89 kcal / 100 g, two servings), so its 50 g
  // serving is exactly this logged snapshot — carbs and fibre included.
  const entry = {
    id: 'snap-entry',
    date: '2026-12-01',
    meal: 'lunch',
    name: 'Old recipe bowl',
    foodId: 'recipe-snap',
    grams: 50,
    kcal: 45,
    p: 0.6,
    c: 11.4,
    f: 0.2,
    fiber: 1.3,
    at: 1,
  };

  /** Log the entry against one recipe, then change that recipe in place. */
  function seedAndChangeRecipe(): void {
    hydrate({
      version: 1,
      entries: [entry],
      recipes: [
        {
          id: 'recipe-snap',
          name: 'Old bowl',
          servings: 2,
          ingredients: [{ foodId: 'banana', grams: 100 }],
          createdAt: 0,
        },
      ],
    });
    const changed = updateRecipe('recipe-snap', {
      name: 'New bowl',
      servings: 2,
      ingredients: [{ foodId: 'chicken-breast-raw', grams: 100 }],
    });
    expect(changed).not.toBeNull();
    // Prove the premise: the stored recipe really is the new one now.
    const stored = getState().recipes.find((item) => item.id === 'recipe-snap')!;
    expect(stored.name).toBe('New bowl');
    expect(stored.ingredients).toEqual([{ foodId: 'chicken-breast-raw', grams: 100 }]);
  }

  test('an unchanged save never re-prices the entry after its recipe changes', () => {
    seedAndChangeRecipe();

    updateEntry('snap-entry', { meal: 'lunch' });
    let saved = getState().entries.find((item) => item.id === 'snap-entry')!;
    expect(saved.kcal).toBe(45);
    expect(saved.grams).toBe(50);

    // The UI also sends the logged portion when it has not actually changed.
    updateEntry('snap-entry', { meal: 'lunch', grams: 50 });
    saved = getState().entries.find((item) => item.id === 'snap-entry')!;
    expect(saved.kcal).toBe(45);
    expect(saved.p).toBe(0.6);
    expect(saved.c).toBe(11.4);
    expect(saved.f).toBe(0.2);
    expect(saved.fiber).toBe(1.3);
    expect(saved.grams).toBe(50);
    flush();
  });

  test('a changed portion scales the entry’s own numbers, not the new recipe', () => {
    seedAndChangeRecipe();

    updateEntry('snap-entry', { grams: 100 });
    const saved = getState().entries.find((item) => item.id === 'snap-entry')!;
    expect(saved.grams).toBe(100);
    // 2 × the entry's 45 kcal — never the recipe's current chicken values.
    expect(saved.kcal).toBe(90);
    expect(saved.p).toBe(1.2);
    expect(saved.c).toBe(22.8);
    expect(saved.f).toBe(0.4);
    expect(saved.fiber).toBe(2.6);
    flush();
  });
});
