'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { isSlowNetwork } from '@/hooks/net-client';

/** Deja la agenda lista. El resto se pide cuando se abre, para no tapar el primer toque. */
export default function WarmScreens() {
  const router = useRouter();

  useEffect(() => {
    if (!navigator.onLine || isSlowNetwork()) return;
    let stop = false;
    const timer = window.setTimeout(() => {
      if (stop || !navigator.onLine) return;
      router.prefetch('/agenda');
    }, 1500);
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [router]);

  return null;
}
