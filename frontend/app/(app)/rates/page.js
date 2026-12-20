'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { RoleGate, useAuth } from '@/components/AuthProvider';
import Combobox from '@/components/Combobox';
import Icon from '@/components/Icon';
import { api, apiSWR, formatINR, formatNumber } from '@/lib/api';
import { INDIA_LOCATIONS, STATES } from '@/lib/india-locations';
import { partyLabels } from '@/lib/parties';

// One search box for every destination: "Pune, Maharashtra" or "Maharashtra (whole state)"
const WHOLE = ' (whole state)';
const OTHER = 'All other destinations';
const PLACES = new Map([
  ...Object.entries(INDIA_LOCATIONS).flatMap(([state, cities]) => cities.map((city) => [`${city}, ${state}`, { state, city }])).sort(([a], [b]) => a.localeCompare(b)),
  ...STATES.map((state) => [`${state}${WHOLE}`, { state, city: '' }]),
  [OTHER, { state: '', city: '' }],
]);
const PLACE_NAMES = [...PLACES.keys()];
const placeName = (r) => (r.city ? `${r.city}, ${r.state}` : r.state ? `${r.state}${WHOLE}` : OTHER);

// A city that is not in the list can be typed as "City, State"
function readPlace(text) {
  if (PLACES.has(text)) return PLACES.get(text);
  const cut = text.lastIndexOf(',');
  const state = cut > 0 && STATES.find((s) => s.toLowerCase() === text.slice(cut + 1).trim().toLowerCase());
  const city = text.slice(0, cut).trim();
  return state && city ? { state, city } : null;
}

