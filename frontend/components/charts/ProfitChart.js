'use client';

import { useMemo, useState } from 'react';
import LineChart, { Legend } from './LineChart';
import { formatDate, formatINR, formatINRShort, monthLabel, todayLocal } from '@/lib/api';

// Chart colours (validated categorical slots 1–3)
export const SERIES = {
  revenue: { key: 'revenue', label: 'Revenue', color: 'var(--series-1)' },
  expenses: { key: 'expenses', label: 'Expenses', color: 'var(--series-2)' },
  profit: { key: 'profit', label: 'Profit / loss', color: 'var(--series-3)' },
};

const VIEWS = [
  ['daily', 'Day by day'],
  ['running', 'Month running total'],
  ['monthly', 'Last 12 months'],
];

// Revenue vs expenses vs profit. daily = [{date, revenue, expenses, profit}], monthly = [{month, ...}]
export default function ProfitChart({ daily, monthly, month }) {
  const [view, setView] = useState('daily');
  const [showTable, setShowTable] = useState(false);

  const rows = useMemo(() => {
    if (view === 'monthly') return monthly;
    // Current month: stop at today (future days would show fake zeros)
    const today = todayLocal();
    const days = daily.filter((d) => d.date <= today);
    if (view === 'daily') return days;
    let r = 0;
    let e = 0;
    return days.map((d) => {
      r += d.revenue;
      e += d.expenses;
      return { ...d, revenue: Math.round(r * 100) / 100, expenses: Math.round(e * 100) / 100, profit: Math.round((r - e) * 100) / 100 };
    });
  }, [view, daily, monthly]);

  const series = [SERIES.revenue, SERIES.expenses, SERIES.profit];
  const isMonthly = view === 'monthly';
  const xLabel = (d) => (isMonthly ? monthLabel(d.month, true) : String(Number(d.date.slice(8))));
  const xTitle = (d) => (isMonthly ? monthLabel(d.month) : `${formatDate(d.date)}${view === 'running' ? ' (month so far)' : ''}`);

  return (
    <div>
      <div className="chart-toolbar">
        <div className="seg small-seg" role="radiogroup" aria-label="Chart view">
          {VIEWS.map(([v, label]) => (
            <button key={v} type="button" role="radio" aria-checked={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>
              {label}
            </button>
          ))}
        </div>
        <Legend series={series} />
      </div>
      {rows.length ? (
        <LineChart
          data={rows}
          series={series}
          xLabel={xLabel}
          xTitle={xTitle}
          format={formatINR}
          axisFormat={formatINRShort}
          ariaLabel={`Revenue, expenses and profit, ${isMonthly ? 'last 12 months' : monthLabel(month)}. Use left and right arrow keys to read values.`}
        />
      ) : (
        <p className="muted chart-empty">No days to show for {monthLabel(month)} yet.</p>
      )}
      <button type="button" className="link-like small" onClick={() => setShowTable((s) => !s)}>
        {showTable ? 'Hide table' : 'Show as table'}
      </button>
      {showTable && (
        <div className="table-scroll">
          <table className="data-table compact">
            <thead>
              <tr><th>{isMonthly ? 'Month' : 'Date'}</th><th className="num">Revenue</th><th className="num">Expenses</th><th className="num">Profit / loss</th></tr>
            </thead>
            <tbody>
              {rows.map((d) => (
                <tr key={d.date || d.month}>
                  <td>{xTitle(d)}</td>
                  <td className="num">{formatINR(d.revenue)}</td>
                  <td className="num">{formatINR(d.expenses)}</td>
                  <td className={`num ${d.profit < 0 ? 'neg' : ''}`}>{formatINR(d.profit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
