/**
 * Legacy-recipe rebuild report. A recipe saved or imported before ingredient
 * checks existed is hidden from the coach until its ingredients are confirmed.
 * This module only inspects; the store owns the explicit confirm mutation.
 */
import type { Recipe } from '../recipes';
import {
  ALLERGEN_IDS,
  ALLERGEN_LABEL,
  type CoachRestrictions,
  type ResolvedRestrictions,
  type StoredRestrictions,
} from './types';
import {
  exclusionReasons,
  resolveFoodRestrictions,
  unknownRestrictions,
  type RestrictionLookup,
} from './restrictions';

export interface RecipeIngredientReview {
  foodId: string;
  name: string;
  tags: ResolvedRestrictions;
  /** The food still exists in the local table or custom foods. */
  exists: boolean;
  /** Every allergen state and the diet class are explicit. */
  known: boolean;
  /** Human-readable fields that are still unknown. */
  missing: string[];
  /** How the ingredient fails the active rules, if a rule set was supplied. */
  conflicts: string[];
}

export interface RecipeRebuildReport {
  recipeId: string;
  name: string;
  trust: Recipe['restrictionTrust'];
  ingredients: RecipeIngredientReview[];
  /** Ingredient ids that still need a curation or local tag decision. */
  unresolved: string[];
  /** True only when a legacy recipe can be confirmed right now. */
  canConfirm: boolean;
  /** The saved ingredient list itself has been explicitly confirmed. */
  listConfirmed: boolean;
  /** Every ingredient currently has a complete tag set. */
  tagsComplete: boolean;
}

function missingFields(tags: ResolvedRestrictions): string[] {
  const missing: string[] = [];
  for (const allergen of ALLERGEN_IDS) {
    if (tags.allergens[allergen] === 'unknown') {
      missing.push(`${ALLERGEN_LABEL[allergen]} not checked`);
    }
  }
  if (tags.diet === 'unknown') missing.push('Diet class not checked');
  return missing;
}

/**
 * Resolve every saved ingredient. A missing food counts as unresolved, never
 * as safe. Active-rule conflicts are informational: they explain why a checked
 * recipe may still stay out of “What fits?”.
 */
export function recipeRebuildReport(
  recipe: Recipe,
  lookup: RestrictionLookup,
  overrides: Record<string, StoredRestrictions> = {},
  restrictions?: CoachRestrictions
): RecipeRebuildReport {
  const ingredients: RecipeIngredientReview[] = recipe.ingredients.map((item) => {
    const food = lookup.food(item.foodId);
    const tags = food ? resolveFoodRestrictions(food, overrides) : unknownRestrictions();
    const known = Boolean(food) && tags.complete;
    return {
      foodId: item.foodId,
      name: food?.name ?? item.foodId,
      tags,
      exists: Boolean(food),
      known,
      missing: food ? missingFields(tags) : ['Ingredient no longer exists'],
      conflicts: known && restrictions ? exclusionReasons(tags, restrictions) : [],
    };
  });
  const unresolved = ingredients.filter((item) => !item.known).map((item) => item.foodId);
  const listConfirmed = recipe.restrictionTrust === 'complete';
  // An ingredient list can be confirmed while a newly added or imported food has
  // no tags yet. Those are separate facts and the UI must not merge them.
  const tagsComplete = recipe.ingredients.length > 0 && unresolved.length === 0;
  return {
    recipeId: recipe.id,
    name: recipe.name,
    trust: recipe.restrictionTrust,
    ingredients,
    unresolved,
    canConfirm: !listConfirmed && tagsComplete,
    listConfirmed,
    tagsComplete,
  };
}
