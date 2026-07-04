const CACHE_NAME = 'aao-office-v6';
// manifest.json and sw.js are intentionally excluded — always fetched fresh from server
const STATIC_ASSETS = [
  '/icon-192.png',
  '/icon-512.png',
  '/favicon.svg'
];
// These paths are NEVER cached — always network (app shell must always be fresh)
const NEVER_CACHE = ['/manifest.json', '/sw.js', '/', '/index.html'];

// Install - cache only static assets (never the app shell HTML)
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      return cache.addAll(STATIC_ASSETS).catch(e => {
        console.warn('Some assets failed to cache:', e);
      });
    }).then(() => self.skipWaiting())
  );
});

// Activate - clean old caches and take control immediately
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(cacheNames =>
      Promise.all(
        cacheNames
          .filter(name => name !== CACHE_NAME)
          .map(name => caches.delete(name))
      )
    ).then(() => self.clients.claim())
     .then(() => self.clients.matchAll({ type: 'window' }))
     .then(clients => clients.forEach(client => client.postMessage({ type: 'SW_UPDATED' })))
  );
});

// Fetch - smart strategy
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  const pathname = url.pathname;

  // External requests (Google Fonts etc) - network only, don't cache
  if (url.origin !== location.origin) {
    event.respondWith(
      fetch(event.request).catch(() => new Response('', { status: 503 }))
    );
    return;
  }

  // Navigation requests and the app shell — ALWAYS network-first so users
  // never get stuck on stale JS (e.g. a fixed Excel export bug). Falls back
  // to cache only when fully offline.
  if (event.request.mode === 'navigate' || NEVER_CACHE.includes(pathname)) {
    event.respondWith(
      fetch(event.request, { cache: 'no-store' })
        .then(response => {
          if (response && response.status === 200 && (pathname === '/' || pathname === '/index.html')) {
            const toCache = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put('/index.html', toCache));
          }
          return response;
        })
        .catch(() => caches.match('/index.html') || caches.match(event.request))
    );
    return;
  }

  // Same-origin static assets: cache-first strategy
  event.respondWith(
    caches.match(event.request).then(cached => {
      if (cached) return cached;

      return fetch(event.request).then(response => {
        if (!response || response.status !== 200) return response;

        const toCache = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(event.request, toCache));
        return response;
      }).catch(() => new Response('', { status: 503 }));
    })
  );
});
