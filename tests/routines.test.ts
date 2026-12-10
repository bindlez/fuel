import { describe, expect, test } from 'bun:test';
import { flush } from '../src/lib/db';
import {
  addStrengthTemplate,
  getState,
  hydrate,
  mergeState,
  removeStrengthTemplate,
  renameStrengthTemplate,
  strengthTemplateById,
  strengthTemplates,
  touchStrengthTemplate,
} from '../src/lib/store';

const press = {
  id: 'bench-press',
  name: 'Bench press',
  sets: [
    { reps: 8, kg: 80 },
    { reps: 6, kg: 85 },
  ],
};

const row = {
  id: 'barbell-row',
  name: 'Barbell row',
  sets: [{ reps: 10, kg: 60 }],
};

describe('workout routines', () => {
  test('saves exercises and target loads, and returns a prefixed id', () => {
    hydrate({ templates: [] });
    const created = addStrengthTemplate({
      name: '  Push A  ',
      exercises: [press, row],
    });
    expect(created).not.toBeNull();
    expect(created!.name).toBe('Push A');
    expect(created!.id.startsWith('template-')).toBe(true);
    expect(created!.exercises).toHaveLength(2);
    expect(created!.exercises[0].sets).toEqual(press.sets);
    expect(strengthTemplates()).toHaveLength(1);
    expect(strengthTemplateById(created!.id)?.name).toBe('Push A');
  });

  test('the routine owns a copy, not the session arrays', () => {
    hydrate({ templates: [] });
    const exercises = [
      { id: 'back-squat', name: 'Back squat', sets: [{ reps: 5, kg: 100 }] },
    ];
    const created = addStrengthTemplate({ name: 'Legs', exercises })!;
    exercises[0].sets[0].kg = 200;
    exercises[0].name = 'Changed';
    expect(created.exercises[0].sets[0].kg).toBe(100);
    expect(created.exercises[0].name).toBe('Back squat');
  });

  test('a routine with no exercises is refused', () => {
    hydrate({ templates: [] });
    expect(addStrengthTemplate({ name: 'Empty', exercises: [] })).toBeNull();
    expect(strengthTemplates()).toHaveLength(0);
  });

  test('imported junk is clamped, dropped or renamed', () => {
    hydrate({
      templates: [
        {
          id: 'template-good',
          name: '  Push day  ',
          exercises: [press],
          createdAt: 1,
          at: 2,
        },
        { id: '', name: 'No id', exercises: [press] },
        { id: 'template-empty', name: 'Empty', exercises: [] },
        {
          id: 'template-junk',
          name: 'Junk',
          exercises: [{ id: 'x', name: '   ', sets: [{ reps: 5, kg: 5 }] }],
        },
        {
          id: 'template-clamp',
          name: '',
          exercises: [
            {
              id: 'barbell-row',
              name: '  Barbell row  ',
              sets: [
                { reps: 9_999, kg: -5 },
                { reps: 5, kg: 2_500 },
              ],
            },
          ],
        },
        {
          id: 'template-bad-sets',
          name: 'Bad sets',
          exercises: [
            { id: 'bench-press', name: 'Bench', sets: [{ reps: 'x', kg: 4 }] },
          ],
        },
      ],
    });
    const templates = getState().templates;
    expect(templates.map((template) => template.id).sort()).toEqual([
      'template-clamp',
      'template-good',
    ]);
    const good = templates.find((template) => template.id === 'template-good')!;
    expect(good.name).toBe('Push day');
    expect(good.exercises[0].sets).toEqual(press.sets);
    const clamp = templates.find((template) => template.id === 'template-clamp')!;
    expect(clamp.name).toBe('My routine');
    expect(clamp.exercises[0].name).toBe('Barbell row');
    expect(clamp.exercises[0].sets).toEqual([
      { reps: 1_000, kg: 0 },
      { reps: 5, kg: 1_000 },
    ]);
  });

  test('duplicate template ids keep the newest copy', () => {
    hydrate({
      templates: [
        { id: 'template-dup', name: 'Old', exercises: [press], at: 1 },
        { id: 'template-dup', name: 'New', exercises: [row], at: 2 },
      ],
    });
    const templates = getState().templates;
    expect(templates).toHaveLength(1);
    expect(templates[0].name).toBe('New');
    expect(templates[0].exercises[0].id).toBe('barbell-row');
  });

  test('rename trims, rejects blanks and ignores unknown ids', () => {
    hydrate({
      templates: [{ id: 'template-a', name: 'Push', exercises: [press], at: 1 }],
    });
    expect(renameStrengthTemplate('template-a', '  Upper body  ')).toBe(true);
    expect(strengthTemplateById('template-a')?.name).toBe('Upper body');
    expect(renameStrengthTemplate('template-a', '   ')).toBe(false);
    expect(strengthTemplateById('template-a')?.name).toBe('Upper body');
    expect(renameStrengthTemplate('template-missing', 'Name')).toBe(false);
  });

  test('touch moves a routine to the top without changing its contents', () => {
    hydrate({
      templates: [
        { id: 'template-old', name: 'Old', exercises: [press], at: 1 },
        { id: 'template-new', name: 'New', exercises: [row], at: 2 },
      ],
    });
    expect(strengthTemplates()[0].id).toBe('template-new');
    touchStrengthTemplate('template-old');
    expect(strengthTemplates()[0].id).toBe('template-old');
    expect(strengthTemplateById('template-old')?.exercises).toHaveLength(1);
    // An unknown id is a no-op, not a crash.
    touchStrengthTemplate('template-missing');
    expect(strengthTemplates()).toHaveLength(2);
  });

  test('remove deletes only the named routine', () => {
    hydrate({
      templates: [
        { id: 'template-a', name: 'A', exercises: [press], at: 2 },
        { id: 'template-b', name: 'B', exercises: [row], at: 1 },
      ],
    });
    removeStrengthTemplate('template-a');
    expect(strengthTemplateById('template-a')).toBeUndefined();
    expect(strengthTemplateById('template-b')?.name).toBe('B');
    removeStrengthTemplate('template-a');
    expect(strengthTemplates()).toHaveLength(1);
    flush();
  });

  test('merge import carries routines and stays idempotent', () => {
    hydrate({ templates: [] });
    const payload = {
      templates: [
        { id: 'template-merge', name: 'Push', exercises: [press], createdAt: 1, at: 1 },
      ],
    };
    expect(mergeState(payload).other).toBe(1);
    expect(strengthTemplates()[0]?.name).toBe('Push');
    expect(mergeState(payload).other).toBe(0);
    expect(strengthTemplates()).toHaveLength(1);
  });

  test('the list is capped at 100 and drops the least recently used', () => {
    const seeded = Array.from({ length: 100 }, (_, index) => ({
      id: `template-${index}`,
      name: `Routine ${index}`,
      exercises: [press],
      createdAt: index,
      at: index + 1,
    }));
    hydrate({ templates: seeded });
    const created = addStrengthTemplate({ name: 'Newest', exercises: [row] })!;
    expect(strengthTemplates()).toHaveLength(100);
    expect(strengthTemplateById(created.id)).toBeDefined();
    expect(strengthTemplateById('template-0')).toBeUndefined();
    expect(strengthTemplateById('template-99')).toBeDefined();
    flush();
  });
});
