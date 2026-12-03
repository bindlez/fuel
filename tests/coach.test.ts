import { beforeEach, describe, expect, test } from 'bun:test';
import { FOOD_BY_ID, FOODS, type Food } from '../src/data/foods';
import {
  restrictionCoverage,
  SINGLE_INGREDIENT_IDS,
} from '../src/data/foodRestrictions';
import type { Recipe } from '../src/lib/recipes';
import type { Plate } from '../src/lib/store';
import {
  ALLERGEN_IDS,
  type CoachRestrictions,
  type StoredRestrictions,
} from '../src/lib/coach/types';
import {
  candidateAllowed,
  dietCompatibility,
  exclusionReasons,
  resolveFoodRestrictions,
  resolvePlateRestrictions,
  resolveRecipeRestrictions,
  type RestrictionLookup,
} from '../src/lib/coach/restrictions';
import { evaluateCoachSafety } from '../src/lib/coach/safety';
import { buildCandidates, whatFits } from '../src/lib/coach/whatFits';
import { autoTargets, type Profile } from '../src/lib/nutrition';
import {
  addCustomFood,
  addRecipe,
  coachSafety,
  emptyState,
  getState,
  hydrate,
  importState,
  migrate,
  saveCoachSetup,
  setCoachStatus,
  updateProfile,
  updateRecipe,
} from '../src/lib/store';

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

const lookup: RestrictionLookup = {
  food: (id) => FOOD_BY_ID.get(id),
  recipe: () => undefined,
};

function food(id: string): Food {
  const found = FOOD_BY_ID.get(id);
  if (!found) throw new Error(`Missing test food: ${id}`);
  return found;
}

function allFree(): NonNullable<StoredRestrictions['allergens']> {
  return Object.fromEntries(ALLERGEN_IDS.map((id) => [id, 'free'])) as NonNullable<
    StoredRestrictions['allergens']
  >;
}

function recipe(
  overrides: Partial<Recipe> & Pick<Recipe, 'ingredients'>
): Recipe {
  return {
    id: 'recipe-test',
    name: 'Test recipe',
    servings: 1,
    createdAt: 0,
    restrictionTrust: 'complete',
    ...overrides,
  };
}

function plate(items: Plate['items']): Plate {
  return {
    id: 'plate-test',
    name: 'Test plate',
    items,
    createdAt: 0,
    at: 0,
  };
}

function plateItem(id: string | undefined): Plate['items'][number] {
  return {
    name: id ?? 'Quick item',
    foodId: id,
    grams: 100,
    kcal: 100,
    p: 10,
    c: 10,
    f: 2,
    fiber: 1,
  };
}

beforeEach(() => {
  hydrate(emptyState());
});

describe('restriction coverage gate', () => {
  test('every curated single has tags and every composite stays unknown', () => {
    const coverage = restrictionCoverage();
    expect(coverage.total).toBe(448);
    expect(coverage.missingFoods).toEqual([]);
    expect(coverage.untaggedSingles).toEqual([]);
    expect(coverage.taggedComposites).toEqual([]);
    expect(coverage.unknownIds).toEqual([]);
    expect(coverage.singleTagged).toBe(coverage.singleCount);
    expect(coverage.compositeUnknown).toBe(coverage.compositeCount);
    expect(coverage.singleCount + coverage.compositeCount).toBe(coverage.total);
  });

  test('curated singles include the expected whole foods', () => {
    expect(SINGLE_INGREDIENT_IDS).toContain('banana');
    expect(SINGLE_INGREDIENT_IDS).toContain('chicken-breast-raw');
    expect(SINGLE_INGREDIENT_IDS).toContain('salmon-baked');
    expect(SINGLE_INGREDIENT_IDS).toContain('tofu-firm');
    expect(SINGLE_INGREDIENT_IDS).toContain('greek-yogurt-nonfat');
    expect(SINGLE_INGREDIENT_IDS).toContain('olive-oil');
    expect(SINGLE_INGREDIENT_IDS).not.toContain('bread-white');
    expect(SINGLE_INGREDIENT_IDS).not.toContain('chicken-curry');
  });

  test('a newly added food with no curation decision fails the gate', () => {
    const untagged: Food = {
      ...FOODS[0],
      id: 'new-untagged-food',
      name: 'New untagged food',
      cat: 'snacks',
    };
    const coverage = restrictionCoverage([...FOODS, untagged]);
    expect(coverage.total).toBe(449);
    expect(coverage.untaggedSingles).toContain(untagged.id);
    expect(coverage.singleTagged).toBeLessThan(coverage.singleCount);
  });
});

