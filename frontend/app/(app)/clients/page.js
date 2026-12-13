'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { RoleGate } from '@/components/AuthProvider';
import ClientForm from '@/components/ClientForm';
import ClientsBrowser from '@/components/ClientsBrowser';
import { MonthPicker } from '@/components/ReportBits';
import { currentMonthLocal } from '@/lib/api';

function ClientsPage() {
  const router = useRouter();
  const params = useSearchParams();
  const [month, setMonth] = useState(params.get('month') || currentMonthLocal());
  const [adding, setAdding] = useState(params.get('add') === '1');
  const [reloadKey, setReloadKey] = useState(0);

  return (
    <RoleGate roles={['ADMIN', 'BRANCH']}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Clients</h1>
          <p className="page-sub">Account holders billed monthly. Click a client to see every docket and bill.</p>
        </div>
        <div className="page-actions">
          <button type="button" className="primary-btn auto" onClick={() => setAdding((a) => !a)}>{adding ? 'Close' : '+ Add client'}</button>
          <MonthPicker value={month} onChange={setMonth} />
        </div>
      </div>
      {adding && (
        <section className="card">
          <h2>Add client</h2>
          <ClientForm
            onCancel={() => setAdding(false)}
            onSaved={(party) => {
              setAdding(false);
              setReloadKey((k) => k + 1);
              router.push(`/clients/${party.id}?month=${month}`);
            }}
          />
        </section>
      )}
      <section className="card">
        <ClientsBrowser month={month} reloadKey={reloadKey} />
      </section>
    </RoleGate>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<p className="muted">Loading…</p>}>
      <ClientsPage />
    </Suspense>
  );
}
