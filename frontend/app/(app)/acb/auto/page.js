'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { RoleGate } from '@/components/AuthProvider';
import BillDates from '@/components/BillDates';
import { BillFormats } from '@/components/BillPicker';
import Icon from '@/components/Icon';
import { api, currentMonthLocal, formatDate, formatINR, todayLocal } from '@/lib/api';

const RESULT = {
  created: ['Generated now', 'chip-delivered'],
  existing: ['Generated before (shown, not made again)', 'chip-booked'],
  skipped: ['Not generated', 'chip-cancelled'],
};

// ACB → Automatic: only the dates; every client with account bookings in them gets its bill, then all are previewed
export default function AcbAutoPage() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null); // { from, to, results }
  const [sample, setSample] = useState(null); // the first bill, for the format previews
  const router = useRouter();

  async function generate(from, to, billDate) {
    setBusy(true);
    setError('');
    setDone(null);
    setSample(null);
    try {
      const r = await api('/acb/bills/auto', { method: 'POST', body: JSON.stringify({ from, to, billDate }) });
      setDone(r);
      const first = r.results.find((x) => x.result !== 'skipped');
      if (first) setSample((await api(`/acb/bills/${first.bill.id}`)).bill);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const bills = (done?.results || []).filter((r) => r.result !== 'skipped');
  const count = (k) => (done?.results || []).filter((r) => r.result === k).length;

  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <div className="page-header">
        <div>
          <h1 className="page-title">ACB · Automatic</h1>
          <p className="page-sub">Enter the dates and press Generate: every client with account bookings in these dates gets its bill.</p>
        </div>
        <Link href="/acb/history" className="secondary-btn tool-btn"><Icon name="history" size={16} /> History</Link>
      </div>
      <section className="card">
        <BillDates autoFocus button={busy ? 'Generating…' : 'Generate bills of all clients'} from={`${currentMonthLocal()}-01`} to={todayLocal()} billDate={todayLocal()} onSubmit={(from, to, billDate) => !busy && generate(from, to, billDate)} />
      </section>
      {error && <div className="alert error">{error}</div>}
      {done && !done.results.length && <div className="card empty-state"><Icon name="expenses" size={28} /><p>No client has account bookings from {formatDate(done.from)} to {formatDate(done.to)}.</p></div>}
      {done?.results.length > 0 && (
        <section className="card">
          <div className="card-head">
            <h2>{formatDate(done.from)} to {formatDate(done.to)} · bill date {formatDate(done.billDate)}</h2>
            <span className="muted small">{count('created')} generated now · {count('existing')} generated before · {count('skipped')} not generated</span>
          </div>
          <div className="table-scroll">
            <table className="data-table acb-results">
              <thead><tr><th>Client</th><th>Bill no.</th><th>Dates</th><th>Bill date</th><th className="num">Dockets</th><th className="num">Amount</th><th>Result</th><th /></tr></thead>
              <tbody>
                {done.results.map((r) => (
                  <tr key={r.party.id}>
                    <td><b>{r.party.name}</b>{r.reason && <div className="cell-sub">{r.reason}</div>}</td>
                    <td className="nowrap">{r.bill?.number || '—'}</td>
                    <td className="nowrap">{r.bill ? `${formatDate(r.bill.from)} – ${formatDate(r.bill.to)}` : '—'}</td>
                    <td className="nowrap">{r.bill ? formatDate(r.bill.billDate) : '—'}</td>
                    <td className="num">{r.result === 'skipped' ? '—' : r.bill.dockets}</td>
                    <td className="num">{r.result === 'skipped' ? '—' : formatINR(r.bill.net)}</td>
                    <td><span className={`chip ${RESULT[r.result][1]}`}>{RESULT[r.result][0]}</span></td>
                    <td className="num">{r.bill && <Link href={`/acb/bill/${r.bill.id}`} className="secondary-btn tool-btn">Open</Link>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {sample && bills.length > 0 && (
        <BillFormats
          sample={sample}
          many={bills.length}
          onDone={(f, st) => router.push(`/acb/print?${new URLSearchParams({ ids: bills.map((r) => r.bill.id).join(','), format: f, print: '1', ...(st ? { stamp: '1' } : {}) })}`)}
        />
      )}
    </RoleGate>
  );
}
