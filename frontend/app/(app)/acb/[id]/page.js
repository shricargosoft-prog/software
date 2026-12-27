'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { RoleGate, useAuth } from '@/components/AuthProvider';
import BillDates from '@/components/BillDates';
import BillDoc, { BILL_FORMATS } from '@/components/BillDoc';
import Icon from '@/components/Icon';
import { api, formatDate, formatINR } from '@/lib/api';

// The page title becomes the file name when the bill is saved as PDF
function printBill(bill) {
  const before = document.title;
  document.title = `${bill.number} ${bill.party.name}`;
  window.print();
  document.title = before;
}

// One client's bill: previews of every format -> Done -> the chosen bill with the print window
function ClientBill() {
  const { id } = useParams();
  const router = useRouter();
  const params = useSearchParams();
  const from = params.get('from') || '';
  const to = params.get('to') || '';
  const chosen = BILL_FORMATS.find((f) => f.id === params.get('format')); // set = the bill itself is open
  const stamped = params.get('stamp') === '1'; // with our stamp + signature
  const { user } = useAuth();
  const [stamp, setStamp] = useState(stamped);
  const [format, setFormat] = useState(chosen?.id || '');
  const [result, setResult] = useState(null); // { key, bill } or { key, error }
  const printNow = useRef(false);

  const key = `${id}?${new URLSearchParams({ from, to })}`;
  useEffect(() => {
    let live = true;
    api(`/acb/${key}`).then((r) => live && setResult({ key, bill: r.bill })).catch((e) => live && setResult({ key, error: e.message }));
    return () => { live = false; };
  }, [key]);
  const { bill, error } = result?.key === key ? result : {};

  // Done was pressed: open the print window once the bill is on the page
  useEffect(() => {
    if (!bill || !chosen || !printNow.current) return undefined;
    const t = setTimeout(() => { printNow.current = false; printBill(bill); }, 150);
    return () => clearTimeout(t);
  }, [bill, chosen]);

  const url = (o) => `/acb/${id}?${new URLSearchParams({ from, to, ...o })}`;
  function done(e) {
    e.preventDefault();
    if (!format) return;
    printNow.current = true;
    router.push(url({ format, ...(stamp && bill.stamp ? { stamp: '1' } : {}) }));
  }

  const shown = bill && (stamp ? bill : { ...bill, stamp: null });

  if (bill && chosen && bill.items.length) {
    return (
      <>
        <div className="no-print bill-bar">
          <Link href={url({})} className="secondary-btn tool-btn"><Icon name="left" size={16} /> Change format</Link>
          <span className="muted">{chosen.name}</span>
          <button type="button" className="primary-btn auto" autoFocus onClick={() => printBill(bill)}>Print</button>
        </div>
        <div className="bill-view"><BillDoc bill={stamped ? bill : { ...bill, stamp: null }} format={chosen.id} /></div>
      </>
    );
  }

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">{bill ? bill.party.name : 'Bill'}</h1>
          <p className="page-sub">
            {bill ? `${formatDate(from)} to ${formatDate(to)} · ${bill.totals.dockets} docket${bill.totals.dockets === 1 ? '' : 's'} · ${formatINR(bill.totals.total)}${bill.credits.length ? ` · less credit notes ${formatINR(bill.totals.credit)} = ${formatINR(bill.totals.net)}` : ''}` : 'Account Client Bill'}
          </p>
        </div>
        <Link href="/acb" className="secondary-btn tool-btn"><Icon name="left" size={16} /> All clients</Link>
      </div>
      <BillDates key={key} from={from} to={to} button="Change dates" onSubmit={(f, t) => router.push(`/acb/${id}?${new URLSearchParams({ from: f, to: t })}`)} />
      {error && <div className="alert error">{error}</div>}
      {!bill && !error && <p className="muted">Loading…</p>}
      {bill && !bill.items.length && <div className="card empty-state"><Icon name="expenses" size={28} /><p>No account bookings in these dates. Choose other dates.</p></div>}
      {bill?.items.length > 0 && (
        <form onSubmit={done}>
          <fieldset className="bill-grid">
            <legend>Choose a bill format</legend>
            {BILL_FORMATS.map((f) => (
              <label key={f.id} className="bill-card">
                <input type="radio" name="format" value={f.id} checked={format === f.id} onChange={() => setFormat(f.id)} />
                <span className="bill-thumb" inert><BillDoc bill={shown} format={f.id} preview /></span>
                <span className="bill-name"><b>{f.name}</b><small>{f.note}</small></span>
              </label>
            ))}
          </fieldset>
          <div className="bill-done">
            <span>{format ? <>Selected: <b>{BILL_FORMATS.find((f) => f.id === format).name}</b></> : 'Click the format you want to give the client'}</span>
            <label>
              <input type="checkbox" checked={stamp && Boolean(bill.stamp)} disabled={!bill.stamp} onChange={(e) => setStamp(e.target.checked)} />
              Add stamp &amp; signature
            </label>
            {!bill.stamp && <small className="muted">{user.role === 'ADMIN' ? <Link href="/account">Add the picture in My Account first</Link> : 'The admin has to add the picture in My Account first'}</small>}
            <button type="submit" className="primary-btn auto" disabled={!format}>Done</button>
          </div>
        </form>
      )}
    </>
  );
}

export default function Page() {
  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <Suspense fallback={<p className="muted">Loading…</p>}><ClientBill /></Suspense>
    </RoleGate>
  );
}
