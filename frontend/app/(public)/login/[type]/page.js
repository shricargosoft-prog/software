'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { browserSupportsWebAuthn, loginWithPasskey, passkeyErrorMessage } from '@/lib/passkey';
import { LOGIN_TYPES, homeFor } from '@/lib/roles';
import { markTabLoggedIn, rememberMe } from '@/lib/tab-session';

// After login go back to the page the user wanted (only paths on this site), else their home page
function goNext(me, type) {
  const role = me.user.role;
  markTabLoggedIn(); // login stays while this tab is open (survives refresh, not closing the tab)
  try { localStorage.setItem('sec_type', type); } catch {} // the installed app opens on this login (app/start)
  rememberMe(me);    // the app opens without waiting for another /auth/me call
  const next = new URLSearchParams(window.location.search).get('next');
  window.location.href = next && next.startsWith('/') && !next.startsWith('//') ? next : homeFor(role);
}

// Step 2: login form for the chosen type (Admin / Branch / Client)
export default function LoginForm() {
  const { type } = useParams();
  const t = LOGIN_TYPES[type];
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [touching, setTouching] = useState(false);
  const [passkeyOk, setPasskeyOk] = useState(false);

  useEffect(() => setPasskeyOk(browserSupportsWebAuthn()), []);

  if (!t) {
    return (
      <div className="auth-card">
        <p>Unknown login type.</p>
        <Link href="/login">← Choose a login</Link>
      </div>
    );
  }

  async function onPasswordLogin(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await api('/auth/login', { method: 'POST', body: JSON.stringify({ loginId, password, loginAs: t.role }) });
      goNext(r, type);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  async function onPasskeyLogin() {
    setBusy(true);
    setTouching(true);
    setError('');
    try {
      const r = await loginWithPasskey(t.role);
      goNext(r, type);
    } catch (err) {
      setError(passkeyErrorMessage(err));
      setBusy(false);
      setTouching(false);
    }
  }

  return (
    <div className={`auth-card login-${type}`}>
      <div className="login-head">
        <span className="login-type-icon" aria-hidden="true">{t.icon}</span>
        <div>
          <span className="login-badge">{t.short}</span>
          <h1>{t.title}</h1>
        </div>
      </div>

      {passkeyOk && (
        <>
          <button type="button" className="primary-btn passkey-btn" onClick={onPasskeyLogin} disabled={busy}>
            <span aria-hidden="true">☝</span> {touching ? 'Touch the sensor…' : 'Login with Touch'}
          </button>
          <div className="divider"><span>or use login ID and password</span></div>
        </>
      )}

      <form onSubmit={onPasswordLogin} className="stack">
        <label className="field">
          <span>{t.short} login ID or email</span>
          <input autoComplete="username" autoCapitalize="none" autoFocus required value={loginId} onChange={(e) => setLoginId(e.target.value)} />
        </label>
        <label className="field">
          <span>Password</span>
          <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <div className="alert error" role="alert">{error}</div>}
        <button type="submit" className={passkeyOk ? 'secondary-btn wide' : 'primary-btn'} disabled={busy}>
          {busy && !touching ? 'Please wait…' : `Login as ${t.short}`}
        </button>
      </form>

      <p className="auth-links">
        <Link href="/login">← Choose another login</Link>
        <span aria-hidden="true"> · </span>
        <Link href="/forgot-password">Forgot password?</Link>
      </p>
    </div>
  );
}
