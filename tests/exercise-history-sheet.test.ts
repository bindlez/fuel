import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import { hydrate } from '../src/lib/store';
import { openExerciseHistorySheet } from '../src/ui/sheets/exercise-history';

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

function session(
  id: string,
  date: string,
  at: number,
  name: string,
  exercises: Array<{ id: string; name: string; sets: Array<{ reps: number; kg: number }> }>
) {
  return { id, date, at, name, minutes: 30, kcal: 200, exercises };
}

const sessions = [
  session('bench-latest', '2026-12-03', 3, 'Bench day', [
    { id: 'bench-press', name: 'Bench press', sets: [{ reps: 5, kg: 110 }, { reps: 8, kg: 95 }] },
  ]),
  session('row-session', '2026-12-02', 2, 'Pull day', [
    { id: 'barbell-row', name: 'Barbell row', sets: [{ reps: 10, kg: 60 }] },
  ]),
  session('bench-older', '2026-12-01', 1, 'Push A', [
    { id: 'bench-press', name: 'Bench press', sets: [{ reps: 5, kg: 100 }] },
  ]),
  session('bench-oldest', '2026-11-25', 0, 'Push B', [
    { id: 'bench-press', name: 'Bench press', sets: [{ reps: 5, kg: 95 }] },
  ]),
];

beforeEach(() => {
  installDom();
  hydrate({ strength: sessions });
});

afterEach(() => {
  document.querySelectorAll('dialog').forEach((dialog) => dialog.remove());
  window.close();
});

describe('exercise history sheet', () => {
  test('opens on the requested lift and shows its top set, estimate and volume', () => {
    openExerciseHistorySheet('id:bench-press');

    expect(document.querySelector('dialog[open]')).not.toBeNull();
    expect(document.querySelector('.sheet__title')?.textContent).toBe('Exercise history');
    const select = document.querySelector<HTMLSelectElement>('#ex-history-select');
    expect(select?.value).toBe('id:bench-press');
    expect(document.querySelector('#ex-history-sub')?.textContent).toContain('Bench press');
    expect(document.querySelectorAll('.ex-history__row')).toHaveLength(3);

    const summary = document.querySelector('.ex-history__summary')?.textContent ?? '';
    expect(summary).toContain('Best session estimated 1RM');
    expect(summary).toContain('128.3');
    expect(summary).toContain('110.0 kg × 5');
    expect(summary).toContain('1,310 kg');
    expect(summary).toContain('+17.5 kg over 3 weighted sessions');
    expect(document.querySelector('.ex-history__range')?.textContent).toBe('110.8–128.3 kg');
    expect(
      document.querySelector('.ex-history__spark-line')?.getAttribute('points')?.split(' ')
    ).toHaveLength(3);
  });

  test('does not draw a weighted trend when the latest session is bodyweight only', () => {
    hydrate({
      strength: [
        session('bench-latest', '2026-12-04', 4, 'Bodyweight day', [
          { id: 'bench-press', name: 'Bench press', sets: [{ reps: 10, kg: 0 }] },
        ]),
        ...sessions,
      ],
    });
    openExerciseHistorySheet('id:bench-press');

    expect(document.querySelector('.ex-history__spark')).toBeNull();
    expect(document.querySelector('.ex-history__latest')?.textContent).toContain(
      'No weighted sets in the latest session'
    );
    expect(document.querySelectorAll('.ex-history__row')).toHaveLength(4);
  });

  test('keeps a small ten-session change visually small', () => {
    const dates = Array.from({ length: 10 }, (_, index) => `2026-11-${10 + index}`);
    hydrate({
      strength: dates.map((date, index) =>
        session(`small-${index}`, date, index, 'Bench day', [
          {
            id: 'bench-press',
            name: 'Bench press',
            sets: [{ reps: 5, kg: index === dates.length - 1 ? 100.2 : 100 }],
          },
        ])
      ),
    });
    openExerciseHistorySheet('id:bench-press');

    expect(document.querySelectorAll('.ex-history__row')).toHaveLength(10);
    const y = (document.querySelector('.ex-history__spark-line')?.getAttribute('points') ?? '')
      .split(' ')
      .map((point) => Number(point.split(',')[1]));
    expect(y).toHaveLength(10);
    expect(Math.max(...y) - Math.min(...y)).toBeLessThan(5);
    expect(document.querySelector('.ex-history__range')?.textContent).toBe('116.7–116.9 kg');
  });

  test('switches to another logged lift without rebuilding the picker', () => {
    openExerciseHistorySheet('id:bench-press');
    const select = document.querySelector<HTMLSelectElement>('#ex-history-select')!;

    select.value = 'id:barbell-row';
    select.dispatchEvent(new window.Event('change', { bubbles: true }));

    expect(select.value).toBe('id:barbell-row');
    expect(document.querySelector('#ex-history-sub')?.textContent).toContain('Barbell row');
    expect(document.querySelectorAll('.ex-history__row')).toHaveLength(1);
    const summary = document.querySelector('.ex-history__summary')?.textContent ?? '';
    expect(summary).toContain('80.0');
    expect(summary).toContain('60.0 kg × 10');
    expect(summary).toContain('600 kg');
  });
});
