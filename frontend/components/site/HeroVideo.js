'use client';

import { useEffect, useRef } from 'react';

// Looping hero video (Blender render: the crew loading parcels into our truck).
// Silent, plays inline; smaller file on phones; paused for "reduce motion" and while off-screen.
export default function HeroVideo() {
  const ref = useRef(null);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = true;
    const sync = () => {
      if (reduce.matches || !visible) v.pause();
      else v.play().catch(() => {}); // autoplay can be refused (e.g. low-power mode): the poster stays
    };
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); });
    io.observe(v);
    reduce.addEventListener('change', sync);
    sync();
    return () => { io.disconnect(); reduce.removeEventListener('change', sync); };
  }, []);

  return (
    <video
      ref={ref}
      className="sx-hero-img"
      muted
      loop
      playsInline
      preload="auto"
      poster="/hero/loading-poster.jpg"
      aria-hidden="true"
      tabIndex={-1}
    >
      <source src="/hero/loading-sm.mp4" type="video/mp4" media="(max-width: 820px)" />
      <source src="/hero/loading.mp4" type="video/mp4" />
    </video>
  );
}
