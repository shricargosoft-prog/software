'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { RoleGate, useAuth } from '@/components/AuthProvider';
import DeleteBookingButton from '@/components/DeleteBookingButton';
import { EditCell, useCellEditor, useLaterClick } from '@/components/EditCell';
import Icon from '@/components/Icon';
import { BranchTabs, MonthPicker, StatusChip, TypeChip } from '@/components/ReportBits';
import { api, apiSWR, currentMonthLocal, downloadCSV, formatDate, formatINR, formatKg, monthLabel } from '@/lib/api';
import { STATUS_LABELS } from '@/lib/tracking';
import { STATES, citiesOf } from '@/lib/india-locations';

// "City, State" suggestions for the destination box (756 places)
const PLACES = STATES.flatMap((st) => citiesOf(st).map((c) => `${c}, ${st}`));

// Columns that can be changed with a double-click (money is worked out again by the server)
const EDITABLE = ['docketNumber', 'bookingDate', 'senderName', 'receiverName', 'destination', 'totalBoxes', 'actualWeight'];
const FIELD_NAMES = { docketNumber: 'Docket', bookingDate: 'Date', senderName: 'Sender', receiverName: 'Receiver', destination: 'Destination', totalBoxes: 'Boxes', actualWeight: 'Actual weight' };
const editValue = (b, key) => ({
  bookingDate: b.bookingDate.slice(0, 10),
  destination: `${b.destCity}, ${b.destState}`,
  actualWeight: b.actualWeight === null ? '' : String(Number(b.actualWeight)),
})[key] ?? String(b[key] ?? '');

const TYPE_FILTERS = [
  ['', 'All types'],
  ['CASH', 'Cash (incl. To Pay)'],
  ['TOPAY', 'To Pay only'],
  ['ACCOUNT', 'Account (clients)'],
];

