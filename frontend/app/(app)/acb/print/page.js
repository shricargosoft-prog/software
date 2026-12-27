'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { RoleGate } from '@/components/AuthProvider';
import { BILL_FORMATS } from '@/components/BillDoc';
import { BillFormats, BillPrint } from '@/components/BillPicker';
import Icon from '@/components/Icon';
import { api, formatINR } from '@/lib/api';

// Many generated bills (ACB → Automatic): one format for all -> every bill one after the other, printed together
function ManyBills() {
  const router = useRouter();
  const params = useSearchParams();
  const ids = params.get('ids') || '';
  const format = BILL_FORMATS.find((f) => f.id === params.get('format'))?.id;
  const stamped = params.get('stamp') === '1';
  const [bills, setBills] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    api(`/acb/bills/many?ids=${encodeURIComponent(ids)}`).then((r) => live && setBills(r.bills)).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [ids]);

  if (error) return <div className="alert error">{error}</div>;
  if (!bills) return <p className="muted">Loading…</p>;
  if (!bills.length) return <div className="card empty-state"><Icon name="expenses" size={28} /><p>No bills to show.</p></div>;
  const range = bills[0].from === bills.at(-1).from && bills[0].to === bills.at(-1).to ? `${bills[0].from} to ${bills[0].to}` : '';
  if (format) return <BillPrint bills={bills} format={format} stamped={stamped} back={`/acb/print?ids=${ids}`} title={`ACB ${bills.length} bills ${range}`.trim()} autoPrint={params.get('print') === '1'} />;

  const total = bills.reduce((t, b) => t + Math.round(b.totals.net * 100), 0) / 100;
  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">{bills.length} bill{bills.length === 1 ? '' : 's'}</h1>
          <p className="page-sub">{bills.map((b) => b.party.name).slice(0, 4).join(', ')}{bills.length > 4 ? ` and ${bills.length - 4} more` : ''} · {formatINR(total)} in all</p>
        </div>
        <Link href="/acb/history" className="secondary-btn tool-btn"><Icon name="history" size={16} /> History</Link>
      </div>
      <BillFormats sample={bills[0]} many={bills.length} onDone={(f, st) => router.push(`/acb/print?${new URLSearchParams({ ids, format: f, print: '1', ...(st ? { stamp: '1' } : {}) })}`)} />
    </>
  );
}

export default function Page() {
  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <Suspense fallback={<p className="muted">Loading…</p>}><ManyBills /></Suspense>
    </RoleGate>
  );
}
