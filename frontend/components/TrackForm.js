'use client';

import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';

// Docket number box → /track/<docket>. Works with a scanner gun (types + Enter).
// variant: 'default' (app + track page), 'hero' (big pill on the home page), 'pop' (header popover)
export default function TrackForm({ initial = '', autoFocus = false, compact = false, variant = 'default', onDone }) {
  const router = useRouter();
  const id = useId();
  const [docket, setDocket] = useState(initial);

  function submit(e) {
    e.preventDefault();
    const d = docket.trim();
    if (!d) return;
    router.push(`/track/${encodeURIComponent(d)}`);
    onDone?.();
  }

  return (
    <form className={`track-form track-${variant} ${compact ? 'compact' : ''}`} onSubmit={submit} role="search">
      <label htmlFor={id} className="sr-only">Docket number</label>
      <input
        id={id}
        value={docket}
        onChange={(e) => setDocket(e.target.value)}
        placeholder={variant === 'default' ? 'Enter docket number' : 'Docket number'}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        autoFocus={autoFocus}
        required
      />
      <button type="submit" className="btn btn-accent">
        Track
        {variant !== 'default' && (
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        )}
      </button>
    </form>
  );
}
