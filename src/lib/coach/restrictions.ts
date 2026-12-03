/**
 * Fail-closed restriction resolution. A missing tag is unknown, and unknown
 * never passes an active restriction. Overrides may add information or make a
 * tag stricter; they can never relax a curated tag.
 */
import type { Food } from '../../data/foods';
import { curatedRestrictionsFor } from '../../data/foodRestrictions';
import type { Recipe } from '../recipes';
import {
  ALLERGEN_IDS,
  ALLERGEN_LABEL,
  DIET_LABEL,
  isAllergenId,
  isAllergenState,
  isDietClass,
  type AllergenId,
  type AllergenState,
  type CoachRestrictions,
  type DietClass,
  type DietId,
  type ResolvedRestrictions,
  type StoredRestrictions,
} from './types';

export type DietCompatibility = 'compatible' | 'incompatible' | 'unknown';

export interface RestrictionLookup {
  food(id: string): Food | undefined;
  recipe(id: string): Recipe | undefined;
}

/** Structural so the pure resolver never depends on the store. */
export interface PlateLike {
  items: Array<{ foodId?: string }>;
}

function resolved(
  stored: StoredRestrictions | undefined,
  source: ResolvedRestrictions['source']
): ResolvedRestrictions {
  const allergens = {} as Record<AllergenId, AllergenState>;
  for (const id of ALLERGEN_IDS) {
    const value = stored?.allergens?.[id];
    allergens[id] = isAllergenState(value) ? value : 'unknown';
  }
  const diet = isDietClass(stored?.diet) ? stored.diet : 'unknown';
  return {
    allergens,
    diet,
    source,
    complete:
      diet !== 'unknown' && ALLERGEN_IDS.every((id) => allergens[id] !== 'unknown'),
  };
}

export function unknownRestrictions(source: ResolvedRestrictions['source'] = 'unknown'): ResolvedRestrictions {
  return resolved(undefined, source);
}

const ALLERGEN_STRICTNESS: Record<AllergenState, number> = {
  free: 0,
  unknown: 1,
  'may-contain': 2,
  contains: 3,
};

const DIET_STRICTNESS: Record<Exclude<DietClass, 'unknown'>, number> = {
  vegan: 0,
  vegetarian: 1,
  pescatarian: 2,
  omnivore: 3,
};

function stricterAllergen(base: AllergenState, next: AllergenState): AllergenState {
  if (base === 'unknown') return next;
  if (next === 'unknown') return base;
  return ALLERGEN_STRICTNESS[next] > ALLERGEN_STRICTNESS[base] ? next : base;
}

function stricterDiet(base: DietClass, next: DietClass): DietClass {
  if (base === 'unknown') return next;
  if (next === 'unknown') return base;
  return DIET_STRICTNESS[next] > DIET_STRICTNESS[base] ? next : base;
}

function applyOverride(
  base: ResolvedRestrictions,
  override: StoredRestrictions | undefined
): ResolvedRestrictions {
  if (!override) return base;
  const allergens = { ...base.allergens };
  let changed = false;
  for (const id of ALLERGEN_IDS) {
    const next = override.allergens?.[id];
    if (!isAllergenState(next)) continue;
    const stricter = stricterAllergen(base.allergens[id], next);
    if (stricter !== base.allergens[id]) changed = true;
    allergens[id] = stricter;
  }
  const diet = isDietClass(override.diet) ? stricterDiet(base.diet, override.diet) : base.diet;
  if (diet !== base.diet) changed = true;
  return {
    allergens,
    diet,
    source: changed ? 'override' : base.source,
    complete: diet !== 'unknown' && ALLERGEN_IDS.every((id) => allergens[id] !== 'unknown'),
  };
}

/** A built-in curated food, a custom food with stored tags, or unknown. */
export function resolveFoodRestrictions(
  food: Pick<Food, 'id' | 'restrictions'>,
  overrides: Record<string, StoredRestrictions> = {}
): ResolvedRestrictions {
  const curated = curatedRestrictionsFor(food.id);
  const base = curated
    ? resolved(curated, 'curated')
    : food.restrictions
      ? resolved(food.restrictions, 'custom')
      : unknownRestrictions();
  return applyOverride(base, overrides[food.id]);
}

export function dietCompatibility(tags: ResolvedRestrictions, diet: DietId): DietCompatibility {
  if (tags.diet === 'unknown') return 'unknown';
  if (diet === 'vegan') return tags.diet === 'vegan' ? 'compatible' : 'incompatible';
  if (diet === 'vegetarian') {
    return tags.diet === 'vegan' || tags.diet === 'vegetarian' ? 'compatible' : 'incompatible';
  }
  return tags.diet === 'omnivore' ? 'incompatible' : 'compatible';
}

function stateLabel(state: AllergenState): string {
  if (state === 'contains') return 'contains';
  if (state === 'may-contain') return 'may contain';
  if (state === 'free') return 'free';
  return 'not checked';
}

