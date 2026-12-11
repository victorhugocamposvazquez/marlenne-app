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

const STALL_MS = 4000;
const REVALIDATE_GAP_MS = 800;

const pageGen = new Map();
const bypassNext = new Set();
let inflightRevalidate = null;
let foreground = 0;
let deferredReq = null;
let deferTimer = 0;

function bumpGen(req) {
  const key = pageCacheUrl(req);
  const gen = (pageGen.get(key) || 0) + 1;
  pageGen.set(key, gen);
  return { key, gen };
}

function tellClients(type) {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(all => {
    for (const client of all) client.postMessage({ type });
  }).catch(() => undefined);
}

let staleAnnounced = false;

function announceStale() {
  staleAnnounced = true;
  void tellClients('STALE_COPY');
}

function announceOk() {
  if (!staleAnnounced) return;
  staleAnnounced = false;
  void tellClients('NET_OK');
}

function beginRead() {
  foreground += 1;
  if (deferTimer) {
    clearTimeout(deferTimer);
    deferTimer = 0;
  }
}

function endRead() {
  foreground = Math.max(0, foreground - 1);
  if (foreground === 0) scheduleDeferred();
}

/** La recarga de fondo espera a que no haya otra lectura de pantalla. */
function queueRevalidate(req) {
  deferredReq = req.clone();
  scheduleDeferred();
}

function scheduleDeferred() {
  if (foreground > 0 || !deferredReq || deferTimer) return;
  deferTimer = setTimeout(() => {
    deferTimer = 0;
    if (foreground > 0 || !deferredReq) return;
    const req = deferredReq;
    deferredReq = null;
    void revalidate(req);
  }, REVALIDATE_GAP_MS);
}

/** Una sola recarga a la vez. Cambiar de día cancela la anterior. */
function revalidate(req) {
  const key = pageCacheUrl(req);
  if (inflightRevalidate && inflightRevalidate.key === key) return inflightRevalidate.job;
  if (inflightRevalidate) inflightRevalidate.abort.abort();
  const abort = new AbortController();
  const { gen } = bumpGen(req);
  const job = (async () => {
    const slow = setTimeout(() => { void tellClients('SLOW_NET'); }, STALL_MS);
    try {
      const res = await fetch(req, { signal: abort.signal });
      clearTimeout(slow);
      if (pageGen.get(key) !== gen) return;
      if (res && res.ok && !res.redirected && res.type === 'basic') await rememberPage(req, res);
    } catch {
      clearTimeout(slow);
    }
  })().finally(() => {
    if (inflightRevalidate && inflightRevalidate.job === job) inflightRevalidate = null;
  });
  inflightRevalidate = { key, job, abort };
  return job;
}

async function fetchAndStore(req) {
  const cached = await matchPage(req);
  const { key, gen } = bumpGen(req);
  const fetchP = fetch(req).then(
    res => ({ failed: false, res }),
    () => ({ failed: true, res: null }),
  );

  if (!cached) {
    const slow = setTimeout(() => { void tellClients('SLOW_NET'); }, STALL_MS);
    const got = await fetchP;
    clearTimeout(slow);
    if (!got.failed && got.res && got.res.ok && pageGen.get(key) === gen) {
      void rememberPage(req, got.res.clone());
      announceOk();
    }
    return got.res || offlineResponse();
  }

  let timer = 0;
  const stall = new Promise(resolve => {
    timer = setTimeout(() => resolve('stall'), STALL_MS);
  });
  const got = await Promise.race([
    fetchP.then(value => {
      clearTimeout(timer);
      return value;
    }),
    stall,
  ]);

  if (got !== 'stall' && !got.failed && got.res) {
    if (got.res.ok && pageGen.get(key) === gen) void rememberPage(req, got.res.clone());
    if (got.res.ok) announceOk();
    return got.res;
  }

  announceStale();
  if (got === 'stall') {
    void fetchP.then(async late => {
      if (late.failed || !late.res || !late.res.ok) return;
      if (pageGen.get(key) !== gen) return;
      await rememberPage(req, late.res.clone());
      announceOk();
    });
  }
  return cached;
}

/**
 * Si ya vimos esa pantalla, sale la copia. La red la actualiza cuando no hay
 * otra lectura en curso. Si tarda más de 4 s y hay copia, se queda la copia.
 */
function takeBypass(req) {
  const path = new URL(req.url).pathname;
  if (!bypassNext.has(path)) return false;
  bypassNext.delete(path);
  return true;
}

async function openPage(req) {
  if (isPartialPrefetch(req)) {
    beginRead();
    try {
      return await fetch(req);
    } finally {
      endRead();
    }
  }
  beginRead();
  try {
    if (takeBypass(req)) return await fetchAndStore(req);
    const cached = await matchPage(req);
    if (cached) {
      queueRevalidate(req);
      return cached;
    }
    return await fetchAndStore(req);
  } finally {
    endRead();
  }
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

  event.respondWith(openPage(req));
});
