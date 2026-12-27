'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { RoleGate } from '@/components/AuthProvider';
import { From, To } from '@/components/BillDoc';
import Icon from '@/components/Icon';
import { api, formatDate, formatDateTime, formatINR, formatKg } from '@/lib/api';
import { COMPANY } from '@/lib/company';
import { STATUS_LABELS } from '@/lib/tracking';
import { amountInWords } from '@/lib/words';

const n2 = (v) => Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
import '@/components/bills.css';

// One credit note on A4, with the print button
function CreditNoteDoc() {
  const { id } = useParams();
  const [note, setNote] = useState(null);
  const [error, setError] = useState('');
  const [stamp, setStamp] = useState(false);

  useEffect(() => {
    api(`/credit-notes/${id}`).then((r) => setNote(r.note)).catch((e) => setError(e.message));
  }, [id]);

  function print() {
    const before = document.title;
    document.title = `${note.number} ${note.party.name}`;
    window.print();
    document.title = before;
  }

  if (error) return <div className="alert error">{error}</div>;
  if (!note) return <p className="muted">Loading…</p>;
  const p = note.parcel;
  const c = p?.charges;
  return (
    <>
      <div className="no-print bill-bar">
        <Link href="/credit-notes" className="secondary-btn tool-btn"><Icon name="left" size={16} /> All credit notes</Link>
        <label className="cn-stamp"><input type="checkbox" checked={stamp && Boolean(note.stamp)} disabled={!note.stamp} onChange={(e) => setStamp(e.target.checked)} /> Add stamp &amp; signature</label>
        <button type="button" className="primary-btn auto" autoFocus onClick={print}>Print</button>
      </div>
      <div className="bill-view">
        <article className="bill b-simple cn-doc">
          <div className="b-two"><From /><dl className="b-meta"><dt>Credit note No.</dt><dd>{note.number}</dd><dt>Date</dt><dd>{formatDate(note.date)}</dd></dl></div>
          <div className="b-title">Credit Note</div>
          <To p={note.party} label="To" />
          <table className="cn-table">
            <tbody>
              <tr><th>Reason</th><td colSpan={3}>{note.reasonText}{note.note && <div>{note.note}</div>}</td></tr>
            </tbody>
          </table>
          {p && (
            <>
              <div className="b-label">Parcel details</div>
              <table className="cn-table cn-parcel">
                <tbody>
                  <tr><th>Docket No.</th><td><b>{p.number}</b></td><th>Booking date</th><td>{formatDate(p.date)}</td></tr>
                  <tr><th>From</th><td>{p.from}</td><th>To</th><td>{p.to}</td></tr>
                  <tr><th>Sender</th><td>{p.sender}</td><th>Receiver</th><td>{p.receiver}</td></tr>
                  <tr><th>Invoice No.</th><td>{p.invoiceNumber || '—'}</td><th>Invoice value</th><td>{p.invoiceAmount === null ? '—' : formatINR(p.invoiceAmount)}</td></tr>
                  <tr><th>E-way bill</th><td colSpan={3}>{p.ewayBills.length ? p.ewayBills.join(', ') : '—'}</td></tr>
                  <tr><th>Boxes</th><td>{p.boxes}</td><th>Box size</th><td>{p.boxSizes.length ? p.boxSizes.join('; ') : '—'}</td></tr>
                  <tr><th>Weight</th><td colSpan={3}>Actual {formatKg(p.actualWeight)} · Volumetric {formatKg(p.volumetricWeight)} · Chargeable <b>{formatKg(p.chargeableWeight)}</b></td></tr>
                  <tr><th>Status</th><td colSpan={3}>{STATUS_LABELS[p.status] || p.status}{p.deliveredAt && ` on ${formatDateTime(p.deliveredAt)}`}</td></tr>
                  <tr><th>Charges billed</th><td colSpan={3}>Freight {n2(c.freight)} · Fuel {n2(c.fuel)} · Docket {n2(c.docket)} · Handling {n2(c.handling)} · ODA {n2(c.oda)} = {n2(c.taxable)} + GST {n2(c.gst)} = <b>{formatINR(c.total)}</b></td></tr>
                </tbody>
              </table>
            </>
          )}
          <div className="b-endrow cn-end">
            <p className="cn-words"><span className="b-label">Amount in words</span><br /><b>{amountInWords(note.total)}</b></p>
            <table className="b-totals">
              <tbody>
                <tr><td>Credit amount</td><td className="r">{n2(note.amount)}</td></tr>
                {note.gstType === 'CGST_SGST' && <><tr><td>CGST @ {note.gstRate / 2}%</td><td className="r">{n2(note.cgst)}</td></tr><tr><td>SGST @ {note.gstRate / 2}%</td><td className="r">{n2(note.sgst)}</td></tr></>}
                {note.gstType === 'IGST' && <tr><td>IGST @ {note.gstRate}%</td><td className="r">{n2(note.igst)}</td></tr>}
                <tr className="grand"><td>Total credited</td><td className="r">{formatINR(note.total)}</td></tr>
              </tbody>
            </table>
          </div>
          <p className="cn-note">This total is taken off our bill for the period that includes {formatDate(note.date)}.</p>
          <div className="b-sign">
            <div><span>For <b>{note.party.name}</b></span><span>Client signature &amp; stamp</span></div>
            <div className={stamp && note.stamp ? 'b-stamped' : undefined}><span>For <b>{COMPANY.name}</b></span>{stamp && note.stamp && <img src={note.stamp} alt="Stamp and signature" />}<span>Authorised signatory</span></div>
          </div>
        </article>
      </div>
    </>
  );
}

export default function Page() {
  return <RoleGate roles={['ADMIN', 'BRANCH']}><CreditNoteDoc /></RoleGate>;
}
