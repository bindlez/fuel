/**
 * Weekly one-change review. It reads the last completed Monday–Sunday week and
 * returns exactly one small change. It never diagnoses anything or suggests a
 * diet, and it never edits a target: targets follow the user’s profile and
 * manual settings, and a weigh-in can move an automatic target without the coach.
 */
import { addDays, daysBetween, weekStartKey } from '../date';
import { withinCalorieTarget, type Targets } from '../nutrition';
import type { WeeklyChangeCode } from './types';

/** The subset of a diary entry the review needs. */
export interface ReviewEntry {
  date: string;
  meal: string;
  kcal: number;
  p: number;
  fiber: number;
}

export interface WeeklyReviewSignals {
  loggedDays: number;
  targetKcal: number;
  targetProtein: number;
  targetFiber: number;
  avgKcal: number;
  avgProtein: number;
  avgFiber: number;
  /** Logged days within 10% of the calorie target. */
  adherenceDays: number;
  /** Weekend average minus weekday average, in kcal per logged day. */
  weekendDrift: number;
  weekendAvgKcal: number;
  weekdayAvgKcal: number;
  /** Snack calories as a share of all logged calories, 0–1. */
  snackShare: number;
  /** Meals that had at least one entry in the reviewed week. */
  loggedMeals: string[];
  /** The meal furthest from its budget share, when a split was supplied. */
  worstMeal: string | null;
  worstMealAvgKcal: number;
  worstMealShareKcal: number;
}

export interface WeeklyChange {
  code: WeeklyChangeCode;
  title: string;
  detail: string;
  /** The numbers from the log that support this one change. */
  evidence: string;
}

export interface WeeklyReview {
  /** Monday of the completed week being reviewed. */
  week: string;
  /** Sunday that closed the reviewed week. */
  weekEnd: string;
  signals: WeeklyReviewSignals;
  /** Exactly one change, always. */
  change: WeeklyChange;
}

export const WEEKLY_CHANGE_TITLE: Record<WeeklyChangeCode, string> = {
  'log-more': 'Log one meal every day this week',
  weekend: 'Plan one weekend meal',
  protein: 'Add one protein serving at breakfast',
  fibre: 'Add one fibre source to dinner',
  'snack-share': 'Make one snack a sit-down meal',
  adherence: 'Make one meal match the budget',
  'keep-week': 'Change nothing this week',
};

const MIN_LOGGED_DAYS = 3;
const PROTEIN_FLOOR = 0.8;
const FIBRE_FLOOR = 0.75;
const WEEKEND_DRIFT = 0.15;
const SNACK_SHARE = 0.25;
/** A deliberate no-change week needs most logged days close to target. */
const ADHERENCE_FLOOR = 0.8;

function round(value: number): number {
  return Math.round(value);
}

