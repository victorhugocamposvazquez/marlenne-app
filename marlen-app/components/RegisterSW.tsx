'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function RegisterSW() {
  const router = useRouter();

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    let timer = 0;
    const onFresh = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | undefined;
      if (data?.type !== 'PAGE_FRESH' || !data.url) return;
      const here = `${window.location.pathname}${window.location.search}`;
      if (data.url !== here) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => router.refresh(), 200);
    };
    navigator.serviceWorker.addEventListener('message', onFresh);
    return () => {
      window.clearTimeout(timer);
      navigator.serviceWorker.removeEventListener('message', onFresh);
    };
  }, [router]);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const nudge = () => {
      void navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(reg => {
        void reg.update().catch(() => undefined);
      }).catch(() => undefined);
    };
    nudge();
    const onVis = () => {
      if (document.visibilityState === 'visible') nudge();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pageshow', nudge);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pageshow', nudge);
    };
  }, []);
  return null;
}
