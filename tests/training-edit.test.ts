import { describe, expect, test } from 'bun:test';
import { flush } from '../src/lib/db';
import { exerciseBurn } from '../src/lib/nutrition';
import {
  getState,
  hydrate,
  strengthFor,
  strengthTemplateById,
  updateStrengthSession,
  updateStrengthTemplate,
} from '../src/lib/store';

const bench = {
  id: 'bench-press',
  name: 'Bench press',
  sets: [{ reps: 8, kg: 80 }],
};

const row = {
  id: 'barbell-row',
  name: 'Barbell row',
  sets: [{ reps: 10, kg: 60 }],
};

const squat = {
  id: 'back-squat',
  name: 'Back squat',
  sets: [{ reps: 5, kg: 100 }],
};

const session = {
  id: 'session-1',
  date: '2026-12-01',
  name: 'Push',
  minutes: 30,
  kcal: 200,
  exercises: [bench],
  at: 1_234,
};

const routine = {
  id: 'template-push',
  name: 'Push',
  exercises: [bench, row],
  createdAt: 100,
  at: 200,
};

describe('editing a saved workout', () => {
  test('replaces the same session in place and keeps its id and saved order', () => {
    hydrate({ strength: [session] });
    const updated = updateStrengthSession('session-1', {
      date: '2026-12-02',
      name: '  Push A  ',
      minutes: 50,
      exercises: [row, squat],
    });

    expect(updated).not.toBeNull();
    expect(getState().strength).toHaveLength(1);
    expect(updated!.id).toBe('session-1');
    expect(updated!.at).toBe(1_234);
    expect(updated!.name).toBe('Push A');
    expect(updated!.date).toBe('2026-12-02');
    expect(updated!.minutes).toBe(50);
    expect(updated!.kcal).toBe(exerciseBurn(3.5, 75, 50));
    expect(updated!.exercises.map((exercise) => exercise.id)).toEqual(['barbell-row', 'back-squat']);
    expect(strengthFor('2026-12-01')).toEqual([]);
    expect(strengthFor('2026-12-02')).toHaveLength(1);
  });

  test('keeps the captured burn for a set-only edit and re-prices it when minutes change', () => {
    hydrate({ strength: [session] });
    const kept = updateStrengthSession('session-1', {
      date: '2026-12-01',
      name: 'Push A',
      minutes: 30,
      exercises: [{ ...bench, sets: [{ reps: 6, kg: 85 }] }],
    })!;
    expect(kept.kcal).toBe(200);

    const repriced = updateStrengthSession('session-1', {
      date: '2026-12-01',
      name: 'Push A',
      minutes: 60,
      exercises: [{ ...bench, sets: [{ reps: 6, kg: 85 }] }],
    })!;
    expect(repriced.kcal).toBe(exerciseBurn(3.5, 75, 60));
  });

  test('refuses an empty edit and an unknown id, and leaves the saved session alone', () => {
    hydrate({ strength: [session] });
    const before = JSON.stringify(getState().strength);

    expect(
      updateStrengthSession('missing', {
        date: '2026-12-01',
        name: 'Missing',
        minutes: 20,
        exercises: [row],
      })
    ).toBeNull();
    expect(
      updateStrengthSession('session-1', {
        date: '2026-12-01',
        name: 'Empty',
        minutes: 20,
        exercises: [{ ...bench, sets: [{ reps: 0, kg: 80 }] }],
      })
    ).toBeNull();
    expect(JSON.stringify(getState().strength)).toBe(before);
  });

  test('trims names, clamps minutes and drops invalid sets', () => {
    hydrate({ strength: [session] });
    const updated = updateStrengthSession('session-1', {
      date: '2026-12-01',
      name: '   ',
      minutes: 9_999,
      exercises: [
        { id: 'bench-press', name: '  Bench press  ', sets: [{ reps: 0, kg: 60 }, { reps: 5, kg: 100 }] },
        { id: 'bad', name: '   ', sets: [{ reps: 5, kg: 50 }] },
      ],
    })!;

    expect(updated.name).toBe('Workout');
    expect(updated.minutes).toBe(600);
    expect(updated.kcal).toBe(exerciseBurn(3.5, 75, 600));
    expect(updated.exercises).toEqual([
      { id: 'bench-press', name: 'Bench press', sets: [{ reps: 5, kg: 100 }] },
    ]);
  });
});

describe('editing a routine', () => {
  test('replaces exercises, order and targets without changing its id or recency', () => {
    hydrate({ templates: [routine] });
    const updated = updateStrengthTemplate('template-push', {
      name: '  Upper  ',
      exercises: [
        { ...squat, sets: [{ reps: 3, kg: 110 }] },
        row,
        { ...bench, sets: [{ reps: 6, kg: 85 }, { reps: 8, kg: 80 }] },
      ],
    });

    expect(updated).not.toBeNull();
    expect(getState().templates).toHaveLength(1);
    expect(updated!.id).toBe('template-push');
    expect(updated!.createdAt).toBe(100);
    expect(updated!.at).toBe(200);
    expect(updated!.name).toBe('Upper');
    expect(updated!.exercises.map((exercise) => exercise.id)).toEqual([
      'back-squat',
      'barbell-row',
      'bench-press',
    ]);
    expect(updated!.exercises[2].sets).toEqual([
      { reps: 6, kg: 85 },
      { reps: 8, kg: 80 },
    ]);
    expect(strengthTemplateById('template-push')?.exercises[0].id).toBe('back-squat');
  });

  test('refuses an empty edit and an unknown id, and keeps the routine as it was', () => {
    hydrate({ templates: [routine] });
    const before = JSON.stringify(getState().templates);

    expect(
      updateStrengthTemplate('missing', { name: 'Missing', exercises: [row] })
    ).toBeNull();
    expect(
      updateStrengthTemplate('template-push', {
        name: 'Empty',
        exercises: [{ ...bench, sets: [{ reps: 0, kg: 80 }] }],
      })
    ).toBeNull();
    expect(JSON.stringify(getState().templates)).toBe(before);
  });

  test('clamps edited targets and falls back from a blank name', () => {
    hydrate({ templates: [routine] });
    const updated = updateStrengthTemplate('template-push', {
      name: '   ',
      exercises: [
        {
          id: 'bench-press',
          name: '  Bench press  ',
          sets: [
            { reps: 9_999, kg: -5 },
            { reps: 5, kg: 2_500 },
          ],
        },
      ],
    })!;

    expect(updated.name).toBe('My routine');
    expect(updated.exercises[0].name).toBe('Bench press');
    expect(updated.exercises[0].sets).toEqual([
      { reps: 1_000, kg: 0 },
      { reps: 5, kg: 1_000 },
    ]);
  });
});

test('flush the test journal', () => {
  flush();
  expect(true).toBe(true);
});
