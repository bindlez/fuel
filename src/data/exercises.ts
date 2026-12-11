/** A compact strength library: enough to log real sessions without a catalogue. */

export type MuscleGroup = 'Chest' | 'Back' | 'Shoulders' | 'Arms' | 'Legs' | 'Core' | 'Glutes';
export type Equipment = 'barbell' | 'dumbbell' | 'cable' | 'machine' | 'bodyweight';

export interface Exercise {
  id: string;
  name: string;
  group: MuscleGroup;
  equipment: Equipment;
}

export const EXERCISES: Exercise[] = [
  { id: 'bench-press', name: 'Bench press', group: 'Chest', equipment: 'barbell' },
  { id: 'incline-press', name: 'Incline dumbbell press', group: 'Chest', equipment: 'dumbbell' },
  { id: 'push-up', name: 'Push-up', group: 'Chest', equipment: 'bodyweight' },
  { id: 'cable-fly', name: 'Cable fly', group: 'Chest', equipment: 'cable' },
  { id: 'deadlift', name: 'Deadlift', group: 'Back', equipment: 'barbell' },
  { id: 'barbell-row', name: 'Barbell row', group: 'Back', equipment: 'barbell' },
  { id: 'lat-pulldown', name: 'Lat pulldown', group: 'Back', equipment: 'cable' },
  { id: 'pull-up', name: 'Pull-up', group: 'Back', equipment: 'bodyweight' },
  { id: 'seated-row', name: 'Seated cable row', group: 'Back', equipment: 'cable' },
  { id: 'overhead-press', name: 'Overhead press', group: 'Shoulders', equipment: 'barbell' },
  { id: 'lateral-raise', name: 'Lateral raise', group: 'Shoulders', equipment: 'dumbbell' },
  { id: 'face-pull', name: 'Face pull', group: 'Shoulders', equipment: 'cable' },
  { id: 'bicep-curl', name: 'Bicep curl', group: 'Arms', equipment: 'dumbbell' },
  { id: 'tricep-pushdown', name: 'Tricep pushdown', group: 'Arms', equipment: 'cable' },
  { id: 'hammer-curl', name: 'Hammer curl', group: 'Arms', equipment: 'dumbbell' },
  { id: 'back-squat', name: 'Back squat', group: 'Legs', equipment: 'barbell' },
  { id: 'front-squat', name: 'Front squat', group: 'Legs', equipment: 'barbell' },
  { id: 'leg-press', name: 'Leg press', group: 'Legs', equipment: 'machine' },
  { id: 'romanian-deadlift', name: 'Romanian deadlift', group: 'Legs', equipment: 'barbell' },
  { id: 'leg-curl', name: 'Leg curl', group: 'Legs', equipment: 'machine' },
  { id: 'calf-raise', name: 'Calf raise', group: 'Legs', equipment: 'machine' },
  { id: 'hip-thrust', name: 'Hip thrust', group: 'Glutes', equipment: 'barbell' },
  { id: 'bulgarian-split-squat', name: 'Bulgarian split squat', group: 'Glutes', equipment: 'dumbbell' },
  { id: 'plank', name: 'Plank', group: 'Core', equipment: 'bodyweight' },
  { id: 'hanging-leg-raise', name: 'Hanging leg raise', group: 'Core', equipment: 'bodyweight' },
  { id: 'cable-crunch', name: 'Cable crunch', group: 'Core', equipment: 'cable' },
];

export const EQUIPMENT_LABELS: Record<Equipment, string> = {
  barbell: 'Barbell',
  dumbbell: 'Dumbbell',
  cable: 'Cable',
  machine: 'Machine',
  bodyweight: 'Bodyweight',
};

export const EXERCISE_BY_ID: Map<string, Exercise> = new Map(
  EXERCISES.map((exercise) => [exercise.id, exercise])
);

function normaliseExerciseName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

const EXERCISE_BY_NAME = new Map(
  EXERCISES.map((exercise) => [normaliseExerciseName(exercise.name), exercise])
);

/** Resolve a library entry by its stable id, then by a normalised name. */
export function resolveLibraryExercise(exercise: { id?: string; name: string }): Exercise | undefined {
  const id = typeof exercise.id === 'string' ? exercise.id.trim() : '';
  const knownById = id ? EXERCISE_BY_ID.get(id) : undefined;
  if (knownById) return knownById;
  const name = typeof exercise.name === 'string' ? normaliseExerciseName(exercise.name) : '';
  return name ? EXERCISE_BY_NAME.get(name) : undefined;
}

/** The library's equipment, linked the same way as history: id first, then name. */
export function exerciseEquipment(exercise: { id?: string; name: string }): Equipment | null {
  return resolveLibraryExercise(exercise)?.equipment ?? null;
}

export function equipmentLabel(equipment: Equipment | null): string {
  return equipment ? EQUIPMENT_LABELS[equipment] : '';
}

/**
 * The stable link for one lift across sessions. A library id or name wins, so
 * imported sessions with a local id still join the library lift. Custom
 * exercises fall back to their normalised name. This mirrors the id-or-name
 * matching used by routine check-in.
 */
export function exerciseIdentityKey(exercise: { id?: string; name: string }): string {
  const known = resolveLibraryExercise(exercise);
  if (known) return `id:${known.id}`;
  const name = typeof exercise.name === 'string' ? normaliseExerciseName(exercise.name) : '';
  return `name:${name}`;
}

export interface ExerciseBest {
  exerciseId: string;
  name: string;
  weightKg: number;
  reps: number;
  date: string;
}

/** Heaviest completed set per exercise, ties going to the most reps. */
export function personalBests(
  sessions: { date: string; exercises: { id: string; name: string; sets: { reps: number; kg: number }[] }[] }[]
): ExerciseBest[] {
  const best = new Map<string, ExerciseBest>();
  for (const session of sessions) {
    for (const exercise of session.exercises) {
      const key = exerciseIdentityKey(exercise);
      for (const set of exercise.sets) {
        if (!Number.isFinite(set.kg) || !Number.isFinite(set.reps) || set.reps <= 0 || set.kg <= 0) continue;
        const current = best.get(key);
        if (
          !current ||
          set.kg > current.weightKg ||
          (set.kg === current.weightKg && set.reps > current.reps)
        ) {
          best.set(key, {
            exerciseId: exercise.id,
            name: exercise.name,
            weightKg: set.kg,
            reps: set.reps,
            date: session.date,
          });
        }
      }
    }
  }
  return [...best.values()].sort((a, b) => b.weightKg - a.weightKg);
}

export function sessionVolume(session: { exercises: { sets: { reps: number; kg: number }[] }[] }): number {
  let volume = 0;
  for (const exercise of session.exercises) {
    for (const set of exercise.sets) {
      if (Number.isFinite(set.reps) && Number.isFinite(set.kg)) volume += set.reps * set.kg;
    }
  }
  return Math.round(volume);
}

export function sessionSets(session: { exercises: { sets: unknown[] }[] }): number {
  return session.exercises.reduce((sum, exercise) => sum + exercise.sets.length, 0);
}

/** Epley estimate: a set of n reps at w kg implies w × (1 + n/30) for one rep. */
export function epley1RM(weightKg: number, reps: number): number {
  if (!Number.isFinite(weightKg) || !Number.isFinite(reps) || weightKg <= 0) return 0;
  const safeReps = Math.max(1, Math.min(30, Math.round(reps)));
  // A single rep already is the one-rep max; the formula's +1/30 would invent 3%.
  if (safeReps === 1) return Math.round(weightKg * 10) / 10;
  return Math.round(weightKg * (1 + safeReps / 30) * 10) / 10;
}
