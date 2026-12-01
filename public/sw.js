/* Fuel service worker — offline shell. No third-party code, no network sync. */
const VERSION = 'fuel-v3';
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];

// Cache the shell and the hashed JS/CSS it references, so the very first
// offline launch after install has everything it needs.
async function precache() {
  const cache = await caches.open(VERSION);
  await cache.addAll(SHELL);
  const html = await (await cache.match('/index.html'))?.text();
  if (!html) return;
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1]);
  await Promise.allSettled([...new Set(assets)].map((url) => cache.add(url)));
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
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
    const cachePromise = caches.open(VERSION);
    const fresh = cachePromise
      .then((cache) =>
        fetch(request).then((response) => {
          if (!response.ok) return response;
          return cache.put('/index.html', response.clone()).then(() => response);
        })
      )
      .catch(() => null);
    // Keep the background refresh alive while the cached shell paints immediately.
    event.waitUntil(fresh);
    event.respondWith(
      cachePromise.then(async (cache) => {
        const cached = await cache.match('/index.html');
        return cached || (await fresh) || (await cache.match('/')) || Response.error();
      })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((hit) => {
      if (hit) return hit;
      return fetch(request).then((response) => {
        if (response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(VERSION).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
