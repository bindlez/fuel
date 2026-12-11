import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import { getState, hydrate } from '../src/lib/store';
import { renderTrain } from '../src/views/train';

let window: Window;
let host: HTMLElement;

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

function input(selector: string, value: string): HTMLInputElement {
  const field = document.querySelector<HTMLInputElement>(selector);
  if (!field) throw new Error(`Missing input ${selector}`);
  field.value = value;
  field.dispatchEvent(new window.Event('input', { bubbles: true }));
  return field;
}

beforeEach(() => {
  installDom();
  host = document.createElement('div');
  document.body.append(host);
});

afterEach(() => {
  document.querySelectorAll('dialog').forEach((dialog) => dialog.remove());
  window.close();
});

describe('training edit flow', () => {
  test('opens a saved workout from Train and saves the same record', () => {
    hydrate({ strength: [session] });
    renderTrain(host);

    const edit = host.querySelector<HTMLButtonElement>('[data-edit-session]');
    expect(edit).not.toBeNull();
    edit!.click();

    input('#session-name', 'Push A');
    input('[data-ex="0"][data-set="0"][data-field="reps"]', '6');
    document.querySelector<HTMLButtonElement>('#save-session')?.click();

    const updated = getState().strength[0];
    expect(updated.id).toBe('session-1');
    expect(updated.name).toBe('Push A');
    expect(updated.exercises[0].sets[0].reps).toBe(6);
    expect(getState().strength).toHaveLength(1);
    expect(document.querySelector('dialog[open]')).toBeNull();
  });

  test('opens a routine from Train and saves its targets in place', () => {
    hydrate({ templates: [routine] });
    renderTrain(host);

    const edit = host.querySelector<HTMLButtonElement>('[data-edit-routine]');
    expect(edit).not.toBeNull();
    edit!.click();

    input('[data-ex="0"][data-set="0"][data-field="kg"]', '85');
    document.querySelector<HTMLButtonElement>('#save-session')?.click();

    const updated = getState().templates[0];
    expect(updated.id).toBe('template-push');
    expect(updated.name).toBe('Push');
    expect(updated.at).toBe(200);
    expect(updated.exercises[0].sets[0].kg).toBe(85);
    expect(document.querySelector('dialog[open]')).toBeNull();
  });
});
