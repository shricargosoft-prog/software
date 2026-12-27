'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { RoleGate } from '@/components/AuthProvider';
import Icon from '@/components/Icon';
import { apiSWR, formatDate, formatDateTime, formatINR } from '@/lib/api';

// ACB → History: every generated bill, newest first; open one to see its preview and print it again
export default function AcbHistoryPage() {
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const bad = Boolean(from && to && from > to);

  useEffect(() => {
    if (bad) return undefined;
    let live = true;
    const qs = new URLSearchParams({ page, ...(q.trim() ? { q: q.trim() } : {}), ...(from ? { from } : {}), ...(to ? { to } : {}) });
    const t = setTimeout(() => apiSWR(`/acb/bills?${qs}`, (d) => live && (setData(d), setError(''))).catch((e) => live && setError(e.message)), q ? 250 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [q, from, to, page, bad]);

  const reset = (fn) => (e) => { fn(e.target.value); setPage(1); };

  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <div className="page-header">
        <div>
          <h1 className="page-title">ACB · History</h1>
          <p className="page-sub">Bills generated before{data ? ` · ${data.count} bill${data.count === 1 ? '' : 's'}` : ''}. Open a bill to see it and print it again.</p>
        </div>
        <div className="page-actions">
          <Link href="/acb/auto" className="secondary-btn tool-btn">Automatic</Link>
          <Link href="/acb/manual" className="secondary-btn tool-btn">Manual</Link>
        </div>
      </div>
      <div className="filters mis-tools">
        <label className="search-box grow">
          <Icon name="search" size={16} />
          <input type="search" placeholder="Client name or bill no." aria-label="Search bills" autoComplete="off" value={q} onChange={reset(setQ)} />
        </label>
      </div>
      <div className="mis-dates">
        <label className="field"><span>Bill date from</span><input type="date" value={from} onChange={reset(setFrom)} /></label>
        <label className="field"><span>Bill date to</span><input type="date" value={to} onChange={reset(setTo)} /></label>
        {(from || to) && <button type="button" className="link-like" onClick={() => { setFrom(''); setTo(''); setPage(1); }}>Clear dates</button>}
        {bad && <span className="field-error">From date is after To date</span>}
      </div>
      {error && <div className="alert error">{error}</div>}
      <section className="card">
        {!data && !error && <p className="muted">Loading…</p>}
        {data && !data.count && <div className="empty-state"><Icon name="history" size={28} /><p>{q || from || to ? 'No bill matches.' : 'No bill generated yet.'}</p></div>}
        {data?.count > 0 && (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead><tr><th>Bill date</th><th>Client</th><th>Bill no.</th><th>Bill period</th><th className="num">Dockets</th><th className="num">Amount</th><th>By</th><th /></tr></thead>
                <tbody>
                  {data.bills.map((b) => (
                    <tr key={b.id}>
                      <td className="nowrap">{formatDate(b.billDate)}<div className="cell-sub">made {formatDateTime(b.createdAt)}</div></td>
                      <td><b>{b.party.name}</b></td>
                      <td className="nowrap">{b.number}</td>
                      <td className="nowrap">{formatDate(b.from)} – {formatDate(b.to)}</td>
                      <td className="num">{b.dockets}</td>
                      <td className="num strong">{formatINR(b.net)}</td>
                      <td>{b.by || '—'}</td>
                      <td className="num"><Link href={`/acb/bill/${b.id}`} className="secondary-btn tool-btn">Open</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {data.pages > 1 && (
              <div className="pager">
                <span className="muted small">Page {data.page} of {data.pages}</span>
                <div>
                  <button type="button" className="secondary-btn tool-btn" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>← Previous</button>
                  <button type="button" className="secondary-btn tool-btn" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>Next →</button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </RoleGate>
  );
}
