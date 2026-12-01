/**
 * The store. One plain object in memory, small pure selectors on top.
 * Every mutation updates memory, notifies subscribers and schedules a
 * background write. Nothing here touches the DOM.
 */
import { FOODS, FOOD_BY_ID, type Food } from '../data/foods';
import { uid } from './format';
import { save } from './db';
import { addDays, todayKey } from './date';
import {
  autoTargets,
  scaleFood,
  scaleSnapshot,
  type Macro,
  type Profile,
  type Targets,
  EMPTY_MACRO,
} from './nutrition';
import { buildIndex, type SearchIndex } from './search';
import { recipeFood, type Recipe, type RecipeIngredient } from './recipes';

export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export const MEALS: Meal[] = ['breakfast', 'lunch', 'dinner', 'snack'];

export const MEAL_LABEL: Record<Meal, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
  snack: 'Snacks',
};

export interface Entry extends Macro {
  id: string;
  date: string;
  meal: Meal;
  name: string;
  foodId?: string;
  grams?: number;
  quick?: boolean;
  at: number;
}

export interface Workout {
  id: string;
  date: string;
  name: string;
  minutes: number;
  kcal: number;
}

export interface WeightLog {
  date: string;
  kg: number;
}

export interface Settings {
  profile: Profile;
  /** When false, targets are derived from the profile every read. */
  manual: boolean;
  manualTargets: Targets;
}

export interface AppState {
  version: 1;
  /** Monotonic write timestamp, used to pick the freshest snapshot on load. */
  savedAt?: number;
  entries: Entry[];
  workouts: Workout[];
  weights: WeightLog[];
  favorites: string[];
  customFoods: Food[];
  recipes: Recipe[];
  settings: Settings;
  onboarded: boolean;
}

const DEFAULT_PROFILE: Profile = {
  sex: 'male',
  age: 30,
  heightCm: 175,
  weightKg: 75,
  activity: 'moderate',
  goal: 'maintain',
  rateKgPerWeek: 0.5,
  units: 'metric',
};

function defaultSettings(): Settings {
  return {
    profile: { ...DEFAULT_PROFILE },
    manual: false,
    manualTargets: autoTargets(DEFAULT_PROFILE),
  };
}

export function emptyState(): AppState {
  return {
    version: 1,
    savedAt: 0,
    entries: [],
    workouts: [],
    weights: [],
    favorites: [],
    customFoods: [],
    recipes: [],
    settings: defaultSettings(),
    onboarded: false,
  };
}

let state: AppState = emptyState();
const listeners = new Set<() => void>();

