'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { RoleGate, useAuth } from '@/components/AuthProvider';
import Icon from '@/components/Icon';
import { api, apiSWR, formatDate, formatDateTime, formatINR } from '@/lib/api';

// ACB → History: every generated bill, newest first; open one to see its preview and print it again
export default function AcbHistoryPage() {
  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <History />
    </RoleGate>
  );
}

function History() {
  const { user } = useAuth();
  const admin = user.role === 'ADMIN';
  const [q, setQ] = useState('');
  const [requests, setRequests] = useState(false); // only bills a branch asked to delete
  const [tick, setTick] = useState(0); // reload after Approve / Reject
  const [busy, setBusy] = useState(0);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const bad = Boolean(from && to && from > to);

  // Dashboard "Bill delete requests" opens /acb/history?requests=1
  useEffect(() => { if (new URLSearchParams(window.location.search).get('requests') === '1') setRequests(true); }, []);

  useEffect(() => {
    if (bad) return undefined;
    let live = true;
    const qs = new URLSearchParams({ page, ...(requests ? { requests: '1' } : {}), ...(q.trim() ? { q: q.trim() } : {}), ...(from ? { from } : {}), ...(to ? { to } : {}) });
    const t = setTimeout(() => apiSWR(`/acb/bills?${qs}`, (d) => live && (setData(d), setError(''))).catch((e) => live && setError(e.message)), q ? 250 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [q, from, to, page, bad, requests, tick]);

  const reset = (fn) => (e) => { fn(e.target.value); setPage(1); };

  // admin: Approve (= delete the bill) or Reject a branch's request, right in the list
  async function decide(b, approve) {
    if (busy) return;
    if (approve && !window.confirm(`Delete bill ${b.number} of ${b.party.name}?\n\nAsked by ${b.deleteRequest.by || 'a branch'}: ${b.deleteRequest.reason}\n\nThese dates can then be generated again.`)) return;
    setBusy(b.id);
    try {
      await api(approve ? `/acb/bills/${b.id}` : `/acb/bills/${b.id}/delete-request`, { method: 'DELETE' });
      setTick((t) => t + 1);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(0);
    }
  }

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">ACB · History</h1>
          <p className="page-sub">Bills generated before{data ? ` · ${data.count} bill${data.count === 1 ? '' : 's'}` : ''}. Open a bill to see it and print it again.</p>
        </div>
        <div className="page-actions">
          {(data?.requests > 0 || requests) && (
            <button type="button" className={requests ? 'primary-btn tool-btn' : 'secondary-btn tool-btn'} aria-pressed={requests} onClick={() => { setRequests((r) => !r); setPage(1); }}>
              <Icon name="trash" size={16} /> Delete requests ({data?.requests ?? 0})
            </button>
          )}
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
        {data && !data.count && <div className="empty-state"><Icon name="history" size={28} /><p>{requests ? 'No delete request waiting.' : q || from || to ? 'No bill matches.' : 'No bill generated yet.'}</p></div>}
        {data?.count > 0 && (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead><tr><th>Bill date</th><th>Client</th><th>Bill no.</th><th>Bill period</th><th className="num">Dockets</th><th className="num">Amount</th><th>By</th><th /></tr></thead>
                <tbody>
                  {data.bills.map((b) => (
                    <tr key={b.id}>
                      <td className="nowrap">{formatDate(b.billDate)}<div className="cell-sub">made {formatDateTime(b.createdAt)}</div></td>
                      <td><b>{b.party.name}</b>{b.deleteRequest && requests && <div className="cell-sub">Asked by {b.deleteRequest.by || 'a branch'} on {formatDateTime(b.deleteRequest.at)}: {b.deleteRequest.reason}</div>}</td>
                      <td className="nowrap">{b.number}{b.deleteRequest && <div><span className="ask-pill" title={`${b.deleteRequest.by}: ${b.deleteRequest.reason}`}>Delete asked</span></div>}</td>
                      <td className="nowrap">{formatDate(b.from)} – {formatDate(b.to)}</td>
                      <td className="num">{b.dockets}</td>
                      <td className="num strong">{formatINR(b.net)}</td>
                      <td>{b.by || '—'}</td>
                      <td className="num">
                        {admin && b.deleteRequest && requests ? (
                          <div className="bill-ask-btns row-end">
                            <button type="button" className="primary-btn tool-btn danger-fill" disabled={busy === b.id} onClick={() => decide(b, true)}>Approve</button>
                            <button type="button" className="secondary-btn tool-btn" disabled={busy === b.id} onClick={() => decide(b, false)}>Reject</button>
                            <Link href={`/acb/bill/${b.id}`} className="secondary-btn tool-btn">Open</Link>
                          </div>
                        ) : <Link href={`/acb/bill/${b.id}`} className="secondary-btn tool-btn">Open</Link>}
                      </td>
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
    </>
  );
}
