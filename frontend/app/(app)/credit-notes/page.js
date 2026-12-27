'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { RoleGate, useAuth } from '@/components/AuthProvider';
import Combobox from '@/components/Combobox';
import Icon from '@/components/Icon';
import { api, apiSWR, formatDate, formatINR, todayLocal } from '@/lib/api';
import { partyLabels } from '@/lib/parties';
import { round2 } from '@/lib/calc';

// Same as REASONS in credit-notes.service.js
const REASONS = [['DAMAGED', 'Parcel damaged'], ['LOST', 'Parcel lost'], ['SHORT', 'Short delivery (items missing)'], ['LATE', 'Late delivery'], ['OTHER', 'Other']];
// Same as noteGst in credit-notes.service.js
export function noteGst(amount, { gstType, gstRate }) {
  const a = Number(amount) > 0 ? Number(amount) : 0;
  const cgst = gstType === 'CGST_SGST' ? round2((a * gstRate) / 2 / 100) : 0;
  const igst = gstType === 'IGST' ? round2((a * gstRate) / 100) : 0;
  const gst = round2(cgst * 2 + igst);
  return { cgst, igst, gst, total: round2(a + gst) };
}
export const gstWords = (type, rate) => (!rate ? 'No GST' : type === 'IGST' ? `IGST @ ${rate}%` : `CGST ${rate / 2}% + SGST ${rate / 2}%`);

const empty = () => ({ partyLabel: '', noteDate: todayLocal(), docketNumber: '', reason: 'DAMAGED', amount: '', note: '' });

