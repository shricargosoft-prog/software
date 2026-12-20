'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { RoleGate } from '@/components/AuthProvider';
import Icon from '@/components/Icon';
import { Stat } from '@/components/ReportBits';
import { apiSWR, formatDate, formatINR } from '@/lib/api';

// Every client with its balance; a click opens the client's ledger
export default function LedgerPage() {
  const [data, setData] = useState(null);
  const [q, setQ] = useState('');
  const [due, setDue] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiSWR('/ledger', setData).catch((e) => setError(e.message));
  }, []);

  const find = q.trim().toLowerCase();
  const list = (data?.clients || []).filter((c) => c.name.toLowerCase().includes(find) && (!due || c.balance > 0));

  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Ledger</h1>
          <p className="page-sub">Bills, payments and balance of every client. Click a client to open its ledger or add a payment.</p>
        </div>
      </div>
      {error && <div className="alert error">{error}</div>}
      {data && (
        <div className="stats ledger-stats">
          <Stat label="To receive" value={formatINR(data.toReceive)} />
          <Stat label="Advance from clients" value={formatINR(data.advance)} />
        </div>
      )}
      <div className="filters">
        <label className="search-box grow">
          <Icon name="search" size={16} />
          <input type="search" placeholder="Client name" aria-label="Search clients" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <label className="ledger-due"><input type="checkbox" checked={due} onChange={(e) => setDue(e.target.checked)} /> Only with balance due</label>
      </div>
      <section className="card">
        {!data && !error && <p className="muted">Loading…</p>}
        {data && !list.length && <div className="empty-state"><Icon name="clients" size={28} /><p>{find || due ? 'No client matches.' : 'No clients yet.'}</p></div>}
        {list.length > 0 && (
          <table className="data-table">
            <thead><tr><th>Client</th><th>Branch</th><th>Last payment</th><th className="num">Billed</th><th className="num">Received</th><th className="num">Balance</th><th /></tr></thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id}>
                  <td><Link href={`/ledger/${c.id}`} className="row-link"><b>{c.name}</b></Link>{!c.isActive && <span className="muted small"> · inactive</span>}</td>
                  <td>{c.branch.name}</td>
                  <td>{formatDate(c.lastPayment)}</td>
                  <td className="num">{formatINR(c.debit)}</td>
                  <td className="num">{formatINR(c.credit)}</td>
                  <td className="num strong">{formatINR(Math.abs(c.balance))}{c.balance < 0 && <div className="cell-sub">Advance</div>}</td>
                  <td className="num"><Link href={`/ledger/${c.id}`} className="secondary-btn tool-btn" aria-label={`Open ledger of ${c.name}`}>Open</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </RoleGate>
  );
}
