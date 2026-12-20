'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthProvider';
import Combobox from './Combobox';
import Icon from './Icon';
import { StatusChip, TypeChip } from './ReportBits';
import { apiSWR, formatDate, formatINR } from '@/lib/api';
import { partyLabels } from '@/lib/parties';

const PAGE_SIZE = 20;

// Booking history beside the booking form: docket search, party + date filter, newest date first.
// "Party" = an account client or a walk-in (cash) sender. savedId changes after each save: reload.
export default function BookingPanel({ savedId }) {
  const { user } = useAuth();
  const [docket, setDocket] = useState('');
  const [showFilter, setShowFilter] = useState(false);
  const [party, setParty] = useState(null); // { label, partyId } or { label, sender }
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [clients, setClients] = useState([]);
  const [senders, setSenders] = useState([]);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    apiSWR('/parties', (r) => live && setClients(r.parties)).catch(() => {});
    apiSWR('/bookings/senders', (r) => live && setSenders(r.senders)).catch(() => {});
    return () => {
      live = false;
    };
  }, [savedId]);

  const options = useMemo(
    () => [
      ...partyLabels(clients, user.role === 'ADMIN').map((c) => ({ label: c.label, partyId: c.id })),
      ...senders.map((s) => ({ label: `${s} · cash`, sender: s })),
    ],
    [clients, senders, user.role],
  );
  const labels = useMemo(() => options.map((o) => o.label), [options]);

  // Any change of the filter starts again at page 1
  const change = (set) => (value) => {
    set(value);
    setPage(1);
  };
  const pickParty = change(setParty);
  const badDates = Boolean(from && to && from > to);
  const filters = (party ? 1 : 0) + (from || to ? 1 : 0);

  useEffect(() => {
    if (badDates) return undefined;
    let live = true;
    const qs = new URLSearchParams({ month: 'all', pageSize: PAGE_SIZE, page });
    if (docket.trim()) qs.set('docket', docket.trim());
    if (party?.partyId) qs.set('partyId', party.partyId);
    if (party?.sender) qs.set('sender', party.sender);
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    const t = setTimeout(() => {
      apiSWR(`/bookings?${qs}`, (d) => live && (setData(d), setError('')))
        .catch((e) => live && setError(e.message));
    }, docket ? 250 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [docket, party, from, to, badDates, page, savedId]);

  function clearAll() {
    setDocket('');
    setParty(null);
    setFrom('');
    setTo('');
    setPage(1);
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
          <input type="search" placeholder="Docket number" aria-label="Search by docket number" autoComplete="off" value={docket} onChange={(e) => change(setDocket)(e.target.value)} />
        </label>
        <button type="button" className={`secondary-btn tool-btn${filters ? ' on' : ''}`} aria-expanded={showFilter} onClick={() => setShowFilter((s) => !s)}>
          <Icon name="filter" size={16} /> Filter{filters ? ` (${filters})` : ''}
        </button>
      </div>

      {showFilter && (
        <div className="bpanel-filter">
          <div className="field">
            <label htmlFor="bp-party">Party name</label>
            <Combobox
              id="bp-party"
              options={labels}
              value={party?.label || ''}
              placeholder="Type to search party"
              onChange={(label) => pickParty(options.find((o) => o.label === label) || null)}
            />
          </div>
          <div className="bpanel-dates">
            <label className="field"><span>From date</span><input type="date" value={from} onChange={(e) => change(setFrom)(e.target.value)} /></label>
            <label className="field"><span>To date</span><input type="date" value={to} onChange={(e) => change(setTo)(e.target.value)} /></label>
          </div>
          {badDates && <span className="field-error">From date is after To date</span>}
        </div>
      )}

      {(party || from || to || docket.trim()) && (
        <div className="bpanel-now">
          <span>
            {party ? <b>{party.label}</b> : 'Filtered'}
            {!badDates && data && <> · {data.count} booking{data.count === 1 ? '' : 's'} · {formatINR(data.totals.grandTotal)}</>}
          </span>
          <button type="button" className="link-like" onClick={clearAll}>Clear</button>
        </div>
      )}

      {error && <div className="alert error">{error}</div>}
      {!data && !error && <p className="muted small">Loading…</p>}
      {!badDates && data && data.count === 0 && <p className="muted small">{filters || docket.trim() ? 'No bookings match.' : 'No bookings yet.'}</p>}

      {!badDates && days.map(({ day, rows }) => (
        <div key={day} className="bpanel-day">
          <h3>{formatDate(day)}</h3>
          <ul>
            {rows.map((b) => {
              const name = b.party?.name || b.senderName;
              const option = b.party
                ? options.find((o) => o.partyId === b.party.id) || { label: name, partyId: b.party.id }
                : options.find((o) => o.sender?.toLowerCase() === name.trim().toLowerCase()) || { label: `${name} · cash`, sender: name };
              return (
                <li key={b.id} className={b.currentStatus === 'CANCELLED' ? 'cancelled' : undefined}>
                  <div className="bpanel-row">
                    <a href={`/bookings/${b.id}/print`} target="_blank" rel="noreferrer" className="row-link">{b.docketNumber}</a>
                    <b>{formatINR(b.grandTotal)}</b>
                  </div>
                  <div className="bpanel-row">
                    <button type="button" className="link-like" title={`Show all bookings of ${name}`} onClick={() => pickParty(option)}>{name}</button>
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
