/**
 * Candidate builder and ranking for “What fits?”. Everything here is pure:
 * the caller supplies foods, recipes, plates, the live lookup and the current
 * calorie allowance. A candidate must fit one realistic serving in both the
 * daily and meal budgets, pass every active restriction, and — for recipes and
 * plates — have a complete ingredient tag set even when no rules are active.
 */
import type { Food } from '../../data/foods';
import { scaleFood, type Macro } from '../nutrition';
import { recipeFood, type Recipe } from '../recipes';
import type { Plate } from '../store';
import {
  exclusionReasons,
  resolveFoodRestrictions,
  resolvePlateRestrictions,
  resolveRecipeRestrictions,
  type RestrictionLookup,
} from './restrictions';
import type {
  CoachRestrictions,
  ResolvedRestrictions,
  StoredRestrictions,
} from './types';

export type CandidateKind = 'food' | 'recipe' | 'plate';

export interface WhatFitsCandidate {
  key: string;
  kind: CandidateKind;
  sourceId: string;
  name: string;
  servingLabel: string;
  servingGrams: number;
  macros: Macro;
  tags: ResolvedRestrictions;
  /** Present for foods and recipes; plates log through their saved id. */
  food?: Food;
}

/** Why a compound cannot be judged, kept separate from rule exclusions. */
export type CompoundBlockReason = 'unchecked' | 'unconfirmed' | 'unresolved';

export interface CompoundBlock {
  key: string;
  reason: CompoundBlockReason;
}

export interface CandidateSources {
  foods: Food[];
  recipes: Recipe[];
  plates: Plate[];
  lookup: RestrictionLookup;
  overrides?: Record<string, StoredRestrictions>;
}

function candidateMacros(food: Food): { grams: number; macros: Macro } {
  const grams = Math.max(1, Math.round(food.sg));
  return { grams, macros: scaleFood(food, grams) };
}

/**
 * How a recipe stands before any diet rule is applied: a resolved recipe needs
 * no block; a fully tagged legacy recipe needs one confirmation; a composite
 * or untagged ingredient needs tag decisions; a deleted food cannot be checked.
 */
function recipeTagState(
  recipe: Recipe,
  lookup: RestrictionLookup,
  overrides: Record<string, StoredRestrictions>
): 'ready' | CompoundBlockReason {
  if (!recipe.ingredients.length) return 'unresolved';
  let unchecked = false;
  for (const ingredient of recipe.ingredients) {
    const food = lookup.food(ingredient.foodId);
    if (!food) return 'unresolved';
    if (!resolveFoodRestrictions(food, overrides).complete) unchecked = true;
  }
  if (unchecked) return 'unchecked';
  return recipe.restrictionTrust === 'complete' ? 'ready' : 'unconfirmed';
}

/** A plate inherits the most serious state of the foods and recipes it uses. */
function plateTagState(
  plate: Plate,
  lookup: RestrictionLookup,
  overrides: Record<string, StoredRestrictions>
): 'ready' | CompoundBlockReason {
  if (!plate.items.length) return 'unresolved';
  let unchecked = false;
  let unconfirmed = false;
  for (const item of plate.items) {
    if (!item.foodId) return 'unresolved';
    const recipe = lookup.recipe(item.foodId);
    if (recipe) {
      const state = recipeTagState(recipe, lookup, overrides);
      if (state === 'unresolved') return state;
      if (state === 'unchecked') unchecked = true;
      if (state === 'unconfirmed') unconfirmed = true;
      continue;
    }
    const food = lookup.food(item.foodId);
    if (!food) return 'unresolved';
    if (!resolveFoodRestrictions(food, overrides).complete) unchecked = true;
  }
  if (unchecked) return 'unchecked';
  return unconfirmed ? 'unconfirmed' : 'ready';
}

function plateCandidate(plate: Plate): Omit<WhatFitsCandidate, 'tags'> | null {
  if (!plate.items.length) return null;
  const macros = plate.items.reduce<Macro>(
    (total, item) => ({
      kcal: total.kcal + item.kcal,
      p: total.p + item.p,
      c: total.c + item.c,
      f: total.f + item.f,
      fiber: total.fiber + item.fiber,
    }),
    { kcal: 0, p: 0, c: 0, f: 0, fiber: 0 }
  );
  const grams = plate.items.reduce((sum, item) => sum + (item.grams ?? 0), 0);
  return {
    key: `plate:${plate.id}`,
    kind: 'plate',
    sourceId: plate.id,
    name: plate.name,
    servingLabel: `${plate.items.length} ${plate.items.length === 1 ? 'item' : 'items'}`,
    servingGrams: Math.round(grams),
    macros,
  };
}

/**
 * Build every candidate before filtering. Plates carry a placeholder tag set
 * here and are resolved in `buildWhatFitsCandidates` where the lookup exists.
 */
