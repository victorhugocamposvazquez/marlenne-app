'use client';

import { useEffect, useState } from 'react';

type NetInfo = {
  saveData?: boolean;
  effectiveType?: string;
  addEventListener?: (type: string, fn: () => void) => void;
  removeEventListener?: (type: string, fn: () => void) => void;
};

const MARK_KEY = 'marlen-slow-until';
/** Unos minutos: prefetch y avisos no vuelven a competir en cuanto hay un cuelgue. */
const MARK_MS = 3 * 60 * 1000;

let installed = false;
let clearMarkTimer = 0;

function readMark(): number {
  try {
    const n = Number(sessionStorage.getItem(MARK_KEY));
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

function connectionSlow() {
  const c = (navigator as Navigator & { connection?: NetInfo }).connection;
  if (!c) return false;
  if (c.saveData) return true;
  return c.effectiveType === 'slow-2g' || c.effectiveType === '2g';
}

/** 2G, ahorro de datos, o una lectura que acaba de tardar demasiado. */
export function isSlowNetwork() {
  if (typeof navigator === 'undefined') return false;
  if (connectionSlow()) return true;
  return Date.now() < readMark();
}

/** La sesión queda limitada unos minutos. Safari no dice el tipo de red; el cuelgue sí. */
export function markSlowNetwork() {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(MARK_KEY, String(Date.now() + MARK_MS));
  } catch { /* modo privado */ }
  window.clearTimeout(clearMarkTimer);
  clearMarkTimer = window.setTimeout(() => {
    window.dispatchEvent(new Event('marlen-net'));
  }, MARK_MS);
  window.dispatchEvent(new Event('marlen-net'));
}

/** Avisos del service worker: lectura lenta, copia vieja, o la red ya respondió. */
export function installNetSignals() {
  if (installed || typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  installed = true;
  navigator.serviceWorker.addEventListener('message', (event: MessageEvent) => {
    const type = (event.data as { type?: string } | null)?.type;
    if (type === 'SLOW_NET' || type === 'STALE_COPY') markSlowNetwork();
    if (type === 'STALE_COPY') window.dispatchEvent(new Event('marlen-stale-copy'));
    if (type === 'NET_OK') window.dispatchEvent(new Event('marlen-net-ok'));
  });
}

/** En 2g, ahorro de datos o tras un cuelgue no se piden el resto de pestañas a la vez. */
export function usePrefetchOk() {
  const [ok, setOk] = useState(true);
  useEffect(() => {
    const sync = () => setOk(!isSlowNetwork());
    sync();
    window.addEventListener('marlen-net', sync);
    const c = (navigator as Navigator & { connection?: NetInfo }).connection;
    c?.addEventListener?.('change', sync);
    return () => {
      window.removeEventListener('marlen-net', sync);
      c?.removeEventListener?.('change', sync);
    };
  }, []);
  return ok;
}
