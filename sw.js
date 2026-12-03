// Service worker: makes the app open instantly and work as a home-screen app.
// It only caches the app's own files. Your milestone data is NOT cached here.
// Bump VERSION whenever you deploy changes so phones pick up the new files.
const VERSION = 'v4';
const CACHE = `crescent-${VERSION}`;
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'config.js', 'manifest.webmanifest',
  'js/ui.js', 'js/dates.js', 'js/store.js', 'js/logs.js',
  'js/feed.js', 'js/diaper.js', 'js/sleep.js', 'js/firsts.js', 'js/nara.js',
  'icons/icon-192.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network first for our own files (so updates show up), falling back to cache when offline.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // leave Supabase calls alone
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
