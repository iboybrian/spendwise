// Keeps the app's own files on the device so it opens without a connection.
// Only this site's files are stored. Expenses never pass through here: they
// live in local storage and reach Supabase through lib/sync.ts.
const CACHE = 'app';
const isAsset = (path) => /^\/(_expo\/static|assets)\//.test(path) || /\.(png|ico|json)$/.test(path);

// Vercel answers a missing file with index.html, which must not be kept as a script.
async function keep(cache, request, response) {
  const html = (response.headers.get('content-type') || '').includes('text/html');
  if (response.ok && !html) await cache.put(request, response.clone());
  return response;
}

// The page is stored last, once its script is in: a page whose script is
// missing would open blank offline.
async function keepPage(response) {
  const cache = await caches.open(CACHE);
  const html = await response.clone().text();
  const scripts = [...html.matchAll(/src="(\/_expo\/[^"]+)"/g)].map((m) => m[1]);
  if (!scripts.length) return;
  await Promise.all(scripts.map(async (src) => {
    if (!(await cache.match(src))) await keep(cache, src, await fetch(src));
    if (!(await cache.match(src))) throw new Error(`Could not store ${src}`);
  }));
  await cache.put('/', response);
  // Scripts from earlier deployments.
  for (const { url } of await cache.keys()) {
    const path = new URL(url).pathname;
    if (path.startsWith('/_expo/') && !scripts.includes(path)) await cache.delete(url);
  }
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(fetch('/', { cache: 'no-store' }).then(keepPage));
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    // Network first, so a new deployment shows up right away. The stored page
    // steps in when there is no answer, or none within 4 seconds.
    const network = fetch(request);
    event.waitUntil(network.then((r) => (r.ok ? keepPage(r.clone()) : undefined)).catch(() => {}));
    event.respondWith((async () => {
      const slow = new Promise((resolve) => setTimeout(resolve, 4000));
      const response = await Promise.race([network, slow]).catch(() => undefined);
      return response || (await caches.match('/')) || network;
    })());
  } else if (isAsset(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      return (await cache.match(request)) || keep(cache, request, await fetch(request));
    })());
  }
});
