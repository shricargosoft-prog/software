'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import ClientsBrowser from '@/components/ClientsBrowser';
import Icon from '@/components/Icon';
import { BarList, SegmentedBar } from '@/components/charts/Bars';
import ProfitChart from '@/components/charts/ProfitChart';
import { MonthPicker, ProfitBadge, Stat, StatusChip, TypeChip, pctChange } from '@/components/ReportBits';
import { apiSWR, currentMonthLocal, formatDate, formatINR, formatINRShort, monthLabel } from '@/lib/api';
import { browserSupportsWebAuthn } from '@/lib/passkey';

export default function Dashboard() {
  const { user, passkeyCount } = useAuth();
  const isAdmin = user.role === 'ADMIN';
  const [month, setMonth] = useState(currentMonthLocal);
  const [branchId, setBranchId] = useState('');
  const [branches, setBranches] = useState([]);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [canPasskey, setCanPasskey] = useState(false);

  useEffect(() => setCanPasskey(browserSupportsWebAuthn()), []);
  useEffect(() => {
    if (user.role === 'PARTY') window.location.replace('/party');
  }, [user.role]);
  useEffect(() => {
    if (isAdmin) apiSWR('/branches', (r) => setBranches(r.branches)).catch(() => {});
  }, [isAdmin]);

  useEffect(() => {
    if (user.role === 'PARTY') return undefined;
    let live = true;
    const qs = new URLSearchParams({ month, ...(branchId ? { branchId } : {}) });
    apiSWR(`/reports/overview?${qs}`, (d) => live && (setData(d), setError('')))
      .catch((e) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [month, branchId, user.role]);

  if (user.role === 'PARTY') return null;

  const t = data?.totals;
  const prev = data?.previous;
  const pending = data ? Object.entries(data.status).filter(([s]) => !['DELIVERED', 'CANCELLED'].includes(s)).reduce((a, [, n]) => a + n, 0) : 0;
  const scopeName = isAdmin ? (branchId ? branches.find((b) => String(b.id) === branchId)?.name : 'All branches') : user.branch?.name;
  const vsPrev = data ? `vs ${monthLabel(prev.month, true)}` : '';

  return (
    <div className="dash">
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-sub">{scopeName} · {monthLabel(month)}</p>
        </div>
        <div className="page-actions">
          {isAdmin && branches.length > 1 && (
            <select className="toolbar-select" value={branchId} onChange={(e) => setBranchId(e.target.value)} aria-label="Branch">
              <option value="">All branches</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          )}
          <MonthPicker value={month} onChange={setMonth} />
        </div>
      </div>

      {canPasskey && passkeyCount === 0 && (
        <div className="alert info">☝ Log in faster with your fingerprint. <Link href="/account">Set it up in My Account</Link>.</div>
      )}
      {error && <div className="alert error">{error}</div>}
      {!data && !error && <p className="muted">Loading figures…</p>}

      {data && (
        <>
          {/* ---------- Work still to do: opens the list ---------- */}
          {data.pending && (
            <nav className="todo-row" aria-label="Pending work">
              {[['drs', 'DRS pending', 'In godown, DRS not made yet', 'box'], ['pod', 'POD pending', 'Out for delivery, POD not uploaded yet', 'camera'], ['imports', 'Import pending', 'Imported bookings with details missing', 'up'], ['billDeletes', 'Bill delete requests', user.role === 'ADMIN' ? 'Branches asked to delete a bill: approve or reject' : 'Waiting for the admin', 'trash']].filter(([type]) => type in data.pending).map(([type, label, sub, icon]) => (
                <Link key={type} href={type === 'imports' ? '/import-bookings/pending' : type === 'billDeletes' ? '/acb/history?requests=1' : `/pending?type=${type}${branchId ? `&branch=${branchId}` : ''}`} className={`todo${data.pending[type] ? ' is-open' : ''}`}>
                  <span className="todo-icon"><Icon name={icon} size={22} /></span>
                  <span className="todo-text"><b>{label}</b><span>{data.pending[type] ? sub : 'All done'}</span></span>
                  <span className="todo-n">{data.pending[type].toLocaleString('en-IN')}</span>
                  <Icon name="right" size={18} />
                </Link>
              ))}
            </nav>
          )}

          {/* ---------- Profit / loss hero + KPIs ---------- */}
          <section className="hero-row">
            <div className={`hero-card ${t.profit < 0 ? 'is-loss' : t.profit > 0 ? 'is-profit' : ''}`}>
              <div className="hero-top">
                <span>Profit / loss · {monthLabel(month)}</span>
                <ProfitBadge value={t.profit} />
              </div>
              <div className="hero-value">{formatINR(t.profit)}</div>
              <div className="hero-sub">Revenue {formatINR(t.revenue)} − Expenses {formatINR(t.expenses)}</div>
              {prev.revenue || prev.expenses ? (
                <div className="hero-sub">{monthLabel(prev.month)}: {formatINR(prev.profit)} {prev.profit < 0 ? 'loss' : 'profit'}</div>
              ) : null}
            </div>
            <div className="stats">
              <Stat icon="revenue" label="Revenue (before GST)" value={formatINRShort(t.revenue)} sub={`GST collected ${formatINRShort(t.gst)}`} delta={pctChange(t.revenue, prev.revenue)} deltaLabel={vsPrev} />
              <Stat icon="expenses" label="Expenses" value={formatINRShort(t.expenses)} sub={<Link href="/expenses">Add / view expenses</Link>} delta={pctChange(t.expenses, prev.expenses)} deltaLabel={vsPrev} goodWhenUp={false} />
              <Stat icon="history" label="Bookings" value={t.bookings.toLocaleString('en-IN')} sub={`Today: ${data.today.bookings} · ${formatINRShort(data.today.revenue)}`} delta={pctChange(t.bookings, prev.bookings)} deltaLabel={vsPrev} />
              <Stat icon="box" label="Parcels (boxes)" value={t.parcels.toLocaleString('en-IN')} sub={`${pending} booking(s) not delivered yet`} />
              <Stat icon="clients" label="Active clients" value={data.counts.clients} sub={<Link href="/clients">Open client list</Link>} />
              {isAdmin && !branchId && <Stat icon="branches" label="Branches" value={data.counts.branches} sub={<Link href="/revenue">Branch-wise revenue</Link>} />}
            </div>
          </section>

          {/* ---------- Profit & loss chart ---------- */}
          <section className="card chart-card">
            <div className="card-head">
              <h2>Profit &amp; loss</h2>
              <span className="muted small">Revenue is before GST · cancelled bookings not counted</span>
            </div>
            <ProfitChart daily={data.daily} monthly={data.monthly} month={month} />
          </section>

          <div className="two-col">
            {isAdmin && !branchId ? (
              <section className="card">
                <div className="card-head">
                  <h2>Revenue by branch</h2>
                  <Link href={`/revenue?month=${month}`} className="small">Details →</Link>
                </div>
                <BarList
                  rows={data.branches.map((b) => ({
                    key: b.id,
                    label: b.name,
                    sub: `${b.bookings} bookings · ${b.profit < 0 ? 'loss' : 'profit'} ${formatINRShort(Math.abs(b.profit))}`,
                    value: b.revenue,
                    href: `/revenue?month=${month}`,
                  }))}
                  format={formatINRShort}
                />
                <div className="total-line">
                  <span>All branches together</span>
                  <b>{formatINR(t.revenue)}</b>
                </div>
              </section>
            ) : (
              <section className="card">
                <div className="card-head"><h2>Expenses by category</h2><Link href="/expenses" className="small">Details →</Link></div>
                <BarList rows={data.expenseCategories.map((c) => ({ key: c.category, label: c.category, value: c.amount }))} format={formatINRShort} color="var(--series-2)" empty="No expenses entered this month." />
              </section>
            )}
            <section className="card">
              <div className="card-head"><h2>Where the money comes from</h2></div>
              <SegmentedBar
                format={formatINRShort}
                parts={[
                  { key: 'cash', label: 'Cash (paid)', value: t.cash, color: 'var(--series-1)' },
                  { key: 'topay', label: 'To Pay', value: t.toPay, color: 'var(--series-2)' },
                  { key: 'account', label: 'Account clients', value: t.account, color: 'var(--series-3)' },
                ]}
              />
              <h3 className="mini-title">Top clients this month</h3>
              <BarList
                rows={data.topClients.map((c) => ({ key: c.id, label: c.name, sub: `${c.parcels} parcels · ${c.branch}`, value: c.billed, href: `/clients/${c.id}?month=${month}` }))}
                format={formatINRShort}
                color="var(--series-3)"
                empty="No account bookings this month."
              />
            </section>
          </div>

          {/* ---------- Clients ---------- */}
          <section className="card">
            <div className="card-head">
              <h2>Clients · {monthLabel(month)}</h2>
              <Link href={`/clients?month=${month}`} className="small">All clients →</Link>
            </div>
            <ClientsBrowser month={month} compact />
          </section>

          {/* ---------- Recent bookings ---------- */}
          <section className="card">
            <div className="card-head">
              <h2>Latest bookings</h2>
              <Link href="/bookings" className="small">Booking history →</Link>
            </div>
            {data.recent.length === 0 ? (
              <div className="empty-state">
                <Icon name="box" size={28} />
                <p>No bookings yet.</p>
                <Link href="/cash-booking" className="primary-btn auto">+ New cash booking</Link>
              </div>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead><tr><th>Docket</th><th>Date</th><th>Type</th><th>Client / sender</th><th>To</th><th className="num">Boxes</th><th className="num">Amount</th><th>Status</th></tr></thead>
                  <tbody>
                    {data.recent.map((b) => (
                      <tr key={b.id}>
                        <td><a href={`/bookings/${b.id}/print`} target="_blank" rel="noreferrer" className="row-link">{b.docketNumber}</a> <span className="code-pill">{b.branch?.code}</span></td>
                        <td>{formatDate(b.bookingDate)}</td>
                        <td><TypeChip type={b.bookingType} toPay={b.toPay} /></td>
                        <td>{b.party ? <Link href={`/clients/${b.party.id}`}>{b.party.name}</Link> : b.senderName}</td>
                        <td>{b.destCity}, {b.destState}</td>
                        <td className="num">{b.totalBoxes}</td>
                        <td className="num">{formatINR(b.totalCharge)}</td>
                        <td><StatusChip status={b.currentStatus} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="quick-links">
            <Link href="/cash-booking" className="quick"><Icon name="cash" /> Cash Booking</Link>
            <Link href="/account-booking" className="quick"><Icon name="account" /> Account Booking</Link>
            <Link href="/expenses" className="quick"><Icon name="expenses" /> Add Expense</Link>
            <Link href="/clients?add=1" className="quick"><Icon name="clients" /> Add Client</Link>
          </div>
        </>
      )}
    </div>
  );
}
