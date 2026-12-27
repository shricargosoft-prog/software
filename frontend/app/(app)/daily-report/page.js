'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { RoleGate, useAuth } from '@/components/AuthProvider';
import Icon from '@/components/Icon';
import { apiSWR, downloadFile, formatDate, formatINR, formatNumber, todayLocal } from '@/lib/api';

const TYPES = [['', 'All'], ['CASH', 'Cash'], ['ACCOUNT', 'Account']];
const GST_TEXT = { CGST_SGST: 'CGST+SGST', IGST: 'IGST' };

function shiftDay(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// One day: ‹ date ›  (the date box opens the calendar; never after today)
function DayPicker({ day, onChange }) {
  const today = todayLocal();
  return (
    <div className="monthpicker" role="group" aria-label="Report date">
      <button type="button" className="mp-btn" aria-label="Day before" onClick={() => onChange(shiftDay(day, -1))}><Icon name="left" size={18} /></button>
      <label className="mp-label">
        {formatDate(day)}{day === today ? ' · Today' : ''}
        <input type="date" aria-label="Date" value={day} max={today} onChange={(e) => e.target.value && onChange(e.target.value > today ? today : e.target.value)} />
      </label>
      <button type="button" className="mp-btn" aria-label="Next day" disabled={day >= today} onClick={() => onChange(shiftDay(day, 1))}><Icon name="right" size={18} /></button>
    </div>
  );
}

const money = (v) => (v ? Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—');

function Report() {
  const { user } = useAuth();
  const admin = user.role === 'ADMIN';
  const [day, setDay] = useState(() => todayLocal());
  const [branchId, setBranchId] = useState('');
  const [branches, setBranches] = useState([]);
  const [type, setType] = useState('');
  const [find, setFind] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  useEffect(() => { if (admin) apiSWR('/branches', (r) => setBranches(r.branches || [])).catch(() => {}); }, [admin]);

  const qs = new URLSearchParams({ date: day, ...(branchId ? { branchId } : {}), ...(type ? { type } : {}), ...(find.trim() ? { find: find.trim() } : {}) }).toString();
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => apiSWR(`/daily-report?${qs}`, (d) => live && (setData(d), setError(''))).catch((e) => live && (setError(e.message), setData(null))), find ? 250 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [qs, find]);

  async function excel() {
    setExporting(true);
    try {
      await downloadFile(`/api/daily-report/excel?${qs}`, `Daily-Booking-Report-${day}.xlsx`);
    } catch (e) {
      setError(e.message);
    } finally {
      setExporting(false);
    }
  }

  const t = data?.totals;
  const scope = admin ? (branchId ? branches.find((b) => String(b.id) === branchId)?.name || 'One branch' : 'All branches') : user.branch?.name;

  return (
    <>
      <style>{'@media print { @page { size: A4 landscape; margin: 8mm; } }'}</style>
      <div className="page-header">
        <div>
          <h1 className="page-title">Daily Booking Report</h1>
          <p className="page-sub">{scope} · {formatDate(day)}{type ? ` · ${type === 'CASH' ? 'Cash' : 'Account'} only` : ''}{t ? ` · ${t.bookings} booking${t.bookings === 1 ? '' : 's'}` : ''}</p>
        </div>
        <div className="page-actions no-print">
          <DayPicker day={day} onChange={setDay} />
          <button type="button" className="secondary-btn tool-btn" onClick={excel} disabled={exporting || !data?.rows.length}><Icon name="download" size={16} /> {exporting ? 'Preparing…' : 'Excel'}</button>
          <button type="button" className="secondary-btn tool-btn" onClick={() => window.print()} disabled={!data?.rows.length}><Icon name="report" size={16} /> Print</button>
        </div>
      </div>

      <div className="filters mis-tools no-print">
        <label className="search-box grow">
          <Icon name="search" size={16} />
          <input type="search" placeholder="Docket, client / sender, receiver, city or invoice" aria-label="Search the day's bookings" autoComplete="off" value={find} onChange={(e) => setFind(e.target.value)} />
        </label>
        <div className="seg" role="group" aria-label="Booking type">
          {TYPES.map(([v, label]) => <button key={v} type="button" className={type === v ? 'on' : ''} aria-pressed={type === v} onClick={() => setType(v)}>{label}</button>)}
        </div>
        {admin && branches.length > 1 && (
          <select aria-label="Branch" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
            <option value="">All branches</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        )}
      </div>

      {error && <div className="alert error">{error}</div>}
      {!data && !error && <p className="muted">Loading…</p>}

      {t && (
        <section className="dr-sum" aria-label="Day totals">
          <div><span>Bookings</span><b>{t.bookings}</b><small>{t.cancelled ? `${t.cancelled} cancelled, not counted` : 'cancelled never counted'}</small></div>
          <div><span>Boxes</span><b>{formatNumber(t.boxes)}</b><small>Actual {formatNumber(t.actual)} kg</small></div>
          <div><span>Chargeable weight</span><b>{formatNumber(t.chargeable)} kg</b><small>billed on this</small></div>
          <div><span>Cash</span><b>{formatINR(t.cash.total)}</b><small>{t.cash.bookings} booking{t.cash.bookings === 1 ? '' : 's'}{t.toPay.bookings ? ` · To Pay ${t.toPay.bookings}: ${formatINR(t.toPay.total)}` : ''}</small></div>
          <div><span>Account</span><b>{formatINR(t.account.total)}</b><small>{t.account.bookings} booking{t.account.bookings === 1 ? '' : 's'} · billed monthly</small></div>
          <div><span>Revenue (before GST)</span><b>{formatINR(t.taxable)}</b><small>GST {formatINR(t.gst)} · Grand total {formatINR(t.total)}</small></div>
        </section>
      )}

      {data && (
        <section className="card dr-card">
          {!data.rows.length ? (
            <div className="empty-state"><Icon name="history" size={28} /><p>{find || type ? 'No booking matches on this day.' : `No booking on ${formatDate(day)}.`}</p></div>
          ) : (
            <div className="table-scroll">
              <table className="data-table dr-table">
                <thead>
                  <tr>
                    <th>#</th><th>Docket / time</th><th>Type</th><th>Client / sender</th><th>Receiver</th><th>From → To</th><th>Invoice</th><th>E-way bills</th>
                    <th className="num">Boxes</th><th>Dimensions (cm)</th><th className="num">Actual</th><th className="num">Vol.</th><th className="num">Chg. wt</th><th className="num">Rate</th>
                    <th className="num">Freight</th><th className="num">Fuel</th><th className="num">Docket</th><th className="num">Handling</th><th className="num">ODA</th>
                    <th className="num">Total</th><th className="num">GST</th><th className="num">Grand total</th><th>Status</th><th>Booked by</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.id} className={r.cancelled ? 'is-cancelled' : undefined}>
                      <td>{r.serial}</td>
                      <td className="nowrap"><Link href={`/bookings/${r.id}/print`} className="strong">{r.docket}</Link><div className="cell-sub">{r.time}</div></td>
                      <td className="nowrap">{r.type === 'ACCOUNT' ? 'Account' : 'Cash'}{r.toPay && <div><span className="dr-topay">TO PAY</span></div>}</td>
                      <td>{r.client}</td>
                      <td>{r.receiver}</td>
                      <td>{r.from} → {r.to}</td>
                      <td>{r.invoices.length ? r.invoices.map((i, n) => <div key={n} className="nowrap">{i.number || '—'}{i.amount ? ` · ${formatINR(i.amount)}` : ''}</div>) : '—'}</td>
                      <td>{r.eway.length ? r.eway.map((e) => <div key={e} className="nowrap">{e}</div>) : '—'}</td>
                      <td className="num">{r.boxes}</td>
                      <td>{r.dims.length ? r.dims.map((d, n) => <div key={n} className="nowrap">{d}</div>) : '—'}</td>
                      <td className="num">{formatNumber(r.actual)}</td>
                      <td className="num">{formatNumber(r.volumetric)}</td>
                      <td className="num strong">{formatNumber(r.chargeable)}</td>
                      <td className="num">{r.rate ? formatNumber(r.rate) : '—'}</td>
                      <td className="num">{money(r.freight)}</td>
                      <td className="num">{money(r.fuel)}{r.fuelPercent ? <div className="cell-sub">{formatNumber(r.fuelPercent)}%</div> : null}</td>
                      <td className="num">{money(r.docketCharge)}</td>
                      <td className="num">{money(r.handling)}</td>
                      <td className="num">{money(r.oda)}</td>
                      <td className="num">{money(r.taxable)}</td>
                      <td className="num">{money(r.gst)}<div className="cell-sub">{GST_TEXT[r.gstType] || r.gstType} {formatNumber(r.gstRate)}%</div></td>
                      <td className="num strong">{money(r.total)}</td>
                      <td className="nowrap">{r.statusText}</td>
                      <td>{r.by || '—'}{admin && !branchId && r.branch ? <div className="cell-sub">{r.branch}</div> : null}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={8}><b>Total · {t.bookings} booking{t.bookings === 1 ? '' : 's'}</b>{t.cancelled ? <span className="cell-sub"> ({t.cancelled} cancelled not counted)</span> : null}</td>
                    <td className="num">{t.boxes}</td><td />
                    <td className="num">{formatNumber(t.actual)}</td><td />
                    <td className="num">{formatNumber(t.chargeable)}</td><td />
                    <td className="num">{money(t.freight)}</td><td className="num">{money(t.fuel)}</td><td className="num">{money(t.docketCharge)}</td><td className="num">{money(t.handling)}</td><td className="num">{money(t.oda)}</td>
                    <td className="num">{money(t.taxable)}</td><td className="num">{money(t.gst)}</td><td className="num">{money(t.total)}</td><td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      )}
    </>
  );
}

// Operations → Daily Booking Report: every booking of one day, every detail, the day's totals; Excel + print
export default function DailyReportPage() {
  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <Report />
    </RoleGate>
  );
}
