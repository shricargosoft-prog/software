'use client';

import Link from 'next/link';
import { Fragment, useEffect, useRef, useState } from 'react';
import { RoleGate, useAuth } from '@/components/AuthProvider';
import Icon from '@/components/Icon';
import { RowIssues } from '@/components/ImportBits';
import { api, apiSWR, formatDateTime, formatINR } from '@/lib/api';
import { STATES, citiesOf } from '@/lib/india-locations';

// The form fields, in the order of the Account Booking form; * = needed for every booking
const FIELDS = [
  ['docketNumber', 'text', true], ['bookingDate', 'date', true], ['client', 'client', true], ['destState', 'state', true], ['destCity', 'city', true],
  ['senderName', 'text'], ['receiverName', 'text', true], ['invoiceNumber', 'text'], ['invoiceAmount', 'number'], ['totalBoxes', 'number', true],
  ['actualWeight', 'number', true], ['customRate', 'number'], ['docketCharge', 'number'], ['handlingCharge', 'number'], ['odaCharge', 'number'], ['fuelCharge', 'number'], ['amount', 'number'], ['ewayBills', 'text'],
];
const isoOrEmpty = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '');

// One pending row opened for filling in. Enter = next field (last one saves), Ctrl/Cmd+S = save.
function CompleteForm({ row, labels, clients, onSaved, onCancel }) {
  const [values, setValues] = useState(() => ({ ...row.values, bookingDate: isoOrEmpty(row.values.bookingDate) || row.values.bookingDate }));
  const [saving, setSaving] = useState(false);
  const [issue, setIssue] = useState(row);
  const [error, setError] = useState('');
  const formRef = useRef(null);
  const bad = new Set([...issue.missing, ...issue.problems.map((p) => p.key)]);

  useEffect(() => {
    const first = formRef.current?.querySelector('.invalid') || formRef.current?.querySelector('input,select');
    first?.focus();
  }, []);

  const set = (k) => (e) => setValues((v) => ({ ...v, [k]: e.target.value, ...(k === 'destState' ? { destCity: v.destState === e.target.value ? v.destCity : '' } : {}) }));
  async function save() {
    setSaving(true);
    setError('');
    try {
      const r = await api(`/imports/${row.id}`, { method: 'PATCH', body: JSON.stringify({ values }) });
      if (r.booked) onSaved(r.booked);
      else {
        setIssue(r.row);
        setError('Still not booked: fill in the details marked red.');
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }
  function onKeyDown(e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      save();
    } else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') {
      e.preventDefault();
      const all = [...formRef.current.querySelectorAll('input,select')];
      const at = all.indexOf(e.target);
      if (at === all.length - 1) save();
      else all[at + 1]?.focus();
    }
  }

  const input = ([k, type, needed]) => {
    const cls = bad.has(k) ? 'invalid' : undefined;
    const label = <span>{labels[k] || k}{needed || (k === 'customRate' && issue.missing.includes(k)) ? ' *' : ''}</span>;
    let el;
    if (type === 'client') {
      el = (
        <select className={cls} value={values.client} onChange={set('client')}>
          <option value="">Select client</option>
          {values.client && !clients.includes(values.client) && <option value={values.client}>{values.client} (not found)</option>}
          {clients.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      );
    } else if (type === 'state') {
      el = (
        <select className={cls} value={STATES.includes(values.destState) ? values.destState : ''} onChange={set('destState')}>
          <option value="">{values.destState && !STATES.includes(values.destState) ? `${values.destState} (not a state)` : 'Select state'}</option>
          {STATES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      );
    } else if (type === 'city') {
      el = (
        <>
          <input className={cls} type="text" list={`cities-${row.id}`} maxLength={120} value={values.destCity} onChange={set('destCity')} />
          <datalist id={`cities-${row.id}`}>{citiesOf(values.destState).map((c) => <option key={c} value={c} />)}</datalist>
        </>
      );
    } else {
      el = <input className={cls} type={type === 'date' && (!values.bookingDate || isoOrEmpty(values.bookingDate)) ? 'date' : 'text'} inputMode={type === 'number' ? 'decimal' : undefined} maxLength={300} value={values[k]} onChange={set(k)} placeholder={k === 'ewayBills' ? '12-digit numbers, comma between' : k === 'senderName' ? 'Empty = client name' : undefined} />;
    }
    return <label key={k} className="field">{label}{el}</label>;
  };

  return (
    <div ref={formRef} className="imp-form" onKeyDown={onKeyDown}>
      <RowIssues row={issue} labels={labels} />
      <div className="grid">{FIELDS.map(input)}</div>
      {error && <div className="alert error" role="alert">{error}</div>}
      <div className="ops-save">
        <button type="button" className="primary-btn auto" onClick={save} disabled={saving}>{saving ? 'Booking…' : 'Save booking'}</button>
        <button type="button" className="secondary-btn" onClick={onCancel}>Close</button>
        <span className="field-hint">Enter = next field · Ctrl+S = save</span>
      </div>
    </div>
  );
}

// Dashboard → Import pending: imported rows that are not booked yet, with what is still missing
export default function ImportPendingPage() {
  const { user } = useAuth();
  const isAdmin = user.role === 'ADMIN';
  const [data, setData] = useState(null);
  const [clients, setClients] = useState([]);
  const [open, setOpen] = useState(null);
  const [msg, setMsg] = useState(null);
  const [find, setFind] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let live = true;
    apiSWR('/imports/pending', (d) => live && setData(d)).catch((e) => live && setMsg({ type: 'error', text: e.message }));
    return () => { live = false; };
  }, [reload]);
  useEffect(() => {
    apiSWR('/parties?active=1', (d) => setClients([...new Set(d.parties.map((p) => p.name))].sort((a, b) => a.localeCompare(b)))).catch(() => {});
  }, []);

  async function remove(r) {
    if (!window.confirm(`Delete imported row ${r.row}${r.docketNumber ? ` (docket ${r.docketNumber})` : ''}? It will not be booked.`)) return;
    try {
      await api(`/imports/${r.id}`, { method: 'DELETE' });
      setMsg({ type: 'success', text: `Row ${r.row}${r.docketNumber ? ` (docket ${r.docketNumber})` : ''} deleted.` });
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    }
    setReload((n) => n + 1);
  }

  const labels = data?.labels || {};
  const q = find.trim().toLowerCase();
  const rows = (data?.rows || []).filter((r) => !q || [r.docketNumber, r.values.client, r.values.receiverName, r.fileName].some((v) => v?.toLowerCase().includes(q)));
  const cols = isAdmin ? 7 : 6;

  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Import pending</h1>
          <p className="page-sub">Imported rows that are not booked yet. Open a row, fill in what is missing and save: it becomes an account booking.</p>
        </div>
        <Link href="/import-bookings" className="secondary-btn tool-btn"><Icon name="up" size={16} /> Import Bookings</Link>
      </div>
      {msg && <div className={`alert ${msg.type}`} role="status">{msg.text}</div>}
      {!data && !msg && <p className="muted">Loading…</p>}
      {data && !data.rows.length && <div className="card empty-state"><Icon name="box" size={28} /><p>Nothing is pending. Every imported booking is complete.</p></div>}
      {data?.rows.length > 0 && (
        <section className="card">
          <div className="imp-head">
            <h2>{data.rows.length} row{data.rows.length === 1 ? '' : 's'} to complete</h2>
            <label className="search-box imp-find"><Icon name="search" size={16} /><input type="search" placeholder="Docket, client, receiver or file" value={find} onChange={(e) => setFind(e.target.value)} aria-label="Search" /></label>
          </div>
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>Docket</th><th>Client</th><th>Still to fill in</th><th>From file</th>{isAdmin && <th>Branch</th>}<th /><th /></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <Fragment key={r.id}>
                    <tr className={open === r.id ? 'imp-open' : undefined}>
                      <td><b>{r.docketNumber || '—'}</b><div className="cell-sub">{r.values.receiverName || 'No receiver'}{r.values.destCity && ` · ${r.values.destCity}`}</div></td>
                      <td>{r.values.client || '—'}</td>
                      <td><RowIssues row={r} labels={labels} /></td>
                      <td>{r.fileName || '—'}<div className="cell-sub">Row {r.row} · {formatDateTime(r.createdAt)}</div></td>
                      {isAdmin && <td>{r.branch}</td>}
                      <td><button type="button" className="secondary-btn tool-btn" aria-expanded={open === r.id} onClick={() => { setOpen(open === r.id ? null : r.id); setMsg(null); }}>{open === r.id ? 'Close' : 'Complete'}</button></td>
                      <td><button type="button" className="delete-btn" aria-label={`Delete row ${r.row}`} onClick={() => remove(r)}><Icon name="trash" size={15} /> Delete</button></td>
                    </tr>
                    {open === r.id && (
                      <tr className="imp-form-row">
                        <td colSpan={cols}>
                          <CompleteForm
                            row={r} labels={labels} clients={clients}
                            onCancel={() => setOpen(null)}
                            onSaved={(b) => { setOpen(null); setMsg({ type: 'success', text: `Docket ${b.docketNumber} booked · ${formatINR(b.grandTotal)}.` }); setReload((n) => n + 1); }}
                          />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </RoleGate>
  );
}
