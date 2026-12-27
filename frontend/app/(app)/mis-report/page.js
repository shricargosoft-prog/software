'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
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
  const [editing, setEditing] = useState(null); // the cell being edited: { id, key }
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
  // One cell typed over: all the row's edits are sent again (the same as the booking = not edited)
  async function saveCell(r, key, value) {
    if (value.trim() === asText(shown(r, key)).trim()) return true; // nothing changed
    const values = {};
    for (const k of Object.keys(r.edited?.real || {})) values[k] = asText(shown(r, k));
    values[key] = value;
    for (const k of Object.keys(values)) if (values[k].trim() === asText(realOf(r, k)).trim()) delete values[k];
    const label = FIELDS.find(([k]) => k === key)[1];
    setBusy(r.id);
    setError('');
    try {
      const fresh = await api(`/mis/rows/${r.id}`, { method: 'PATCH', body: JSON.stringify({ values }) });
      // The new row at once (the next cell edited with Tab starts from it)
      setData((d) => d && { ...d, rows: d.rows.map((x) => (x.id === r.id ? { ...fresh, serial: x.serial } : x)) });
      setNotice(`${r.docketNumber}: ${label} saved in the MIS report (the booking is not changed)`);
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(null);
    }
  }
  // A single click on a link waits a moment, so a double-click edits the cell instead
  const clickTimer = useRef(null);
  const later = (run) => (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    clearTimeout(clickTimer.current);
    clickTimer.current = setTimeout(run, 260);
  };
  const edit = deletedView ? null : {
    editing,
    busy,
    start(r, key) {
      clearTimeout(clickTimer.current);
      setEditing({ id: r.id, key });
      setNotice('');
      setError('');
    },
    async save(r, key, value, next) {
      if (!(await saveCell(r, key, value))) return false;
      const i = FIELDS.findIndex(([k]) => k === key) + next;
      // Only when this cell is still the open one (a double-click on another cell while saving keeps that one open)
      setEditing((cur) => (cur?.id === r.id && cur.key === key ? (next && FIELDS[i] ? { id: r.id, key: FIELDS[i][0] } : null) : cur));
      return true;
    },
    cancel: () => setEditing(null),
  };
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
      <p className="muted small mis-note">Double-click any cell to change it (Enter = save, Tab = next cell, Esc = cancel). Edit or delete changes only this MIS report (list, Excel and email to the client): the booking, bill, ledger, tracking and real status stay as they are.</p>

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
                      <tr key={r.id} className={r.status === 'CANCELLED' ? 'inactive' : undefined}>
                        <td className="num">{r.serial}</td>
                        <Cell r={r} k="docketNumber" edit={edit}>
                          <a href={`/bookings/${r.id}/print`} target="_blank" rel="noreferrer" className="row-link" onClick={later(() => window.open(`/bookings/${r.id}/print`, '_blank', 'noopener'))}>{r.docketNumber}</a>
                        </Cell>
                        <Cell r={r} k="bookingDate" edit={edit} className="nowrap">{formatDate(r.bookingDate)}</Cell>
                        <Cell r={r} k="sender" edit={edit}>
                          <button type="button" className="link-like" title={`Show only ${r.sender}`} onClick={later(() => search(r.sender, { name: r.sender, ...(r.partyId ? { partyId: r.partyId } : { sender: r.sender.trim() }) }))}>{r.sender}</button>
                        </Cell>
                        <Cell r={r} k="from" edit={edit}>{r.from}</Cell>
                        <Cell r={r} k="receiver" edit={edit}>{r.receiver}</Cell>
                        <Cell r={r} k="to" edit={edit}>{r.to}</Cell>
                        <Cell r={r} k="invoiceNumber" edit={edit}>{r.invoiceNumber || '—'}</Cell>
                        <Cell r={r} k="boxes" edit={edit} className="num">{r.boxes ?? '—'}</Cell>
                        <Cell r={r} k="weight" edit={edit} className="num">{r.weight === null ? '—' : formatNumber(r.weight)}</Cell>
                        <Cell r={r} k="edd" edit={edit} className="nowrap">{formatDate(r.edd)}</Cell>
                        <Cell r={r} k="add" edit={edit} className="nowrap">{formatDate(r.add)}</Cell>
                        <Cell r={r} k="status" edit={edit}>
                          {isEdited(r, 'status') ? <span className="chip chip-edited">{r.statusText || '—'}</span> : <StatusChip status={r.status} />}
                          {r.hasPod && <> <a href={`/api/operations/pod/${r.id}`} target="_blank" rel="noreferrer">POD</a></>}
                        </Cell>
                        <td className="mis-acts">
                          {deletedView ? (
                            <button type="button" className="secondary-btn tool-btn" disabled={busy === r.id} onClick={() => restoreRow(r)}>Restore</button>
                          ) : (
                            <>
                              {r.edited && <button type="button" className="link-like" disabled={busy === r.id} title={`Edited${r.edited.by ? ` by ${r.edited.by}` : ''}: show the real details again`} onClick={() => resetRow(r)}>Reset</button>}
                              <button type="button" className="icon-btn" aria-label={`Delete ${r.docketNumber} from the MIS report`} title="Delete from the MIS report" disabled={busy === r.id} onClick={() => deleteRow(r)}><Icon name="trash" size={16} /></button>
                            </>
                          )}
                        </td>
                      </tr>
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

