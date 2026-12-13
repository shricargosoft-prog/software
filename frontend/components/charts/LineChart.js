'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

// Clean round tick values for the y axis
function niceTicks(min, max, count = 5) {
  if (min === max) max = min + 1;
  const rough = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const err = rough / mag;
  const step = (err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1) * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 100) / 100);
  return ticks;
}

const PAD = { top: 14, right: 18, bottom: 30, left: 62 };

/**
 * Multi-line chart with one y axis, crosshair + tooltip (mouse, touch and ←/→ keys).
 * data: [{...}], series: [{ key, label, color }], xLabel(row) -> short label,
 * xTitle(row) -> tooltip heading, format(value) -> text, axisFormat(value) -> tick text.
 */
export default function LineChart({ data, series, xLabel, xTitle, format, axisFormat, height = 280, ariaLabel }) {
  const wrapRef = useRef(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.floor(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = data.length;
  const plotW = width - PAD.left - PAD.right;
  const plotH = height - PAD.top - PAD.bottom;

  const { ticks, y, x } = useMemo(() => {
    const values = data.flatMap((d) => series.map((s) => Number(d[s.key]) || 0));
    const t = niceTicks(Math.min(0, ...values), Math.max(0, ...values));
    const lo = t[0];
    const hi = t[t.length - 1];
    return {
      ticks: t,
      y: (v) => PAD.top + plotH - ((v - lo) / (hi - lo || 1)) * plotH,
      x: (i) => PAD.left + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW),
    };
  }, [data, series, plotH, plotW, n]);

  // About 6–8 x labels, evenly spread, always including the last one
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 70))));
  const xTicks = data.map((_, i) => i).filter((i) => i % every === 0 || i === n - 1).filter((i, k, arr) => i === n - 1 || arr[k + 1] - i >= every * 0.6);

  function indexAt(clientX) {
    const rect = wrapRef.current.getBoundingClientRect();
    const px = clientX - rect.left - PAD.left;
    return Math.max(0, Math.min(n - 1, Math.round((px / plotW) * (n - 1))));
  }

  function onKey(e) {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const step = e.key === 'ArrowRight' ? 1 : -1;
      setHover((h) => Math.max(0, Math.min(n - 1, (h ?? (step > 0 ? -1 : n)) + step)));
    } else if (e.key === 'Escape') setHover(null);
  }

  const zeroY = y(0);
  const hoverRow = hover !== null ? data[hover] : null;
  const tipLeft = hover !== null ? x(hover) : 0;

  return (
    <div
      ref={wrapRef}
      className="linechart"
      tabIndex={0}
      role="img"
      aria-label={ariaLabel}
      onPointerMove={(e) => n && setHover(indexAt(e.clientX))}
      onPointerDown={(e) => n && setHover(indexAt(e.clientX))}
      onPointerLeave={() => setHover(null)}
      onKeyDown={onKey}
      onBlur={() => setHover(null)}
    >
      <svg width={width} height={height} aria-hidden="true">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} className={t === 0 ? 'lc-zero' : 'lc-grid'} />
            <text x={PAD.left - 8} y={y(t)} className="lc-tick" textAnchor="end" dominantBaseline="middle">
              {axisFormat ? axisFormat(t) : t}
            </text>
          </g>
        ))}
        {xTicks.map((i) => (
          <text key={i} x={x(i)} y={height - 8} className="lc-tick" textAnchor={i === 0 && n > 1 ? 'start' : i === n - 1 && n > 1 ? 'end' : 'middle'}>
            {xLabel(data[i], i)}
          </text>
        ))}
        {hover !== null && <line x1={tipLeft} x2={tipLeft} y1={PAD.top} y2={PAD.top + plotH} className="lc-cross" />}
        {series.map((s) => {
          const pts = data.map((d, i) => `${x(i).toFixed(1)},${y(Number(d[s.key]) || 0).toFixed(1)}`);
          return n > 1 ? (
            <polyline key={s.key} points={pts.join(' ')} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          ) : null;
        })}
        {/* End dots (and hovered dots) with a white ring */}
        {series.map((s) => {
          const i = hover ?? n - 1;
          if (i < 0 || !data[i]) return null;
          return <circle key={s.key} cx={x(i)} cy={y(Number(data[i][s.key]) || 0)} r="4.5" fill={s.color} stroke="#fff" strokeWidth="2" />;
        })}
        {zeroY < PAD.top + plotH - 1 && zeroY > PAD.top && (
          <text x={width - PAD.right} y={zeroY - 5} className="lc-tick" textAnchor="end">0</text>
        )}
      </svg>
      {hoverRow && (
        <div className="lc-tip" style={{ left: Math.min(Math.max(tipLeft, 90), width - 90) }} role="status">
          <div className="lc-tip-title">{xTitle ? xTitle(hoverRow) : xLabel(hoverRow, hover)}</div>
          {series.map((s) => (
            <div key={s.key} className="lc-tip-row">
              <span className="key-line" style={{ background: s.color }} />
              <b>{format(Number(hoverRow[s.key]) || 0)}</b>
              <span>{s.label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function Legend({ series }) {
  return (
    <ul className="legend">
      {series.map((s) => (
        <li key={s.key}>
          <span className="key-line" style={{ background: s.color }} /> {s.label}
        </li>
      ))}
    </ul>
  );
}
