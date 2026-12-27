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
  const [asking, setAsking] = useState(false); // branch: the reason box is open
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    api(`/acb/bills/${billId}`).then((r) => live && setBill(r.bill)).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [billId]);

  // admin: delete (also = approving a branch's request)
  async function remove() {
    if (!window.confirm(`Delete bill ${bill.number}?\n\nIt is removed from History, and these dates of ${bill.party.name} can be generated again.`)) return;
    try {
      await api(`/acb/bills/${billId}`, { method: 'DELETE' });
      router.push('/acb/history');
    } catch (e) {
      setError(e.message);
    }
  }

  // branch: ask the admin; admin: reject; branch: take the request back
  async function request(method) {
    if (busy) return;
    setBusy(true);
    setMsg('');
    try {
      const r = await api(`/acb/bills/${billId}/delete-request`, method === 'POST' ? { method, body: JSON.stringify({ reason }) } : { method });
      setBill(r.bill);
      setAsking(false);
      setReason('');
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (error) return <div className="alert error">{error}</div>;
  if (!bill) return <p className="muted">Loading…</p>;
  if (format) return <BillPrint bills={[bill]} format={format} stamped={stamped} back={`/acb/bill/${billId}`} title={`${bill.number} ${bill.party.name}`} autoPrint={params.get('print') === '1'} />;

  const s = bill.saved;
  const ask = s.deleteRequest;
  const admin = user.role === 'ADMIN';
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
          {admin && <button type="button" className="secondary-btn tool-btn danger" onClick={remove}><Icon name="trash" size={16} /> Delete bill</button>}
          {!admin && !ask && !asking && <button type="button" className="secondary-btn tool-btn danger" onClick={() => { setAsking(true); setMsg(''); }}><Icon name="trash" size={16} /> Ask admin to delete</button>}
        </div>
      </div>
      {ask && (
        <div className="alert warn bill-ask" role="status">
          <div>
            <b>{admin ? `${ask.by || 'A branch'} asked to delete this bill` : 'Delete asked: waiting for the admin'}</b> · {formatDateTime(ask.at)}
            <div>Reason: {ask.reason}</div>
          </div>
          <div className="bill-ask-btns">
            {admin ? (
              <>
                <button type="button" className="primary-btn tool-btn danger-fill" onClick={remove} disabled={busy}>Approve: delete bill</button>
                <button type="button" className="secondary-btn tool-btn" onClick={() => request('DELETE')} disabled={busy}>Reject</button>
              </>
            ) : (
              <button type="button" className="secondary-btn tool-btn" onClick={() => request('DELETE')} disabled={busy}>Take request back</button>
            )}
          </div>
        </div>
      )}
      {!ask && s.deleteRejectedAt && <div className="alert info" role="status">The admin rejected the last delete request ({formatDateTime(s.deleteRejectedAt)}). The bill stays.</div>}
      {asking && (
        <form className="card bill-ask-form" onSubmit={(e) => { e.preventDefault(); if (reason.trim().length < 3) setMsg('Write why this bill should be deleted'); else request('POST'); }}>
          <label className="field">
            <span>Why should bill {bill.number} be deleted? The admin sees this and decides.</span>
            <input autoFocus maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. wrong dates, booking added later" />
          </label>
          <div className="bill-ask-btns">
            <button type="submit" className="primary-btn tool-btn" disabled={busy}>Send to admin</button>
            <button type="button" className="secondary-btn tool-btn" onClick={() => { setAsking(false); setMsg(''); }}>Cancel</button>
          </div>
        </form>
      )}
      {msg && <div className="alert error">{msg}</div>}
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
