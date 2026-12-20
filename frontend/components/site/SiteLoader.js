'use client';

import { useEffect, useState } from 'react';

const KEY = 'sx-loaded';

// First-visit loader: dark screen, logo, 0 → 100 counter, then slides up.
// Shown once per browser session. A CSS fallback hides it even if JavaScript fails,
// and an inline script in the home page (key 'sx-loaded') skips it on repeat visits before first paint.
export default function SiteLoader() {
  const [count, setCount] = useState(0);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (sessionStorage.getItem(KEY) || document.documentElement.hasAttribute('data-sx-loaded')) {
      setDone(true);
      return;
    }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const duration = reduce ? 300 : 1300;
    const start = performance.now();
    let raf;
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration);
      setCount(Math.round(100 * (1 - Math.pow(1 - p, 3)))); // ease-out
      if (p < 1) raf = requestAnimationFrame(tick);
      else {
        sessionStorage.setItem(KEY, '1');
        setTimeout(() => setDone(true), reduce ? 0 : 180);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className={`sx-loader ${done ? 'is-done' : ''}`} aria-hidden="true">
      <div className="sx-loader-mark">
        <img src="/brand/logo.svg" width="460" height="88" alt="" />
      </div>
      <div className="sx-loader-foot">
        <span>Bhiwandi · All India</span>
        <span className="sx-loader-count">{String(count).padStart(3, '0')}</span>
      </div>
      <div className="sx-loader-bar"><i style={{ transform: `scaleX(${count / 100})` }} /></div>
    </div>
  );
}