function ClientList({ clients, isAdmin }) {
  const [q, setQ] = useState('');
  const find = q.trim().toLowerCase();
  const list = clients.filter((c) => c.name.toLowerCase().includes(find));
  return (
    <>
      <div className="filters">
        <label className="search-box grow">
          <Icon name="search" size={16} />
          <input type="search" placeholder="Client name" aria-label="Search clients" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      </div>
      <section className="card">
        {!list.length && <div className="empty-state"><Icon name="clients" size={28} /><p>{find ? 'No client matches this name.' : 'No clients yet.'}</p></div>}
        {list.length > 0 && (
          <table className="data-table rates-clients">
            <thead><tr><th>Client</th><th>Rates</th><th /></tr></thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id}>
                  <td><b>{c.name}</b><div className="cell-sub">{c.branch.name}{!c.isActive && ' · inactive'}</div></td>
                  <td>
                    {c.rates.length ? c.rates.slice(0, 3).map((r) => <span key={r.id} className="rate-chip">{r.city || r.state || 'Others'} <b>{formatINR(r.rate)}</b></span>) : <span className="muted">No rate yet</span>}
                    {c.rates.length > 3 && <span className="muted small">+{c.rates.length - 3} more</span>}
                    {(fuelText(c.charges) || docketText(c.charges)) && <div className="cell-sub">{[fuelText(c.charges) && `Fuel ${fuelText(c.charges)}`, docketText(c.charges) && `Docket ${docketText(c.charges)}`].filter(Boolean).join(' · ')}</div>}
                  </td>
                  <td className="num"><Link href={`/rates?party=${c.id}`} className="secondary-btn tool-btn" aria-label={`Rates of ${c.name}`}>{isAdmin ? 'Set rates' : 'See rates'}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

const fuelText = (c) => (c.fuelAmount !== null ? `${formatINR(c.fuelAmount)} per docket` : c.fuelPercent !== null ? `${formatNumber(c.fuelPercent)}% of freight` : null);
const docketText = (c) => (c.docketCharge !== null ? `${formatINR(c.docketCharge)} per docket` : null);

// Fuel and docket charge of the client: one value for every destination
function FixedCharges({ client, isAdmin, generalFuel, onCharges }) {
  const saved = client.charges;
  const start = () => ({ fuel: String(saved.fuelAmount ?? saved.fuelPercent ?? ''), fuelType: saved.fuelAmount !== null ? 'AMOUNT' : 'PERCENT', docketCharge: String(saved.docketCharge ?? '') });
  const [form, setForm] = useState(start);
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => { setForm({ ...form, [k]: e.target.value }); setErrors({}); setMsg(null); };

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMsg(null);
    try {
      const { charges } = await api(`/rates/${client.id}/charges`, { method: 'PUT', body: JSON.stringify(form) });
      onCharges(client.id, charges);
      setMsg({ type: 'success', text: 'Saved. Used for every destination of this client.' });
    } catch (err) {
      setErrors(err.fields || {});
      setMsg({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  const number = { type: 'number', min: '0', step: '0.01', inputMode: 'decimal', onWheel: (e) => e.currentTarget.blur() };
  return (
    <section className="card fixed-charges">
      <h2>Fixed charges</h2>
      <p className="muted small">The same for every destination.</p>
      {!isAdmin && (
        <dl className="profile">
          <dt>Fuel charge</dt><dd>{fuelText(saved) || `${formatNumber(generalFuel)}% of freight (general)`}</dd>
          <dt>Docket charge</dt><dd>{docketText(saved) || 'typed on the booking'}</dd>
        </dl>
      )}
      {isAdmin && (
        <form className="rate-add" onSubmit={save} noValidate>
          <div className="field">
            <label htmlFor="fix-fuel">Fuel charge</label>
            <div className="fuel-box">
              <input id="fix-fuel" {...number} placeholder={form.fuelType === 'PERCENT' ? String(generalFuel) : 'e.g. 50'} aria-invalid={Boolean(errors.fuel)} value={form.fuel} onChange={set('fuel')} />
              <select aria-label="Fuel charge in" value={form.fuelType} onChange={set('fuelType')}>
                <option value="PERCENT">% of freight</option>
                <option value="AMOUNT">₹ per docket</option>
              </select>
            </div>
          </div>
          <label className="field rate-field">
            <span>Docket charge (₹)</span>
            <input {...number} placeholder="e.g. 50" aria-invalid={Boolean(errors.docketCharge)} value={form.docketCharge} onChange={set('docketCharge')} />
          </label>
          <button type="submit" className="primary-btn auto" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </form>
      )}
      {isAdmin && <p className="muted small rate-note">Empty fuel = {formatNumber(generalFuel)}% from Settings. Empty docket charge = typed on each booking.</p>}
      {msg && <div className={`alert ${msg.type}`} role="status">{msg.text}</div>}
    </section>
  );
}

function RateRow({ rate: r, isAdmin, onSave, onRemove }) {
  const [value, setValue] = useState(null); // set while editing
  async function submit(e) {
    e.preventDefault();
    if (Number(value) === r.rate || (await onSave({ ...r, rate: value }))) setValue(null);
  }
  return (
    <tr>
      <td><b>{r.city || (r.state ? `All of ${r.state}` : OTHER)}</b>{r.city && <div className="cell-sub">{r.state}</div>}</td>
      <td className="num">
        {value === null ? <b>{formatINR(r.rate)}</b> : (
          <form id={`rate-${r.id}`} onSubmit={submit}>
            <input type="number" min="0.01" step="0.01" inputMode="decimal" required autoFocus aria-label={`Rate for ${placeName(r)}`} value={value} onFocus={(e) => e.target.select()} onWheel={(e) => e.currentTarget.blur()} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setValue(null)} />
          </form>
        )}
      </td>
      {isAdmin && (
        <td className="num rate-actions">
          {value === null ? (
            <>
              <button type="button" className="link-like" aria-label={`Change rate for ${placeName(r)}`} onClick={() => setValue(String(r.rate))}>Change</button>
              <button type="button" className="link-like danger" aria-label={`Remove rate for ${placeName(r)}`} onClick={() => onRemove(r)}>Remove</button>
            </>
          ) : (
            <>
              <button type="submit" form={`rate-${r.id}`} className="link-like">Save</button>
              <button type="button" className="link-like" onClick={() => setValue(null)}>Cancel</button>
            </>
          )}
        </td>
      )}
    </tr>
  );
}

function ClientRates({ client, clients, isAdmin, generalRate, generalFuel, onRates, onCharges }) {
  const [place, setPlace] = useState('');
  const [rate, setRate] = useState('');
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [copyFrom, setCopyFrom] = useState('');
  const placeRef = useRef(null);
  const rateRef = useRef(null);
  const others = useMemo(() => partyLabels(clients.filter((c) => c.id !== client.id && c.rates.length), true), [clients, client.id]);

  // Every change answers with the client's new list. Returns true when it worked.
  async function send(path, options, done) {
    setBusy(true);
    setMsg(null);
    setErrors({});
    try {
      const r = await api(`/rates/${client.id}${path}`, options);
      onRates(client.id, r.rates);
      setMsg({ type: 'success', text: done(r) });
      return true;
    } catch (err) {
      setErrors(err.fields || {});
      setMsg({ type: 'error', text: err.message });
      return false;
    } finally {
      setBusy(false);
    }
  }
  const save = ({ state, city, rate: value }) => send('', { method: 'PUT', body: JSON.stringify({ state, city, rate: value }) }, () => `${placeName({ state, city })}: ${formatINR(value)} per kg saved.`);

  async function add(e) {
    e.preventDefault();
    const to = readPlace(place);
    if (!to) {
      setErrors({ destination: place ? 'Write it as City, State (for example: Vapi, Gujarat)' : 'Select a destination' });
      placeRef.current?.focus();
      return;
    }
    if (!(Number(rate) > 0)) {
      setErrors({ rate: 'Enter the rate in ₹ per kg, more than 0' });
      rateRef.current?.focus();
      return;
    }
    if (await save({ ...to, rate })) {
      setPlace('');
      setRate('');
      placeRef.current?.focus(); // ready for the next destination
    }
  }

  const remove = (r) => window.confirm(`Remove the rate for ${placeName(r)}?`) && send(`/${r.id}`, { method: 'DELETE' }, () => `${placeName(r)}: rate removed.`);
  const copy = () => send('/copy', { method: 'POST', body: JSON.stringify({ from: others.find((o) => o.label === copyFrom)?.id }) }, (r) => {
    setCopyFrom('');
    return r.copied ? `${r.copied} rate${r.copied === 1 ? '' : 's'} copied. You can change them below.` : 'Nothing to copy: this client already has a rate for all those destinations.';
  });

  const old = readPlace(place);
  const known = old && client.rates.find((r) => r.state === old.state && r.city.toLowerCase() === old.city.toLowerCase());
  const hasOther = client.rates.some((r) => !r.state);
  return (
    <>
      <div className="rates-top">
      {isAdmin && (
        <section className="card">
          <h2>Add a destination</h2>
          <form className="rate-add" onSubmit={add} noValidate>
            <div className="field">
              <label htmlFor="rate-place">Destination</label>
              <Combobox id="rate-place" ref={placeRef} autoFocus options={PLACE_NAMES} value={place} allowCustom invalid={Boolean(errors.destination)} placeholder="Type city or state, e.g. Pune" onChange={(v) => { setPlace(v); setErrors({}); }} onCommit={() => setTimeout(() => rateRef.current?.focus(), 0)} />
            </div>
            <label className="field rate-field">
              <span>Rate (₹ per kg)</span>
              <input ref={rateRef} type="number" min="0.01" step="0.01" inputMode="decimal" aria-invalid={Boolean(errors.rate)} placeholder="e.g. 12" value={rate} onWheel={(e) => e.currentTarget.blur()} onChange={(e) => { setRate(e.target.value); setErrors({}); }} />
            </label>
            <button type="submit" className="primary-btn auto" disabled={busy}>{known ? 'Change rate' : '+ Add'}</button>
          </form>
          {(errors.destination || errors.rate) && <span className="field-error">{errors.destination || errors.rate}</span>}
          {known && <p className="muted small">Now {formatINR(known.rate)} per kg. Saving changes it.</p>}
          {others.length > 0 && (
            <details className="rate-copy">
              <summary>Copy rates from another client</summary>
              <div className="rate-add">
                <div className="field">
                  <label htmlFor="rate-copy">Client</label>
                  <Combobox id="rate-copy" options={others.map((o) => o.label)} value={copyFrom} placeholder="Type to search client" onChange={setCopyFrom} />
                </div>
                <button type="button" className="secondary-btn tool-btn" disabled={busy || !copyFrom} onClick={copy}>Copy rates</button>
              </div>
              <p className="muted small">Only destinations that {client.name} does not have yet are added.</p>
            </details>
          )}
        </section>
      )}
      <FixedCharges client={client} isAdmin={isAdmin} generalFuel={generalFuel} onCharges={onCharges} />
      </div>
      {msg && <div className={`alert ${msg.type}`} role="status">{msg.text}</div>}
      <section className="card">
        <h2>Rates of {client.name}</h2>
        {client.rates.length > 0 && (
          <table className="data-table rates-table">
            <thead><tr><th>Destination</th><th className="num">Rate per kg</th>{isAdmin && <th />}</tr></thead>
            <tbody>
              {[...client.rates.filter((r) => r.state), ...client.rates.filter((r) => !r.state)].map((r) => <RateRow key={r.id} rate={r} isAdmin={isAdmin} onSave={save} onRemove={remove} />)}
            </tbody>
          </table>
        )}
        {!client.rates.length && <p className="muted">No rate yet.</p>}
        <p className="muted small rate-note">
          Account Booking takes the city rate first, then the whole-state rate, then &quot;{OTHER}&quot;.
          {!hasOther && (generalRate === null ? ' For a destination without any rate, Account Booking asks the rate once and adds it here.' : ` For a destination without any rate, Account Booking asks the rate once and adds it here; left empty, the general rate (${formatINR(generalRate)}) is used.`)}
          {' '}A changed rate is for new bookings; saved bookings keep their rate.
        </p>
      </section>
    </>
  );
}

function RatesPage() {
  const { user } = useAuth();
  const router = useRouter();
  const isAdmin = user.role === 'ADMIN';
  const wanted = Number(useSearchParams().get('party'));
  const [data, setData] = useState(null); // { clients, generalRate, generalFuel }
  const [error, setError] = useState('');

  useEffect(() => {
    apiSWR('/rates', setData).catch((e) => setError(e.message));
  }, []);

  const client = data?.clients.find((c) => c.id === wanted);
  const change = (id, part) => setData((d) => ({ ...d, clients: d.clients.map((c) => (c.id === id ? { ...c, ...part } : c)) }));
  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">{client ? client.name : 'Rates'}</h1>
          <p className="page-sub">{client ? `Rates · ${client.branch.name}` : 'Each client has its own rate for each destination. Account Booking uses it automatically.'}</p>
        </div>
        {wanted > 0 && <button type="button" className="secondary-btn tool-btn" onClick={() => router.push('/rates')}><Icon name="left" size={16} /> All clients</button>}
      </div>
      {error && <div className="alert error">{error}</div>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data && !wanted && <ClientList clients={data.clients} isAdmin={isAdmin} />}
      {data && wanted > 0 && !client && <div className="alert error">Client not found</div>}
      {client && <ClientRates key={client.id} client={client} clients={data.clients} isAdmin={isAdmin} generalRate={data.generalRate} generalFuel={data.generalFuel} onRates={(id, rates) => change(id, { rates })} onCharges={(id, charges) => change(id, { charges })} />}
    </>
  );
}

export default function Page() {
  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <Suspense fallback={<p className="muted">Loading…</p>}><RatesPage /></Suspense>
    </RoleGate>
  );
}
