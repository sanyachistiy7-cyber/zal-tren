// Offline cache for «Мой зал». Bump VERSION after changing any file so phones pick up the update.
const VERSION = 'zal-v2';
const FILES = ['./', './index.html', './program.json', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(VERSION)
      .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;

  // The program is what Claude updates: try the network first, fall back to the saved copy in the gym.
  if (url.pathname.endsWith('/program.json')) {
    e.respondWith(caches.open(VERSION).then(async cache => {
      try {
        const res = await withTimeout(fetch(req, { cache: 'no-store' }), 4000);
        if (res && res.ok) { cache.put('./program.json', res.clone()); return res; }
        throw new Error('bad');
      } catch (err) {
        return (await cache.match('./program.json')) || Response.error();
      }
    }));
    return;
  }

  // Everything else: cache first, so the gym needs no signal; refresh the copy in the background.
  e.respondWith(caches.open(VERSION).then(async cache => {
    const hit = await cache.match(req, { ignoreSearch: true });
    const net = fetch(req).then(res => {
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    const res = await net;
    return res || (req.mode === 'navigate' ? cache.match('./index.html') : Response.error());
  }));
});
