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

async function sameBytes(a, b) {
  if (a.byteLength !== b.byteLength) return false;
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-1', a),
    crypto.subtle.digest('SHA-1', b),
  ]);
  const ua = new Uint8Array(ha);
  const ub = new Uint8Array(hb);
  for (let i = 0; i < ua.length; i += 1) if (ua[i] !== ub[i]) return false;
  return true;
}

function pagePath(req) {
  const url = new URL(req.url);
  url.searchParams.delete('_rsc');
  url.hash = '';
  return `${url.pathname}${url.search}`;
}

const notifiedAt = new Map();

async function notifyFresh(req) {
  const path = pagePath(req);
  const now = Date.now();
  if (now - (notifiedAt.get(path) || 0) < 5000) return;
  notifiedAt.set(path, now);
  const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of all) {
    client.postMessage({ type: 'PAGE_FRESH', url: path });
  }
}

/** Guarda la respuesta nueva. Avisa solo si cambió, para no refrescar en bucle. */
async function revalidate(req) {
  let res;
  try {
    res = await fetch(req);
  } catch {
    return;
  }
  if (!res || !res.ok || res.redirected || res.type !== 'basic') return;
  const cached = await matchPage(req);
  let changed = true;
  try {
    const freshBuf = await res.clone().arrayBuffer();
    if (cached) {
      const oldBuf = await cached.clone().arrayBuffer();
      changed = !(await sameBytes(oldBuf, freshBuf));
    }
  } catch {
    changed = true;
  }
  await rememberPage(req, res);
  if (!changed) return;
  await new Promise(resolve => setTimeout(resolve, 400));
  await notifyFresh(req);
}

async function fetchAndStore(req) {
  try {
    const res = await fetch(req);
    if (res && res.ok) void rememberPage(req, res.clone());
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
async function openPage(req) {
  if (isPartialPrefetch(req)) return fetch(req);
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
