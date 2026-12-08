/* Fuel service worker — offline shell. No network sync. */
// Replaced at build time from the asset manifest; no manual cache bump.
const VERSION = 'fuel-__BUILD__';

// The shell is cached at `/`, never `/index.html`. This host answers
// `/index.html` with a 307 to `/`, and a redirected response can neither be
// precached (`Cache.addAll` rejects it) nor satisfy a navigation (the browser
// fails it with `net::ERR_FAILED`). Precaching that redirect therefore failed
// the whole install, which left returning visitors pinned to a build the
// server no longer serves — with no way back in, because every reload hit the
// same broken cache. `sites.worker.js` serves `/index.html` as a plain 200 for
// the same reason; keep both in step.
const SHELL_URL = '/';
// Only files the offline app actually reads. Install icons are fetched by the
// browser when it installs the app; caching them adds bytes without helping a
// single offline screen.
const SHELL = [
  SHELL_URL,
  '/theme-init.js',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

// Last resort for a navigation with no network and no usable shell. A real
// document, because a rejected respondWith() shows the browser's own
// net::ERR_FAILED page, which reads as "this site is broken" rather than "you
// are offline". No script: the production CSP forbids inline script.
const OFFLINE_PAGE =
  '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
  '<title>Fuel — offline</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;' +
  'background:#08090a;color:#f4f6f8;font:400 15px/1.6 ui-sans-serif,-apple-system,"Segoe UI",Roboto,sans-serif;' +
  'text-align:center;padding:32px}a{color:#c6f24e}</style><b>FUEL</b>' +
  '<p>You are offline. Your diary is safe on this device — reconnect and reload.</p>' +
  '<p><a href="/">Try again</a></p>';

// Cache the shell plus every core screen chunk, so each route works offline on
// its first visit. The optional barcode decoder is deliberately left out: it is
// 454 kB, is only fetched when someone opens the scanner, and then joins the
// cache like any other runtime asset.
async function precache() {
  const cache = await caches.open(VERSION);
  try {
    await cache.addAll(SHELL);
    // A missing or redirected shell installs a worker that can only ever answer
    // navigations with an error page. Fail closed instead: the previous worker
    // keeps serving its complete cache and the next deploy retries the install.
    const shell = await cache.match(SHELL_URL, { ignoreVary: true });
    if (!shell || shell.redirected) throw new Error('shell is not a plain 200');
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

async function navigationResponse(request) {
  // Network first. The cached shell is the fallback, not the default: serving
  // it first is how a returning visitor stays pinned to chunk names a later
  // deploy no longer serves, with every reload landing on the same dead build.
  // The shell is 3 kB from the edge, so the boot screen covers the round trip.
  try {
    const fresh = await fetch(request);
    // A response with a redirect chain cannot answer a navigation; treat it as
    // a miss rather than handing the browser something it will fail.
    if (fresh.ok && !fresh.redirected) return fresh;
  } catch {
    /* offline: fall back to the shell installed with this build */
  }
  const cache = await caches.open(VERSION).catch(() => undefined);
  const cached = cache ? await cache.match(SHELL_URL, { ignoreVary: true }) : undefined;
  if (cached && !cached.redirected) return cached;
  return new Response(OFFLINE_PAGE, {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  });
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(navigationResponse(request));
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
