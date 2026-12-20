'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import Icon from './Icon';
import { StatusChip, TypeChip } from './ReportBits';
import { apiSWR, formatDate, formatINR } from '@/lib/api';

const PAGE_SIZE = 20;

// Booking history beside the booking form: one search box (docket number or party name), date filter, newest date first.
// "Party" = an account client or a walk-in (cash) sender. savedId changes after each save: reload.
export default function BookingPanel({ savedId }) {
  const [text, setText] = useState('');
  const [party, setParty] = useState(null); // a party name was clicked: { partyId } or { sender }, exactly that party
  const [showFilter, setShowFilter] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  // Any change of the filter starts again at page 1
  function search(value, exactParty = null) {
    setText(value);
    setParty(exactParty);
    setPage(1);
  }
  const changeDate = (set) => (e) => {
    set(e.target.value);
    setPage(1);
  };
  const find = text.trim();
  const badDates = Boolean(from && to && from > to);

  useEffect(() => {
    if (badDates) return undefined;
    let live = true;
    const qs = new URLSearchParams({ month: 'all', pageSize: PAGE_SIZE, page });
    if (party?.partyId) qs.set('partyId', party.partyId);
    else if (party?.sender) qs.set('sender', party.sender);
    else if (find) qs.set('find', find);
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    const t = setTimeout(() => {
      apiSWR(`/bookings?${qs}`, (d) => live && (setData(d), setError('')))
        .catch((e) => live && setError(e.message));
    }, find && !party ? 250 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [find, party, from, to, badDates, page, savedId]);

  function clearAll() {
    search('');
    setFrom('');
    setTo('');
  }

  // The list comes newest date first: one heading per date
  const days = [];
  for (const b of data?.bookings || []) {
    const day = b.bookingDate.slice(0, 10);
    if (days.at(-1)?.day !== day) days.push({ day, rows: [] });
    days.at(-1).rows.push(b);
  }

  return (
    // It sits inside the booking form: Enter here must not move through the form or save it
    <section
      className="card bpanel"
      aria-label="Booking history"
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return;
        e.stopPropagation();
        if (e.target.tagName === 'INPUT') e.preventDefault();
      }}
    >
      <div className="bpanel-head">
        <h2>Booking History</h2>
        <Link href="/bookings">Open full page</Link>
      </div>

      <div className="bpanel-tools">
        <label className="search-box">
          <Icon name="search" size={16} />
          <input type="search" placeholder="Docket no. or party name" aria-label="Search by docket number or party name" autoComplete="off" value={text} onChange={(e) => search(e.target.value)} />
        </label>
        <button type="button" className={`secondary-btn tool-btn${from || to ? ' on' : ''}`} aria-expanded={showFilter} onClick={() => setShowFilter((s) => !s)}>
          <Icon name="filter" size={16} /> Filter
        </button>
      </div>

      {showFilter && (
        <div className="bpanel-filter">
          <div className="bpanel-dates">
            <label className="field"><span>From date</span><input type="date" value={from} onChange={changeDate(setFrom)} /></label>
            <label className="field"><span>To date</span><input type="date" value={to} onChange={changeDate(setTo)} /></label>
          </div>
          {badDates && <span className="field-error">From date is after To date</span>}
        </div>
      )}

      {(find || from || to) && (
        <div className="bpanel-now">
          <span>
            {find ? <b>{find}</b> : 'Selected dates'}
            {!badDates && data && <> · {data.count} booking{data.count === 1 ? '' : 's'} · {formatINR(data.totals.grandTotal)}</>}
          </span>
          <button type="button" className="link-like" onClick={clearAll}>Clear</button>
        </div>
      )}

      {error && <div className="alert error">{error}</div>}
      {!data && !error && <p className="muted small">Loading…</p>}
      {!badDates && data && data.count === 0 && <p className="muted small">{find || from || to ? 'No bookings match.' : 'No bookings yet.'}</p>}

      {!badDates && days.map(({ day, rows }) => (
        <div key={day} className="bpanel-day">
          <h3>{formatDate(day)}</h3>
          <ul>
            {rows.map((b) => {
              const name = b.party?.name || b.senderName;
              return (
                <li key={b.id} className={b.currentStatus === 'CANCELLED' ? 'cancelled' : undefined}>
                  <div className="bpanel-row">
                    <a href={`/bookings/${b.id}/print`} target="_blank" rel="noreferrer" className="row-link">{b.docketNumber}</a>
                    <b>{formatINR(b.grandTotal)}</b>
                  </div>
                  <div className="bpanel-row">
                    <button type="button" className="link-like" title={`Show all bookings of ${name}`} onClick={() => search(name, b.party ? { partyId: b.party.id } : { sender: name.trim() })}>{name}</button>
                    <TypeChip type={b.bookingType} toPay={b.toPay} />
                  </div>
                  <div className="bpanel-row cell-sub">
                    <span>To {b.receiverName}, {b.destCity}</span>
                    <StatusChip status={b.currentStatus} />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}

      {!badDates && data && data.pages > 1 && (
        <div className="pager">
          <button type="button" className="secondary-btn tool-btn" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>← Newer</button>
          <span className="muted small">{data.page} / {data.pages}</span>
          <button type="button" className="secondary-btn tool-btn" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>Older →</button>
        </div>
      )}
    </section>
  );
}
