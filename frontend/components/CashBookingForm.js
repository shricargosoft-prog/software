'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import BookingPanel from './BookingPanel';
import Combobox from './Combobox';
import { useAuth } from './AuthProvider';
import { partyLabels } from '@/lib/parties';
import { STATES, citiesOf } from '@/lib/india-locations';
import { DEFAULT_SETTINGS, boxVolumetricWeight, applyClientTerms, calculateBooking, isFilledDimension, round2, toNum } from '@/lib/calc';
import { api, formatINR, formatKg, todayLocal } from '@/lib/api';

let keySeq = 0;
const emptyDim = () => ({ key: ++keySeq, length: '', width: '', height: '', quantity: '1' });

const emptyInvoice = () => ({ key: `inv-${++keySeq}`, number: '', amount: '' });
// Row 0 keeps the old ids (f-invoiceNumber / f-invoiceAmount)
const invoiceId = (part, i) => `f-invoice${part === 'number' ? 'Number' : 'Amount'}${i ? `-${i}` : ''}`;
export const MAX_INVOICES = 20;

const emptyForm = (keep = {}) => ({
  partyId: keep.partyId || '',
  partyLabel: keep.partyLabel || '',
  handlingCharge: '',
  odaCharge: '',
  docketNumber: '',
  bookingDate: todayLocal(),
  destState: '',
  destCity: '',
  senderName: keep.senderName || '',
  receiverName: '',
  invoices: [emptyInvoice()], // "+ Add" gives one more Invoice Bill Number + Invoice Amount
  totalBoxes: '',
  actualWeight: '',
  dimensions: [emptyDim()],
  customRate: null, // null = automatic, otherwise what was typed (account booking: only for a destination without a client rate)
  customFuel: null,
  docketCharge: '',
  ewayBills: [],
  ewayInput: '',
  toPay: false,
});

// Field order, used to focus the first field with an error
const FIELD_ORDER = ['partyId', 'docketNumber', 'bookingDate', 'destState', 'destCity', 'senderName', 'receiverName', 'invoiceAmount', ...Array.from({ length: 20 }, (_, i) => `invoices.${i}`), 'totalBoxes', 'actualWeight', 'customRate', 'customFuel', 'docketCharge'];

function validate(f, isAccount) {
  const e = {};
  if (isAccount && !f.partyId) e.partyId = 'Select a client';
  if (!f.docketNumber.trim()) e.docketNumber = 'Docket number is required';
  if (!f.bookingDate) e.bookingDate = 'Date is required';
  if (!f.destState) e.destState = 'Select a state';
  if (!f.destCity.trim()) e.destCity = 'Select a city';
  if (!f.senderName.trim()) e.senderName = 'Sender name is required';
  if (!f.receiverName.trim()) e.receiverName = 'Receiver name is required';
  if (f.totalBoxes === '') e.totalBoxes = 'Total boxes is required';
  else if (!Number.isInteger(Number(f.totalBoxes)) || Number(f.totalBoxes) < 1) e.totalBoxes = 'Enter a whole number, 1 or more';
  if (f.actualWeight === '') e.actualWeight = 'Actual weight is required';
  else if (!(toNum(f.actualWeight) > 0)) e.actualWeight = 'Must be more than 0';
  for (const k of ['customRate', 'customFuel']) {
    if (f[k] && !(Number(f[k]) >= 0 && Number(f[k]) <= 100_000)) e[k] = 'Must be between 0 and 1,00,000';
  }
  f.invoices.forEach((inv, i) => {
    if (inv.amount !== '' && !(Number(inv.amount) >= 0)) e[`invoices.${i}`] = 'Must be 0 or more';
  });
  for (const k of ['docketCharge', 'handlingCharge', 'odaCharge']) {
    if (f[k] !== '' && !(Number(f[k]) >= 0)) e[k] = 'Must be 0 or more';
  }
  f.dimensions.forEach((d, i) => {
    const vals = [d.length, d.width, d.height];
    if (vals.every((v) => v === '')) return;
    if (!isFilledDimension(d)) e[`dimensions.${i}`] = `Row ${i + 1}: enter length, width and height`;
    else if (d.quantity !== '' && (!Number.isInteger(Number(d.quantity)) || Number(d.quantity) < 1)) e[`dimensions.${i}`] = `Row ${i + 1}: quantity must be 1 or more`;
  });
  return e;
}

// E-way bill number = 12 digits. A scanned QR may contain more text,
// so we take the first 12-digit number in it.
function extractEwayBill(raw) {
  const text = String(raw || '').trim();
  const compact = text.replace(/\s+/g, '');
  if (/^\d{12}$/.test(compact)) return compact;
  const m = text.match(/(?<!\d)\d{12}(?!\d)/);
  return m ? m[0] : null;
}

function fieldElementId(key) {
  const m = key.match(/^dimensions\.(\d+)/);
  if (key === 'ewayBills') return 'f-ewayInput';
  const inv = key.match(/^invoices\.(\d+)/);
  if (inv) return invoiceId('amount', Number(inv[1]));
  if (key === 'invoiceAmount') return invoiceId('amount', 0);
  return m ? `f-dim-${m[1]}-length` : `f-${key}`;
}

