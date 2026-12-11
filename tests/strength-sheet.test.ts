import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import { getState, hydrate } from '../src/lib/store';
import { openStrengthSheet } from '../src/ui/sheets/strength';

let window: Window;

function installDom(): void {
  window = new Window({ url: 'http://localhost/' });
  const runtime = globalThis as unknown as Record<string, unknown>;
  runtime.window = window;
  runtime.document = window.document;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    writable: true,
    value: window.navigator,
  });
  runtime.localStorage = window.localStorage;
  runtime.getComputedStyle = window.getComputedStyle.bind(window);
  runtime.requestAnimationFrame = (callback: (time: number) => void) =>
    setTimeout(() => callback(performance.now()), 0);
  runtime.cancelAnimationFrame = (id: number) => clearTimeout(id);
}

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

beforeEach(() => {
  installDom();
});

afterEach(() => {
  document.querySelectorAll('dialog').forEach((dialog) => dialog.remove());
  window.close();
});

describe('strength edit sheet', () => {
  test('blocks a save when a set has zero reps instead of dropping the set', () => {
    hydrate({ strength: [session] });
    openStrengthSheet({ edit: session });

    const reps = document.querySelector<HTMLInputElement>('[data-ex="0"][data-set="0"][data-field="reps"]');
    expect(reps).not.toBeNull();
    reps!.value = '0';
    reps!.dispatchEvent(new window.Event('input', { bubbles: true }));

    document.querySelector<HTMLButtonElement>('#save-session')?.click();

    expect(getState().strength[0].exercises[0].sets[0].reps).toBe(8);
    expect(document.querySelector('dialog[open]')).not.toBeNull();
  });

  test('a blank routine name is rejected instead of becoming My routine', () => {
    hydrate({ templates: [routine] });
    openStrengthSheet({ editRoutine: routine });

    const name = document.querySelector<HTMLInputElement>('#session-name');
    expect(name).not.toBeNull();
    name!.value = '   ';
    name!.dispatchEvent(new window.Event('input', { bubbles: true }));

    document.querySelector<HTMLButtonElement>('#save-session')?.click();

    expect(getState().templates[0].name).toBe('Push');
    expect(document.querySelector('dialog[open]')).not.toBeNull();
    expect(document.activeElement).toBe(name);
  });

  test('moving an exercise to the top keeps focus on an enabled move button', () => {
    hydrate({ templates: [routine] });
    openStrengthSheet({ editRoutine: routine });

    document.querySelector<HTMLButtonElement>('[data-move-ex="1"][data-dir="-1"]')?.click();

    expect(
      [...document.querySelectorAll('.strength-block__title')].map((title) => title.textContent)
    ).toEqual(['Barbell row', 'Bench press']);
    const focused = document.activeElement as HTMLButtonElement | null;
    expect(focused?.dataset.moveEx).toBe('0');
    expect(focused?.dataset.dir).toBe('1');
  });
});

describe('strength equipment', () => {
  test('shows plates and warm-up only for a barbell exercise', () => {
    hydrate({ strength: [session] });
    openStrengthSheet({ edit: session });

    expect(document.querySelector('.strength-block__meta')?.textContent).toContain('Barbell');
    const plates = document.querySelector<HTMLButtonElement>('[data-plates-ex="0"]');
    expect(plates).not.toBeNull();
    plates!.click();
    expect(document.querySelector('#plate-panel-0')).not.toBeNull();
    expect(document.querySelector('#plate-summary-0')?.textContent).toContain('per side');
  });

  test('labels dumbbell loads as total and hides the plate panel', () => {
    const dumbbellSession = {
      ...session,
      id: 'session-dumbbell',
      exercises: [
        {
          id: 'incline-press',
          name: 'Incline dumbbell press',
          sets: [{ reps: 10, kg: 20 }],
        },
      ],
    };
    hydrate({ strength: [dumbbellSession] });
    openStrengthSheet({ edit: dumbbellSession });

    expect(document.querySelector('[data-plates-ex]')).toBeNull();
    expect(document.querySelector('.strength-block__meta')?.textContent).toContain('Dumbbell');
    const labels = [...document.querySelectorAll('.strength-sets__labels span')].map(
      (item) => item.textContent
    );
    expect(labels[1]).toBe('kg total');
    expect(document.querySelector('.strength-block__load')?.textContent).toContain(
      'total weight'
    );
    expect(
      document.querySelector<HTMLInputElement>('[data-field="kg"]')?.getAttribute('aria-label')
    ).toContain('total kilograms');
  });

  test('hides plates for bodyweight moves and labels added load', () => {
    const bodyweightSession = {
      ...session,
      id: 'session-bodyweight',
      exercises: [{ id: 'push-up', name: 'Push-up', sets: [{ reps: 12, kg: 0 }] }],
    };
    hydrate({ strength: [bodyweightSession] });
    openStrengthSheet({ edit: bodyweightSession });

    expect(document.querySelector('[data-plates-ex]')).toBeNull();
    expect(document.querySelector('.strength-block__meta')?.textContent).toContain('Bodyweight');
    const labels = [...document.querySelectorAll('.strength-sets__labels span')].map(
      (item) => item.textContent
    );
    expect(labels[1]).toBe('added kg');
    expect(document.querySelector('.strength-block__load')?.textContent).toContain('added load');
  });

  test('hides plates for cable and machine moves', () => {
    const gearSession = {
      ...session,
      id: 'session-gear',
      exercises: [
        { id: 'lat-pulldown', name: 'Lat pulldown', sets: [{ reps: 10, kg: 50 }] },
        { id: 'leg-press', name: 'Leg press', sets: [{ reps: 10, kg: 100 }] },
      ],
    };
    hydrate({ strength: [gearSession] });
    openStrengthSheet({ edit: gearSession });

    expect(document.querySelectorAll('[data-plates-ex]')).toHaveLength(0);
    expect(
      [...document.querySelectorAll('.strength-block__meta')].map((item) => item.textContent)
    ).toEqual(['1 set · Cable', '1 set · Machine']);
  });

  test('hides plates for an unknown custom exercise', () => {
    const customSession = {
      ...session,
      id: 'session-custom',
      exercises: [{ id: 'custom-sled', name: 'Sled push', sets: [{ reps: 8, kg: 40 }] }],
    };
    hydrate({ strength: [customSession] });
    openStrengthSheet({ edit: customSession });

    expect(document.querySelector('[data-plates-ex]')).toBeNull();
    expect(document.querySelector('.strength-block__meta')?.textContent).toBe('1 set');
    expect(document.querySelector('.strength-block__load')).toBeNull();
  });

  test('labels dumbbell targets as total in routine editing', () => {
    const dumbbellRoutine = {
      ...routine,
      id: 'routine-dumbbell',
      name: 'Dumbbell day',
      exercises: [
        {
          id: 'incline-press',
          name: 'Incline dumbbell press',
          sets: [{ reps: 10, kg: 40 }],
        },
      ],
    };
    hydrate({ templates: [dumbbellRoutine] });
    openStrengthSheet({ editRoutine: dumbbellRoutine });

    expect(document.querySelector('[data-plates-ex]')).toBeNull();
    const labels = [...document.querySelectorAll('.strength-sets__labels span')].map(
      (item) => item.textContent
    );
    expect(labels[1]).toBe('kg total');
    expect(labels[2]).toBe('Target reps');
  });
});
