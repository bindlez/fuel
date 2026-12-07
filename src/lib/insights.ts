/**
 * Local insights: eight pure rules over data the app already stores.
 * No model, no network, no randomness — each rule either has enough evidence
 * to say one sentence with numbers or returns nothing at all.
 */

import { addDays, fromKey } from './date';
import { grams as fmtG, kcal as fmtKcal, kgToLb } from './format';
import { withinCalorieTarget } from './nutrition';
import { weightTrend } from './trend';

export type InsightTone = 'good' | 'watch' | 'info';

export interface Insight {
  id: string;
  tone: InsightTone;
  text: string;
}

export interface InsightInput {
  today: string;
  entries: Array<{ date: string; kcal: number; p: number; fiber: number }>;
  weights: Array<{ date: string; kg: number }>;
  workouts: Array<{ date: string }>;
  strength: Array<{ date: string }>;
  vitals: Array<{ date: string; restingHr?: number }>;
  target: { kcal: number; protein: number; fiber: number };
  units: 'metric' | 'imperial';
}

interface DayTotals {
  kcal: number;
  p: number;
  fiber: number;
}

type DailyMap = Map<string, DayTotals>;

function inWindow(date: string, today: string, days: number): boolean {
  return date <= today && date >= addDays(today, -(days - 1));
}

function totalsInWindow(entries: InsightInput['entries'], today: string, days: number): DailyMap {
  const map: DailyMap = new Map();
  for (const entry of entries) {
    if (!inWindow(entry.date, today, days)) continue;
    const current = map.get(entry.date);
    if (current) {
      current.kcal += entry.kcal;
      current.p += entry.p;
      current.fiber += entry.fiber;
    } else {
      map.set(entry.date, { kcal: entry.kcal, p: entry.p, fiber: entry.fiber });
    }
  }
  return map;
}

function average(days: DailyMap, pick: (totals: DayTotals) => number): number {
  if (!days.size) return 0;
  let sum = 0;
  for (const totals of days.values()) sum += pick(totals);
  return sum / days.size;
}

function formatWeight(kg: number, units: InsightInput['units']): string {
  return units === 'imperial'
    ? `${kgToLb(kg).toFixed(1)} lb`
    : `${kg.toFixed(1)} kg`;
}

/* ----------------------------------------------------------------- rules -- */

/** Days within 10% of the calorie target, counted over logged days only. */
function calorieRule(days: DailyMap, input: InsightInput): Insight | null {
  const target = input.target.kcal;
  if (!(target > 0) || days.size < 5) return null;
  let onTarget = 0;
  for (const totals of days.values()) {
    if (withinCalorieTarget(totals.kcal, target)) onTarget += 1;
  }
  const ratio = onTarget / days.size;
  return {
    id: 'calories',
    tone: ratio >= 0.7 ? 'good' : ratio <= 0.35 ? 'watch' : 'info',
    text: `Within 10% of your calorie target on ${onTarget} of ${days.size} logged days.`,
  };
}

function proteinRule(days: DailyMap, input: InsightInput): Insight | null {
  const target = input.target.protein;
  if (!(target > 0) || days.size < 5) return null;
  const avg = average(days, (totals) => totals.p);
  let hit = 0;
  for (const totals of days.values()) if (totals.p >= target) hit += 1;
  return {
    id: 'protein',
    tone: hit / days.size >= 0.6 ? 'good' : avg < target * 0.8 ? 'watch' : 'info',
    text: `Protein averaged ${fmtG(avg)} g against a ${target} g target — ${hit} of ${days.size} days reached it.`,
  };
}

function fibreRule(days: DailyMap, input: InsightInput): Insight | null {
  const target = input.target.fiber;
  if (!(target > 0) || days.size < 5) return null;
  const avg = average(days, (totals) => totals.fiber);
  return {
    id: 'fibre',
    tone: avg >= target ? 'good' : avg < target * 0.7 ? 'watch' : 'info',
    text: `Fibre averaged ${fmtG(avg)} g against a ${fmtG(target)} g target.`,
  };
}

/** Weekend intake against weekdays, with a minimum on both sides. */
function weekendRule(days: DailyMap): Insight | null {
  let weekend = 0;
  let weekendDays = 0;
  let weekday = 0;
  let weekdayDays = 0;
  for (const [date, totals] of days) {
    const day = fromKey(date).getDay();
    if (day === 0 || day === 6) {
      weekend += totals.kcal;
      weekendDays += 1;
    } else {
      weekday += totals.kcal;
      weekdayDays += 1;
    }
  }
  if (weekendDays < 4 || weekdayDays < 6) return null;
  const weekendAvg = weekend / weekendDays;
  const weekdayAvg = weekday / weekdayDays;
  const delta = Math.round(weekendAvg - weekdayAvg);
  if (Math.abs(delta) < 100) {
    return {
      id: 'weekend',
      tone: 'good',
      text: 'Weekends and weekdays average within 100 kcal of each other.',
    };
  }
  return {
    id: 'weekend',
    tone: delta >= 250 ? 'watch' : 'info',
    text:
      delta > 0
        ? `Weekends run about ${fmtKcal(delta)} kcal above weekdays.`
        : `Weekends run about ${fmtKcal(-delta)} kcal below weekdays.`,
  };
}

