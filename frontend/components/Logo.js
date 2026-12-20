import { COMPANY } from '@/lib/company';

// Company logo (public/brand, drawn from the original CorelDRAW file).
// compact = only the round emblem; light = on a white plate, for dark backgrounds.
export default function Logo({ light = false, compact = false }) {
  return (
    <span className={`logo ${light ? 'logo-light' : ''}`}>
      {compact
        ? <img className="logo-mark" src="/brand/emblem.svg" width="40" height="40" alt={COMPANY.name} />
        : <img className="logo-full" src="/brand/logo.svg" width="206" height="39.5" alt={`${COMPANY.name}, All India Air Cargo Service`} />}
    </span>
  );
}
