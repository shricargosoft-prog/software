'use client';

import { useEffect, useState } from 'react';
import Combobox from '@/components/Combobox';
import { useAuth } from '@/components/AuthProvider';
import { api } from '@/lib/api';
import { STATES } from '@/lib/india-locations';

const EMPTY = { name: '', contactPerson: '', phone: '', email: '', gstNumber: '', gstType: '', address: '', city: '', state: '', creditLimit: '', branchId: '' };

// Add or edit a client (account holder). Admin picks the branch; a branch adds to its own.
export default function ClientForm({ initial, onSaved, onCancel }) {
  const { user } = useAuth();
  const isEdit = Boolean(initial?.id);
  const [form, setForm] = useState(() =>
    isEdit
      ? Object.fromEntries(Object.keys(EMPTY).map((k) => [k, k === 'branchId' ? String(initial.branch?.id ?? '') : initial[k] ?? '']))
      : EMPTY,
  );
  const [branches, setBranches] = useState([]);
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user.role === 'ADMIN') api('/branches').then((r) => setBranches(r.branches.filter((b) => b.isActive))).catch(() => {});
  }, [user.role]);

  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    if (errors[k]) setErrors(({ [k]: _r, ...rest }) => rest);
  };

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    try {
      const body = { ...form };
      if (user.role !== 'ADMIN') delete body.branchId;
      const { party } = await api(isEdit ? `/parties/${initial.id}` : '/parties', { method: isEdit ? 'PATCH' : 'POST', body: JSON.stringify(body) });
      onSaved(party);
    } catch (err) {
      setErrors(err.fields || {});
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  }

  const field = (k, label, { wide, ...props } = {}) => (
    <label className={`field ${wide ? 'span-2' : ''}`}>
      <span>{label}</span>
      <input className={errors[k] ? 'invalid' : undefined} value={form[k]} onChange={set(k)} {...props} />
      {errors[k] && <span className="field-error">{errors[k]}</span>}
    </label>
  );

  return (
    <form onSubmit={submit} noValidate>
      <div className="grid">
        {field('name', 'Client / company name *', { required: true, autoFocus: !isEdit })}
        {user.role === 'ADMIN' && (
          <label className="field">
            <span>Branch *</span>
            <select className={errors.branchId ? 'invalid' : undefined} value={form.branchId} onChange={set('branchId')}>
              <option value="">Select…</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.code})</option>)}
            </select>
            {errors.branchId && <span className="field-error">{errors.branchId}</span>}
          </label>
        )}
        {field('contactPerson', 'Contact person')}
        {field('phone', 'Phone', { inputMode: 'tel' })}
        {field('email', 'Email', { type: 'email' })}
        {field('gstNumber', 'GST number', { placeholder: '24ABCDE1234F1Z5', style: { textTransform: 'uppercase' }, maxLength: 15 })}
        <fieldset className="gst-type">
          <legend>GST type</legend>
          <div>
            {[['CGST', 'CGST_SGST'], ['SGST', 'CGST_SGST'], ['IGST', 'IGST']].map(([name, type]) => (
              <label key={name}>
                <input type="checkbox" checked={form.gstType === type} onChange={(e) => setForm((f) => ({ ...f, gstType: e.target.checked ? type : '' }))} /> {name}
              </label>
            ))}
          </div>
          <small>{{ CGST_SGST: `CGST + SGST on every account booking and bill of this client${isEdit ? ', also the ones already saved' : ''}`, IGST: `IGST on every account booking and bill of this client${isEdit ? ', also the ones already saved' : ''}` }[form.gstType] || 'None ticked: automatic, from the destination state'}</small>
          {errors.gstType && <span className="field-error">{errors.gstType}</span>}
        </fieldset>
        {field('address', 'Billing address', { wide: true })}
        {field('city', 'City')}
        <div className="field">
          <label htmlFor="client-state">State</label>
          <Combobox id="client-state" options={STATES} value={form.state} invalid={!!errors.state} onChange={(v) => setForm((f) => ({ ...f, state: v }))} />
          {errors.state && <span className="field-error">{errors.state}</span>}
        </div>
        {field('creditLimit', 'Credit limit (₹)', { type: 'number', min: 0, step: 'any', inputMode: 'decimal' })}
      </div>
      {msg && <div className="alert error" role="alert">{msg}</div>}
      <div className="actions">
        <button type="submit" className="primary-btn auto" disabled={busy}>{busy ? 'Saving…' : isEdit ? 'Save changes' : 'Add client'}</button>
        {onCancel && <button type="button" className="secondary-btn" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}
