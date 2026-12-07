import { beforeEach, describe, expect, test } from 'bun:test';
import { FOOD_BY_ID } from '../src/data/foods';
import {
  ALLERGEN_IDS,
  type CoachRestrictions,
  type StoredRestrictions,
} from '../src/lib/coach/types';
import { recipeRebuildReport } from '../src/lib/coach/rebuild';
import {
  weeklyReview,
  WEEKLY_CHANGE_TITLE,
  type ReviewEntry,
} from '../src/lib/coach/weeklyReview';
import { resolveRecipeRestrictions, type RestrictionLookup } from '../src/lib/coach/restrictions';
import type { Recipe } from '../src/lib/recipes';
import { whatFits } from '../src/lib/coach/whatFits';
import { summarizeBlocked } from '../src/lib/coach/blockedSummary';
import { addDays, weekStartKey } from '../src/lib/date';
import type { Targets } from '../src/lib/nutrition';
import {
  addRecipe,
  clearCoachReview,
  coachWeeklyReview,
  emptyState,
  getState,
  hydrate,
  mergeState,
  migrate,
  rebuildRecipeRestrictions,
  recipeCoachStatus,
  recipeRebuildReportFor,
  recordCoachReview,
  setCoachOverride,
  setManualTargets,
  targets,
  updateEntry,
  updateRecipe,
} from '../src/lib/store';

const TARGETS: Targets = {
  kcal: 2_000,
  protein: 140,
  carbs: 220,
  fat: 60,
  fiber: 30,
};

const TODAY = '2026-03-11'; // Wednesday; the reviewed week is 2–8 March.
const WEEK_START = '2026-03-02';
const WEEK_END = '2026-03-08';

function day(index: number): string {
  return addDays(WEEK_START, index);
}

function entry(
  date: string,
  meal: ReviewEntry['meal'],
  kcal: number,
  p: number,
  fiber: number
): ReviewEntry {
  return { date, meal, kcal, p, fiber };
}

function allFree(): NonNullable<StoredRestrictions['allergens']> {
  return Object.fromEntries(ALLERGEN_IDS.map((id) => [id, 'free'])) as NonNullable<
    StoredRestrictions['allergens']
  >;
}

function reviewWith(
  entries: ReviewEntry[],
  targetsValue: Targets = TARGETS,
  mealSplit?: number[]
) {
  return weeklyReview({ today: TODAY, entries, targets: targetsValue, mealSplit });
}

function recipe(
  overrides: Partial<Recipe> & Pick<Recipe, 'ingredients'>
): Recipe {
  return {
    id: 'recipe-legacy',
    name: 'Legacy bowl',
    servings: 1,
    createdAt: 0,
    restrictionTrust: 'unknown',
    ...overrides,
  };
}

const lookup: RestrictionLookup = {
  food: (id) => FOOD_BY_ID.get(id),
  recipe: () => undefined,
};

function storeEntry(
  id: string,
  date: string,
  kcal: number,
  p: number,
  fiber: number,
  meal: string = 'lunch'
) {
  return {
    id,
    date,
    meal: meal as 'lunch',
    name: 'Test entry',
    kcal,
    p,
    c: 100,
    f: 20,
    fiber,
    at: 1,
  };
}

function hydrateReviewWeek() {
  hydrate(
    migrate({
      version: 3,
      entries: [0, 1, 2, 3, 4].map((index) =>
        storeEntry(`entry-${index}`, day(index), 2_000, 140, 30)
      ),
      settings: {
        manual: true,
        manualTargets: TARGETS,
        coach: {
          status: 'active',
          restrictions: { diet: 'none', allergens: [] },
          medicalCaution: false,
          overrides: {},
        },
      },
    })
  );
}

beforeEach(() => {
  hydrate(emptyState());
});

describe('weekStartKey', () => {
  test('uses Monday as the start of the week', () => {
    expect(weekStartKey('2026-03-09')).toBe('2026-03-09');
    expect(weekStartKey('2026-03-11')).toBe('2026-03-09');
    expect(weekStartKey('2026-03-08')).toBe('2026-03-02');
    expect(weekStartKey('2026-01-01')).toBe('2025-12-29');
  });
});

