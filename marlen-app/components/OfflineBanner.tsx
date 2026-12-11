'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { bypassPageCache } from '@/hooks/bypass-page-cache';
import { installNetSignals } from '@/hooks/net-client';

export default function OfflineBanner() {
  const router = useRouter();
  const [off, setOff] = useState(false);
  const [stale, setStale] = useState(false);
  const staleRef = useRef(false);

  useEffect(() => {
    installNetSignals();
    const show = () => setOff(true);
    const hide = () => {
      setOff(false);
      staleRef.current = false;
      setStale(false);
      void bypassPageCache(window.location.pathname).then(() => router.refresh());
    };
    const onStale = () => {
      staleRef.current = true;
      setStale(true);
    };
    const onOk = () => {
      if (!staleRef.current) return;
      staleRef.current = false;
      setStale(false);
      if (!navigator.onLine) return;
      router.refresh();
    };
    setOff(!navigator.onLine);
    window.addEventListener('offline', show);
    window.addEventListener('online', hide);
    window.addEventListener('marlen-stale-copy', onStale);
    window.addEventListener('marlen-net-ok', onOk);
    return () => {
      window.removeEventListener('offline', show);
      window.removeEventListener('online', hide);
      window.removeEventListener('marlen-stale-copy', onStale);
      window.removeEventListener('marlen-net-ok', onOk);
    };
  }, [router]);

  if (!off && !stale) return null;
  return (
    <p className="shrink-0 bg-ink px-4 py-2 text-center text-[13px] font-semibold text-white">
      Sin conexión. Ves la última copia.
    </p>
  );
}
