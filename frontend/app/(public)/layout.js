import Link from 'next/link';
import { cookies } from 'next/headers';
import Logo from '@/components/Logo';
import { COMPANY } from '@/lib/company';

// Website header + footer (no login needed)
export default async function PublicLayout({ children }) {
  const loggedIn = (await cookies()).has('sec_session');
  return (
    <div className="site">
      <header className="site-header">
        <div className="site-wrap site-header-row">
          <Link href="/" className="brand" aria-label={`${COMPANY.name} home`}><Logo /></Link>
          <nav className="site-nav" aria-label="Main">
            <Link href="/#services">Services</Link>
            <Link href="/#about">About</Link>
            <Link href="/#branches">Branches</Link>
            <Link href="/#contact">Contact</Link>
          </nav>
          <div className="site-actions">
            <Link href="/#track" className="site-track-link">Track</Link>
            <Link href={loggedIn ? '/dashboard' : '/login'} className="btn btn-primary btn-sm">
              {loggedIn ? 'Open App' : 'Login'}
            </Link>
          </div>
        </div>
      </header>

      <main className="site-main">{children}</main>

      <footer className="site-footer">
        <div className="site-wrap site-footer-grid">
          <div>
            <Logo light />
            <p>{COMPANY.tagline}. Lorem ipsum dolor sit amet, consectetur adipiscing elit.</p>
          </div>
          <div>
            <h4>Quick links</h4>
            <Link href="/#track">Track Shipment</Link>
            <Link href="/#services">Services</Link>
            <Link href="/#branches">Branches</Link>
            <Link href="/login">Login</Link>
          </div>
          <div>
            <h4>Contact</h4>
            <span>{COMPANY.address}</span>
            <span>{COMPANY.phone}</span>
            <span>{COMPANY.email}</span>
          </div>
        </div>
        <div className="site-wrap site-copy">© {new Date().getFullYear()} {COMPANY.name}. All rights reserved.</div>
      </footer>
    </div>
  );
}
