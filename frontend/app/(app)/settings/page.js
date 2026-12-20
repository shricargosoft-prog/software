'use client';

import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { api, formatDateTime, formatINR, formatKg } from '@/lib/api';
import { calculateBooking } from '@/lib/calc';

const FIELDS = ['freightRate', 'fuelPercent', 'gstRate', 'volumetricDivisor', 'volumetricMultiplier', 'weightRoundStep', 'eddSameStateDays', 'eddOtherStateDays'];

const toForm = (s) => Object.fromEntries(FIELDS.map((k) => [k, String(s[k] ?? '')]));

// Settings being edited, in the shape calc.js expects
function draftSettings(form, branchState) {
  return {
    branchState,
    gstRate: Number(form.gstRate) || 0,
    fuelPercent: Number(form.fuelPercent) || 0,
    volumetricDivisor: Number(form.volumetricDivisor) || 1,
    volumetricMultiplier: Number(form.volumetricMultiplier) || 0,
    weightRoundStep: Number(form.weightRoundStep) || 0,
    freightRate: form.freightRate === '' ? null : Number(form.freightRate),
  };
}

function ExampleLine({ title, r }) {
  if (r.ratePerKg === null) return <li>{title}: <span className="field-error">set the freight rate first</span></li>;
  return (
    <li>
      {title}: chargeable {formatKg(r.chargeableWeight)} × {formatINR(r.ratePerKg)} = freight <b>{formatINR(r.freightCharge)}</b>, fuel{' '}
      {formatINR(r.fuelCharge)}, docket ₹50, {r.gstType === 'IGST' ? `IGST ${formatINR(r.igstAmount)}` : `CGST+SGST ${formatINR(r.gstAmount)}`} → Grand Total{' '}
      <b>{formatINR(r.grandTotal)}</b>
    </li>
  );
}

// Same sample shipments, calculated with the settings being edited
function Preview({ form, branchState }) {
  const s = draftSettings(form, branchState);
  const otherState = s.branchState === 'Maharashtra' ? 'Rajasthan' : 'Maharashtra';
  const cupboard = { actualWeight: 30, docketCharge: 50, dimensions: [{ length: 120, width: 60, height: 180, quantity: 1 }] };
  const parcel = { actualWeight: 12.37, docketCharge: 50 };

  return (
    <section className="card preview">
      <h2>Example with these settings</h2>
      <ul>
        <ExampleLine title={`Parcel 12.37 kg → ${s.branchState}`} r={calculateBooking({ ...parcel, destState: s.branchState }, s)} />
        <ExampleLine title={`Cupboard 30 kg, 120×60×180 cm → ${s.branchState}`} r={calculateBooking({ ...cupboard, destState: s.branchState }, s)} />
        <ExampleLine title={`Cupboard → ${otherState}`} r={calculateBooking({ ...cupboard, destState: otherState }, s)} />
      </ul>
    </section>
  );
}