describe('weekly one-change review', () => {
  test('reviews the last completed Monday–Sunday week, not today', () => {
    const result = reviewWith([
      entry('2026-03-01', 'lunch', 2_000, 140, 30),
      entry(WEEK_START, 'lunch', 2_000, 140, 30),
      entry(WEEK_END, 'dinner', 2_000, 140, 30),
      entry('2026-03-09', 'lunch', 2_000, 140, 30),
      entry(TODAY, 'lunch', 2_000, 140, 30),
    ]);
    expect(result.week).toBe(WEEK_START);
    expect(result.weekEnd).toBe(WEEK_END);
    expect(result.signals.loggedDays).toBe(2);
  });

  test('a sparse week asks for one more logged meal, never a diet change', () => {
    const result = reviewWith([
      entry(day(0), 'breakfast', 1_200, 60, 10),
      entry(day(3), 'dinner', 1_500, 80, 12),
    ]);
    expect(result.change.code).toBe('log-more');
    expect(result.change.title).toBe(WEEKLY_CHANGE_TITLE['log-more']);
    expect(result.change.detail).toContain('log it');
    expect(result.change.evidence).toContain('2 of 7 days');
  });

  test('weekend drift is the single change when it is the largest signal', () => {
    const entries = [0, 1, 2, 3, 4].map((index) =>
      entry(day(index), 'lunch', 1_000, 100, 30)
    );
    entries.push(entry(day(5), 'dinner', 2_000, 100, 30));
    entries.push(entry(day(6), 'dinner', 2_000, 100, 30));
    const result = reviewWith(entries);
    expect(result.change.code).toBe('weekend');
    expect(result.signals.weekendDrift).toBe(1_000);
    expect(result.change.evidence).toContain('Weekends averaged 2000 kcal');
  });

  test('low protein is chosen before low fibre', () => {
    const entries = [0, 1, 2, 3, 4].map((index) =>
      entry(day(index), 'dinner', 2_000, 50, 5)
    );
    const result = reviewWith(entries);
    expect(result.change.code).toBe('protein');
    expect(result.signals.avgProtein).toBe(50);
    expect(result.change.evidence).toContain('against a 140 g target');
  });

  test('low fibre is the one change when protein is on target', () => {
    const entries = [0, 1, 2, 3, 4].map((index) =>
      entry(day(index), 'dinner', 2_000, 140, 5)
    );
    const result = reviewWith(entries);
    expect(result.change.code).toBe('fibre');
    expect(result.change.detail).toContain('dinner');
  });

  test('a snack-heavy week suggests moving one snack, not cutting calories', () => {
    const entries = [0, 1, 2, 3, 4].flatMap((index) => [
      entry(day(index), 'lunch', 1_000, 140, 30),
      entry(day(index), 'snack', 1_000, 0, 0),
    ]);
    const result = reviewWith(entries);
    expect(result.change.code).toBe('snack-share');
    expect(result.signals.snackShare).toBe(0.5);
    expect(result.change.detail).toContain('Keep the amount the same');
  });

  test('poor adherence is one concrete change, never a no-change week', () => {
    const entries = [0, 1, 2, 3, 4].map((index) =>
      entry(day(index), 'dinner', 3_000, 140, 30)
    );
    const result = reviewWith(entries, TARGETS, [25, 30, 35, 10]);
    expect(result.change.code).toBe('adherence');
    expect(result.signals.adherenceDays).toBe(0);
    expect(result.signals.worstMeal).toBe('dinner');
    expect(result.change.detail).toContain('Dinner');
    expect(result.change.evidence).toContain('0 of 5 logged days');
    expect(result.change.evidence).toContain('average was 3000 kcal');
    expect(result.change.evidence).toContain('Dinner averaged 3000 kcal against a 700 kcal share');
  });

  test('the review keeps the base-target semantics used by Insights', () => {
    hydrate(
      migrate({
        version: 3,
        entries: [0, 1, 2, 3, 4].map((index) =>
          storeEntry(`entry-${index}`, day(index), 2_300, 140, 30)
        ),
        workouts: [0, 1, 2, 3, 4].map((index) => ({
          id: `workout-${index}`,
          date: day(index),
          name: 'Run',
          minutes: 30,
          kcal: 300,
        })),
        settings: {
          manual: true,
          manualTargets: TARGETS,
          habits: { exerciseCredit: true },
          coach: {
            status: 'active',
            restrictions: { diet: 'none', allergens: [] },
            medicalCaution: false,
            overrides: {},
          },
        },
      })
    );
    const pending = coachWeeklyReview(TODAY);
    expect(pending?.review.signals.avgKcal).toBe(2_300);
    expect(pending?.review.signals.adherenceDays).toBe(0);
    expect(pending?.review.change.code).toBe('adherence');
    expect(pending?.review.change.evidence).toContain('your 2000 kcal target');
  });

  test('a partial week asks for meal coverage before naming a portion', () => {
    const entries = [0, 1, 2, 3, 4].map((index) => entry(day(index), 'lunch', 600, 140, 30));
    const result = reviewWith(entries, TARGETS, [25, 30, 35, 10]);
    expect(result.change.code).toBe('adherence');
    expect(result.signals.loggedMeals).toEqual(['lunch']);
    expect(result.signals.worstMeal).toBeNull();
    expect(result.change.title).toBe(WEEKLY_CHANGE_TITLE.adherence);
    expect(result.change.detail).toContain('1 of 4 meal slots was logged');
    expect(result.change.detail).toContain('Make the missing meal');
    expect(result.change.evidence).toContain('No entries for breakfast, dinner, snack');
    expect(result.change.evidence).not.toContain('Dinner averaged');
  });

  test('a partial week averages each meal over the days it was logged', () => {
    const entries = [
      ...[0, 1, 2, 3].map((index) => entry(day(index), 'breakfast', 2_300, 140, 30)),
      entry(day(4), 'dinner', 4_000, 140, 30),
    ];
    const result = reviewWith(entries, TARGETS, [25, 30, 35, 10]);
    // Dinner was logged once, so its average is that dinner, not 4,000 / 5.
    expect(result.signals.worstMeal).toBe('dinner');
    expect(result.signals.worstMealAvgKcal).toBe(4_000);
    expect(result.change.evidence).toContain('Dinner averaged 4000 kcal against a 700 kcal share');
    expect(result.change.evidence).not.toContain('Breakfast is furthest');
  });

  test('a one-day log uses the plural in its evidence', () => {
    const result = reviewWith([entry(day(0), 'breakfast', 500, 30, 5)]);
    expect(result.change.code).toBe('log-more');
    expect(result.change.evidence).toBe('1 of 7 days had food logged.');
  });

  test('a weekend suggestion needs at least two weekdays and two weekend days', () => {
    const result = reviewWith([
      entry(day(4), 'dinner', 1_000, 140, 30),
      entry(day(5), 'dinner', 2_000, 140, 30),
      entry(day(6), 'dinner', 2_000, 140, 30),
    ]);
    expect(result.signals.weekendDrift).toBe(1_000);
    expect(result.change.code).not.toBe('weekend');
  });

  test('a steady week deliberately changes nothing', () => {
    const entries = [0, 1, 2, 3, 4].map((index) =>
      entry(day(index), 'dinner', 2_000, 140, 30)
    );
    const result = reviewWith(entries);
    expect(result.change.code).toBe('keep-week');
    expect(result.signals.adherenceDays).toBe(5);
    expect(result.change.detail).toContain('same target');
  });

  test('the review always returns exactly one change from the closed catalogue', () => {
    const result = reviewWith([
      entry(day(0), 'breakfast', 100, 1, 0),
      entry(day(1), 'snack', 5_000, 300, 2),
    ]);
    expect(Object.keys(result.change).sort()).toEqual(
      ['code', 'detail', 'evidence', 'title'].sort()
    );
    expect(WEEKLY_CHANGE_TITLE[result.change.code]).toBe(result.change.title);
  });
});

