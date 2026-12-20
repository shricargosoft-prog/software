'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { stampPicture } from '@/lib/photo';

// My Account (admin only): our stamp + signature. On a bill it is added with the checkbox next to Done.
export default function StampImage() {
  const [stamp, setStamp] = useState(undefined); // undefined = loading, null = not added yet
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/settings/stamp').then((r) => setStamp(r.stamp)).catch((err) => setMsg({ type: 'error', text: err.message }));
  }, []);

  async function run(work, text) {
    setBusy(true);
    setMsg(null);
    try {
      setStamp(await work());
      setMsg({ type: 'success', text });
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  function choose(e) {
    const file = e.target.files[0];
    e.target.value = ''; // the same file can be chosen again
    if (!file) return;
    run(async () => {
      const image = await stampPicture(file);
      await api('/settings/stamp', { method: 'PUT', body: JSON.stringify({ image }) });
      return image;
    }, 'Saved. Tick "Add stamp & signature" next to Done when you make a bill.');
  }

  function remove() {
    if (!window.confirm('Remove the stamp & signature? Bills will have an empty space there.')) return;
    run(async () => { await api('/settings/stamp', { method: 'DELETE' }); return null; }, 'Stamp & signature removed.');
  }

  return (
    <section className="card stamp-card">
      <h2>Stamp &amp; signature</h2>
      {stamp === undefined && !msg && <p className="muted">Loading…</p>}
      {stamp === null && <p className="muted">Not added yet. Add a picture of your stamp with signature (PNG or JPG, on white paper) to put it on the client bills.</p>}
      {stamp && <img src={stamp} alt="Our stamp and signature" className="stamp-view" />}
      {msg && <div className={`alert ${msg.type}`} role="status" style={{ marginTop: 12 }}>{msg.text}</div>}
      {stamp !== undefined && (
        <div className="stamp-actions">
          <label className={`secondary-btn${busy ? ' is-busy' : ''}`}>
            {busy ? 'Please wait…' : stamp ? 'Change picture' : '+ Add picture'}
            <input type="file" accept="image/png,image/jpeg" className="sr-only" disabled={busy} onChange={choose} />
          </label>
          {stamp && <button type="button" className="link-like danger" disabled={busy} onClick={remove}>Remove</button>}
        </div>
      )}
    </section>
  );
}
