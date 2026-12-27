'use client';

import { useEffect, useRef, useState } from 'react';

// Scroll story: our truck on the highway Jamnagar → Rajkot → Ahmedabad → Vadodara → Surat,
// then "ALL OVER INDIA DELIVERY" rises from the road. Pre-rendered Blender frames
// (design/hero-scene/road_scene.py) drawn on a canvas as you scroll — no live 3D.
//
// Smooth playback:
// - the frame on screen glides after the scroll position, so mouse-wheel steps don't jump;
// - between two frames the next one is faded in while moving; at rest it settles on one sharp frame;
// - frames are downloaded early (coarse pass first) and decoded off the main thread, a little ahead of you;
// - React re-renders only when the city / ending / hint changes, never per frame.
const FRAMES = 300;
const VERSION = 4; // bump when the frames are re-rendered (they are cached for a year)
const src = (size, i) => `/road/${size}/r_${String(i).padStart(3, '0')}.webp?v=${VERSION}`;
// frame where the truck passes each city's sign (road_scene.py prints them: "TIMING city …")
const CITIES = [
  { name: 'Jamnagar', at: 0 },
  { name: 'Rajkot', at: 89 },
  { name: 'Ahmedabad', at: 126 },
  { name: 'Vadodara', at: 163 },
  { name: 'Surat', at: 200 },
];
const CITY_LEAD = 15; // a city is "now" while its sign is coming up, a little before the truck passes it
const SWING = [208, 256]; // the camera slows down and turns towards the road ahead (road_scene.py)
const END_TEXT_FROM = 255; // the letters start breaking through the road
const HOLD = 0.06; // the last part of the scroll rests on the final frame
const FOLLOW = 11; // how quickly the frame on screen catches up with the scroll (per second)
const SETTLE_MS = 120; // scrolling stopped this long: settle on one whole frame (no half-mixed picture at rest)
const AHEAD = 12; // decoded frames kept ready in the direction you scroll…
const BEHIND = 4; // …and behind you
const KEEP = 18; // decoded frames further away than this are released

const cityIndex = (frame) => {
  let i = 0;
  CITIES.forEach((c, k) => { if (frame >= c.at - CITY_LEAD) i = k; });
  return i;
};
const smooth = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

