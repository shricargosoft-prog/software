'use client';

import Link from 'next/link';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { RoleGate, useAuth } from '@/components/AuthProvider';
import Icon from '@/components/Icon';
import { StatusChip } from '@/components/ReportBits';
import { api, apiSWR, downloadFile, formatDate, formatNumber } from '@/lib/api';
import { misOptions } from '@/lib/parties';
import { STATUS_LABELS } from '@/lib/tracking';

// The columns a user can change in the report (only what the client sees: the booking itself never changes)
const FIELDS = [
  ['docketNumber', 'Docket No.', 'text'],
  ['bookingDate', 'Booking Date', 'date'],
  ['sender', 'Sender Party Name', 'text'],
  ['from', 'From', 'text'],
  ['receiver', 'Receiver Party Name', 'text'],
  ['to', 'To', 'text'],
  ['invoiceNumber', 'Invoice No.', 'text'],
  ['boxes', 'Boxes', 'int'],
  ['weight', 'Weight (kg)', 'number'],
  ['edd', 'EDD', 'date'],
  ['add', 'ADD', 'date'],
  ['status', 'Status', 'text'],
];
const asText = (v) => (v === null || v === undefined ? '' : String(v));
const shown = (r, key) => (key === 'status' ? r.statusText : r[key]);
// The real value (before any MIS edit) of a field
const realOf = (r, key) => (r.edited && key in r.edited.real ? r.edited.real[key] : shown(r, key));
const isEdited = (r, key) => Boolean(r.edited && key in r.edited.real);
function realText(key, value) {
  if (value === null || value === undefined || value === '') return 'empty';
  return ['bookingDate', 'edd', 'add'].includes(key) ? formatDate(value) : String(value);
}


