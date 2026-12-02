// kmaths Service Worker: offline app-shell + static data + diagram caching
const CACHE_NAME = 'kmaths-pwa-20261202233505';

const APP_SHELL_REL = [
  '',
  'index.html',
  'board.html',
  'manifest.webmanifest',
  'board-manifest.webmanifest',
  'static/css/styles.css',
  'static/css/board.css',
  'static/js/app.js',
  'static/js/board.js',
  'static/js/offline_engine.js',
  'static/js/views/today.js',
  'static/js/views/solve.js',
  'static/js/views/sunday.js',
  'static/js/views/completed.js',
  'static/js/views/flashcards.js',
  'static/js/views/explore.js',
  'static/js/views/interviews.js',
  'static/js/views/papers.js',
  'static/js/views/timed_exam.js',
  'static/js/views/analytics.js',
  'static/js/views/tools.js',
  'static/icons/kmaths-icon.svg',
  'static/vendor/katex/katex.min.css',
  'static/vendor/katex/katex.min.js',
  'static/vendor/katex/contrib/auto-render.min.js',
];

function scopedUrl(rel) {
  return new URL(rel, self.registration.scope).toString();
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      const scopeUrl = new URL(self.registration.scope);
      const isFlaskRoot = scopeUrl.pathname === '/' && !self.location.hostname.endsWith('.github.io');
      const urls = APP_SHELL_REL.map((r) => scopedUrl(r));
      if (isFlaskRoot) {
        urls.push(scopedUrl('board'));
      }
      await Promise.all(
        urls.map((u) =>
          fetch(u, { cache: 'reload' })
            .then((res) => (res.ok ? cache.put(u, res) : null))
            .catch(() => null)
        )
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

async function networkFirst(request, timeoutMs = 2500) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(request, { cache: 'no-cache', signal: controller.signal });
    clearTimeout(timer);
    if (res && res.ok) {
      cache.put(request, res.clone()).catch(() => {});
    }
    return res;
  } catch (_) {
    const cleanUrl = request.url.split('?')[0];
    return (
      (await cache.match(request))
      || (await cache.match(cleanUrl))
      || (request.mode === 'navigate'
        ? (await cache.match(scopedUrl(request.url.includes('/board') ? 'board.html' : 'index.html')))
        : null)
      || new Response('Offline', { status: 503, statusText: 'Offline' })
    );
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const hit = (await cache.match(request)) || (await cache.match(request.url.split('?')[0]));
  if (hit) return hit;
  try {
    const res = await fetch(request);
    if (res && res.ok) {
      cache.put(request, res.clone()).catch(() => {});
    }
    return res;
  } catch (_) {
    return new Response('', { status: 504 });
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const p = url.pathname;
  if (p.endsWith('/api/events') || p.endsWith('/api/sync-state')) return;

  if (
    p.includes('/static/vendor/')
    || p.includes('/api/diagrams/')
    || p.includes('/api/crops/')
    || p.includes('/data/diagrams/')
    || p.includes('/data/crops/')
  ) {
    event.respondWith(cacheFirst(req));
    return;
  }

  if (
    req.mode === 'navigate'
    || p.includes('/static/')
    || p.endsWith('/data/catalog.json')
    || p.endsWith('/data/papers_index.json')
    || p.endsWith('/data/similarity.json')
    || p.endsWith('/data/resources_hub.json')
    || p.endsWith('/api/offline-catalog')
    || p.endsWith('/api/offline-similarity')
  ) {
    event.respondWith(networkFirst(req, 2600));
  }
});