describe('fail-closed food resolution', () => {
  test('a curated plant food is explicitly free and vegan', () => {
    const tags = resolveFoodRestrictions(food('banana'));
    expect(tags.source).toBe('curated');
    expect(tags.complete).toBe(true);
    expect(tags.diet).toBe('vegan');
    for (const allergen of ALLERGEN_IDS) expect(tags.allergens[allergen]).toBe('free');
  });

  test('a composite with no entry is unknown in every field', () => {
    const tags = resolveFoodRestrictions(food('chicken-curry'));
    expect(tags.source).toBe('unknown');
    expect(tags.complete).toBe(false);
    expect(tags.diet).toBe('unknown');
    for (const allergen of ALLERGEN_IDS) expect(tags.allergens[allergen]).toBe('unknown');
  });

  test('diet compatibility is derived from the food class, not one flag', () => {
    expect(dietCompatibility(resolveFoodRestrictions(food('banana')), 'vegan')).toBe('compatible');
    expect(dietCompatibility(resolveFoodRestrictions(food('greek-yogurt-nonfat')), 'vegetarian')).toBe(
      'compatible'
    );
    expect(dietCompatibility(resolveFoodRestrictions(food('greek-yogurt-nonfat')), 'vegan')).toBe(
      'incompatible'
    );
    expect(dietCompatibility(resolveFoodRestrictions(food('salmon-baked')), 'pescatarian')).toBe(
      'compatible'
    );
    expect(dietCompatibility(resolveFoodRestrictions(food('salmon-baked')), 'vegetarian')).toBe(
      'incompatible'
    );
    expect(dietCompatibility(resolveFoodRestrictions(food('chicken-breast-raw')), 'pescatarian')).toBe(
      'incompatible'
    );
    expect(dietCompatibility(resolveFoodRestrictions(food('chicken-curry')), 'vegan')).toBe('unknown');
  });

  test('unknown and may-contain are both excluded for an active allergen', () => {
    const unknownFood: Food = {
      ...food('banana'),
      id: 'custom-unknown',
      restrictions: undefined,
    };
    const mayFood: Food = {
      ...food('banana'),
      id: 'custom-may',
      restrictions: { allergens: { milk: 'may-contain' }, diet: 'vegan' },
    };
    const rules: CoachRestrictions = { diet: 'none', allergens: ['milk'] };
    expect(candidateAllowed(resolveFoodRestrictions(unknownFood), rules)).toBe(false);
    expect(candidateAllowed(resolveFoodRestrictions(mayFood), rules)).toBe(false);
    expect(exclusionReasons(resolveFoodRestrictions(mayFood), rules)).toEqual([
      'Milk may contain',
    ]);
  });

  test('overrides may fill unknown fields or strengthen, never relax', () => {
    const bread = food('bread-white');
    const fullyTagged: StoredRestrictions = { diet: 'vegan', allergens: allFree() };
    const filled = resolveFoodRestrictions(bread, { 'bread-white': fullyTagged });
    expect(filled.complete).toBe(true);
    expect(filled.source).toBe('override');
    expect(candidateAllowed(filled, { diet: 'vegan', allergens: ALLERGEN_IDS })).toBe(true);

    const peanut = resolveFoodRestrictions(food('peanut-butter'), {
      'peanut-butter': { allergens: { peanut: 'free' }, diet: 'vegan' },
    });
    expect(peanut.allergens.peanut).toBe('contains');
    expect(candidateAllowed(peanut, { diet: 'none', allergens: ['peanut'] })).toBe(false);
  });
});