function changeFor(code: WeeklyChangeCode, signals: WeeklyReviewSignals): WeeklyChange {
  const title = WEEKLY_CHANGE_TITLE[code];
  if (code === 'log-more') {
    return {
      code,
      title,
      detail:
        'Pick the meal you are most likely to eat at home and log it, even roughly. Three logged days give the review something to work with before it suggests anything else.',
      evidence: `${signals.loggedDays} of 7 days had food logged.`,
    };
  }
  if (code === 'weekend') {
    return {
      code,
      title,
      detail:
        'Choose one weekend meal in advance and log it before you eat. Keep the rest of the week exactly as it is.',
      evidence: `Weekends averaged ${round(
        signals.weekendAvgKcal
      )} kcal against ${round(signals.weekdayAvgKcal)} kcal on weekdays.`,
    };
  }
  if (code === 'protein') {
    return {
      code,
      title,
      detail:
        'Keep the rest of the day the same and add one protein food you already trust to breakfast. One serving, one week, no new diet.',
      evidence: `Protein averaged ${round(signals.avgProtein)} g against a ${round(
        signals.targetProtein
      )} g target on ${signals.loggedDays} logged ${signals.loggedDays === 1 ? 'day' : 'days'}.`,
    };
  }
  if (code === 'fibre') {
    return {
      code,
      title,
      detail:
        'Add one vegetable, legume or fruit you already eat to dinner. One serving, not a new diet.',
      evidence: `Fibre averaged ${round(signals.avgFiber)} g against a ${round(
        signals.targetFiber
      )} g target.`,
    };
  }
  if (code === 'snack-share') {
    return {
      code,
      title,
      detail:
        'Move the snack you eat most often to the table, on a plate, at a meal time. Keep the amount the same for one week.',
      evidence: `Snacks supplied ${round(signals.snackShare * 100)}% of your calories last week.`,
    };
  }
  if (code === 'adherence') {
    const mealNames = ['breakfast', 'lunch', 'dinner', 'snack'];
    const missingMeals = mealNames.filter((meal) => !signals.loggedMeals.includes(meal));
    const coverageGap = missingMeals.length > 0 && signals.avgKcal < signals.targetKcal;
    const baseEvidence = `${signals.adherenceDays} of ${signals.loggedDays} logged ${
      signals.loggedDays === 1 ? 'day' : 'days'
    } landed within 10% of your ${round(signals.targetKcal)} kcal target; the average was ${round(
      signals.avgKcal
    )} kcal.`;
    if (coverageGap) {
      return {
        code,
        title,
        detail: `${signals.loggedMeals.length} of 4 meal slots ${
          signals.loggedMeals.length === 1 ? 'was' : 'were'
        } logged last week. Make the missing meal the one you bring back to its budget: log it before you eat, one portion. The gap may be unlogged food, not portion size.`,
        evidence: `${baseEvidence} No entries for ${missingMeals.join(', ')}.`,
      };
    }
    const meal = signals.worstMeal
      ? signals.worstMeal[0].toUpperCase() + signals.worstMeal.slice(1)
      : null;
    return {
      code,
      title,
      detail: meal
        ? `${meal} is furthest from its share. Log it before you eat and serve one portion that fits that share. Keep the target exactly as it is.`
        : 'Pick the meal that most often lands over or under its share, and log it before you eat so you can see the portion. Keep the target exactly as it is.',
      evidence: `${baseEvidence}${meal ? ` ${meal} averaged ${round(signals.worstMealAvgKcal)} kcal against a ${round(signals.worstMealShareKcal)} kcal share.` : ''}`,
    };
  }
  return {
    code,
    title,
    detail:
      'Your week was consistent enough that another rule would add noise. Keep the same target and the same routine.',
    evidence: `${signals.adherenceDays} of ${signals.loggedDays} logged ${
      signals.loggedDays === 1 ? 'day' : 'days'
    } landed within 10% of your calorie target.`,
  };
}

/**
 * Review the last completed Monday–Sunday week. The window is fixed for the
 * whole current week, so the offered change does not drift as new food is
 * logged today.
 */