export function buildCandidates(sources: CandidateSources): WhatFitsCandidate[] {
  const overrides = sources.overrides ?? {};
  const candidates: WhatFitsCandidate[] = [];

  for (const food of sources.foods) {
    if (food.cat === 'recipes') continue;
    const { grams, macros } = candidateMacros(food);
    candidates.push({
      key: `food:${food.id}`,
      kind: 'food',
      sourceId: food.id,
      name: food.name,
      servingLabel: food.sl,
      servingGrams: grams,
      macros,
      tags: resolveFoodRestrictions(food, overrides),
      food,
    });
  }

  for (const recipe of sources.recipes) {
    const food = recipeFood(recipe, sources.lookup.food);
    if (!food) continue;
    const { grams, macros } = candidateMacros(food);
    candidates.push({
      key: `recipe:${recipe.id}`,
      kind: 'recipe',
      sourceId: recipe.id,
      name: recipe.name,
      servingLabel: food.sl,
      servingGrams: grams,
      macros,
      tags: resolveRecipeRestrictions(recipe, sources.lookup, overrides),
      food,
    });
  }

  for (const plate of sources.plates) {
    const base = plateCandidate(plate);
    if (!base) continue;
    candidates.push({
      ...base,
      tags: resolvePlateRestrictions(plate, sources.lookup, overrides),
    });
  }

  return candidates;
}

export interface WhatFitsInput extends CandidateSources {
  restrictions: CoachRestrictions;
  /** Calorie budget left for the whole day. */
  dailyRemaining: number;
  /** Calorie budget left for the meal the suggestion would go into. */
  mealRemaining: number;
  limit?: number;
  /** Recently suggested keys are de-prioritised, not hidden. */
  recentKeys?: string[];
}

export interface WhatFitsResult {
  allowance: number;
  fitCount: number;
  candidates: WhatFitsCandidate[];
  /** Compounds excluded only by a diet/allergen rule, with the reasons. */
  excluded: Array<{ key: string; reasons: string[] }>;
  /** Compounds that cannot be judged yet, each with the one reason why. */
  blocked: CompoundBlock[];
}

const CATEGORY_BONUS: Record<Food['cat'], number> = {
  protein: 2.4,
  produce: 2.2,
  dairy: 1.1,
  carbs: 0.8,
  fats: 0.2,
  recipes: 0.7,
  snacks: 0.1,
  drinks: 0.1,
};

function rank(candidate: WhatFitsCandidate, recent: Set<string>): number {
  const kcal = Math.max(1, candidate.macros.kcal);
  const category = candidate.food?.cat ?? 'recipes';
  return (
    // Score the serving, not a hypothetical 100 kcal: protein density alone
    // would rank a four-calorie leaf above a real portion of chickpeas.
    candidate.macros.p * 1.5 +
    candidate.macros.fiber * 2 +
    Math.min(1, kcal / 300) * 1.5 +
    CATEGORY_BONUS[category] -
    (recent.has(candidate.key) ? 2.5 : 0)
  );
}

/**
 * One realistic serving, not a scaled-down “fit”: if the serving does not fit
 * both budgets with a 25 kcal tolerance, it is not a suggestion.
 */
export function whatFits(input: WhatFitsInput): WhatFitsResult {
  const allowance = Math.min(input.dailyRemaining, input.mealRemaining) + 25;
  const overrides = input.overrides ?? {};
  const all = buildCandidates(input);
  const excluded: Array<{ key: string; reasons: string[] }> = [];
  const blocked: CompoundBlock[] = [];
  const blockedKeys = new Set<string>();
  const fitting: WhatFitsCandidate[] = [];

  // Record blocks from the source lists first: a recipe with a deleted
  // ingredient never becomes a candidate, but it is still hidden and still
  // needs to be named in Today’s notice.
  for (const recipe of input.recipes) {
    const state = recipeTagState(recipe, input.lookup, overrides);
    if (state === 'ready') continue;
    const key = `recipe:${recipe.id}`;
    blocked.push({ key, reason: state });
    blockedKeys.add(key);
  }
  for (const plate of input.plates) {
    if (!plate.items.length) continue;
    const state = plateTagState(plate, input.lookup, overrides);
    if (state === 'ready') continue;
    const key = `plate:${plate.id}`;
    blocked.push({ key, reason: state });
    blockedKeys.add(key);
  }

  for (const candidate of all) {
    // A recipe or plate is a compound: its saved ingredient list and every
    // ingredient tag must be confirmed before any rule can be evaluated. This
    // is fail-closed even when no rules are active, so legacy recipes cannot
    // slip in merely because the coach has nothing to check them against.
    if (candidate.kind !== 'food') {
      if (blockedKeys.has(candidate.key)) continue;
      if (!candidate.tags.complete) {
        blocked.push({ key: candidate.key, reason: 'unchecked' });
        blockedKeys.add(candidate.key);
        continue;
      }
    }
    const reasons = exclusionReasons(candidate.tags, input.restrictions);
    if (reasons.length) {
      excluded.push({ key: candidate.key, reasons });
      continue;
    }
    if (candidate.macros.kcal > allowance) continue;
    fitting.push(candidate);
  }

  const recent = new Set(input.recentKeys ?? []);
  fitting.sort((a, b) => {
    const delta = rank(b, recent) - rank(a, recent);
    if (Math.abs(delta) > 1e-9) return delta;
    if (a.macros.kcal !== b.macros.kcal) return a.macros.kcal - b.macros.kcal;
    return a.name.localeCompare(b.name);
  });

  return {
    allowance,
    fitCount: fitting.length,
    candidates: fitting.slice(0, Math.max(1, Math.min(6, input.limit ?? 3))),
    excluded,
    blocked,
  };
}
