'use client';

import { useEffect, useRef, useState } from 'react';
import { browserSupportsWebAuthn, cancelPasskeyPrompt, deviceHasFingerprint, fingerSettingsPath, passkeyErrorMessage, registerPasskey } from '@/lib/passkey';

// Lines of the fingerprint picture (Lucide "fingerprint", ISC licence)
const RIDGES = [
  'M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4',
  'M14 13.12c0 2.38 0 6.38-1 8.88',
  'M9 6.8a6 6 0 0 1 9 5.2v2',
  'M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2',
  'M8.65 22c.21-.66.45-1.32.57-2',
  'M17.29 21.02c.12-.6.43-2.3.5-3.02',
  'M2 12a10 10 0 0 1 18-6',
  'M21.8 16c.2-2 .131-5.354 0-6',
  'M2 16h.01',
];
const FILL_MS = 1500; // the lines fill up in this time (same as in globals.css)
const HINT_MS = 8000;

const TITLES = {
  touch: 'Touch the fingerprint sensor',
  saving: 'Saving your fingerprint…',
  done: 'Complete',
  already: 'Already set up on this device',
  none: 'No fingerprint found on this device',
  error: 'Not added',
};

// "+ Add fingerprint" button with the set-up window. The finger itself is read by the device
// (the website never gets it), so the picture follows the real steps: waiting for the touch →
// touched, saving → saved. "Complete" comes only after the server has saved it.
export default function AddFingerprint({ deviceName, onAdded }) {
  const dialog = useRef(null);
  const run = useRef(0); // a closed or restarted set-up must not change the screen any more
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [slow, setSlow] = useState(false);

  useEffect(() => () => { run.current++; cancelPasskeyPrompt(); }, []);

  useEffect(() => {
    setSlow(false);
    if (state !== 'touch') return undefined;
    const t = setTimeout(() => setSlow(true), HINT_MS);
    return () => clearTimeout(t);
  }, [state]);

  async function start(usePhone = false) {
    const id = ++run.current;
    const live = () => run.current === id;
    setError('');
    setState('touch');
    if (!dialog.current.open) dialog.current.showModal();
    try {
      if (!browserSupportsWebAuthn() || (!usePhone && !(await deviceHasFingerprint()))) {
        if (live()) setState('none');
        return;
      }
      let filled;
      const saved = await registerPasskey(deviceName, {
        usePhone,
        isCancelled: () => !live(),
        onTouched: () => {
          if (live()) setState('saving');
          filled = new Promise((r) => setTimeout(r, FILL_MS));
        },
      });
      if (!saved) return;
      onAdded();
      await filled;
      if (live()) setState('done');
    } catch (err) {
      if (!live()) return;
      if (err?.name === 'InvalidStateError') return setState('already');
      setError(passkeyErrorMessage(err));
      setState('error');
    }
  }

  function reset() {
    run.current++;
    cancelPasskeyPrompt();
    setState(null);
  }

  function close() {
    reset();
    dialog.current.close();
  }

  // Esc key. The browser reports a close a little later: by then the window may be open again.
  function onClose() {
    if (!dialog.current?.open) reset();
  }

  const supported = state !== 'none' || browserSupportsWebAuthn();

  return (
    <>
      <button type="button" className="primary-btn auto" onClick={() => start()}>+ Add fingerprint</button>
      <dialog ref={dialog} className="finger-dialog" aria-labelledby="finger-title" onClose={onClose}>
        {state && (
          <>
            <div className={`finger-pic is-${state}`} aria-hidden="true">
              <svg viewBox="0 0 24 24">
                {RIDGES.map((d) => <path key={d} className="base" d={d} />)}
                {RIDGES.map((d, i) => <path key={d} className="fill" d={d} pathLength="1" style={{ '--i': i }} />)}
              </svg>
              {state === 'done' && <span className="finger-tick">✓</span>}
            </div>
            <div aria-live="polite">
              <h2 id="finger-title">{TITLES[state]}</h2>
              {state === 'touch' && <p>Your device is asking for your fingerprint. Put your finger on the sensor, as you do to unlock it.</p>}
              {state === 'touch' && slow && (
                <p className="alert warn">No fingerprint window on your screen? Open this website directly in Chrome or Safari (not inside another app) and try again.</p>
              )}
              {state === 'saving' && <p>One moment, please.</p>}
              {state === 'done' && <p>Your fingerprint login is saved. Next time press <b>Login with Touch</b> on the login page.</p>}
              {state === 'already' && (
                <p>Every finger saved on this device already works here. For a new finger, add it in {fingerSettingsPath()}; it then works here by itself.</p>
              )}
              {state === 'none' && (supported
                ? <p>First set a fingerprint or screen lock in {fingerSettingsPath()}, then try again. You can also use the fingerprint of your phone.</p>
                : <p>This browser does not support fingerprint login. Open this website in Chrome or Safari.</p>)}
              {state === 'error' && <p className="alert error">{error}</p>}
            </div>
            <div className="finger-actions">
              {state === 'done' || state === 'already'
                ? <button type="button" className="primary-btn auto" onClick={close}>Done</button>
                : state !== 'saving' && <button type="button" className="secondary-btn" onClick={close}>{state === 'touch' ? 'Cancel' : 'Close'}</button>}
              {state === 'none' && supported && <button type="button" className="secondary-btn" onClick={() => start(true)}>Use my phone</button>}
              {(state === 'error' || (state === 'none' && supported)) && <button type="button" className="primary-btn auto" onClick={() => start()}>Try again</button>}
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
