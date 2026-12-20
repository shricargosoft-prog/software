// Helpers for Touch ID / fingerprint (passkey) login
import { WebAuthnAbortService, browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { api } from './api';

export { browserSupportsWebAuthn };

export function passkeyErrorMessage(err) {
  if (err?.name === 'NotAllowedError') return 'The fingerprint was cancelled or took too long. Please try again.';
  if (err?.name === 'InvalidStateError') return 'This device is already registered for your account.';
  if (err?.name === 'AbortError') return 'No answer from the fingerprint sensor. Please try again.';
  if (err?.name === 'ConstraintError') return 'First set a fingerprint or screen lock on this device, then try again.';
  if (err?.name === 'SecurityError') return 'Fingerprint login only works on the official address of this app (check APP_ORIGIN).';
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

// Where the fingers of this device are added (a website cannot add them)
export function fingerSettingsPath() {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  if (/iPhone|iPad/.test(ua)) return 'Settings → Touch ID (or Face ID) & Passcode';
  if (/Android/.test(ua)) return 'Settings → Security → Fingerprint';
  if (/Macintosh/.test(ua)) return 'System Settings → Touch ID & Password';
  if (/Windows/.test(ua)) return 'Settings → Accounts → Sign-in options';
  return 'the settings of this device';
}

// Does this device have its own fingerprint / face / screen lock? No answer = let the browser try.
export async function deviceHasFingerprint() {
  const check = window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable;
  if (!check) return true;
  return Promise.race([
    check.call(window.PublicKeyCredential).catch(() => true),
    new Promise((r) => setTimeout(() => r(true), 2000)),
  ]);
}

export const cancelPasskeyPrompt = () => WebAuthnAbortService.cancelCeremony();

// Saves this device's fingerprint login. usePhone = QR code for a phone instead of this device.
// onTouched runs when the device has accepted the finger, before the server saves it.
// Returns false when it was cancelled before the fingerprint window opened.
export async function registerPasskey(deviceName, { usePhone = false, isCancelled = () => false, onTouched } = {}) {
  const { challengeId, options } = await api('/auth/passkey/register/options', { method: 'POST', body: '{}' });
  if (isCancelled()) return false;
  options.authenticatorSelection.authenticatorAttachment = usePhone ? 'cross-platform' : 'platform';
  // Some browsers never answer when their window could not open: stop by ourselves
  const guard = setTimeout(cancelPasskeyPrompt, (options.timeout || 60_000) + 5_000);
  let response;
  try {
    response = await startRegistration({ optionsJSON: options });
  } finally {
    clearTimeout(guard);
  }
  onTouched?.();
  await api('/auth/passkey/register/verify', {
    method: 'POST',
    body: JSON.stringify({ challengeId, response, deviceName: deviceName || guessDeviceName() }),
  });
  return true;
}
