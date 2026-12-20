'use client';

// Buttons above a printable page. Back is only for the installed app, which has no browser buttons.
export default function PrintBar() {
  const back = () => (window.history.length > 1 ? window.history.back() : window.location.assign('/start'));
  return (
    <div className="no-print docket-actions">
      <button type="button" className="secondary-btn app-only" onClick={back}>← Back</button>
      <button type="button" className="primary-btn" onClick={() => window.print()} autoFocus>Print</button>
    </div>
  );
}