// Stops the mouse wheel from changing number fields by accident
const noWheel = (e) => e.currentTarget.blur();

// mode "cash" = walk-in Cash Booking, "account" = Account Booking for a client (billed monthly)
export default function CashBookingForm({ mode = 'cash' }) {
  const isAccount = mode === 'account';
  const { user, bookingBranch } = useAuth();
  const [form, setForm] = useState(emptyForm);
  const [parties, setParties] = useState([]);
  const [terms, setTerms] = useState({}); // account booking: client id -> { rates, charges } (Rates page)
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [settingsError, setSettingsError] = useState('');
  const [errors, setErrors] = useState({});
  const [docketCheck, setDocketCheck] = useState({ value: '', status: 'idle' });
  const [message, setMessage] = useState(null);
  const [lastSaved, setLastSaved] = useState(null);
  const [rateSaved, setRateSaved] = useState(''); // note after the first booking to a new destination
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const formRef = useRef(null);
  const docketRef = useRef(null);
  const partyRef = useRef(null);
  const stateRef = useRef(null);
  const cityRef = useRef(null);
  const saveRef = useRef(null);
  const ewayAddedAt = useRef(0); // when Enter last added an e-way bill

  // Account booking: load clients; ?party=ID preselects one
  useEffect(() => {
    if (!isAccount) return;
    api('/parties?active=1')
      .then((r) => {
        const list = partyLabels(r.parties, user.role === 'ADMIN');
        setParties(list);
        const wanted = Number(new URLSearchParams(window.location.search).get('party'));
        const pre = list.find((p) => p.id === wanted);
        if (pre) {
          setForm((f) => ({ ...f, partyId: pre.id, partyLabel: pre.label, senderName: f.senderName || pre.name }));
          setTimeout(() => docketRef.current?.focus(), 0);
        }
      })
      .catch((err) => setMessage({ type: 'error', text: `Could not load clients (${err.message})` }));
  }, [isAccount, user.role]);

  const loadTerms = () =>
    api('/rates')
      .then((r) => setTerms(Object.fromEntries(r.clients.map((c) => [c.id, c]))))
      .catch((err) => setMessage({ type: 'error', text: `Could not load the client rates (${err.message})` }));

  useEffect(() => {
    (isAccount ? partyRef : docketRef).current?.focus();
    const load = () => {
      if (isAccount) loadTerms();
      api('/settings')
        .then((s) => {
          setSettings(s);
          setSettingsError('');
        })
        .catch((err) => setSettingsError(`Could not load settings (${err.message}). Using default values.`));
    };
    load();
    // Pick up settings and rates changed by the admin when this tab becomes active again
    const onVisible = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  // GST: the type ticked on the client; otherwise the destination is compared with the booking branch's state
  const branchState = bookingBranch?.state || settings.branchState;
  const gstType = (isAccount && parties.find((p) => p.id === form.partyId)?.gstType) || null;
  // Account booking: the client's own rate for this destination and its fixed charges; none = general ones from Settings
  const clientTerms = isAccount ? terms[form.partyId] : undefined;
  const charges = clientTerms?.charges || {};
  const { calc, ownRate } = useMemo(() => {
    const t = isAccount ? applyClientTerms(form, settings, clientTerms) : { input: form, settings, ownRate: null };
    return { calc: calculateBooking(t.input, { ...t.settings, branchState, gstType }), ownRate: t.ownRate };
  }, [isAccount, clientTerms, form, settings, branchState, gstType]);
  const readyForRate = Boolean(form.partyId && form.destState && form.destCity);
  // First booking of this client to this destination: the rate is typed here once and saved for it
  const askRate = Boolean(isAccount && readyForRate && clientTerms && !ownRate);
  const cities = useMemo(() => citiesOf(form.destState), [form.destState]);

  // A typed account rate belongs to one client and destination, so it is forgotten when they change
  const noTypedRate = isAccount ? { customRate: null } : {};

  function update(field, value) {
    setForm((f) => ({ ...f, ...(field === 'destCity' ? noTypedRate : {}), [field]: value }));
    if (errors[field]) setErrors(({ [field]: _removed, ...rest }) => rest);
  }

  function updateDim(index, field, value) {
    setForm((f) => ({ ...f, dimensions: f.dimensions.map((d, i) => (i === index ? { ...d, [field]: value } : d)) }));
    const k = `dimensions.${index}`;
    if (errors[k]) setErrors(({ [k]: _removed, ...rest }) => rest);
  }

  function updateInvoice(index, field, value) {
    setForm((f) => ({ ...f, invoices: f.invoices.map((inv, i) => (i === index ? { ...inv, [field]: value } : inv)) }));
    const k = `invoices.${index}`;
    if (errors[k] || errors.invoiceAmount) setErrors(({ [k]: _a, invoiceAmount: _b, ...rest }) => rest);
  }

  function addInvoice() {
    if (form.invoices.length >= MAX_INVOICES) return;
    const next = form.invoices.length;
    setForm((f) => ({ ...f, invoices: [...f.invoices, emptyInvoice()] }));
    setTimeout(() => document.getElementById(invoiceId('number', next))?.focus(), 0);
  }

  function removeInvoice(index) {
    setForm((f) => ({ ...f, invoices: f.invoices.filter((_, i) => i !== index) }));
    setErrors(({ ...rest }) => Object.fromEntries(Object.entries(rest).filter(([k]) => !k.startsWith('invoices.') && k !== 'invoiceAmount')));
    setTimeout(() => document.getElementById(invoiceId('number', index - 1))?.focus(), 0);
  }

  function addDim() {
    setForm((f) => ({ ...f, dimensions: [...f.dimensions, emptyDim()] }));
    const next = form.dimensions.length;
    setTimeout(() => document.getElementById(`f-dim-${next}-length`)?.focus(), 0);
  }

  function removeDim(index) {
    setForm((f) => ({
      ...f,
      dimensions: f.dimensions.length === 1 ? [emptyDim()] : f.dimensions.filter((_, i) => i !== index),
    }));
    // Row errors are index-based, so clear them after a row is removed
    setErrors(({ ...rest }) => Object.fromEntries(Object.entries(rest).filter(([k]) => !k.startsWith('dimensions.'))));
  }

  // Move focus to the next field (in page order) marked with data-nav
  function focusNext(fromEl) {
    setTimeout(() => {
      const els = Array.from(formRef.current?.querySelectorAll('[data-nav]') || []).filter((el) => !el.disabled);
      const next = els[els.indexOf(fromEl) + 1] || saveRef.current;
      next?.focus();
      if (next?.select && next.type !== 'date') next.select();
    }, 0);
  }

  async function checkDocket(raw) {
    const docket = raw.trim();
    if (!docket) return setDocketCheck({ value: '', status: 'idle' });
    setDocketCheck({ value: docket, status: 'checking' });
    try {
      const r = await api(`/bookings/check-docket?docket=${encodeURIComponent(docket)}`);
      setDocketCheck((cur) => (cur.value === docket ? { value: docket, status: r.exists ? 'exists' : 'ok' } : cur));
    } catch {
      setDocketCheck((cur) => (cur.value === docket ? { value: docket, status: 'error' } : cur));
    }
  }

  // Adds the typed/scanned e-way bill. Returns false if it is not valid.
  function addEwayBill() {
    const raw = form.ewayInput.trim();
    if (!raw) return true;
    const number = extractEwayBill(raw);
    if (!number) {
      setErrors((e) => ({ ...e, ewayBills: 'E-way bill number must be 12 digits' }));
      return false;
    }
    if (form.ewayBills.includes(number)) {
      setErrors((e) => ({ ...e, ewayBills: `E-way bill ${number} is already added` }));
      setForm((f) => ({ ...f, ewayInput: '' }));
      return false;
    }
    setForm((f) => ({ ...f, ewayBills: [...f.ewayBills, number], ewayInput: '' }));
    setErrors(({ ewayBills: _removed, ...rest }) => rest);
    return true;
  }

  function removeEwayBill(number) {
    setForm((f) => ({ ...f, ewayBills: f.ewayBills.filter((n) => n !== number) }));
  }

  function focusFirstError(errs) {
    const keys = Object.keys(errs);
    const first = FIELD_ORDER.find((k) => keys.includes(k)) || keys[0];
    if (first) document.getElementById(fieldElementId(first))?.focus();
  }

  // After a save: ready for the next docket only once the empty form is on the screen,
  // so a second quick Enter never sends or reads the old one again
  useEffect(() => {
    if (!lastSaved) return;
    savingRef.current = false;
    docketRef.current?.focus();
  }, [lastSaved]);

  async function save() {
    if (savingRef.current) return;
    const errs = validate(form, isAccount);
    if (calc.ratePerKg === null && (!isAccount || readyForRate)) {
      setMessage({ type: 'error', text: isAccount ? `This client has no rate for ${form.destCity} yet. Enter the rate (₹ per kg) in Charges.` : 'Enter the rate (₹ per kg) in Charges.' });
      document.getElementById('f-customRate')?.focus();
      return;
    }
    if (askRate && form.customRate && !(Number(form.customRate) >= 0.01)) errs.customRate = 'Enter the rate in ₹ per kg, more than 0';
    // An e-way bill typed but not yet added is included automatically
    let ewayBills = form.ewayBills;
    if (form.ewayInput.trim()) {
      const n = extractEwayBill(form.ewayInput);
      if (!n) errs.ewayBills = 'E-way bill number must be 12 digits (or clear the box)';
      else if (!ewayBills.includes(n)) ewayBills = [...ewayBills, n];
    }
    setErrors(errs);
    if (Object.keys(errs).length) {
      setMessage({ type: 'error', text: 'Please fill the required fields marked in red.' });
      focusFirstError(errs);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const { ewayInput: _input, partyLabel: _label, ...rest } = form;
      const payload = {
        ...rest,
        ewayBills,
        dimensions: form.dimensions.map(({ key: _key, ...d }) => d),
        invoices: form.invoices.map(({ key: _key, ...inv }) => inv).filter((inv) => inv.number.trim() || inv.amount !== ''),
      };
      if (!isAccount) {
        delete payload.partyId;
        delete payload.handlingCharge;
        delete payload.odaCharge;
      } else {
        if (!askRate) delete payload.customRate;
        delete payload.customFuel;
      }
      const { booking } = await api(`/bookings/${mode}`, { method: 'POST', body: JSON.stringify(payload) });
      setLastSaved(booking);
      setRateSaved('');
      if (payload.customRate && isAccount) {
        // From now on this destination has a fixed rate (locked on the form)
        const rate = Number(booking.ratePerKg);
        setTerms((t) => ({ ...t, [form.partyId]: { ...t[form.partyId], rates: [...t[form.partyId].rates, { id: `new-${booking.id}`, state: booking.destState, city: booking.destCity, rate }] } }));
        setRateSaved(`Rate for ${booking.destCity} is now fixed for this client: ${formatINR(rate)} per kg.`);
      }
      // Account booking: keep the same client for the next docket
      setForm(isAccount ? emptyForm({ partyId: form.partyId, partyLabel: form.partyLabel, senderName: form.senderName }) : emptyForm());
      setErrors({});
      setDocketCheck({ value: '', status: 'idle' });
      setMessage(null);
    } catch (err) {
      savingRef.current = false;
      setErrors(err.fields || {});
      setMessage({ type: 'error', text: err.message });
      if (isAccount && err.fields?.customRate) loadTerms();
      if (err.status === 409) {
        setDocketCheck({ value: form.docketNumber.trim(), status: 'exists' });
        docketRef.current?.focus();
        docketRef.current?.select();
      } else {
        focusFirstError(err.fields || {});
      }
    } finally {
      setSaving(false);
    }
  }

  function onFormKeyDown(e) {
    // Ctrl+S / Cmd+S or Ctrl+Enter = Save
    if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S' || e.key === 'Enter')) {
      e.preventDefault();
      save();
      return;
    }
    // Enter = go to next field (instead of submitting the form)
    if (e.key === 'Enter' && !e.defaultPrevented && e.target.tagName === 'INPUT') {
      e.preventDefault();
      focusNext(e.target);
    }
  }

  // Docket: the scanner gun types the code and presses Enter
  function onDocketKeyDown(e) {
    if (e.key !== 'Enter' || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    if (!form.docketNumber.trim()) return;
    checkDocket(form.docketNumber);
    focusNext(e.target);
  }

  const err = (k) => (errors[k] ? <span className="field-error">{errors[k]}</span> : null);
  const cls = (k) => (errors[k] ? 'invalid' : undefined);
  // Cash booking: shows the automatic value until something is typed
  const typedOrAuto = (k, auto) => (
    <input id={`f-${k}`} data-nav type="number" min="0" step="any" inputMode="decimal" onWheel={noWheel} className={cls(k)} value={form[k] ?? auto} placeholder={String(auto)} onChange={(e) => update(k, e.target.value)} />
  );
  const backToAuto = (k) => <button type="button" className="link-like auto-link" onClick={() => update(k, null)}>Back to automatic</button>;
  const docketExists = docketCheck.status === 'exists' && docketCheck.value === form.docketNumber.trim();
  const boxMismatch = calc.dimensionBoxes > 0 && form.totalBoxes !== '' && calc.dimensionBoxes !== Number(form.totalBoxes);

  return (
    <form
      ref={formRef}
      className="booking"
      noValidate
      onKeyDown={onFormKeyDown}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="booking-main">
        {settingsError && <div className="alert warn">{settingsError}</div>}

        {lastSaved && (
          <div className="alert success" role="status">
            Saved docket <b>{lastSaved.docketNumber}</b> — Grand Total {formatINR(lastSaved.grandTotal)}{' '}
            {lastSaved.bookingType === 'ACCOUNT' ? (
              <span className="badge account">ACCOUNT · {lastSaved.party?.name}</span>
            ) : lastSaved.toPay ? (
              <span className="badge topay">TO PAY</span>
            ) : (
              <span className="badge paid">PAID (CASH)</span>
            )}{' '}
            <a href={`/bookings/${lastSaved.id}/print`} target="_blank" rel="noreferrer">Print docket</a>
            {rateSaved && <div>{rateSaved}</div>}
          </div>
        )}
        {message && <div className={`alert ${message.type}`} role="alert">{message.text}</div>}

        {/* ---------- Client (account booking) ---------- */}
        {isAccount && (
          <section className="card client-pick">
            <h2>Client</h2>
            <div className="field">
              <label htmlFor="f-partyId">Party / Client Name *</label>
              <Combobox
                id="f-partyId"
                ref={partyRef}
                data-nav
                options={parties.map((p) => p.label)}
                value={form.partyLabel}
                invalid={!!errors.partyId}
                placeholder={parties.length ? 'Type to search client' : 'No active clients yet'}
                onChange={(label) => {
                  const p = parties.find((x) => x.label === label);
                  setForm((f) => ({
                    ...f,
                    ...noTypedRate,
                    partyId: p?.id || '',
                    partyLabel: label,
                    // Sender = the client, unless something else was typed
                    senderName: !f.senderName || parties.some((x) => x.name === f.senderName) ? p?.name || '' : f.senderName,
                  }));
                  setErrors(({ partyId: _r, ...rest }) => rest);
                }}
                onCommit={() => focusNext(partyRef.current)}
              />
              {err('partyId')}
              {parties.length === 0 && (
                <span className="field-help">
                  Add the client first on the <a href="/clients?add=1">Clients</a> page.
                </span>
              )}
            </div>
          </section>
        )}

        {/* ---------- Shipment ---------- */}
        <section className="card">
          <h2>Shipment</h2>
          <div className="grid">
            <label className="field span-2">
              <span>Docket Number *</span>
              <input
                id="f-docketNumber"
                ref={docketRef}
                data-nav
                className={`docket-input ${docketExists ? 'invalid' : ''} ${cls('docketNumber') || ''}`}
                value={form.docketNumber}
                placeholder="Scan or type docket number"
                autoComplete="off"
                onChange={(e) => {
                  update('docketNumber', e.target.value);
                  setDocketCheck({ value: '', status: 'idle' });
                }}
                onKeyDown={onDocketKeyDown}
                onBlur={(e) => {
                  if (e.target.value.trim() && docketCheck.value !== e.target.value.trim()) checkDocket(e.target.value);
                }}
              />
              {docketExists && <span className="field-error">⚠ This docket number already exists</span>}
              {docketCheck.status === 'error' && <span className="field-hint">Could not check docket number</span>}
              {!docketExists && err('docketNumber')}
            </label>

            <label className="field">
              <span>Date *</span>
              <input id="f-bookingDate" data-nav type="date" className={cls('bookingDate')} value={form.bookingDate} onChange={(e) => update('bookingDate', e.target.value)} />
              {err('bookingDate')}
            </label>
          </div>

          <div className="grid">
            <div className="field">
              <label htmlFor="f-destState">Destination State *</label>
              <Combobox
                id="f-destState"
                ref={stateRef}
                data-nav
                options={STATES}
                value={form.destState}
                invalid={!!errors.destState}
                placeholder="Type to search state"
                onChange={(v) => {
                  setForm((f) => ({ ...f, ...noTypedRate, destState: v, destCity: f.destState === v ? f.destCity : '' }));
                  setErrors(({ destState: _a, destCity: _b, ...rest }) => rest);
                }}
                onCommit={() => focusNext(stateRef.current)}
              />
              {err('destState')}
            </div>

            {form.destState && (
              <div className="field">
                <label htmlFor="f-destCity">City *</label>
                <Combobox
                  id="f-destCity"
                  ref={cityRef}
                  data-nav
                  options={cities}
                  value={form.destCity}
                  allowCustom
                  invalid={!!errors.destCity}
                  placeholder={`Type to search city in ${form.destState}`}
                  onChange={(v) => update('destCity', v)}
                  onCommit={() => focusNext(cityRef.current)}
                />
                {err('destCity')}
              </div>
            )}
          </div>

          <div className="grid">
            <label className="field">
              <span>Sender Name *</span>
              <input id="f-senderName" data-nav className={cls('senderName')} value={form.senderName} onChange={(e) => update('senderName', e.target.value)} />
              {err('senderName')}
            </label>
            <label className="field">
              <span>Receiver Name *</span>
              <input id="f-receiverName" data-nav className={cls('receiverName')} value={form.receiverName} onChange={(e) => update('receiverName', e.target.value)} />
              {err('receiverName')}
            </label>
          </div>
          <div className="invoice-rows">
            {form.invoices.map((inv, i) => {
              const k = `invoices.${i}`;
              const bad = errors[k] || (i === 0 && errors.invoiceAmount);
              const n = form.invoices.length > 1 ? ` ${i + 1}` : '';
              return (
                <div className="invoice-row" key={inv.key}>
                  <label className="field">
                    <span>Invoice Bill Number{n}</span>
                    <input id={invoiceId('number', i)} data-nav value={inv.number} onChange={(e) => updateInvoice(i, 'number', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Invoice Amount{n} (₹)</span>
                    <input id={invoiceId('amount', i)} data-nav type="number" min="0" step="any" inputMode="decimal" onWheel={noWheel} className={bad ? 'invalid' : undefined} value={inv.amount} onChange={(e) => updateInvoice(i, 'amount', e.target.value)} />
                    {bad && <span className="field-error">{errors[k] || errors.invoiceAmount}</span>}
                  </label>
                  {i === 0 ? (
                    <button type="button" className="secondary-btn invoice-add" onClick={addInvoice} disabled={form.invoices.length >= MAX_INVOICES} title="Add one more invoice">+ Add</button>
                  ) : (
                    <button type="button" className="invoice-x" aria-label={`Remove invoice ${i + 1}`} title="Remove this invoice" onClick={() => removeInvoice(i)}>×</button>
                  )}
                </div>
              );
            })}
            {form.invoices.length > 1 && (
              <p className="muted small invoice-total">
                {form.invoices.length} invoices · total {formatINR(form.invoices.reduce((t, inv) => t + (Number(inv.amount) || 0), 0))}
              </p>
            )}
          </div>
        </section>

        {/* ---------- Boxes & Weight ---------- */}
        <section className="card">
          <h2>Boxes &amp; Weight</h2>
          <div className="grid">
            <label className="field">
              <span>Total Boxes *</span>
              <input id="f-totalBoxes" data-nav type="number" min="1" step="1" inputMode="numeric" onWheel={noWheel} className={cls('totalBoxes')} value={form.totalBoxes} onChange={(e) => update('totalBoxes', e.target.value)} />
              {err('totalBoxes')}
            </label>
            <label className="field">
              <span>Actual Weight (kg) *</span>
              <input id="f-actualWeight" data-nav type="number" min="0" step="any" inputMode="decimal" onWheel={noWheel} className={cls('actualWeight')} value={form.actualWeight} onChange={(e) => update('actualWeight', e.target.value)} />
              {err('actualWeight')}
            </label>
          </div>

          <div className="dims">
            <div className="dims-head">
              <span>Box Dimensions (cm)</span>
              <span className="muted">Volumetric wt per box = L × W × H ÷ {settings.volumetricDivisor} × {settings.volumetricMultiplier}</span>
            </div>
            <table className="dims-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Length</th>
                  <th>Width</th>
                  <th>Height</th>
                  <th>Qty</th>
                  <th className="num">Vol. Wt</th>
                  <th aria-label="Remove" />
                </tr>
              </thead>
              <tbody>
                {form.dimensions.map((d, i) => {
                  const rowWt = isFilledDimension(d) ? round2(boxVolumetricWeight(d, settings) * Math.max(1, Math.floor(toNum(d.quantity) || 1))) : null;
                  const rowErr = errors[`dimensions.${i}`];
                  return (
                    <tr key={d.key} className={rowErr ? 'invalid-row' : undefined}>
                      <td>{i + 1}</td>
                      {['length', 'width', 'height', 'quantity'].map((k) => (
                        <td key={k}>
                          <input
                            id={`f-dim-${i}-${k}`}
                            data-nav
                            type="number"
                            min={k === 'quantity' ? '1' : '0'}
                            step={k === 'quantity' ? '1' : 'any'}
                            inputMode={k === 'quantity' ? 'numeric' : 'decimal'}
                            onWheel={noWheel}
                            aria-label={`Row ${i + 1} ${k}`}
                            value={d[k]}
                            onChange={(e) => updateDim(i, k, e.target.value)}
                          />
                        </td>
                      ))}
                      <td className="num">{rowWt === null ? '—' : formatKg(rowWt)}</td>
                      <td>
                        <button type="button" className="icon-btn" title="Remove row" aria-label={`Remove row ${i + 1}`} onClick={() => removeDim(i)}>✕</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {Object.entries(errors).filter(([k]) => k.startsWith('dimensions.')).map(([k, v]) => (
              <div key={k} className="field-error">{v}</div>
            ))}
            {boxMismatch && (
              <div className="field-hint">Note: dimension rows cover {calc.dimensionBoxes} box(es) but Total Boxes is {form.totalBoxes}.</div>
            )}
            <button type="button" className="secondary-btn" onClick={addDim}>+ Add dimension row</button>
          </div>

          <div className="weight-summary">
            <div><span>Actual</span><b>{formatKg(calc.actualWeight)}</b></div>
            <div><span>Volumetric</span><b>{formatKg(calc.volumetricWeight)}</b></div>
            <div className="highlight">
              <span>Chargeable Weight</span>
              <b>{formatKg(calc.chargeableWeight)}</b>
              <small>
                {calc.chargedBy === 'VOLUMETRIC' ? 'by volume' : 'by actual weight'}
                {calc.weightRoundStep > 0 && `, rounded up to next ${calc.weightRoundStep} kg`}
              </small>
            </div>
          </div>
        </section>

        {/* ---------- Charges ---------- */}
        <section className="card">
          <h2>Charges</h2>
          {askRate && (
            <div className="alert warn">
              This client has no rate for {form.destCity} yet. Type it below once: it is saved for this client and fixed from the next booking.
              {settings.freightRate !== null && ` Left empty, the general rate (${formatINR(settings.freightRate)}) is used and nothing is saved.`}
            </div>
          )}
          {!isAccount && calc.ratePerKg === null && (
            <div className="alert warn">
              Type the rate (₹ per kg) below for this booking.
            </div>
          )}
          <div className="charge-calc">
            <div>
              {askRate ? (
                <>
                  <label htmlFor="f-customRate"><span>Rate for {form.destCity} (₹ per kg) ✎</span></label>
                  <input id="f-customRate" data-nav type="number" min="0.01" step="any" inputMode="decimal" onWheel={noWheel} className={cls('customRate')} value={form.customRate ?? ''} placeholder={settings.freightRate === null ? 'e.g. 12' : String(settings.freightRate)} onChange={(e) => update('customRate', e.target.value || null)} />
                  {err('customRate')}
                  <small>only this first time</small>
                </>
              ) : isAccount ? (
                <>
                  <span>Rate{ownRate && readyForRate && ' 🔒'}</span>
                  <b>{!ownRate || !readyForRate ? '—' : `${formatINR(calc.ratePerKg)} / kg`}</b>
                  <small>
                    {!readyForRate ? 'select client and destination'
                      : !ownRate ? 'loading the client rates…'
                        : ownRate.city ? `this client, ${ownRate.city}` : ownRate.state ? `this client, all of ${ownRate.state}` : 'this client, other destinations'}
                  </small>
                </>
              ) : (
                <>
                  <label htmlFor="f-customRate"><span>Rate (₹ per kg) ✎</span></label>
                  {typedOrAuto('customRate', calc.ratePerKg ?? '')}
                  {err('customRate')}
                  {form.customRate !== null ? backToAuto('customRate') : <small>{calc.ratePerKg === null ? 'type the rate for this booking' : 'general rate, you can change it'}</small>}
                </>
              )}
            </div>
            <div className={calc.chargedBy === 'ACTUAL' ? 'used' : undefined}>
              <span>Actual charge</span>
              <b>{formatINR(calc.actualCharge)}</b>
              <small>{formatKg(calc.actualWeight)}</small>
            </div>
            <div className={calc.chargedBy === 'VOLUMETRIC' ? 'used' : undefined}>
              <span>Volumetric charge</span>
              <b>{formatINR(calc.volumetricCharge)}</b>
              <small>{formatKg(calc.volumetricWeight)}</small>
            </div>
          </div>
          <div className="grid">
            <div className="field">
              <span>Freight Charge (₹) 🔒</span>
              <div className="locked-value">{formatINR(calc.freightCharge)}</div>
              <span className="field-help">Higher of actual / volumetric charge</span>
            </div>
            <div className="field">
              {isAccount ? (
                <>
                  <span>Fuel Charge (₹) 🔒</span>
                  <div className="locked-value">{formatINR(calc.fuelCharge)}</div>
                  <span className="field-help">{charges.fuelAmount != null ? 'Fixed for this client' : `${calc.fuelPercent}% of freight${charges.fuelPercent != null ? ', fixed for this client' : ''}`}</span>
                </>
              ) : (
                <>
                  <label htmlFor="f-customFuel">Fuel Charge (₹) ✎</label>
                  {typedOrAuto('customFuel', calc.fuelCharge)}
                  {err('customFuel')}
                  {form.customFuel !== null ? backToAuto('customFuel') : <span className="field-help">{calc.fuelPercent}% of freight, you can change it</span>}
                </>
              )}
            </div>
            {charges.docketCharge != null ? (
              <div className="field">
                <span>Docket Charge (₹) 🔒</span>
                <div className="locked-value">{formatINR(calc.docketCharge)}</div>
                <span className="field-help">Fixed for this client</span>
              </div>
            ) : (
            <label className="field">
              <span>Docket Charge (₹)</span>
              <input id="f-docketCharge" data-nav type="number" min="0" step="any" inputMode="decimal" onWheel={noWheel} className={cls('docketCharge')} value={form.docketCharge} onChange={(e) => update('docketCharge', e.target.value)} />
              {err('docketCharge')}
            </label>
            )}
            {isAccount ? (
              <>
                <label className="field">
                  <span>Handling Charge (₹)</span>
                  <input id="f-handlingCharge" data-nav type="number" min="0" step="any" inputMode="decimal" onWheel={noWheel} className={cls('handlingCharge')} value={form.handlingCharge} onChange={(e) => update('handlingCharge', e.target.value)} />
                  {err('handlingCharge')}
                </label>
                <label className="field">
                  <span>ODA Charge (₹)</span>
                  <input id="f-odaCharge" data-nav type="number" min="0" step="any" inputMode="decimal" onWheel={noWheel} className={cls('odaCharge')} value={form.odaCharge} onChange={(e) => update('odaCharge', e.target.value)} />
                  <span className="field-help">Out of delivery area</span>
                  {err('odaCharge')}
                </label>
              </>
            ) : (
              <label className={`topay-box ${form.toPay ? 'on' : ''}`}>
                <input id="f-toPay" data-nav type="checkbox" checked={form.toPay} onChange={(e) => update('toPay', e.target.checked)} />
                <span>
                  <b>TO PAY</b>
                  <small>{form.toPay ? 'Receiver pays at delivery' : 'Paid in cash at booking'}</small>
                </span>
              </label>
            )}
          </div>
        </section>

        {/* ---------- E-way bills ---------- */}
        <section className="card">
          <h2>E-way Bills {form.ewayBills.length > 0 && <span className="count">{form.ewayBills.length}</span>}</h2>
          <div className="eway-add">
            <input
              id="f-ewayInput"
              data-nav
              inputMode="numeric"
              autoComplete="off"
              placeholder="Scan or type 12-digit e-way bill number, then Enter"
              className={errors.ewayBills ? 'invalid' : undefined}
              value={form.ewayInput}
              onChange={(e) => {
                update('ewayInput', e.target.value);
                if (errors.ewayBills) setErrors(({ ewayBills: _removed, ...rest }) => rest);
              }}
              onKeyDown={(e) => {
                // Enter with a number = add it and stay here for the next scan.
                // Enter on an empty box = last step: an account booking is saved, a cash booking goes to the Save button.
                if (e.key !== 'Enter' || e.ctrlKey || e.metaKey) return;
                if (form.ewayInput.trim()) {
                  e.preventDefault();
                  ewayAddedAt.current = Date.now();
                  addEwayBill();
                } else if (isAccount) {
                  e.preventDefault();
                  // Not a held key, nor the second Enter that some scanners send after a number
                  if (!e.repeat && Date.now() - ewayAddedAt.current > 400) save();
                }
              }}
            />
            <button type="button" className="secondary-btn" onClick={() => { addEwayBill(); document.getElementById('f-ewayInput')?.focus(); }}>
              + Add
            </button>
          </div>
          {err('ewayBills')}
          {form.ewayBills.length > 0 ? (
            <ul className="eway-list">
              {form.ewayBills.map((n, i) => (
                <li key={n}>
                  <span className="muted">{i + 1}.</span> <b>{n.replace(/(\d{4})(\d{4})(\d{4})/, '$1 $2 $3')}</b>
                  <button type="button" className="icon-btn" aria-label={`Remove e-way bill ${n}`} onClick={() => removeEwayBill(n)}>✕</button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">No e-way bill added (optional). You can add as many as needed.</p>
          )}
          {isAccount && <p className="muted small"><b>Enter</b> on the empty box saves the booking.</p>}
        </section>
      </div>

      {/* ---------- Totals (live) ---------- */}
      <aside className="booking-side">
        <section className="card totals">
          <h2>Totals</h2>
          {isAccount ? (
            <div className="stamp account">ACCOUNT · MONTHLY BILL</div>
          ) : form.toPay ? (
            <div className="stamp topay">TO PAY</div>
          ) : (
            <div className="stamp paid">PAID (CASH)</div>
          )}
          {isAccount && form.partyLabel && <p className="totals-client">{form.partyLabel}</p>}
          <dl>
            <dt>Chargeable Weight</dt><dd>{formatKg(calc.chargeableWeight)}</dd>
            <dt>Freight{calc.ratePerKg !== null && ` (${formatINR(calc.ratePerKg)}/kg)`}</dt><dd>{formatINR(calc.freightCharge)}</dd>
            <dt>Fuel{calc.fuelPercent > 0 && ` (${calc.fuelPercent}%)`}</dt><dd>{formatINR(calc.fuelCharge)}</dd>
            <dt>Docket</dt><dd>{formatINR(calc.docketCharge)}</dd>
            {isAccount && (
              <>
                <dt>Handling</dt><dd>{formatINR(calc.handlingCharge)}</dd>
                <dt>ODA</dt><dd>{formatINR(calc.odaCharge)}</dd>
              </>
            )}
            <dt className="strong">Total Charge</dt><dd className="strong">{formatINR(calc.totalCharge)}</dd>
            {calc.gstType === 'CGST_SGST' && (
              <>
                <dt>CGST {calc.gstRate / 2}%</dt><dd>{formatINR(calc.cgstAmount)}</dd>
                <dt>SGST {calc.gstRate / 2}%</dt><dd>{formatINR(calc.sgstAmount)}</dd>
              </>
            )}
            {calc.gstType === 'IGST' && (
              <>
                <dt>IGST {calc.gstRate}%</dt><dd>{formatINR(calc.igstAmount)}</dd>
              </>
            )}
            {!calc.gstType && (
              <>
                <dt>GST</dt><dd className="muted">Select state</dd>
              </>
            )}
            <dt className="grand">Grand Total</dt><dd className="grand">{formatINR(calc.grandTotal)}</dd>
          </dl>
          <button ref={saveRef} type="submit" className="primary-btn" disabled={saving}>
            {saving ? 'Saving…' : isAccount ? 'Save Account Booking' : 'Save Booking'}
          </button>
          <p className="muted small">
            Enter = next field · Ctrl+S = save
            <br />
            Branch: {bookingBranch ? `${bookingBranch.name} (${bookingBranch.state})` : '—'} · GST {settings.gstRate}%
            {form.ewayBills.length > 0 && <><br />E-way bills: {form.ewayBills.length}</>}
          </p>
        </section>
        {isAccount && <BookingPanel savedId={lastSaved?.id} />}
      </aside>
    </form>
  );
}
