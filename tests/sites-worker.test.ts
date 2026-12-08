import { describe, expect, test } from 'bun:test';
import worker from '../sites.worker.js';

describe('Sites worker', () => {
  test('preserves the asset response and adds security headers', async () => {
    const response = await worker.fetch(new Request('https://fuel.example/'), {
      ASSETS: {
        fetch: async () =>
          new Response('<!doctype html><title>Fuel</title>', {
            status: 200,
            headers: { 'content-type': 'text/html; charset=utf-8' },
          }),
      },
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    expect(response.headers.get('x-frame-options')).toBe('DENY');
    expect(response.headers.get('permissions-policy')).toContain('camera=(self)');
    expect(await response.text()).toContain('Fuel');
  });

  test('keeps the worker script revalidatable', async () => {
    const response = await worker.fetch(new Request('https://fuel.example/sw.js'), {
      ASSETS: {
        fetch: async () => new Response('const VERSION = "fuel-test";'),
      },
    });
    expect(response.headers.get('cache-control')).toBe('no-cache, must-revalidate');
  });

  test('a missing file-like asset is a 404, not the SPA shell', async () => {
    for (const path of ['/assets/old-chunk.js', '/icons/missing.png', '/sw.js']) {
      const response = await worker.fetch(new Request(`https://fuel.example${path}`), {
        ASSETS: {
          fetch: async () =>
            new Response('<!doctype html><title>Fuel</title>', {
              status: 200,
              headers: { 'content-type': 'text/html; charset=utf-8' },
            }),
        },
      });
      expect(response.status).toBe(404);
      expect(response.headers.get('content-type')).toContain('text/plain');
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    }
  });

  test('a client route still gets the SPA shell', async () => {
    const response = await worker.fetch(new Request('https://fuel.example/settings'), {
      ASSETS: {
        fetch: async () =>
          new Response('<!doctype html><title>Fuel</title>', {
            status: 200,
            headers: { 'content-type': 'text/html; charset=utf-8' },
          }),
      },
    });
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('Fuel');
  });
});