// A cell: the edited value is marked (real one on hover); double-click = type over it right here
function Cell({ r, k, edit, className = '', children }) {
  const edited = isEdited(r, k);
  const open = edit?.editing?.id === r.id && edit.editing.key === k;
  const cls = [className, edited && 'mis-edited', edit && 'mis-can-edit', open && 'mis-open'].filter(Boolean).join(' ');
  return (
    <td
      className={cls || undefined}
      title={open ? undefined : `${edited ? `Edited for the client. Real: ${realText(k, r.edited.real[k])}. ` : ''}${edit ? 'Double-click to change' : ''}`.trim() || undefined}
      onDoubleClick={edit && !open ? (e) => { e.preventDefault(); edit.start(r, k); } : undefined}
    >
      {open ? <CellInput r={r} k={k} edit={edit} /> : children}
    </td>
  );
}

// The box in the cell. Enter = save, Tab / Shift+Tab = save and the next / previous cell, Esc = cancel, click away = save.
function CellInput({ r, k, edit }) {
  const kind = FIELDS.find(([key]) => key === k)[2];
  const label = FIELDS.find(([key]) => key === k)[1];
  const [value, setValue] = useState(() => asText(shown(r, k)));
  const ref = useRef(null);
  const done = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select?.();
  }, []);

  async function finish(next) {
    if (done.current) return;
    done.current = true;
    if (!(await edit.save(r, k, value, next))) {
      done.current = false;
      ref.current?.focus();
    }
  }
  function keys(e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      finish(0);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      finish(e.shiftKey ? -1 : 1);
    } else if (e.key === 'Escape') {
      done.current = true;
      edit.cancel();
    }
  }

  return (
    <>
      <input
        ref={ref}
        className="mis-cell-input"
        type={kind === 'date' ? 'date' : kind === 'text' ? 'text' : 'number'}
        inputMode={kind === 'int' ? 'numeric' : kind === 'number' ? 'decimal' : undefined}
        step={kind === 'number' ? 'any' : undefined}
        min={kind === 'int' || kind === 'number' ? 0 : undefined}
        list={k === 'status' ? 'mis-status-words' : undefined}
        aria-label={`${label} of ${r.docketNumber}`}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={keys}
        onBlur={() => finish(0)}
      />
      {k === 'status' && <datalist id="mis-status-words">{Object.values(STATUS_LABELS).map((w) => <option key={w} value={w} />)}</datalist>}
      {isEdited(r, k) && <small className="mis-real">Real: {realText(k, r.edited.real[k])}</small>}
    </>
  );
}
