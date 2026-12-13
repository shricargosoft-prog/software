'use client';

import { RoleGate } from '@/components/AuthProvider';
import ClientHistory from '@/components/ClientHistory';
import TrackForm from '@/components/TrackForm';
import { currentMonthLocal } from '@/lib/api';

// Client login home: own shipments, monthly bill and history (read-only)
export default function PartyHome() {
  return (
    <RoleGate roles={['PARTY']}>
      <ClientHistory endpoint="/parties/me/history" initialMonth={currentMonthLocal()} readOnly />
      <section className="card no-print">
        <h2>Track a shipment</h2>
        <TrackForm compact />
      </section>
    </RoleGate>
  );
}
