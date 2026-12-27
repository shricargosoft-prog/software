'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api, formatINR, formatKg } from '@/lib/api';
import PrintBar from '@/components/PrintBar';
import { COMPANY } from '@/lib/company';

function formatDate(iso) {
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

// Simple printable docket for one booking
export default function PrintDocket() {
  const { id } = useParams();
  const [booking, setBooking] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/bookings/${id}`)
      .then((r) => setBooking(r.booking))
      .catch((e) => setError(e.message));
  }, [id]);

  if (error) return <div className="alert error">{error}</div>;
  if (!booking) return <p>Loading…</p>;

  const b = booking;
  return (
    <div className="docket">
      <PrintBar />

      <div className="docket-head">
        <div>
          <h1>{COMPANY.name}</h1>
          <div className="muted small">{COMPANY.address} · {COMPANY.phone}</div>
          <div className="muted">Cash Booking · Branch: {b.branch ? `${b.branch.name} (${b.branch.state})` : b.originState}{b.createdBy ? ` · Booked by: ${b.createdBy.name}` : ''}</div>
        </div>
        <div className="docket-no">
          <span>Docket No.</span>
          <b>{b.docketNumber}</b>
          <span>Date: {formatDate(b.bookingDate)}</span>
        </div>
      </div>

      {b.bookingType === 'ACCOUNT' ? (
        <div className="docket-stamp account">ACCOUNT · {b.party?.name}</div>
      ) : (
        <div className={`docket-stamp ${b.toPay ? 'topay' : 'paid'}`}>{b.toPay ? 'TO PAY' : 'PAID (CASH)'}</div>
      )}

      <table className="docket-table">
        <tbody>
          <tr><th>Sender</th><td>{b.senderName}</td><th>Receiver</th><td>{b.receiverName}</td></tr>
          <tr><th>Destination</th><td colSpan={3}>{b.destCity}, {b.destState}</td></tr>
          <tr><th>Invoice No.</th><td>{b.invoiceNumber || '—'}</td><th>Invoice Amount{b.invoices?.length > 1 ? ' (total)' : ''}</th><td>{b.invoiceAmount != null ? formatINR(b.invoiceAmount) : '—'}</td></tr>
          {b.invoices?.length > 1 && (
            <tr><th>Invoices</th><td colSpan={3}>{b.invoices.map((inv) => `${inv.number || '—'}: ${inv.amount === null ? '—' : formatINR(inv.amount)}`).join(' · ')}</td></tr>
          )}
          <tr><th>Total Boxes</th><td>{b.totalBoxes}</td><th>Actual Weight</th><td>{formatKg(b.actualWeight)}</td></tr>
          <tr><th>Volumetric Weight</th><td>{formatKg(b.volumetricWeight)}</td><th>Chargeable Weight</th><td><b>{formatKg(b.chargeableWeight)}</b></td></tr>
          {b.ewayBills.length > 0 && (
            <tr><th>E-way Bill{b.ewayBills.length > 1 ? 's' : ''}</th><td colSpan={3}>{b.ewayBills.map((e) => e.ewayBillNumber).join(', ')}</td></tr>
          )}
        </tbody>
      </table>

      {b.dimensions.length > 0 && (
        <table className="docket-table">
          <thead><tr><th>L × W × H (cm)</th><th>Qty</th><th>Vol. Weight</th></tr></thead>
          <tbody>
            {b.dimensions.map((d) => (
              <tr key={d.id}>
                <td>{Number(d.lengthCm)} × {Number(d.widthCm)} × {Number(d.heightCm)}</td>
                <td>{d.quantity}</td>
                <td>{formatKg(d.volumetricWeight)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <table className="docket-table charges">
        <tbody>
          <tr><th>Freight ({formatINR(b.ratePerKg)}/kg)</th><td>{formatINR(b.freightCharge)}</td></tr>
          <tr><th>Fuel{Number(b.fuelPercent) > 0 && ` (${Number(b.fuelPercent)}%)`}</th><td>{formatINR(b.fuelCharge)}</td></tr>
          <tr><th>Docket</th><td>{formatINR(b.docketCharge)}</td></tr>
          {Number(b.handlingCharge) > 0 && <tr><th>Handling</th><td>{formatINR(b.handlingCharge)}</td></tr>}
          {Number(b.odaCharge) > 0 && <tr><th>ODA</th><td>{formatINR(b.odaCharge)}</td></tr>}
          <tr><th>Total Charge</th><td>{formatINR(b.totalCharge)}</td></tr>
          {b.gstType === 'CGST_SGST' ? (
            <>
              <tr><th>CGST {Number(b.gstRate) / 2}%</th><td>{formatINR(b.cgstAmount)}</td></tr>
              <tr><th>SGST {Number(b.gstRate) / 2}%</th><td>{formatINR(b.sgstAmount)}</td></tr>
            </>
          ) : (
            <tr><th>IGST {Number(b.gstRate)}%</th><td>{formatINR(b.igstAmount)}</td></tr>
          )}
          <tr className="grand"><th>Grand Total {b.bookingType === 'ACCOUNT' ? '(MONTHLY BILL)' : b.toPay ? '(TO PAY)' : '(PAID)'}</th><td>{formatINR(b.grandTotal)}</td></tr>
        </tbody>
      </table>
    </div>
  );
}
