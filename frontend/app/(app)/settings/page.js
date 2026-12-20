'use client';

import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { api, formatDateTime, formatKg } from '@/lib/api';
import { calculateBooking } from '@/lib/calc';

const FIELDS = ['volumetricDivisor', 'volumetricMultiplier', 'weightRoundStep', 'eddSameStateDays', 'eddOtherStateDays'];

const toForm = (s) => Object.fromEntries(FIELDS.map((k) => [k, String(s[k] ?? '')]));

// The same sample parcels, with the weight settings being edited
function Preview({ form }) {
  const settings = {
    volumetricDivisor: Number(form.volumetricDivisor) || 1,
    volumetricMultiplier: Number(form.volumetricMultiplier) || 0,
    weightRoundStep: Number(form.weightRoundStep) || 0,
  };
  const parcel = calculateBooking({ actualWeight: 12.37 }, settings);
  const cupboard = calculateBooking({ actualWeight: 30, dimensions: [{ length: 120, width: 60, height: 180, quantity: 1 }] }, settings);
  return (
    <section className="card preview">
      <h2>Example with these weights</h2>
      <ul>
        <li>Parcel 12.37 kg: chargeable <b>{formatKg(parcel.chargeableWeight)}</b></li>
        <li>Cupboard 30 kg, 120×60×180 cm: volumetric {formatKg(cupboard.volumetricWeight)}, chargeable <b>{formatKg(cupboard.chargeableWeight)}</b></li>
      </ul>
    </section>
  );
}

export default function SettingsPage() {
  const { user } = useAuth();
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
      setMsg({ type: 'success', text: 'Settings saved.' });
    } catch (err) {
      setErrors(err.fields || {});
      setMsg({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  const err = (k) => (errors[k] ? <span className="field-error">{errors[k]}</span> : null);
  const cls = (k) => [errors[k] ? 'invalid' : '', changedFields.includes(k) ? 'changed' : ''].join(' ').trim() || undefined;

  return (
    <div className="narrow-page">
      <h1 className="page-title">Settings</h1>
      <p className="muted">
        Weight changes apply to <b>new bookings only</b>. EDD days apply to <b>every booking</b> in the MIS report at once.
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

        <Preview form={form} />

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
          <span className="field-help">EDD in the MIS report = booking date + these days, for old and new bookings.</span>
        </section>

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
