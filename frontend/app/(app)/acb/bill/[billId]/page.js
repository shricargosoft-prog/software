'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { RoleGate, useAuth } from '@/components/AuthProvider';
import { BILL_FORMATS } from '@/components/BillDoc';
import { BillFormats, BillPrint } from '@/components/BillPicker';
import Icon from '@/components/Icon';
import { api, formatDate, formatDateTime, formatINR } from '@/lib/api';

// One generated (saved) bill: its formats -> Done -> the chosen format with the print window
function SavedBill() {
  const { billId } = useParams();
  const router = useRouter();
  const params = useSearchParams();
  const { user } = useAuth();
  const format = BILL_FORMATS.find((f) => f.id === params.get('format'))?.id;
  const stamped = params.get('stamp') === '1';
  const again = params.get('again') === '1'; // Generate was pressed for a bill made before
  const [bill, setBill] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    api(`/acb/bills/${billId}`).then((r) => live && setBill(r.bill)).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [billId]);

  async function remove() {
    if (!window.confirm(`Delete bill ${bill.number}?\n\nIt is removed from History, and these dates of ${bill.party.name} can be generated again.`)) return;
    try {
      await api(`/acb/bills/${billId}`, { method: 'DELETE' });
      router.push('/acb/history');
    } catch (e) {
      setError(e.message);
    }
  }

  if (error) return <div className="alert error">{error}</div>;
  if (!bill) return <p className="muted">Loading…</p>;
  if (format) return <BillPrint bills={[bill]} format={format} stamped={stamped} back={`/acb/bill/${billId}`} title={`${bill.number} ${bill.party.name}`} autoPrint={params.get('print') === '1'} />;

  const s = bill.saved;
  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">{bill.party.name}</h1>
          <p className="page-sub">
            {bill.number} · bill date {formatDate(bill.date)} · {formatDate(bill.from)} to {formatDate(bill.to)} · {s.dockets} docket{s.dockets === 1 ? '' : 's'} · {formatINR(s.total)}
            {bill.credits?.length ? ` · less credit notes ${formatINR(bill.totals.credit)} = ${formatINR(s.net)}` : ''}
          </p>
        </div>
        <div className="page-actions">
          <Link href="/acb/history" className="secondary-btn tool-btn"><Icon name="history" size={16} /> History</Link>
          {user.role === 'ADMIN' && <button type="button" className="secondary-btn tool-btn danger" onClick={remove}><Icon name="trash" size={16} /> Delete bill</button>}
        </div>
      </div>
      <div className={`alert ${again ? 'warn' : 'info'} acb-saved`} role="status">
        {again ? `This bill was generated before (bill date ${formatDate(bill.date)}), so it is not made again: here it is. ` : ''}
        Generated on {formatDateTime(s.createdAt)}{s.by ? ` by ${s.by}` : ''}. It stays as it was generated.
      </div>
      <BillFormats sample={bill} onDone={(f, st) => router.push(`/acb/bill/${billId}?${new URLSearchParams({ format: f, print: '1', ...(st ? { stamp: '1' } : {}) })}`)} />
    </>
  );
}

export default function Page() {
  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <Suspense fallback={<p className="muted">Loading…</p>}><SavedBill /></Suspense>
    </RoleGate>
  );
}
