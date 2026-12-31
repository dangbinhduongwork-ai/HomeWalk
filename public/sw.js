// The build replaces these two lines with a content hash and the file list.
const VERSION = 'dev';
const FILES = ['./'];

const PREFIX = 'homewalk-';
const CACHE = PREFIX + VERSION;

// Hashed bundles never change. Reuse them from an earlier version if possible.
async function store(cache, url) {
  const asset = url.includes('/assets/');
  const known = asset && (await caches.match(url, { ignoreVary: true }));
  if (known) {
    await cache.put(url, known);
    return;
  }
  const response = await fetch(url, { cache: asset ? 'default' : 'reload' });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  await cache.put(url, response);
}

// The current version comes first. An older one still serves tabs that were
// opened before a deploy removed their bundles from the server.
async function lookup(request) {
  const cache = await caches.open(CACHE);
  return (
    (await cache.match(request, { ignoreVary: true })) ||
    (await caches.match(request, { ignoreVary: true }))
  );
}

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
  // A version is only used once the complete app is available offline.
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => Promise.all(FILES.map((url) => store(cache, url))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => {
        const old = keys.filter(
          (key) => key.startsWith(PREFIX) && key !== CACHE,
        );
        return Promise.all(old.slice(0, -1).map((key) => caches.delete(key)));
      })
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    // Do not store this page: it may belong to a newer build whose bundles
    // are not cached yet. Offline visits use the page of this version.
    event.respondWith(
      fetch(request).catch(
        async () => (await lookup('./')) || Response.error(),
      ),
    );
    return;
  }

  if (url.pathname.includes('/assets/')) {
    event.respondWith(
      lookup(request).then((cached) => cached || refresh(request)),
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
    lookup(request).then((cached) => {
      if (cached) {
        event.waitUntil(refresh(request).catch(() => undefined));
        return cached;
      }
      return refresh(request);
    }),
  );
});
