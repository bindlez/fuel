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
});