describe('weekly review persistence', () => {
  test('a paused, unset or blocked coach never offers a review', () => {
    expect(coachWeeklyReview(TODAY)).toBeNull();

    hydrateReviewWeek();
    expect(coachWeeklyReview(TODAY)?.review.change.code).toBe('keep-week');

    hydrate(
      migrate({
        settings: {
          coach: {
            status: 'active',
            restrictions: { diet: 'none', allergens: [] },
            medicalCaution: true,
            overrides: {},
          },
        },
      })
    );
    expect(getState().settings.coach.status).toBe('blocked');
    expect(coachWeeklyReview(TODAY)).toBeNull();
  });

  test('one decision is stored per week and the target is untouched', () => {
    hydrateReviewWeek();
    const before = JSON.stringify(targets());
    const pending = coachWeeklyReview(TODAY);
    expect(pending?.decision).toBeNull();
    expect(pending?.review.change.code).toBe('keep-week');

    const recorded = recordCoachReview('accepted', TODAY);
    expect(recorded?.change.code).toBe('keep-week');
    expect(getState().settings.coach.review).toMatchObject({
      week: WEEK_START,
      code: 'keep-week',
      decision: 'accepted',
    });
    expect(getState().settings.coach.review?.basis).toContain('landed within 10%');
    expect(coachWeeklyReview(TODAY)?.decision?.decision).toBe('accepted');
    expect(recordCoachReview('dismissed', TODAY)).toBeNull();
    expect(JSON.stringify(targets())).toBe(before);
  });

  test('a dismissal stays hidden for the week and clears next week', () => {
    hydrateReviewWeek();
    recordCoachReview('dismissed', TODAY);
    expect(coachWeeklyReview(TODAY)?.decision?.decision).toBe('dismissed');

    const nextWeek = coachWeeklyReview('2026-03-18');
    expect(nextWeek?.decision).toBeNull();
    expect(nextWeek?.review.week).toBe('2026-03-09');
    expect(nextWeek?.review.change.code).toBe('log-more');
  });

  test('an accidental decision can be undone for the same week', () => {
    hydrateReviewWeek();
    const before = JSON.stringify(targets());

    recordCoachReview('dismissed', TODAY);
    expect(coachWeeklyReview(TODAY)?.decision?.decision).toBe('dismissed');
    expect(clearCoachReview(TODAY)).toBe(true);
    expect(coachWeeklyReview(TODAY)?.decision).toBeNull();
    expect(clearCoachReview(TODAY)).toBe(false);

    recordCoachReview('accepted', TODAY);
    expect(clearCoachReview(TODAY)).toBe(true);
    expect(coachWeeklyReview(TODAY)?.decision).toBeNull();
    expect(JSON.stringify(targets())).toBe(before);
  });

  test('a dismissal survives a changed review for the same week', () => {
    hydrateReviewWeek();
    recordCoachReview('dismissed', TODAY);
    for (const item of getState().entries) updateEntry(item.id, { kcal: 3_000 });

    const pending = coachWeeklyReview(TODAY);
    expect(pending?.review.change.code).toBe('adherence');
    expect(pending?.decision?.decision).toBe('dismissed');
    expect(pending?.stale).toBeNull();
  });

  test('an accepted change is re-offered when last week’s log changes', () => {
    hydrateReviewWeek();
    recordCoachReview('accepted', TODAY);
    expect(coachWeeklyReview(TODAY)?.decision?.code).toBe('keep-week');

    for (const item of getState().entries) updateEntry(item.id, { kcal: 3_000 });
    const pending = coachWeeklyReview(TODAY);
    expect(pending?.review.change.code).toBe('adherence');
    expect(pending?.decision).toBeNull();
    expect(pending?.stale?.code).toBe('keep-week');
    expect(pending?.stale?.decision).toBe('accepted');

    const recorded = recordCoachReview('accepted', TODAY);
    expect(recorded?.change.code).toBe('adherence');
    expect(getState().settings.coach.review?.code).toBe('adherence');
  });

  test('an accepted change is re-offered when the current target changes', () => {
    hydrateReviewWeek();
    recordCoachReview('accepted', TODAY);

    setManualTargets({ kcal: 3_000 });
    const pending = coachWeeklyReview(TODAY);
    expect(pending?.review.change.code).toBe('adherence');
    expect(pending?.decision).toBeNull();
    expect(pending?.stale?.code).toBe('keep-week');
  });

  test('an accepted decision is re-offered when only its evidence changes', () => {
    hydrate(
      migrate({
        version: 3,
        entries: [0, 1, 2, 3, 4].map((index) =>
          storeEntry(`entry-${index}`, day(index), 2_000, 100, 30)
        ),
        settings: {
          manual: true,
          manualTargets: TARGETS,
          coach: {
            status: 'active',
            restrictions: { diet: 'none', allergens: [] },
            medicalCaution: false,
            overrides: {},
          },
        },
      })
    );
    const accepted = recordCoachReview('accepted', TODAY);
    expect(accepted?.change.code).toBe('protein');
    expect(getState().settings.coach.review?.basis).toContain('140 g target');

    setManualTargets({ protein: 150 });
    const pending = coachWeeklyReview(TODAY);
    expect(pending?.review.change.code).toBe('protein');
    expect(pending?.decision).toBeNull();
    expect(pending?.stale?.basis).toContain('140 g target');
    expect(pending?.review.change.evidence).toContain('150 g target');
  });

  test('invalid review state is discarded and a valid one survives migration', () => {
    const invalid = migrate({
      settings: {
        coach: {
          status: 'active',
          review: { week: 'not-a-date', code: 'protein', decision: 'accepted' },
        },
      },
    });
    expect(invalid.settings.coach.review).toBeUndefined();

    const invalidCode = migrate({
      settings: {
        coach: {
          status: 'active',
          review: { week: WEEK_START, code: 'not-a-change', decision: 'accepted' },
        },
      },
    });
    expect(invalidCode.settings.coach.review).toBeUndefined();

    const valid = migrate({
      settings: {
        coach: {
          status: 'active',
          review: { week: WEEK_START, code: 'fibre', decision: 'dismissed' },
        },
      },
    });
    expect(valid.settings.coach.review).toEqual({
      week: WEEK_START,
      code: 'fibre',
      decision: 'dismissed',
    });
  });
});

