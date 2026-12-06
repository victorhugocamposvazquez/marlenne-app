const SHELL = 'marlenne-shell-v30';
const PAGES = 'marlenne-pages-v3';

const PRECACHE = [
  '/manifest.json',
  '/logo.png',
  '/favicon.ico',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-1024.png',
  '/icon-maskable-512.png',
  '/apple-touch-icon.png',
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    await self.skipWaiting();
    const cache = await caches.open(SHELL);
    await Promise.all(PRECACHE.map(u => cache.add(u).catch(() => undefined)));
  })());
});

self.addEventListener('message', event => {
  const type = event.data && event.data.type;
  if (type === 'SKIP_WAITING') self.skipWaiting();
  if (type === 'CLEAR_PAGES') event.waitUntil(caches.delete(PAGES));
  if (type === 'BYPASS_NEXT' && event.data.pathname) {
    bypassNext.add(event.data.pathname);
    if (event.ports && event.ports[0]) event.ports[0].postMessage('ok');
  }
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL, PAGES]);
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => !keep.has(k)).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

function isHashedAsset(url) {
  if (url.pathname === '/sw.js') return false;
  return url.pathname.startsWith('/_next/static/')
    || /\.(png|js|css|woff2|wav|mp3)$/.test(url.pathname)
    || url.pathname === '/manifest.json';
}

function isLocalDev() {
  return self.location.hostname === 'localhost' || self.location.hostname === '127.0.0.1';
}

/** Auth y ops: sin interceptar (redirects, cookies, iframe soporte). */
function bypassServiceWorker(url) {
  if (url.pathname === '/ops-embed.html') return true;
  if (url.pathname.startsWith('/ops/')) return true;
  if (/^\/(login|auth\/|recuperar|registro)(\/|$)/.test(url.pathname)) return true;
  return false;
}

function offlineResponse() {
  return new Response('Sin conexión', {
    status: 503,
    statusText: 'Offline',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

function pageCacheUrl(req) {
  const url = new URL(req.url);
  url.searchParams.delete('_rsc');
  url.searchParams.set('__cache', req.headers.get('RSC') === '1' ? 'rsc' : 'doc');
  url.hash = '';
  return url.href;
}

/** El prefetch automático de un enlace es parcial: no vale como pantalla completa. */
function isPartialPrefetch(req) {
  return req.headers.get('Next-Router-Prefetch') === '1';
}

async function rememberPage(req, res) {
  if (isPartialPrefetch(req)) return;
  if (!res || !res.ok || res.redirected || res.type !== 'basic') return;
  const cache = await caches.open(PAGES);
  await cache.put(pageCacheUrl(req), res.clone());
}

async function matchPage(req) {
  const cache = await caches.open(PAGES);
  return cache.match(pageCacheUrl(req));
}

const pageGen = new Map();
const bypassNext = new Set();
let inflightRevalidate = null;

function bumpGen(req) {
  const key = pageCacheUrl(req);
  const gen = (pageGen.get(key) || 0) + 1;
  pageGen.set(key, gen);
  return { key, gen };
}

/** Una sola recarga a la vez. Cambiar de día cancela la anterior. */
function revalidate(req) {
  const key = pageCacheUrl(req);
  if (inflightRevalidate && inflightRevalidate.key === key) return inflightRevalidate.job;
  if (inflightRevalidate) inflightRevalidate.abort.abort();
  const abort = new AbortController();
  const { gen } = bumpGen(req);
  const job = (async () => {
    try {
      const res = await fetch(req, { signal: abort.signal });
      if (pageGen.get(key) !== gen) return;
      if (res && res.ok && !res.redirected && res.type === 'basic') await rememberPage(req, res);
    } catch { /* abort o red: la copia anterior sigue valiendo */ }
  })().finally(() => {
    if (inflightRevalidate && inflightRevalidate.job === job) inflightRevalidate = null;
  });
  inflightRevalidate = { key, job, abort };
  return job;
}

async function fetchAndStore(req) {
  const { key, gen } = bumpGen(req);
  try {
    const res = await fetch(req);
    if (pageGen.get(key) === gen && res && res.ok) void rememberPage(req, res.clone());
    return res;
  } catch {
    const cached = await matchPage(req);
    return cached || offlineResponse();
  }
}

/**
 * Si ya vimos esa pantalla, sale al momento y la red actualiza detrás.
 * La primera vez, o un prefetch parcial, va a la red.
 */
function takeBypass(req) {
  const path = new URL(req.url).pathname;
  if (!bypassNext.has(path)) return false;
  bypassNext.delete(path);
  return true;
}

async function openPage(req) {
  if (isPartialPrefetch(req)) return fetch(req);
  if (takeBypass(req)) return fetchAndStore(req);
  const cached = await matchPage(req);
  if (cached) return cached;
  return fetchAndStore(req);
}

async function cacheFirstAsset(req) {
  const cache = await caches.open(SHELL);
  const cached = await cache.match(req);
  if (cached) return cached;
  try {
    const res = await fetch(req);
    if (res.ok && res.type === 'basic') {
      void cache.put(req, res.clone());
    }
    return res;
  } catch {
    return new Response('', { status: 504, statusText: 'Gateway Timeout' });
  }
}

self.addEventListener('push', event => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: event.data ? event.data.text() : 'Marlén' };
  }
  const title = data.title || 'Marlén';
  const path = data.url || '/hoy';
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    icon: data.icon || '/icon-192.png',
    badge: data.badge || '/icon-192.png',
    tag: data.tag || 'staff-appt',
    data: { url: path },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const path = (event.notification.data && event.notification.data.url) || '/hoy';
  const target = new URL(path, self.location.origin).href;
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const client = all.find(c => {
      try { return new URL(c.url).origin === self.location.origin; } catch { return false; }
    });
    if (!client) {
      await self.clients.openWindow(target);
      return;
    }
    if (typeof client.postMessage === 'function') {
      client.postMessage({ type: 'OPEN_APPT', url: path });
    }
    try { await client.focus(); } catch { /* */ }
  })());
});

self.addEventListener('fetch', event => {
  if (isLocalDev()) return;
  const req = event.request;
  if (req.method !== 'GET') return;
  if (req.headers.get('range')) return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  if (url.pathname === '/sw.js' || url.pathname === '/app-build.txt') return;
  if (bypassServiceWorker(url)) return;

  if (isHashedAsset(url)) {
    event.respondWith(cacheFirstAsset(req));
    return;
  }

  const cachedP = matchPage(req);
  event.waitUntil((async () => {
    if (isPartialPrefetch(req)) return;
    if (await cachedP) await revalidate(req);
  })());
  event.respondWith(openPage(req));
});
