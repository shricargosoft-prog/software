'use client';

import { useRef, useState } from 'react';
import './bills.css';

// From / To dates of a bill. Enter in From goes to To, Enter in To shows the bills.
export default function BillDates({ from: from0, to: to0, onSubmit, onCancel, button = 'Show bills', autoFocus = false }) {
  const [from, setFrom] = useState(from0);
  const [to, setTo] = useState(to0);
  const toRef = useRef(null);
  const bad = Boolean(from && to && from > to);

  function submit(e) {
    e.preventDefault();
    if (from && to && !bad) onSubmit(from, to);
  }

  return (
    <form className="bill-dates" onSubmit={submit}>
      <label className="field"><span>From date</span>
        <input type="date" required autoFocus={autoFocus} value={from} onChange={(e) => setFrom(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); toRef.current.focus(); } }} />
      </label>
      <label className="field"><span>To date</span>
        <input ref={toRef} type="date" required value={to} onChange={(e) => setTo(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.form.requestSubmit(); } }} />
      </label>
      <button type="submit" className="primary-btn auto" disabled={bad}>{button}</button>
      {onCancel && <button type="button" className="secondary-btn tool-btn" onClick={onCancel}>Cancel</button>}
      {bad && <span className="field-error">From date is after To date</span>}
    </form>
  );
}
