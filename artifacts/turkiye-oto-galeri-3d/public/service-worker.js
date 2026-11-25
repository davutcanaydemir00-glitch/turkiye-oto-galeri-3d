const CACHE_NAME = 'oto-galeri-shell-v2';
const BASE_PATH = new URL('./', self.location.href).pathname;
const SHELL = [
  BASE_PATH,
  new URL('manifest.webmanifest', self.location.href).pathname,
  new URL('icon.svg', self.location.href).pathname,
  new URL('icons/icon-192.png', self.location.href).pathname,
  new URL('icons/icon-512.png', self.location.href).pathname,
  new URL('privacy.html', self.location.href).pathname,
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL)),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith('oto-galeri-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      ),
    ),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const requestUrl = new URL(event.request.url);
  if (requestUrl.origin !== self.location.origin) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(event.request);
          if (response.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(BASE_PATH, response.clone());
          }
          return response;
        } catch {
          const cached = await caches.match(BASE_PATH);
          if (cached) return cached;
          return Response.error();
        }
      })(),
    );
    return;
  }

  if (
    ['script', 'style', 'image', 'font', 'worker'].includes(event.request.destination)
  ) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(event.request);
        if (cached) return cached;
        try {
          const response = await fetch(event.request);
          if (response.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(event.request, response.clone());
          }
          return response;
        } catch {
          return Response.error();
        }
      })(),
    );
  }
});
