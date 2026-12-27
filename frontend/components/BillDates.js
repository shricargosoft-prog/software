'use client';

import { useRef, useState } from 'react';
import './bills.css';

// From / To dates of a bill (and the bill date when `billDate` is given). Enter = next box, Enter in the last one = submit.
// onSubmit(from, to, billDate)
export default function BillDates({ from: from0, to: to0, billDate: billDate0, onSubmit, onCancel, button = 'Show bills', autoFocus = false }) {
  const [from, setFrom] = useState(from0);
  const [to, setTo] = useState(to0);
  const asksDate = billDate0 !== undefined;
  const [billDate, setBillDate] = useState(billDate0 || '');
  const toRef = useRef(null);
  const dateRef = useRef(null);
  const bad = Boolean(from && to && from > to);
  const badDate = Boolean(asksDate && billDate && to && billDate < to);

  function submit(e) {
    e.preventDefault();
    if (from && to && !bad && !badDate && (!asksDate || billDate)) onSubmit(from, to, asksDate ? billDate : undefined);
  }

  return (
    <form className="bill-dates" onSubmit={submit}>
      <label className="field"><span>From date</span>
        <input type="date" required autoFocus={autoFocus} value={from} onChange={(e) => setFrom(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); toRef.current.focus(); } }} />
      </label>
      <label className="field"><span>To date</span>
        <input ref={toRef} type="date" required value={to} onChange={(e) => setTo(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (asksDate) dateRef.current.focus(); else e.currentTarget.form.requestSubmit(); } }} />
      </label>
      {asksDate && (
        <label className="field bill-date-field"><span>Bill date</span>
          <input ref={dateRef} type="date" required aria-describedby="bill-date-note" className={badDate ? 'invalid' : undefined} value={billDate} onChange={(e) => setBillDate(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.form.requestSubmit(); } }} />
        </label>
      )}
      <button type="submit" className="primary-btn auto" disabled={bad || badDate}>{button}</button>
      {onCancel && <button type="button" className="secondary-btn tool-btn" onClick={onCancel}>Cancel</button>}
      {bad && <span className="field-error">From date is after To date</span>}
      {badDate && <span className="field-error">Bill date cannot be before the To date</span>}
      {asksDate && !badDate && <span id="bill-date-note" className="muted small bill-date-note">Bill date = the date printed on the bill</span>}
    </form>
  );
}
