import Link from 'next/link';
import { cookies } from 'next/headers';
import { Zalando_Sans } from 'next/font/google';
import InstallCard from '@/components/InstallApp';
import SiteHeader from '@/components/site/SiteHeader';
import { COMPANY } from '@/lib/company';
import './site.css';

// Zalando Sans (variable weight + width): heavy for the big headings, regular for body text
const zalando = Zalando_Sans({ subsets: ['latin'], axes: ['wdth'], display: 'swap', variable: '--font-sx' });

export const viewport = { themeColor: '#121213' };

// Website shell (no login needed): floating header, page, footer with a giant wordmark
export default async function PublicLayout({ children }) {
  const loggedIn = (await cookies()).has('sec_session');
  const year = new Date().getFullYear();
  return (
    <div className={`site sx ${zalando.variable}`}>
      <a href="#sx-main" className="sx-skip">Skip to content</a>
      <SiteHeader loggedIn={loggedIn} />

      <main className="site-main" id="sx-main">{children}</main>

      <footer className="sx-footer">
        <div className="sx-wrap sx-footer-top">
          <div className="sx-footer-cta">
            <p className="sx-label">(Ship with us)</p>
            <p className="sx-footer-lead">Booked in minutes. Tracked at every step.</p>
            <Link href="/#contact" className="sx-btn sx-btn-orange">Talk to us</Link>
          </div>
          <div className="sx-footer-cols">
            <div>
              <h2>Explore</h2>
              <Link href="/#services">Services</Link>
              <Link href="/#process">How it works</Link>
              <Link href="/#branches">Branches</Link>
              <Link href="/#contact">Contact</Link>
            </div>
            <div>
              <h2>Customers</h2>
              <Link href="/#track">Track shipment</Link>
              <Link href="/login/client">Client login</Link>
              <Link href="/login">Staff login</Link>
            </div>
            <div>
              <h2>Contact</h2>
              <a href={`tel:${COMPANY.phone.replace(/\s/g, '')}`}>{COMPANY.phone}</a>
              <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>
              <span>{COMPANY.hours}</span>
            </div>
          </div>
        </div>
        <p className="sx-wordmark" aria-hidden="true">Shree Express Cargo</p>
        <div className="sx-wrap sx-footer-bottom">
          <span>© {year} {COMPANY.name}</span>
          <span>{COMPANY.hubCity}, {COMPANY.hubState} · India</span>
        </div>
      </footer>
      <InstallCard />
    </div>
  );
}
