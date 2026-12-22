/* Kryo Pay PWA service worker — app-shell cache + offline fallback. API never cached. */
const CACHE = 'kryopay-v3';
const SHELL = ['app.html', 'index.html', 'style.css', 'designs.css', 'glass.css', 'features3.css',
  'config.js', 'icons.js', 'designs.js', 'app.js', 'features3.js', 'manifest.webmanifest'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL).catch(() => {})).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.includes('/api/')) return; // live data only
  e.respondWith(
    fetch(e.request).then(r => {
      const copy = r.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
      return r;
    }).catch(() => caches.match(e.request).then(hit => hit || caches.match('app.html')))
  );
});
