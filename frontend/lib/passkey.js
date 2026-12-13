// Helpers for Touch ID / fingerprint (passkey) login
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { api } from './api';

export { browserSupportsWebAuthn };

export function passkeyErrorMessage(err) {
  if (err?.name === 'NotAllowedError') return 'Cancelled or timed out. Please try again.';
  if (err?.name === 'InvalidStateError') return 'This device is already registered for your account.';
  if (err?.name === 'SecurityError') return 'Touch ID / fingerprint only works on the official address of this app (check APP_ORIGIN).';
  return err?.message || 'Something went wrong';
}

export function guessDeviceName() {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  if (/iPhone|iPad/.test(ua)) return 'iPhone / iPad';
  if (/Android/.test(ua)) return 'Android phone';
  if (/Macintosh/.test(ua)) return 'Mac (Touch ID)';
  if (/Windows/.test(ua)) return 'Windows Hello';
  return 'This device';
}

export async function loginWithPasskey(loginAs) {
  const { challengeId, options } = await api('/auth/passkey/login/options', { method: 'POST', body: '{}' });
  const response = await startAuthentication({ optionsJSON: options });
  return api('/auth/passkey/login/verify', { method: 'POST', body: JSON.stringify({ challengeId, response, loginAs }) });
}

export async function registerPasskey(deviceName) {
  const { challengeId, options } = await api('/auth/passkey/register/options', { method: 'POST', body: '{}' });
  const response = await startRegistration({ optionsJSON: options });
  return api('/auth/passkey/register/verify', {
    method: 'POST',
    body: JSON.stringify({ challengeId, response, deviceName: deviceName || guessDeviceName() }),
  });
}
