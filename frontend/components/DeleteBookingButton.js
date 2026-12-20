'use client';

import { useState } from 'react';
import Icon from '@/components/Icon';
import { api, formatINR } from '@/lib/api';

// Admin only: removes a booking for good, after a confirmation. The API checks the role too.
export default function DeleteBookingButton({ booking, onDeleted, onError }) {
  const [busy, setBusy] = useState(false);

  async function remove() {
    const ok = window.confirm(
      `Delete docket ${booking.docketNumber} (${booking.receiverName}, ${formatINR(booking.grandTotal)})?\n\nIt is removed for good, with its tracking history and bill amount. This cannot be undone.`,
    );
    if (!ok) return;
    setBusy(true);
    try {
      await api(`/bookings/${booking.id}`, { method: 'DELETE' });
      onDeleted();
    } catch (e) {
      if (e.status === 404) onDeleted(); // already deleted in another tab: just refresh the list
      else onError(`Docket ${booking.docketNumber} was not deleted: ${e.message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" className="delete-btn no-print" onClick={remove} disabled={busy} aria-label={`Delete docket ${booking.docketNumber}`}>
      <Icon name="trash" size={15} /> {busy ? 'Deleting…' : 'Delete'}
    </button>
  );
}
