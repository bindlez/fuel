/** A compact strength library: enough to log real sessions without a catalogue. */

export type MuscleGroup = 'Chest' | 'Back' | 'Shoulders' | 'Arms' | 'Legs' | 'Core' | 'Glutes';

export interface Exercise {
  id: string;
  name: string;
  group: MuscleGroup;
}

export const EXERCISES: Exercise[] = [
  { id: 'bench-press', name: 'Bench press', group: 'Chest' },
  { id: 'incline-press', name: 'Incline dumbbell press', group: 'Chest' },
  { id: 'push-up', name: 'Push-up', group: 'Chest' },
  { id: 'cable-fly', name: 'Cable fly', group: 'Chest' },
  { id: 'deadlift', name: 'Deadlift', group: 'Back' },
  { id: 'barbell-row', name: 'Barbell row', group: 'Back' },
  { id: 'lat-pulldown', name: 'Lat pulldown', group: 'Back' },
  { id: 'pull-up', name: 'Pull-up', group: 'Back' },
  { id: 'seated-row', name: 'Seated cable row', group: 'Back' },
  { id: 'overhead-press', name: 'Overhead press', group: 'Shoulders' },
  { id: 'lateral-raise', name: 'Lateral raise', group: 'Shoulders' },
  { id: 'face-pull', name: 'Face pull', group: 'Shoulders' },
  { id: 'bicep-curl', name: 'Bicep curl', group: 'Arms' },
  { id: 'tricep-pushdown', name: 'Tricep pushdown', group: 'Arms' },
  { id: 'hammer-curl', name: 'Hammer curl', group: 'Arms' },
  { id: 'back-squat', name: 'Back squat', group: 'Legs' },
  { id: 'front-squat', name: 'Front squat', group: 'Legs' },
  { id: 'leg-press', name: 'Leg press', group: 'Legs' },
  { id: 'romanian-deadlift', name: 'Romanian deadlift', group: 'Legs' },
  { id: 'leg-curl', name: 'Leg curl', group: 'Legs' },
  { id: 'calf-raise', name: 'Calf raise', group: 'Legs' },
  { id: 'hip-thrust', name: 'Hip thrust', group: 'Glutes' },
  { id: 'bulgarian-split-squat', name: 'Bulgarian split squat', group: 'Glutes' },
  { id: 'plank', name: 'Plank', group: 'Core' },
  { id: 'hanging-leg-raise', name: 'Hanging leg raise', group: 'Core' },
  { id: 'cable-crunch', name: 'Cable crunch', group: 'Core' },
];

export const EXERCISE_BY_ID: Map<string, Exercise> = new Map(
  EXERCISES.map((exercise) => [exercise.id, exercise])
);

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
      for (const set of exercise.sets) {
        if (!Number.isFinite(set.kg) || !Number.isFinite(set.reps) || set.reps <= 0 || set.kg <= 0) continue;
        const current = best.get(exercise.id);
        if (
          !current ||
          set.kg > current.weightKg ||
          (set.kg === current.weightKg && set.reps > current.reps)
        ) {
          best.set(exercise.id, {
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
