/** Weight trend maths, kept pure so it can be tested without the store. */
import { addDays, daysBetween } from './date';

export interface WeighIn {
  date: string;
  kg: number;
}

export interface WeightTrend {
  points: WeighIn[];
  first: WeighIn | null;
  last: WeighIn | null;
  /** Whole days between the first and last weigh-in. */
  spanDays: number;
  /** Net change in kg, or null when there is not enough data for a trend. */
  change: number | null;
  /** Change in kg per week, or null when there is not enough data. */
  perWeek: number | null;
}

/**
 * A single weigh-in is a reading, not a trend. Require two distinct dates
 * inside the window before reporting change or rate.
 */
export function weightTrend(logs: WeighIn[], days: number, today: string): WeightTrend {
  const start = addDays(today, -Math.max(days, 30));
  const byDate = new Map<string, WeighIn>();
  for (const log of logs) {
    if (log.date < start || log.date > today) continue;
    if (!Number.isFinite(log.kg) || log.kg <= 0) continue;
    byDate.set(log.date, log);
  }
  const points = [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
  const first = points[0] ?? null;
  const last = points[points.length - 1] ?? null;
  const spanDays = first && last ? Math.max(0, daysBetween(first.date, last.date)) : 0;
  const hasTrend = points.length >= 2 && spanDays > 0;
  const change = hasTrend && first && last ? last.kg - first.kg : null;

  return {
    points,
    first,
    last,
    spanDays,
    change,
    perWeek: change !== null && spanDays > 0 ? (change / spanDays) * 7 : null,
  };
}
