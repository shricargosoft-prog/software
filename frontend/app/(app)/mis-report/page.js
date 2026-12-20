'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { RoleGate, useAuth } from '@/components/AuthProvider';
import Icon from '@/components/Icon';
import { StatusChip } from '@/components/ReportBits';
import { apiSWR, formatDate, formatNumber } from '@/lib/api';
import { misOptions } from '@/lib/parties';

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
      apiSWR(`/mis?${filter}&page=${page}`, (d) => live && (setData(d), setError(''))).catch((e) => live && setError(e.message));
    }, find ? 250 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [filter, find, badDates, page]);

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
      const res = await fetch(`/api/mis/excel?${filter}${name}`);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Could not make the Excel file. Please try again.');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await res.blob());
      a.download = /filename="?([^";]+)/.exec(res.headers.get('content-disposition') || '')?.[1] || 'MIS-Report.xlsx';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (e) {
      setError(e.message);
    } finally {
      setExporting(false);
    }
  }

  const mailQs = new URLSearchParams(qs);
  mailQs.delete('find');

  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <div className="page-header">
        <div>
          <h1 className="page-title">MIS Report</h1>
          <p className="page-sub">{isAdmin ? 'Every branch' : user.branch?.name}{data && !badDates && ` · ${data.count} docket${data.count === 1 ? '' : 's'}`}</p>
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
      </div>

      {showFilter && (
        <div className="mis-dates">
          <label className="field"><span>From date</span><input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} /></label>
          <label className="field"><span>To date</span><input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} /></label>
          {(from || to) && <button type="button" className="link-like" onClick={() => { setFrom(''); setTo(''); setPage(1); }}>Clear dates</button>}
          {badDates && <span className="field-error">From date is after To date</span>}
        </div>
      )}

      {error && <div className="alert error">{error}</div>}
      {!badDates && (
        <section className="card">
          {!data && !error && <p className="muted">Loading…</p>}
          {data && !data.count && (
            <div className="empty-state"><Icon name="report" size={28} /><p>{filter ? 'No bookings match.' : 'No bookings yet.'}</p></div>
          )}
          {data && data.count > 0 && (
            <>
              <div className="table-scroll">
                <table className="data-table mis-table">
                  <thead>
                    <tr>
                      <th className="num">Sr. No.</th><th>Docket No.</th><th>Booking Date</th><th>Sender Party Name</th><th>From</th><th>Receiver Party Name</th><th>To</th><th>Invoice No.</th>
                      <th className="num">Boxes</th><th className="num">Weight (kg)</th><th><abbr title="Expected delivery date">EDD</abbr></th><th><abbr title="Actual delivery date">ADD</abbr></th><th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((r) => (
                      <tr key={r.id} className={r.status === 'CANCELLED' ? 'inactive' : undefined}>
                        <td className="num">{r.serial}</td>
                        <td><a href={`/bookings/${r.id}/print`} target="_blank" rel="noreferrer" className="row-link">{r.docketNumber}</a></td>
                        <td className="nowrap">{formatDate(r.bookingDate)}</td>
                        <td><button type="button" className="link-like" title={`Show only ${r.sender}`} onClick={() => search(r.sender, { name: r.sender, ...(r.partyId ? { partyId: r.partyId } : { sender: r.sender.trim() }) })}>{r.sender}</button></td>
                        <td>{r.from}</td>
                        <td>{r.receiver}</td>
                        <td>{r.to}</td>
                        <td>{r.invoiceNumber || '—'}</td>
                        <td className="num">{r.boxes}</td>
                        <td className="num">{formatNumber(r.weight)}</td>
                        <td className="nowrap">{formatDate(r.edd)}</td>
                        <td className="nowrap">{formatDate(r.add)}</td>
                        <td><StatusChip status={r.status} />{r.hasPod && <> <a href={`/api/operations/pod/${r.id}`} target="_blank" rel="noreferrer">POD</a></>}</td>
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
