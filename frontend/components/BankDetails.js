'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

const FIELDS = [
  ['accountName', 'Account name', 100, true],
  ['accountNumber', 'Account number', 24, true],
  ['ifsc', 'IFSC code', 14, true],
  ['bankName', 'Bank name', 80, false],
  ['branch', 'Branch', 120, false],
];

// My Account (admin only): our bank details, shown here and printed on every client bill
export default function BankDetails() {
  const [bank, setBank] = useState(undefined); // undefined = loading, null = not entered yet
  const [form, setForm] = useState(null); // open while editing
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/settings/bank').then((r) => setBank(r.bank)).catch((err) => setMsg({ type: 'error', text: err.message }));
  }, []);

  function edit() {
    setForm(Object.fromEntries(FIELDS.map(([k]) => [k, bank?.[k] || ''])));
    setErrors({});
    setMsg(null);
  }

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMsg(null);
    try {
      const r = await api('/settings/bank', { method: 'PUT', body: JSON.stringify(form) });
      setBank(r.bank);
      setForm(null);
      setMsg({ type: 'success', text: 'Bank details saved. They are printed on every client bill (ACB) from now on.' });
    } catch (err) {
      setErrors(err.fields || {});
      setMsg({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card bank-card">
      <h2>Bank details</h2>
      {bank === undefined && !msg && <p className="muted">Loading…</p>}
      {!form && bank && (
        <dl className="profile">
          {FIELDS.filter(([k]) => bank[k]).map(([k, label]) => <div key={k} style={{ display: 'contents' }}><dt>{label}</dt><dd>{bank[k]}</dd></div>)}
        </dl>
      )}
      {!form && bank === null && <p className="muted">Not added yet. Add them to print them on the client bills.</p>}
      {form && (
        <form onSubmit={save} className="stack narrow" noValidate>
          {FIELDS.map(([k, label, max, required], i) => (
            <label key={k} className="field">
              <span>{label}{!required && ' (optional)'}</span>
              <input type="text" autoComplete="off" autoFocus={i === 0} maxLength={max} inputMode={k === 'accountNumber' ? 'numeric' : undefined} aria-invalid={Boolean(errors[k])} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
              {errors[k] && <span className="field-error">{errors[k]}</span>}
            </label>
          ))}
          <button type="submit" className="primary-btn" disabled={busy}>{busy ? 'Saving…' : 'Save bank details'}</button>
          <button type="button" className="secondary-btn" disabled={busy} onClick={() => { setForm(null); setMsg(null); }}>Cancel</button>
        </form>
      )}
      {msg && <div className={`alert ${msg.type}`} role="status" style={{ marginTop: 12 }}>{msg.text}</div>}
      {!form && bank !== undefined && <button type="button" className="secondary-btn" onClick={edit}>{bank ? 'Edit bank details' : '+ Add bank details'}</button>}
    </section>
  );
}
