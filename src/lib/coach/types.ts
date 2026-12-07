/** Shared vocabulary for the food coach. Pure types and constants only. */

export const ALLERGEN_IDS = [
  'milk',
  'egg',
  'fish',
  'shellfish',
  'tree-nut',
  'peanut',
  'gluten',
  'soy',
  'sesame',
] as const;

export type AllergenId = (typeof ALLERGEN_IDS)[number];

export const ALLERGEN_LABEL: Record<AllergenId, string> = {
  milk: 'Milk',
  egg: 'Egg',
  fish: 'Fish',
  shellfish: 'Shellfish',
  'tree-nut': 'Tree nuts',
  peanut: 'Peanut',
  gluten: 'Gluten',
  soy: 'Soy',
  sesame: 'Sesame',
};

export const DIET_IDS = ['vegetarian', 'vegan', 'pescatarian'] as const;

export type DietId = (typeof DIET_IDS)[number];

export const DIET_LABEL: Record<DietId, string> = {
  vegetarian: 'Vegetarian',
  vegan: 'Vegan',
  pescatarian: 'Pescatarian',
};

/**
 * How a food relates to the three supported diets. `omnivore` is the
 * strictest class (it excludes every supported plant-forward diet).
 */
export type DietClass = DietId | 'omnivore' | 'unknown';

export type AllergenState = 'contains' | 'may-contain' | 'free' | 'unknown';

export type TagSource = 'curated' | 'custom' | 'override' | 'recipe' | 'plate' | 'unknown';

/** Raw tags stored on a food or an override. Missing values mean unknown. */
export interface StoredRestrictions {
  allergens?: Partial<Record<AllergenId, AllergenState>>;
  diet?: DietClass;
}

/** A complete, fail-closed tag set after registry and override resolution. */
export interface ResolvedRestrictions {
  allergens: Record<AllergenId, AllergenState>;
  diet: DietClass;
  source: TagSource;
  /** Every allergen state and the diet class are explicit. */
  complete: boolean;
}

export type CoachStatus = 'unset' | 'active' | 'paused' | 'blocked';

export const WEEKLY_CHANGE_CODES = [
  'log-more',
  'weekend',
  'protein',
  'fibre',
  'snack-share',
  'adherence',
  'keep-week',
] as const;

export type WeeklyChangeCode = (typeof WEEKLY_CHANGE_CODES)[number];

export type CoachReviewDecision = 'accepted' | 'dismissed';

/** The one change the weekly review offered for a completed week. */
export interface CoachReview {
  /** Monday of the completed week being reviewed. */
  week: string;
  code: WeeklyChangeCode;
  decision: CoachReviewDecision;
  /** Evidence shown when the decision was made, used to detect a changed review. */
  basis?: string;
}

export interface CoachRestrictions {
  /** `none` means no diet rule; allergens can still be selected. */
  diet: DietId | 'none';
  allergens: AllergenId[];
}

export interface CoachSettings {
  status: CoachStatus;
  restrictions: CoachRestrictions;
  /** A user-declared medical caution blocks the coach entirely. */
  medicalCaution: boolean;
  /**
   * Local corrections keyed by food id. An override may fill an unknown field
   * or make a tag stricter, never relax what the registry already knows.
   */
  overrides: Record<string, StoredRestrictions>;
  /** The last weekly review decision; omitted until the user makes one. */
  review?: CoachReview;
}

export function emptyRestrictions(): ResolvedRestrictions {
  const allergens = {} as Record<AllergenId, AllergenState>;
  for (const id of ALLERGEN_IDS) allergens[id] = 'unknown';
  return {
    allergens,
    diet: 'unknown',
    source: 'unknown',
    complete: false,
  };
}

export function isAllergenId(value: unknown): value is AllergenId {
  return typeof value === 'string' && (ALLERGEN_IDS as readonly string[]).includes(value);
}

export function isDietId(value: unknown): value is DietId {
  return typeof value === 'string' && (DIET_IDS as readonly string[]).includes(value);
}

export function isDietClass(value: unknown): value is DietClass {
  return value === 'unknown' || value === 'omnivore' || isDietId(value);
}

export function isAllergenState(value: unknown): value is AllergenState {
  return (
    value === 'contains' ||
    value === 'may-contain' ||
    value === 'free' ||
    value === 'unknown'
  );
}

export function isWeeklyChangeCode(value: unknown): value is WeeklyChangeCode {
  return typeof value === 'string' && (WEEKLY_CHANGE_CODES as readonly string[]).includes(value);
}