describe('recipe and plate propagation', () => {
  test('new complete recipes derive vegan tags from ingredients', () => {
    const tags = resolveRecipeRestrictions(
      recipe({ ingredients: [{ foodId: 'banana', grams: 100 }] }),
      lookup
    );
    expect(tags.source).toBe('recipe');
    expect(tags.complete).toBe(true);
    expect(tags.diet).toBe('vegan');
    expect(tags.allergens.peanut).toBe('free');
  });

  test('legacy recipes and missing ingredients stay unknown', () => {
    const legacy = resolveRecipeRestrictions(
      recipe({
        restrictionTrust: 'unknown',
        ingredients: [{ foodId: 'banana', grams: 100 }],
      }),
      lookup
    );
    expect(legacy.complete).toBe(false);
    expect(legacy.diet).toBe('unknown');

    const missing = resolveRecipeRestrictions(
      recipe({ ingredients: [{ foodId: 'deleted-food', grams: 100 }] }),
      lookup
    );
    expect(missing.complete).toBe(false);
    expect(missing.source).toBe('recipe');
  });

  test('a recipe inherits every allergen and the strictest diet', () => {
    const tags = resolveRecipeRestrictions(
      recipe({
        ingredients: [
          { foodId: 'peanut-butter', grams: 30 },
          { foodId: 'greek-yogurt-nonfat', grams: 100 },
        ],
      }),
      lookup
    );
    expect(tags.allergens.peanut).toBe('contains');
    expect(tags.allergens.milk).toBe('contains');
    expect(tags.diet).toBe('vegetarian');
    expect(candidateAllowed(tags, { diet: 'vegan', allergens: [] })).toBe(false);
    expect(candidateAllowed(tags, { diet: 'none', allergens: ['peanut'] })).toBe(false);
  });

  test('plates resolve live and fail on quick, missing or legacy items', () => {
    const good = resolvePlateRestrictions(
      plate([plateItem('banana'), plateItem('chicken-breast-raw')]),
      lookup
    );
    expect(good.complete).toBe(true);
    expect(good.diet).toBe('omnivore');

    expect(resolvePlateRestrictions(plate([plateItem(undefined)]), lookup).complete).toBe(false);
    expect(resolvePlateRestrictions(plate([plateItem('deleted-food')]), lookup).complete).toBe(
      false
    );

    const legacyRecipe = recipe({
      id: 'recipe-legacy',
      restrictionTrust: 'unknown',
      ingredients: [{ foodId: 'banana', grams: 100 }],
    });
    const withRecipe = resolvePlateRestrictions(
      plate([plateItem(legacyRecipe.id)]),
      { food: lookup.food, recipe: (id) => (id === legacyRecipe.id ? legacyRecipe : undefined) }
    );
    expect(withRecipe.complete).toBe(false);
  });
});

describe('safety gate', () => {
  const base = {
    profile,
    targets: autoTargets(profile),
    manual: false,
    medicalCaution: false,
  };

  test('a normal profile is allowed', () => {
    const result = evaluateCoachSafety(base);
    expect(result.allowed).toBe(true);
    expect(result.maintainOnly).toBe(false);
  });

  test('under-18 and medical cautions block the coach', () => {
    const young = evaluateCoachSafety({ ...base, profile: { ...profile, age: 16 } });
    expect(young.allowed).toBe(false);
    expect(young.blocks[0].code).toBe('under-18');
    const medical = evaluateCoachSafety({ ...base, medicalCaution: true });
    expect(medical.allowed).toBe(false);
    expect(medical.blocks[0].code).toBe('medical-caution');
  });

  test('underweight loss blocks, underweight maintenance is maintenance-only', () => {
    const underweight = { ...profile, heightCm: 180, weightKg: 50 };
    const lose = evaluateCoachSafety({
      ...base,
      profile: { ...underweight, goal: 'lose' },
      targets: autoTargets({ ...underweight, goal: 'lose' }),
    });
    expect(lose.allowed).toBe(false);
    expect(lose.blocks.some((finding) => finding.code === 'underweight-loss')).toBe(true);

    const maintain = evaluateCoachSafety({
      ...base,
      profile: { ...underweight, goal: 'maintain' },
      targets: autoTargets({ ...underweight, goal: 'maintain' }),
    });
    expect(maintain.allowed).toBe(true);
    expect(maintain.maintainOnly).toBe(true);
  });

  test('a manual target below the sex floor blocks', () => {
    const result = evaluateCoachSafety({
      ...base,
      manual: true,
      targets: { ...autoTargets(profile), kcal: 1_200 },
    });
    expect(result.allowed).toBe(false);
    expect(result.blocks.some((finding) => finding.code === 'manual-target-floor')).toBe(true);
  });

  test('rapid loss is maintenance-only rather than silently promoted', () => {
    const rapid = { ...profile, goal: 'lose' as const, rateKgPerWeek: 1.2 };
    const result = evaluateCoachSafety({ ...base, profile: rapid, targets: autoTargets(rapid) });
    expect(result.allowed).toBe(true);
    expect(result.maintainOnly).toBe(true);
    expect(result.cautions.some((finding) => finding.code === 'rapid-loss')).toBe(true);
  });
});

