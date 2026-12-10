/**
 * Weekly training volume by muscle group. Pure arithmetic over logged sets:
 * each completed set counts once for its exercise's primary group, so the
 * number is a floor, never an estimate of secondary muscle work.
 */
import { EXERCISE_BY_ID, EXERCISES, type MuscleGroup } from '../data/exercises';
import { addDays } from './date';

export type VolumeGroup = MuscleGroup | 'Other';

/** Stable display order, independent of how much each group was trained. */
export const GROUP_ORDER: VolumeGroup[] = [
  'Chest',
  'Back',
  'Shoulders',
  'Arms',
  'Legs',
  'Glutes',
  'Core',
  'Other',
];

/** Common hypertrophy range in working sets per muscle per week. */
export const SET_TARGET_MIN = 10;
export const SET_TARGET_MAX = 20;

export type VolumeBand = 'low' | 'in-range' | 'high';

export function volumeBand(sets: number): VolumeBand {
  if (!Number.isFinite(sets) || sets < SET_TARGET_MIN) return 'low';
  return sets > SET_TARGET_MAX ? 'high' : 'in-range';
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function normaliseName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

let nameToGroup: Map<string, MuscleGroup> | null = null;

function groupByName(): Map<string, MuscleGroup> {
  if (!nameToGroup) {
    nameToGroup = new Map();
    for (const exercise of EXERCISES) nameToGroup.set(normaliseName(exercise.name), exercise.group);
  }
  return nameToGroup;
}

/**
 * The library id is the reliable link. A name match keeps sessions imported
 * from another app (or logged before an id existed) in the right group.
 */
export function muscleGroupFor(id: string, name: string): VolumeGroup {
  const known = id ? EXERCISE_BY_ID.get(id) : undefined;
  if (known) return known.group;
  if (name) {
    const byName = groupByName().get(normaliseName(name));
    if (byName) return byName;
  }
  return 'Other';
}

export interface VolumeSet {
  reps: number;
  kg: number;
}

export interface VolumeExercise {
  id: string;
  name: string;
  sets: VolumeSet[];
}

export interface VolumeSession {
  date: string;
  exercises: VolumeExercise[];
}

export interface GroupVolume {
  group: VolumeGroup;
  /** Completed working sets, each counted once for the primary group. */
  sets: number;
  /** reps × kg for the same sets, in kilograms. */
  tonnageKg: number;
}

export interface WeeklyVolume {
  groups: GroupVolume[];
  totalSets: number;
  /** Window length in days that was actually used. */
  days: number;
}

/**
 * Volume for sessions dated inside the last `days` days, ending today.
 * Zero rows stay in the result so an untrained muscle is visible as zero,
 * not as an absent row. Bad dates and sets are ignored.
 */
export function weeklySets(
  sessions: VolumeSession[],
  days: number,
  today: string
): WeeklyVolume {
  const safeDays = Math.max(1, Math.min(90, Math.round(days)));
  const start = addDays(today, -(safeDays - 1));
  const totals = new Map<VolumeGroup, GroupVolume>();
  for (const group of GROUP_ORDER) totals.set(group, { group, sets: 0, tonnageKg: 0 });

  let totalSets = 0;
  for (const session of sessions) {
    if (!session || !DATE_RE.test(session.date)) continue;
    if (session.date < start || session.date > today) continue;
    if (!Array.isArray(session.exercises)) continue;
    for (const exercise of session.exercises) {
      if (!exercise || !Array.isArray(exercise.sets)) continue;
      const group = muscleGroupFor(
        typeof exercise.id === 'string' ? exercise.id : '',
        typeof exercise.name === 'string' ? exercise.name : ''
      );
      const row = totals.get(group);
      if (!row) continue;
      for (const set of exercise.sets) {
        if (!set || typeof set !== 'object') continue;
        if (!Number.isFinite(set.reps) || set.reps <= 0) continue;
        if (!Number.isFinite(set.kg) || set.kg < 0) continue;
        row.sets += 1;
        row.tonnageKg += set.reps * set.kg;
        totalSets += 1;
      }
    }
  }

  for (const row of totals.values()) row.tonnageKg = Math.round(row.tonnageKg);
  return { groups: [...totals.values()], totalSets, days: safeDays };
}
