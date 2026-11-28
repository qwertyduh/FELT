// The emergency worker: shipped as /sw.js (docs/DEPLOY.md, "Killing the service worker") it removes
// the app's worker and everything it stored. It has no fetch handler and reloads no page.
/* global self, caches */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) await caches.delete(name);
      await self.registration.unregister();
    })(),
  );
});
