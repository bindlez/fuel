import { describe, expect, test } from 'bun:test';
import { isTab, preloadRoute, type Tab } from '../src/ui/routes';

describe('route validation', () => {
  test('recognises only the five routes', () => {
    expect(isTab('today')).toBe(true);
    expect(isTab('plan')).toBe(true);
    expect(isTab('train')).toBe(true);
    expect(isTab('progress')).toBe(true);
    expect(isTab('settings')).toBe(true);
    expect(isTab('bogus')).toBe(false);
    expect(isTab('')).toBe(false);
    expect(isTab(null)).toBe(false);
  });

  test('a bad data-tab or today preload is a harmless no-op', () => {
    expect(() => preloadRoute('today')).not.toThrow();
    expect(() => preloadRoute('bogus' as Tab)).not.toThrow();
  });
});
