import { COMPANY } from '@/lib/company';

// Brand mark (parcel box with a speed line) + company name
export default function Logo({ light = false, compact = false }) {
  return (
    <span className={`logo ${light ? 'logo-light' : ''}`}>
      <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
        <rect x="1" y="1" width="32" height="32" rx="8" fill="#ff3401" />
        <path d="M9 13.5 17 9l8 4.5v8L17 26l-8-4.5z" fill="#fff" />
        <path d="M9 13.5 17 18l8-4.5M17 18v8" stroke="#ff3401" strokeWidth="1.6" fill="none" />
      </svg>
      {!compact && (
        <span className="logo-text">
          <b>Shree Express</b>
          <small>CARGO</small>
        </span>
      )}
      <span className="sr-only">{COMPANY.name}</span>
    </span>
  );
}