export function getState(): AppState {
  return state;
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function commit(options?: { silent?: boolean }): void {
  boostsCache = null;
  state.savedAt = Date.now();
  save(state);
  if (!options?.silent) for (const listener of listeners) listener();
}

function num(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

/** Accept only well-formed data; fill gaps from defaults. */
export function migrate(raw: unknown): AppState {
  const base = emptyState();
  if (!raw || typeof raw !== 'object') return base;
  const data = raw as Partial<AppState>;
  const profile = { ...DEFAULT_PROFILE, ...(data.settings?.profile ?? {}) };
  profile.age = num(profile.age, DEFAULT_PROFILE.age, 13, 100);
  profile.heightCm = num(profile.heightCm, DEFAULT_PROFILE.heightCm, 100, 250);
  profile.weightKg = num(profile.weightKg, DEFAULT_PROFILE.weightKg, 30, 400);
  profile.rateKgPerWeek = num(profile.rateKgPerWeek, DEFAULT_PROFILE.rateKgPerWeek, 0.1, 1);
  if (!['female', 'male'].includes(profile.sex)) profile.sex = DEFAULT_PROFILE.sex;
  if (!['sedentary', 'light', 'moderate', 'high', 'athlete'].includes(profile.activity)) {
    profile.activity = DEFAULT_PROFILE.activity;
  }
  if (!['lose', 'maintain', 'gain'].includes(profile.goal)) profile.goal = DEFAULT_PROFILE.goal;
  if (!['metric', 'imperial'].includes(profile.units)) profile.units = DEFAULT_PROFILE.units;

  const auto = autoTargets(profile);
  const manual = data.settings?.manualTargets;
  const settings: Settings = {
    profile,
    manual: Boolean(data.settings?.manual),
    manualTargets: {
      kcal: num(manual?.kcal, auto.kcal, 800, 8000),
      protein: num(manual?.protein, auto.protein, 0, 500),
      carbs: num(manual?.carbs, auto.carbs, 0, 1000),
      fat: num(manual?.fat, auto.fat, 0, 400),
      fiber: num(manual?.fiber, auto.fiber, 0, 200),
    },
  };

  const customFoods = Array.isArray(data.customFoods)
    ? data.customFoods.filter(isFood).map(sanitizeFood)
    : [];
  const customIds = new Set(customFoods.map((food) => food.id));
  // An unresolvable recipe cannot be logged, so an ingredient must point at a
  // built-in or a custom food carried in the same payload.
  const recipes = Array.isArray(data.recipes)
    ? dedupeRecipes(
        data.recipes
          .filter(isRecipe)
          .map(sanitizeRecipe)
          .map((recipe) => ({
            ...recipe,
            ingredients: recipe.ingredients.filter(
              (item) => FOOD_BY_ID.has(item.foodId) || customIds.has(item.foodId)
            ),
          }))
          .filter((recipe) => recipe.ingredients.length > 0)
      )
    : [];

  return {
    version: 1,
    savedAt: num((data as { savedAt?: unknown }).savedAt, 0, 0, Number.MAX_SAFE_INTEGER),
    entries: Array.isArray(data.entries) ? data.entries.filter(isEntry).map(sanitizeEntry) : [],
    workouts: Array.isArray(data.workouts) ? data.workouts.filter(isWorkout).map(sanitizeWorkout) : [],
    weights: dedupeWeights(
      Array.isArray(data.weights) ? data.weights.filter(isWeight).map(sanitizeWeight) : []
    ),
    favorites: Array.isArray(data.favorites) ? data.favorites.filter((id) => typeof id === 'string') : [],
    customFoods,
    recipes,
    settings,
    onboarded: Boolean(data.onboarded),
  };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isDate(value: unknown): value is string {
  return typeof value === 'string' && DATE_RE.test(value);
}

function isEntry(value: unknown): value is Entry {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Entry;
  return (
    typeof entry.id === 'string' &&
    isDate(entry.date) &&
    typeof entry.name === 'string' &&
    entry.name.trim().length > 0 &&
    Number.isFinite(entry.kcal) &&
    MEALS.includes(entry.meal)
  );
}

function isWorkout(value: unknown): value is Workout {
  if (!value || typeof value !== 'object') return false;
  const workout = value as Workout;
  return (
    typeof workout.id === 'string' &&
    isDate(workout.date) &&
    typeof workout.name === 'string' &&
    Number.isFinite(workout.kcal)
  );
}

function isWeight(value: unknown): value is WeightLog {
  if (!value || typeof value !== 'object') return false;
  const log = value as WeightLog;
  return isDate(log.date) && Number.isFinite(log.kg) && log.kg > 0;
}

function sanitizeEntry(entry: Entry): Entry {
  return {
    ...entry,
    kcal: num(entry.kcal, 0, 0, 100_000),
    p: num(entry.p, 0, 0, 10_000),
    c: num(entry.c, 0, 0, 10_000),
    f: num(entry.f, 0, 0, 10_000),
    fiber: num(entry.fiber, 0, 0, 10_000),
    grams: entry.grams === undefined ? undefined : num(entry.grams, 0, 0, 100_000),
    at: num(entry.at, 0, 0, Number.MAX_SAFE_INTEGER),
  };
}

function sanitizeWorkout(workout: Workout): Workout {
  return {
    ...workout,
    minutes: num(workout.minutes, 0, 0, 1440),
    kcal: num(workout.kcal, 0, 0, 100_000),
  };
}

function sanitizeWeight(log: WeightLog): WeightLog {
  return { ...log, kg: num(log.kg, 0, 0, 500) };
}

function isFood(value: unknown): value is Food {
  if (!value || typeof value !== 'object') return false;
  const food = value as Food;
  return (
    typeof food.id === 'string' &&
    typeof food.name === 'string' &&
    food.name.trim().length > 0 &&
    Number.isFinite(food.kcal)
  );
}

function sanitizeFood(food: Food): Food {
  return {
    id: food.id,
    name: food.name.trim().slice(0, 80),
    kcal: num(food.kcal, 0, 0, 10_000),
    p: num(food.p, 0, 0, 1_000),
    c: num(food.c, 0, 0, 1_000),
    f: num(food.f, 0, 0, 1_000),
    fiber: num(food.fiber, 0, 0, 1_000),
    // A portion cannot be zero-length: the sheet divides by these.
    sg: num(food.sg, 100, 1, 5_000),
    sl: typeof food.sl === 'string' && food.sl.trim() ? food.sl.trim().slice(0, 40) : '100 g',
    cat: 'snacks',
  };
}

function isRecipe(value: unknown): value is Recipe {
  if (!value || typeof value !== 'object') return false;
  const recipe = value as Recipe;
  return (
    typeof recipe.id === 'string' &&
    recipe.id.length > 0 &&
    typeof recipe.name === 'string' &&
    recipe.name.trim().length > 0 &&
    Number.isFinite(recipe.servings) &&
    Array.isArray(recipe.ingredients)
  );
}

function sanitizeRecipe(recipe: Recipe): Recipe {
  const merged = new Map<string, number>();
  for (const item of recipe.ingredients.slice(0, 100)) {
    if (!item || typeof item.foodId !== 'string' || !item.foodId) continue;
    const gramsValue = num(item.grams, 0, 0, 5_000);
    if (gramsValue <= 0) continue;
    const foodId = item.foodId.slice(0, 80);
    merged.set(foodId, Math.min(5_000, (merged.get(foodId) ?? 0) + gramsValue));
  }
  return {
    id: recipe.id.startsWith('recipe-') ? recipe.id.slice(0, 80) : `recipe-${recipe.id}`.slice(0, 80),
    name: recipe.name.trim().slice(0, 80) || 'Recipe',
    servings: Math.round(num(recipe.servings, 1, 1, 100)),
    ingredients: [...merged].map(([foodId, grams]) => ({ foodId, grams })),
    createdAt: num(recipe.createdAt, 0, 0, Number.MAX_SAFE_INTEGER),
  };
}

function dedupeRecipes(recipes: Recipe[]): Recipe[] {
  const byId = new Map<string, Recipe>();
  for (const recipe of recipes) byId.set(recipe.id, recipe);
  return [...byId.values()].slice(0, 500);
}

function dedupeWeights(logs: WeightLog[]): WeightLog[] {
  const byDate = new Map<string, WeightLog>();
  for (const log of logs) byDate.set(log.date, log);
  return [...byDate.values()];
}

export function hydrate(loaded: unknown): void {
  state = migrate(loaded);
  boostsCache = null;
  invalidateFoods();
  for (const listener of listeners) listener();
}

/* ---------------------------------------------------------------- foods -- */

let indexCache: SearchIndex | null = null;
let foodsCache: Food[] | null = null;
let recipeMapCache: Map<string, Food> | null = null;

/** Ingredients are foods, custom foods and built-ins — never another recipe. */
function ingredientFood(id: string): Food | undefined {
  return state.customFoods.find((food) => food.id === id) ?? FOOD_BY_ID.get(id);
}

function recipeMap(): Map<string, Food> {
  if (!recipeMapCache) {
    const map = new Map<string, Food>();
    for (const recipe of state.recipes) {
      const food = recipeFood(recipe, ingredientFood);
      if (food) map.set(food.id, food);
    }
    recipeMapCache = map;
  }
  return recipeMapCache;
}

function invalidateFoods(): void {
  indexCache = null;
  foodsCache = null;
  recipeMapCache = null;
}

/** Recipes first, then custom foods, then the starter database. Cached. */
export function allFoods(): Food[] {
  if (foodsCache) return foodsCache;
  const recipes = recipeMap();
  foodsCache =
    recipes.size || state.customFoods.length
      ? [...recipes.values(), ...state.customFoods, ...FOODS]
      : FOODS;
  return foodsCache;
}

export function foodIndex(): SearchIndex {
  if (!indexCache) indexCache = buildIndex(allFoods());
  return indexCache;
}

export function findFood(id: string | undefined): Food | undefined {
  if (!id) return undefined;
  return (
    recipeMap().get(id) ??
    state.customFoods.find((food) => food.id === id) ??
    FOOD_BY_ID.get(id)
  );
}

export function recipesAsFoods(): Food[] {
  return [...recipeMap().values()];
}

export function recipeById(id: string): Recipe | undefined {
  return state.recipes.find((recipe) => recipe.id === id);
}

type RecipeInput = { name: string; servings: number; ingredients: RecipeIngredient[] };

function mergeRecipeIngredients(ingredients: RecipeIngredient[]): RecipeIngredient[] {
  const merged = new Map<string, number>();
  for (const item of ingredients) {
    if (!item || !ingredientFood(item.foodId)) continue;
    const gramsValue = Math.round(item.grams);
    if (!Number.isFinite(gramsValue) || gramsValue <= 0) continue;
    merged.set(item.foodId, Math.min(5_000, (merged.get(item.foodId) ?? 0) + gramsValue));
  }
  return [...merged].map(([foodId, grams]) => ({ foodId, grams }));
}

function recipeFromInput(input: RecipeInput, id: string, createdAt: number): Recipe | null {
  const ingredients = mergeRecipeIngredients(input.ingredients);
  if (!ingredients.length) return null;
  return {
    id,
    name: input.name.trim().slice(0, 80) || 'My recipe',
    servings: Math.round(num(input.servings, 1, 1, 100)),
    ingredients,
    createdAt,
  };
}

export function addRecipe(input: RecipeInput): Recipe | null {
  const recipe = recipeFromInput(input, `recipe-${uid()}`, Date.now());
  if (!recipe) return null;
  state.recipes.push(recipe);
  invalidateFoods();
  commit();
  return recipe;
}

export function updateRecipe(id: string, input: RecipeInput): Recipe | null {
  const index = state.recipes.findIndex((recipe) => recipe.id === id);
  if (index < 0) return null;
  const recipe = recipeFromInput(input, id, state.recipes[index].createdAt);
  if (!recipe) return null;
  state.recipes[index] = recipe;
  invalidateFoods();
  commit();
  return recipe;
}

export function removeRecipe(id: string): void {
  const before = state.recipes.length;
  state.recipes = state.recipes.filter((recipe) => recipe.id !== id);
  if (state.recipes.length === before) return;
  state.favorites = state.favorites.filter((foodId) => foodId !== id);
  invalidateFoods();
  commit();
}

/* --------------------------------------------------------------- selectors */

export function targets(): Targets {
  return state.settings.manual
    ? state.settings.manualTargets
    : autoTargets(state.settings.profile);
}

export function entriesForMeal(date: string, meal: Meal): Entry[] {
  return state.entries.filter((entry) => entry.date === date && entry.meal === meal);
}

export function totalsFor(date: string): Macro {
  let kcal = 0;
  let p = 0;
  let c = 0;
  let f = 0;
  let fiber = 0;
  for (const entry of state.entries) {
    if (entry.date !== date) continue;
    kcal += entry.kcal;
    p += entry.p;
    c += entry.c;
    f += entry.f;
    fiber += entry.fiber;
  }
  return { kcal, p, c, f, fiber };
}

export function burnedFor(date: string): number {
  let total = 0;
  for (const workout of state.workouts) if (workout.date === date) total += workout.kcal;
  return total;
}

export function workoutsFor(date: string): Workout[] {
  return state.workouts.filter((workout) => workout.date === date);
}

export function weightsSorted(): WeightLog[] {
  return [...state.weights].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export function latestWeight(): WeightLog | undefined {
  const sorted = weightsSorted();
  return sorted[sorted.length - 1];
}

/** Weight change across the last 7 days of logs. */
export function weeklyWeightChange(): number | null {
  const sorted = weightsSorted();
  if (sorted.length < 2) return null;
  const latest = sorted[sorted.length - 1];
  const cutoff = addDays(latest.date, -7);
  let earliest: WeightLog | null = null;
  for (const log of sorted) if (log.date >= cutoff && log.date < latest.date) earliest = log;
  if (!earliest) return null;
  return latest.kg - earliest.kg;
}

let boostsCache: Map<string, number> | null = null;

/** Usage boost so frequently and recently logged foods rank first. */
export function usageBoosts(): Map<string, number> {
  if (boostsCache) return boostsCache;
  const map = new Map<string, number>();
  const recent = new Map<string, number>();
  const now = Date.now();
  for (const entry of state.entries) {
    if (!entry.foodId) continue;
    map.set(entry.foodId, (map.get(entry.foodId) ?? 0) + 1);
    recent.set(entry.foodId, Math.max(recent.get(entry.foodId) ?? 0, entry.at || 0));
  }
  for (const [id, at] of recent) {
    const days = Math.max(0, (now - at) / 86_400_000);
    const recency = days < 2 ? 24 : days < 7 ? 12 : days < 30 ? 4 : 0;
    map.set(id, (map.get(id) ?? 0) + recency);
  }
  boostsCache = map;
  return map;
}

export function recentFoods(limit = 8): Food[] {
  const seen = new Set<string>();
  const out: Food[] = [];
  for (let i = state.entries.length - 1; i >= 0 && out.length < limit; i--) {
    const entry = state.entries[i];
    if (!entry.foodId || seen.has(entry.foodId)) continue;
    seen.add(entry.foodId);
    const food = findFood(entry.foodId);
    if (food) out.push(food);
  }
  return out;
}

export function favoriteFoods(): Food[] {
  const out: Food[] = [];
  for (const id of state.favorites) {
    const food = findFood(id);
    if (food) out.push(food);
  }
  return out;
}

export function isFavorite(foodId: string): boolean {
  return state.favorites.includes(foodId);
}

/** Consecutive days with at least one entry, ending today (or yesterday). */
export function streak(): number {
  const days = new Set(state.entries.map((entry) => entry.date));
  let cursor = days.has(todayKey()) ? todayKey() : addDays(todayKey(), -1);
  let count = 0;
  while (days.has(cursor) && count < 3650) {
    count++;
    cursor = addDays(cursor, -1);
  }
  return count;
}

export interface DaySeries {
  date: string;
  totals: Macro;
  burned: number;
  logged: boolean;
}

export function series(endKey: string, days: number): DaySeries[] {
  const map = new Map<string, Macro>();
  for (const entry of state.entries) {
    if (entry.date > endKey) continue;
    const current = map.get(entry.date);
    if (current) {
      current.kcal += entry.kcal;
      current.p += entry.p;
      current.c += entry.c;
      current.f += entry.f;
      current.fiber += entry.fiber;
    } else {
      map.set(entry.date, {
        kcal: entry.kcal,
        p: entry.p,
        c: entry.c,
        f: entry.f,
        fiber: entry.fiber,
      });
    }
  }
  const out: DaySeries[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(endKey, -i);
    const totals = map.get(date);
    out.push({
      date,
      totals: totals ?? { ...EMPTY_MACRO },
      burned: burnedFor(date),
      logged: Boolean(totals),
    });
  }
  return out;
}

/* --------------------------------------------------------------- mutations */

export function addEntryFromFood(
  food: Food,
  gramsValue: number,
  date: string,
  meal: Meal
): Entry {
  const macros = scaleFood(food, gramsValue);
  const entry: Entry = {
    id: uid(),
    date,
    meal,
    name: food.name,
    foodId: food.id,
    grams: Math.round(gramsValue),
    at: Date.now(),
    ...macros,
  };
  state.entries.push(entry);
  commit();
  return entry;
}

export function addQuickEntry(
  input: { name: string; kcal: number; p: number; c: number; f: number },
  date: string,
  meal: Meal,
  saveAsFood: boolean
): void {
  const name = input.name.trim() || 'Quick entry';
  const entry: Entry = {
    id: uid(),
    date,
    meal,
    name,
    kcal: Math.max(0, Math.round(input.kcal)),
    p: Math.max(0, input.p),
    c: Math.max(0, input.c),
    f: Math.max(0, input.f),
    fiber: 0,
    quick: true,
    at: Date.now(),
  };
  state.entries.push(entry);
  if (saveAsFood) {
    addCustomFood({ ...input, name, fiber: 0 });
  }
  commit();
}

export function updateEntry(id: string, patch: Partial<Pick<Entry, 'meal' | 'grams' | 'name' | 'kcal'>>): void {
  const entry = state.entries.find((item) => item.id === id);
  if (!entry) return;
  if (patch.meal) entry.meal = patch.meal;
  if (patch.name) entry.name = patch.name;
  if (typeof patch.kcal === 'number') entry.kcal = Math.max(0, Math.round(patch.kcal));

  // A logged entry owns its nutrition snapshot. Changing the portion scales
  // that snapshot; it never re-reads a food or recipe edited since.
  const fromGrams = entry.grams;
  if (fromGrams && fromGrams > 0 && typeof patch.grams === 'number' && patch.grams > 0) {
    const grams = Math.round(patch.grams);
    if (grams !== fromGrams) {
      const scaled = scaleSnapshot(entry, fromGrams, grams);
      entry.kcal = scaled.kcal;
      entry.p = scaled.p;
      entry.c = scaled.c;
      entry.f = scaled.f;
      entry.fiber = scaled.fiber;
    }
    entry.grams = grams;
  }
  commit();
}

export function removeEntry(id: string): void {
  state.entries = state.entries.filter((entry) => entry.id !== id);
  commit();
}

export function restoreEntry(entry: Entry): void {
  if (state.entries.some((item) => item.id === entry.id)) return;
  state.entries.push(entry);
  commit();
}

export function addWorkout(workout: Omit<Workout, 'id'>): void {
  state.workouts.push({ ...workout, id: uid() });
  commit();
}

export function removeWorkout(id: string): void {
  state.workouts = state.workouts.filter((item) => item.id !== id);
  commit();
}

export function setWeight(date: string, kgValue: number): void {
  const value = Math.round(kgValue * 10) / 10;
  if (!Number.isFinite(value) || value <= 0) return;
  const existing = state.weights.find((log) => log.date === date);
  if (existing) existing.kg = value;
  else state.weights.push({ date, kg: value });
  const latest = latestWeight();
  if (latest && date >= latest.date) state.settings.profile.weightKg = value;
  commit();
}

export function removeWeight(date: string): void {
  state.weights = state.weights.filter((log) => log.date !== date);
  commit();
}

export function toggleFavorite(foodId: string): boolean {
  const has = state.favorites.includes(foodId);
  state.favorites = has ? state.favorites.filter((id) => id !== foodId) : [...state.favorites, foodId];
  commit();
  return !has;
}

export function addCustomFood(input: {
  name: string;
  kcal: number;
  p: number;
  c: number;
  f: number;
  fiber: number;
}): Food {
  const food: Food = {
    id: `custom-${uid()}`,
    name: input.name.trim() || 'My food',
    kcal: Math.max(0, input.kcal),
    p: Math.max(0, input.p),
    c: Math.max(0, input.c),
    f: Math.max(0, input.f),
    fiber: Math.max(0, input.fiber),
    sg: 100,
    sl: '100 g',
    cat: 'snacks',
  };
  state.customFoods.push(food);
  invalidateFoods();
  return food;
}

export function updateProfile(patch: Partial<Profile>, silent = false): void {
  Object.assign(state.settings.profile, patch);
  commit({ silent });
}

export function setManualTargets(patch: Partial<Targets>): void {
  state.settings.manualTargets = { ...targets(), ...patch };
  state.settings.manual = true;
  commit({ silent: true });
}

export function setManual(manual: boolean): void {
  if (manual && !state.settings.manual) {
    state.settings.manualTargets = autoTargets(state.settings.profile);
  }
  state.settings.manual = manual;
  commit({ silent: true });
}

export function setOnboarded(value: boolean): void {
  state.onboarded = value;
  commit();
}

export function importState(raw: unknown): void {
  hydrate(raw);
  commit();
}

/** Clear the diary only. Custom foods, recipes, favourites and targets stay. */
export function clearEntries(): void {
  state.entries = [];
  state.workouts = [];
  state.weights = [];
  commit();
}

/* ------------------------------------------------------------ demo content */

export function loadSampleDay(date: string): void {
  // Replace, never append: loading the sample twice must not duplicate the day.
  state.entries = state.entries.filter((entry) => entry.date !== date);
  state.workouts = state.workouts.filter((workout) => workout.date !== date);
  state.weights = state.weights.filter((log) => log.date !== date);

  const foods: [string, number, Meal][] = [
    ['oats-dry', 60, 'breakfast'],
    ['blueberries', 100, 'breakfast'],
    ['whey-protein-powder', 30, 'breakfast'],
    ['chicken-breast-raw', 150, 'lunch'],
    ['white-rice-cooked', 200, 'lunch'],
    ['broccoli', 100, 'lunch'],
    ['olive-oil', 10, 'lunch'],
    ['latte-whole-milk', 350, 'breakfast'],
    ['greek-yogurt-nonfat', 170, 'snack'],
    ['banana', 118, 'snack'],
    ['almonds', 20, 'snack'],
    ['peanut-butter', 30, 'snack'],
    ['salmon-baked', 150, 'dinner'],
    ['sweet-potato-baked', 200, 'dinner'],
  ];
  const now = Date.now();
  foods.forEach(([id, gramsValue, meal], index) => {
    const food = FOOD_BY_ID.get(id);
    if (!food) return;
    const macros = scaleFood(food, gramsValue);
    state.entries.push({
      id: uid(),
      date,
      meal,
      name: food.name,
      foodId: food.id,
      grams: gramsValue,
      at: now - index * 1000,
      ...macros,
    });
  });
  state.workouts.push({
    id: uid(),
    date,
    name: 'Running (10 km/h)',
    minutes: 35,
    kcal: 412,
  });
  state.weights.push({ date, kg: state.settings.profile.weightKg });
  commit();
}

