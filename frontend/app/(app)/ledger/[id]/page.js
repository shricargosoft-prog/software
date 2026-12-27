'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { RoleGate, useAuth } from '@/components/AuthProvider';
import BillDates from '@/components/BillDates';
import Icon from '@/components/Icon';
import { Stat } from '@/components/ReportBits';
import { api, apiSWR, downloadFile, formatDate, formatINR, monthLabel, todayLocal } from '@/lib/api';
import { BILL_FROM, COMPANY } from '@/lib/company';

const n2 = (v) => Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const balanceText = (v) => `${n2(Math.abs(v))}${v > 0 ? ' Dr' : v < 0 ? ' Cr' : ''}`;

// Same types as KINDS / MODES in ledger.service.js
const KINDS = [['PAYMENT', 'Payment received'], ['TDS', 'TDS deducted'], ['DISCOUNT', 'Discount / claim'], ['OLD_BALANCE', 'Old balance (client has to pay)'], ['CHARGE', 'Other charge (client has to pay)']];
const CREDIT = ['PAYMENT', 'TDS', 'DISCOUNT']; // these can be written against a bill
const OTHER = 'other';
const MODES = ['Bank transfer', 'UPI', 'Cash', 'Cheque'];

// 1 April of the running financial year
function yearStart() {
  const [y, m] = todayLocal().split('-').map(Number);
  return `${m >= 4 ? y : y - 1}-04-01`;
}

