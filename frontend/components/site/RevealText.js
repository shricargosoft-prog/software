'use client';

import { useEffect, useRef, useState } from 'react';

// Big statement text whose words turn from grey to black as you scroll past it.
// Words wrapped in *stars* get the brand colour. Reduced motion → fully shown.
export default function RevealText({ text, as: Tag = 'p', className = '' }) {
  const ref = useRef(null);
  const words = text.split(' ');
  const [shown, setShown] = useState(0);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setShown(words.length); return; }
    let raf;
    const update = () => {
      raf = null;
      const r = ref.current?.getBoundingClientRect();
      if (!r) return;
      const vh = window.innerHeight;
      // 0 when the block's top reaches 85% of the screen, 1 when its bottom reaches 45%
      const p = (vh * 0.85 - r.top) / (r.height + vh * 0.4);
      setShown(Math.round(Math.max(0, Math.min(1, p)) * words.length));
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [words.length]);

  return (
    <Tag ref={ref} className={`sx-reveal ${className}`}>
      {words.map((w, i) => {
        const hot = w.startsWith('*');
        const clean = w.replace(/\*/g, '');
        return (
          <span key={i} className={`${i < shown ? 'on' : ''} ${hot ? 'hot' : ''}`}>
            {clean}{i < words.length - 1 ? ' ' : ''}
          </span>
        );
      })}
    </Tag>
  );
}
