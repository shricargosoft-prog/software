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
        <svg width="64" height="64" viewBox="0 0 34 34">
          <rect x="1" y="1" width="32" height="32" rx="8" fill="#ff3401" />
          <path className="sx-loader-box" d="M9 13.5 17 9l8 4.5v8L17 26l-8-4.5z" fill="#fff" />
          <path d="M9 13.5 17 18l8-4.5M17 18v8" stroke="#ff3401" strokeWidth="1.6" fill="none" />
        </svg>
        <span className="sx-loader-name">Shree Express<b>Cargo</b></span>
      </div>
      <div className="sx-loader-foot">
        <span>Ahmedabad · All India</span>
        <span className="sx-loader-count">{String(count).padStart(3, '0')}</span>
      </div>
      <div className="sx-loader-bar"><i style={{ transform: `scaleX(${count / 100})` }} /></div>
    </div>
  );
}

