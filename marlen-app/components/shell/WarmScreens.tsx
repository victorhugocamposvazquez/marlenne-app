'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Agenda y Clientas siempre se preparan: son pestañas del día a día. */
export default function WarmScreens() {
  const router = useRouter();

  useEffect(() => {
    if (!navigator.onLine) return;
    let stop = false;
    const timer = window.setTimeout(() => {
      if (stop || !navigator.onLine) return;
      router.prefetch('/agenda');
      router.prefetch('/clientas');
    }, 800);
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [router]);

  return null;
}
