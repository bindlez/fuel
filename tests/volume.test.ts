import { describe, expect, test } from 'bun:test';
import {
  GROUP_ORDER,
  SET_TARGET_MAX,
  SET_TARGET_MIN,
  muscleGroupFor,
  volumeBand,
  weeklySets,
  type VolumeSession,
} from '../src/lib/volume';

const session = (
  date: string,
  exercises: Array<{ id: string; name: string; sets: Array<{ reps: number; kg: number }> }>
): VolumeSession => ({ date, exercises });

describe('muscle group mapping', () => {
  test('uses the library id first', () => {
    expect(muscleGroupFor('bench-press', 'Anything')).toBe('Chest');
    expect(muscleGroupFor('back-squat', 'Leg press')).toBe('Legs');
  });

  test('falls back to a normalised name for imported or legacy sessions', () => {
    expect(muscleGroupFor('', 'Back Squat')).toBe('Legs');
    expect(muscleGroupFor('custom-1', '  lateral   RAISE ')).toBe('Shoulders');
    expect(muscleGroupFor('custom-2', 'Hip-Thrust')).toBe('Glutes');
  });

  test('unknown ids and names become Other', () => {
    expect(muscleGroupFor('sled-push', 'Sled push')).toBe('Other');
    expect(muscleGroupFor('', '')).toBe('Other');
  });
});

describe('weekly sets by muscle', () => {
  test('counts both ends of the window and excludes the day before', () => {
    const sessions = [
      session('2026-01-01', [{ id: 'bench-press', name: 'Bench press', sets: [{ reps: 5, kg: 80 }] }]),
      session('2026-01-02', [{ id: 'bench-press', name: 'Bench press', sets: [{ reps: 5, kg: 80 }] }]),
      session('2026-01-08', [{ id: 'bench-press', name: 'Bench press', sets: [{ reps: 5, kg: 80 }] }]),
    ];
    const result = weeklySets(sessions, 7, '2026-01-08');
    expect(result.days).toBe(7);
    expect(result.totalSets).toBe(2);
    expect(result.groups.find((row) => row.group === 'Chest')?.sets).toBe(2);
  });

  test('skips sets with zero or negative reps and invalid loads', () => {
    const result = weeklySets(
      [
        session('2026-01-08', [
          {
            id: 'bench-press',
            name: 'Bench press',
            sets: [
              { reps: 0, kg: 80 },
              { reps: 8, kg: Number.NaN },
              { reps: 8, kg: 60 },
              { reps: 10, kg: 60 },
            ],
          },
        ]),
      ],
      7,
      '2026-01-08'
    );
    expect(result.totalSets).toBe(2);
    expect(result.groups.find((row) => row.group === 'Chest')?.tonnageKg).toBe(1080);
  });

  test('keeps zero rows in the fixed group order', () => {
    const result = weeklySets(
      [session('2026-01-08', [{ id: 'back-squat', name: 'Back squat', sets: [{ reps: 5, kg: 100 }] }])],
      7,
      '2026-01-08'
    );
    expect(result.groups.map((row) => row.group)).toEqual(GROUP_ORDER);
    expect(result.groups).toHaveLength(8);
    expect(result.groups.find((row) => row.group === 'Chest')?.sets).toBe(0);
    expect(result.groups.find((row) => row.group === 'Legs')?.tonnageKg).toBe(500);
  });

  test('unknown exercises land in Other, not in a real muscle', () => {
    const result = weeklySets(
      [session('2026-01-08', [{ id: 'sled-push', name: 'Sled push', sets: [{ reps: 20, kg: 40 }] }])],
      7,
      '2026-01-08'
    );
    expect(result.groups.find((row) => row.group === 'Other')?.sets).toBe(1);
    expect(result.totalSets).toBe(1);
  });

  test('empty sessions and bad dates produce zero totals', () => {
    const result = weeklySets([], 7, '2026-01-08');
    expect(result.totalSets).toBe(0);
    expect(result.groups.every((row) => row.sets === 0)).toBe(true);
    const bad = weeklySets([session('not-a-date', [])], 7, '2026-01-08');
    expect(bad.totalSets).toBe(0);
  });
});

describe('volume bands', () => {
  test('thresholds are 10 and 20 sets', () => {
    expect(SET_TARGET_MIN).toBe(10);
    expect(SET_TARGET_MAX).toBe(20);
    expect(volumeBand(9)).toBe('low');
    expect(volumeBand(10)).toBe('in-range');
    expect(volumeBand(20)).toBe('in-range');
    expect(volumeBand(21)).toBe('high');
    expect(volumeBand(0)).toBe('low');
    expect(volumeBand(Number.NaN)).toBe('low');
  });
});
