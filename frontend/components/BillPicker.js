'use client';

// Shared by the ACB pages: choose a bill format (previews), and the print view of one or many bills.
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import BillDoc, { BILL_FORMATS } from '@/components/BillDoc';
import Icon from '@/components/Icon';

// The page title becomes the file name when the bills are saved as PDF
export function printBills(title) {
  const before = document.title;
  document.title = title;
  window.print();
  document.title = before;
}

// Previews of every format with `sample` (the first bill) -> Done = onDone(format, stamp)
export function BillFormats({ sample, onDone, initial = '', stamped = false, many = 0 }) {
  const { user } = useAuth();
  const [format, setFormat] = useState(initial);
  const [stamp, setStamp] = useState(stamped);
  const shown = stamp ? sample : { ...sample, stamp: null };

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (format) onDone(format, stamp && Boolean(sample.stamp)); }}>
      <fieldset className="bill-grid">
        <legend>Choose a bill format{many > 1 ? ` (the same for all ${many} bills; the preview shows ${sample.party.name})` : ''}</legend>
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
          <input type="checkbox" checked={stamp && Boolean(sample.stamp)} disabled={!sample.stamp} onChange={(e) => setStamp(e.target.checked)} />
          Add stamp &amp; signature
        </label>
        {!sample.stamp && <small className="muted">{user.role === 'ADMIN' ? <Link href="/account">Add the picture in My Account first</Link> : 'The admin has to add the picture in My Account first'}</small>}
        <button type="submit" className="primary-btn auto" disabled={!format}>Done</button>
      </div>
    </form>
  );
}

// The chosen format of one or many bills, one per page, with the print window opened once
export function BillPrint({ bills, format, stamped, back, title, autoPrint = false }) {
  const chosen = BILL_FORMATS.find((f) => f.id === format);
  const printed = useRef(false);
  useEffect(() => {
    if (!autoPrint || printed.current || !bills.length) return undefined;
    printed.current = true;
    const t = setTimeout(() => printBills(title), 150);
    return () => clearTimeout(t);
  }, [autoPrint, bills.length, title]);

  return (
    <>
      <div className="no-print bill-bar">
        <Link href={back} className="secondary-btn tool-btn"><Icon name="left" size={16} /> Change format</Link>
        <span className="muted">{chosen?.name}{bills.length > 1 ? ` · ${bills.length} bills` : ''}</span>
        <button type="button" className="primary-btn auto" autoFocus onClick={() => printBills(title)}>{bills.length > 1 ? 'Print all' : 'Print'}</button>
      </div>
      {bills.map((b) => (
        <div key={b.id ?? b.number} className="bill-view"><BillDoc bill={stamped ? b : { ...b, stamp: null }} format={format} /></div>
      ))}
    </>
  );
}
