'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { RoleGate } from '@/components/AuthProvider';
import Combobox from '@/components/Combobox';
import { api, apiSWR } from '@/lib/api';
import { STATES } from '@/lib/india-locations';

const EMPTY = { name: '', code: '', city: '', state: '', address: '', phone: '' };

function BranchForm({ initial = EMPTY, submitLabel, onSubmit, onCancel }) {
  const [form, setForm] = useState({ ...EMPTY, ...initial });
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await onSubmit(form);
      setErrors({});
      if (!initial.id) setForm(EMPTY);
    } catch (err) {
      setErrors(err.fields || {});
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  }

  const f = (k, label, props = {}) => (
    <label className="field">
      <span>{label}</span>
      <input className={errors[k] ? 'invalid' : undefined} value={form[k] ?? ''} onChange={set(k)} {...props} />
      {errors[k] && <span className="field-error">{errors[k]}</span>}
    </label>
  );

  return (
    <form onSubmit={submit}>
      <div className="grid">
        {f('name', 'Branch name *', { placeholder: 'e.g. Surat Branch', required: true })}
        {f('code', 'Code *', { placeholder: 'e.g. SRT', maxLength: 10, style: { textTransform: 'uppercase' }, required: true })}
        {f('city', 'City *', { required: true })}
        <div className="field">
          <label htmlFor={`state-${initial.id || 'new'}`}>State *</label>
          <Combobox id={`state-${initial.id || 'new'}`} options={STATES} value={form.state} invalid={!!errors.state} onChange={(v) => setForm((x) => ({ ...x, state: v }))} />
          {errors.state && <span className="field-error">{errors.state}</span>}
        </div>
        {f('phone', 'Phone')}
        {f('address', 'Address')}
      </div>
      {msg && <div className="alert error" role="alert">{msg}</div>}
      <div className="actions">
        <button type="submit" className="primary-btn auto" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
        {onCancel && <button type="button" className="secondary-btn" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

export default function BranchesPage() {
  const [branches, setBranches] = useState([]);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(() => apiSWR('/branches', (r) => setBranches(r.branches)).catch((e) => setError(e.message)), []);
  useEffect(() => {
    load();
  }, [load]);

  async function toggleActive(b) {
    if (b.isActive && !window.confirm(`Disable ${b.name}? Its login will be blocked right away.`)) return;
    try {
      await api(`/branches/${b.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !b.isActive }) });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <RoleGate roles={['ADMIN']}>
      <h1 className="page-title">Branches</h1>

      <section className="card">
        <h2>Add branch</h2>
        <BranchForm
          submitLabel="Add branch"
          onSubmit={async (form) => {
            const { branch } = await api('/branches', { method: 'POST', body: JSON.stringify(form) });
            setNotice(`${branch.name} added. Now create its login on the Logins page.`);
            load();
          }}
        />
        {notice && <div className="alert success">{notice} <Link href="/users">Go to Logins →</Link></div>}
      </section>

      <section className="card">
        <h2>All branches</h2>
        {error && <div className="alert error" role="alert">{error}</div>}
        <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr><th>Branch</th><th>Code</th><th>City, State</th><th>Login</th><th>Clients</th><th>Bookings</th><th>Status</th><th /></tr>
          </thead>
          <tbody>
            {branches.map((b) =>
              editing === b.id ? (
                <tr key={b.id}>
                  <td colSpan={8}>
                    <BranchForm
                      initial={b}
                      submitLabel="Save"
                      onCancel={() => setEditing(null)}
                      onSubmit={async (form) => {
                        const { name, code, city, state, address, phone } = form;
                        await api(`/branches/${b.id}`, { method: 'PATCH', body: JSON.stringify({ name, code, city, state, address, phone }) });
                        setEditing(null);
                        load();
                      }}
                    />
                  </td>
                </tr>
              ) : (
                <tr key={b.id} className={b.isActive ? undefined : 'inactive'}>
                  <td><b>{b.name}</b>{b.isHub && <span className="badge hub-badge">MAIN HUB</span>}</td>
                  <td>{b.code}</td>
                  <td>{b.city}, {b.state}</td>
                  <td>{b.login ? b.login.username : <Link href="/users">+ Create login</Link>}</td>
                  <td>{b._count.parties}</td>
                  <td>{b._count.bookings}</td>
                  <td>{b.isActive ? 'Active' : 'Disabled'}</td>
                  <td className="row-actions">
                    <button type="button" className="link-like" onClick={() => setEditing(b.id)}>Edit</button>
                    {!b.isHub && (
                      <button type="button" className={`link-like ${b.isActive ? 'danger' : ''}`} onClick={() => toggleActive(b)}>
                        {b.isActive ? 'Disable' : 'Enable'}
                      </button>
                    )}
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
        </div>
      </section>
    </RoleGate>
  );
}
