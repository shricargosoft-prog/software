import Link from 'next/link';
import { LOGIN_TYPES } from '@/lib/roles';

export const metadata = { title: 'Login' };

// Step 1: choose who is logging in
export default function LoginChooser() {
  return (
    <div className="site-wrap login-chooser">
      <h1>Login</h1>
      <p className="muted">Choose how you want to log in.</p>
      <div className="login-types">
        {Object.entries(LOGIN_TYPES).map(([key, t]) => (
          <Link key={key} href={`/login/${key}`} className={`login-type login-type-${key}`}>
            <span className="login-type-icon" aria-hidden="true">{t.icon}</span>
            <span className="login-type-title">{t.title}</span>
            <span className="login-type-desc">{t.description}</span>
            <span className="login-type-go">Continue →</span>
          </Link>
        ))}
      </div>
      <p className="muted small center-text">
        Walk-in customers don&apos;t need to log in — use <Link href="/#track">Track Shipment</Link> on the home page.
      </p>
    </div>
  );
}
