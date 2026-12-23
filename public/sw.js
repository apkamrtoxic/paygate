/* Kryo Pay PWA service worker — network-first, ok same-origin static only. API/downloads never cached. */
const CACHE = 'kryopay-v17';
const SHELL = ['style.css', 'designs.css', 'glass.css', 'features.css', 'growth.css',
  'features3.css', 'digital5.css', 'features4.css', 'themes10.css', 'invoicetpl.css', 'copybtn.css',
  'aisetup.css', 'mobilemenu.css', 'sixth6.css', 'designnav.css', 'sidebar.css', 'liquid.css',
  'config.js', 'icons.js', 'designs.js', 'app.js', 'features.js', 'growth.js', 'features3.js',
  'digital5.js', 'features4.js', 'themes10.js', 'invoicetpl.js', 'copybtn.js', 'aisetup.js',
  'mobilemenu.js', 'sixth6.js', 'designnav.js', 'batch7.css', 'batch7.js', 'premium.css', 'premium.js',
  'premium2.css', 'premium2.js', 'diff.css', 'diff.js', 'subs.css', 'subs.js', 'menu-organize.js',
  'overload.css', 'site.css', 'home.css', 'home.js', 'manifest.webmanifest'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL).catch(() => {})).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message',e=>{if(e.data==='SKIP_WAITING')self.skipWaiting();});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.includes('/api/') ||
      url.pathname.includes('/downloads/') || /\.(zip|apk)$/i.test(url.pathname)) return;
  const isHtml=e.request.mode==='navigate'||/\.html$/.test(url.pathname)||url.pathname.endsWith('/');
  e.respondWith(
    fetch(e.request,isHtml?{cache:'no-store'}:undefined).then(r => {
      if (r.ok && r.type === 'basic' && !isHtml) {
        const copy = r.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
      }
      return r;
    }).catch(() => caches.match(e.request).then(hit => hit ||
      (e.request.mode === 'navigate' ? caches.match('/users/dashboard') : Response.error())))
  );
});
