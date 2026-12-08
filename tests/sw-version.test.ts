import { describe, expect, test } from 'bun:test';
import { serviceWorkerVersion } from '../scripts/sw-version.mjs';

describe('service worker cache version', () => {
  test('a CSS-only change gets a new cache name', () => {
    const before = ['assets/index-A.js', 'assets/index-A.css'];
    const after = ['assets/index-A.js', 'assets/index-B.css'];
    expect(serviceWorkerVersion(before)).not.toBe(serviceWorkerVersion(after));
  });

  test('shell content and order are covered deterministically', () => {
    const files = ['assets/index-A.js', 'assets/index-A.css'];
    expect(serviceWorkerVersion(files)).toBe(serviceWorkerVersion([...files].reverse()));
    expect(serviceWorkerVersion(files, [Buffer.from('old index')])).not.toBe(
      serviceWorkerVersion(files, [Buffer.from('new index')])
    );
  });
});
