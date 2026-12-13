'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import TrackForm from '@/components/TrackForm';
import { api } from '@/lib/api';
import { JOURNEY, STATUS_LABELS, journeyIndex } from '@/lib/tracking';

const fmtDate = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
const fmtDateTime = (iso) =>
  new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function TrackPage() {
  const docket = decodeURIComponent(useParams().docket || '');
  const [state, setState] = useState({ loading: true });

  useEffect(() => {
    setState({ loading: true });
    api(`/public/track/${encodeURIComponent(docket)}`)
      .then((r) => setState({ shipment: r.shipment }))
      .catch((err) => setState({ error: err.message, notFound: err.status === 404 }));
  }, [docket]);

  const s = state.shipment;
  const current = s ? journeyIndex(s.currentStatus) : -1;
  const events = s ? [...s.trackingEvents].reverse() : []; // newest first

  return (
    <div className="sx-wrap sx-page sx-track-page">
      <p className="sx-label">(Live tracking)</p>
      <h1 className="sx-page-title">Track<br />shipment</h1>
      <TrackForm initial={docket} variant="hero" />

      {state.loading && <p className="muted">Searching…</p>}

      {state.error && (
        <div className={`alert ${state.notFound ? 'warn' : 'error'}`} role="alert">
          {state.notFound ? (
            <>No shipment found for docket <b>{docket}</b>. Please check the number and try again.</>
          ) : (
            state.error
          )}
        </div>
      )}

      {s && (
        <>
          <section className="track-card">
            <div className="track-head">
              <div>
                <span className="muted small">Docket number</span>
                <div className="track-docket">{s.docketNumber}</div>
              </div>
              <span className={`status-pill status-${s.currentStatus.toLowerCase()}`}>{STATUS_LABELS[s.currentStatus]}</span>
            </div>

            <div className="track-route">
              <div>
                <span className="muted small">From</span>
                <b>{s.trackingEvents[0]?.location || s.originState}</b>
              </div>
              <span className="route-arrow" aria-hidden="true">→</span>
              <div>
                <span className="muted small">To</span>
                <b>{s.destCity}, {s.destState}</b>
              </div>
              <div>
                <span className="muted small">Booked on</span>
                <b>{fmtDate(s.bookingDate)}</b>
              </div>
              <div>
                <span className="muted small">Boxes</span>
                <b>{s.totalBoxes}</b>
              </div>
            </div>

            {s.currentStatus !== 'CANCELLED' && (
              <ol className="journey" aria-label="Shipment progress">
                {JOURNEY.map((st, i) => (
                  <li key={st} className={i < current ? 'done' : i === current ? 'current' : ''}>
                    <span className="dot" aria-hidden="true">{i <= current ? '✓' : ''}</span>
                    <span>{STATUS_LABELS[st]}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="track-card">
            <h2>Status history</h2>
            <ul className="timeline">
              {events.map((e, i) => (
                <li key={i} className={i === 0 ? 'latest' : undefined}>
                  <div className="tl-status">{STATUS_LABELS[e.status]}</div>
                  <div className="tl-meta">{e.location} · {fmtDateTime(e.createdAt)}</div>
                  {e.note && <div className="tl-note">{e.note}</div>}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