describe('legacy recipe rebuild report', () => {
  test('an empty recipe can never be confirmed', () => {
    const report = recipeRebuildReport(recipe({ ingredients: [] }), lookup);
    expect(report.listConfirmed).toBe(false);
    expect(report.tagsComplete).toBe(false);
    expect(report.canConfirm).toBe(false);
    expect(report.ingredients).toEqual([]);
  });

  test('a missing ingredient is unresolved and says so instead of asking for tags', () => {
    const report = recipeRebuildReport(
      recipe({ ingredients: [{ foodId: 'no-such-food', grams: 100 }] }),
      lookup
    );
    expect(report.ingredients[0].exists).toBe(false);
    expect(report.ingredients[0].known).toBe(false);
    expect(report.ingredients[0].missing).toEqual(['Ingredient no longer exists']);
    expect(report.unresolved).toEqual(['no-such-food']);
    expect(report.tagsComplete).toBe(false);
    expect(report.canConfirm).toBe(false);
  });

  test('a legacy recipe with fully tagged ingredients can be confirmed', () => {
    const report = recipeRebuildReport(
      recipe({ ingredients: [{ foodId: 'banana', grams: 100 }] }),
      lookup
    );
    expect(report.listConfirmed).toBe(false);
    expect(report.tagsComplete).toBe(true);
    expect(report.canConfirm).toBe(true);
    expect(report.unresolved).toEqual([]);
    expect(report.ingredients[0].known).toBe(true);
    expect(report.ingredients[0].missing).toEqual([]);
  });

  test('an untagged composite blocks confirmation and names every unknown field', () => {
    const report = recipeRebuildReport(
      recipe({
        ingredients: [
          { foodId: 'banana', grams: 100 },
          { foodId: 'bread-white', grams: 80 },
        ],
      }),
      lookup
    );
    expect(report.canConfirm).toBe(false);
    expect(report.tagsComplete).toBe(false);
    expect(report.unresolved).toEqual(['bread-white']);
    const row = report.ingredients.find((item) => item.foodId === 'bread-white');
    expect(row?.known).toBe(false);
    expect(row?.missing).toContain('Diet class not checked');
    expect(row?.missing).toContain('Milk not checked');
  });

  test('a local tag decision can complete a composite ingredient', () => {
    const report = recipeRebuildReport(
      recipe({
        ingredients: [
          { foodId: 'banana', grams: 100 },
          { foodId: 'bread-white', grams: 80 },
        ],
      }),
      lookup,
      { 'bread-white': { diet: 'vegan', allergens: allFree() } }
    );
    expect(report.canConfirm).toBe(true);
    expect(report.unresolved).toEqual([]);
  });

  test('active-rule conflicts are shown but do not block a rebuild', () => {
    const rules: CoachRestrictions = { diet: 'none', allergens: ['milk'] };
    const report = recipeRebuildReport(
      recipe({ ingredients: [{ foodId: 'bread-white', grams: 80 }] }),
      lookup,
      {
        'bread-white': {
          diet: 'vegetarian',
          allergens: { ...allFree(), milk: 'contains' },
        },
      },
      rules
    );
    expect(report.canConfirm).toBe(true);
    expect(report.ingredients[0].conflicts).toEqual(['Milk contains']);
  });

  test('a confirmed list with an untagged ingredient is not a usable check', () => {
    const report = recipeRebuildReport(
      recipe({
        restrictionTrust: 'complete',
        ingredients: [
          { foodId: 'banana', grams: 100 },
          { foodId: 'bread-white', grams: 80 },
        ],
      }),
      lookup
    );
    expect(report.listConfirmed).toBe(true);
    expect(report.tagsComplete).toBe(false);
    expect(report.canConfirm).toBe(false);
  });

  test('a missing ingredient is unresolved, never assumed safe', () => {
    const report = recipeRebuildReport(
      recipe({ ingredients: [{ foodId: 'deleted-food', grams: 80 }] }),
      lookup
    );
    expect(report.canConfirm).toBe(false);
    expect(report.unresolved).toEqual(['deleted-food']);
    expect(report.ingredients[0].exists).toBe(false);
    expect(report.ingredients[0].missing).toEqual(['Ingredient no longer exists']);
  });
});