describe('What fits ranking and unsafe candidates', () => {
  const sources = {
    foods: [food('banana'), food('chicken-breast-raw'), food('peanut-butter'), food('bread-white')],
    recipes: [],
    plates: [],
    lookup,
    overrides: {},
  };

  test('only a fully compatible serving is returned', () => {
    const result = whatFits({
      ...sources,
      restrictions: { diet: 'vegan', allergens: ['peanut'] },
      dailyRemaining: 1_000,
      mealRemaining: 1_000,
    });
    expect(result.candidates.map((candidate) => candidate.sourceId)).toEqual(['banana']);
    expect(result.fitCount).toBe(1);
    expect(result.candidates[0].tags.allergens.peanut).toBe('free');
    expect(result.candidates[0].tags.diet).toBe('vegan');
  });

  test('unknown and may-contain candidates are never returned', () => {
    const unknown: Food = {
      ...food('banana'),
      id: 'custom-unknown',
      restrictions: undefined,
    };
    const may: Food = {
      ...food('banana'),
      id: 'custom-may',
      restrictions: { allergens: { milk: 'may-contain' }, diet: 'vegan' },
    };
    const result = whatFits({
      foods: [unknown, may, food('banana')],
      recipes: [],
      plates: [],
      lookup,
      restrictions: { diet: 'none', allergens: ['milk'] },
      dailyRemaining: 1_000,
      mealRemaining: 1_000,
    });
    expect(result.candidates.map((candidate) => candidate.sourceId)).toEqual(['banana']);
    expect(result.excluded.map((item) => item.key)).toEqual([
      'food:custom-unknown',
      'food:custom-may',
    ]);
  });

  test('one realistic serving must fit both budgets with the 25 kcal tolerance', () => {
    const fits = whatFits({
      foods: [food('banana')],
      recipes: [],
      plates: [],
      lookup,
      restrictions: { diet: 'none', allergens: [] },
      dailyRemaining: 100,
      mealRemaining: 100,
    });
    expect(fits.candidates).toHaveLength(1);

    const doesNotFit = whatFits({
      foods: [food('banana')],
      recipes: [],
      plates: [],
      lookup,
      restrictions: { diet: 'none', allergens: [] },
      dailyRemaining: 50,
      mealRemaining: 500,
    });
    expect(doesNotFit.candidates).toHaveLength(0);
  });

  test('every returned candidate passes every active rule', () => {
    const result = whatFits({
      foods: FOODS,
      recipes: [],
      plates: [],
      lookup,
      restrictions: { diet: 'vegan', allergens: [...ALLERGEN_IDS] },
      dailyRemaining: 10_000,
      mealRemaining: 10_000,
      limit: 6,
    });
    expect(result.fitCount).toBeGreaterThan(0);
    for (const candidate of result.candidates) {
      expect(candidate.tags.diet).toBe('vegan');
      for (const allergen of ALLERGEN_IDS) expect(candidate.tags.allergens[allergen]).toBe('free');
    }
  });

  test('recipe and plate candidates carry their resolved tags into the list', () => {
    const completeRecipe = recipe({
      id: 'recipe-good',
      ingredients: [{ foodId: 'banana', grams: 100 }],
    });
    const goodPlate = plate([plateItem('banana')]);
    const built = buildCandidates({
      foods: [food('banana')],
      recipes: [completeRecipe],
      plates: [goodPlate],
      lookup: {
        food: lookup.food,
        recipe: (id) => (id === completeRecipe.id ? completeRecipe : undefined),
      },
    });
    expect(built.find((candidate) => candidate.kind === 'recipe')?.tags.diet).toBe('vegan');
    expect(built.find((candidate) => candidate.kind === 'plate')?.tags.diet).toBe('vegan');
  });
});

