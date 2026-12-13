'use client';

import { useParams, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { RoleGate } from '@/components/AuthProvider';
import ClientHistory from '@/components/ClientHistory';
import { currentMonthLocal } from '@/lib/api';

function ClientPage() {
  const { id } = useParams();
  const params = useSearchParams();
  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <ClientHistory key={id} endpoint={`/parties/${encodeURIComponent(id)}/history`} initialMonth={params.get('month') || currentMonthLocal()} />
    </RoleGate>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<p className="muted">Loading…</p>}>
      <ClientPage />
    </Suspense>
  );
}
