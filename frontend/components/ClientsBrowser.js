'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import Icon from '@/components/Icon';
import { BranchTabs } from '@/components/ReportBits';
import { api, downloadCSV, formatDate, formatINR, formatKg, monthLabel } from '@/lib/api';

// Every client with this month's parcels and bill, filtered by branch tab and search.
// Click a client to open its full history.
export default function ClientsBrowser({ month, compact = false, reloadKey = 0 }) {
  const router = useRouter();
  const [branchId, setBranchId] = useState('');
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      const qs = new URLSearchParams({ month, ...(branchId ? { branchId } : {}), ...(q.trim() ? { q: q.trim() } : {}) });
      api(`/reports/clients?${qs}`)
        .then((d) => live && (setData(d), setError('')))
        .catch((e) => live && setError(e.message));
    }, q ? 250 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [month, branchId, q, reloadKey]);

  const open = (id) => router.push(`/clients/${id}?month=${month}`);
  const clients = data?.clients || [];
  const t = data?.totals;

  function exportCSV() {
    downloadCSV(
      `clients-${month}.csv`,
      ['Client', 'Branch', 'Contact', 'Phone', 'GST number', 'Login', `Bookings ${month}`, `Parcels ${month}`, `Weight kg ${month}`, `Revenue ${month}`, `Bill incl. GST ${month}`, 'All-time bookings', 'All-time billed', 'Last booking', 'Active'],
      clients.map((c) => [c.name, c.branchName, c.contactPerson, c.phone, c.gstNumber, c.login, c.monthBookings, c.monthParcels, c.monthWeight, c.monthRevenue, c.monthBilled, c.totalBookings, c.totalBilled, c.lastBooking, c.isActive ? 'Yes' : 'No']),
    );
  }

  return (
    <div className="clients-browser">
      {data && data.branches.length > 1 && <BranchTabs branches={data.branches} value={branchId} onChange={setBranchId} countKey="clients" />}

      <div className="list-toolbar">
        <label className="search-box">
          <Icon name="search" size={16} />
          <input type="search" placeholder="Search client, phone or GST number" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search clients" />
        </label>
        {t && (
          <div className="list-summary">
            <span><b>{t.clients}</b> clients ({t.active} active)</span>
            <span><b>{t.monthParcels}</b> parcels</span>
            <span><b>{formatINR(t.monthBilled)}</b> billed in {monthLabel(month, true)}</span>
          </div>
        )}
        {!compact && clients.length > 0 && (
          <button type="button" className="secondary-btn tool-btn" onClick={exportCSV}><Icon name="download" size={16} /> Excel / CSV</button>
        )}
      </div>

      {error && <div className="alert error">{error}</div>}
      {!data && !error && <p className="muted">Loading clients…</p>}
      {data && clients.length === 0 && (
        <div className="empty-state">
          <Icon name="clients" size={28} />
          <p>{q ? 'No client matches this search.' : 'No clients yet in this branch.'}</p>
          <Link href="/clients?add=1" className="primary-btn auto">+ Add client</Link>
        </div>
      )}
      {clients.length > 0 && (
        <div className="table-scroll">
          <table className="data-table clickable">
            <thead>
              <tr>
                <th>Client</th>
                <th>Branch</th>
                <th className="num">Bookings</th>
                <th className="num">Parcels</th>
                {!compact && <th className="num">Weight</th>}
                <th className="num">Bill ({monthLabel(month, true)})</th>
                {!compact && <th className="num">Total billed</th>}
                <th>Last booking</th>
              </tr>
            </thead>
            <tbody>
              {clients.map((c) => (
                <tr
                  key={c.id}
                  className={c.isActive ? undefined : 'inactive'}
                  tabIndex={0}
                  onClick={() => open(c.id)}
                  onKeyDown={(e) => e.key === 'Enter' && open(c.id)}
                >
                  <td>
                    <Link href={`/clients/${c.id}?month=${month}`} className="row-link" onClick={(e) => e.stopPropagation()}>{c.name}</Link>
                    <div className="cell-sub">
                      {[c.contactPerson, c.phone].filter(Boolean).join(' · ') || (c.gstNumber ? `GST ${c.gstNumber}` : '—')}
                      {!c.isActive && ' · Deactivated'}
                    </div>
                  </td>
                  <td><span className="code-pill">{c.branchCode}</span> {c.branchName}</td>
                  <td className="num">{c.monthBookings}</td>
                  <td className="num">{c.monthParcels}</td>
                  {!compact && <td className="num">{formatKg(c.monthWeight)}</td>}
                  <td className="num strong">{formatINR(c.monthBilled)}</td>
                  {!compact && <td className="num">{formatINR(c.totalBilled)}</td>}
                  <td>{c.lastBooking ? formatDate(c.lastBooking) : <span className="muted">Never</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
