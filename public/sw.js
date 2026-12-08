/* Fuel service worker — offline shell. No network sync. */
// Replaced at build time from the asset manifest; no manual cache bump.
const VERSION = 'fuel-__BUILD__';
// Only files the offline app actually reads. Install icons are fetched by the
// browser when it installs the app; caching them adds bytes without helping a
// single offline screen.
const SHELL = ['/index.html', '/theme-init.js', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];

// Cache the shell plus every core screen chunk, so each route works offline on
// its first visit. The optional barcode decoder is deliberately left out: it is
// 454 kB, is only fetched when someone opens the scanner, and then joins the
// cache like any other runtime asset.
async function precache() {
  const cache = await caches.open(VERSION);
  try {
    await cache.addAll(SHELL);
    const assets = new Set();
    // A missing or malformed manifest means the lazy route chunks cannot be
    // enumerated. Fail the install instead of activating a half-cached shell;
    // the previous worker keeps serving its complete cache.
    const manifest = await (await fetch('/asset-manifest.json', { cache: 'reload' })).json();
    for (const entry of Object.values(manifest)) {
      if (!entry || typeof entry !== 'object') continue;
      if (entry.file && !entry.file.includes('barcode-scanner')) assets.add(`/${entry.file}`);
      for (const css of entry.css ?? []) assets.add(`/${css}`);
    }
    if (!assets.size) throw new Error('asset manifest is empty');
    await cache.addAll([...assets]);
  } catch (error) {
    // Do not leave a partial future-version cache behind after a failed install.
    await caches.delete(VERSION).catch(() => undefined);
    throw error;
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    precache().then(async () => {
      // Activate immediately only when no open page could still need the
      // previous cache. Otherwise the old worker keeps serving its old chunks
      // until the last client closes; a waiting update must not strand an open
      // page that has not visited every route yet.
      const clients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      // First install has no older chunks to strand; an update must wait for
      // every open page to close before taking over.
      if (!self.registration.active || !clients.length) await self.skipWaiting();
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'SKIP_WAITING') return;
  event.waitUntil(
    (async () => {
      // A reload in one tab must never strand another tab that is still
      // running the old HTML and may not have visited every lazy route yet.
      // Activate only when this page is the last Fuel window open.
      const windows = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      const others = windows.filter((client) => client.id !== event.source?.id);
      if (others.length) {
        event.source?.postMessage({ type: 'UPDATE_BLOCKED' });
        return;
      }
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    // Serve the versioned shell from cache. A new build gets a new cache name
    // at install time; never overwrite this cache with a newer index from the
    // network, or an offline launch could pair new HTML with old chunks.
    event.respondWith(
      caches.open(VERSION).then(async (cache) => {
        const cached = await cache.match('/index.html', { ignoreVary: true });
        if (cached) return cached;
        try {
          const fresh = await fetch(request);
          if (fresh.ok) return fresh;
        } catch {
          /* offline and no cached shell */
        }
        return Response.error();
      })
    );
    return;
  }

  event.respondWith(
    // Vite's preview sends `Vary: Origin`. The install-time precache has no
    // Origin header, while a module import does, so a plain match misses and
    // the offline route fails. Same-origin assets are safe to match by URL.
    caches.match(request, { ignoreVary: true }).then((hit) => {
      if (hit) return hit;
      return fetch(request)
        .then((response) => {
          if (response.ok && response.type === 'basic') {
            const copy = response.clone();
            // A failed runtime cache write must not become an unhandled
            // rejection; the network response is still valid.
            void caches
              .open(VERSION)
              .then((cache) => cache.put(request, copy))
              .catch(() => undefined);
          }
          return response;
        })
        // An uncached asset requested offline is a normal network miss, not an
        // unhandled rejection. Let the caller see a clean network error.
        .catch(() => Response.error());
    })
  );
});