/** Logging frequency over the last 4 weeks against the 4 weeks before. */
function consistencyRule(input: InsightInput): Insight | null {
  const current = new Set<string>();
  const previous = new Set<string>();
  for (const entry of input.entries) {
    if (!entry.date) continue;
    if (inWindow(entry.date, input.today, 28)) current.add(entry.date);
    else if (
      entry.date >= addDays(input.today, -55) &&
      entry.date <= addDays(input.today, -28)
    ) {
      previous.add(entry.date);
    }
  }
  // A first month has nothing to compare against.
  if (current.size < 4 || previous.size < 4) return null;
  const now = current.size / 4;
  const before = previous.size / 4;
  return {
    id: 'consistency',
    tone: now >= before ? 'good' : before - now >= 0.75 ? 'watch' : 'info',
    text: `${now.toFixed(1)} logged days a week over the last 4 weeks, against ${before.toFixed(1)} in the 4 weeks before.`,
  };
}

/** Flat scale weight while running a deficit is worth naming, not diagnosing. */
function weightRule(days: DailyMap, input: InsightInput): Insight | null {
  const trend = weightTrend(input.weights, 28, input.today);
  if (!trend.last || trend.points.length < 4 || trend.spanDays < 21) return null;
  if (trend.perWeek === null || Math.abs(trend.perWeek) >= 0.1) return null;
  if (days.size < 10 || !(input.target.kcal > 0)) return null;
  const avgIntake = average(days, (totals) => totals.kcal);
  const gap = Math.round(input.target.kcal - avgIntake);
  if (Math.abs(gap) < 150) return null;
  const weeks = Math.max(1, Math.round(trend.spanDays / 7));
  const values = trend.points.map((point) => point.kg);
  const range = Math.max(0.1, Math.max(...values) - Math.min(...values));
  const band = formatWeight(range, input.units);
  return {
    id: 'weight',
    tone: 'info',
    text: `Weight stayed within a ${band} range over ${weeks} weeks while intake averaged ${fmtKcal(Math.abs(gap))} kcal ${gap > 0 ? 'under' : 'over'} target.`,
  };
}

function trainingRule(input: InsightInput): Insight | null {
  const sessions = [
    ...input.strength.map((session) => session.date),
    ...input.workouts.map((workout) => workout.date),
  ].filter((date) => inWindow(date, input.today, 28));
  const strength = input.strength.filter((session) => inWindow(session.date, input.today, 28)).length;
  if (!sessions.length) {
    // Only mention a blank month when there is a diary to be blank next to.
    if (!input.entries.some((entry) => inWindow(entry.date, input.today, 28))) return null;
    return {
      id: 'training',
      tone: 'watch',
      text: 'No strength or cardio logged in the last 4 weeks.',
    };
  }
  return {
    id: 'training',
    tone: sessions.length >= 8 ? 'good' : 'info',
    text: `${sessions.length} ${sessions.length === 1 ? 'session' : 'sessions'} in the last 4 weeks — ${strength} strength, ${sessions.length - strength} cardio.`,
  };
}

/** Latest resting heart rate against the readings before the last week. */
function restingHrRule(input: InsightInput): Insight | null {
  const readings = input.vitals
    .filter(
      (log) =>
        typeof log.restingHr === 'number' &&
        Number.isFinite(log.restingHr) &&
        inWindow(log.date, input.today, 28)
    )
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  if (readings.length < 4) return null;
  const latest = readings[readings.length - 1];
  const older = readings.filter((log) => log.date <= addDays(latest.date, -7));
  if (older.length < 3) return null;
  const averageHr =
    older.reduce((sum, log) => sum + (log.restingHr as number), 0) / older.length;
  const delta = Math.round((latest.restingHr as number) - averageHr);
  if (Math.abs(delta) < 2) return null;
  return {
    id: 'resting-hr',
    tone: 'info',
    text: `Resting heart rate is ${latest.restingHr} bpm, ${delta < 0 ? 'down' : 'up'} ${Math.abs(delta)} from your recent average.`,
  };
}

/**
 * Run every rule and keep the ones with enough evidence, in a fixed order so
 * the card does not reshuffle between renders.
 */
export function buildInsights(input: InsightInput): Insight[] {
  const days14 = totalsInWindow(input.entries, input.today, 14);
  const days28 = totalsInWindow(input.entries, input.today, 28);
  return [
    calorieRule(days14, input),
    proteinRule(days14, input),
    fibreRule(days14, input),
    weekendRule(days28),
    consistencyRule(input),
    weightRule(days28, input),
    trainingRule(input),
    restingHrRule(input),
  ].filter((insight): insight is Insight => insight !== null);
}
