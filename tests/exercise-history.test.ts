import { describe, expect, test } from 'bun:test';
import { personalBests } from '../src/data/exercises';
import {
  EXERCISE_HISTORY_LIMIT,
  exerciseHistory,
  exerciseHistoryKey,
  exerciseHistoryOptions,
  exerciseHistoryTrend,
  type HistorySession,
} from '../src/lib/exercise-history';

const bench = (sets: Array<{ reps: number; kg: number }>) => ({
  id: 'bench-press',
  name: 'Bench press',
  sets,
});

const row = {
  id: 'barbell-row',
  name: 'Barbell row',
  sets: [{ reps: 10, kg: 60 }],
};

const session = (
  date: string,
  exercises: HistorySession['exercises'],
  name = 'Push',
  at = 1
): HistorySession => ({ date, name, at, exercises });

describe('per-exercise history', () => {
  test('joins a known lift by library id, name or a local imported id', () => {
    expect(exerciseHistoryKey({ id: 'bench-press', name: 'Bench press' })).toBe('id:bench-press');
    expect(exerciseHistoryKey({ id: '', name: '  Back   Squat ' })).toBe('id:back-squat');
    expect(exerciseHistoryKey({ id: 'demo-ex-0-0', name: 'Back squat' })).toBe('id:back-squat');
    expect(exerciseHistoryKey({ id: 'imported-1', name: ' Custom   Lift ' })).toBe('name:custom lift');
  });

  test('merges the same named lift across imported ids in history and bests', () => {
    const sessions = [
      session('2026-12-01', [{ id: 'demo-a', name: 'Back squat', sets: [{ reps: 5, kg: 90 }] }]),
      session('2026-12-02', [{ id: 'back-squat', name: 'Back squat', sets: [{ reps: 5, kg: 95 }] }]),
      session('2026-12-03', [{ id: 'demo-b', name: 'Back Squat', sets: [{ reps: 5, kg: 100 }] }]),
    ];

    const rows = exerciseHistory(sessions, 'id:back-squat');
    expect(rows).toHaveLength(3);
    expect(rows.map((row) => row.e1rm)).toEqual([116.7, 110.8, 105]);
    expect(exerciseHistoryOptions(sessions).map((option) => option.name)).toEqual(['Back squat']);

    const bests = personalBests(sessions);
    expect(bests).toHaveLength(1);
    expect(bests[0].weightKg).toBe(100);
    expect(bests[0].date).toBe('2026-12-03');
  });

  test('keeps the newest ten sessions and ignores sessions without the lift', () => {
    const sessions = Array.from({ length: 12 }, (_, index) =>
      session(
        `2026-11-${String(index + 1).padStart(2, '0')}`,
        [bench([{ reps: 5, kg: 80 + index }])]
      )
    );
    sessions.push(session('2026-12-01', [row]));

    const rows = exerciseHistory(sessions, exerciseHistoryKey(bench([])));

    expect(EXERCISE_HISTORY_LIMIT).toBe(10);
    expect(rows).toHaveLength(10);
    expect(rows[0].date).toBe('2026-11-12');
    expect(rows[0].topSet.kg).toBe(91);
    expect(rows[9].date).toBe('2026-11-03');
  });

  test('uses the heaviest set, the best session estimate and exercise-only volume', () => {
    const rows = exerciseHistory(
      [session('2026-12-01', [bench([{ reps: 5, kg: 100 }, { reps: 10, kg: 90 }]), row])],
      'id:bench-press'
    );

    expect(rows).toHaveLength(1);
    expect(rows[0].topSet).toEqual({ reps: 5, kg: 100 });
    expect(rows[0].e1rm).toBe(120);
    expect(rows[0].volume).toBe(1_400);
    expect(rows[0].sets).toBe(2);
  });

  test('combines duplicate entries for one lift in the same session', () => {
    const rows = exerciseHistory(
      [
        session('2026-12-01', [
          bench([{ reps: 8, kg: 60 }]),
          { ...bench([{ reps: 6, kg: 65 }]), name: 'Bench' },
        ]),
      ],
      'id:bench-press'
    );

    expect(rows).toHaveLength(1);
    expect(rows[0].topSet).toEqual({ reps: 6, kg: 65 });
    expect(rows[0].volume).toBe(870);
    expect(rows[0].sets).toBe(2);
  });

  test('keeps bodyweight sessions without inventing load or volume', () => {
    const rows = exerciseHistory(
      [session('2026-12-01', [{ id: 'pull-up', name: 'Pull-up', sets: [{ reps: 12, kg: 0 }] }])],
      'id:pull-up'
    );

    expect(rows[0].topSet).toEqual({ reps: 12, kg: 0 });
    expect(rows[0].e1rm).toBe(0);
    expect(rows[0].volume).toBe(0);
  });

  test('drops invalid sets and orders same-day sessions by saved order', () => {
    const rows = exerciseHistory(
      [
        session('2026-12-01', [bench([{ reps: 5, kg: 80 }])], 'Morning', 10),
        session(
          '2026-12-01',
          [bench([{ reps: 0, kg: 100 }, { reps: 5, kg: Number.NaN }, { reps: 3, kg: 90 }])],
          'Evening',
          20
        ),
      ],
      'id:bench-press'
    );

    expect(rows.map((row) => row.sessionName)).toEqual(['Evening', 'Morning']);
    expect(rows[0].sets).toBe(1);
    expect(rows[0].topSet.kg).toBe(90);
  });

  test('lists exercises by most recent session and includes bodyweight lifts', () => {
    const options = exerciseHistoryOptions([
      session('2026-12-01', [bench([{ reps: 5, kg: 80 }])]),
      session('2026-12-03', [row]),
      session('2026-12-02', [{ id: 'pull-up', name: 'Pull-up', sets: [{ reps: 8, kg: 0 }] }]),
    ]);

    expect(options.map((option) => option.name)).toEqual(['Barbell row', 'Pull-up', 'Bench press']);
    expect(options[1].lastDate).toBe('2026-12-02');
  });

  test('compares the oldest and newest weighted sessions in the window', () => {
    const rows = exerciseHistory(
      [
        session('2026-12-03', [bench([{ reps: 5, kg: 110 }])]),
        session('2026-12-02', [{ id: 'pull-up', name: 'Pull-up', sets: [{ reps: 8, kg: 0 }] }]),
        session('2026-12-01', [bench([{ reps: 5, kg: 100 }])]),
      ],
      'id:bench-press'
    );

    const trend = exerciseHistoryTrend(rows);
    expect(trend).toEqual({ delta: 11.6, sessions: 2 });
    expect(exerciseHistoryTrend(rows.slice(0, 1))).toBeNull();
  });
});
