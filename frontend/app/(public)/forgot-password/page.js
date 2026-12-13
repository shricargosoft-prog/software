'use client';

import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';

// Step 1: enter login ID or email -> OTP is emailed. Step 2: enter OTP + new password.
export default function ForgotPasswordPage() {
  const [step, setStep] = useState('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  async function sendCode(e) {
    e?.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await api('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
      setInfo(r.message);
      setStep('otp');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(e) {
    e.preventDefault();
    if (password !== confirm) return setError('The two passwords do not match');
    setBusy(true);
    setError('');
    try {
      await api('/auth/reset-password', { method: 'POST', body: JSON.stringify({ email, otp, newPassword: password }) });
      setStep('done');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-card">
      <h1>Reset password</h1>

      {step === 'email' && (
        <form onSubmit={sendCode} className="stack">
          <p className="muted">Enter your login ID or email. We will send a 6-digit code to the email on your account.</p>
          <label className="field">
            <span>Login ID or email</span>
            <input autoComplete="username" autoCapitalize="none" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          {error && <div className="alert error" role="alert">{error}</div>}
          <button type="submit" className="primary-btn" disabled={busy}>{busy ? 'Sending…' : 'Send code'}</button>
        </form>
      )}

      {step === 'otp' && (
        <form onSubmit={resetPassword} className="stack">
          <div className="alert success">{info}</div>
          <label className="field">
            <span>6-digit code</span>
            <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="\d{6}" autoFocus required className="otp-input" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} />
          </label>
          <label className="field">
            <span>New password (min 8 characters)</span>
            <input type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <label className="field">
            <span>Confirm new password</span>
            <input type="password" autoComplete="new-password" minLength={8} required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </label>
          {error && <div className="alert error" role="alert">{error}</div>}
          <button type="submit" className="primary-btn" disabled={busy}>{busy ? 'Saving…' : 'Set new password'}</button>
          <button type="button" className="link-like" onClick={() => sendCode()} disabled={busy}>Send a new code</button>
        </form>
      )}

      {step === 'done' && (
        <div className="stack">
          <div className="alert success">Password changed. You have been logged out from all devices.</div>
          <Link href="/login" className="primary-btn center">Go to login</Link>
        </div>
      )}

      {step !== 'done' && (
        <p className="auth-links"><Link href="/login">← Back to login</Link></p>
      )}
    </div>
  );
}
