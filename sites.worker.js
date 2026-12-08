const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
  'permissions-policy': 'camera=(self), microphone=(), geolocation=()',
};

const NO_CACHE = new Set(['/', '/index.html', '/sw.js']);

function notFound() {
  return new Response('Not found', {
    status: 404,
    headers: {
      ...SECURITY_HEADERS,
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

/**
 * Sites serves the SPA shell for unknown paths. That is right for client
 * routes, but wrong for a missing hashed chunk: a 200 HTML response makes a
 * lazy import fail with a MIME error and makes cache.addAll accept a failed
 * asset. Treat file-like paths as files, never as SPA routes.
 */
function isFileLike(pathname) {
  return (
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/icons/') ||
    /\.[a-z0-9]+$/i.test(pathname)
  );
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const pathname = url.pathname;

    // The asset layer answers `/index.html` with a 307 to `/`. Serve the shell
    // directly instead: a redirected response can neither be precached
    // (`Cache.addAll` rejects it) nor answer a navigation (the browser fails it
    // with net::ERR_FAILED), so the redirect is what stranded returning
    // visitors on an older build.
    let assetRequest = request;
    if (pathname === '/index.html') {
      url.pathname = '/';
      assetRequest = new Request(url.toString(), request);
    }

    const response = await env.ASSETS.fetch(assetRequest);

    if (isFileLike(pathname) && !pathname.endsWith('.html')) {
      const type = response.headers.get('content-type') ?? '';
      if (type.toLowerCase().includes('text/html')) return notFound();
    }

    const headers = new Headers(response.headers);
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) headers.set(name, value);
    if (NO_CACHE.has(pathname)) {
      headers.set('cache-control', 'no-cache, must-revalidate');
    }
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },
};
