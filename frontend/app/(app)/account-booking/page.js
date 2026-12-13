import { Suspense } from 'react';
import CashBookingForm from '@/components/CashBookingForm';
import { RoleGate } from '@/components/AuthProvider';

export const metadata = { title: 'Account Booking' };

export default function AccountBookingPage() {
  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Account Booking</h1>
          <p className="page-sub">For clients billed monthly — no cash is taken. The amount goes on the client&apos;s monthly bill.</p>
        </div>
      </div>
      <RoleGate roles={['ADMIN', 'BRANCH']}>
        <Suspense fallback={<p className="muted">Loading…</p>}>
          <CashBookingForm mode="account" />
        </Suspense>
      </RoleGate>
    </div>
  );
}
