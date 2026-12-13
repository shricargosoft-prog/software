import Link from 'next/link';
import { LOGIN_TYPES } from '@/lib/roles';

export const metadata = { title: 'Login' };

// Step 1: choose who is logging in
export default function LoginChooser() {
  return (
    <div className="sx-wrap sx-page">
      <p className="sx-label">(Login)</p>
      <h1 className="sx-page-title">Who is<br />logging in?</h1>
      <div className="sx-login-types">
        {Object.entries(LOGIN_TYPES).map(([key, t], i) => (
          <Link key={key} href={`/login/${key}`} className={`sx-login-type is-${key}`}>
            <span className="sx-card-n">0{i + 1}</span>
            <h2>{t.short}</h2>
            <p>{t.description}</p>
            <span className="sx-login-go">
              Continue
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
            </span>
          </Link>
        ))}
      </div>
      <p className="sx-login-note">
        Walk-in customers don&apos;t need to log in — <Link href="/#track">track your shipment</Link> with the docket number.
      </p>
    </div>
  );
}
