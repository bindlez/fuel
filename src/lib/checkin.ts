/**
 * Routine check-in: the latest set for each exercise in a saved routine and
 * the change from the previous session that included it. Pure arithmetic and
 * text over saved sessions; the view owns markup and dates.
 */

import { kg as fmtKg, kgToLb } from './format';

export interface CheckInSet {
  reps: number;
  kg: number;
}

export interface CheckInSessionExercise {
  id: string;
  name: string;
  sets: CheckInSet[];
}

export interface CheckInSession {
  date: string;
  at?: number;
  exercises: CheckInSessionExercise[];
}

export interface CheckInRoutineInput {
  id: string;
  name: string;
  exercises: Array<{ id: string; name: string }>;
}

export interface CheckInLatestSet {
  date: string;
  set: CheckInSet;
  /** 1-based position among the valid sets saved for the exercise. */
  setNumber: number;
  setCount: number;
}

export interface CheckInChange {
  kg: number;
  reps: number;
}

export interface CheckInExerciseResult {
  id: string;
  name: string;
  latest: CheckInLatestSet | null;
  previous: CheckInLatestSet | null;
  change: CheckInChange | null;
}

export interface RoutineCheckIn {
  id: string;
  name: string;
  exercises: CheckInExerciseResult[];
  /** Newest date that contributed a latest set. */
  latestDate: string | null;
}

export type CheckInTone = 'is-up' | 'is-down' | '';

export interface CheckInDeltaText {
  text: string;
  tone: CheckInTone;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function normaliseName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * The library id is the reliable link. A name match keeps a session logged
 * before an id existed, or from a renamed library entry, on the same row.
 */
function sameExercise(
  left: { id: string; name: string },
  right: { id: string; name: string }
): boolean {
  if (left.id && right.id && left.id === right.id) return true;
  const leftName = normaliseName(left.name);
  return leftName.length > 0 && leftName === normaliseName(right.name);
}

function validSet(set: CheckInSet | undefined): set is CheckInSet {
  return (
    !!set &&
    Number.isFinite(set.kg) &&
    set.kg >= 0 &&
    Number.isFinite(set.reps) &&
    set.reps > 0
  );
}

/** Newest first; same-day sessions use `at`, then the later array entry. */
function newestFirst(sessions: CheckInSession[]): CheckInSession[] {
  return sessions
    .map((session, index) => ({ session, index }))
    .filter(
      ({ session }) =>
        !!session &&
        typeof session.date === 'string' &&
        DATE_RE.test(session.date) &&
        Array.isArray(session.exercises)
    )
    .sort((a, b) => {
      const byDate = b.session.date.localeCompare(a.session.date);
      if (byDate) return byDate;
      const aAt = Number.isFinite(a.session.at) ? a.session.at! : 0;
      const bAt = Number.isFinite(b.session.at) ? b.session.at! : 0;
      return bAt - aAt || b.index - a.index;
    })
    .map(({ session }) => session);
}

/**
 * The final valid set for one exercise in one session. If a session carries
 * the exercise twice, the two blocks read as one list so the last set wins.
 */
function lastSetFor(
  session: CheckInSession,
  exercise: { id: string; name: string }
): CheckInLatestSet | null {
  const sets: CheckInSet[] = [];
  for (const candidate of session.exercises) {
    if (!candidate || !sameExercise(candidate, exercise)) continue;
    if (!Array.isArray(candidate.sets)) continue;
    for (const set of candidate.sets) {
      if (validSet(set)) sets.push({ reps: set.reps, kg: set.kg });
    }
  }
  if (!sets.length) return null;
  return {
    date: session.date,
    set: sets[sets.length - 1],
    setNumber: sets.length,
    setCount: sets.length,
  };
}

/**
 * One result per routine, in the order given. An exercise uses the latest
 * session that includes it and the session before that which does too, so a
 * skipped exercise does not erase its comparison. Bad dates and zero-rep sets
 * are ignored rather than shown as a false change.
 */
export function routineCheckIns(
  routines: CheckInRoutineInput[],
  sessions: CheckInSession[]
): RoutineCheckIn[] {
  const ordered = newestFirst(sessions);
  const results: RoutineCheckIn[] = [];

  for (const routine of routines) {
    if (!routine || !Array.isArray(routine.exercises)) continue;
    const exercises: CheckInExerciseResult[] = [];

    for (const exercise of routine.exercises) {
      if (!exercise || typeof exercise.name !== 'string' || !exercise.name.trim()) continue;
      const picks: CheckInLatestSet[] = [];
      for (const session of ordered) {
        const pick = lastSetFor(session, exercise);
        if (!pick) continue;
        picks.push(pick);
        if (picks.length === 2) break;
      }
      const latest = picks[0] ?? null;
      const previous = picks[1] ?? null;
      exercises.push({
        id: typeof exercise.id === 'string' ? exercise.id : '',
        name: exercise.name.trim(),
        latest,
        previous,
        change:
          latest && previous
            ? {
                kg: round1(latest.set.kg - previous.set.kg),
                reps: Math.round(latest.set.reps - previous.set.reps),
              }
            : null,
      });
    }

    if (!exercises.length) continue;
    let latestDate: string | null = null;
    for (const exercise of exercises) {
      if (exercise.latest && (!latestDate || exercise.latest.date > latestDate)) {
        latestDate = exercise.latest.date;
      }
    }
    results.push({
      id: typeof routine.id === 'string' ? routine.id : '',
      name: routine.name.trim() || 'My routine',
      exercises,
      latestDate,
    });
  }

  return results;
}

/**
 * One text line for a row's change. The stored change is already rounded to
 * one decimal, so this only converts units and chooses the sign and tone.
 */
export function formatCheckInDelta(
  entry: CheckInExerciseResult,
  imperial: boolean
): CheckInDeltaText {
  if (!entry.latest) return { text: '', tone: '' };
  if (!entry.previous || !entry.change) return { text: 'first check-in', tone: '' };
  const weight = entry.change.kg;
  const reps = entry.change.reps;
  if (weight === 0 && reps === 0) return { text: 'no change', tone: '' };
  const parts: string[] = [];
  if (weight !== 0) {
    const shown = imperial ? Math.round(kgToLb(weight) * 10) / 10 : weight;
    parts.push(`${shown > 0 ? '+' : '−'}${fmtKg(Math.abs(shown))} ${imperial ? 'lb' : 'kg'}`);
  }
  if (reps !== 0) {
    parts.push(
      `${reps > 0 ? '+' : '−'}${Math.abs(reps)} ${Math.abs(reps) === 1 ? 'rep' : 'reps'}`
    );
  }
  const up = weight > 0 || (weight === 0 && reps > 0);
  return { text: parts.join(' · '), tone: up ? 'is-up' : 'is-down' };
}
