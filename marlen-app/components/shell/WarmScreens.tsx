'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { isSlowNetwork } from '@/hooks/net-client';

/** Deja Agenda y Clientas listas. Leads y Ajustes se piden al abrirlos. */
export default function WarmScreens() {
  const router = useRouter();

  useEffect(() => {
    if (!navigator.onLine || isSlowNetwork()) return;
    let stop = false;
    const timer = window.setTimeout(() => {
      if (stop || !navigator.onLine || isSlowNetwork()) return;
      router.prefetch('/agenda');
      router.prefetch('/clientas');
    }, 1500);
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [router]);

  return null;
}