/** Human-readable reasons a candidate fails the active restrictions. */
export function exclusionReasons(tags: ResolvedRestrictions, coach: CoachRestrictions): string[] {
  const reasons: string[] = [];
  for (const allergen of coach.allergens) {
    const state = tags.allergens[allergen];
    if (state !== 'free') reasons.push(`${ALLERGEN_LABEL[allergen]} ${stateLabel(state)}`);
  }
  if (coach.diet !== 'none') {
    const compatibility = dietCompatibility(tags, coach.diet);
    if (compatibility !== 'compatible') {
      reasons.push(
        compatibility === 'unknown'
          ? `${DIET_LABEL[coach.diet]} compatibility not checked`
          : `not ${DIET_LABEL[coach.diet].toLowerCase()}`
      );
    }
  }
  return reasons;
}

export function candidateAllowed(
  tags: ResolvedRestrictions,
  coach: CoachRestrictions
): boolean {
  return exclusionReasons(tags, coach).length === 0;
}

function aggregateAllergen(current: AllergenState, next: AllergenState): AllergenState {
  if (current === 'contains' || next === 'contains') return 'contains';
  if (current === 'may-contain' || next === 'may-contain') return 'may-contain';
  if (current === 'unknown' || next === 'unknown') return 'unknown';
  return 'free';
}

function aggregateDiet(current: DietClass, next: DietClass): DietClass {
  if (current === 'unknown' || next === 'unknown') return 'unknown';
  return DIET_STRICTNESS[next] > DIET_STRICTNESS[current] ? next : current;
}

function aggregateTags(
  source: ResolvedRestrictions['source'],
  parts: ResolvedRestrictions[]
): ResolvedRestrictions {
  if (!parts.length) return unknownRestrictions(source);
  const allergens = {} as Record<AllergenId, AllergenState>;
  for (const id of ALLERGEN_IDS) {
    allergens[id] = parts.reduce<AllergenState>(
      (state, part) => aggregateAllergen(state, part.allergens[id]),
      'free'
    );
  }
  const diet = parts.reduce<DietClass>(
    (state, part) => aggregateDiet(state, part.diet),
    'vegan'
  );
  return {
    allergens,
    diet,
    source,
    complete:
      diet !== 'unknown' && ALLERGEN_IDS.every((id) => allergens[id] !== 'unknown'),
  };
}

/**
 * Recipes are trusted only when the recipe model says so. Legacy recipes are
 * unknown by design: their ingredient list may have been imported or edited
 * before restriction tags existed. No rebuild flow is attempted here.
 */
export function resolveRecipeRestrictions(
  recipe: Recipe,
  lookup: RestrictionLookup,
  overrides: Record<string, StoredRestrictions> = {}
): ResolvedRestrictions {
  if (recipe.restrictionTrust !== 'complete' || recipe.ingredients.length === 0) {
    return unknownRestrictions('recipe');
  }
  const parts: ResolvedRestrictions[] = [];
  for (const ingredient of recipe.ingredients) {
    const food = lookup.food(ingredient.foodId);
    if (!food) return unknownRestrictions('recipe');
    parts.push(resolveFoodRestrictions(food, overrides));
  }
  return aggregateTags('recipe', parts);
}

/**
 * A plate is resolved live from the foods it references, not from the
 * nutrition snapshot it owns. Quick or deleted items make the whole plate
 * unknown, so a stale plate can never slip through a restriction.
 */
export function resolvePlateRestrictions(
  plate: PlateLike,
  lookup: RestrictionLookup,
  overrides: Record<string, StoredRestrictions> = {}
): ResolvedRestrictions {
  if (plate.items.length === 0) return unknownRestrictions('plate');
  const parts: ResolvedRestrictions[] = [];
  for (const item of plate.items) {
    if (!item.foodId) return unknownRestrictions('plate');
    const recipe = lookup.recipe(item.foodId);
    if (recipe) {
      parts.push(resolveRecipeRestrictions(recipe, lookup, overrides));
      continue;
    }
    const food = lookup.food(item.foodId);
    if (!food) return unknownRestrictions('plate');
    parts.push(resolveFoodRestrictions(food, overrides));
  }
  return aggregateTags('plate', parts);
}

/** Persistence sanitizer: only known allergens and valid states survive. */
export function sanitizeStoredRestrictions(raw: unknown): StoredRestrictions | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const source = raw as StoredRestrictions;
  const allergens: Partial<Record<AllergenId, AllergenState>> = {};
  let hasAllergen = false;
  if (source.allergens && typeof source.allergens === 'object') {
    for (const [key, value] of Object.entries(source.allergens)) {
      if (!isAllergenId(key) || !isAllergenState(value)) continue;
      allergens[key] = value;
      hasAllergen = true;
    }
  }
  const diet = isDietClass(source.diet) ? source.diet : undefined;
  if (!hasAllergen && !diet) return undefined;
  return {
    ...(hasAllergen ? { allergens } : {}),
    ...(diet ? { diet } : {}),
  };
}

export function sanitizeOverrides(raw: unknown): Record<string, StoredRestrictions> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, StoredRestrictions> = {};
  for (const [id, value] of Object.entries(raw)) {
    if (!id || id.length > 80 || Object.keys(out).length >= 500) continue;
    const tags = sanitizeStoredRestrictions(value);
    if (tags) out[id] = tags;
  }
  return out;
}
