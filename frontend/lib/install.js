'use client';

import { useCallback, useEffect, useState } from 'react';

export const isInstalledApp = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

// Browsers inside other apps (Instagram, Facebook…) cannot add to the home screen
const iosCanInstall = () => isIOS() && /Safari\//.test(navigator.userAgent) && !/FBAN|FBAV|Instagram|Line\//.test(navigator.userAgent);

const NO_KEY = 'sec_install_no';
const NO_DAYS = 30;
export function installDismissed() {
  try { return Date.now() - Number(localStorage.getItem(NO_KEY) || 0) < NO_DAYS * 86_400_000; } catch { return true; }
}
export function dismissInstall() {
  try { localStorage.setItem(NO_KEY, String(Date.now())); } catch {}
}

// mode: 'prompt' = the browser can install now, 'ios' = the user does it from the Share menu, null = not possible / already installed
export function useInstall() {
  const [mode, setMode] = useState(null);
  useEffect(() => {
    const check = () => setMode(isInstalledApp() ? null : window.__install ? 'prompt' : iosCanInstall() ? 'ios' : null);
    check();
    window.addEventListener('sec-install', check);
    return () => window.removeEventListener('sec-install', check);
  }, []);

  const install = useCallback(async () => {
    const e = window.__install;
    if (!e) return;
    window.__install = null; // the browser allows each offer only once
    try {
      await e.prompt();
      if ((await e.userChoice).outcome !== 'accepted') dismissInstall();
    } finally {
      window.dispatchEvent(new Event('sec-install'));
    }
  }, []);
  return { mode, install };
}
