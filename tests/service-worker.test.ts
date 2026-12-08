import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8').replace(
  '__BUILD__',
  'test-build'
);

type Listener = (event: any) => void;

class FakeCache {
  readonly entries = new Map<string, Response>();

  key(input: Request | string): string {
    const raw = typeof input === 'string' ? input : input.url;
    return new URL(raw, 'https://fuel.test').pathname;
  }

  async addAll(inputs: string[]): Promise<void> {
    for (const input of inputs) {
      if (input.includes('missing')) throw new Error('missing asset');
      this.entries.set(this.key(input), new Response('asset'));
    }
  }

  async match(input: Request | string): Promise<Response | undefined> {
    return this.entries.get(this.key(input));
  }

  async put(input: Request | string, response: Response): Promise<void> {
    this.entries.set(this.key(input), response);
  }

  async keys(): Promise<{ url: string }[]> {
    return [...this.entries.keys()].map((path) => ({ url: `https://fuel.test${path}` }));
  }
}

interface HarnessOptions {
  active?: boolean;
  clients?: { id: string }[];
  manifest?: Record<string, { file?: string; css?: string[] }>;
  offline?: boolean;
  failManifest?: boolean;
}

function harness(options: HarnessOptions = {}) {
  const listeners = new Map<string, Listener[]>();
  const stores = new Map<string, FakeCache>();
  const deleted: string[] = [];
  let skipCalls = 0;
  let claimed = 0;
  const clients = options.clients ?? [];
  const manifest =
    options.manifest ??
    ({
      'index.html': { file: 'assets/index.js', css: ['assets/index.css'] },
      scan: { file: 'assets/barcode-scanner.js' },
    } as Record<string, { file?: string; css?: string[] }>);

  const cacheStorage = {
    async open(name: string) {
      let store = stores.get(name);
      if (!store) {
        store = new FakeCache();
        stores.set(name, store);
      }
      return store;
    },
    async keys() {
      return [...stores.keys()];
    },
    async delete(name: string) {
      deleted.push(name);
      return stores.delete(name);
    },
    async match(input: Request | string) {
      for (const store of stores.values()) {
        const hit = await store.match(input);
        if (hit) return hit;
      }
      return undefined;
    },
  };

  const fetch = async (input: Request | string) => {
    const url = typeof input === 'string' ? input : input.url;
    if (url.endsWith('/asset-manifest.json')) {
      if (options.failManifest) throw new Error('manifest unavailable');
      return { json: async () => manifest } as Response;
    }
    if (options.offline) throw new TypeError('offline');
    return new Response('network');
  };

  const self = {
    location: { origin: 'https://fuel.test' },
    registration: { active: options.active ? {} : null },
    clients: {
      async matchAll() {
        return clients;
      },
      async claim() {
        claimed++;
      },
    },
    async skipWaiting() {
      skipCalls++;
    },
    addEventListener(type: string, listener: Listener) {
      const list = listeners.get(type) ?? [];
      list.push(listener);
      listeners.set(type, list);
    },
  };

  new Function('self', 'caches', 'fetch', 'Response', source)(
    self,
    cacheStorage,
    fetch,
    Response
  );

  const dispatch = (type: string, event: Record<string, unknown>) => {
    const wait = { promise: Promise.resolve() as Promise<unknown> };
    const finalEvent = {
      ...event,
      waitUntil(promise: Promise<unknown>) {
        wait.promise = promise;
      },
      respondWith(promise: Promise<Response>) {
        wait.promise = promise;
      },
    };
    for (const listener of listeners.get(type) ?? []) listener(finalEvent);
    return wait.promise;
  };

  return { cacheStorage, stores, deleted, dispatch, skipCalls: () => skipCalls, claimed: () => claimed };
}

describe('service worker behavior', () => {
  test('first install precaches the shell and core chunks, skipping the scanner', async () => {
    const worker = harness();
    await worker.dispatch('install', {});
    const cache = worker.stores.get('fuel-test-build');
    expect(cache).toBeTruthy();
    expect(await cache!.match('/index.html')).toBeTruthy();
    expect(await cache!.match('/assets/index.css')).toBeTruthy();
    expect(await cache!.match('/assets/index.js')).toBeTruthy();
    expect(await cache!.match('/assets/barcode-scanner.js')).toBeUndefined();
    expect(worker.skipCalls()).toBe(1);
  });

  test('an install with an unreadable manifest fails closed', async () => {
    const worker = harness({ failManifest: true });
    await expect(worker.dispatch('install', {})).rejects.toThrow('manifest unavailable');
    expect(worker.deleted).toContain('fuel-test-build');
    expect(worker.skipCalls()).toBe(0);
  });

  test('an update waits while another window is open', async () => {
    const worker = harness({ active: true, clients: [{ id: 'tab-a' }] });
    await worker.dispatch('install', {});
    expect(worker.skipCalls()).toBe(0);
  });

  test('reload is refused while another window still needs the old chunks', async () => {
    const worker = harness({ active: true, clients: [{ id: 'tab-a' }, { id: 'tab-b' }] });
    const messages: unknown[] = [];
    const sourceClient = { id: 'tab-a', postMessage: (message: unknown) => messages.push(message) };
    await worker.dispatch('message', { data: { type: 'SKIP_WAITING' }, source: sourceClient });
    expect(worker.skipCalls()).toBe(0);
    expect(messages).toEqual([{ type: 'UPDATE_BLOCKED' }]);
  });

  test('the last window can activate the waiting worker', async () => {
    const worker = harness({ active: true, clients: [{ id: 'tab-a' }] });
    const sourceClient = { id: 'tab-a', postMessage: () => undefined };
    await worker.dispatch('message', { data: { type: 'SKIP_WAITING' }, source: sourceClient });
    expect(worker.skipCalls()).toBe(1);
  });

  test('activation removes older caches and claims clients', async () => {
    const worker = harness();
    await worker.cacheStorage.open('fuel-old');
    await worker.dispatch('activate', {});
    expect(worker.deleted).toContain('fuel-old');
    expect(worker.claimed()).toBe(1);
  });

  test('an uncached offline asset resolves to a network error, not a rejection', async () => {
    const worker = harness({ offline: true });
    await worker.dispatch('install', {});
    const response = await worker.dispatch('fetch', {
      request: new Request('https://fuel.test/assets/not-cached.js'),
    });
    expect(response.status).toBe(0);
    expect(response.type).toBe('error');
  });
});
