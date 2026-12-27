'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useState } from 'react';
import { RoleGate } from '@/components/AuthProvider';
import BillDates from '@/components/BillDates';
import Icon from '@/components/Icon';
import { api, apiSWR, currentMonthLocal, formatDate, todayLocal } from '@/lib/api';

// ACB → Manual: every client with a Generate Bill button; it asks the dates, saves the bill and shows its formats.
// A client + dates generated before only opens that bill again; dates overlapping another bill are refused.
export default function AcbManualPage() {
  const router = useRouter();
  const [parties, setParties] = useState(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null); // client whose dates are being asked
  const [error, setError] = useState('');
  const [refused, setRefused] = useState(null); // { partyId, text, bill } dates that overlap a generated bill
  const [busy, setBusy] = useState(false);

  async function generate(p, from, to, billDate) {
    setBusy(true);
    setRefused(null);
    try {
      const { bill, existing } = await api('/acb/bills', { method: 'POST', body: JSON.stringify({ partyId: p.id, from, to, billDate }) });
      router.push(`/acb/bill/${bill.id}${existing ? '?again=1' : ''}`);
    } catch (e) {
      setRefused({ partyId: p.id, text: e.message, bill: e.bill });
      setBusy(false);
    }
  }

  useEffect(() => {
    apiSWR('/parties', (d) => setParties(d.parties)).catch((e) => setError(e.message));
  }, []);

  const find = q.trim().toLowerCase();
  const list = (parties || []).filter((p) => p.name.toLowerCase().includes(find));

  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <div className="page-header">
        <div>
          <h1 className="page-title">ACB · Manual</h1>
          <p className="page-sub">Choose a client and the dates: the bill is generated and saved, then choose a format and print.</p>
        </div>
        <Link href="/acb/history" className="secondary-btn tool-btn"><Icon name="history" size={16} /> History</Link>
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
                      <button type="button" className="secondary-btn tool-btn" aria-expanded={open === p.id} aria-label={`Generate bill for ${p.name}`} onClick={() => { setOpen(open === p.id ? null : p.id); setRefused(null); }}>
                        <Icon name="expenses" size={16} /> Generate Bill
                      </button>
                    </td>
                  </tr>
                  {open === p.id && (
                    <tr className="acb-ask">
                      <td colSpan={3}>
                        <BillDates autoFocus button={busy ? 'Generating…' : 'Generate Bill'} from={`${currentMonthLocal()}-01`} to={todayLocal()} billDate={todayLocal()} onCancel={() => { setOpen(null); setRefused(null); }} onSubmit={(from, to, billDate) => !busy && generate(p, from, to, billDate)} />
                        {refused?.partyId === p.id && (
                          <div className="alert error acb-refused" role="alert">
                            {refused.text}
                            {refused.bill && <> <Link href={`/acb/bill/${refused.bill.id}`}>Open {refused.bill.number} ({formatDate(refused.bill.from)} to {formatDate(refused.bill.to)})</Link></>}
                          </div>
                        )}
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