export default function SettingsPage() {
  const { user, bookingBranch } = useAuth();
  const [saved, setSaved] = useState(null);
  const [form, setForm] = useState(null);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const isAdmin = user.role === 'ADMIN';

  function applySaved(r) {
    setSaved(r.settings);
    setForm(toForm(r.settings));
    setUpdatedAt(r.updatedAt);
  }

  useEffect(() => {
    if (!isAdmin) return;
    api('/settings/admin').then(applySaved).catch((err) => setMsg({ type: 'error', text: err.message }));
  }, [isAdmin]);

  const changedFields = useMemo(
    () => (form && saved ? FIELDS.filter((k) => String(form[k]) !== String(saved[k] ?? '')) : []),
    [form, saved],
  );
  const changeCount = changedFields.length;

  if (!isAdmin) return <div className="alert error">Only admins can change settings.</div>;
  if (!form) return msg ? <div className={`alert ${msg.type}`}>{msg.text}</div> : <p className="muted">Loading…</p>;

  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setErrors(({ [k]: _removed, ...rest }) => rest);
    setMsg(null);
  };

  async function save(e) {
    e?.preventDefault();
    if (!changeCount || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const body = Object.fromEntries(changedFields.map((k) => [k, form[k]]));
      applySaved(await api('/settings', { method: 'PUT', body: JSON.stringify(body) }));
      setErrors({});
      setMsg({ type: 'success', text: 'Settings saved. New bookings will use them from now on.' });
    } catch (err) {
      setErrors(err.fields || {});
      setMsg({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  const err = (k) => (errors[k] ? <span className="field-error">{errors[k]}</span> : null);
  const cls = (k) => [errors[k] ? 'invalid' : '', changedFields.includes(k) ? 'changed' : ''].join(' ').trim() || undefined;
  const half = (Number(form.gstRate) || 0) / 2;

  return (
    <div className="narrow-page">
      <h1 className="page-title">Settings</h1>
      <p className="muted">
        Changes apply to <b>new bookings only</b>. Old bookings keep the amounts they were saved with.
        {updatedAt && <> Last changed: {formatDateTime(updatedAt)}.</>}
      </p>

      <form
        onSubmit={save}
        noValidate
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) save(e);
        }}
      >
        <section className="card">
          <h2>Freight &amp; Fuel</h2>
          {saved.freightRate === null && <div className="alert warn">Freight rate is not set yet — bookings cannot be saved until you set it.</div>}
          <div className="grid">
            <label className="field">
              <span>Freight rate (₹ per kg)</span>
              <input type="number" min="0" step="any" placeholder="e.g. 20" autoFocus={saved.freightRate === null} className={cls('freightRate')} value={form.freightRate} onChange={set('freightRate')} />
              {err('freightRate')}
              <span className="field-help">Same rate for every destination. Freight = chargeable weight × this rate.</span>
            </label>
            <label className="field">
              <span>Fuel charge (% of freight)</span>
              <input type="number" min="0" max="100" step="any" className={cls('fuelPercent')} value={form.fuelPercent} onChange={set('fuelPercent')} />
              {err('fuelPercent')}
              <span className="field-help">Freight ₹1,000 → fuel {formatINR((1000 * (Number(form.fuelPercent) || 0)) / 100)}</span>
            </label>
          </div>
        </section>

        <section className="card">
          <h2>GST</h2>
          <p className="muted small">
            Destination in the same state as the booking branch → CGST + SGST. Other states → IGST.
            Each branch&apos;s state is set on the <a href="/branches">Branches</a> page.
          </p>
          <div className="grid">
            <label className="field">
              <span>GST rate (%)</span>
              <input type="number" min="0" max="100" step="any" className={cls('gstRate')} value={form.gstRate} onChange={set('gstRate')} />
              {err('gstRate')}
              <span className="field-help">Same state: CGST {half}% + SGST {half}% · Other state: IGST {Number(form.gstRate) || 0}%</span>
            </label>
          </div>
        </section>

        <section className="card">
          <h2>Weight</h2>
          <p className="formula">
            Volumetric weight per box = L × W × H (cm) ÷ <b>{form.volumetricDivisor || '?'}</b> × <b>{form.volumetricMultiplier || '?'}</b>
          </p>
          <div className="grid">
            <label className="field">
              <span>Volumetric divisor</span>
              <input type="number" min="1" step="1" className={cls('volumetricDivisor')} value={form.volumetricDivisor} onChange={set('volumetricDivisor')} />
              {err('volumetricDivisor')}
            </label>
            <label className="field">
              <span>Volumetric multiplier</span>
              <input type="number" min="0" step="any" className={cls('volumetricMultiplier')} value={form.volumetricMultiplier} onChange={set('volumetricMultiplier')} />
              {err('volumetricMultiplier')}
            </label>
            <label className="field">
              <span>Round chargeable weight up to (kg)</span>
              <input type="number" min="0" step="any" className={cls('weightRoundStep')} value={form.weightRoundStep} onChange={set('weightRoundStep')} />
              {err('weightRoundStep')}
              <span className="field-help">0.5 = next half kg · 1 = next full kg · 0 = no rounding</span>
            </label>
          </div>
        </section>

        <section className="card">
          <h2>Expected delivery date (EDD)</h2>
          <div className="grid">
            <label className="field">
              <span>Same state (days)</span>
              <input type="number" min="0" max="90" step="1" className={cls('eddSameStateDays')} value={form.eddSameStateDays} onChange={set('eddSameStateDays')} />
              {err('eddSameStateDays')}
            </label>
            <label className="field">
              <span>Other states (days)</span>
              <input type="number" min="0" max="90" step="1" className={cls('eddOtherStateDays')} value={form.eddOtherStateDays} onChange={set('eddOtherStateDays')} />
              {err('eddOtherStateDays')}
            </label>
          </div>
          <span className="field-help">EDD in the MIS report = booking date + these days.</span>
        </section>

        <Preview form={form} branchState={bookingBranch?.state || 'Maharashtra'} />

        {msg && <div className={`alert ${msg.type}`} role="status">{msg.text}</div>}
        <div className="actions sticky-actions">
          <button type="submit" className="primary-btn auto" disabled={busy || !changeCount}>
            {busy ? 'Saving…' : changeCount ? `Save ${changeCount} change(s)` : 'No changes'}
          </button>
          {changeCount > 0 && (
            <button
              type="button"
              className="secondary-btn"
              onClick={() => {
                setForm(toForm(saved));
                setErrors({});
                setMsg(null);
              }}
            >
              Undo changes
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
