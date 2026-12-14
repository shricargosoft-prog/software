'use client';

import { useEffect, useRef, useState } from 'react';

// Scroll story: our truck on the highway Jamnagar → Rajkot → Ahmedabad → Vadodara → Surat,
// then "ALL OVER INDIA DELIVERY" rises from the road. Pre-rendered Blender frames
// (design/hero-scene/road_scene.py) drawn on a canvas as you scroll — no live 3D.
const FRAMES = 150;
const src = (size, i) => `/road/${size}/r_${String(i).padStart(3, '0')}.webp`;
// frame where the truck passes each city's sign (from road_scene.py's timing)
const CITIES = [
  { name: 'Jamnagar', at: 0 },
  { name: 'Rajkot', at: 47 },
  { name: 'Ahmedabad', at: 68 },
  { name: 'Vadodara', at: 89 },
  { name: 'Surat', at: 110 },
];
const END_TEXT_FROM = 122;

function cityIndex(frame) {
  let i = 0;
  CITIES.forEach((c, k) => { if (frame >= c.at - 10) i = k; });
  return i;
}

export default function RoadStory() {
  const sectionRef = useRef(null);
  const canvasRef = useRef(null);
  const [frame, setFrame] = useState(0);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const section = sectionRef.current;
    const canvas = canvasRef.current;
    if (!section || !canvas) return;
    const ctx = canvas.getContext('2d');
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const size = window.matchMedia('(max-width: 820px)').matches ? 'sm' : 'lg';
    const imgs = new Array(FRAMES);
    let want = 0;
    let shown = -1;
    let raf = 0;
    let started = false;

    const nearestLoaded = (i) => {
      for (let d = 0; d < FRAMES; d++) {
        if (imgs[i - d]?.complete && imgs[i - d].naturalWidth) return imgs[i - d];
        if (imgs[i + d]?.complete && imgs[i + d].naturalWidth) return imgs[i + d];
      }
      return null;
    };

    const draw = () => {
      raf = 0;
      const img = nearestLoaded(want);
      if (!img) return;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        shown = -1;
      }
      if (shown === img) return;
      shown = img;
      const cw = canvas.width;
      const ch = canvas.height;
      const ir = img.naturalWidth / img.naturalHeight;
      let dw, dh, dx, dy;
      if (cw / ch >= 1) {
        // landscape: cover the screen
        if (cw / ch > ir) { dw = cw; dh = cw / ir; } else { dh = ch; dw = ch * ir; }
        dx = (cw - dw) / 2;
        dy = (ch - dh) / 2;
      } else {
        // portrait phone: a band across the middle, centred on the truck (or on the letters at the end)
        dh = ch * 0.5;
        dw = dh * ir;
        const focus = want >= END_TEXT_FROM - 4 ? 0.5 : 0.62;
        dx = Math.min(0, Math.max(cw - dw, cw / 2 - dw * focus));
        dy = (ch - dh) / 2;
      }
      ctx.fillStyle = '#121213';
      ctx.fillRect(0, 0, cw, ch);
      ctx.drawImage(img, dx, dy, dw, dh);
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(draw); };

    const load = (i) => {
      if (imgs[i]) return;
      const im = new Image();
      im.decoding = 'async';
      im.onload = () => { if (Math.abs(i - want) < 6 || shown === -1) schedule(); };
      im.src = src(size, i);
      imgs[i] = im;
    };
    const loadAll = () => {
      if (started) return;
      started = true;
      // coarse pass first (every 10th frame) so any scroll position has something close, then fill in
      for (let i = 0; i < FRAMES; i += 10) load(i);
      let i = 0;
      const next = () => {
        for (let k = 0; k < 6 && i < FRAMES; k++, i++) load(i);
        if (i < FRAMES) setTimeout(next, 30);
      };
      next();
    };

    const onScroll = () => {
      const r = section.getBoundingClientRect();
      const total = r.height - window.innerHeight;
      const p = total > 0 ? Math.min(1, Math.max(0, -r.top / total)) : 1;
      const f = reduce.matches ? FRAMES - 1 : Math.round(p * (FRAMES - 1));
      if (f !== want) {
        want = f;
        setFrame(f);
        schedule();
      }
    };

    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) {
        load(reduce.matches ? FRAMES - 1 : 0);
        loadAll();
      }
    }, { rootMargin: '150% 0px' });
    io.observe(section);

    const onReduce = () => { setReduced(reduce.matches); onScroll(); schedule(); };
    setReduced(reduce.matches);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', schedule);
    reduce.addEventListener('change', onReduce);
    onScroll();
    return () => {
      io.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', schedule);
      reduce.removeEventListener('change', onReduce);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  const city = cityIndex(frame);
  const ending = frame >= END_TEXT_FROM;

  return (
    <section ref={sectionRef} className={`sx-road${reduced ? ' is-static' : ''}`} aria-labelledby="sx-road-title">
      <div className="sx-road-sticky">
        <canvas ref={canvasRef} className="sx-road-canvas" aria-hidden="true" />
        <div className="sx-road-shade" aria-hidden="true" />
        <div className={`sx-wrap sx-road-top${ending ? ' is-end' : ''}`}>
          <p className="sx-label">(On the road)</p>
          <h2 id="sx-road-title" className="sx-road-title">
            {ending ? <>All over India<br />delivery</> : <>Across Gujarat,<br />every day</>}
          </h2>
        </div>
        <ol className="sx-wrap sx-road-route" aria-label="Route">
          {CITIES.map((c, i) => (
            <li key={c.name} className={i < city || ending ? 'is-done' : i === city ? 'is-now' : undefined}
                aria-current={i === city && !ending ? 'step' : undefined}>
              <span className="sx-road-dot" aria-hidden="true" />
              {c.name}
            </li>
          ))}
        </ol>
        {!reduced && frame < 4 && <p className="sx-road-hint" aria-hidden="true">Scroll to drive</p>}
      </div>
    </section>
  );
}
