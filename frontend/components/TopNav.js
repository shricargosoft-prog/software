'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import Icon from '@/components/Icon';
import { InstallButton } from '@/components/InstallApp';
import Logo from '@/components/Logo';
import { ROLE_LABEL, homeFor } from '@/lib/roles';

// Menu for each login type. One page = plain button; several pages = dropdown.
const DASHBOARD = { label: 'Dashboard', href: '/dashboard', icon: 'dashboard' };
const BOOKINGS = {
  label: 'Bookings',
  icon: 'box',
  items: [
    ['/cash-booking', 'Cash Booking', 'cash'],
    ['/account-booking', 'Account Booking', 'account'],
    ['/bookings', 'Booking History', 'history'],
    ['/import-bookings', 'Import Bookings', 'up'],
  ],
};
const OPERATIONS = {
  label: 'Operations',
  icon: 'track',
  items: [
    ['/outward', 'Outward', 'up'],
    ['/inward', 'Inward', 'down'],
    ['/drs', 'DRS (Out for Delivery)', 'track'],
    ['/pod', 'POD Upload', 'camera'],
    ['/crossing', 'Crossing', 'right'],
    ['/daily-report', 'Daily Booking Report', 'report'],
  ],
};
const MIS = { label: 'MIS Report', href: '/mis-report', icon: 'report' };
// ACB = Account Client Bill; its own small menu opens beside it (Automatic, Manual, History)
const ACB = ['/acb', 'ACB', 'account', [['/acb/auto', 'Automatic', 'report'], ['/acb/manual', 'Manual', 'account'], ['/acb/history', 'History', 'history']]];
const BILL = { label: 'Bill', icon: 'expenses', items: [ACB, ['/ledger', 'Ledger', 'history'], ['/credit-notes', 'Credit Note', 'trash'], ['/gstr1', 'GSTR-1 Return Register', 'report']] };
const MONEY = {
  label: 'Clients & money',
  icon: 'clients',
  items: [
    ['/clients', 'Clients', 'clients'],
    ['/rates', 'Rates', 'cash'],
    ['/revenue', 'Revenue', 'revenue'],
    ['/expenses', 'Expenses', 'expenses'],
  ],
};
const ADMIN = {
  label: 'Admin',
  icon: 'settings',
  items: [
    ['/branches', 'Branches', 'branches'],
    ['/users', 'Logins', 'logins'],
    ['/settings', 'Settings', 'settings'],
  ],
};
const NAV = {
  ADMIN: [DASHBOARD, BOOKINGS, OPERATIONS, MIS, BILL, MONEY, ADMIN],
  BRANCH: [DASHBOARD, BOOKINGS, OPERATIONS, MIS, BILL, MONEY],
  PARTY: [{ label: 'My Shipments', href: '/party', icon: 'box' }],
};

const isActive = (pathname, href) => pathname === href || pathname.startsWith(`${href}/`);