describe('legacy recipe rebuild and coach inclusion', () => {
  test('confirming a legacy recipe unlocks a complete, safe candidate', () => {
    hydrate(
      migrate({
        version: 3,
        recipes: [
          {
            id: 'recipe-legacy',
            name: 'Banana bowl',
            servings: 1,
            ingredients: [{ foodId: 'banana', grams: 100 }],
            createdAt: 0,
          },
        ],
      })
    );
    const legacy = getState().recipes[0];
    const before = whatFits({
      foods: [],
      recipes: [legacy],
      plates: [],
      lookup: { food: (id) => FOOD_BY_ID.get(id), recipe: () => undefined },
      restrictions: { diet: 'vegan', allergens: [] },
      dailyRemaining: 1_000,
      mealRemaining: 1_000,
    });
    expect(before.candidates).toEqual([]);
    expect(before.blocked).toEqual([
      { key: 'recipe:recipe-legacy', reason: 'unconfirmed' },
    ]);

    expect(recipeRebuildReportFor('recipe-legacy')?.canConfirm).toBe(true);
    const outcome = rebuildRecipeRestrictions('recipe-legacy');
    expect(outcome?.ok).toBe(true);
    expect(getState().recipes[0].restrictionTrust).toBe('complete');

    const rebuilt = getState().recipes[0];
    const tags = resolveRecipeRestrictions(rebuilt, lookup);
    expect(tags.complete).toBe(true);
    expect(tags.diet).toBe('vegan');

    const after = whatFits({
      foods: [],
      recipes: [rebuilt],
      plates: [],
      lookup: {
        food: (id) => FOOD_BY_ID.get(id),
        recipe: (id) => (id === rebuilt.id ? rebuilt : undefined),
      },
      restrictions: { diet: 'vegan', allergens: ['peanut'] },
      dailyRemaining: 1_000,
      mealRemaining: 1_000,
    });
    expect(after.candidates.map((candidate) => candidate.kind)).toEqual(['recipe']);
  });

  test('unconfirmed recipes and plates stay out even with no active rules', () => {
    const legacy = recipe({
      id: 'recipe-legacy',
      restrictionTrust: 'unknown',
      ingredients: [{ foodId: 'banana', grams: 100 }],
    });
    const legacyPlate = {
      id: 'plate-legacy',
      name: 'Legacy plate',
      items: [
        {
          name: 'Legacy bowl',
          foodId: 'recipe-legacy',
          grams: 100,
          kcal: 300,
          p: 5,
          c: 60,
          f: 2,
          fiber: 5,
        },
      ],
      createdAt: 0,
      at: 0,
    };
    const lookupWithRecipe: RestrictionLookup = {
      food: (id) => FOOD_BY_ID.get(id),
      recipe: (id) => (id === legacy.id ? legacy : undefined),
    };
    for (const restrictions of [
      { diet: 'none' as const, allergens: [] },
      { diet: 'none' as const, allergens: ['milk' as const] },
    ]) {
      const result = whatFits({
        foods: [],
        recipes: [legacy],
        plates: [legacyPlate],
        lookup: lookupWithRecipe,
        restrictions,
        dailyRemaining: 1_000,
        mealRemaining: 1_000,
      });
      expect(result.candidates).toEqual([]);
      expect(result.blocked).toEqual([
        { key: 'recipe:recipe-legacy', reason: 'unconfirmed' },
        { key: 'plate:plate-legacy', reason: 'unconfirmed' },
      ]);
    }
  });

  test('an unresolved composite cannot be confirmed', () => {
    hydrate(
      migrate({
        version: 3,
        recipes: [
          {
            id: 'recipe-legacy',
            name: 'Bread bowl',
            servings: 1,
            ingredients: [
              { foodId: 'banana', grams: 100 },
              { foodId: 'bread-white', grams: 80 },
            ],
            createdAt: 0,
          },
        ],
      })
    );
    const outcome = rebuildRecipeRestrictions('recipe-legacy');
    expect(outcome?.ok).toBe(false);
    expect(outcome?.reason).toBe('unresolved');
    expect(outcome?.report.unresolved).toEqual(['bread-white']);
    expect(getState().recipes[0].restrictionTrust).toBe('unknown');
  });

  test('coach status notices a confirmed list with untagged ingredients', () => {
    hydrate(
      migrate({
        version: 3,
        recipes: [
          {
            id: 'recipe-legacy',
            name: 'Imported bread bowl',
            servings: 1,
            restrictionTrust: 'complete',
            ingredients: [
              { foodId: 'banana', grams: 100 },
              { foodId: 'bread-white', grams: 80 },
            ],
            createdAt: 0,
          },
        ],
      })
    );
    const status = recipeCoachStatus('recipe-legacy');
    expect(status?.listConfirmed).toBe(true);
    expect(status?.tagsComplete).toBe(false);
    expect(status?.checked).toBe(false);
    expect(status?.missing).toBe(1);
  });

  test('a confirmed list with an untagged ingredient cannot report success', () => {
    hydrate(
      migrate({
        version: 3,
        recipes: [
          {
            id: 'recipe-legacy',
            name: 'Imported bread bowl',
            servings: 1,
            restrictionTrust: 'complete',
            ingredients: [
              { foodId: 'banana', grams: 100 },
              { foodId: 'bread-white', grams: 80 },
            ],
            createdAt: 0,
          },
        ],
      })
    );
    const outcome = rebuildRecipeRestrictions('recipe-legacy');
    expect(outcome?.ok).toBe(false);
    expect(outcome?.reason).toBe('unresolved');
    expect(outcome?.report.listConfirmed).toBe(true);
    expect(outcome?.report.tagsComplete).toBe(false);
  });

  test('a new recipe with an untagged composite starts as a coach check', () => {
    hydrate(emptyState());
    const made = addRecipe({
      name: 'Bread bowl',
      servings: 1,
      ingredients: [
        { foodId: 'banana', grams: 100 },
        { foodId: 'bread-white', grams: 80 },
      ],
    });
    expect(made?.restrictionTrust).toBe('unknown');
  });

  test('a local tag decision completes the rebuild and targets stay put', () => {
    hydrate(
      migrate({
        version: 3,
        recipes: [
          {
            id: 'recipe-legacy',
            name: 'Bread bowl',
            servings: 1,
            ingredients: [
              { foodId: 'banana', grams: 100 },
              { foodId: 'bread-white', grams: 80 },
            ],
            createdAt: 0,
          },
        ],
      })
    );
    const before = JSON.stringify(targets());
    setCoachOverride('bread-white', { diet: 'vegan', allergens: allFree() });
    expect(recipeRebuildReportFor('recipe-legacy')?.canConfirm).toBe(true);
    expect(rebuildRecipeRestrictions('recipe-legacy')?.ok).toBe(true);
    const tags = resolveRecipeRestrictions(
      getState().recipes[0],
      lookup,
      getState().settings.coach.overrides
    );
    expect(tags.complete).toBe(true);
    expect(tags.allergens.milk).toBe('free');
    expect(recipeCoachStatus('recipe-legacy')?.checked).toBe(true);
    expect(JSON.stringify(targets())).toBe(before);
  });

  test('editing a checked recipe keeps trust only while every ingredient is tagged', () => {
    hydrate(
      migrate({
        version: 3,
        recipes: [
          {
            id: 'recipe-legacy',
            name: 'Banana bowl',
            servings: 1,
            ingredients: [{ foodId: 'banana', grams: 100 }],
            createdAt: 0,
          },
        ],
      })
    );
    rebuildRecipeRestrictions('recipe-legacy');

    const renamed = updateRecipe('recipe-legacy', {
      name: 'Renamed bowl',
      servings: 1,
      ingredients: [{ foodId: 'banana', grams: 100 }],
    });
    expect(renamed?.restrictionTrust).toBe('complete');

    // Even a fully tagged addition is a new list: trust must be re-earned.
    const withChicken = updateRecipe('recipe-legacy', {
      name: 'Chicken bowl',
      servings: 1,
      ingredients: [
        { foodId: 'banana', grams: 100 },
        { foodId: 'chicken-breast-raw', grams: 120 },
      ],
    });
    expect(withChicken?.restrictionTrust).toBe('unknown');
    expect(recipeRebuildReportFor('recipe-legacy')?.canConfirm).toBe(true);

    const withComposite = updateRecipe('recipe-legacy', {
      name: 'Bread bowl',
      servings: 1,
      ingredients: [
        { foodId: 'banana', grams: 100 },
        { foodId: 'bread-white', grams: 80 },
      ],
    });
    expect(withComposite?.restrictionTrust).toBe('unknown');
    expect(recipeRebuildReportFor('recipe-legacy')?.canConfirm).toBe(false);
  });

  test('an imported recipe keeps a missing ingredient for repair', () => {
    hydrate(
      migrate({
        version: 3,
        recipes: [
          {
            id: 'recipe-imported',
            name: 'Imported bowl',
            servings: 1,
            ingredients: [
              { foodId: 'banana', grams: 100 },
              { foodId: 'gone', grams: 50 },
            ],
            createdAt: 0,
            restrictionTrust: 'complete',
          },
        ],
      })
    );
    const saved = getState().recipes[0];
    expect(saved.ingredients.map((item) => item.foodId)).toEqual(['banana', 'gone']);
    expect(saved.restrictionTrust).toBe('unknown');
    const report = recipeRebuildReportFor('recipe-imported');
    expect(report?.unresolved).toEqual(['gone']);
    expect(report?.canConfirm).toBe(false);
  });

  test('merging a backup keeps an unresolved recipe instead of dropping it', () => {
    hydrate(migrate({ version: 3 }));
    mergeState({
      version: 3,
      recipes: [
        {
          id: 'recipe-merged',
          name: 'Merged bowl',
          servings: 1,
          ingredients: [{ foodId: 'gone', grams: 50 }],
          createdAt: 0,
        },
      ],
    });
    const saved = getState().recipes.find((item) => item.id === 'recipe-merged');
    expect(saved?.ingredients.map((item) => item.foodId)).toEqual(['gone']);
    expect(saved?.restrictionTrust).toBe('unknown');
  });

  test('unknown recipe ids are refused without state changes', () => {
    expect(recipeRebuildReportFor('recipe-missing')).toBeNull();
    expect(rebuildRecipeRestrictions('recipe-missing')).toBeNull();
  });
});