function BookingHistory() {
  const { user } = useAuth();
  const params = useSearchParams();
  const isAdmin = user.role === 'ADMIN';
  const [month, setMonth] = useState(params.get('month') || currentMonthLocal());
  const [branchId, setBranchId] = useState(params.get('branchId') || '');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [partyId, setPartyId] = useState(params.get('partyId') || '');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [branches, setBranches] = useState([]);
  const [parties, setParties] = useState([]);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [reload, setReload] = useState(0);
  const [showDates, setShowDates] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [notice, setNotice] = useState('');
  const badDates = Boolean(from && to && from > to);
  const byDates = Boolean((from || to) && !badDates);

  useEffect(() => {
    if (isAdmin) apiSWR('/branches', (r) => setBranches(r.branches)).catch(() => {});
    apiSWR('/parties', (r) => setParties(r.parties)).catch(() => {});
  }, [isAdmin]);

  const query = () => {
    // From / To dates (either one is enough) are used instead of the month
    const qs = new URLSearchParams(byDates ? { month: 'all', ...(from ? { from } : {}), ...(to ? { to } : {}) } : { month });
    if (branchId) qs.set('branchId', branchId);
    if (type === 'TOPAY') qs.set('toPay', 'true');
    else if (type) qs.set('type', type);
    if (status) qs.set('status', status);
    if (partyId) qs.set('partyId', partyId);
    if (q.trim()) qs.set('q', q.trim());
    return qs;
  };

  useEffect(() => setPage(1), [month, branchId, type, status, partyId, q, from, to]);

  useEffect(() => {
    if (badDates) return undefined;
    let live = true;
    const qs = query();
    qs.set('page', page);
    const t = setTimeout(() => {
      apiSWR(`/bookings?${qs}`, (d) => live && (setData(d), setError('')))
        .catch((e) => live && setError(e.message));
    }, q ? 250 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month, branchId, type, status, partyId, q, page, reload, from, to]);

  function afterDelete() {
    setError('');
    if (data.bookings.length === 1 && page > 1) setPage(page - 1); // that was the last row on this page
    else setReload((r) => r + 1);
  }

  async function exportCSV() {
    setExporting(true);
    try {
      const qs = query();
      qs.set('pageSize', '5000');
      const d = await api(`/bookings?${qs}`);
      downloadCSV(
        `bookings-${byDates ? `${from || 'start'}-to-${to || 'today'}` : month}.csv`,
        ['Docket', 'Date', 'Branch', 'Type', 'Client', 'Sender', 'Receiver', 'City', 'State', 'Boxes', 'Chargeable kg', 'Before GST', 'GST', 'Grand total', 'Status'],
        d.bookings.map((b) => [
          b.docketNumber, b.bookingDate.slice(0, 10), b.branch?.code, b.bookingType === 'ACCOUNT' ? 'Account' : b.toPay ? 'To Pay' : 'Cash',
          b.party?.name, b.senderName, b.receiverName, b.destCity, b.destState, b.totalBoxes, b.chargeableWeight, b.totalCharge, b.gstAmount, b.grandTotal, STATUS_LABELS[b.currentStatus],
        ]),
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setExporting(false);
    }
  }

  // Double-click a cell: the real booking changes (bills, ledger, MIS, GSTR-1 follow)
  const later = useLaterClick();
  const edit = useCellEditor({
    order: (b) => EDITABLE.filter((k) => k !== 'senderName' || b.bookingType !== 'ACCOUNT'),
    async save(b, key, value) {
      if (value.trim() === editValue(b, key).trim()) return true;
      setError('');
      setNotice('');
      try {
        const { booking } = await api(`/bookings/${b.id}`, { method: 'PATCH', body: JSON.stringify({ field: key, value }) });
        setData((d) => d && { ...d, bookings: d.bookings.map((x) => (x.id === b.id ? booking : x)) });
        const money = Number(booking.grandTotal) !== Number(b.grandTotal) ? ` · Total ${formatINR(b.grandTotal)} → ${formatINR(booking.grandTotal)}` : '';
        setNotice(`${booking.docketNumber}: ${FIELD_NAMES[key]} changed${money}. Bills, ledger and MIS show it too.`);
        setReload((r) => r + 1); // totals above the table
        return true;
      } catch (e) {
        setError(e.message);
        return false;
      }
    },
  });

  const visibleParties = parties.filter((p) => !branchId || String(p.branch.id) === branchId);
  const t = data?.totals;

  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Booking History</h1>
          <p className="page-sub">{isAdmin ? 'Every branch' : user.branch?.name} · {byDates ? `${from ? formatDate(from) : 'start'} to ${to ? formatDate(to) : 'today'}` : monthLabel(month)}</p>
        </div>
        <div className="page-actions">
          <MonthPicker value={month} onChange={(m) => { setMonth(m); setFrom(''); setTo(''); }} />
        </div>
      </div>

      {isAdmin && branches.length > 1 && <BranchTabs branches={branches} value={branchId} onChange={(v) => { setBranchId(v); setPartyId(''); }} />}

      <div className="filters">
        <label className="search-box grow">
          <Icon name="search" size={16} />
          <input type="search" placeholder="Docket, sender, receiver, city, invoice or e-way bill" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search bookings" />
        </label>
        <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Booking type">
          {TYPE_FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select value={partyId} onChange={(e) => setPartyId(e.target.value)} aria-label="Client">
          <option value="">All clients</option>
          {visibleParties.map((p) => <option key={p.id} value={p.id}>{p.name}{isAdmin && !branchId ? ` (${p.branch.code})` : ''}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="">Any status</option>
          {Object.entries(STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <button type="button" className={`secondary-btn tool-btn${from || to ? ' on' : ''}`} aria-expanded={showDates} onClick={() => setShowDates((v) => !v)}>
          <Icon name="filter" size={16} /> Dates
        </button>
        <button type="button" className="secondary-btn tool-btn" onClick={exportCSV} disabled={exporting || badDates || !data?.count}>
          <Icon name="download" size={16} /> {exporting ? 'Preparing…' : 'Excel / CSV'}
        </button>
      </div>

      {showDates && (
        <div className="mis-dates">
          <label className="field"><span>From date</span><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="field"><span>To date</span><input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          {(from || to) && <button type="button" className="link-like" onClick={() => { setFrom(''); setTo(''); }}>Clear dates (back to {monthLabel(month)})</button>}
          {badDates && <span className="field-error">From date is after To date</span>}
        </div>
      )}
      <p className="muted small mis-note">Double-click a cell to change the booking (Enter = save, Tab = next cell, Esc = cancel). Freight, fuel, GST and total are worked out again from the booking&apos;s rate when the weight or destination changes.</p>

      {t && (
        <div className="summary-strip">
          <div><span>Bookings</span><b>{t.bookings}</b></div>
          <div><span>Parcels</span><b>{t.parcels}</b></div>
          <div><span>Weight</span><b>{formatKg(t.weight)}</b></div>
          <div><span>Revenue (before GST)</span><b>{formatINR(t.revenue)}</b></div>
          <div><span>GST</span><b>{formatINR(t.gst)}</b></div>
          <div><span>Grand total</span><b>{formatINR(t.grandTotal)}</b></div>
        </div>
      )}

      {error && <div className="alert error">{error}</div>}
      {notice && <div className="alert success" role="status">{notice}</div>}
      <section className="card">
        {!data && !error && <p className="muted">Loading…</p>}
        {data && data.bookings.length === 0 && (
          <div className="empty-state">
            <Icon name="history" size={28} />
            <p>No bookings match these filters.</p>
          </div>
        )}
        {data && data.bookings.length > 0 && (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    {isAdmin && <th className="no-print"><span className="sr-only">Delete</span></th>}<th>Docket</th><th>Date</th><th>Type</th><th>Client / sender</th><th>Receiver</th><th>Destination</th>
                    <th className="num">Boxes</th><th className="num">Chg. wt</th><th className="num">Before GST</th><th className="num">Total</th><th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.bookings.map((b) => (
                    <tr key={b.id} className={b.currentStatus === 'CANCELLED' ? 'inactive' : undefined}>
                      {isAdmin && <td className="no-print"><DeleteBookingButton booking={b} onDeleted={afterDelete} onError={setError} /></td>}
                      <EditCell edit={edit} row={b} k="docketNumber" label={`Docket of ${b.docketNumber}`} value={editValue(b, 'docketNumber')} later={later}>
                        <a href={`/bookings/${b.id}/print`} target="_blank" rel="noreferrer" className="row-link" onClick={later(() => window.open(`/bookings/${b.id}/print`, '_blank', 'noopener'))}>{b.docketNumber}</a>
                        <div className="cell-sub">{b.branch?.name}</div>
                      </EditCell>
                      <EditCell edit={edit} row={b} k="bookingDate" kind="date" label={`Date of ${b.docketNumber}`} value={editValue(b, 'bookingDate')} className="nowrap">{formatDate(b.bookingDate)}</EditCell>
                      <td><TypeChip type={b.bookingType} toPay={b.toPay} /></td>
                      {b.party ? (
                        <td title="The client of an account booking cannot be changed here"><Link href={`/clients/${b.party.id}?month=${month}`}>{b.party.name}</Link></td>
                      ) : (
                        <EditCell edit={edit} row={b} k="senderName" label={`Sender of ${b.docketNumber}`} value={editValue(b, 'senderName')}>{b.senderName}</EditCell>
                      )}
                      <EditCell edit={edit} row={b} k="receiverName" label={`Receiver of ${b.docketNumber}`} value={editValue(b, 'receiverName')}>{b.receiverName}</EditCell>
                      <EditCell edit={edit} row={b} k="destination" label={`Destination of ${b.docketNumber}`} value={editValue(b, 'destination')} list="bh-places" hint="City, State">{b.destCity}, {b.destState}</EditCell>
                      <EditCell edit={edit} row={b} k="totalBoxes" kind="int" label={`Boxes of ${b.docketNumber}`} value={editValue(b, 'totalBoxes')} className="num">{b.totalBoxes}</EditCell>
                      <EditCell edit={edit} row={b} k="actualWeight" kind="number" label={`Actual weight (kg) of ${b.docketNumber}`} value={editValue(b, 'actualWeight')} hint="Actual weight (kg)" className="num">
                        {formatKg(b.chargeableWeight)}
                        {b.actualWeight !== null && Number(b.actualWeight) !== Number(b.chargeableWeight) && <div className="cell-sub">actual {formatKg(b.actualWeight)}</div>}
                      </EditCell>
                      <td className="num" title="Worked out from the rate: change the weight or destination">{formatINR(b.totalCharge)}</td>
                      <td className="num strong" title="Worked out from the rate: change the weight or destination">{formatINR(b.grandTotal)}</td>
                      <td><StatusChip status={b.currentStatus} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {/* Destination box: "City, State" suggestions (another city can be typed too) */}
              <datalist id="bh-places">{PLACES.map((p) => <option key={p} value={p} />)}</datalist>
            </div>
            <div className="pager">
              <span className="muted small">
                Showing {(data.page - 1) * data.pageSize + 1}–{Math.min(data.page * data.pageSize, data.count)} of {data.count}
              </span>
              <div>
                <button type="button" className="secondary-btn tool-btn" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>← Previous</button>
                <button type="button" className="secondary-btn tool-btn" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>Next →</button>
              </div>
            </div>
          </>
        )}
      </section>
    </RoleGate>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<p className="muted">Loading…</p>}>
      <BookingHistory />
    </Suspense>
  );
}