export default function MisReportPage() {
  const { user } = useAuth();
  const isAdmin = user.role === 'ADMIN';
  const [text, setText] = useState('');
  const [picked, setPicked] = useState(null); // exactly one party: { partyId } or { sender }
  const [showFilter, setShowFilter] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [names, setNames] = useState({ clients: [], senders: [] });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [deletedView, setDeletedView] = useState(false);
  const [editing, setEditing] = useState(null); // booking id of the row being edited
  const [busy, setBusy] = useState(null);
  const [reload, setReload] = useState(0);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    apiSWR('/mis/parties', setNames).catch(() => {});
  }, []);
  const options = useMemo(() => misOptions(names, isAdmin), [names, isAdmin]);

  const find = text.trim();
  // A name chosen from the list (or typed in full) means exactly that party, not "contains"
  const party = picked || options.find((o) => o.label.toLowerCase() === find.toLowerCase()) || null;
  const badDates = Boolean(from && to && from > to);

  const qs = new URLSearchParams();
  if (party?.partyId) qs.set('partyId', party.partyId);
  else if (party?.sender) qs.set('sender', party.sender);
  else if (find) qs.set('find', find);
  if (from) qs.set('from', from);
  if (to) qs.set('to', to);
  const filter = qs.toString();

  useEffect(() => {
    if (badDates) return undefined;
    let live = true;
    const t = setTimeout(() => {
      apiSWR(`/mis?${filter}&page=${page}${deletedView ? '&deleted=1' : ''}`, (d) => live && (setData(d), setError(''))).catch((e) => live && setError(e.message));
    }, find ? 250 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [filter, find, badDates, page, deletedView, reload]);

  function search(value, exact = null) {
    setText(value);
    setPicked(exact);
    setPage(1);
  }

  async function downloadExcel() {
    setExporting(true);
    setError('');
    try {
      const name = party ? `&name=${encodeURIComponent(party.name)}` : '';
      await downloadFile(`/api/mis/excel?${filter}${name}`, 'MIS-Report.xlsx');
    } catch (e) {
      setError(e.message);
    } finally {
      setExporting(false);
    }
  }

  // Row actions: all of them only change the report, never the booking
  async function rowAction(r, run, done) {
    setBusy(r.id);
    setError('');
    setNotice('');
    try {
      await run();
      setNotice(done);
      setReload((n) => n + 1);
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(null);
    }
  }
  const saveRow = (r, values) => rowAction(r, () => api(`/mis/rows/${r.id}`, { method: 'PATCH', body: JSON.stringify({ values }) }), `${r.docketNumber}: saved in the MIS report (the booking is not changed)`).then((ok) => ok && setEditing(null));
  const resetRow = (r) => window.confirm(`Show the real details of ${r.docketNumber} again in the MIS report?`) && rowAction(r, () => api(`/mis/rows/${r.id}`, { method: 'PATCH', body: JSON.stringify({ values: {} }) }), `${r.docketNumber}: real details shown again`);
  const deleteRow = (r) => window.confirm(`Delete docket ${r.docketNumber} from the MIS report?\n\nOnly the report: the booking, bill and tracking stay. You can bring it back from "Deleted".`)
    && rowAction(r, () => api(`/mis/rows/${r.id}`, { method: 'DELETE' }), `${r.docketNumber}: deleted from the MIS report`);
  const restoreRow = (r) => rowAction(r, () => api(`/mis/rows/${r.id}/restore`, { method: 'POST' }), `${r.docketNumber}: back in the MIS report`);

  function showDeleted(on) {
    setDeletedView(on);
    setEditing(null);
    setPage(1);
    setNotice('');
  }

  const mailQs = new URLSearchParams(qs);
  mailQs.delete('find');

  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <div className="page-header">
        <div>
          <h1 className="page-title">MIS Report</h1>
          <p className="page-sub">{isAdmin ? 'Every branch' : user.branch?.name}{data && !badDates && ` · ${data.count} docket${data.count === 1 ? '' : 's'}${deletedView ? ' deleted from the report' : ''}`}</p>
        </div>
      </div>

      <div className="filters mis-tools">
        <label className="search-box grow">
          <Icon name="search" size={16} />
          <input type="search" list="mis-parties" placeholder="Party name or docket no." aria-label="Search by party name or docket number" autoComplete="off" value={text} onChange={(e) => search(e.target.value)} />
        </label>
        <datalist id="mis-parties">{options.map((o) => <option key={o.label} value={o.label} />)}</datalist>
        <button type="button" className={`secondary-btn tool-btn${from || to ? ' on' : ''}`} aria-expanded={showFilter} onClick={() => setShowFilter((s) => !s)}>
          <Icon name="filter" size={16} /> Filter
        </button>
        <button type="button" className="secondary-btn tool-btn" onClick={downloadExcel} disabled={exporting || badDates || !data?.count}>
          <Icon name="download" size={16} /> {exporting ? 'Preparing…' : 'Excel'}
        </button>
        <Link href={`/mis-report/email?${mailQs}`} className="secondary-btn tool-btn"><Icon name="mail" size={16} /> Email</Link>
        {(deletedView || data?.deleted > 0) && (
          <button type="button" className={`secondary-btn tool-btn${deletedView ? ' on' : ''}`} aria-pressed={deletedView} onClick={() => showDeleted(!deletedView)}>
            <Icon name="trash" size={16} /> {deletedView ? 'Back to report' : `Deleted (${data.deleted})`}
          </button>
        )}
      </div>
      <p className="muted small mis-note">Edit or delete changes only this MIS report (list, Excel and email to the client). The booking, bill, ledger, tracking and real status stay as they are.</p>

      {showFilter && (
        <div className="mis-dates">
          <label className="field"><span>From date</span><input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} /></label>
          <label className="field"><span>To date</span><input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} /></label>
          {(from || to) && <button type="button" className="link-like" onClick={() => { setFrom(''); setTo(''); setPage(1); }}>Clear dates</button>}
          {badDates && <span className="field-error">From date is after To date</span>}
        </div>
      )}

      {error && <div className="alert error">{error}</div>}
      {notice && <div className="alert success" role="status">{notice}</div>}
      {!badDates && (
        <section className="card">
          {!data && !error && <p className="muted">Loading…</p>}
          {data && !data.count && (
            <div className="empty-state"><Icon name="report" size={28} /><p>{deletedView ? 'No deleted rows.' : filter ? 'No bookings match.' : 'No bookings yet.'}</p></div>
          )}
          {data && data.count > 0 && (
            <>
              <div className="table-scroll">
                <table className="data-table mis-table">
                  <thead>
                    <tr>
                      <th className="num">Sr. No.</th><th>Docket No.</th><th>Booking Date</th><th>Sender Party Name</th><th>From</th><th>Receiver Party Name</th><th>To</th><th>Invoice No.</th>
                      <th className="num">Boxes</th><th className="num">Weight (kg)</th><th><abbr title="Expected delivery date">EDD</abbr></th><th><abbr title="Actual delivery date">ADD</abbr></th><th>Status</th><th className="mis-acts-h"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((r) => (
                      <Fragment key={r.id}>
                      <tr className={[r.status === 'CANCELLED' && 'inactive', editing === r.id && 'mis-editing'].filter(Boolean).join(' ') || undefined}>
                        <td className="num">{r.serial}</td>
                        <Cell r={r} k="docketNumber"><a href={`/bookings/${r.id}/print`} target="_blank" rel="noreferrer" className="row-link">{r.docketNumber}</a></Cell>
                        <Cell r={r} k="bookingDate" className="nowrap">{formatDate(r.bookingDate)}</Cell>
                        <Cell r={r} k="sender"><button type="button" className="link-like" title={`Show only ${r.sender}`} onClick={() => search(r.sender, { name: r.sender, ...(r.partyId ? { partyId: r.partyId } : { sender: r.sender.trim() }) })}>{r.sender}</button></Cell>
                        <Cell r={r} k="from">{r.from}</Cell>
                        <Cell r={r} k="receiver">{r.receiver}</Cell>
                        <Cell r={r} k="to">{r.to}</Cell>
                        <Cell r={r} k="invoiceNumber">{r.invoiceNumber || '—'}</Cell>
                        <Cell r={r} k="boxes" className="num">{r.boxes ?? '—'}</Cell>
                        <Cell r={r} k="weight" className="num">{r.weight === null ? '—' : formatNumber(r.weight)}</Cell>
                        <Cell r={r} k="edd" className="nowrap">{formatDate(r.edd)}</Cell>
                        <Cell r={r} k="add" className="nowrap">{formatDate(r.add)}</Cell>
                        <Cell r={r} k="status">
                          {isEdited(r, 'status') ? <span className="chip chip-edited">{r.statusText || '—'}</span> : <StatusChip status={r.status} />}
                          {r.hasPod && <> <a href={`/api/operations/pod/${r.id}`} target="_blank" rel="noreferrer">POD</a></>}
                        </Cell>
                        <td className="mis-acts">
                          {deletedView ? (
                            <button type="button" className="secondary-btn tool-btn" disabled={busy === r.id} onClick={() => restoreRow(r)}>Restore</button>
                          ) : (
                            <>
                              <button type="button" className="secondary-btn tool-btn" aria-expanded={editing === r.id} disabled={busy === r.id} onClick={() => { setEditing(editing === r.id ? null : r.id); setNotice(''); setError(''); }}>Edit</button>
                              {r.edited && <button type="button" className="link-like" disabled={busy === r.id} title={`Edited${r.edited.by ? ` by ${r.edited.by}` : ''}`} onClick={() => resetRow(r)}>Reset</button>}
                              <button type="button" className="icon-btn" aria-label={`Delete ${r.docketNumber} from the MIS report`} title="Delete from the MIS report" disabled={busy === r.id} onClick={() => deleteRow(r)}><Icon name="trash" size={16} /></button>
                            </>
                          )}
                        </td>
                      </tr>
                      {editing === r.id && (
                        <tr className="mis-edit-row">
                          <td colSpan={14}><EditRow r={r} busy={busy === r.id} onSave={(values) => saveRow(r, values)} onCancel={() => setEditing(null)} /></td>
                        </tr>
                      )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
              {data.pages > 1 && (
                <div className="pager">
                  <span className="muted small">Showing {(data.page - 1) * data.pageSize + 1}–{Math.min(data.page * data.pageSize, data.count)} of {data.count}</span>
                  <div>
                    <button type="button" className="secondary-btn tool-btn" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>← Previous</button>
                    <button type="button" className="secondary-btn tool-btn" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>Next →</button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}
    </RoleGate>
  );
}

// A cell that shows the edited value marked, with the real one on hover
function Cell({ r, k, className = '', children }) {
  const edited = isEdited(r, k);
  return (
    <td className={`${className}${edited ? ' mis-edited' : ''}`.trim() || undefined} title={edited ? `Edited for the client. Real: ${realText(k, r.edited.real[k])}` : undefined}>
      {children}
    </td>
  );
}

// The boxes of one row, under it. Enter = next box (last box: save), Ctrl/Cmd+S = save, Esc = cancel.
function EditRow({ r, busy, onSave, onCancel }) {
  const [form, setForm] = useState(() => Object.fromEntries(FIELDS.map(([key]) => [key, asText(shown(r, key))])));
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.querySelector('input')?.focus();
  }, []);

  function save() {
    // Only what differs from the real booking is kept; the same as real = not edited
    const values = {};
    for (const [key] of FIELDS) if (form[key].trim() !== asText(realOf(r, key)).trim()) values[key] = form[key];
    onSave(values);
  }
  function keys(e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      save();
    } else if (e.key === 'Escape') {
      onCancel();
    } else if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
      e.preventDefault();
      const boxes = [...ref.current.querySelectorAll('input')];
      const next = boxes[boxes.indexOf(e.target) + 1];
      if (next) next.focus();
      else save();
    }
  }

  return (
    <div ref={ref} className="mis-edit" onKeyDown={keys}>
      <p className="mis-edit-head">
        <strong>Edit {r.docketNumber} for the client</strong>
        <span className="muted small">Only the MIS report changes. Enter = next box, Ctrl+S = save, Esc = cancel.</span>
      </p>
      <div className="mis-edit-grid">
        {FIELDS.map(([key, label, kind]) => {
          const changed = form[key].trim() !== asText(realOf(r, key)).trim();
          return (
            <label key={key} className={`field${changed ? ' changed' : ''}`}>
              <span>{label}</span>
              <input
                type={kind === 'date' ? 'date' : kind === 'text' ? 'text' : 'number'}
                inputMode={kind === 'int' ? 'numeric' : kind === 'number' ? 'decimal' : undefined}
                step={kind === 'number' ? 'any' : undefined}
                min={kind === 'int' || kind === 'number' ? 0 : undefined}
                list={key === 'status' ? 'mis-status-words' : undefined}
                aria-label={label}
                value={form[key]}
                onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
              />
              {changed && <small className="mis-real">Real: {realText(key, realOf(r, key))}</small>}
            </label>
          );
        })}
      </div>
      <datalist id="mis-status-words">{Object.values(STATUS_LABELS).map((w) => <option key={w} value={w} />)}</datalist>
      <div className="mis-edit-acts">
        <button type="button" className="primary-btn tool-btn" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
        <button type="button" className="secondary-btn tool-btn" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
