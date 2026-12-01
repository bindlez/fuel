/**
 * Nutrition maths: energy targets, macro targets and exercise burn.
 * Pure functions — no DOM, no storage — so they are benchmarkable and testable.
 */

export type Sex = 'female' | 'male';
export type Goal = 'lose' | 'maintain' | 'gain';
export type ActivityKey = 'sedentary' | 'light' | 'moderate' | 'high' | 'athlete';
export type Units = 'metric' | 'imperial';

export interface Profile {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  activity: ActivityKey;
  goal: Goal;
  rateKgPerWeek: number;
  units: Units;
}

export interface Targets {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
}

export const ACTIVITY_LABEL: Record<ActivityKey, string> = {
  sedentary: 'Sedentary — desk job, little exercise',
  light: 'Light — 1–3 sessions a week',
  moderate: 'Moderate — 3–5 sessions a week',
  high: 'High — 6–7 sessions a week',
  athlete: 'Athlete — training twice a day',
};

export const ACTIVITY_FACTOR: Record<ActivityKey, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  high: 1.725,
  athlete: 1.9,
};

export const GOAL_LABEL: Record<Goal, string> = {
  lose: 'Lose fat',
  maintain: 'Maintain',
  gain: 'Build muscle',
};

/** Mifflin–St Jeor resting energy expenditure. */
export function bmr(profile: Profile): number {
  const base = 10 * profile.weightKg + 6.25 * profile.heightCm - 5 * profile.age;
  return base + (profile.sex === 'male' ? 5 : -161);
}

/** Total daily energy expenditure. */
export function tdee(profile: Profile): number {
  return bmr(profile) * ACTIVITY_FACTOR[profile.activity];
}

/** 1 kg of body fat ≈ 7700 kcal. */
const KCAL_PER_KG_FAT = 7700;

/**
 * Automatic targets: energy from TDEE ± goal rate, protein by body weight,
 * fat at a hormonal-health floor, carbohydrate filling the remainder.
 */
export function autoTargets(profile: Profile): Targets {
  const direction = profile.goal === 'lose' ? -1 : profile.goal === 'gain' ? 1 : 0;
  const rate = profile.goal === 'maintain' ? 0 : Math.abs(profile.rateKgPerWeek);
  const dailyDelta = (rate * KCAL_PER_KG_FAT) / 7;
  const floor = profile.sex === 'male' ? 1500 : 1200;
  const energy = Math.round(Math.max(floor, tdee(profile) + direction * dailyDelta));

  const protein = Math.round(profile.weightKg * (profile.goal === 'lose' ? 2 : 1.8));
  const fat = Math.round(Math.max(profile.weightKg * 0.7, (energy * 0.22) / 9));
  const carbs = Math.max(40, Math.round((energy - protein * 4 - fat * 9) / 4));
  const fiber = Math.round((energy / 1000) * 14);

  return { kcal: energy, protein, carbs, fat, fiber };
}

export function bmi(profile: Profile): number {
  const m = profile.heightCm / 100;
  return m > 0 ? profile.weightKg / (m * m) : 0;
}

export function bmiBand(value: number): string {
  if (value < 18.5) return 'Underweight';
  if (value < 25) return 'Healthy range';
  if (value < 30) return 'Overweight';
  return 'Obese range';
}

/** Standard MET equation: kcal = MET × 3.5 × kg / 200 × minutes. */
export function exerciseBurn(met: number, weightKg: number, minutes: number): number {
  return Math.round((met * 3.5 * weightKg) / 200 * minutes);
}

export interface Macro {
  kcal: number;
  p: number;
  c: number;
  f: number;
  fiber: number;
}

export const EMPTY_MACRO: Macro = { kcal: 0, p: 0, c: 0, f: 0, fiber: 0 };

/**
 * Scale an already-logged snapshot to a new portion.
 * The entry owns its nutrition, so this never re-reads a food or recipe that
 * may have changed since it was logged.
 */
export function scaleSnapshot(
  snapshot: { kcal: number; p: number; c: number; f: number; fiber: number },
  fromGrams: number,
  toGrams: number
): Macro {
  if (!(fromGrams > 0) || !(toGrams > 0)) return { ...snapshot };
  const k = toGrams / fromGrams;
  return {
    kcal: Math.round(snapshot.kcal * k),
    p: Math.round(snapshot.p * k * 10) / 10,
    c: Math.round(snapshot.c * k * 10) / 10,
    f: Math.round(snapshot.f * k * 10) / 10,
    fiber: Math.round(snapshot.fiber * k * 10) / 10,
  };
}

/** Scale per-100 g values to a portion. */
export function scaleFood(
  food: { kcal: number; p: number; c: number; f: number; fiber: number },
  gramsValue: number
): Macro {
  const k = gramsValue / 100;
  return {
    kcal: Math.round(food.kcal * k),
    p: Math.round(food.p * k * 10) / 10,
    c: Math.round(food.c * k * 10) / 10,
    f: Math.round(food.f * k * 10) / 10,
    fiber: Math.round(food.fiber * k * 10) / 10,
  };
}