// Credit note = money we give back to a client (parcel damaged, lost...). It comes off the client's bill of that period.
export default function CreditNotesPage() {
  const { user } = useAuth();
  const isAdmin = user.role === 'ADMIN';
  const [parties, setParties] = useState([]);
  const [list, setList] = useState(null);
  const [q, setQ] = useState('');
  const [reload, setReload] = useState(0);
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState(null); // credit note being changed
  const [docket, setDocket] = useState(null); // details of the typed docket
  const [clientGst, setClientGst] = useState(null); // GST of a credit note of this client without a docket
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef(null);
  const partyRef = useRef(null);

  useEffect(() => {
    apiSWR('/parties?active=1', (d) => setParties(partyLabels(d.parties, isAdmin))).catch(() => {});
  }, [isAdmin]);
  useEffect(() => {
    let live = true;
    apiSWR(`/credit-notes?${new URLSearchParams({ q: q.trim() })}`, (d) => live && setList(d)).catch((e) => live && setMsg({ type: 'error', text: e.message }));
    return () => { live = false; };
  }, [q, reload]);

  const party = useMemo(() => parties.find((p) => p.label === form.partyLabel), [parties, form.partyLabel]);
  useEffect(() => {
    let live = true;
    setClientGst(null);
    if (party) api(`/credit-notes/gst?partyId=${party.id}`).then((r) => live && setClientGst(r.gst)).catch(() => {});
    return () => { live = false; };
  }, [party]);
  const gstOf = docket || (!form.docketNumber.trim() && clientGst);
  const sum = gstOf && Number(form.amount) > 0 ? noteGst(form.amount, gstOf) : null;
  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors(({ [k]: _r, ...rest }) => rest);
  };
  const err = (k) => errors[k] && <span className="field-error">{errors[k]}</span>;

  // The typed docket must be this client's account docket: show what it is
  async function lookDocket(number = form.docketNumber) {
    const no = number.trim();
    setDocket(null);
    if (!no || !party) return;
    try {
      const r = await api(`/credit-notes/docket?${new URLSearchParams({ partyId: party.id, number: no })}`);
      setDocket(r.docket);
    } catch (e) {
      setErrors((x) => ({ ...x, docketNumber: e.message }));
    }
  }

  function next(el) {
    const all = [...formRef.current.querySelectorAll('input, select')];
    const n = all[all.indexOf(el) + 1];
    if (n) n.focus();
    else formRef.current.requestSubmit();
  }

  // Enter = next field (saves from the last one), Ctrl/Cmd + S = save. The client box moves on by itself (onCommit).
  function onKeyDown(e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      formRef.current.requestSubmit();
    } else if (e.key === 'Enter' && e.target.matches('input, select') && e.target.getAttribute('role') !== 'combobox') {
      e.preventDefault();
      if (e.target.name === 'docketNumber') lookDocket(e.target.value);
      next(e.target);
    }
  }

  function startEdit(n) {
    setEditing(n);
    setDocket(null);
    setErrors({});
    setMsg(null);
    const label = parties.find((p) => p.id === n.party.id)?.label || n.party.name;
    setForm({ partyLabel: label, noteDate: n.date, docketNumber: n.docket?.number || '', reason: n.reason, amount: String(n.amount), note: n.note });
    window.scrollTo({ top: 0 });
  }

  function reset() {
    setEditing(null);
    setForm(empty());
    setDocket(null);
    setErrors({});
  }

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    if (!party) {
      setErrors({ partyId: 'Select a client' });
      setMsg({ type: 'error', text: 'Select a client' });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const body = JSON.stringify({ partyId: party.id, noteDate: form.noteDate, docketNumber: form.docketNumber, reason: form.reason, amount: form.amount, note: form.note });
      const { note } = await api(editing ? `/credit-notes/${editing.id}` : '/credit-notes', { method: editing ? 'PATCH' : 'POST', body });
      setMsg({ type: 'success', text: `${editing ? 'Changed' : 'Saved'}: ${note.number} · ${note.party.name} · ${formatINR(note.amount)} + GST ${formatINR(note.gst)} = ${formatINR(note.total)}. It comes off the bill that has ${formatDate(note.date)} in its dates.`, id: note.id });
      reset();
      setReload((n) => n + 1);
      partyRef.current?.focus();
    } catch (x) {
      setErrors(x.fields || {});
      setMsg({ type: 'error', text: x.message });
    } finally {
      setBusy(false);
    }
  }

  async function remove(n) {
    if (!window.confirm(`Delete credit note ${n.number} of ${formatINR(n.total)} for ${n.party.name}? The bill and ledger of the client will change.`)) return;
    try {
      await api(`/credit-notes/${n.id}`, { method: 'DELETE' });
      if (editing?.id === n.id) reset();
      setMsg({ type: 'success', text: `${n.number} deleted.` });
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    }
    setReload((x) => x + 1);
  }

  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Credit Note</h1>
          <p className="page-sub">Money given back to a client, e.g. for a damaged or lost parcel. It is taken off the client&apos;s bill of that period and shown in its ledger.</p>
        </div>
      </div>

      <section className="card">
        <h2>{editing ? `Change ${editing.number}` : 'New credit note'}</h2>
        <form ref={formRef} className="grid" onSubmit={submit} onKeyDown={onKeyDown} noValidate>
          <label className="field span-2"><span>Client *</span>
            <Combobox
              ref={partyRef}
              autoFocus
              options={parties.map((p) => p.label)}
              value={form.partyLabel}
              invalid={!!errors.partyId}
              placeholder="Type the client name"
              onChange={(v) => { set('partyLabel', v); setErrors(({ partyId: _p, docketNumber: _d, ...rest }) => rest); setDocket(null); }}
              onCommit={() => next(partyRef.current)}
            />
            {err('partyId')}
          </label>
          <label className="field"><span>Date *</span>
            <input type="date" max={todayLocal()} className={errors.noteDate ? 'invalid' : undefined} value={form.noteDate} onChange={(e) => set('noteDate', e.target.value)} />
            {err('noteDate')}
          </label>
          <label className="field"><span>Docket no.</span>
            <input name="docketNumber" autoComplete="off" placeholder="Damaged / lost parcel" className={errors.docketNumber ? 'invalid' : undefined} value={form.docketNumber}
              onChange={(e) => { set('docketNumber', e.target.value); setDocket(null); }} onBlur={() => lookDocket()} />
            {err('docketNumber')}
            {docket && (
              <span className="cn-docket">
                {formatDate(docket.date)} · {docket.receiver}, {docket.city} · billed {formatINR(docket.billed)}{docket.invoiceAmount !== null && ` · parcel value ${formatINR(docket.invoiceAmount)}`}
                {docket.notes > 0 && <b> · already {docket.notes} credit note{docket.notes === 1 ? '' : 's'} of {formatINR(docket.notesAmount)}</b>}
              </span>
            )}
          </label>
          <label className="field"><span>Reason *</span>
            <select value={form.reason} onChange={(e) => set('reason', e.target.value)}>{REASONS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            {err('reason')}
          </label>
          <label className="field"><span>Amount before GST (₹) *</span>
            <input type="number" min="0" step="any" inputMode="decimal" className={errors.amount ? 'invalid' : undefined} value={form.amount} onChange={(e) => set('amount', e.target.value)} onWheel={(e) => e.currentTarget.blur()} />
            {err('amount')}
            {sum && <span className="cn-docket">{gstWords(gstOf.gstType, gstOf.gstRate)}: {formatINR(sum.gst)} · <b className="cn-total">Total {formatINR(sum.total)}</b></span>}
          </label>
          <label className="field span-2"><span>{form.reason === 'OTHER' ? 'Reason in words *' : 'Note'}</span>
            <input autoComplete="off" placeholder="e.g. 2 of 5 boxes broken, claim settled" className={errors.note ? 'invalid' : undefined} value={form.note} onChange={(e) => set('note', e.target.value)} />
            {err('note')}
          </label>
          <div className="ledger-save">
            <button type="submit" className="primary-btn auto" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Save credit note'}</button>
            {editing && <button type="button" className="secondary-btn tool-btn" onClick={reset}>Cancel</button>}
          </div>
        </form>
        {msg && <div className={`alert ${msg.type}`} role="status">{msg.text}{msg.id && <> <Link href={`/credit-notes/${msg.id}`}>Print it</Link></>}</div>}
      </section>

      <div className="filters">
        <label className="search-box grow">
          <Icon name="search" size={16} />
          <input type="search" placeholder="Client, docket or CN number" aria-label="Search credit notes" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      </div>
      <section className="card">
        {!list && <p className="muted">Loading…</p>}
        {list && !list.notes.length && <div className="empty-state"><Icon name="expenses" size={28} /><p>{q.trim() ? 'No credit note matches.' : 'No credit notes yet.'}</p></div>}
        {list?.notes.length > 0 && (
          <table className="data-table">
            <thead><tr><th>Credit note</th><th>Date</th><th>Client</th><th>Docket</th><th>Reason</th><th className="num">Amount</th><th className="num">GST</th><th className="num">Total</th><th /></tr></thead>
            <tbody>
              {list.notes.map((n) => (
                <tr key={n.id}>
                  <td><Link href={`/credit-notes/${n.id}`} className="row-link"><b>{n.number}</b></Link></td>
                  <td>{formatDate(n.date)}</td>
                  <td>{n.party.name}{isAdmin && <div className="cell-sub">{n.party.branch.name}</div>}</td>
                  <td>{n.docket ? <Link href={`/bookings/${n.docket.id}`}>{n.docket.number}</Link> : '—'}</td>
                  <td>{n.reasonText}{n.note && <div className="cell-sub">{n.note}</div>}<div className="cell-sub">by {n.by}{n.editedBy && `, changed by ${n.editedBy}`}</div></td>
                  <td className="num">{formatINR(n.amount)}</td>
                  <td className="num">{formatINR(n.gst)}</td>
                  <td className="num strong">{formatINR(n.total)}</td>
                  <td className="num">
                    <span className="ledger-acts">
                      <Link href={`/credit-notes/${n.id}`} className="link-like">Print</Link>
                      <button type="button" className="link-like" onClick={() => startEdit(n)}>Edit</button>
                      {isAdmin && <button type="button" className="link-like danger" onClick={() => remove(n)}>Delete</button>}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td colSpan={7}>Total with GST{list.notes.length === 500 && ' (newest 500)'}</td><td className="num">{formatINR(list.total)}</td><td /></tr></tfoot>
          </table>
        )}
      </section>
    </RoleGate>
  );
}
