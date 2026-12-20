'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import Logo from '@/components/Logo';
import TrackForm from '@/components/TrackForm';
import { ensureTabLogin } from '@/lib/tab-session';

const NAV = [
  { href: '/#services', label: 'Services' },
  { href: '/#process', label: 'How it works' },
  { href: '/#branches', label: 'Branches' },
  { href: '/#contact', label: 'Contact' },
];

const ArrowIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M7 17 17 7M8 7h9v9" />
  </svg>
);
const SearchIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
    <circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" />
  </svg>
);

// Floating pill header: logo · nav · Track (popover with docket box) · Login. Mobile: full-screen menu.
export default function SiteHeader({ loggedIn: hasCookie = false }) {
  const pathname = usePathname();
  const [trackOpen, setTrackOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const trackRef = useRef(null);
  // The cookie alone is not enough: the login must belong to an open tab (see lib/tab-session.js)
  const [loggedIn, setLoggedIn] = useState(false);
  useEffect(() => {
    if (hasCookie) ensureTabLogin().then(setLoggedIn);
  }, [hasCookie]);

  // Close everything on page change
  useEffect(() => { setTrackOpen(false); setMenuOpen(false); }, [pathname]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Track popover: Escape or a click outside closes it
  useEffect(() => {
    if (!trackOpen) return;
    const onKey = (e) => e.key === 'Escape' && setTrackOpen(false);
    const onClick = (e) => trackRef.current && !trackRef.current.contains(e.target) && setTrackOpen(false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onClick); };
  }, [trackOpen]);

  // Mobile menu: lock page scroll, Escape closes
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e) => e.key === 'Escape' && setMenuOpen(false);
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [menuOpen]);

  const loginHref = loggedIn ? '/dashboard' : '/login';
  const loginLabel = loggedIn ? 'Open App' : 'Login';

  return (
    <header className={`sx-header ${scrolled ? 'is-scrolled' : ''} ${menuOpen ? 'menu-open' : ''}`}>
      <Link href="/" className="sx-pill sx-brand" aria-label="Shree Express Cargo – home">
        <Logo />
      </Link>

      <div className="sx-pill sx-bar">
        <nav className="sx-nav" aria-label="Main">
          {NAV.map((n) => <Link key={n.href} href={n.href}>{n.label}</Link>)}
        </nav>

        <div className="sx-track-wrap" ref={trackRef}>
          <button
            type="button"
            className="sx-chip sx-chip-ghost"
            aria-label="Track"
            aria-expanded={trackOpen}
            aria-controls="sx-track-pop"
            onClick={() => setTrackOpen((v) => !v)}
          >
            <SearchIcon /> <span>Track</span>
          </button>
          {trackOpen && (
            <div className="sx-track-pop" id="sx-track-pop" role="dialog" aria-label="Track shipment">
              <p className="sx-pop-title">Track your shipment</p>
              <TrackForm variant="pop" autoFocus onDone={() => setTrackOpen(false)} />
              <p className="sx-pop-hint">Docket number is printed on your receipt. Scanner works too.</p>
            </div>
          )}
        </div>

        <Link href={loginHref} className="sx-chip sx-chip-dark">
          <span>{loginLabel}</span> <ArrowIcon />
        </Link>

        <button
          type="button"
          className="sx-chip sx-menu-btn"
          aria-expanded={menuOpen}
          aria-controls="sx-menu"
          onClick={() => setMenuOpen((v) => !v)}
        >
          <span className="sx-burger" aria-hidden="true"><i /><i /></span>
          <span>{menuOpen ? 'Close' : 'Menu'}</span>
        </button>
      </div>

      {menuOpen && (
        <div className="sx-menu" id="sx-menu" role="dialog" aria-modal="true" aria-label="Menu">
          <nav aria-label="Mobile">
            {NAV.map((n, i) => (
              <Link key={n.href} href={n.href} onClick={() => setMenuOpen(false)} style={{ '--i': i }}>
                <small>0{i + 1}</small>{n.label}
              </Link>
            ))}
          </nav>
          <div className="sx-menu-track">
            <p>Track your shipment</p>
            <TrackForm variant="hero" onDone={() => setMenuOpen(false)} />
          </div>
          <Link href={loginHref} className="sx-menu-login" onClick={() => setMenuOpen(false)}>
            {loginLabel} <ArrowIcon />
          </Link>
        </div>
      )}
    </header>
  );
}
