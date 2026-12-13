'use client';

import Link from 'next/link';

// Horizontal bars (one series): label · bar · value at the tip.
// rows: [{ key, label, sub?, value, href? }]
export function BarList({ rows, format, color = 'var(--series-1)', empty = 'No data yet' }) {
  const max = Math.max(0, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="muted small">{empty}</p>;
  return (
    <ul className="barlist">
      {rows.map((r) => {
        const pct = max > 0 ? Math.max(0, (r.value / max) * 100) : 0;
        const label = (
          <>
            <span className="bl-name">{r.label}</span>
            {r.sub && <span className="bl-sub">{r.sub}</span>}
          </>
        );
        return (
          <li key={r.key} title={`${r.label}: ${format(r.value)}`}>
            <div className="bl-label">{r.href ? <Link href={r.href}>{label}</Link> : label}</div>
            <div className="bl-track">
              {pct > 0 && <span className="bl-bar" style={{ width: `${pct}%`, background: color }} />}
            </div>
            <div className="bl-value">{format(r.value)}</div>
          </li>
        );
      })}
    </ul>
  );
}

// One whole split into parts (e.g. Cash / To Pay / Account). parts: [{ key, label, value, color }]
export function SegmentedBar({ parts, format }) {
  const total = parts.reduce((s, p) => s + Math.max(0, p.value), 0);
  return (
    <div>
      <div className="segbar" role="img" aria-label={parts.map((p) => `${p.label} ${format(p.value)}`).join(', ')}>
        {total > 0 ? (
          parts
            .filter((p) => p.value > 0)
            .map((p) => {
              const share = (p.value / total) * 100;
              return (
                <span key={p.key} style={{ flexGrow: p.value, background: p.color }} title={`${p.label}: ${format(p.value)} (${share.toFixed(0)}%)`}>
                  {share >= 14 ? `${share.toFixed(0)}%` : ''}
                </span>
              );
            })
        ) : (
          <span className="segbar-empty">No revenue yet</span>
        )}
      </div>
      <ul className="legend legend-values">
        {parts.map((p) => (
          <li key={p.key}>
            <span className="key-dot" style={{ background: p.color }} /> {p.label} <b>{format(p.value)}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}
