'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

// Docket number box → /track/<docket>. Works with a scanner gun (types + Enter).
export default function TrackForm({ initial = '', autoFocus = false, compact = false }) {
  const router = useRouter();
  const [docket, setDocket] = useState(initial);

  function submit(e) {
    e.preventDefault();
    const d = docket.trim();
    if (d) router.push(`/track/${encodeURIComponent(d)}`);
  }

  return (
    <form className={`track-form ${compact ? 'compact' : ''}`} onSubmit={submit} role="search">
      <label htmlFor="track-docket" className="sr-only">Docket number</label>
      <input
        id="track-docket"
        value={docket}
        onChange={(e) => setDocket(e.target.value)}
        placeholder="Enter docket number"
        autoComplete="off"
        autoFocus={autoFocus}
        required
      />
      <button type="submit" className="btn btn-accent">Track</button>
    </form>
  );
}
