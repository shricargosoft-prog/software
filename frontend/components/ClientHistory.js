'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import ClientForm from '@/components/ClientForm';
import DeleteBookingButton from '@/components/DeleteBookingButton';
import Icon from '@/components/Icon';
import LineChart from '@/components/charts/LineChart';
import { BarList } from '@/components/charts/Bars';
import { MonthPicker, Stat, StatusChip } from '@/components/ReportBits';
import { api, apiSWR, downloadCSV, formatDate, formatINR, formatINRShort, formatKg, monthLabel } from '@/lib/api';

// One client's month: profile, totals, every docket, 12-month bill history, destinations.
// endpoint: /parties/:id/history (admin/branch) or /parties/me/history (client login, read-only)
export default function ClientHistory({ endpoint, initialMonth, readOnly = false }) {
  const { user } = useAuth();
  const canDelete = !readOnly && user.role === 'ADMIN';
  const [deleteError, setDeleteError] = useState('');
  const [month, setMonth] = useState(initialMonth);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let live = true;
    apiSWR(`${endpoint}?month=${month}`, (d) => live && (setData(d), setError('')))
      .catch((e) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [endpoint, month, reload]);

  // Keep ?month= in the address so the page can be shared / reloaded
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('month', month);
    window.history.replaceState(null, '', url);
  }, [month]);

  if (error) return <div className="alert error">{error}</div>;
  if (!data) return <p className="muted">Loading client history…</p>;

  const { party, totals: t, bookings, monthly, allTime, destinations } = data;

  async function toggleActive() {
    if (party.isActive && !window.confirm(`Deactivate ${party.name}? Its login is blocked too.`)) return;
    try {
      await api(`/parties/${party.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !party.isActive }) });
      setReload((r) => r + 1);
    } catch (e) {
      setError(e.message);
    }
  }

  function exportCSV() {
    downloadCSV(
      `${party.name.replace(/[^a-z0-9]+/gi, '-')}-${month}.csv`,
      ['Docket', 'Date', 'Branch', 'Receiver', 'City', 'State', 'Invoice no.', 'Boxes', 'Actual kg', 'Chargeable kg', 'Freight', 'Fuel', 'Docket chg', 'Handling', 'ODA', 'Total (before GST)', 'GST', 'Bill amount', 'Status'],
      bookings.map((b) => [b.docketNumber, b.bookingDate.slice(0, 10), b.branch?.code, b.receiverName, b.destCity, b.destState, b.invoiceNumber, b.totalBoxes, b.actualWeight, b.chargeableWeight, b.freightCharge, b.fuelCharge, b.docketCharge, b.handlingCharge, b.odaCharge, b.totalCharge, b.gstAmount, b.grandTotal, b.currentStatus]),
    );
  }

  const info = [
    party.contactPerson && ['Contact', party.contactPerson],
    party.phone && ['Phone', party.phone],
    party.email && ['Email', [party.email, ...(party.extraEmails || [])].join(', ')],
    party.gstNumber && ['GST', party.gstNumber],
    party.gstType && ['GST type', party.gstType === 'IGST' ? 'IGST' : 'CGST + SGST'],
    (party.address || party.city) && ['Address', [party.address, party.city, party.state].filter(Boolean).join(', ')],
    party.creditLimit !== null && party.creditLimit !== undefined && ['Credit limit', formatINR(party.creditLimit)],
    !readOnly && ['Login', party.login ? `${party.login.username}${party.login.isActive ? '' : ' (blocked)'}` : 'No login yet'],
  ].filter(Boolean);

  return (
    <div className="client-history">
      <div className="page-header">
        <div>
          {!readOnly && <Link href={`/clients?month=${month}`} className="back-link"><Icon name="left" size={16} /> All clients</Link>}
          <h1 className="page-title">
            {party.name} {!party.isActive && <span className="chip chip-cancelled">Deactivated</span>}
          </h1>
          <p className="page-sub">
            <span className="code-pill">{party.branch.code}</span> {party.branch.name} · client since {formatDate(allTime.firstBooking || party.createdAt)}
          </p>
        </div>
        <div className="page-actions">
          <MonthPicker value={month} onChange={setMonth} />
        </div>
      </div>

      {!readOnly && (
        <div className="action-row no-print">
          {party.isActive && <Link href={`/account-booking?party=${party.id}`} className="primary-btn auto"><Icon name="account" size={16} /> New booking for this client</Link>}
          <button type="button" className="secondary-btn tool-btn" onClick={() => setEditing((e) => !e)}>{editing ? 'Close edit' : 'Edit details'}</button>
          <Link href={`/rates?party=${party.id}`} className="secondary-btn tool-btn">Rates</Link>
          <button type="button" className={`secondary-btn tool-btn ${party.isActive ? 'danger-text' : ''}`} onClick={toggleActive}>{party.isActive ? 'Deactivate' : 'Activate'}</button>
          {!party.login && <Link href="/users" className="secondary-btn tool-btn">Create client login</Link>}
        </div>
      )}

      {editing && (
        <section className="card">
          <h2>Edit client</h2>
          <ClientForm initial={party} onCancel={() => setEditing(false)} onSaved={() => { setEditing(false); setReload((r) => r + 1); }} />
        </section>
      )}

      {info.length > 0 && (
        <dl className="info-strip">
          {info.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      )}

      <div className="stats stats-5">
        <Stat label={`Bill · ${monthLabel(month, true)}`} value={formatINRShort(t.billed)} sub={`incl. GST ${formatINRShort(t.gst)}`} icon="expenses" />
        <Stat label="Bookings" value={t.bookings} sub={`${t.delivered} delivered`} icon="history" />
        <Stat label="Parcels (boxes)" value={t.parcels} icon="box" />
        <Stat label="Chargeable weight" value={formatKg(t.weight)} icon="account" />
        <Stat label="Total billed (all time)" value={formatINRShort(allTime.billed)} sub={`${allTime.bookings} bookings · ${allTime.parcels} parcels`} icon="revenue" />
      </div>

      <div className="two-col">
        <section className="card">
          <div className="card-head"><h2>Monthly bill · last 12 months</h2></div>
          <LineChart
            data={monthly}
            series={[{ key: 'billed', label: 'Bill (incl. GST)', color: 'var(--series-1)' }]}
            xLabel={(d) => monthLabel(d.month, true)}
            xTitle={(d) => `${monthLabel(d.month)} · ${d.bookings} bookings, ${d.parcels} parcels`}
            format={formatINR}
            axisFormat={formatINRShort}
            height={220}
            ariaLabel="Monthly bill for the last 12 months. Use left and right arrow keys to read values."
          />
        </section>
        <section className="card">
          <div className="card-head"><h2>Charges · {monthLabel(month)}</h2></div>
          <dl className="bill-breakdown">
            <dt>Freight</dt><dd>{formatINR(t.freight)}</dd>
            <dt>Fuel</dt><dd>{formatINR(t.fuel)}</dd>
            <dt>Docket charges</dt><dd>{formatINR(t.docket)}</dd>
            <dt>Handling</dt><dd>{formatINR(t.handling)}</dd>
            <dt>ODA</dt><dd>{formatINR(t.oda)}</dd>
            <dt className="strong">Total before GST</dt><dd className="strong">{formatINR(t.revenue)}</dd>
            <dt>GST</dt><dd>{formatINR(t.gst)}</dd>
            <dt className="grand">Bill amount</dt><dd className="grand">{formatINR(t.billed)}</dd>
          </dl>
          <h3 className="mini-title">Sent to</h3>
          <BarList rows={destinations.map((d) => ({ key: d.state, label: d.state, sub: `${d.bookings} bookings · ${d.parcels} parcels`, value: d.billed }))} format={formatINRShort} empty="Nothing sent this month." />
        </section>
      </div>

      <section className="card">
        <div className="card-head">
          <h2>Dockets · {monthLabel(month)} ({bookings.length})</h2>
          {bookings.length > 0 && (
            <div className="card-tools no-print">
              <button type="button" className="secondary-btn tool-btn" onClick={exportCSV}><Icon name="download" size={16} /> Excel / CSV</button>
              <button type="button" className="secondary-btn tool-btn" onClick={() => window.print()}>Print</button>
            </div>
          )}
        </div>
        {deleteError && <div className="alert error">{deleteError}</div>}
        {bookings.length === 0 ? (
          <div className="empty-state">
            <Icon name="box" size={28} />
            <p>No bookings in {monthLabel(month)}.</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  {canDelete && <th className="no-print"><span className="sr-only">Delete</span></th>}
                  <th>Docket</th><th>Date</th><th>Receiver</th><th>Destination</th>
                  <th className="num">Boxes</th><th className="num">Chg. wt</th>
                  <th className="num">Before GST</th><th className="num">GST</th><th className="num">Amount</th><th>Status</th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((b) => (
                  <tr key={b.id} className={b.currentStatus === 'CANCELLED' ? 'inactive' : undefined}>
                    {canDelete && <td className="no-print"><DeleteBookingButton booking={b} onDeleted={() => { setDeleteError(''); setReload((r) => r + 1); }} onError={setDeleteError} /></td>}
                    <td>
                      {readOnly ? <b>{b.docketNumber}</b> : <a href={`/bookings/${b.id}/print`} target="_blank" rel="noreferrer" className="row-link">{b.docketNumber}</a>}
                      <div className="cell-sub">{b.branch?.code}{b._count.ewayBills ? ` · ${b._count.ewayBills} e-way bill(s)` : ''}</div>
                    </td>
                    <td>{formatDate(b.bookingDate)}</td>
                    <td>{b.receiverName}{b.invoiceNumber && <div className="cell-sub">Inv. {b.invoiceNumber}</div>}</td>
                    <td>{b.destCity}, {b.destState}</td>
                    <td className="num">{b.totalBoxes}</td>
                    <td className="num">{formatKg(b.chargeableWeight)}</td>
                    <td className="num">{formatINR(b.totalCharge)}</td>
                    <td className="num">{formatINR(b.gstAmount)}</td>
                    <td className="num strong">{formatINR(b.grandTotal)}</td>
                    <td><StatusChip status={b.currentStatus} /></td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  {canDelete && <td className="no-print" />}
                  <td colSpan={4}>Total ({t.bookings} bookings{bookings.length > t.bookings ? ', cancelled not counted' : ''})</td>
                  <td className="num">{t.parcels}</td>
                  <td className="num">{formatKg(t.weight)}</td>
                  <td className="num">{formatINR(t.revenue)}</td>
                  <td className="num">{formatINR(t.gst)}</td>
                  <td className="num">{formatINR(t.billed)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