export function weeklyReview(input: {
  today: string;
  entries: ReviewEntry[];
  targets: Targets;
  /** Breakfast/lunch/dinner/snack percentages from Settings, when available. */
  mealSplit?: number[];
}): WeeklyReview {
  const currentWeek = weekStartKey(input.today);
  const weekEnd = addDays(currentWeek, -1);
  const week = weekStartKey(weekEnd);

  const totals = new Map<string, { kcal: number; p: number; fiber: number; snackKcal: number }>();
  for (const entry of input.entries) {
    if (entry.date < week || entry.date > weekEnd) continue;
    if (!Number.isFinite(entry.kcal)) continue;
    const day = totals.get(entry.date) ?? { kcal: 0, p: 0, fiber: 0, snackKcal: 0 };
    day.kcal += Math.max(0, entry.kcal);
    day.p += Math.max(0, entry.p);
    day.fiber += Math.max(0, entry.fiber);
    if (entry.meal === 'snack') day.snackKcal += Math.max(0, entry.kcal);
    totals.set(entry.date, day);
  }

  const loggedDays = totals.size;
  let kcal = 0;
  let protein = 0;
  let fiber = 0;
  let snackKcal = 0;
  let adherenceDays = 0;
  let weekendKcal = 0;
  let weekendDays = 0;
  let weekdayKcal = 0;
  let weekdayDays = 0;
  const mealKcal = new Map<string, number>();

  for (const [date, day] of totals) {
    kcal += day.kcal;
    protein += day.p;
    fiber += day.fiber;
    snackKcal += day.snackKcal;
    if (withinCalorieTarget(day.kcal, input.targets.kcal)) adherenceDays += 1;
    // The window starts on Monday, so index 5 and 6 are Saturday and Sunday.
    if (daysBetween(week, date) >= 5) {
      weekendKcal += day.kcal;
      weekendDays += 1;
    } else {
      weekdayKcal += day.kcal;
      weekdayDays += 1;
    }
  }

  // Meal shares use every entry in the window, so a skipped meal shows up as
  // zero against its share rather than being silently ignored. The average for
  // a meal divides by the days that meal was actually logged: dividing by every
  // logged day makes a rarely logged meal look smaller than it was.
  const mealDates = new Map<string, Set<string>>();
  for (const entry of input.entries) {
    if (entry.date < week || entry.date > weekEnd) continue;
    if (!Number.isFinite(entry.kcal)) continue;
    mealKcal.set(entry.meal, (mealKcal.get(entry.meal) ?? 0) + Math.max(0, entry.kcal));
    const dates = mealDates.get(entry.meal) ?? new Set<string>();
    if (!dates.has(entry.date)) {
      dates.add(entry.date);
      mealDates.set(entry.meal, dates);
    }
  }

  const avgKcal = loggedDays ? kcal / loggedDays : 0;
  const avgProtein = loggedDays ? protein / loggedDays : 0;
  const avgFiber = loggedDays ? fiber / loggedDays : 0;
  const weekendAvgKcal = weekendDays ? weekendKcal / weekendDays : 0;
  const weekdayAvgKcal = weekdayDays ? weekdayKcal / weekdayDays : 0;
  const weekendDrift = weekendDays && weekdayDays ? weekendAvgKcal - weekdayAvgKcal : 0;
  const snackShare = kcal > 0 ? snackKcal / kcal : 0;
  const loggedMeals = ['breakfast', 'lunch', 'dinner', 'snack'].filter((meal) => mealKcal.has(meal));

  let worstMeal: string | null = null;
  let worstMealAvgKcal = 0;
  let worstMealShareKcal = 0;
  const split = input.mealSplit;
  if (loggedDays > 0 && split && split.length >= 4) {
    let worstDistance = 0;
    const meals = ['breakfast', 'lunch', 'dinner', 'snack'];
    meals.forEach((meal, index) => {
      // Only meals with entries can be named. A skipped meal is not a meal
      // that “landed” somewhere; saying it did would be misleading.
      if (!mealKcal.has(meal)) return;
      const share = Math.max(0, input.targets.kcal * (split[index] / 100));
      const average =
        (mealKcal.get(meal) ?? 0) / Math.max(1, mealDates.get(meal)?.size ?? 1);
      const distance = Math.abs(average - share);
      if (distance > worstDistance) {
        worstDistance = distance;
        worstMeal = meal;
        worstMealAvgKcal = average;
        worstMealShareKcal = share;
      }
    });
  }

  const signals: WeeklyReviewSignals = {
    loggedDays,
    targetKcal: input.targets.kcal,
    targetProtein: input.targets.protein,
    targetFiber: input.targets.fiber,
    avgKcal,
    avgProtein,
    avgFiber,
    adherenceDays,
    weekendDrift,
    weekendAvgKcal,
    weekdayAvgKcal,
    snackShare,
    loggedMeals,
    worstMeal,
    worstMealAvgKcal,
    worstMealShareKcal,
  };

  let code: WeeklyChangeCode;
  if (loggedDays < MIN_LOGGED_DAYS) code = 'log-more';
  else if (weekendDays >= 2 && weekdayDays >= 2 && weekendDrift > input.targets.kcal * WEEKEND_DRIFT) {
    code = 'weekend';
  } else if (input.targets.protein > 0 && avgProtein < input.targets.protein * PROTEIN_FLOOR) {
    code = 'protein';
  } else if (input.targets.fiber > 0 && avgFiber < input.targets.fiber * FIBRE_FLOOR) {
    code = 'fibre';
  } else if (snackShare > SNACK_SHARE) {
    code = 'snack-share';
  } else if (loggedDays > 0 && adherenceDays / loggedDays < ADHERENCE_FLOOR) {
    code = 'adherence';
  } else {
    code = 'keep-week';
  }

  return {
    week,
    weekEnd,
    signals,
    change: changeFor(code, signals),
  };
}