export default function RoadStory() {
  const sectionRef = useRef(null);
  const canvasRef = useRef(null);
  const [ui, setUi] = useState({ city: 0, ending: false, hint: true });
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const section = sectionRef.current;
    const canvas = canvasRef.current;
    if (!section || !canvas) return undefined;
    const ctx = canvas.getContext('2d', { alpha: false });
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const size = window.matchMedia('(max-width: 820px)').matches ? 'sm' : 'lg';
    const conn = navigator.connection;
    // data saver / very slow network: every 4th frame only (the cross-fade still keeps it moving)
    const lite = !!(conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || '')));
    const ctrl = new AbortController();

    const state = new Uint8Array(FRAMES); // 0 = to fetch, 1 = fetching, 2 = have the bytes, 3 = gave up
    const fails = new Uint8Array(FRAMES);
    const blobs = new Array(FRAMES);
    const ready = new Map(); // decoded frames, ready to draw: index → ImageBitmap | HTMLImageElement
    const decoding = new Set();
    const broken = new Set();
    let inflight = 0;
    let loading = false;
    let alive = true;

    let target = 0; // frame the scroll position asks for (fractional)
    let cur = 0; // frame on screen; glides after target
    let visible = false;
    let raf = 0;
    let last = 0;
    let drawn = '';
    let cssW = 0;
    let cssH = 0;
    let uiNow = { city: 0, ending: false, hint: true };
    let lastScroll = 0;

    const allowed = (i) => (reduce.matches ? i === FRAMES - 1 : !lite || i % 4 === 0 || i === FRAMES - 1);

    // ---- download: frames around the viewer first, then coarse → fine passes over the whole story
    const ORDER = [FRAMES - 1];
    const queued = new Set(ORDER);
    [8, 4, 2, 1].forEach((step) => {
      for (let i = 0; i < FRAMES; i += step) if (!queued.has(i)) { queued.add(i); ORDER.push(i); }
    });
    let orderPos = 0;
    const nextToFetch = () => {
      const c = Math.round(visible ? cur : target);
      for (let d = 0; d <= 16; d++) {
        const a = c + d;
        if (a < FRAMES && !state[a] && allowed(a)) return a;
        const b = c - d;
        if (d <= 6 && b >= 0 && !state[b] && allowed(b)) return b;
      }
      while (orderPos < ORDER.length && (state[ORDER[orderPos]] || !allowed(ORDER[orderPos]))) orderPos++;
      return orderPos < ORDER.length ? ORDER[orderPos] : -1;
    };
    const pump = () => {
      while (loading && alive && inflight < 6) {
        const i = nextToFetch();
        if (i < 0) return;
        state[i] = 1;
        inflight++;
        fetch(src(size, i), { signal: ctrl.signal })
          .then((res) => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.blob();
          })
          .then((blob) => {
            blobs[i] = blob;
            state[i] = 2;
            if (visible) kick();
          })
          .catch(() => {
            fails[i]++;
            state[i] = fails[i] < 3 ? 0 : 3;
          })
          .finally(() => {
            inflight--;
            pump();
          });
      }
    };
    const startLoading = () => {
      if (loading) return;
      loading = true;
      pump();
    };

    // ---- decode off the main thread, only a window of frames around the one on screen
    const toImage = (blob) => new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const im = new Image();
      im.src = url;
      im.decode().then(() => resolve(im), reject).finally(() => URL.revokeObjectURL(url));
    });
    const decode = (i) => {
      decoding.add(i);
      const blob = blobs[i];
      const job = typeof createImageBitmap === 'function'
        ? createImageBitmap(blob).catch(() => toImage(blob))
        : toImage(blob);
      job.then((img) => {
        decoding.delete(i);
        if (!alive) { img.close?.(); return; }
        ready.set(i, img);
        if (visible) kick();
      }, () => {
        decoding.delete(i);
        broken.add(i);
      });
    };
    const decodable = (i) => i >= 0 && i < FRAMES && state[i] === 2 && !ready.has(i) && !decoding.has(i) && !broken.has(i);
    const ensure = () => {
      const c = Math.round(cur);
      const dir = target >= cur ? 1 : -1;
      const t = Math.round(target);
      const want = [t, t + dir]; // where a big jump will land
      for (let d = 0; d <= AHEAD; d++) {
        want.push(c + dir * d);
        if (d && d <= BEHIND) want.push(c - dir * d);
      }
      for (const i of want) {
        if (decoding.size >= 3) break;
        if (decodable(i)) decode(i);
      }
      for (const [i, img] of ready) {
        if (Math.abs(i - c) > KEEP && Math.abs(i - t) > 2) {
          img.close?.();
          ready.delete(i);
        }
      }
    };

    // ---- draw: the frame below the position, the next one faded in on top
    const pick = () => {
      const c0 = Math.floor(cur);
      let lo = -1;
      let hi = -1;
      for (let i = c0; i >= 0 && i >= c0 - 8; i--) if (ready.has(i)) { lo = i; break; }
      for (let i = c0 + 1; i < FRAMES && i <= c0 + 8; i++) if (ready.has(i)) { hi = i; break; }
      if (lo >= 0 && hi >= 0) return [lo, hi, (cur - lo) / (hi - lo)];
      if (lo >= 0 || hi >= 0) return [lo >= 0 ? lo : hi, -1, 0];
      let best = -1;
      for (const i of ready.keys()) if (best < 0 || Math.abs(i - cur) < Math.abs(best - cur)) best = i;
      return [best, -1, 0];
    };
    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const bw = Math.round(cssW * dpr);
      const bh = Math.round(cssH * dpr);
      if (!bw || !bh) return;
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw;
        canvas.height = bh;
        ctx.fillStyle = '#121213';
        ctx.fillRect(0, 0, bw, bh);
        drawn = '';
      }
      const [a, b, t] = pick();
      if (a < 0) return;
      const alpha = b >= 0 ? Math.round(t * 48) / 48 : 0;
      const portrait = bw < bh;
      const swing = smooth((cur - SWING[0]) / (SWING[1] - SWING[0]));
      const focus = 0.62 - 0.13 * swing;
      const key = `${a}|${alpha ? b : -1}|${alpha}|${bw}x${bh}|${portrait ? focus.toFixed(3) : ''}`;
      if (key === drawn) return;
      drawn = key;
      const A = ready.get(a);
      const ir = (A.naturalWidth || A.width) / (A.naturalHeight || A.height);
      let dw;
      let dh;
      let dx;
      let dy;
      if (!portrait) {
        // landscape: cover the screen
        if (bw / bh > ir) { dw = bw; dh = bw / ir; } else { dh = bh; dw = bh * ir; }
        dx = (bw - dw) / 2;
        dy = (bh - dh) / 2;
      } else {
        // portrait phone: a band across the middle, centred on the truck; at the end a little smaller so the
        // whole "ALL OVER INDIA DELIVERY" fits the narrow screen
        dh = bh * (0.5 - 0.08 * swing);
        dw = dh * ir;
        dx = Math.min(0, Math.max(bw - dw, bw / 2 - dw * focus));
        dy = (bh - dh) / 2;
        ctx.fillStyle = '#121213';
        ctx.fillRect(0, 0, bw, bh);
      }
      ctx.globalAlpha = 1;
      ctx.drawImage(A, dx, dy, dw, dh);
      if (alpha > 0) {
        ctx.globalAlpha = alpha;
        ctx.drawImage(ready.get(b), dx, dy, dw, dh);
        ctx.globalAlpha = 1;
      }
    };

    const syncUi = () => {
      const next = { city: cityIndex(cur), ending: cur >= END_TEXT_FROM, hint: cur < 3 };
      if (next.city !== uiNow.city || next.ending !== uiNow.ending || next.hint !== uiNow.hint) {
        uiNow = next;
        setUi(next);
      }
    };

    // ---- the loop: runs only while the picture is catching up (or a frame just arrived)
    const tick = (now) => {
      raf = 0;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const resting = now - lastScroll > SETTLE_MS;
      const goal = resting ? Math.round(target) : target;
      const gap = goal - cur;
      cur = Math.abs(gap) < (resting ? 0.02 : 0.01) ? goal : cur + gap * (1 - Math.exp(-FOLLOW * dt));
      ensure();
      draw();
      syncUi();
      if (cur !== goal || !resting) raf = requestAnimationFrame(tick);
      else last = 0;
    };
    function kick() {
      if (!raf && visible && alive) raf = requestAnimationFrame(tick);
    }

    const measure = () => {
      const r = section.getBoundingClientRect();
      const total = r.height - window.innerHeight;
      const p = total > 0 ? Math.min(1, Math.max(0, -r.top / total)) : 1;
      target = reduce.matches ? FRAMES - 1 : Math.min(1, p / (1 - HOLD)) * (FRAMES - 1);
    };
    const onScroll = () => {
      lastScroll = performance.now();
      measure();
      kick();
    };

    // start downloading ~3 screens before the story comes into view
    const nearIo = new IntersectionObserver(([e]) => { if (e.isIntersecting) startLoading(); },
      { rootMargin: '300% 0px' });
    // (nearly) on screen: decode + draw; arriving from above or below, the picture starts where the scroll is
    const visIo = new IntersectionObserver(([e]) => {
      const was = visible;
      visible = e.isIntersecting;
      if (visible && !was) {
        measure();
        cur = Math.round(target);
        drawn = '';
        kick();
      }
    }, { rootMargin: '25% 0px' });
    const ro = new ResizeObserver(([e]) => {
      cssW = e.contentRect.width;
      cssH = e.contentRect.height;
      drawn = '';
      measure();
      kick();
    });
    nearIo.observe(section);
    visIo.observe(section);
    ro.observe(canvas);

    const onReduce = () => {
      setReduced(reduce.matches);
      measure();
      cur = Math.round(target);
      drawn = '';
      orderPos = 0;
      pump();
      kick();
    };
    setReduced(reduce.matches);
    measure();
    cur = Math.round(target);
    window.addEventListener('scroll', onScroll, { passive: true });
    reduce.addEventListener('change', onReduce);
    return () => {
      alive = false;
      ctrl.abort();
      nearIo.disconnect();
      visIo.disconnect();
      ro.disconnect();
      window.removeEventListener('scroll', onScroll);
      reduce.removeEventListener('change', onReduce);
      if (raf) cancelAnimationFrame(raf);
      ready.forEach((img) => img.close?.());
      ready.clear();
    };
  }, []);

  const { city, ending, hint } = ui;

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
        {!reduced && hint && <p className="sx-road-hint" aria-hidden="true">Scroll to drive</p>}
      </div>
    </section>
  );
}
