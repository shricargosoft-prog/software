'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { RoleGate, useAuth } from '@/components/AuthProvider';
import BillDates from '@/components/BillDates';
import Icon from '@/components/Icon';
import { Stat } from '@/components/ReportBits';
import { apiSWR, currentMonthLocal, downloadFile, formatDate, formatINR, formatNumber, shiftMonth, todayLocal } from '@/lib/api';

const n2 = (v) => Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// heading, value, right-aligned number?, key of the total
const AMOUNTS = [['Taxable value', 'taxable'], ['CGST', 'cgst'], ['SGST', 'sgst'], ['IGST', 'igst'], ['Total value', 'total']].map(([head, k]) => [head, (r) => n2(r[k]), true, k]);
const RATE = ['Rate', (r) => `${formatNumber(r.rate)}%`, true];
const PLACE = ['Place of supply', (r) => r.place];
const COUNT = ['Dockets', (r) => r.dockets, true, 'dockets'];
const DOC = [['Bill / docket no.', (r) => <span className="nowrap">{r.number}</span>], ['Date', (r) => <span className="nowrap">{formatDate(r.date)}</span>]];
const PARTS = [
  ['b2b', 'B2B', 'Clients with a GST number, one line per client bill', [['GSTIN', (r) => r.gstin], ['Client', (r) => <>{r.name}{r.check && <div className="field-error">Check GST type</div>}</>], ...DOC, PLACE, RATE, COUNT, ...AMOUNTS]],
  ['b2cLarge', 'B2C Large', 'No GST number, other state, above ₹ 1,00,000', [['Customer', (r) => r.name], ...DOC, PLACE, RATE, COUNT, ...AMOUNTS]],
  ['b2cOthers', 'B2C Others', 'Cash bookings and clients without a GST number, by state', [PLACE, RATE, COUNT, ...AMOUNTS]],
  ['sac', 'SAC Summary', 'All of the above by service code', [['SAC code', (r) => r.sac], RATE, COUNT, ...AMOUNTS]],
  ['cdn', 'Credit Notes (CDNR / CDNUR)', 'Credit notes given in these dates (damaged / lost parcels), with the GST they take back. Not taken off the parts above.', [['Type', (r) => r.kind], ['GSTIN', (r) => r.gstin || '—'], ['Client', (r) => r.name], ['Note no.', (r) => <span className="nowrap">{r.number}</span>], ['Date', (r) => <span className="nowrap">{formatDate(r.date)}</span>], ['Docket', (r) => r.docket || '—'], PLACE, RATE, ...AMOUNTS]],
];

function Part({ title, note, columns, part }) {
  return (
    <section className="card">
      <h2>{title}</h2>
      <p className="muted small">{note}</p>
      {!part.rows.length ? <p className="muted">Nothing in these dates.</p> : (
        <div className="table-scroll">
          <table className="data-table gstr1-table">
            <thead><tr>{columns.map(([head, , right]) => <th key={head} className={right ? 'num' : undefined}>{head}</th>)}</tr></thead>
            <tbody>{part.rows.map((r) => <tr key={r.key}>{columns.map(([head, get, right]) => <td key={head} className={right ? 'num' : undefined}>{get(r)}</td>)}</tr>)}</tbody>
            <tfoot><tr>{columns.map(([head, get, right, k], i) => <td key={head} className={right ? 'num' : undefined}>{k ? get(part.totals) : i === 0 ? 'Total' : ''}</td>)}</tr></tfoot>
          </table>
        </div>
      )}
    </section>
  );
}

function Register() {
  const { user } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const from = params.get('from') || `${currentMonthLocal()}-01`;
  const to = params.get('to') || todayLocal();
  const query = new URLSearchParams({ from, to }).toString();
  const [result, setResult] = useState(null); // { query, data } or { query, error }
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  useEffect(() => {
    let live = true;
    setExportError('');
    apiSWR(`/gstr1?${query}`, (data) => live && setResult({ query, data })).catch((e) => live && setResult({ query, error: e.message }));
    return () => { live = false; };
  }, [query]);
  const { data, error } = result?.query === query ? result : {};

  const show = (f, t) => router.push(`/gstr1?${new URLSearchParams({ from: f, to: t })}`);
  function lastMonth() {
    const month = shiftMonth(currentMonthLocal(), -1);
    const [y, m] = month.split('-').map(Number);
    show(`${month}-01`, `${month}-${new Date(Date.UTC(y, m, 0)).getUTCDate()}`);
  }

  async function excel() {
    setExporting(true);
    setExportError('');
    try {
      await downloadFile(`/api/gstr1/excel?${query}`, 'GSTR1-Register.xlsx');
    } catch (e) {
      setExportError(e.message);
    } finally {
      setExporting(false);
    }
  }

  const t = data?.totals;
  const has = t?.dockets > 0 || data?.cdn?.rows?.length > 0;
  const wrong = data ? new Set(data.b2b.rows.filter((r) => r.check).map((r) => r.name)).size : 0;
  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">GSTR-1 Return Register</h1>
          <p className="page-sub">{user.role === 'ADMIN' ? 'Every branch' : user.branch?.name} · {formatDate(from)} to {formatDate(to)}{t && ` · ${t.dockets} docket${t.dockets === 1 ? '' : 's'}`}</p>
        </div>
        <button type="button" className="secondary-btn tool-btn" onClick={excel} disabled={exporting || !has}>
          <Icon name="download" size={16} /> {exporting ? 'Preparing…' : 'Excel'}
        </button>
      </div>
      <div className="gstr1-dates">
        <BillDates key={query} from={from} to={to} button="Show register" onSubmit={show} />
        <button type="button" className="secondary-btn tool-btn" onClick={lastMonth}>Last month</button>
      </div>
      {(error || exportError) && <div className="alert error">{error || exportError}</div>}
      {!data && !error && <p className="muted">Loading…</p>}
      {t && !has && <div className="card empty-state"><Icon name="report" size={28} /><p>No bookings in these dates. Choose other dates.</p></div>}
      {has && (
        <>
          <div className="stats stats-5 gstr1-stats">
            <Stat label="Taxable value" value={formatINR(t.taxable)} />
            <Stat label="CGST" value={formatINR(t.cgst)} />
            <Stat label="SGST" value={formatINR(t.sgst)} />
            <Stat label="IGST" value={formatINR(t.igst)} />
            <Stat label="Total value" value={formatINR(t.total)} />
          </div>
          {wrong > 0 && (
            <div className="alert warn">
              {wrong} client{wrong === 1 ? ' has' : 's have'} a GST type that does not match the state of the GST number (same state = CGST + SGST, other state = IGST). Check with your CA and tick the right type in <Link href="/clients">Clients</Link>.
            </div>
          )}
          {data.noGstClients.length > 0 && (
            <div className="alert warn">No GST number, so counted in B2C: {data.noGstClients.slice(0, 5).join(', ')}{data.noGstClients.length > 5 && ` and ${data.noGstClients.length - 5} more`}. Add it in <Link href="/clients">Clients</Link> if they have one.</div>
          )}
          {PARTS.map(([key, title, note, columns]) => <Part key={key} title={title} note={note} columns={columns} part={data[key]} />)}
        </>
      )}
    </>
  );
}

export default function Page() {
  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <Suspense fallback={<p className="muted">Loading…</p>}><Register /></Suspense>
    </RoleGate>
  );
}
