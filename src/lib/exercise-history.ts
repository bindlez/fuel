/**
 * Per-exercise strength history. Pure functions over logged sessions, so the
 * sheet stays presentational and the arithmetic is easy to test.
 *
 * A "top set" is the heaviest completed set (ties go to more reps). Estimated
 * 1RM is the best Epley estimate from any set in that session, and volume is
 * reps × kg for this exercise only.
 */
import { EXERCISE_BY_ID, epley1RM, exerciseIdentityKey } from '../data/exercises';

/** The home view shows ten sessions: the middle of the requested 8–12. */
export const EXERCISE_HISTORY_LIMIT = 10;

export interface HistorySet {
  reps: number;
  kg: number;
}

export interface HistoryExercise {
  id?: string;
  name: string;
  sets: HistorySet[];
}

export interface HistorySession {
  date: string;
  name?: string;
  at?: number;
  exercises: HistoryExercise[];
}

export interface ExerciseHistoryRow {
  date: string;
  sessionName: string;
  topSet: HistorySet;
  e1rm: number;
  volume: number;
  sets: number;
}

export interface ExerciseHistoryOption {
  key: string;
  exerciseId: string;
  name: string;
  lastDate: string;
}

export interface ExerciseHistoryTrend {
  delta: number;
  /** Weighted sessions used for the comparison. */
  sessions: number;
}

/** Use the same id-or-library-name identity as personal bests and check-in. */
export const exerciseHistoryKey = exerciseIdentityKey;

function knownExercise(key: string): { id: string; name: string } | undefined {
  return key.startsWith('id:') ? EXERCISE_BY_ID.get(key.slice(3)) : undefined;
}

function orderedSessions(sessions: HistorySession[]): HistorySession[] {
  return [...sessions]
    .filter((session) => session && typeof session.date === 'string' && Array.isArray(session.exercises))
    .sort((a, b) =>
      a.date === b.date ? (b.at ?? 0) - (a.at ?? 0) : b.date.localeCompare(a.date)
    );
}

function usableSets(exercise: HistoryExercise): HistorySet[] {
  if (!exercise || !Array.isArray(exercise.sets)) return [];
  return exercise.sets.filter(
    (set) =>
      set &&
      Number.isFinite(set.reps) &&
      set.reps > 0 &&
      Number.isFinite(set.kg) &&
      set.kg >= 0
  );
}

function matchingExercises(session: HistorySession, key: string): HistoryExercise[] {
  return session.exercises.filter(
    (exercise) => exercise && exerciseHistoryKey(exercise) === key
  );
}

/**
 * Exercises with at least one usable set, most recently trained first. This
 * drives the picker and includes bodyweight movements, which have no load.
 */
export function exerciseHistoryOptions(sessions: HistorySession[]): ExerciseHistoryOption[] {
  const byKey = new Map<string, ExerciseHistoryOption>();
  for (const session of orderedSessions(sessions)) {
    const seen = new Set<string>();
    for (const exercise of session.exercises) {
      if (!exercise || typeof exercise.name !== 'string' || !exercise.name.trim()) continue;
      if (!usableSets(exercise).length) continue;
      const key = exerciseHistoryKey(exercise);
      if (seen.has(key)) continue;
      seen.add(key);
      if (!byKey.has(key)) {
        const known = knownExercise(key);
        byKey.set(key, {
          key,
          exerciseId: known?.id ?? (typeof exercise.id === 'string' ? exercise.id.trim() : ''),
          name: known?.name ?? exercise.name.trim(),
          lastDate: session.date,
        });
      }
    }
  }
  return [...byKey.values()].sort(
    (a, b) => b.lastDate.localeCompare(a.lastDate) || a.name.localeCompare(b.name)
  );
}

/**
 * The newest `limit` sessions that contain the selected exercise, newest
 * first. Duplicate entries for the same exercise in one session are combined.
 */
export function exerciseHistory(
  sessions: HistorySession[],
  key: string,
  limit = EXERCISE_HISTORY_LIMIT
): ExerciseHistoryRow[] {
  const requested = Number.isFinite(limit) ? Math.floor(limit) : EXERCISE_HISTORY_LIMIT;
  const max = Math.max(1, Math.min(100, requested));
  const rows: ExerciseHistoryRow[] = [];
  for (const session of orderedSessions(sessions)) {
    const matches = matchingExercises(session, key);
    if (!matches.length) continue;
    const sets = matches.flatMap((exercise) => usableSets(exercise));
    if (!sets.length) continue;

    let topSet = sets[0];
    let e1rm = 0;
    let volume = 0;
    for (const set of sets) {
      if (set.kg > topSet.kg || (set.kg === topSet.kg && set.reps > topSet.reps)) topSet = set;
      e1rm = Math.max(e1rm, epley1RM(set.kg, set.reps));
      volume += set.reps * set.kg;
    }
    rows.push({
      date: session.date,
      sessionName: session.name?.trim() || 'Workout',
      topSet: { reps: topSet.reps, kg: topSet.kg },
      e1rm,
      volume: Math.round(volume),
      sets: sets.length,
    });
    if (rows.length >= max) break;
  }
  return rows;
}

/**
 * Change from the oldest to the newest weighted session in the displayed
 * window. Bodyweight-only sessions do not have a load estimate, so they are
 * left out of the comparison.
 */
export function exerciseHistoryTrend(rows: ExerciseHistoryRow[]): ExerciseHistoryTrend | null {
  const weighted = [...rows].reverse().filter((row) => row.e1rm > 0);
  if (weighted.length < 2) return null;
  const from = weighted[0].e1rm;
  const to = weighted[weighted.length - 1].e1rm;
  return {
    delta: Math.round((to - from) * 10) / 10,
    sessions: weighted.length,
  };
}
