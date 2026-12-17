// Service Worker: macht die App offline nutzbar.
// Strategie: zuerst das Netz (mit kurzer Wartezeit), sonst der Cache.
// So kommen Updates sofort an und ein alter Stand kann nicht „hängen bleiben“.
const CACHE = 'pear-tracker-v6';
const NETWORK_TIMEOUT_MS = 2500;
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './db.js',
  './buddy.js',
  './pushcam.js',
  './manifest.webmanifest',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/favicon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  const isNav = req.mode === 'navigate';
  const key = isNav ? './index.html' : req;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const fromNet = fetch(isNav ? './index.html' : req, { cache: 'no-cache' })
      .then((res) => {
        if (res && res.ok && !res.redirected) cache.put(key, res.clone());
        return res;
      });
    fromNet.catch(() => {});
    const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_TIMEOUT_MS, null));
    try {
      const res = await Promise.race([fromNet, timeout]);
      if (res && res.ok && !res.redirected) return res;
    } catch (e) { /* offline */ }
    const cached = await cache.match(key, { ignoreSearch: true });
    if (cached) return cached;
    return fromNet.catch(() => new Response('Offline', { status: 503 }));
  })());
});
