'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import Icon from '@/components/Icon';
import Logo from '@/components/Logo';
import { api, clearApiCache, currentMonthLocal, prefetch } from '@/lib/api';
import { ROLE_LABEL, homeFor } from '@/lib/roles';
import { clearTabLogin, ensureTabLogin, readMe, rememberMe } from '@/lib/tab-session';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

// Sidebar menu for each login type: [section title, [[href, label, icon], ...]]
const BOOKINGS = ['Bookings', [
  ['/cash-booking', 'Cash Booking', 'cash'],
  ['/account-booking', 'Account Booking', 'account'],
  ['/bookings', 'Booking History', 'history'],
]];
const MONEY = ['Clients & money', [
  ['/clients', 'Clients', 'clients'],
  ['/revenue', 'Revenue', 'revenue'],
  ['/expenses', 'Expenses', 'expenses'],
]];
const NAV = {
  ADMIN: [
    ['Overview', [['/dashboard', 'Dashboard', 'dashboard']]],
    BOOKINGS,
    MONEY,
    ['Admin', [
      ['/branches', 'Branches', 'branches'],
      ['/users', 'Logins', 'logins'],
      ['/settings', 'Settings', 'settings'],
    ]],
  ],
  BRANCH: [['Overview', [['/dashboard', 'Dashboard', 'dashboard']]], BOOKINGS, MONEY],
  PARTY: [['My account', [['/party', 'My Shipments', 'box']]]],
};

const isActive = (pathname, href) => pathname === href || pathname.startsWith(`${href}/`);

// Loads the logged-in user, shows the sidebar layout, and hides pages until login is confirmed
export default function AuthProvider({ children }) {
  const pathname = usePathname();
  const [state, setState] = useState({ loading: true, user: null, passkeyCount: 0, bookingBranch: null });
  const [menuOpen, setMenuOpen] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const r = await api('/auth/me');
      rememberMe(r);
      setState({ loading: false, user: r.user, passkeyCount: r.passkeyCount, bookingBranch: r.bookingBranch });
    } catch (err) {
      setState({ loading: false, user: null, passkeyCount: 0, bookingBranch: null });
      if (err.status === 401) {
        window.location.href = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
      }
    }
  }, []);

  // Login lasts only while the tab is open: a tab opened fresh (after closing the old one) logs out first
  useEffect(() => {
    (async () => {
      if (await ensureTabLogin()) {
        // open at once with the user remembered in this tab; the server check runs alongside
        const me = readMe();
        if (me?.user) setState({ loading: false, user: me.user, passkeyCount: me.passkeyCount || 0, bookingBranch: me.bookingBranch || null });
        return refresh();
      }
      await api('/auth/logout', { method: 'POST', body: '{}' }).catch(() => {});
      window.location.href = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
    })();
  }, [refresh]);

  // After login, quietly load the pages people open most, so they appear instantly
  const prefetched = useRef(false);
  useEffect(() => {
    const u = state.user;
    if (!u || prefetched.current) return;
    prefetched.current = true;
    const m = currentMonthLocal();
    if (u.role === 'PARTY') return prefetch(`/parties/me/history?month=${m}`);
    prefetch(`/reports/overview?month=${m}`, ...(u.role === 'ADMIN' ? ['/branches'] : []));
    const later = window.requestIdleCallback || ((fn) => setTimeout(fn, 800));
    later(() => prefetch(`/bookings?month=${m}&page=1`, `/reports/clients?month=${m}`, `/reports/revenue?month=${m}`, `/expenses?month=${m}`, '/parties'));
  }, [state.user]);

  // Close the mobile menu after moving to another page
  useEffect(() => setMenuOpen(false), [pathname]);

  async function logout() {
    clearTabLogin();
    clearApiCache();
    await api('/auth/logout', { method: 'POST', body: '{}' }).catch(() => {});
    window.location.href = '/login';
  }

  const { user } = state;
  // Live server: a temporary password must be changed first
  const mustChange = user?.mustChangePassword && pathname !== '/account';
  useEffect(() => {
    if (mustChange) window.location.href = '/account';
  }, [mustChange]);

  const ready = !state.loading && user && !mustChange;
  const content = ready ? children : <p className="muted">Loading…</p>;
  const ctx = { ...state, refresh, logout };

  // Printable pages: no sidebar
  if (pathname.endsWith('/print')) {
    return (
      <AuthContext.Provider value={ctx}>
        <main className="container">{content}</main>
      </AuthContext.Provider>
    );
  }

  const who = user ? (user.role === 'ADMIN' ? 'Administrator' : user.branch?.name || user.party?.name || user.name) : '';

  return (
    <AuthContext.Provider value={ctx}>
      <div className={`shell ${menuOpen ? 'menu-open' : ''}`}>
        <aside className="sidebar no-print" aria-label="Main menu">
          <div className="sidebar-head">
            <Link href={user ? homeFor(user.role) : '/'} className="brand" aria-label="Home"><Logo light /></Link>
            <button type="button" className="sidebar-close" aria-label="Close menu" onClick={() => setMenuOpen(false)}>
              <Icon name="close" size={20} />
            </button>
          </div>
          {user && (
            <nav className="side-nav">
              {NAV[user.role].map(([section, items]) => (
                <div key={section} className="side-section">
                  <div className="side-title">{section}</div>
                  {items.map(([href, label, icon]) => {
                    const on = isActive(pathname, href);
                    return (
                      <Link key={href} href={href} className={on ? 'active' : undefined} aria-current={on ? 'page' : undefined}>
                        <Icon name={icon} /> <span>{label}</span>
                      </Link>
                    );
                  })}
                </div>
              ))}
              <div className="side-section">
                <div className="side-title">Me</div>
                <Link href="/account" className={pathname === '/account' ? 'active' : undefined}>
                  <Icon name="user" /> <span>My Account</span>
                </Link>
              </div>
            </nav>
          )}
          {user && (
            <div className="side-user">
              <div className={`side-avatar role-${user.role.toLowerCase()}`} aria-hidden="true">{(who || '?').slice(0, 1).toUpperCase()}</div>
              <div className="side-user-text">
                <b title={who}>{who}</b>
                <span>{ROLE_LABEL[user.role]} login · {user.username}</span>
              </div>
              <button type="button" className="side-logout" onClick={logout} title="Logout" aria-label="Logout">
                <Icon name="logout" />
              </button>
            </div>
          )}
        </aside>
        <div className="sidebar-backdrop no-print" onClick={() => setMenuOpen(false)} aria-hidden="true" />

        <div className="shell-main">
          <header className="mobilebar no-print">
            <button type="button" className="menu-btn" aria-label="Open menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
              <Icon name="menu" size={22} />
            </button>
            <Link href={user ? homeFor(user.role) : '/'} className="brand" aria-label="Home"><Logo light /></Link>
          </header>
          {user?.isDefaultPassword && (
            <div className="default-pw-banner no-print" role="alert">
              ⚠ You are using a temporary password{user.role === 'ADMIN' ? ' (12345678, local testing only)' : ''}.{' '}
              <Link href="/account">Change it now</Link>{user.role === 'ADMIN' ? ' — before going live.' : '.'}
            </div>
          )}
          <main className="container">{content}</main>
        </div>
      </div>
    </AuthContext.Provider>
  );
}

// Shows the page only to the given roles
export function RoleGate({ roles, children }) {
  const { user } = useAuth();
  if (!roles.includes(user.role)) {
    return (
      <div className="alert error">
        This page is not available for {ROLE_LABEL[user.role]} login. <Link href={homeFor(user.role)}>Go to your home page</Link>
      </div>
    );
  }
  return children;
}
