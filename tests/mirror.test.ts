import { afterEach, describe, expect, test } from 'bun:test';
import { emptyState, getState, hydrate, hydrateMirror, migrate } from '../src/lib/store';

const entry = {
  id: 'mirror-entry',
  date: '2026-12-01',
  meal: 'lunch' as const,
  name: 'Mirror lunch',
  kcal: 500,
  p: 30,
  c: 50,
  f: 15,
  fiber: 6,
  at: 1,
};

const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

function installMirrorStorage(): string[] {
  const writes: string[] = [];
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      setItem: (_key: string, value: string) => writes.push(value),
    },
  });
  return writes;
}

afterEach(() => {
  hydrate(emptyState());
  if (originalLocalStorage) Object.defineProperty(globalThis, 'localStorage', originalLocalStorage);
  else Reflect.deleteProperty(globalThis, 'localStorage');
});

describe('clean mirror hydration', () => {
  test('a migrated state takes the fast path without changing records', () => {
    const clean = migrate({ version: 3, entries: [entry] });
    expect(clean.clean).toBe(true);

    hydrateMirror(clean);
    expect(getState().entries).toHaveLength(1);
    expect(getState().entries[0].name).toBe('Mirror lunch');
  });

  test('a clean flag does not bless a malformed record', () => {
    const clean = migrate({ version: 3, entries: [entry] });
    hydrateMirror({ ...clean, entries: [{ id: 'broken' }] });
    expect(getState().entries).toHaveLength(0);
  });

  test('a legacy mirror migrates and upgrades the synchronous mirror once', () => {
    const writes = installMirrorStorage();
    hydrateMirror({ version: 3, entries: [entry] });

    expect(getState().entries).toHaveLength(1);
    expect(getState().settings.profile.units).toBe('metric');
    expect(getState().clean).toBe(true);
    expect(writes).toHaveLength(1);
    expect(JSON.parse(writes[0]).clean).toBe(true);
  });
});
