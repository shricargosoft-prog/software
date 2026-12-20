'use client';

import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useState } from 'react';
import { RoleGate } from '@/components/AuthProvider';
import BillDates from '@/components/BillDates';
import Icon from '@/components/Icon';
import { apiSWR, currentMonthLocal, todayLocal } from '@/lib/api';

// ACB = Account Client Bill: every client with a Generate Bill button; it asks the dates, then shows the bill formats
export default function AcbPage() {
  const router = useRouter();
  const [parties, setParties] = useState(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null); // client whose dates are being asked
  const [error, setError] = useState('');

  useEffect(() => {
    apiSWR('/parties', (d) => setParties(d.parties)).catch((e) => setError(e.message));
  }, []);

  const find = q.trim().toLowerCase();
  const list = (parties || []).filter((p) => p.name.toLowerCase().includes(find));

  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Account Client Bill (ACB)</h1>
          <p className="page-sub">Choose a client, the dates and a bill format, then print.</p>
        </div>
      </div>
      <div className="filters">
        <label className="search-box grow">
          <Icon name="search" size={16} />
          <input type="search" placeholder="Client name" aria-label="Search clients" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      </div>
      {error && <div className="alert error">{error}</div>}
      <section className="card">
        {!parties && !error && <p className="muted">Loading…</p>}
        {parties && !list.length && <div className="empty-state"><Icon name="clients" size={28} /><p>{find ? 'No client matches this name.' : 'No clients yet.'}</p></div>}
        {list.length > 0 && (
          <table className="data-table acb-table">
            <thead><tr><th>Client</th><th>Branch</th><th /></tr></thead>
            <tbody>
              {list.map((p) => (
                <Fragment key={p.id}>
                  <tr>
                    <td><b>{p.name}</b>{!p.isActive && <span className="muted small"> · inactive</span>}</td>
                    <td>{p.branch.name}</td>
                    <td className="num">
                      <button type="button" className="secondary-btn tool-btn" aria-expanded={open === p.id} aria-label={`Generate bill for ${p.name}`} onClick={() => setOpen(open === p.id ? null : p.id)}>
                        <Icon name="expenses" size={16} /> Generate Bill
                      </button>
                    </td>
                  </tr>
                  {open === p.id && (
                    <tr className="acb-ask">
                      <td colSpan={3}>
                        <BillDates autoFocus from={`${currentMonthLocal()}-01`} to={todayLocal()} onCancel={() => setOpen(null)} onSubmit={(from, to) => router.push(`/acb/${p.id}?from=${from}&to=${to}`)} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </RoleGate>
  );
}
