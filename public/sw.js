// Pass-through service worker.
//
// It has no fetch handler, so every request, navigation included, goes to the
// network exactly as if no worker were installed. It never caches pages or RSC
// payloads: a cached document can pair stale markup with a newer React tree,
// and Safari fails to render a navigation answered from a worker.
//
// It stays registered only to replace earlier workers that did cache, and
// clears every cache they left behind.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  )
})
