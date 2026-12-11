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
