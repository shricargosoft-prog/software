'use client';

import Link from 'next/link';
import { RoleGate } from '@/components/AuthProvider';
import Icon from '@/components/Icon';

// ACB = Account Client Bill: Automatic (all clients), Manual (one client), History (generated bills)
const ACB_PAGES = [
  ['/acb/auto', 'Automatic', 'Only the dates: every client with account bookings in them gets its bill at once.', 'report'],
  ['/acb/manual', 'Manual', 'Choose the client and the dates yourself.', 'account'],
  ['/acb/history', 'History', 'Every bill generated before: client, dates, when and by whom. Open to see and print it again.', 'history'],
];

export default function AcbPage() {
  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Account Client Bill (ACB)</h1>
          <p className="page-sub">A bill is generated once and saved. The same client and dates again only open that bill.</p>
        </div>
      </div>
      <div className="acb-choose">
        {ACB_PAGES.map(([href, name, text, icon]) => (
          <Link key={href} href={href} className="card acb-choice">
            <Icon name={icon} size={22} />
            <b>{name}</b>
            <span className="muted">{text}</span>
          </Link>
        ))}
      </div>
    </RoleGate>
  );
}