// New line, or an old one to change (entry)
function EntryForm({ partyId, entry, onSaved, onClose }) {
  const [form, setForm] = useState(() => {
    const start = { kind: 'PAYMENT', entryDate: todayLocal(), amount: '', mode: 'Bank transfer', reference: '', note: '', billNumber: '', tdsAmount: '', tdsReason: '' };
    return entry ? { ...start, ...entry, mode: entry.mode || start.mode } : start;
  });
  const [bills, setBills] = useState(null);
  const [typed, setTyped] = useState(false); // bill number typed by hand
  useEffect(() => {
    let live = true;
    apiSWR(`/ledger/${partyId}/bills`, (d) => live && setBills(d.bills)).catch(() => live && setBills([]));
    return () => { live = false; };
  }, [partyId]);
  const isTds = form.kind === 'TDS';
  const withTds = !entry && form.kind === 'PAYMENT';
  const other = typed || Boolean(form.billNumber && bills && !bills.some((b) => b.number === form.billNumber));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setErrors(({ [k]: _r, ...rest }) => rest);
    setError('');
  };
  const err = (k) => errors[k] && <span className="field-error">{errors[k]}</span>;

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const { entries } = await api(entry ? `/ledger/entries/${entry.id}` : `/ledger/${partyId}`, { method: entry ? 'PATCH' : 'POST', body: JSON.stringify(form) });
      onSaved(entries);
    } catch (x) {
      setErrors(x.fields || {});
      setError(x.message);
      setBusy(false);
    }
  }

  // Enter = next field (saves from the last one), Ctrl/Cmd + S = save
  function onKeyDown(e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      e.currentTarget.requestSubmit();
    } else if (e.key === 'Enter' && e.target.matches('input, select')) {
      e.preventDefault();
      const all = [...e.currentTarget.querySelectorAll('input, select')];
      const next = all[all.indexOf(e.target) + 1];
      if (next) next.focus();
      else e.currentTarget.requestSubmit();
    }
  }

  return (
    <section className="card no-print">
      <h2>{entry ? 'Change entry' : 'Add payment / entry'}</h2>
      <form className="grid" onSubmit={submit} onKeyDown={onKeyDown} noValidate>
        <label className="field"><span>Type *</span>
          <select value={form.kind} onChange={set('kind')}>{KINDS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select>
          {err('kind')}
        </label>
        <label className="field"><span>Date *</span>
          <input type="date" max={todayLocal()} className={errors.entryDate ? 'invalid' : undefined} value={form.entryDate} onChange={set('entryDate')} />
          {err('entryDate')}
        </label>
        <label className="field"><span>Amount (₹) *</span>
          <input type="number" min="0" step="any" inputMode="decimal" autoFocus className={errors.amount ? 'invalid' : undefined} value={form.amount} onChange={set('amount')} onWheel={(e) => e.currentTarget.blur()} />
          {err('amount')}
        </label>
        {form.kind === 'PAYMENT' && (
          <label className="field"><span>Paid by *</span>
            <select value={form.mode} onChange={set('mode')}>{MODES.map((m) => <option key={m}>{m}</option>)}</select>
            {err('mode')}
          </label>
        )}
        {CREDIT.includes(form.kind) && (
          <label className="field"><span>Against bill</span>
            <select value={other ? OTHER : form.billNumber} onChange={(e) => {
              setTyped(e.target.value === OTHER);
              set('billNumber')({ target: { value: e.target.value === OTHER ? '' : e.target.value } });
            }}>
              <option value="">{bills ? 'Not for one bill' : 'Loading bills…'}</option>
              {(bills || []).map((b) => <option key={b.number} value={b.number}>{b.number} · {monthLabel(b.month, true)} · {b.left > 0 ? `${formatINR(b.left)} left` : 'paid'}</option>)}
              <option value={OTHER}>Type another bill number</option>
            </select>
            {!other && err('billNumber')}
          </label>
        )}
        {CREDIT.includes(form.kind) && other && (
          <label className="field"><span>Bill number</span>
            <input autoComplete="off" placeholder="As on the bill" className={errors.billNumber ? 'invalid' : undefined} value={form.billNumber} onChange={(e) => { setTyped(true); set('billNumber')(e); }} />
            {err('billNumber')}
          </label>
        )}
        {withTds && (
          <label className="field"><span>TDS deducted (₹)</span>
            <input type="number" min="0" step="any" inputMode="decimal" placeholder="Only if TDS is cut" className={errors.tdsAmount ? 'invalid' : undefined} value={form.tdsAmount} onChange={set('tdsAmount')} onWheel={(e) => e.currentTarget.blur()} />
            {err('tdsAmount')}
          </label>
        )}
        {withTds && form.tdsAmount !== '' && (
          <label className="field"><span>Why is TDS deducted? *</span>
            <input autoComplete="off" placeholder="e.g. Section 194C, 2%" className={errors.tdsReason ? 'invalid' : undefined} value={form.tdsReason} onChange={set('tdsReason')} />
            {err('tdsReason')}
          </label>
        )}
        <label className="field"><span>Ref. no.</span>
          <input autoComplete="off" placeholder="UTR / cheque number" value={form.reference} onChange={set('reference')} />
          {err('reference')}
        </label>
        <label className="field"><span>{isTds ? 'Why is TDS deducted? *' : 'Note'}</span>
          <input autoComplete="off" placeholder={isTds ? 'e.g. Section 194C, 2%' : undefined} className={errors.note ? 'invalid' : undefined} value={form.note} onChange={set('note')} />
          {err('note')}
        </label>
        <div className="ledger-save">
          <button type="submit" className="primary-btn auto" disabled={busy}>{busy ? 'Saving…' : entry ? 'Save changes' : 'Save'}</button>
          <button type="button" className="secondary-btn tool-btn" onClick={onClose}>Cancel</button>
        </div>
      </form>
      {error && <div className="alert error" role="alert">{error}</div>}
    </section>
  );
}