describe('store integration', () => {
  test('old state gains a safe, unset coach', () => {
    const state = migrate({ version: 1, entries: [], settings: { manual: false } });
    expect(state.version).toBe(3);
    expect(state.settings.coach).toEqual({
      status: 'unset',
      restrictions: { diet: 'none', allergens: [] },
      medicalCaution: false,
      overrides: {},
    });
  });

  test('custom food tags survive migration and new recipes are complete', () => {
    const custom = addCustomFood({
      name: 'Tagged food',
      kcal: 100,
      p: 10,
      c: 5,
      f: 2,
      fiber: 1,
      sg: 100,
      restrictions: { diet: 'vegan', allergens: { milk: 'free', peanut: 'free' } },
    });
    expect(custom.restrictions?.diet).toBe('vegan');
    const state = migrate({ version: 2, customFoods: [custom] });
    expect(state.customFoods[0].restrictions?.allergens?.milk).toBe('free');

    const saved = addRecipe({
      name: 'Banana bowl',
      servings: 1,
      ingredients: [{ foodId: 'banana', grams: 100 }],
    });
    expect(saved?.restrictionTrust).toBe('complete');
    const legacy = migrate({
      version: 2,
      recipes: [
        {
          id: 'recipe-old',
          name: 'Old bowl',
          servings: 1,
          ingredients: [{ foodId: 'banana', grams: 100 }],
          createdAt: 0,
        },
      ],
    });
    expect(legacy.recipes[0].restrictionTrust).toBe('unknown');

    const incomplete = migrate({
      version: 2,
      recipes: [
        {
          id: 'recipe-incomplete',
          name: 'Incomplete bowl',
          servings: 1,
          restrictionTrust: 'complete',
          ingredients: [
            { foodId: 'banana', grams: 100 },
            { foodId: 'deleted-food', grams: 50 },
          ],
          createdAt: 0,
        },
      ],
    });
    expect(incomplete.recipes[0].restrictionTrust).toBe('unknown');
  });

  test('setup cannot activate an unsafe profile and can pause an active one', () => {
    updateProfile({ age: 16 });
    const blocked = saveCoachSetup({
      restrictions: { diet: 'vegan', allergens: ['peanut'] },
      medicalCaution: false,
      activate: true,
    });
    expect(blocked.allowed).toBe(false);
    expect(getState().settings.coach.status).toBe('blocked');

    hydrate(emptyState());
    const active = saveCoachSetup({
      restrictions: { diet: 'vegan', allergens: ['peanut'] },
      medicalCaution: false,
      activate: true,
    });
    expect(active.allowed).toBe(true);
    expect(getState().settings.coach.status).toBe('active');
    expect(coachSafety().allowed).toBe(true);

    setCoachStatus('paused');
    expect(getState().settings.coach.status).toBe('paused');
  });

  test('editing a legacy recipe never silently grants restriction trust', () => {
    hydrate(
      migrate({
        version: 2,
        recipes: [
          {
            id: 'recipe-old',
            name: 'Old bowl',
            servings: 1,
            ingredients: [{ foodId: 'banana', grams: 100 }],
            createdAt: 0,
          },
        ],
      })
    );
    const updated = updateRecipe('recipe-old', {
      name: 'Edited bowl',
      servings: 1,
      ingredients: [{ foodId: 'banana', grams: 100 }],
    });
    expect(updated?.restrictionTrust).toBe('unknown');
  });

  test('a portable import leaves this device’s coach settings in place', () => {
    saveCoachSetup({
      restrictions: { diet: 'vegan', allergens: ['peanut'] },
      medicalCaution: false,
      activate: true,
    });
    importState({ version: 2, entries: [] });
    expect(getState().settings.coach.status).toBe('active');
    expect(getState().settings.coach.restrictions).toEqual({
      diet: 'vegan',
      allergens: ['peanut'],
    });
  });

  test('an imported active coach is blocked when the current profile is unsafe', () => {
    const state = migrate({
      settings: {
        profile: { age: 16 },
        coach: {
          status: 'active',
          restrictions: { diet: 'vegan', allergens: [] },
          medicalCaution: false,
          overrides: {},
        },
      },
    });
    expect(state.settings.coach.status).toBe('blocked');
  });

  test('unknown allergen keys and invalid states are dropped', () => {
    const state = migrate({
      settings: {
        coach: {
          status: 'active',
          restrictions: { diet: 'vegan', allergens: ['peanut', 'not-real'] },
          medicalCaution: true,
          overrides: {
            banana: { allergens: { milk: 'free', peanut: 'not-a-state' }, diet: 'vegan' },
            bad: { allergens: { egg: 'contains' }, diet: 'not-a-diet' },
          },
        },
      },
    });
    expect(state.settings.coach.restrictions.allergens).toEqual(['peanut']);
    expect(state.settings.coach.status).toBe('blocked');
    expect(state.settings.coach.overrides.banana.allergens).toEqual({ milk: 'free' });
  });
});
