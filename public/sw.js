const CACHE = 'homewalk-v2';
const PRECACHE = [
  './',
  './manifest.webmanifest',
  './homewalk.svg',
  './icon-192.png',
  './icon-512.png',
];

function refresh(request) {
  return fetch(request).then((response) => {
    if (response.ok) {
      const copy = response.clone();
      void caches.open(CACHE).then((cache) => cache.put(request, copy));
    }
    return response;
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        Promise.allSettled(PRECACHE.map((url) => cache.add(url))),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE).then((cache) => cache.put('./', copy));
          }
          return response;
        })
        .catch(() =>
          caches.match(request).then((cached) => cached || caches.match('./')),
        ),
    );
    return;
  }

  // Hashed build bundles are immutable, so cache-first avoids extra requests.
  if (url.pathname.includes('/assets/')) {
    event.respondWith(
      caches.match(request).then((cached) => cached || refresh(request)),
    );
    return;
  }

  const revalidatable =
    url.pathname.includes('/samples/') ||
    url.pathname.includes('/garden/') ||
    /\.(svg|webp|png|css|js|webmanifest|json)$/i.test(url.pathname);
  if (!revalidatable) return;

  // Unhashed files use stale-while-revalidate so updates propagate after deploy.
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) {
        event.waitUntil(refresh(request).catch(() => undefined));
        return cached;
      }
      return refresh(request);
    }),
  );
});