// Top bar of the logged-in software: logo, menu with dropdowns, user menu.
// Dropdowns open on mouse-over, on tap/click and with the keyboard (Enter or ↓, Esc closes).
// Small screens: ☰ opens the whole menu below the bar.
export default function TopNav({ user, onLogout }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(null); // label of the open dropdown
  const [menuOpen, setMenuOpen] = useState(false); // small screens
  const bar = useRef(null);
  const closeTimer = useRef(0);

  // Close everything after moving to another page
  useEffect(() => {
    setOpen(null);
    setMenuOpen(false);
  }, [pathname]);

  // Close on a tap outside and on Esc
  useEffect(() => {
    if (!open && !menuOpen) return undefined;
    const closeAll = () => { setOpen(null); setMenuOpen(false); };
    const onDown = (e) => { if (!bar.current?.contains(e.target)) closeAll(); };
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      // keep the keyboard where it was: on the button that opened the menu
      const inside = document.activeElement?.closest('.appnav-drop');
      if (inside) inside.parentElement.querySelector('button').focus();
      closeAll();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, menuOpen]);

  useEffect(() => () => clearTimeout(closeTimer.current), []);

  const home = user ? homeFor(user.role) : '/';
  const who = user ? (user.role === 'ADMIN' ? 'Administrator' : user.branch?.name || user.party?.name || user.name) : '';

  // Mouse only: touch screens send "enter" too, right before the tap
  const hover = (label) => ({
    onPointerEnter: (e) => {
      if (e.pointerType !== 'mouse') return;
      clearTimeout(closeTimer.current);
      setOpen(label);
    },
    onPointerLeave: (e) => {
      if (e.pointerType !== 'mouse') return;
      clearTimeout(closeTimer.current);
      closeTimer.current = setTimeout(() => setOpen((o) => (o === label ? null : o)), 160);
    },
    onBlur: (e) => {
      // Tab moved out of this dropdown (a click on plain page area has no relatedTarget)
      if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen((o) => (o === label ? null : o));
    },
  });
  const trigger = (label) => ({
    type: 'button',
    'aria-expanded': open === label,
    // the mouse already opened it by hovering: a click must not close it again
    onClick: (e) => setOpen((o) => (o === label && e.nativeEvent.pointerType !== 'mouse' ? null : label)),
    onKeyDown: (e) => {
      if (e.key !== 'ArrowDown') return;
      e.preventDefault();
      const group = e.currentTarget.parentElement;
      setOpen(label);
      requestAnimationFrame(() => group.querySelector('.appnav-drop a, .appnav-drop button')?.focus());
    },
  });

  const link = ([href, label, icon], className) => {
    const on = isActive(pathname, href);
    return (
      <Link key={href} href={href} className={`${className}${on ? ' active' : ''}`} aria-current={on ? 'page' : undefined} onClick={() => { setOpen(null); setMenuOpen(false); }}>
        <Icon name={icon} /> <span>{label}</span>{className.includes('appnav-has-sub') && <Icon name="right" size={14} className="appnav-subchev" />}
      </Link>
    );
  };

  return (
    <header className={`appbar no-print${menuOpen ? ' menu-open' : ''}`} ref={bar}>
      <div className="appbar-in">
        <Link href={home} className="brand" aria-label="Home"><Logo light /></Link>

        {user && (
          <button type="button" className="menu-btn" aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>
            <Icon name={menuOpen ? 'close' : 'menu'} size={22} />
          </button>
        )}

        {user && (
          <nav className="appnav" aria-label="Main menu">
            {NAV[user.role].map((g) => (g.href ? link([g.href, g.label, g.icon], 'appnav-top') : (
              <div key={g.label} className={`appnav-group${open === g.label ? ' open' : ''}`} {...hover(g.label)}>
                <button className={`appnav-top${g.items.some(([href]) => isActive(pathname, href)) ? ' active' : ''}`} {...trigger(g.label)}>
                  <Icon name={g.icon} /> <span>{g.label}</span> <Icon name="chevron" size={14} className="appnav-chev" />
                </button>
                <div className="appnav-title">{g.label}</div>
                <div className="appnav-drop">{g.items.map((item) => (item[3] ? (
                  // A menu inside the menu: opens beside it on mouse-over or keyboard focus (phone: listed below it)
                  <div key={item[0]} className="appnav-sub">
                    {link(item, 'appnav-item appnav-has-sub')}
                    <div className="appnav-flyout" role="group" aria-label={item[1]}>{item[3].map((sub) => link(sub, 'appnav-item'))}</div>
                  </div>
                ) : link(item, 'appnav-item')))}</div>
              </div>
            )))}

            <div className={`appnav-group appnav-me${open === 'me' ? ' open' : ''}`} {...hover('me')}>
              <button className={`appnav-top${pathname === '/account' ? ' active' : ''}`} aria-label={`${who}: my account and logout`} {...trigger('me')}>
                <span className={`appnav-avatar role-${user.role.toLowerCase()}`} aria-hidden="true">{(who || '?').slice(0, 1).toUpperCase()}</span>
                <span className="appnav-who">{who}</span> <Icon name="chevron" size={14} className="appnav-chev" />
              </button>
              <div className="appnav-title">{who}</div>
              <div className="appnav-drop">
                <div className="appnav-login">{ROLE_LABEL[user.role]} login · {user.username}</div>
                {link(['/account', 'My Account', 'user'], 'appnav-item')}
                <InstallButton className="appnav-item"><Icon name="download" /> <span>Install app</span></InstallButton>
                <button type="button" className="appnav-item" onClick={onLogout}><Icon name="logout" /> <span>Logout</span></button>
              </div>
            </div>
          </nav>
        )}
      </div>
    </header>
  );
}
