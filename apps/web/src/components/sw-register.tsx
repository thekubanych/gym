'use client';

import { useEffect } from 'react';

/** Registers the service worker (in development it only handles push). */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const url = process.env.NODE_ENV === 'production' ? '/sw.js' : '/sw.js?mode=dev';
    navigator.serviceWorker.register(url, { scope: '/' }).catch(() => undefined);
  }, []);
  return null;
}
