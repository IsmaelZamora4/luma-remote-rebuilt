import { SHELL, RELEASE } from './release.js';

const bucket = `luma-v2-${RELEASE}`;
self.addEventListener('install', event => {
  event.waitUntil(caches.open(bucket).then(cache => cache.addAll(SHELL)));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const obsolete = (await caches.keys()).filter(name => name.startsWith('luma-v2-') && name !== bucket);
    await Promise.all(obsolete.map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});
self.addEventListener('message', event => {
  if (event.data === 'LUMA_ACCEPT_VERSION') self.skipWaiting();
});
self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || url.search ||
      request.headers.has('authorization') || !SHELL.includes(url.pathname)) return;
  // APIs and commands use the network directly; there is no Background Sync handler.
  event.respondWith((async () => {
    const response = await (await caches.open(bucket)).match(url.pathname);
    return response || fetch(request);
  })());
});
