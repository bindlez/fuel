import { describe, expect, test } from 'bun:test';
import {
  formatCheckInDelta,
  routineCheckIns,
  type CheckInExerciseResult,
  type CheckInSession,
} from '../src/lib/checkin';

const squat = (kg: number, reps = 6) => ({
  id: 'back-squat',
  name: 'Back squat',
  sets: [{ reps, kg }],
});

const routine = {
  id: 'template-lower',
  name: 'Lower',
  exercises: [
    { id: 'back-squat', name: 'Back squat' },
    { id: 'romanian-deadlift', name: 'Romanian deadlift' },
  ],
};

describe('routine check-in', () => {
  test('uses the final set of the latest session and the one before', () => {
    const sessions: CheckInSession[] = [
      {
        date: '2026-12-01',
        at: 1,
        exercises: [
          {
            id: 'back-squat',
            name: 'Back squat',
            sets: [
              { reps: 8, kg: 80 },
              { reps: 6, kg: 85 },
            ],
          },
          { id: 'romanian-deadlift', name: 'Romanian deadlift', sets: [{ reps: 10, kg: 60 }] },
        ],
      },
      {
        date: '2026-12-08',
        at: 2,
        exercises: [
          {
            id: 'back-squat',
            name: 'Back squat',
            sets: [
              { reps: 8, kg: 82.5 },
              { reps: 6, kg: 87.5 },
            ],
          },
          { id: 'romanian-deadlift', name: 'Romanian deadlift', sets: [{ reps: 10, kg: 65 }] },
        ],
      },
    ];

    const [result] = routineCheckIns([routine], sessions);
    expect(result.name).toBe('Lower');
    expect(result.latestDate).toBe('2026-12-08');
    expect(result.exercises[0].latest).toEqual({
      date: '2026-12-08',
      set: { reps: 6, kg: 87.5 },
      setNumber: 2,
      setCount: 2,
    });
    expect(result.exercises[0].previous?.set).toEqual({ reps: 6, kg: 85 });
    expect(result.exercises[0].change).toEqual({ kg: 2.5, reps: 0 });
    expect(result.exercises[1].latest?.set).toEqual({ reps: 10, kg: 65 });
    expect(result.exercises[1].previous?.set).toEqual({ reps: 10, kg: 60 });
    expect(result.exercises[1].change).toEqual({ kg: 5, reps: 0 });
  });

  test('the previous session can be older than the last unrelated session', () => {
    const sessions: CheckInSession[] = [
      { date: '2026-12-01', exercises: [squat(80)] },
      {
        date: '2026-12-03',
        exercises: [{ id: 'bench-press', name: 'Bench press', sets: [{ reps: 8, kg: 70 }] }],
      },
      { date: '2026-12-05', exercises: [squat(85)] },
    ];

    const [result] = routineCheckIns(
      [{ id: 'r', name: 'Legs', exercises: [{ id: 'back-squat', name: 'Back squat' }] }],
      sessions
    );
    expect(result.exercises[0].latest?.date).toBe('2026-12-05');
    expect(result.exercises[0].previous?.date).toBe('2026-12-01');
    expect(result.exercises[0].change).toEqual({ kg: 5, reps: 0 });
  });

  test('same-day sessions use at, then the later array entry', () => {
    const sameDay: CheckInSession[] = [
      { date: '2026-12-05', at: 10, exercises: [squat(80)] },
      { date: '2026-12-05', at: 20, exercises: [squat(85)] },
      { date: '2026-12-05', at: 15, exercises: [squat(82.5)] },
    ];
    const [withAt] = routineCheckIns(
      [{ id: 'r', name: 'Legs', exercises: [{ id: 'back-squat', name: 'Back squat' }] }],
      sameDay
    );
    expect(withAt.exercises[0].latest?.set.kg).toBe(85);

    const noAt: CheckInSession[] = [
      { date: '2026-12-05', exercises: [squat(80)] },
      { date: '2026-12-05', exercises: [squat(82.5)] },
    ];
    const [fallback] = routineCheckIns(
      [{ id: 'r', name: 'Legs', exercises: [{ id: 'back-squat', name: 'Back squat' }] }],
      noAt
    );
    expect(fallback.exercises[0].latest?.set.kg).toBe(82.5);
    expect(fallback.exercises[0].previous?.set.kg).toBe(80);
  });

  test('matches by id when the name changed and by name when the id is old', () => {
    const sessions: CheckInSession[] = [
      {
        date: '2026-12-03',
        exercises: [{ id: 'legacy-squat', name: '  BACK SQUAT ', sets: [{ reps: 5, kg: 100 }] }],
      },
      {
        date: '2026-12-05',
        exercises: [{ id: 'back-squat', name: 'Squat', sets: [{ reps: 5, kg: 105 }] }],
      },
    ];
    const [result] = routineCheckIns(
      [{ id: 'r', name: 'Legs', exercises: [{ id: 'back-squat', name: 'Back squat' }] }],
      sessions
    );
    expect(result.exercises[0].latest?.set.kg).toBe(105);
    expect(result.exercises[0].previous?.set.kg).toBe(100);
    expect(result.exercises[0].change).toEqual({ kg: 5, reps: 0 });
  });

  test('ignores invalid sets and counts the valid ones', () => {
    const sessions: CheckInSession[] = [
      {
        date: '2026-12-05',
        exercises: [
          {
            id: 'back-squat',
            name: 'Back squat',
            sets: [
              { reps: 0, kg: 100 },
              { reps: 5, kg: 60 },
              { reps: -1, kg: 70 },
              { reps: 3, kg: Number.NaN },
            ],
          },
        ],
      },
    ];
    const [result] = routineCheckIns(
      [{ id: 'r', name: 'Legs', exercises: [{ id: 'back-squat', name: 'Back squat' }] }],
      sessions
    );
    expect(result.exercises[0].latest).toEqual({
      date: '2026-12-05',
      set: { reps: 5, kg: 60 },
      setNumber: 1,
      setCount: 1,
    });
    expect(result.exercises[0].previous).toBeNull();
    expect(result.exercises[0].change).toBeNull();
  });

  test('reports a first check-in when only one session has the exercise', () => {
    const [result] = routineCheckIns(
      [routine],
      [{ date: '2026-12-05', exercises: [{ ...squat(80), sets: [{ reps: 8, kg: 80 }] }] }]
    );
    expect(result.exercises[0].latest).not.toBeNull();
    expect(result.exercises[0].previous).toBeNull();
    expect(result.exercises[0].change).toBeNull();
  });

  test('leaves an unlogged exercise empty without hiding the others', () => {
    const [result] = routineCheckIns(
      [routine],
      [{ date: '2026-12-05', exercises: [squat(80)] }]
    );
    expect(result.exercises[0].latest?.set.kg).toBe(80);
    expect(result.exercises[1].latest).toBeNull();
    expect(result.exercises[1].previous).toBeNull();
    expect(result.exercises[1].change).toBeNull();
    expect(result.latestDate).toBe('2026-12-05');
  });

  test('formats load and rep changes, including imperial output', () => {
    const base: CheckInExerciseResult = {
      id: 'back-squat',
      name: 'Back squat',
      latest: {
        date: '2026-12-05',
        set: { reps: 5, kg: 105 },
        setNumber: 1,
        setCount: 1,
      },
      previous: {
        date: '2026-12-01',
        set: { reps: 5, kg: 100 },
        setNumber: 1,
        setCount: 1,
      },
      change: { kg: 5, reps: 0 },
    };
    expect(formatCheckInDelta(base, false)).toEqual({ text: '+5.0 kg', tone: 'is-up' });
    expect(formatCheckInDelta({ ...base, change: { kg: -2.5, reps: 0 } }, false)).toEqual({
      text: '−2.5 kg',
      tone: 'is-down',
    });
    expect(formatCheckInDelta({ ...base, change: { kg: 0, reps: 2 } }, false)).toEqual({
      text: '+2 reps',
      tone: 'is-up',
    });
    expect(formatCheckInDelta({ ...base, change: { kg: 0, reps: -1 } }, false)).toEqual({
      text: '−1 rep',
      tone: 'is-down',
    });
    expect(formatCheckInDelta({ ...base, change: { kg: 0, reps: 0 } }, false)).toEqual({
      text: 'no change',
      tone: '',
    });
    expect(formatCheckInDelta({ ...base, previous: null, change: null }, false)).toEqual({
      text: 'first check-in',
      tone: '',
    });
    expect(formatCheckInDelta({ ...base, latest: null, previous: null, change: null }, false)).toEqual({
      text: '',
      tone: '',
    });
    expect(formatCheckInDelta({ ...base, change: { kg: 2.5, reps: 0 } }, true)).toEqual({
      text: '+5.5 lb',
      tone: 'is-up',
    });
  });

  test('keeps empty routines out and tolerates bad dates', () => {
    const results = routineCheckIns(
      [
        { id: 'empty', name: 'Empty', exercises: [] },
        { id: 'blank', name: '  ', exercises: [{ id: 'back-squat', name: 'Back squat' }] },
      ],
      [
        { date: 'not-a-date', exercises: [squat(999)] },
        { date: '2026-12-05', exercises: [squat(80)] },
      ]
    );
    expect(results).toHaveLength(1);
    expect(results[0].id).toBe('blank');
    expect(results[0].name).toBe('My routine');
    expect(results[0].exercises[0].latest?.set.kg).toBe(80);
    expect(results[0].exercises[0].previous).toBeNull();
  });
});
