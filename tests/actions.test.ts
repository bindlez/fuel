import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import { emptyState, hydrate } from '../src/lib/store';
import { openFoodSheet, openOnboarding } from '../src/ui/actions';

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

function dialogs(): HTMLDialogElement[] {
  return [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')];
}

async function waitFor(check: () => boolean, timeoutMs = 2000): Promise<boolean> {
  const started = Date.now();
  while (!check() && Date.now() - started < timeoutMs) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return check();
}

beforeEach(() => {
  installDom();
  hydrate(emptyState());
});

afterEach(() => {
  document.querySelectorAll('dialog').forEach((dialog) => dialog.remove());
  window.close();
});

describe('lazy sheet entry points', () => {
  test('a fast second tap does not open a duplicate sheet', async () => {
    openFoodSheet({ date: '2026-12-01', meal: 'breakfast' });
    openFoodSheet({ date: '2026-12-01', meal: 'lunch' });

    expect(await waitFor(() => dialogs().length === 1)).toBe(true);
    expect(dialogs()).toHaveLength(1);
    expect(dialogs()[0].getAttribute('aria-label')).toBe('Log food');
  });

  test('a sheet does not stack on an already open dialog', async () => {
    openFoodSheet({ date: '2026-12-01', meal: 'breakfast' });
    expect(await waitFor(() => dialogs().length === 1)).toBe(true);

    openFoodSheet({ date: '2026-12-01', meal: 'dinner' });
    expect(dialogs()).toHaveLength(1);
  });

  test('onboarding wins a first-run race with a food tap', async () => {
    openOnboarding();
    openFoodSheet({ date: '2026-12-01', meal: 'breakfast' });

    expect(
      await waitFor(() => dialogs().some((dialog) => dialog.getAttribute('aria-label') === 'Set up Fuel'))
    ).toBe(true);
    expect(dialogs()).toHaveLength(1);
  });
});
