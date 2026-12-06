/* Offline support: app files are network-first (so updates arrive), libraries cache-first.
   Google Apps Script calls are never cached. */
const CACHE = 'myfinance-v5';
const SHELL = ['./', './index.html', './app.js', './demo-data.js', './manifest.webmanifest',
  './icon-192.png', './icon-512.png', './avatar.jpg', './favicon-32.png', './apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.hostname.includes('script.google') || u.hostname.includes('googleusercontent')) return;
  const lib = /jsdelivr|fonts\.(googleapis|gstatic)/.test(u.hostname);
  if (lib) {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => { const cp = res.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); return res; })));
  } else if (u.origin === location.origin) {
    e.respondWith(fetch(e.request).then(res => { const cp = res.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); return res; })
      .catch(() => caches.match(e.request).then(r => r || caches.match('./index.html'))));
  }
});
