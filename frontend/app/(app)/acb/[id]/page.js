'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { RoleGate } from '@/components/AuthProvider';
import Icon from '@/components/Icon';
import { api, formatDate, formatINR } from '@/lib/api';

// /acb/<client>?from=&to= (the bill link in the Ledger): the generated bill of these dates opens at once;
// not generated yet = what it would be, with a Generate button
function ClientDates() {
  const { id } = useParams();
  const router = useRouter();
  const params = useSearchParams();
  const from = params.get('from') || '';
  const to = params.get('to') || '';
  const [bill, setBill] = useState(null);
  const [error, setError] = useState(null); // { text, bill }
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    api(`/acb/${id}?${new URLSearchParams({ from, to })}`)
      .then((r) => { if (!live) return; if (r.savedId) router.replace(`/acb/bill/${r.savedId}`); else setBill(r.bill); })
      .catch((e) => live && setError({ text: e.message }));
    return () => { live = false; };
  }, [id, from, to, router]);

  async function generate() {
    setBusy(true);
    try {
      const r = await api('/acb/bills', { method: 'POST', body: JSON.stringify({ partyId: Number(id), from, to }) });
      router.push(`/acb/bill/${r.bill.id}`);
    } catch (e) {
      setError({ text: e.message, bill: e.bill });
      setBusy(false);
    }
  }

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">{bill ? bill.party.name : 'Bill'}</h1>
          <p className="page-sub">{formatDate(from)} to {formatDate(to)}{bill ? ` · ${bill.totals.dockets} docket${bill.totals.dockets === 1 ? '' : 's'} · ${formatINR(bill.totals.net)}` : ''}</p>
        </div>
        <Link href="/acb/history" className="secondary-btn tool-btn"><Icon name="history" size={16} /> History</Link>
      </div>
      {error && (
        <div className="alert error">
          {error.text}
          {error.bill && <> <Link href={`/acb/bill/${error.bill.id}`}>Open {error.bill.number}</Link></>}
        </div>
      )}
      {!bill && !error && <p className="muted">Loading…</p>}
      {bill && (
        <section className="card">
          <p>This bill is not generated yet{bill.items.length ? '' : ', and there are no account bookings in these dates'}.</p>
          {bill.items.length > 0 && <button type="button" className="primary-btn auto" disabled={busy} onClick={generate}>{busy ? 'Generating…' : 'Generate this bill'}</button>}
        </section>
      )}
    </>
  );
}

export default function Page() {
  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <Suspense fallback={<p className="muted">Loading…</p>}><ClientDates /></Suspense>
    </RoleGate>
  );
}
