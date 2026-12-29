// kmaths Service Worker: offline app-shell + static data + diagram caching
const CACHE_NAME = 'kmaths-pwa-20261229001828';

const APP_SHELL_REL = [
  '',
  'index.html',
  'manifest.webmanifest',
  'static/css/styles.css',
  'static/css/plumi.css',
  'static/css/ultra-study.css',
  'static/js/app.js',
  'static/js/plumi_widgets.js',
  'static/js/offline_engine.js',
  'static/js/screenshot_copy.js',
  'static/js/online_pdf_builder.js',
  'static/js/ultra-study/index.js',
  'static/js/ultra-study/store.js',
  'static/js/ultra-study/covers.js',
  'static/js/ultra-study/bookshelf3d.js',
  'static/js/ultra-study/command_palette.js',
  'static/js/ultra-study/workspace.js',
  'static/js/views/today.js',
  'static/js/views/solve.js',
  'static/js/views/sunday.js',
  'static/js/views/completed.js',
  'static/js/views/flashcards.js',
  'static/img/plumi_alpine_scene.png',
  'static/js/views/explore.js',
  'static/js/views/interviews.js',
  'static/js/views/papers.js',
  'static/js/views/timed_exam.js',
  'static/js/views/analytics.js',
  'static/js/views/tools.js',
  'static/js/views/siklos.js',
  'static/js/views/textbooks.js',
  'static/icons/kmaths-icon.svg',
  'static/vendor/katex/katex.min.css',
  'static/vendor/katex/katex.min.js',
  'static/vendor/katex/contrib/auto-render.min.js',
  'static/vendor/html-to-image.min.js',
  'static/vendor/pdf-lib.min.js',
];

function scopedUrl(rel) {
  return new URL(rel, self.registration.scope).toString();
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      const urls = APP_SHELL_REL.map((r) => scopedUrl(r));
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
        ? (await cache.match(scopedUrl('index.html')))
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
    || p.endsWith('/data/siklos_modules.json')
    || p.endsWith('/data/textbooks_index.json')
    || p.endsWith('/api/offline-catalog')
    || p.endsWith('/api/offline-similarity')
    || p.endsWith('/api/siklos-modules')
    || p.endsWith('/api/textbooks')
  ) {
    event.respondWith(networkFirst(req, 4500));
  }
});
