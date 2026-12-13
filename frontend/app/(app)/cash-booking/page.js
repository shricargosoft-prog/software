import CashBookingForm from '@/components/CashBookingForm';
import { RoleGate } from '@/components/AuthProvider';

export const metadata = { title: 'Cash Booking' };

export default function CashBookingPage() {
  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Cash Booking</h1>
          <p className="page-sub">Walk-in customers: paid in cash at booking, or To Pay at delivery.</p>
        </div>
      </div>
      <RoleGate roles={['ADMIN', 'BRANCH']}>
        <CashBookingForm />
      </RoleGate>
    </div>
  );
}