function ClientLedger() {
  const { id } = useParams();
  const { user } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const from = params.get('from') || yearStart();
  const to = params.get('to') || todayLocal();
  const view = params.get('view') === 'dockets' ? 'dockets' : 'bills';
  const query = new URLSearchParams({ from, to, view }).toString();
  const key = `${id}?${query}`;
  const [result, setResult] = useState(null); // { key, data } or { key, error }
  const [reload, setReload] = useState(0);
  const [form, setForm] = useState(null); // open form: { entry } to change a line, {} for a new one
  const [msg, setMsg] = useState(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let live = true;
    apiSWR(`/ledger/${key}`, (data) => live && setResult({ key, data })).catch((e) => live && setResult({ key, error: e.message }));
    return () => { live = false; };
  }, [key, reload]);
  const { data, error } = result?.key === key ? result : {};
  const show = (o) => router.push(`/ledger/${id}?${new URLSearchParams({ from, to, view, ...o })}`);

  function saved(entries) {
    const [entry] = entries;
    const outside = entry.entryDate < from || entry.entryDate > to;
    setForm(null);
    setMsg({ type: 'success', text: `Saved: ${entries.map((x) => `${x.label} ${formatINR(x.amount)}`).join(' + ')} on ${formatDate(entry.entryDate)}.${outside ? ' It is outside the dates shown here, so it is counted in the balance only.' : ''}` });
    setReload((n) => n + 1);
  }

  async function remove(r) {
    if (!window.confirm(`Delete ${r.text} ${formatINR(r.debit || r.credit)} of ${formatDate(r.date)}? The balance will change.`)) return;
    try {
      await api(`/ledger/entries/${r.entry.id}`, { method: 'DELETE' });
      setForm(null);
      setMsg({ type: 'success', text: 'Entry deleted.' });
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    }
    setReload((n) => n + 1);
  }

  async function excel() {
    setExporting(true);
    try {
      await downloadFile(`/api/ledger/${id}/excel?${query}`, 'Ledger.xlsx');
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setExporting(false);
    }
  }

  // The page title becomes the file name when it is saved as PDF
  function print() {
    const before = document.title;
    document.title = `Ledger ${data.party.name} ${from} to ${to}`;
    window.print();
    document.title = before;
  }

  const p = data?.party;
  const isAdmin = user.role === 'ADMIN';
  const number = (r) => {
    if (r.creditNoteId) return <Link href={`/credit-notes/${r.creditNoteId}`}>{r.number}</Link>;
    if (r.bill) return <Link href={`/acb/${id}?${new URLSearchParams(r.bill)}`}>{r.number}</Link>;
    if (r.bookingId) return <Link href={`/bookings/${r.bookingId}`}>{r.number}</Link>;
    return r.number || '—';
  };

  return (
    <div className="ledger">
      <div className="page-header no-print">
        <div>
          <h1 className="page-title">{p ? p.name : 'Ledger'}</h1>
          <p className="page-sub">Ledger · {formatDate(from)} to {formatDate(to)}</p>
        </div>
        <div className="page-actions">
          <Link href="/ledger" className="secondary-btn tool-btn"><Icon name="left" size={16} /> All clients</Link>
          <button type="button" className="secondary-btn tool-btn" onClick={excel} disabled={!data || exporting}><Icon name="download" size={16} /> {exporting ? 'Preparing…' : 'Excel'}</button>
          <button type="button" className="secondary-btn tool-btn" onClick={print} disabled={!data}>Print</button>
          <button type="button" className="primary-btn auto" onClick={() => { setForm({}); setMsg(null); }} disabled={!data || Boolean(form)}>+ Add payment</button>
        </div>
      </div>
      {msg && <div className={`alert no-print ${msg.type}`} role="status">{msg.text}</div>}
      {form && p && <EntryForm key={form.entry?.id || 'new'} partyId={p.id} entry={form.entry} onSaved={saved} onClose={() => setForm(null)} />}
      <div className="gstr1-dates no-print">
        <BillDates key={key} from={from} to={to} button="Show ledger" onSubmit={(f, t) => show({ from: f, to: t })} />
        <div className="seg" role="group" aria-label="Show bills">
          <button type="button" className={view === 'bills' ? 'on' : ''} aria-pressed={view === 'bills'} onClick={() => show({ view: 'bills' })}>Monthly bills</button>
          <button type="button" className={view === 'dockets' ? 'on' : ''} aria-pressed={view === 'dockets'} onClick={() => show({ view: 'dockets' })}>Every docket</button>
        </div>
      </div>
      {error && <div className="alert error">{error}</div>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data && (
        <>
          <header className="ledger-head">
            <div>
              <b className="ledger-name">{COMPANY.name}</b>
              <div>{BILL_FROM.address}</div>
              {BILL_FROM.gstin && <div>GSTIN: {BILL_FROM.gstin}</div>}
            </div>
            <div>
              <div>Ledger of</div>
              <b className="ledger-name">{p.name}</b>
              {p.address && <div className="pre">{p.address}</div>}
              {(p.city || p.state) && <div>{[p.city, p.state].filter(Boolean).join(', ')}</div>}
              {p.gstNumber && <div>GSTIN: {p.gstNumber}</div>}
              <div>{formatDate(from)} to {formatDate(to)}</div>
            </div>
          </header>
          <div className="stats ledger-stats no-print">
            <Stat label="Opening balance" value={formatINR(Math.abs(data.opening))} sub={data.opening < 0 ? 'Advance' : undefined} />
            <Stat label="Billed (debit)" value={formatINR(data.debit)} />
            <Stat label="Received (credit)" value={formatINR(data.credit)} />
            <Stat label={data.closing < 0 ? 'Advance with us' : 'Balance to receive'} value={formatINR(Math.abs(data.closing))} sub={`On ${formatDate(to)}`} />
          </div>
          <section className="card">
            <table className="data-table ledger-table">
              <thead><tr><th>Date</th><th>Particulars</th><th>Bill / ref. no.</th><th className="num">Debit</th><th className="num">Credit</th><th className="num">Balance</th><th className="no-print" /></tr></thead>
              <tbody>
                <tr><td>{formatDate(from)}</td><td><b>Opening balance</b></td><td>—</td><td className="num">—</td><td className="num">—</td><td className="num">{balanceText(data.opening)}</td><td className="no-print" /></tr>
                {data.rows.map((r) => (
                  <tr key={r.key}>
                    <td>{formatDate(r.date)}</td>
                    <td><div>{r.text}{r.billNumber && <div className="cell-sub">Against bill {r.billNumber}</div>}{r.note && <div className="cell-sub">{r.note}</div>}{r.by && <div className="cell-sub no-print">by {r.by}{r.editedBy && `, changed by ${r.editedBy}`}</div>}</div></td>
                    <td>{number(r)}</td>
                    <td className="num">{r.debit ? n2(r.debit) : '—'}</td>
                    <td className="num">{r.credit ? n2(r.credit) : '—'}</td>
                    <td className="num strong">{balanceText(r.balance)}</td>
                    <td className="num no-print">
                      {r.entry && (
                        <span className="ledger-acts">
                          <button type="button" className="link-like" aria-label={`Edit ${r.text} of ${formatDate(r.date)}`} onClick={() => { setForm({ entry: r.entry }); setMsg(null); window.scrollTo({ top: 0 }); }}>Edit</button>
                          {isAdmin && <button type="button" className="link-like danger" aria-label={`Delete ${r.text} of ${formatDate(r.date)}`} onClick={() => remove(r)}>Delete</button>}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td>{formatDate(to)}</td><td>Closing balance</td><td /><td className="num">{n2(data.debit)}</td><td className="num">{n2(data.credit)}</td><td className="num">{balanceText(data.closing)}</td><td className="no-print" /></tr></tfoot>
            </table>
            <p className="muted small">Dr = client has to pay. Cr = client paid in advance. Bills are with GST; cancelled dockets are not counted.</p>
          </section>
        </>
      )}
    </div>
  );
}

export default function Page() {
  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <Suspense fallback={<p className="muted">Loading…</p>}><ClientLedger /></Suspense>
    </RoleGate>
  );
}
