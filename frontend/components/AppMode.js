'use client';

import { useEffect } from 'react';
import { isIOS, isInstalledApp } from '@/lib/install';

// Mounted on every page, renders nothing.
// 1. Service worker: only shows a friendly page when there is no internet (public/sw.js).
// 2. Installed app: pages that open in a new tab on the website (Print docket…) open in the same window,
//    because a new window would leave the app (on an iPhone without the login). Those pages have a Back button.
//    A half-filled booking form is kept on Android: there the new window has the login too.
export default function AppMode() {
  useEffect(() => {
    if (process.env.NODE_ENV === 'production') navigator.serviceWorker?.register('/sw.js').catch(() => {});
    if (!isInstalledApp()) return undefined;
    const onClick = (e) => {
      const a = e.target.closest?.('a[target="_blank"]');
      if (!a || a.origin !== window.location.origin || a.pathname.startsWith('/api/')) return;
      if (!isIOS() && a.closest('.booking')) return;
      e.preventDefault();
      window.location.assign(a.href);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);
  return null;
}