describe('blocked compound summary', () => {
  test('names each reason without conflating confirmation with tags', () => {
    const summary = summarizeBlocked([
      { key: 'recipe:one', reason: 'unconfirmed' },
      { key: 'recipe:two', reason: 'unchecked' },
      { key: 'plate:one', reason: 'unchecked' },
      { key: 'plate:two', reason: 'unresolved' },
    ]);
    expect(summary?.text).toContain('1 recipe is fully tagged but needs your confirmation');
    expect(summary?.text).toContain('1 recipe and 1 saved plate have ingredients without tags');
    expect(summary?.text).toContain('1 saved plate has an item that is not a saved food');
    expect(summary?.showRecipes).toBe(true);
    expect(summary?.showPlates).toBe(true);
  });

  test('a plate-only block offers plates, never an empty recipes list', () => {
    const summary = summarizeBlocked([
      { key: 'plate:one', reason: 'unchecked' },
      { key: 'plate:two', reason: 'unresolved' },
    ]);
    expect(summary?.text).toContain('2 saved plates are hidden from suggestions');
    expect(summary?.showRecipes).toBe(false);
    expect(summary?.showPlates).toBe(true);
    expect(summarizeBlocked([])).toBeNull();
  });
});

describe('What fits compound reporting', () => {
  const base = {
    foods: [],
    plates: [],
    lookup,
    restrictions: { diet: 'none', allergens: [] } as CoachRestrictions,
    dailyRemaining: 2_000,
    mealRemaining: 2_000,
  };

  test('a fully tagged legacy recipe is blocked on confirmation, not tags', () => {
    const result = whatFits({
      ...base,
      recipes: [recipe({ ingredients: [{ foodId: 'banana', grams: 100 }] })],
    });
    expect(result.blocked).toEqual([{ key: 'recipe:recipe-legacy', reason: 'unconfirmed' }]);
    expect(result.candidates).toEqual([]);
    expect(result.excluded).toEqual([]);
  });

  test('a composite ingredient is blocked on unchecked tags', () => {
    const result = whatFits({
      ...base,
      recipes: [
        recipe({
          ingredients: [
            { foodId: 'banana', grams: 100 },
            { foodId: 'bread-white', grams: 80 },
          ],
        }),
      ],
    });
    expect(result.blocked).toEqual([{ key: 'recipe:recipe-legacy', reason: 'unchecked' }]);
    expect(result.excluded).toEqual([]);
  });

  test('a deleted ingredient is blocked as unresolved', () => {
    const result = whatFits({
      ...base,
      recipes: [
        recipe({
          ingredients: [
            { foodId: 'banana', grams: 100 },
            { foodId: 'food-that-was-removed', grams: 80 },
          ],
        }),
      ],
    });
    expect(result.blocked).toEqual([{ key: 'recipe:recipe-legacy', reason: 'unresolved' }]);
    expect(result.candidates).toEqual([]);
  });
});
