'use client';

// Small shared pieces for report pages: month picker, stat tiles, status chip, branch tabs.
import Icon from '@/components/Icon';
import { currentMonthLocal, monthLabel, shiftMonth } from '@/lib/api';
import { STATUS_LABELS } from '@/lib/tracking';

export function MonthPicker({ value, onChange }) {
  const thisMonth = currentMonthLocal();
  return (
    <div className="monthpicker">
      <button type="button" className="mp-btn" aria-label="Previous month" onClick={() => onChange(shiftMonth(value, -1))}>
        <Icon name="left" />
      </button>
      <label className="mp-label">
        <span className="sr-only">Month</span>
        <input type="month" value={value} max={thisMonth} onChange={(e) => e.target.value && onChange(e.target.value)} />
        <b aria-hidden="true">{monthLabel(value)}</b>
      </label>
      <button type="button" className="mp-btn" aria-label="Next month" disabled={value >= thisMonth} onClick={() => onChange(shiftMonth(value, 1))}>
        <Icon name="right" />
      </button>
    </div>
  );
}

// label · value · optional delta vs a named period (good = up is good)
export function Stat({ label, value, sub, delta, deltaLabel, goodWhenUp = true, tone, icon }) {
  let deltaEl = null;
  if (delta !== undefined && delta !== null && Number.isFinite(delta)) {
    const up = delta > 0;
    const flat = Math.abs(delta) < 0.5;
    const good = flat ? null : up === goodWhenUp;
    deltaEl = (
      <span className={`stat-delta ${good === null ? '' : good ? 'good' : 'bad'}`}>
        {!flat && <Icon name={up ? 'up' : 'down'} size={14} />}
        {flat ? '±0%' : `${up ? '+' : '−'}${Math.abs(delta).toFixed(0)}%`} {deltaLabel}
      </span>
    );
  }
  return (
    <div className={`stat ${tone ? `stat-${tone}` : ''}`}>
      <div className="stat-label">{icon && <Icon name={icon} size={16} />} {label}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
      {deltaEl}
    </div>
  );
}

export function pctChange(now, before) {
  if (!before) return null;
  return ((now - before) / Math.abs(before)) * 100;
}

export function StatusChip({ status }) {
  return <span className={`chip chip-${String(status).toLowerCase()}`}>{STATUS_LABELS[status] || status}</span>;
}

export function TypeChip({ type, toPay }) {
  if (type === 'ACCOUNT') return <span className="chip chip-account">Account</span>;
  return toPay ? <span className="chip chip-topay">To Pay</span> : <span className="chip chip-cash">Cash</span>;
}

// "All branches | Ahmedabad Hub | Baroda ..." tabs. value = branch id or '' for all
export function BranchTabs({ branches, value, onChange, allLabel = 'All branches', countKey }) {
  return (
    <div className="tabs" role="tablist" aria-label="Branch">
      <button type="button" role="tab" aria-selected={!value} className={!value ? 'on' : ''} onClick={() => onChange('')}>
        {allLabel}
      </button>
      {branches.map((b) => (
        <button key={b.id} type="button" role="tab" aria-selected={String(value) === String(b.id)} className={String(value) === String(b.id) ? 'on' : ''} onClick={() => onChange(String(b.id))}>
          {b.name}
          {countKey && <span className="tab-count">{b[countKey]}</span>}
        </button>
      ))}
    </div>
  );
}

// Profit / loss in words + icon (never colour alone)
export function ProfitBadge({ value }) {
  if (!value) return <span className="pl-badge">Break-even</span>;
  return value > 0 ? <span className="pl-badge profit">▲ Profit</span> : <span className="pl-badge loss">▼ Loss</span>;
}
