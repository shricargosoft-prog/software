'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { COMPANY } from '@/lib/company';
import { dismissInstall, installDismissed, useInstall } from '@/lib/install';

function AppIcon() {
  return (
    <svg className="inst-icon" viewBox="0 0 34 34" aria-hidden="true">
      <rect width="34" height="34" rx="8" fill="#ff3401" />
      <path d="M9 13.5 17 9l8 4.5v8L17 26l-8-4.5z" fill="#fff" />
      <path d="M9 13.5 17 18l8-4.5M17 18v8" stroke="#ff3401" strokeWidth="1.6" fill="none" />
    </svg>
  );
}

// Opens the browser's install window; on an iPhone (which has none) it shows the three steps.
// Renders nothing when the app is already installed or cannot be installed.
export function InstallButton({ className, children, onDone }) {
  const { mode, install } = useInstall();
  const steps = useRef(null);
  if (!mode) return null;
  return (
    <>
      <button type="button" className={className} onClick={() => (mode === 'ios' ? steps.current.showModal() : install())}>{children}</button>
      {mode === 'ios' && (
        <dialog ref={steps} className="inst-steps" aria-labelledby="inst-title" onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}>
          <div className="inst-steps-in">
            <AppIcon />
            <h2 id="inst-title">Add {COMPANY.name} to your home screen</h2>
            <ol>
              <li>
                <span>Tap <b>Share</b>{' '}
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2" /></svg>{' '}
                  in your browser (it may be under <b>•••</b>)
                </span>
              </li>
              <li><span>Choose <b>Add to Home Screen</b></span></li>
              <li><span>Tap <b>Add</b></span></li>
            </ol>
            <button type="button" className="inst-go" onClick={() => { steps.current.close(); onDone?.(); }}>Got it</button>
          </div>
        </dialog>
      )}
    </>
  );
}

// Small card at the bottom of the website on phones. It comes late, so it never covers the Track box
// on the first screen or a login form, stays away while typing, and after "Not now" does not come back for 30 days.
export default function InstallCard() {
  const { mode } = useInstall();
  const pathname = usePathname();
  const home = pathname === '/';
  const form = pathname.startsWith('/login/') || pathname === '/forgot-password';
  const [show, setShow] = useState(false);

  useEffect(() => {
    setShow(false);
    if (!mode || form || installDismissed()) return undefined;
    if (!home) {
      const t = setTimeout(() => setShow(true), 2500);
      return () => clearTimeout(t);
    }
    const onScroll = () => {
      if (window.scrollY < window.innerHeight * 0.8) return;
      setShow(true);
      window.removeEventListener('scroll', onScroll);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [mode, home, form]);

  if (!mode || !show) return null;
  const close = () => { dismissInstall(); setShow(false); };
  return (
    <section className="inst-card" aria-label="Install app">
      <AppIcon />
      <div className="inst-text">
        <b>Get our app</b>
        <span>Track parcels in one tap</span>
      </div>
      <InstallButton className="inst-go" onDone={close}>Install</InstallButton>
      <button type="button" className="inst-x" aria-label="Not now" onClick={close}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
      </button>
    </section>
  );
}
