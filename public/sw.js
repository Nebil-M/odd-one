const CACHE_PREFIX = 'odd-one-';
const BASE_PATH = new URL(self.registration.scope).pathname;
const CACHE_NAME = `${CACHE_PREFIX}v5-${BASE_PATH.replace(/[^a-z0-9]/gi, '_')}`;
// These URLs are relative to this service worker's scope. The same file works
// at a domain root or within a project path such as /odd-one/.
const appPath = (path) => `${BASE_PATH}${path.replace(/^\/+/, '')}`;
const CORE_URLS = [
  '/',
  '/offline.html',
  '/manifest.webmanifest',
  '/icon-180.png',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/icon.svg',
  '/icon-maskable.svg',
];

async function cacheCurrentShell() {
  const cache = await caches.open(CACHE_NAME);
  const shellResponse = await fetch(new Request(appPath('/'), { cache: 'reload' }));
  if (!shellResponse.ok) throw new Error('Failed to precache app shell');

  const html = await shellResponse.clone().text();
  const assetUrls = [...html.matchAll(/(?:src|href)=["']([^"']*\/assets\/[^"'#?]+(?:\?[^"']*)?)["']/g)]
    .map((match) => new URL(match[1], self.registration.scope).pathname)
    .filter((path) => path.startsWith(appPath('/assets/')));
  // Never install a cache that looks ready while its compiled app is missing.
  if (!assetUrls.some((url) => url.endsWith('.js')) || !assetUrls.some((url) => url.endsWith('.css'))) {
    throw new Error('App shell is missing essential assets');
  }

  // Fonts are referenced from the stylesheet, not the HTML, so read the CSS
  // too. Only the Latin subsets are precached; other subsets load on demand.
  const fontUrls = [];
  await Promise.all(assetUrls.filter((url) => url.endsWith('.css')).map(async (url) => {
    const response = await fetch(new Request(url, { cache: 'reload' }));
    if (!response.ok) return;
    const css = await response.text();
    for (const match of css.matchAll(/url\(["']?([^"')]+-latin-[^"')]*\.woff2)["']?\)/g)) {
      const path = new URL(match[1], new URL(url, self.location.origin)).pathname;
      if (path.startsWith(appPath('/assets/'))) fontUrls.push(path);
    }
  }));

  await Promise.all([...new Set([...CORE_URLS.slice(1).map(appPath), ...assetUrls, ...fontUrls])].map(async (url) => {
    const response = await fetch(new Request(url, { cache: 'reload' }));
    if (!response.ok) throw new Error(`Failed to precache ${url}`);
    await cache.put(url, response);
  }));

  // Publish the entry point only after every essential asset is cached.
  await cache.put(appPath('/'), shellResponse);
}

self.addEventListener('install', (event) => {
  event.waitUntil(cacheCurrentShell().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirstNavigation(request) {
  const cache = await caches.open(CACHE_NAME);

  try {
    // The shell and its compiled assets are installed atomically. Never replace
    // a cached shell with newer HTML ahead of its JS/CSS: a network drop mid-
    // release could otherwise leave the previous offline version unbootable.
    return await fetch(request);
  } catch {
    return (await cache.match(request))
      || (await cache.match(appPath('/')))
      || (await cache.match(appPath('/offline.html')));
  }
}

async function cacheFirstAsset(request) {
  // Vite's static assets can be sent with `Vary: Origin`. Install-time
  // precaching uses a different request mode than browser script/style loads,
  // so a normal CacheStorage lookup misses despite the URL being cached.
  // These requests are restricted below to static assets under this app scope.
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request.url, { ignoreVary: true });
  if (cached) return cached;

  const response = await fetch(request);
  if (response.ok) {
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  if (url.pathname.startsWith(appPath('/assets/')) || CORE_URLS.some((path) => appPath(path) === url.pathname)) {
    event.respondWith(cacheFirstAsset(request));
  }
});
