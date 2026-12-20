'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { RoleGate, useAuth } from '@/components/AuthProvider';
import DeleteBookingButton from '@/components/DeleteBookingButton';
import Icon from '@/components/Icon';
import { BranchTabs, MonthPicker, StatusChip, TypeChip } from '@/components/ReportBits';
import { api, apiSWR, currentMonthLocal, downloadCSV, formatDate, formatINR, formatKg, monthLabel } from '@/lib/api';
import { STATUS_LABELS } from '@/lib/tracking';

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

  useEffect(() => {
    if (isAdmin) apiSWR('/branches', (r) => setBranches(r.branches)).catch(() => {});
    apiSWR('/parties', (r) => setParties(r.parties)).catch(() => {});
  }, [isAdmin]);

  const query = () => {
    const qs = new URLSearchParams({ month });
    if (branchId) qs.set('branchId', branchId);
    if (type === 'TOPAY') qs.set('toPay', 'true');
    else if (type) qs.set('type', type);
    if (status) qs.set('status', status);
    if (partyId) qs.set('partyId', partyId);
    if (q.trim()) qs.set('q', q.trim());
    return qs;
  };

  useEffect(() => setPage(1), [month, branchId, type, status, partyId, q]);

  useEffect(() => {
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
  }, [month, branchId, type, status, partyId, q, page, reload]);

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
        `bookings-${month}.csv`,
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

  const visibleParties = parties.filter((p) => !branchId || String(p.branch.id) === branchId);
  const t = data?.totals;

  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Booking History</h1>
          <p className="page-sub">{isAdmin ? 'Every branch' : user.branch?.name} · {monthLabel(month)}</p>
        </div>
        <div className="page-actions">
          <MonthPicker value={month} onChange={setMonth} />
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
        <button type="button" className="secondary-btn tool-btn" onClick={exportCSV} disabled={exporting || !data?.count}>
          <Icon name="download" size={16} /> {exporting ? 'Preparing…' : 'Excel / CSV'}
        </button>
      </div>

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
                      <td>
                        <a href={`/bookings/${b.id}/print`} target="_blank" rel="noreferrer" className="row-link">{b.docketNumber}</a>
                        <div className="cell-sub">{b.branch?.name}</div>
                      </td>
                      <td>{formatDate(b.bookingDate)}</td>
                      <td><TypeChip type={b.bookingType} toPay={b.toPay} /></td>
                      <td>{b.party ? <Link href={`/clients/${b.party.id}?month=${month}`}>{b.party.name}</Link> : b.senderName}</td>
                      <td>{b.receiverName}</td>
                      <td>{b.destCity}, {b.destState}</td>
                      <td className="num">{b.totalBoxes}</td>
                      <td className="num">{formatKg(b.chargeableWeight)}</td>
                      <td className="num">{formatINR(b.totalCharge)}</td>
                      <td className="num strong">{formatINR(b.grandTotal)}</td>
                      <td><StatusChip status={b.currentStatus} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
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
