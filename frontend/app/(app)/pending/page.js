'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { RoleGate, useAuth } from '@/components/AuthProvider';
import Icon from '@/components/Icon';
import { StatusChip } from '@/components/ReportBits';
import { apiSWR, formatDate, formatINR } from '@/lib/api';

const TYPES = {
  drs: { label: 'DRS pending', sub: 'Parcels in the godown. Their DRS is not made yet.', since: 'In godown', href: '/drs', action: 'Make DRS', none: 'No DRS is pending.' },
  pod: { label: 'POD pending', sub: 'Parcels out for delivery or with a crossing transport. Their POD is not uploaded yet.', since: 'Out for', href: '/pod', action: 'Upload POD', none: 'No POD is pending.' },
};

const dayNo = (d) => Math.floor((new Date(d).getTime() + 5.5 * 3_600_000) / 86_400_000); // day in India
function Waiting({ since }) {
  const days = dayNo(Date.now()) - dayNo(since);
  return <span className={days >= 3 ? 'late' : undefined}>{days < 1 ? 'Today' : `${days} day${days === 1 ? '' : 's'}`}</span>;
}

// Opened from the two numbers on the dashboard
function Pending() {
  const { user } = useAuth();
  const isAdmin = user.role === 'ADMIN';
  const router = useRouter();
  const params = useSearchParams();
  const type = params.get('type') === 'pod' ? 'pod' : 'drs';
  const branch = isAdmin ? params.get('branch') || '' : '';
  const t = TYPES[type];
  const [branches, setBranches] = useState([]);
  const [loaded, setLoaded] = useState(null); // { key, counts, dockets }
  const [error, setError] = useState('');
  const [q, setQ] = useState('');

  useEffect(() => {
    if (isAdmin) apiSWR('/branches', (r) => setBranches(r.branches)).catch(() => {});
  }, [isAdmin]);

  const key = `type=${type}${branch ? `&branchId=${branch}` : ''}`;
  useEffect(() => {
    let live = true;
    setError('');
    apiSWR(`/operations/pending?${key}`, (d) => live && setLoaded({ key, ...d })).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [key]);

  const data = loaded?.key === key ? loaded : null; // never the POD list under the DRS title
  const open = (next) => router.replace(`/pending?${new URLSearchParams({ type, ...(branch ? { branch } : {}), ...next })}`, { scroll: false });
  const find = q.trim().toLowerCase();
  const list = (data?.dockets || []).filter((d) => [d.docketNumber, d.receiverName, d.destCity, d.destState, d.drs, d.personName].some((v) => v?.toLowerCase().includes(find)));
  const total = data?.counts[type];

  return (
    <>
      <div className="page-header">
        <div>
          <Link href="/dashboard" className="back-link"><Icon name="left" size={16} /> Dashboard</Link>
          <h1 className="page-title">{t.label}</h1>
          <p className="page-sub">{t.sub}</p>
        </div>
        {isAdmin && branches.length > 1 && (
          <div className="page-actions">
            <select className="toolbar-select" value={branch} onChange={(e) => open({ branch: e.target.value })} aria-label="Branch">
              <option value="">All branches</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
        )}
      </div>

      <div className="tabs">
        {Object.entries(TYPES).map(([k, v]) => (
          <button key={k} type="button" className={k === type ? 'on' : undefined} aria-pressed={k === type} onClick={() => open({ type: k })}>
            {v.label}{loaded && <span className="tab-count">{loaded.counts[k]}</span>}
          </button>
        ))}
      </div>

      {error && <div className="alert error">{error}</div>}
      <section className="card">
        <div className="filters">
          <label className="search-box grow">
            <Icon name="search" size={16} />
            <input type="search" placeholder="Docket, receiver, city or delivery person" aria-label="Search" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
        </div>
        {!data && !error && <p className="muted">Loading…</p>}
        {data && !list.length && <div className="empty-state"><Icon name="box" size={28} /><p>{find ? 'No docket matches this search.' : t.none}</p></div>}
        {list.length > 0 && (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Docket</th><th>Booked on</th><th>{t.since}</th><th>Receiver</th><th>To</th><th className="num">Boxes</th>
                  {type === 'pod' && <><th>DRS / Crossing</th><th>Delivery person / transport</th></>}
                  <th className="num">To Pay (collect)</th>{isAdmin && !branch && <th>Branch</th>}<th>Status</th><th />
                </tr>
              </thead>
              <tbody>
                {list.map((d) => (
                  <tr key={d.id}>
                    <td><b>{d.docketNumber}</b></td><td>{formatDate(d.bookingDate)}</td><td><Waiting since={d.since} /></td>
                    <td>{d.receiverName}</td><td>{d.destCity}, {d.destState}</td><td className="num">{d.boxes}</td>
                    {type === 'pod' && <><td>{d.drs || '—'}</td><td>{d.personName || '—'}</td></>}
                    <td className="num">{d.collect ? formatINR(d.collect) : '—'}</td>{isAdmin && !branch && <td>{d.at.name}</td>}
                    <td><StatusChip status={d.status} /></td>
                    <td><Link className="secondary-btn tool-btn" aria-label={`${t.action}: docket ${d.docketNumber}`} href={`${t.href}?${new URLSearchParams({ ...(isAdmin ? { branch: d.at.id } : {}), docket: d.docketNumber })}`}>{t.action}</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && total > data.dockets.length && <p className="muted small">The oldest {data.dockets.length} of {total} are shown. Choose a branch to see fewer.</p>}
      </section>
    </>
  );
}

export default function PendingPage() {
  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <Suspense fallback={<p className="muted">Loading…</p>}>
        <Pending />
      </Suspense>
    </RoleGate>
  );
}
