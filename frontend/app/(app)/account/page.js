'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import BankDetails from '@/components/BankDetails';
import StampImage from '@/components/StampImage';
import { ROLE_LABEL } from '@/lib/roles';
import { api, formatDateTime } from '@/lib/api';
import { browserSupportsWebAuthn, guessDeviceName, passkeyErrorMessage, registerPasskey } from '@/lib/passkey';

function ChangePassword() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const { refresh } = useAuth();

  async function submit(e) {
    e.preventDefault();
    if (next !== confirm) return setMsg({ type: 'error', text: 'The two new passwords do not match' });
    setBusy(true);
    try {
      await api('/auth/change-password', { method: 'POST', body: JSON.stringify({ currentPassword: current, newPassword: next }) });
      setCurrent('');
      setNext('');
      setConfirm('');
      setMsg({ type: 'success', text: 'Password changed. Other devices have been logged out.' });
      refresh();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2>Change password</h2>
      <form onSubmit={submit} className="stack narrow">
        <label className="field"><span>Current password</span>
          <input type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        </label>
        <label className="field"><span>New password (min 8 characters)</span>
          <input type="password" autoComplete="new-password" minLength={8} required value={next} onChange={(e) => setNext(e.target.value)} />
        </label>
        <label className="field"><span>Confirm new password</span>
          <input type="password" autoComplete="new-password" minLength={8} required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </label>
        {msg && <div className={`alert ${msg.type}`} role="status">{msg.text}</div>}
        <button type="submit" className="primary-btn" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
      </form>
    </section>
  );
}

function Passkeys() {
  const [list, setList] = useState([]);
  const [deviceName, setDeviceName] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [supported, setSupported] = useState(true);
  const { refresh } = useAuth();

  const load = useCallback(() => api('/auth/passkeys').then((r) => setList(r.passkeys)), []);

  useEffect(() => {
    setSupported(browserSupportsWebAuthn());
    setDeviceName(guessDeviceName());
    load().catch((err) => setMsg({ type: 'error', text: err.message }));
  }, [load]);

  async function add() {
    setBusy(true);
    setMsg(null);
    try {
      await registerPasskey(deviceName.trim());
      await load();
      refresh();
      setMsg({ type: 'success', text: 'Done! Next time you can log in with Touch ID / fingerprint.' });
    } catch (err) {
      setMsg({ type: 'error', text: passkeyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function remove(p) {
    if (!window.confirm(`Remove "${p.deviceName}"? You will not be able to log in with it any more.`)) return;
    try {
      await api(`/auth/passkeys/${encodeURIComponent(p.id)}`, { method: 'DELETE' });
      await load();
      refresh();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  return (
    <section className="card">
      <h2>Touch ID / Fingerprint login</h2>
      {list.length === 0 ? (
        <p className="muted">No device added yet. Add this device to log in with your fingerprint instead of a password.</p>
      ) : (
        <table className="data-table">
          <thead><tr><th>Device</th><th>Added</th><th>Last used</th><th /></tr></thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.id}>
                <td>{p.deviceName}</td>
                <td>{formatDateTime(p.createdAt)}</td>
                <td>{formatDateTime(p.lastUsedAt)}</td>
                <td><button type="button" className="link-like danger" onClick={() => remove(p)}>Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {supported ? (
        <div className="inline-form">
          <label className="field"><span>Device name</span>
            <input value={deviceName} maxLength={60} onChange={(e) => setDeviceName(e.target.value)} />
          </label>
          <button type="button" className="primary-btn auto" onClick={add} disabled={busy}>
            {busy ? 'Waiting for fingerprint…' : '+ Add this device'}
          </button>
        </div>
      ) : (
        <p className="alert warn">This browser does not support Touch ID / fingerprint login.</p>
      )}
      {msg && <div className={`alert ${msg.type}`} role="status">{msg.text}</div>}
    </section>
  );
}

export default function AccountPage() {
  const { user } = useAuth();
  return (
    <div className="narrow-page">
      <h1 className="page-title">My Account</h1>
      <section className="card">
        <h2>Profile</h2>
        <dl className="profile">
          <dt>Login type</dt><dd>{ROLE_LABEL[user.role]}</dd>
          <dt>Name</dt><dd>{user.name}</dd>
          <dt>Login ID</dt><dd>{user.username}</dd>
          <dt>Email</dt><dd>{user.email || <span className="muted">not set (ask the admin to add one for password reset)</span>}</dd>
          {user.branch && <><dt>Branch</dt><dd>{user.branch.name} ({user.branch.city}, {user.branch.state})</dd></>}
          {user.party && <><dt>Client</dt><dd>{user.party.name}</dd></>}
        </dl>
        {user.mustChangePassword && <div className="alert warn">Please change your temporary password below before continuing.</div>}
      </section>
      {user.role === 'ADMIN' && <><BankDetails /><StampImage /></>}
      <Passkeys />
      <ChangePassword />
    </div>
  );
}
